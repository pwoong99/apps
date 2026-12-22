/**
 * 수업-평가 설계 도움앱 — AI 서버 (Firebase Cloud Functions, 서울)
 * ------------------------------------------------------------------
 * - Gemini 키는 Google Secret Manager(GEMINI_API_KEY)에만 있습니다. 코드·저장소·DB·화면 어디에도 없습니다.
 * - 키는 앱의 [관리자 → AI 연결]에서 첫 관리자만 등록합니다. 등록 직전에 구글 로그인을 다시 확인하고, 키는 다시 보여 주지 않습니다.
 * - 로그인한 학교 구글 계정이면서 관리자가 승인한 사람만 부를 수 있습니다. 역할은 부를 때마다 DB에서 다시 확인합니다.
 * - 화면은 '기능 번호와 채울 값'만 보냅니다. 지시문은 서버가 DB에서 읽어 만들므로 다른 용도로 쓸 수 없습니다.
 * - 사람별·전체 하루 횟수를 제한하고, 사용 기록은 서버만 씁니다. 키와 보낸 내용은 기록하지 않습니다.
 */
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const C = {
  model: 'gemini-3.6-flash',
  domain: 'ai.jne.kr',
  origins: ['https://pwoong99.github.io'],
  perUser: 100,       // 한 사람 하루 횟수
  perDay: 400,        // 모두 합쳐 하루 횟수
  maxChars: 40000,    // 한 번에 보낼 수 있는 글자 수
  keyAdmins: ['pwoong99@ai.jne.kr'], // 키를 등록·삭제할 수 있는 사람
  keyTries: 10,       // 하루에 키 등록을 시도할 수 있는 횟수
  account: 'qthink-ai@guestbook-f9d21.iam.gserviceaccount.com', // 이 서버만 쓰는 서비스 계정 (deploy.sh가 만듦). 줄여 쓰면 배포가 실패하니 전체 주소로 적습니다
  requireAppCheck: false // App Check 사이트 키를 등록한 뒤 true로 바꿉니다
};
const IDS = ['AI-1', 'AI-2', 'AI-3', 'AI-4', 'AI-5', 'AI-6', 'AI-7', 'AI-8', 'TEST'];
// js/ai.js의 GUIDE_HEAD와 같은 글입니다. 고칠 때 함께 고쳐 주세요.
const GUIDE_HEAD = '\n\n[지도서 참고 자료]\n아래는 이 단원 교사용 지도서를 요약한 자료다. 내용과 수준을 맞추는 데 참고만 하고, 문항·답안·문장을 그대로 옮기지 말고 새로 쓴다. 성취기준이나 교사가 정한 내용과 다르면 그쪽을 따른다. 상·중·하는 지도서의 평가 기준이며 국가 성취수준이 아니다. 답의 모양은 위 [출력 JSON]을 따른다.\n';
initializeApp();
const db = getFirestore();
const no = (code, msg) => { throw new HttpsError(code, msg); };

async function checkUser(auth) {
  const t = auth && auth.token;
  if (!t) no('unauthenticated', '로그인한 뒤에 쓸 수 있어요.');
  if (!t.firebase || t.firebase.sign_in_provider !== 'google.com' || t.email_verified !== true || !String(t.email || '').toLowerCase().endsWith('@' + C.domain)) no('permission-denied', '학교 구글 계정으로만 쓸 수 있어요.');
  const u = await db.doc('qthink_users/' + auth.uid).get();
  if (!u.exists || !['head', 'reviewer', 'admin'].includes(u.data().role)) no('permission-denied', '관리자가 승인한 선생님만 AI를 쓸 수 있어요.');
  return { uid: auth.uid, name: String(u.data().name || ''), role: u.data().role };
}

function readInput(data) {
  const id = data && data.id, vars = (data && data.vars) || {};
  if (!IDS.includes(id)) no('invalid-argument', '알 수 없는 기능이에요.');
  if (typeof vars !== 'object' || Array.isArray(vars) || Object.keys(vars).length > 30) no('invalid-argument', '보낸 내용의 모양이 맞지 않아요.');
  const out = {}; let n = 0;
  for (const [k, v] of Object.entries(vars)) {
    if (k.length > 20 || !['string', 'number'].includes(typeof v)) no('invalid-argument', '보낸 내용의 모양이 맞지 않아요.');
    out[k] = String(v); n += out[k].length;
  }
  if (n > C.maxChars) no('invalid-argument', '보낼 내용이 너무 길어요. 고른 성취기준이나 자료를 줄여 주세요.');
  return { id, vars: out, retry: data.retry === true };
}

async function buildPrompt(id, vars, retry) {
  if (id === 'TEST') return '{"level":2} 라는 JSON만 그대로 답하라.';
  const s = await db.doc('qthink_ref/prompts').get(), items = s.exists ? s.data().items : [];
  const text = k => (items.find(p => p.id === k) || {}).text || '';
  if (!text(id)) no('failed-precondition', 'AI 지시문이 없어요. 관리자 화면에서 기준 자료를 넣어 주세요.');
  const has = k => Object.prototype.hasOwnProperty.call(vars, k);
  const fill = t => t.replace(/\{([^{}"\n]{1,20})\}/g, (m, k) => (has(k) ? vars[k] || '없음' : m));
  return fill(text('common')) + '\n\n' + fill(text(id)) + (vars['지도서 자료'] ? GUIDE_HEAD + vars['지도서 자료'] : '') + (retry ? '\n\n앞의 답이 정해진 JSON 형식과 달랐다. 설명 없이 [출력 JSON] 형식 그대로만 답하라.' : '');
}

function countUp(uid) {
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), ref = db.doc('qthink_usage/' + day);
  return db.runTransaction(async tx => {
    const s = await tx.get(ref), d = s.exists ? s.data() : { total: 0, users: {} }, mine = (d.users[uid] || 0) + 1;
    if (mine > C.perUser) no('resource-exhausted', '오늘 쓸 수 있는 AI 횟수를 다 썼어요. 내일 다시 써 주세요.');
    if (d.total + 1 > C.perDay) no('resource-exhausted', '오늘 학교 전체의 AI 횟수를 다 썼어요. 내일 다시 써 주세요.');
    tx.set(ref, { total: d.total + 1, users: { ...d.users, [uid]: mine } });
  });
}

/* ---------- 키 보관함 (Secret Manager) ---------- */
let cache = { key: '', at: 0 };
async function vault(path, body) {
  const m = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', { headers: { 'Metadata-Flavor': 'Google' } });
  const token = (await m.json()).access_token, base = `https://secretmanager.googleapis.com/v1/projects/${process.env.GCLOUD_PROJECT}/secrets/GEMINI_API_KEY`;
  const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
  if (!r.ok) { const e = new Error('vault'); e.status = r.status; throw e; }
  return r.json();
}
async function vaultDo(f) { try { return await f(); } catch (e) { console.error('vault', e.status || e.name); no('failed-precondition', '키 보관함을 열지 못했어요. 서버를 올리는 순서(deploy.sh)를 다시 실행해 주세요.'); } }
async function getKey() {
  if (cache.key && Date.now() - cache.at < 300e3) return cache.key;
  const v = (await vaultDo(liveVersions))[0];
  if (!v) no('failed-precondition', 'Gemini 키가 아직 없어요. 관리자 화면의 [AI 연결]에서 등록해 주세요.');
  const r = await vaultDo(() => vault(`/versions/${v.name.split('/').pop()}:access`));
  cache = { key: Buffer.from(r.payload.data, 'base64').toString('utf8').trim(), at: Date.now() };
  return cache.key;
}
const verNo = v => Number(v.name.split('/').pop());
const liveVersions = async () => ((await vault('/versions?filter=state:ENABLED&pageSize=100')).versions || []).sort((a, b) => verNo(b) - verNo(a)); // 새 것이 앞
async function destroy(list) { let left = 0; for (const v of list) await vault(`/versions/${v.name.split('/').pop()}:destroy`, {}).catch(() => { left++; }); return left; }

async function gemini(prompt, key) {
  const cfg = { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: 16000, thinkingConfig: { thinkingLevel: 'low' } };
  let msg = 'AI가 답하지 못했어요.';
  for (let i = 0; i < 3; i++) {
    let r;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${C.model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: cfg }), signal: AbortSignal.timeout(50000)
      });
    } catch (e) { msg = 'AI가 제때 답하지 못했어요. 다시 눌러 주세요.'; continue; }
    if (r.ok) {
      const c = ((await r.json()).candidates || [])[0], text = ((c && c.content && c.content.parts) || []).filter(p => !p.thought).map(p => p.text || '').join('');
      if (text) return text;
      msg = 'AI가 빈 답을 보냈어요. 다시 눌러 주세요.'; continue;
    }
    if ([400, 401, 403].includes(r.status)) cache = { key: '', at: 0 }; // 키가 바뀌었을 수 있으니 다음에는 새로 읽습니다
    console.error('gemini', r.status); // 키와 보낸 내용은 남기지 않습니다
    if (r.status === 400 && cfg.thinkingConfig) { delete cfg.thinkingConfig; continue; }
    msg = r.status === 429 ? 'AI 사용량이 잠시 찼어요. 1분 뒤에 다시 눌러 주세요.' : r.status === 404 ? 'AI 모델 이름을 확인해 주세요.' : [400, 401, 403].includes(r.status) ? 'Gemini 키를 확인해 주세요. (관리자)' : 'AI 서버가 잠시 바빠요. 다시 눌러 주세요.';
    if (r.status !== 429 && r.status < 500) break;
    await new Promise(z => setTimeout(z, 1500 * (i + 1)));
  }
  no('unavailable', msg);
}

// secrets: [] 를 지우지 마세요. 적지 않으면 배포 도구가 예전 키 연결(v1.1)을 남겨 두어, 그 키가 폐기된 뒤 서버가 켜지지 않습니다.
exports.qthinkAI = onCall({ region: 'asia-northeast3', serviceAccount: C.account, secrets: [], cors: C.origins, maxInstances: 3, concurrency: 20, memory: '256MiB', timeoutSeconds: 180 }, async req => {
  if (C.requireAppCheck && !req.app) no('failed-precondition', '앱 화면에서만 쓸 수 있어요. 새로 고침한 뒤 다시 해 주세요.');
  const user = await checkUser(req.auth), q = readInput(req.data);
  if (q.id === 'TEST' && user.role !== 'admin') no('permission-denied', '관리자만 쓸 수 있어요.');
  const prompt = await buildPrompt(q.id, q.vars, q.retry);
  const key = await getKey();
  await countUp(user.uid);
  const text = await gemini(prompt, key);
  await db.collection('qthink_logs').add({ what: `${q.id} ${q.vars['학년'] || ''}학년 ${q.vars['단원명'] || ''}`.slice(0, 190), by: user.uid, byName: user.name, at: Date.now() }).catch(() => {});
  return { text };
});

/* 키 등록·삭제·상태 (첫 관리자만). 키는 받아서 보관함에 넣기만 하고, 답·기록·DB에 남기지 않습니다. */
exports.qthinkKey = onCall({ region: 'asia-northeast3', serviceAccount: C.account, secrets: [], cors: C.origins, maxInstances: 1, memory: '256MiB', timeoutSeconds: 120 }, async req => {
  if (C.requireAppCheck && !req.app) no('failed-precondition', '앱 화면에서만 쓸 수 있어요. 새로 고침한 뒤 다시 해 주세요.');
  const user = await checkUser(req.auth), t = req.auth.token, { action, key } = req.data || {};
  if (user.role !== 'admin' || !C.keyAdmins.includes(String(t.email).toLowerCase())) no('permission-denied', '첫 관리자만 키를 다룰 수 있어요.');
  if (action === 'status') { const v = (await vaultDo(liveVersions))[0]; return { set: !!v, at: v ? Date.parse(v.createTime) : 0 }; }
  if (!['set', 'remove'].includes(action)) no('invalid-argument', '알 수 없는 기능이에요.');
  if (!(Date.now() / 1000 - Number(t.auth_time) < 300)) no('unauthenticated', '구글 로그인을 다시 확인한 뒤에 할 수 있어요.');
  const log = what => db.collection('qthink_logs').add({ what, by: user.uid, byName: user.name, at: Date.now() }).catch(() => {});
  if (action === 'remove') {
    const left = await vaultDo(async () => destroy(await liveVersions())); cache = { key: '', at: 0 };
    if (left) no('unavailable', '키를 모두 지우지 못했어요. 다시 눌러 주세요.');
    await log('Gemini 키 삭제'); return { set: false };
  }
  const k = typeof key === 'string' ? key.trim() : '';
  if (!/^[\w.\-]{30,300}$/.test(k)) no('invalid-argument', '키 모양이 맞지 않아요. AI Studio에서 복사한 키만 빈칸 없이 붙여 넣어 주세요.');
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), ref = db.doc('qthink_usage/key-' + day);
  await db.runTransaction(async tx => { const s = await tx.get(ref), n = s.exists ? s.data().n : 0; if (n >= C.keyTries) no('resource-exhausted', '오늘은 키 등록을 너무 여러 번 시도했어요. 내일 다시 해 주세요.'); tx.set(ref, { n: n + 1 }); });
  await gemini('{"level":2} 라는 JSON만 그대로 답하라.', k); // 정말 쓸 수 있는 키인지 먼저 확인하고, 안 되면 저장하지 않습니다
  const left = await vaultDo(async () => { const old = await liveVersions(); await vault(':addVersion', { payload: { data: Buffer.from(k, 'utf8').toString('base64') } }); return destroy(old); });
  cache = { key: '', at: 0 };
  await log('Gemini 키 등록'); return { set: true, at: Date.now(), left };
});

/**
 * 수업-평가 설계 도움앱 — AI 서버 (Firebase Cloud Functions, 서울)
 * ------------------------------------------------------------------
 * - Gemini 키는 Google Secret Manager(GEMINI_API_KEY)에만 있습니다. 코드·저장소·DB·화면 어디에도 없습니다.
 * - 로그인한 학교 구글 계정이면서 관리자가 승인한 사람만 부를 수 있습니다. 역할은 부를 때마다 DB에서 다시 확인합니다.
 * - 화면은 '기능 번호와 채울 값'만 보냅니다. 지시문은 서버가 DB에서 읽어 만들므로 다른 용도로 쓸 수 없습니다.
 * - 사람별·전체 하루 횟수를 제한하고, 사용 기록은 서버만 씁니다. 키와 보낸 내용은 기록하지 않습니다.
 */
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const C = {
  model: 'gemini-3.6-flash',
  domain: 'ai.jne.kr',
  origins: ['https://pwoong99.github.io'],
  perUser: 100,       // 한 사람 하루 횟수
  perDay: 400,        // 모두 합쳐 하루 횟수
  maxChars: 40000,    // 한 번에 보낼 수 있는 글자 수
  requireAppCheck: false // App Check 사이트 키를 등록한 뒤 true로 바꿉니다
};
const IDS = ['AI-1', 'AI-2', 'AI-3', 'AI-4', 'AI-5', 'AI-6', 'AI-7', 'AI-8', 'TEST'];
const KEY = defineSecret('GEMINI_API_KEY');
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
  return fill(text('common')) + '\n\n' + fill(text(id)) + (retry ? '\n\n앞의 답이 정해진 JSON 형식과 달랐다. 설명 없이 [출력 JSON] 형식 그대로만 답하라.' : '');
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

async function gemini(prompt) {
  const cfg = { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: 16000, thinkingConfig: { thinkingLevel: 'low' } };
  let msg = 'AI가 답하지 못했어요.';
  for (let i = 0; i < 3; i++) {
    let r;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${C.model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY.value() },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: cfg }), signal: AbortSignal.timeout(50000)
      });
    } catch (e) { msg = 'AI가 제때 답하지 못했어요. 다시 눌러 주세요.'; continue; }
    if (r.ok) {
      const c = ((await r.json()).candidates || [])[0], text = ((c && c.content && c.content.parts) || []).filter(p => !p.thought).map(p => p.text || '').join('');
      if (text) return text;
      msg = 'AI가 빈 답을 보냈어요. 다시 눌러 주세요.'; continue;
    }
    console.error('gemini', r.status); // 키와 보낸 내용은 남기지 않습니다
    if (r.status === 400 && cfg.thinkingConfig) { delete cfg.thinkingConfig; continue; }
    msg = r.status === 429 ? 'AI 사용량이 잠시 찼어요. 1분 뒤에 다시 눌러 주세요.' : r.status === 404 ? 'AI 모델 이름을 확인해 주세요.' : [400, 401, 403].includes(r.status) ? 'Gemini 키를 확인해 주세요. (관리자)' : 'AI 서버가 잠시 바빠요. 다시 눌러 주세요.';
    if (r.status !== 429 && r.status < 500) break;
    await new Promise(z => setTimeout(z, 1500 * (i + 1)));
  }
  no('unavailable', msg);
}

exports.qthinkAI = onCall({ region: 'asia-northeast3', secrets: [KEY], cors: C.origins, maxInstances: 3, concurrency: 20, memory: '256MiB', timeoutSeconds: 180 }, async req => {
  if (C.requireAppCheck && !req.app) no('failed-precondition', '앱 화면에서만 쓸 수 있어요. 새로 고침한 뒤 다시 해 주세요.');
  const user = await checkUser(req.auth), q = readInput(req.data);
  if (q.id === 'TEST' && user.role !== 'admin') no('permission-denied', '관리자만 쓸 수 있어요.');
  const prompt = await buildPrompt(q.id, q.vars, q.retry);
  await countUp(user.uid);
  const text = await gemini(prompt);
  await db.collection('qthink_logs').add({ what: `${q.id} ${q.vars['학년'] || ''}학년 ${q.vars['단원명'] || ''}`.slice(0, 190), by: user.uid, byName: user.name, at: Date.now() }).catch(() => {});
  return { text };
});

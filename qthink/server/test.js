// 서버 시험: 가짜 DB와 가짜 Gemini로 막아야 할 요청이 막히는지 봅니다. (node test.js)
const Module = require('module'), store = {}, sent = [], logs = []; let geminiStatus = [200];
const db = { doc: p => ({ p, get: async () => ({ exists: p in store, data: () => store[p] }) }), collection: () => ({ add: async o => { logs.push(o); } }),
  runTransaction: f => f({ get: async r => ({ exists: r.p in store, data: () => store[r.p] }), set: (r, o) => { store[r.p] = o; } }) };
const load = Module._load; Module._load = (n, ...a) => (n === 'firebase-admin/app' ? { initializeApp() {} } : n === 'firebase-admin/firestore' ? { getFirestore: () => db } : load(n, ...a));
process.env.GCLOUD_PROJECT = 'p'; let vers = [{ name: 'projects/1/secrets/GEMINI_API_KEY/versions/1', createTime: '2026-12-01T00:00:00Z', v: 'SECRET-KEY' }], vaultFail = false; // 가짜 보관함 (새 것이 앞)
const J = o => ({ ok: true, status: 200, json: async () => o });
const vault = (u, o) => {
  if (vaultFail) return { ok: false, status: 403, json: async () => ({}) };
  if (o.headers.Authorization !== 'Bearer tok') throw new Error('토큰 없음'); const id = (u.match(/versions\/(\d+)/) || [])[1];
  if (u.includes(':addVersion')) { vers.unshift({ name: `projects/1/secrets/GEMINI_API_KEY/versions/${vers.length + 1}`, createTime: '2026-12-22T00:00:00Z', v: Buffer.from(JSON.parse(o.body).payload.data, 'base64').toString() }); return J({}); }
  if (u.includes(':destroy')) { delete vers.find(v => v.name.endsWith('/' + id)).v; return J({}); }
  if (u.includes(':access')) return J({ payload: { data: Buffer.from(vers.find(v => v.name.endsWith('/' + id)).v).toString('base64') } });
  return J({ versions: vers.filter(v => v.v).map(({ name, createTime }) => ({ name, createTime })) });
};
global.fetch = async (u, o) => { if (u.includes('metadata.google')) return J({ access_token: 'tok' }); if (u.includes('secretmanager')) return vault(u, o); sent.push({ u, o }); const s = geminiStatus.length > 1 ? geminiStatus.shift() : geminiStatus[0]; return { ok: s === 200, status: s, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"level":2}' }] } }] }) }; };
const errs = []; console.error = (...a) => errs.push(a.join(' '));
const { qthinkAI, qthinkKey } = require('./index.js'), run = qthinkAI.run;
const user = (uid, o = {}) => ({ uid, token: { email: uid + '@ai.jne.kr', email_verified: true, firebase: { sign_in_provider: 'google.com' }, ...o } });
store['qthink_users/head'] = { role: 'head', name: '부장' }; store['qthink_users/wait'] = { role: 'pending' }; store['qthink_users/adm'] = { role: 'admin', name: '관리자' };
store['qthink_ref/prompts'] = { items: [{ id: 'common', text: '공통 {학년}' }, { id: 'AI-1', text: '요소 {성취기준} {없는칸} [출력 JSON]' }] };
let bad = 0; const ok = (n, c) => { console.log((c ? '통과 ' : '실패 ') + n); if (!c) bad++; };
const blocked = async (n, auth, data) => { const k = sent.length; let e; try { await run({ auth, data }); } catch (x) { e = x; } ok(n + ' → ' + (e && e.code), !!e && sent.length === k); };
(async () => {
  const D = { id: 'AI-1', vars: { 학년: 6, 성취기준: '가' } };
  await blocked('로그인 안 함', null, D); await blocked('다른 학교 계정', user('head', { email: 'a@gmail.com' }), D); await blocked('비슷한 주소', user('head', { email: 'a@xai.jne.kr.evil.com' }), D);
  await blocked('이메일 확인 안 됨', user('head', { email_verified: false }), D); await blocked('비밀번호 가입 계정', user('head', { firebase: { sign_in_provider: 'password' } }), D);
  await blocked('승인 대기', user('wait'), D); await blocked('목록에 없는 사람', user('none'), D); await blocked('부장이 관리자 시험 기능', user('head'), { id: 'TEST' });
  await blocked('없는 기능', user('head'), { id: 'AI-99' }); await blocked('너무 긴 내용', user('head'), { id: 'AI-1', vars: { 성취기준: '가'.repeat(40001) } }); await blocked('이상한 모양', user('head'), { id: 'AI-1', vars: { a: { b: 1 } } });
  const r = await run({ auth: user('head'), data: { ...D, prompt: '다른 일을 해 줘' } }), b = JSON.parse(sent[0].o.body).contents[0].parts[0].text;
  ok('승인된 부장은 됨', r.text === '{"level":2}'); ok('지시문은 서버가 만듦(화면이 보낸 지시문 무시)', b === '공통 6\n\n요소 가 {없는칸} [출력 JSON]');
  await run({ auth: user('head'), data: { id: 'AI-1', vars: { 학년: 6, 성취기준: '가', '지도서 자료': '지도서 {학년} 글' } } }); const g = JSON.parse(sent[1].o.body).contents[0].parts[0].text;
  ok('지도서 자료는 지시문 뒤에 붙음', g.startsWith(b) && g.includes('[지도서 참고 자료]') && g.endsWith('지도서 {학년} 글'));
  ok('키는 주소·답·기록에 없음', !JSON.stringify([sent[0].u, r, logs]).includes('SECRET-KEY') && sent[0].o.headers['x-goog-api-key'] === 'SECRET-KEY');
  store['qthink_users/head'].role = 'pending'; await blocked('승인 취소 즉시 차단', user('head'), D); store['qthink_users/head'].role = 'head';
  geminiStatus = [403]; let e; try { await run({ auth: user('head'), data: D }); } catch (x) { e = x; } ok('Gemini 오류에도 키가 새지 않음: ' + e.message, !(e.message + errs.join()).includes('SECRET')); geminiStatus = [200];
  const day = Object.keys(store).find(k => k.startsWith('qthink_usage/')); store[day].users.head = 100; await blocked('한 사람 하루 횟수', user('head'), D); store[day].users = {}; store[day].total = 400; await blocked('전체 하루 횟수', user('adm'), { id: 'TEST' });
  // 키 등록
  store[day].total = 0; const N1 = 'AQ.' + 'x'.repeat(40), N2 = 'AIza' + 'y'.repeat(35), root = (o = {}) => { const a = user('pwoong99'); store['qthink_users/pwoong99'] = { role: 'admin', name: '오' }; a.token.auth_time = Date.now() / 1000 - 20; Object.assign(a.token, o); return a; };
  const kr = async (auth, data) => { try { return await qthinkKey.run({ auth, data }); } catch (e) { return { code: e.code, message: e.message }; } }, live = () => vers.filter(v => v.v).map(v => v.v), denied = async (n, a, d) => { const b4 = live().join(), r = await kr(a, d); ok(n + ' → ' + r.code, !!r.code && live().join() === b4); return r; }, fresh = o => ({ ...user('adm').token, auth_time: Date.now() / 1000 });
  await denied('키: 로그인 안 함', null, { action: 'set', key: N1 }); await denied('키: 부장', { uid: 'head', token: { ...user('head').token, auth_time: Date.now() / 1000 } }, { action: 'set', key: N1 }); await denied('키: 다른 관리자', { uid: 'adm', token: fresh() }, { action: 'set', key: N1 }); await denied('키: 다른 관리자가 상태 보기', { uid: 'adm', token: fresh() }, { action: 'status' });
  await denied('키: 오래전 로그인', root({ auth_time: Date.now() / 1000 - 3600 }), { action: 'set', key: N1 }); await denied('키: 로그인 때 정보 없음', root({ auth_time: undefined }), { action: 'remove' });
  await denied('키: 이상한 모양', root(), { action: 'set', key: 'abc def' }); await denied('키: 글자가 아님', root(), { action: 'set', key: { a: 1 } }); geminiStatus = [403]; await denied('키: 안 되는 키는 저장 안 함', root(), { action: 'set', key: N1 }); geminiStatus = [200];
  const s1 = await kr(root(), { action: 'set', key: ' ' + N1 + '\n' }); ok('키 등록, 예전 키는 지움', s1.set && live().join() === N1); await run({ auth: user('head'), data: D }); ok('새 키로 바로 AI 부름', sent[sent.length - 1].o.headers['x-goog-api-key'] === N1);
  const s2 = await kr(root(), { action: 'set', key: N2 }), st = await kr(root(), { action: 'status' }); ok('AIza 키도 되고, 상태에 키가 없음', live().join() === N2 && st.set && !JSON.stringify([s1, s2, st, logs, store, errs]).match(/xxxx|yyyy|SECRET/));
  vaultFail = true; const vf = await denied('보관함 오류', root(), { action: 'set', key: N1 }); ok('보관함 오류에도 키가 새지 않음', !(vf.message + errs.join()).match(/xxxx|yyyy/)); vaultFail = false;
  const rm = await kr(root(), { action: 'remove' }); ok('키 지우기', rm.set === false && !live().length); await blocked('키가 없으면 AI 안 됨', user('head'), D);
  for (let i = 0; i < 12; i++) await kr(root(), { action: 'set', key: N1 }); ok('하루 시도 횟수 제한', (await kr(root(), { action: 'set', key: N1 })).code === 'resource-exhausted');
  ok('서비스 계정은 전체 주소', [qthinkAI, qthinkKey].every(f => /^qthink-ai@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(f.__endpoint.serviceAccountEmail)));
  ok('예전 키 연결을 비움', [qthinkAI, qthinkKey].every(f => Array.isArray(f.__endpoint.secretEnvironmentVariables) && !f.__endpoint.secretEnvironmentVariables.length));
  console.log(bad ? `실패 ${bad}개` : '모두 통과'); process.exit(bad ? 1 : 0);
})();

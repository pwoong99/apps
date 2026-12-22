// 서버 시험: 가짜 DB와 가짜 Gemini로 막아야 할 요청이 막히는지 봅니다. (node test.js)
const Module = require('module'), store = {}, sent = [], logs = []; let geminiStatus = [200];
const db = { doc: p => ({ p, get: async () => ({ exists: p in store, data: () => store[p] }) }), collection: () => ({ add: async o => { logs.push(o); } }),
  runTransaction: f => f({ get: async r => ({ exists: r.p in store, data: () => store[r.p] }), set: (r, o) => { store[r.p] = o; } }) };
const load = Module._load; Module._load = (n, ...a) => (n === 'firebase-admin/app' ? { initializeApp() {} } : n === 'firebase-admin/firestore' ? { getFirestore: () => db } : load(n, ...a));
process.env.GEMINI_API_KEY = 'SECRET-KEY';
global.fetch = async (u, o) => { sent.push({ u, o }); const s = geminiStatus.length > 1 ? geminiStatus.shift() : geminiStatus[0]; return { ok: s === 200, status: s, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"level":2}' }] } }] }) }; };
const errs = []; console.error = (...a) => errs.push(a.join(' '));
const run = require('./index.js').qthinkAI.run;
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
  ok('키는 주소·답·기록에 없음', !JSON.stringify([sent[0].u, r, logs]).includes('SECRET-KEY') && sent[0].o.headers['x-goog-api-key'] === 'SECRET-KEY');
  store['qthink_users/head'].role = 'pending'; await blocked('승인 취소 즉시 차단', user('head'), D); store['qthink_users/head'].role = 'head';
  geminiStatus = [403]; let e; try { await run({ auth: user('head'), data: D }); } catch (x) { e = x; } ok('Gemini 오류에도 키가 새지 않음: ' + e.message, !(e.message + errs.join()).includes('SECRET')); geminiStatus = [200];
  const day = Object.keys(store).find(k => k.startsWith('qthink_usage/')); store[day].users.head = 100; await blocked('한 사람 하루 횟수', user('head'), D); store[day].users = {}; store[day].total = 400; await blocked('전체 하루 횟수', user('adm'), { id: 'TEST' });
  console.log(bad ? `실패 ${bad}개` : '모두 통과'); process.exit(bad ? 1 : 0);
})();

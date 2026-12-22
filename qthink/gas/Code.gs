/**
 * 수업-평가 설계 도움앱 — AI 연결 (Google Apps Script)
 * ------------------------------------------------------------------
 * 하는 일: 앱이 보낸 요청을 Gemini에 전달하고 답을 돌려줍니다.
 * Gemini API 키는 이 스크립트의 '스크립트 속성'에만 있고, 앱 화면에는 나가지 않습니다.
 * 관리자가 승인한 교사(학년부장·평가 담당·관리자)의 로그인만 받아 줍니다.
 *
 * [처음 한 번]
 *  1. script.google.com → 새 프로젝트 → 이 코드를 통째로 붙여 넣고 저장
 *  2. 왼쪽 톱니(프로젝트 설정) → 스크립트 속성 → 추가
 *       GEMINI_API_KEY : 내 Gemini API 키
 *       GEMINI_MODEL   : (선택) 비워 두면 아래 DEFAULT_MODEL
 *  3. 위쪽 함수 목록에서 testGemini 를 골라 실행 → 권한 허용 → 기록에 "연결 성공"이 나오는지 확인
 *  4. 배포 → 새 배포 → 웹 앱 → 실행: 나 / 액세스 권한: 모든 사용자 → 배포
 *  5. 나온 주소(/exec)를 앱의 [관리자 → AI 연결]에 붙여 넣기
 */
var DEFAULT_MODEL = 'gemini-3.6-flash';
var PROJECT_ID = 'guestbook-f9d21';
var FIREBASE_API_KEY = 'AIzaSyBv05KWLt2Jay-xJ8N1f3kbQbwn16hmpzQ'; // 공개되어도 괜찮은 값 (앱과 같음)
var DAILY_LIMIT_PER_USER = 200;   // 한 사람이 하루에 부를 수 있는 횟수
var MAX_PROMPT = 60000;           // 한 번에 보낼 수 있는 글자 수

function doGet() {
  return out_({ ok: true, message: '수업-평가 설계 도움앱 AI 연결이 켜져 있어요.' });
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var user = checkUser_(req.token);
    if (!user) return out_({ ok: false, error: '승인된 선생님만 AI를 쓸 수 있어요. 다시 로그인해 주세요.' });
    var prompt = String(req.prompt || '');
    if (!prompt) return out_({ ok: false, error: '보낼 내용이 비어 있어요.' });
    if (prompt.length > MAX_PROMPT) return out_({ ok: false, error: '보낼 내용이 너무 길어요. 고른 성취기준이나 자료를 줄여 주세요.' });
    if (!countUp_(user.uid)) return out_({ ok: false, error: '오늘 쓸 수 있는 AI 횟수를 다 썼어요. 내일 다시 써 주세요.' });
    return out_({ ok: true, text: callGemini_(prompt) });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  }
}

/** Firebase 로그인 표를 확인하고, 앱의 사용자 목록에서 역할을 봅니다. */
function checkUser_(token) {
  if (!token) return null;
  var cache = CacheService.getScriptCache();
  var key = 'u_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  var r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: token }), muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 200) return null;
  var u = (JSON.parse(r.getContentText()).users || [])[0];
  if (!u) return null;

  // 사용자 본인의 로그인 표로 읽으므로 보안 규칙이 그대로 적용됩니다.
  var d = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + PROJECT_ID +
    '/databases/(default)/documents/qthink_users/' + encodeURIComponent(u.localId), {
    headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true
  });
  if (d.getResponseCode() !== 200) return null;
  var f = JSON.parse(d.getContentText()).fields || {};
  var role = f.role && f.role.stringValue;
  if (['head', 'reviewer', 'admin'].indexOf(role) < 0) return null;
  var user = { uid: u.localId, role: role };
  cache.put(key, JSON.stringify(user), 600);
  return user;
}

function countUp_(uid) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var p = PropertiesService.getScriptProperties();
    var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
    var box = JSON.parse(p.getProperty('COUNT') || '{}');
    if (box.day !== today) box = { day: today, n: {} };
    var n = (box.n[uid] || 0) + 1;
    if (n > DAILY_LIMIT_PER_USER) return false;
    box.n[uid] = n;
    p.setProperty('COUNT', JSON.stringify(box));
    return true;
  } finally { lock.releaseLock(); }
}

function callGemini_(prompt) {
  var p = PropertiesService.getScriptProperties();
  var key = p.getProperty('GEMINI_API_KEY');
  if (!key) throw new Error('Gemini API 키가 아직 없어요. 관리자에게 알려 주세요. (스크립트 속성 GEMINI_API_KEY)');
  var model = p.getProperty('GEMINI_MODEL') || DEFAULT_MODEL;
  var config = { responseMimeType: 'application/json', temperature: 0.4 };
  if (/^gemini-3/.test(model)) config.thinkingConfig = { thinkingLevel: 'low' };

  var last = '';
  for (var i = 0; i < 3; i++) {
    var r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key },
      payload: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: config }),
      muteHttpExceptions: true
    });
    var code = r.getResponseCode();
    if (code === 200) {
      var c = (JSON.parse(r.getContentText()).candidates || [])[0];
      var parts = c && c.content && c.content.parts || [];
      var text = parts.filter(function (x) { return !x.thought; }).map(function (x) { return x.text || ''; }).join('');
      if (text) return text;
      last = 'AI가 빈 답을 보냈어요.';
    } else {
      last = code === 429 ? 'AI 사용량이 잠시 찼어요. 1분 뒤에 다시 눌러 주세요.'
        : code === 404 ? 'AI 모델 이름(' + model + ')을 확인해 주세요.'
        : (code === 401 || code === 403) ? 'Gemini API 키를 확인해 주세요.'
        : 'AI 서버 오류예요. (' + code + ')';
      if (code === 400 && config.thinkingConfig) { delete config.thinkingConfig; continue; }
      if (code !== 429 && code < 500) break;
    }
    Utilities.sleep(1500 * (i + 1));
  }
  throw new Error(last);
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** 편집기에서 실행해 Gemini 연결을 확인합니다. */
function testGemini() {
  Logger.log('연결 성공: ' + callGemini_('{"hello":"안녕"} 모양의 JSON으로 짧게 인사해 줘.'));
}

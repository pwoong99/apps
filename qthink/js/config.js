// 수업-평가 설계 도움앱 설정 — Firebase는 방명록과 같은 프로젝트(guestbook-f9d21)를 함께 씁니다.
// 이 앱은 이름이 qthink_ 로 시작하는 컬렉션만 사용합니다. (값이 공개되어도 데이터는 보안 규칙이 지킵니다)
export const VERSION = "v1.31";
export const MAKER = "푸르이든";
export const firebaseConfig = {
  apiKey: "AIzaSyBv05KWLt2Jay-xJ8N1f3kbQbwn16hmpzQ",
  authDomain: "guestbook-f9d21.firebaseapp.com",
  projectId: "guestbook-f9d21",
  storageBucket: "guestbook-f9d21.firebasestorage.app",
  messagingSenderId: "744826110052",
  appId: "1:744826110052:web:4c3d44a078d6107aea1f71"
};
// 로그인할 수 있는 학교 구글 계정 주소와 첫 관리자 (firestore.rules에도 같은 값이 있어요)
export const ALLOWED_DOMAIN = "ai.jne.kr";
export const ROOT_ADMINS = ["pwoong99@ai.jne.kr"];

// App Check(reCAPTCHA Enterprise) 사이트 키 — 넣으면 켜집니다. 공개되어도 되는 값이에요.
export const APP_CHECK_KEY = "";

export const BANDS = ["1~2", "3~4", "5~6"];
export const bandOf = g => (g <= 2 ? "1~2" : g <= 4 ? "3~4" : "5~6");
export const SUBJECTS = {
  "1~2": ["국어", "수학", "바른 생활", "슬기로운 생활", "즐거운 생활"],
  "3~4": ["국어", "사회", "도덕", "수학", "과학", "음악", "미술", "체육", "영어"],
  "5~6": ["국어", "사회", "도덕", "수학", "과학", "실과", "음악", "미술", "체육", "영어"]
};
export const ROLES = { pending: "승인 대기", head: "학년부장", reviewer: "평가 담당", admin: "관리자" };
export const STATUS = { draft: "작성 중", requested: "검토 요청", revise: "보완 요청", approved: "승인" };

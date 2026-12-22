# 수업-평가 설계 도움앱 (Q-THINK)

주소: https://pwoong99.github.io/apps/qthink/ (체험판: 끝에 `?demo`) · 만든이: 푸르이든

학년부장이 10단계를 따라 수업-평가 설계안을 완성하고 한글(hwpx)·PDF로 내려받는 앱입니다.
구상도의 Next.js·Supabase·Vercel 대신 GitHub Pages + Firebase(guestbook-f9d21, AI 서버는 Cloud Functions)로 만들었습니다.

## 처음 설정
1. Firebase(guestbook) → Firestore → 규칙: `firestore.rules` 전체를 붙여 넣고 게시 (방명록·legend-rpg 규칙 포함)
2. Authentication → 로그인 방법 → Google 사용 설정
3. Authentication → 설정 → 승인된 도메인 → `pwoong99.github.io` 추가
4. pwoong99@ai.jne.kr 로 로그인 → [기준 자료 처음 넣기]
5. AI 서버: guestbook 프로젝트를 Blaze 요금제로 바꾼 뒤 shell.cloud.google.com 에서
   `git clone --depth 1 https://github.com/pwoong99/apps && bash apps/qthink/server/deploy.sh`
   (처음 한 번. 서버 코드가 바뀌면 다시 실행)
6. 앱의 [관리자 → AI 연결]에서 Gemini 키 등록 (pwoong99@ai.jne.kr만)
7. [관리자 → 단원 구성]에서 지도서 요약 파일(md) 넣기

## Gemini 키 보안
- 등록: 관리자 화면 → (구글 로그인 재확인) → 서버 `qthinkKey` → 쓸 수 있는 키인지 확인 → Secret Manager. 예전 키는 폐기, 다시 볼 수 없음
- 서버 전용 서비스 계정 `qthink-ai`는 DB와 이 키 하나만 다룸
- 키는 Google Secret Manager(`GEMINI_API_KEY`)에만 있음. 저장소·DB·화면·기록에 없음
- 승인된 학교 구글 계정만 호출, 역할은 매번 DB에서 확인, 지시문은 서버가 만듦
- 한 사람 하루 100회, 전체 하루 400회, 서버 최대 3대 (`server/index.js` 맨 위 C)
- App Check: `js/config.js`의 APP_CHECK_KEY와 `server/index.js`의 requireAppCheck로 켬
- 키를 바꿀 때: 관리자 화면에서 새 키 등록 → AI Studio에서 옛 키 삭제
- 시험: `cd server && npm ci && node test.js`

## 파일
| 파일 | 하는 일 |
|---|---|
| `js/config.js` | Firebase 정보, 허용 도메인, 첫 관리자, 버전 |
| `js/store.js` | 저장소 (Firebase / 체험판) |
| `js/logic.js` | K-DOT 규칙 판정, 애매한 표현, 시범 채점 비교, 자동 점검 |
| `js/steps.js`, `js/app.js` | 1~10단계 화면, 저장·AI·검토 |
| `js/admin.js` | 관리자 화면 |
| `js/guide.js` | 지도서 요약(md)을 단원 자료로 나누고 단계·AI마다 필요한 부분 고르기 |
| `js/ai.js`, `server/` | AI 호출과 AI 서버 |
| `js/export.js`, `data/hwpx.json` | 한글·PDF 출력 |
| `data/seed.json` | 처음 기준 자료 (이후에는 DB에서 읽고 관리자 화면에서 고침) |
| `data/standards.json` | 2022 개정 초등 성취기준 611개 (교육부 고시 제2022-33호 별책 2) |
| `data/sample.json` | 예시 설계안 (6학년 과학 별자리) |

## 데이터 (모두 qthink_ 로 시작)
`qthink_users` 역할·학년 / `qthink_ref` 기준 자료 / `qthink_standards` 교과_학년군별 성취기준 / `qthink_units` 학년_교과별 단원 구성 /
`qthink_plans` 설계안 (하위: `versions` 변경 기록, `comments` 검토 의견, `grades` 시범 채점) / `qthink_bank` 피드백 문장 은행 / `qthink_logs` AI 사용 기록

학생 이름·성적·실제 답안은 저장하지 않습니다.
지도서 요약은 저작물이라 이 공개 저장소에 올리지 않습니다. DB(`qthink_units`)에만 넣습니다.

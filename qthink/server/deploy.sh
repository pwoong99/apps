#!/usr/bin/env bash
# Google Cloud Shell(shell.cloud.google.com)에서 처음 한 번 실행합니다. 서버 코드가 바뀌었을 때도 다시 실행하면 됩니다.
# Gemini 키는 여기서 넣지 않습니다. 끝난 뒤 앱의 [관리자 → AI 연결]에서 등록합니다.
set -euo pipefail
P=guestbook-f9d21
SA="qthink-ai@$P.iam.gserviceaccount.com"
S=GEMINI_API_KEY
cd "$(dirname "$0")/.."
FB="npx --yes firebase-tools@13"
echo "1/4 로그인 확인"
gcloud projects describe "$P" >/dev/null 2>&1 || { echo "이 계정으로는 $P 프로젝트를 열 수 없어요. 프로젝트 주인 계정으로 Cloud Shell을 열어 주세요."; exit 1; }
$FB projects:list 2>/dev/null | grep -q "$P" || $FB login --no-localhost
$FB projects:list | grep -q "$P" || { echo "이 계정에는 $P 프로젝트가 보이지 않아요. 프로젝트 주인 계정으로 로그인해 주세요."; exit 1; }
echo "2/4 키 보관함과 서버 전용 계정"
gcloud services enable secretmanager.googleapis.com iam.googleapis.com --project "$P" --quiet
gcloud secrets describe "$S" --project "$P" >/dev/null 2>&1 || gcloud secrets create "$S" --replication-policy=automatic --project "$P" --quiet
gcloud iam service-accounts describe "$SA" --project "$P" >/dev/null 2>&1 || gcloud iam service-accounts create qthink-ai --display-name "qthink AI server" --project "$P" --quiet
again() { for i in 1 2 3 4 5 6; do "$@" >/dev/null 2>/tmp/qthink-err && return 0; sleep 5; done; cat /tmp/qthink-err; return 1; } # 새 계정이 알려지기까지 잠시 걸릴 수 있음
# 이 계정은 DB와 이 키 하나만 다룰 수 있습니다
for R in roles/datastore.user roles/logging.logWriter; do again gcloud projects add-iam-policy-binding "$P" --member "serviceAccount:$SA" --role "$R" --condition=None --quiet; done
for R in roles/secretmanager.secretAccessor roles/secretmanager.secretVersionManager; do again gcloud secrets add-iam-policy-binding "$S" --member "serviceAccount:$SA" --role "$R" --project "$P" --quiet; done
echo "3/4 준비"
(cd server && npm ci --no-audit --no-fund)
echo "4/4 올리기"
ONLY=functions:qthink
read -rp "보안 규칙(firestore.rules)도 함께 게시할까요? 콘솔에서 따로 고친 규칙은 덮어써져요. (y/N) " R
[[ "$R" == y ]] && ONLY="$ONLY,firestore:rules"
code() { curl -s -m 60 -o /dev/null -w '%{http_code}' "https://asia-northeast3-$P.cloudfunctions.net/$1" || true; } # 켜져 있으면 빈 요청에 400으로 답함
alive() { local c=; for i in 1 2 3 4; do c=$(code "$1"); [[ "$c" == 400 ]] && return 0; sleep 8; done; echo "$1 서버의 답: $c"; return 1; }
bound() { [[ -n "$(gcloud functions describe qthinkAI --gen2 --region asia-northeast3 --project "$P" --format='value(serviceConfig.secretEnvironmentVariables)' 2>/dev/null)" ]]; }
R=0; $FB deploy --only "$ONLY" --project "$P" || R=$?
if bound; then # 예전 키 연결이 남아 있으면 AI 서버만 지우고 새로 만듭니다 (저장된 자료와 키는 그대로)
  echo "예전 키 연결이 남아 있어 AI 서버를 새로 만들어요."
  $FB functions:delete qthinkAI --region asia-northeast3 --project "$P" --force
  R=0; $FB deploy --only functions:qthink --project "$P" || R=$?
fi
[[ "$R" == 0 ]] || { echo "올리지 못했어요. 위의 빨간 Error 부분을 캡처해 주세요."; exit 1; }
echo "서버가 켜졌는지 확인하고 있어요"
alive qthinkAI && alive qthinkKey || { echo "올렸지만 서버가 켜지지 않았어요. 이 화면을 캡처해 주세요."; exit 1; }
echo "끝났어요. 서버 두 개가 모두 켜졌어요. 키를 등록한 적이 있으면 앱에서 [연결 확인하고 켜기]를, 처음이면 [관리자 → AI 연결]에서 키 등록을 해 주세요."

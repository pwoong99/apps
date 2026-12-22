#!/usr/bin/env bash
# Google Cloud Shell(shell.cloud.google.com)에서 실행합니다. 키는 화면에 보이지 않게 입력받아 Secret Manager에만 넣습니다.
set -euo pipefail
P=guestbook-f9d21
cd "$(dirname "$0")/.."
FB="npx --yes firebase-tools@13"
echo "1/4 로그인 확인"
$FB projects:list 2>/dev/null | grep -q "$P" || $FB login --no-localhost
$FB projects:list | grep -q "$P" || { echo "이 계정에는 $P 프로젝트가 보이지 않아요. 프로젝트 주인 계정으로 로그인해 주세요."; exit 1; }
echo "2/4 Gemini 키"
if $FB functions:secrets:get GEMINI_API_KEY --project "$P" >/dev/null 2>&1; then read -rp "이미 넣은 키가 있어요. 새 키로 바꿀까요? (y/N) " A; else A=y; fi
if [[ "$A" == y ]]; then
  read -rsp "Gemini API 키를 붙여 넣고 Enter (화면에 보이지 않아요): " K; echo
  [[ -n "$K" ]] || { echo "키가 비어 있어요."; exit 1; }
  printf '%s' "$K" | $FB functions:secrets:set GEMINI_API_KEY --data-file - --project "$P"; unset K
fi
echo "3/4 준비"
(cd server && npm ci --no-audit --no-fund)
echo "4/4 올리기"
ONLY=functions:qthink
read -rp "보안 규칙(firestore.rules)도 함께 게시할까요? 콘솔에서 따로 고친 규칙은 덮어써져요. (y/N) " R
[[ "$R" == y ]] && ONLY="$ONLY,firestore:rules"
$FB deploy --only "$ONLY" --project "$P"
echo "끝났어요. 앱의 [관리자 → AI 연결]에서 연결을 확인해 주세요."

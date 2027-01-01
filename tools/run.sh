#!/bin/sh
# 앱 코드를 그대로 쓰는 점검 도구를 실행한다. 사용: sh tools/run.sh read-bodies 기록.jsonl
cd "$(dirname "$0")/.." && mkdir -p node_modules/.tools && node_modules/.bin/rolldown "tools/$1.ts" -p node -f esm -o "node_modules/.tools/$1.mjs" >/dev/null && n=$1 && shift && exec node "node_modules/.tools/$n.mjs" "$@"

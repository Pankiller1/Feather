#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in
  debug) variant=Debug ;;
  release) variant=Release ;;
  *) echo "Usage: bash scripts/build-apk.sh debug|release" >&2; exit 2 ;;
esac

marker=$(mktemp)
trap 'rm -f "$marker"' EXIT
(cd android && ./gradlew ":app:package$variant" --rerun ":app:assemble$variant")
apk="android/app/build/outputs/apk/$1/app-$1.apk"
if [[ ! -f "$apk" || -L "$apk" || ! "$apk" -nt "$marker" ]]; then
  echo "未确认本次生成的已签名 APK，保留旧包。" >&2
  exit 1
fi
node scripts/publish-apk.mjs "$1"

#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mode=${1:-build}
case "$mode" in
  build|bundle) ;;
  *) echo "Usage: pnpm desktop:dmg [build|bundle]" >&2; exit 2 ;;
esac

target=src-tauri/target
output="$target/release/bundle/dmg"
version=$(node -p "require('./src-tauri/tauri.conf.json').version")
marker=$(mktemp)
trap 'rm -f "$marker"' EXIT
CI=true npx @tauri-apps/cli@2 "$mode" --bundles app,dmg --ci

fresh=()
for file in "$output"/Feather_"${version}"_*.dmg; do
  if [[ -f "$file" && ! -L "$file" && "$file" -nt "$marker" ]]; then
    fresh+=("$file")
  fi
done
if [[ ${#fresh[@]} != 1 ]]; then
  echo "无法唯一确认新生成的 Feather DMG，跳过清理。" >&2
  exit 1
fi
keep=${fresh[0]}
hdiutil verify "$keep"
find "$target" -type f -iname 'Feather_[0-9]*.dmg' ! -path "$keep" -print -delete
echo "已保留 $keep"

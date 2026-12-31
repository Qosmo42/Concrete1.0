#!/usr/bin/env bash
# Install a clean, self-contained Skill directory without copying local tasks.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
target="${CODEX_HOME:-$HOME/.codex}/skills/living-poem"
public=0
if [[ "${1:-}" == --public ]]; then
  public=1
  shift
  [[ "${1:-}" == --target ]] || { echo '公开导出需要 --target 指定新目录' >&2; exit 2; }
fi
case "${1:-}" in
  -h|--help) echo "用法：bash install.sh [--target 自定义路径/living-poem] 或 bash install.sh --public --target 新目录"; exit 0 ;;
  --target) [[ $# == 2 && -n "$2" ]] || { echo '请指定安装目录' >&2; exit 2; }; target="$2" ;;
  '') ;;
  *) echo '未知参数，请使用 --help' >&2; exit 2 ;;
esac
[[ "$target" == /* ]] || target="$PWD/$target"
if [[ $public == 1 && -e "$target" ]]; then
  echo "公开导出请使用新目录，避免混入已有文件" >&2
  exit 1
fi
if [[ "$root" -ef "$target" ]]; then
  echo "已安装，沿用现有目录：$target"
  exit 0
fi
if [[ -L "$target" || ( -e "$target" && ! -d "$target" ) ]]; then
  echo "目标已占用，未覆盖：$target" >&2
  exit 1
fi
parent="$(dirname "$target")"
mkdir -p "$parent"
stage="$(mktemp -d "$parent/.living-poem.XXXXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
export COPYFILE_DISABLE=1 LC_ALL=C
cd "$root"
files=(SKILL.md README.md LICENSE THIRD_PARTY_NOTICES.md install.sh .env.example .gitignore
  providers.example.json agents/openai.yaml assets/fonts/{LXGWWenKai-Regular.ttf,OpenMono-Regular.ttf,OFL.txt,OpenMono-OFL.txt}
  assets/lettering/F*-anchor.png assets/lettering/F*-master.jpg assets/lettering/{style-preview.jpg,LICENSE,profiles.json}
  assets/music/{README.md,catalog.json,chinatown.mp3,folk.mp3,ripples.mp3,taohua.mp3,wuxia-healing.mp3,wuxia-pipa.mp3}
  dependencies/gushi_k12/manifest.json dependencies/digital-human-media/{LICENSE,NOTICE.md}
  dependencies/handle-drawn-ancient-poems-illustrations/{SKILL.md,source.json,references/child-enlightenment-visual-contract.md}
  docs/*.md examples/{poem,scene}.json references/*.md scripts/*.py scripts/setup.sh scripts/requirements.txt
  scripts/media_api/*.py scripts/pinyin/{*.mjs,package.json,pnpm-lock.yaml,readings.json} tests/test_*.py)
if [[ $public == 1 ]]; then
  [[ ! -f AGENTS.md ]] || files+=(AGENTS.md)
else
  for file in dependencies/gushi_k12/{collections,poems,poems_highschool,poetTimelines}.json \
              assets/style-reference/{father-daughter,mother-son,series-watercolor}.png; do
    [[ ! -f "$file" ]] || files+=("$file")
  done
fi
for file in "${files[@]}"; do
  [[ -f "$file" && ! -L "$file" ]] || { echo "缺少常规文件：$file" >&2; exit 1; }
done
tar -cf - "${files[@]}" |
  tar -C "$stage" -xf -
if [[ $public == 1 ]]; then
  python3 "$stage/scripts/validate_package.py" --public
fi
if [[ -d "$target" ]]; then
  while IFS= read -r -d '' file; do
    if ! cmp -s "$file" "$target/${file#"$stage"/}"; then
      echo "目标已有其他内容，未覆盖。请用 --target 指定新目录：$target" >&2
      exit 1
    fi
  done < <(find "$stage" -type f -print0)
  echo "已安装，无需重复安装：$target"
else
  mv "$stage" "$target"
  echo "已安装：$target"
fi

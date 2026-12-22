#!/bin/bash
# Dựng lại từ điển sau khi sửa bo_sung.tsv. Cần: git, python3, Rust (cargo).
set -e; cd "$(dirname "$0")"; export NGUON="$PWD/nguon_du_lieu"; mkdir -p "$NGUON/ov"
command -v kindling-cli >/dev/null || cargo install kindling-mobi
[ -d "$NGUON/thichhoc-dict" ] || git clone --depth 1 https://github.com/thichhoc-org/thichhoc-dict "$NGUON/thichhoc-dict"
if [ ! -s "$NGUON/ov/star_anhviet.tab" ]; then
  [ -d "$NGUON/tudien" ] || git -c gc.auto=0 clone --depth 1 --filter=blob:none --no-checkout https://github.com/catusf/tudien "$NGUON/tudien"
  for f in star_anhviet.tab TudienAnhVietBeta-Inflections.txt; do git -C "$NGUON/tudien" show HEAD:dict/$f > "$NGUON/ov/$f"; done
fi
export TEN_TD="${TEN_TD:-dic_engviet_truongdn}"; rm -rf ra; python3 xay_dung.py ra
kindling-cli build ra/tudien.opf -o "$TEN_TD.mobi" --no-embed-source

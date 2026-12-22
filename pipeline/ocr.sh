#!/bin/bash
# OCR an image-only PDF page by page into work/ocr/<id>/pNNNN.txt (resumable)
id="$1"; pdf="$2"; out=${TNPSC_WORK:-work}/ocr/$id; mkdir -p "$out"
n=$(pdfinfo "$pdf" | awk '/^Pages/{print $2}')
for ((i=1;i<=n;i++)); do
  t=$(printf "%s/p%04d" "$out" "$i")
  [ -s "$t.txt" ] && continue
  pdftoppm -f $i -l $i -r 200 -gray -png "$pdf" "$t" >/dev/null 2>&1
  img=$(ls "$t"*.png 2>/dev/null | head -1)
  [ -n "$img" ] && OMP_THREAD_LIMIT=1 tesseract "$img" "$t" -l eng --psm 1 >/dev/null 2>&1
  rm -f "$t"*.png
  [ -f "$t.txt" ] || echo "" > "$t.txt"
done
echo "DONE $id"

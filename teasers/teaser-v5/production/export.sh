#!/bin/zsh
# Both framings are rendered from the same 1280 x 832 desktop session.
# Each has its own camera, occlusion, lens, caption positions and safe areas.
set -euo pipefail
cd "${0:A:h}/.."
export PATH=/opt/homebrew/bin:$PATH
mkdir -p work audio
node production/check-data.mjs
node production/plates.mjs
zsh production/build.sh
if [[ ! -s audio/score.wav || audio/score.py -nt audio/score.wav ]]; then
    python3.12 audio/score.py > work/score.log
fi
export DESKTOP_FILM=1
encode_film() {
    local master_w=$1 master_h=$2 target_w=$3 part=$4 quality=$5 rate=$6
    local out="SHRINCS-Desktop-${part}"
    printf 'Rendering %s\n' "$out"
    work/render "$master_w" "$master_h" 32 60 0 2040 |
      ffmpeg -hide_banner -loglevel warning -y \
      -f rawvideo -pixel_format rgba -video_size "${master_w}x${master_h}" -framerate 60 -i - -i audio/score.wav \
      -map 0:v:0 -map 1:a:0 -vf "scale=${target_w}:1080:flags=lanczos+accurate_rnd:out_color_matrix=bt709" \
      -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
      -c:v libx264 -profile:v high -level:v 4.2 -crf "$quality" -preset medium -threads 7 \
      -maxrate "$rate" -bufsize 30M -g 120 -keyint_min 60 -sc_threshold 0 \
      -c:a aac -ar 48000 -b:a 256k -movflags +faststart \
      -metadata title="SHRINCS Explained · One public key. Two ways to sign." "work/${part}-encoded.mp4"
    mv "work/${part}-encoded.mp4" "$out.mp4"
    ffmpeg -loglevel error -y -ss 33.7167 -i "$out.mp4" -frames:v 1 -update 1 -q:v 1 "$out-Cover.jpg"
}
case "${1:-both}" in
  X) encode_film 1920 1440 1440 X 14 16M ;;
  Wide) encode_film 2304 1296 1920 Wide 14 18M ;;
  both) encode_film 1920 1440 1440 X 14 16M
        encode_film 2304 1296 1920 Wide 14 18M ;;
  *) print -u2 'Usage: zsh production/export.sh [X|Wide|both]';exit 1;;
esac

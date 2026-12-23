#!/bin/zsh
# One camera traversal. Both exports take their frames directly from the GPU.
set -euo pipefail
cd "${0:A:h}/.."
export PATH=/opt/homebrew/bin:$PATH
zsh production/build.sh
common=(-map 0:v:0 -map 1:a:0 -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709
  -c:v libx264 -profile:v high -preset fast -g 120 -keyint_min 60 -sc_threshold 0 -c:a aac -ar 48000
  -b:a 256k -movflags +faststart -metadata title="SHRINCS Explained — Flip One Bit")
work/render 1620 14 60 0 1200 | ffmpeg -loglevel warning -y \
  -f rawvideo -pixel_format rgba -video_size 1620x1620 -framerate 60 -i - -i audio/score.wav \
  "${common[@]}" -vf 'scale=1080:1080:flags=lanczos+accurate_rnd:out_color_matrix=bt709' \
  -crf 15 -maxrate 15M -bufsize 27M -level:v 4.2 -threads 4 'SHRINCS-Explained-X.mp4' \
  "${common[@]}" -vf 'scale=1620:1620:flags=lanczos+accurate_rnd:out_color_matrix=bt709' \
  -crf 13 -level:v 5.1 -threads 5 'SHRINCS-Explained-Master.mp4'
ffmpeg -loglevel error -y -ss 1.066667 -i 'SHRINCS-Explained-Master.mp4' -frames:v 1 -update 1 -q:v 1 SHRINCS-Cover.jpg

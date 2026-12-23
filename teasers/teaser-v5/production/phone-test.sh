#!/bin/zsh
# An intentionally constrained local transcode for phone-size quality control.
# The dimensions and bit rate are a test condition chosen for this film.
set -euo pipefail
cd "${0:A:h}/.."
export PATH=/opt/homebrew/bin:$PATH
part=${1:-X}
if [[ "$part" == Wide ]]; then
    proxy="854:480"
    small="320:180"
else
    proxy="720:540"
    small="320:240"
fi
base="work/${part}-proxy"
ffmpeg -loglevel error -y -xerror -i "SHRINCS-Desktop-${part}.mp4" -an \
   -vf "fps=30,scale=${proxy}:flags=bicubic,setsar=1" -pix_fmt yuv420p -c:v libx264 \
   -threads 3 -g 60 -preset veryfast -b:v 1150k -maxrate 1400k -bufsize 2300k -movflags +faststart "$base.mp4"
# This sample includes all key UI details, not only titles.
ffmpeg -loglevel error -y -xerror -i "$base.mp4" -an \
   -vf "select='eq(n,4)+eq(n,53)+eq(n,98)+eq(n,188)+eq(n,251)+eq(n,282)+eq(n,348)+eq(n,393)+eq(n,471)+eq(n,506)+eq(n,548)+eq(n,596)+eq(n,649)+eq(n,734)+eq(n,798)+eq(n,829)+eq(n,861)+eq(n,891)+eq(n,937)+eq(n,1018)',scale=${small}:flags=bicubic,tile=4x5:padding=3:color=white" \
   -frames:v 1 -update 1 -q:v 1 "$base.jpg"

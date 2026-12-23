#!/bin/zsh
# Quick stills from anywhere in the final take. Argument 1 is in seconds.
set -euo pipefail
cd "${0:A:h}/.."
export PATH=/opt/homebrew/bin:$PATH
second=${1:-1.7}
frame=$(python3.12 -c 'import sys;print(max(0,min(2039,round(60*float(sys.argv[1])))))' "$second")
if [[ ${2:-X} == Wide ]]; then
    width=1920
else
    width=1440
fi
zsh production/build.sh >work/testbuild.log
export DESKTOP_FILM=1
work/render "$width" 1080 16 60 "$frame" 1 |
   ffmpeg -loglevel error -y -f rawvideo -pixel_format rgba -s "${width}x1080" -i - -frames:v 1 -update 1 "work/proof-$frame-$width.png"
print "Saved work/proof-$frame-$width.png"

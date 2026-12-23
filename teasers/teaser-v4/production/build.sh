#!/bin/zsh
set -eu
cd "${0:A:h}/.."
export PATH=/opt/homebrew/bin:$PATH
mkdir -p work
python3.12 production/type.py
clang++ -O3 -std=c++20 -fobjc-arc -framework Foundation -framework CoreGraphics -framework Metal -framework MetalKit -framework ImageIO production/main.mm -o work/render

#!/usr/bin/env bash
# Install the singer locally. No songs, scores or credentials go in this directory.
set -euo pipefail
cd "$(dirname "$0")/../.."
for cmd in uv curl tar sha256sum ffmpeg; do command -v "$cmd" >/dev/null || { echo "Missing $cmd"; exit 1; }; done
mkdir -p tmp/voicevox
cd tmp/voicevox
ln -sfn "$(command -v ffmpeg)" ffmpeg
fetch() {
  local name=${1##*/} hash=$2
  if ! echo "$hash  $name" | sha256sum -c - >/dev/null 2>&1; then
    curl --retry 2 --max-time 180 -fsSL "$1" -o "$name.part"
    echo "$hash  $name.part" | sha256sum -c -
    mv "$name.part" "$name"
  fi
}

case "$(uname -sm)" in
  'Darwin arm64')
    platform=macosx_11_0_arm64
    wheel_hash=1c3a1c01aa41e560f704c4888d3fb93bf1ee1393cc5ee8417e2a6bd8ca26e2ef
    runtime=osx-arm64
    runtime_hash=96d7ea1928a0a15485492d37621387df50f40a792e2a6817d4df73ecd18571f2
    ext=dylib ;;
  'Linux x86_64')
    platform=manylinux_2_34_x86_64
    wheel_hash=82f50527485c938381fb42c5959b0ae0decb8f6d6885ca8cf408ca0762f47013
    runtime=linux-x64
    runtime_hash=72b5287fdd48dc833a9929f6e9e3826e793b54ce1202181be93f63823a222f58
    ext=so ;;
  *) echo 'Use Apple Silicon or Linux x86-64.' >&2; exit 1 ;;
esac

base=https://github.com/VOICEVOX
wheel=voicevox_core-0.17.1-cp310-abi3-$platform.whl
ort=voicevox_onnxruntime-$runtime-1.17.3
fetch "$base/voicevox_core/releases/download/0.17.1/$wheel" "$wheel_hash"
fetch "$base/onnxruntime-builder/releases/download/voicevox_onnxruntime-1.17.3/$ort.tgz" "$runtime_hash"
fetch "$base/voicevox_vvm/releases/download/0.17.1/s0.vvm" e97971e3d9c0feaf7a373a5b13b905a885731ce61eef489857055a6631030038
fetch https://github.com/r9y9/open_jtalk/releases/download/v1.11.1/open_jtalk_dic_utf_8-1.11.tar.gz fe6ba0e43542cef98339abdffd903e062008ea170b04e7e2a35da805902f382a
tar -xzf "$ort.tgz"
tar -xzf open_jtalk_dic_utf_8-1.11.tar.gz
ln -sfn "$ort/lib/libvoicevox_onnxruntime.$ext" runtime
if [[ ! -x .venv/bin/python ]]; then uv venv --python 3.12 .venv; fi
uv pip install --python .venv/bin/python "$wheel" numpy==2.3.5 scipy==1.17.0 mido==1.3.3

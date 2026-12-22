#!/usr/bin/env bash
# Prepare the pinned overlays without modifying the Docker image or model files.
set -euo pipefail
cd "$(dirname "$0")"
source runtime.env
case ${1:-} in thor|spark) ;; *) echo "usage: ./prepare.sh thor|spark" >&2; exit 2 ;; esac
mkdir -p .runtime/{overlay,cache,models}
root=$PWD
docker image inspect "$image" >/dev/null 2>&1 || docker pull --platform linux/arm64 "$image"
tmp=$(mktemp -d)
cid=$(docker create --entrypoint /bin/true "$image")
trap 'docker rm "$cid" >/dev/null; rm -rf "$tmp"' EXIT
src="$lib/model_executor"
docker cp "$cid:$src/models/muse_glimmer.py" - | tar -xO > "$tmp/original"
docker cp "$cid:$src/kernels/linear/nvfp4/marlin.py" - | tar -xO > "$tmp/marlin"
docker cp "$cid:$lib/v1/attention/backends/flash_attn.py" - | tar -xO > "$tmp/flash_attn"
patch -s --fuzz=0 -o "$tmp/flash_attn.py" "$tmp/flash_attn" < flash_attn.patch
patch -s --fuzz=0 -o "$tmp/muse_glimmer.py" "$tmp/original" < thor.patch
patch -s --fuzz=0 -o "$tmp/marlin.py" "$tmp/marlin" < dual.patch

# Enable FA4 FP8 on SM110 and size KV pages for the DFlash draft.
docker cp "$cid:$lib/vllm_flash_attn/cute/interface.py" - | tar -xO > "$tmp/fp8_cute_interface.py"
docker cp "$cid:$lib/v1/attention/backends/fa_utils.py" - | tar -xO > "$tmp/fp8_fa_utils.py"
docker cp "$cid:$lib/platforms/interface.py" - | tar -xO > "$tmp/platform_interface"
replace_once() { # file old new
  python3 - "$tmp/$1" "$2" "$3" <<'PY'
import sys
p, old, new = sys.argv[1:]
s = open(p).read()
if s.count(old) != 1:
    sys.exit(f"{p}: expected one match for {old!r}")
open(p, "w").write(s.replace(old, new))
PY
}
replace_once fp8_cute_interface.py \
  'assert arch // 10 == 10, "FP8 is only supported on SM100' \
  'assert arch // 10 in [10, 11], "FP8 is only supported on SM100'
replace_once fp8_fa_utils.py \
  'fa_version == 4 and current_platform.is_device_capability_family(100)' \
  'fa_version == 4 and (current_platform.is_device_capability_family(100) or current_platform.is_device_capability_family(110))'
patch -s --fuzz=0 -o "$tmp/fp8_platform_interface.py" "$tmp/platform_interface" < fp8_page.patch
(
 cd "$tmp"
 sha256sum -c "$root/fp8.sha256"
 echo 'f56d637d79895318c36384037fcdcabb3874d40c0ac5f197c2aaf3d28efdd690  muse_glimmer.py' | sha256sum -c -
 echo '56cf40744f2fdd4fccaea3aa89b7842960878676358871197167f320f4aa15b8  flash_attn.py' | sha256sum -c -
 echo '3dd341bd42d4f66877fee62e3f2032d1d6cecba3cfe7284a1e68aec49f2e189a  marlin.py' | sha256sum -c -
)
mv "$tmp/"*.py .runtime/overlay/
if [[ $1 == thor ]]; then
 mkdir -p .runtime/cu130
 cd .runtime/cu130
 if ! sha256sum --quiet -c "$root/cu130.sha256" >/dev/null 2>&1; then
  curl -fsSL --retry 3 "$wheel" -o "$tmp/cu130.whl"
  echo "9086c9a02e8290f317f2592e54178a6f14eff684e762c7985b744748c41372bd  $tmp/cu130.whl" | sha256sum -c -
  unzip -jo "$tmp/cu130.whl" 'vllm/*stable_libtorch.abi3.so' 'vllm/vllm_flash_attn/_vllm_fa2_C.abi3.so'
  sha256sum -c "$root/cu130.sha256"
 fi
fi

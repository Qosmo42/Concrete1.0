#!/usr/bin/env bash
# Reproduce the project CUDA/TensorRT development tree without system changes.
set -euo pipefail
python - <<'PYENV'
from pathlib import Path
import sys

if sys.version_info[:2] != (3, 10) or not Path(sys.prefix, "conda-meta").is_dir():
    raise SystemExit("Activate the project's Python 3.10 Conda environment before running install.sh")
PYENV
here=$(cd "$(dirname "$0")" && pwd)
sdk_root=${DIFFUSION_SDK_ROOT:-$HOME/.local/opt/diffusion-sdk-12.8.1}
pkg_cache=${XDG_CACHE_HOME:-$HOME/.cache}/diffusion-nvidia-debs
mkdir -p "$pkg_cache" "$sdk_root"

while read -r checksum relative; do
    pkg="$pkg_cache/${relative##*/}"
    if ! test -f "$pkg" || ! echo "$checksum  $pkg" | sha256sum --check --status; then
        curl --fail --location --retry 4 --continue-at - --output "$pkg.partial" \
            "https://developer.download.nvidia.com/compute/cuda/repos/$relative"
        if ! echo "$checksum  $pkg.partial" | sha256sum --check --status; then
            rm -f -- "$pkg.partial"
            echo "SHA256 verification failed for $relative" >&2
            exit 1
        fi
        mv "$pkg.partial" "$pkg"
    fi
    DPKG_DEB_THREADS_MAX=2 dpkg-deb --extract "$pkg" "$sdk_root"
done < "$here/nvidia-packages.sha256"

# The official CPython 3.10 extension searches ../tensorrt_libs via RUNPATH.
# Keep its import available in diffusion-sim even when SDK CLI paths are inactive.
bindings="$sdk_root/usr/lib/python3.10/dist-packages"
if [[ ! -e "$bindings/tensorrt_libs" ]]; then
    ln -s ../../x86_64-linux-gnu "$bindings/tensorrt_libs"
fi
python - "$bindings" <<'PY'
import sys
import sysconfig
from pathlib import Path

Path(sysconfig.get_path("purelib"), "diffusion-tensorrt-sdk.pth").write_text(sys.argv[1] + "\n")
PY

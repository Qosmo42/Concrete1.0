# SPDX-License-Identifier: AGPL-3.0-only
"""Build the Windows native modules using the active CUDA and MSVC tools."""

import argparse
import hashlib
import os
import subprocess
import sys
from pathlib import Path
import torch

root = Path(__file__).resolve().parents[1]
native = root / "native"
work = root / ".work"
http = work / "http"
py = Path(sys.base_prefix)
inc = Path(torch.__file__).parent / "include"


def run(*args, cwd=native):
    print("Building", args[1] if len(args) > 1 else args[0], flush=True)
    subprocess.run(list(map(str, args)), cwd=cwd, check=True)


def extension(path):
    run(sys.executable, "setup.py", "build_ext", "--inplace", "--build-temp", "obj", cwd=path)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--native-only", action="store_true", help="Use an already built EXL3 extension")
    a = p.parse_args()
    if sys.version_info[:2] != (3, 12) or torch.version.cuda != "12.8":
        p.error("Use Python 3.12 and a CUDA 12.8 build of PyTorch")
    if not (http / "httplib.cpp").exists():
        p.error("Run tools/prepare.py first")
    backend = (work / "backend").read_text().strip() if (work / "backend").is_file() else "src"
    if not a.native_only and backend == "src":
        extension(work / "src")
    if not list((work / backend).glob("exllamav3_ext*.pyd")):
        p.error("Missing EXL3 extension")
    flags = [
        "/nologo",
        "/EHsc",
        "/std:c++17",
        "/O2",
        "/MD",
        "/bigobj",
        "/utf-8",
        "/I" + str(py / "include"),
        "/I" + str(inc),
        "/I" + str(http),
    ]
    link = ["/link", "/LIBPATH:" + str(py / "libs"), "/DYNAMICBASE", "/NXCOMPAT"]
    run("cl", "host.cpp", *flags, "/Fe:" + str(root / "glimmer-exl3-cpp.exe"), *link)
    run("cl", "round.cpp", *flags, "/LD", "/Fe:glimmer_round.pyd", *link)
    run(
        "cl",
        "http.cpp",
        http / "httplib.cpp",
        *flags,
        "ws2_32.lib",
        "crypt32.lib",
        "/LD",
        "/Fe:glimmer_http.pyd",
        *link,
    )
    extension(native)
    if "12.0" in os.environ.get("TORCH_CUDA_ARCH_LIST", ""):
        lib = native / "glimmer_qkv.dll"
        run("nvcc", "qkv.cu", "-O3", "-arch=sm_120", "--shared", "--cudart=static", "-o", lib)
        lib.with_suffix(".sha256").write_text(
            hashlib.sha256(lib.read_bytes()).hexdigest(), encoding="ascii"
        )


if __name__ == "__main__":
    main()

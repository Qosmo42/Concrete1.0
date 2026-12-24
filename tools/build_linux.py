# SPDX-License-Identifier: AGPL-3.0-only
"""Build the native Linux x86-64 host, HTTP/round modules, CUDA loop and pinned EXL3 backend."""

import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import sysconfig

ROOT = Path(__file__).resolve().parents[1]
NATIVE = ROOT / "native"
WORK = ROOT / ".work"


def run(*command, cwd=NATIVE):
    print("+", " ".join(map(str, command)), flush=True)
    subprocess.run(list(map(str, command)), cwd=cwd, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument(
        "--native-only", action="store_true", help="Build only project modules, without EXL3"
    )
    group.add_argument(
        "--backend-only", action="store_true", help="Build only the pinned EXL3 extension"
    )
    args = parser.parse_args()
    if sys.platform != "linux":
        parser.error("Linux only. Use build.cmd on Windows.")
    backend = (WORK / "backend").read_text().strip() if (WORK / "backend").is_file() else "src"
    if backend == "release" and args.backend_only:
        parser.error("Release mode already provides the EXL3 extension")
    if not (WORK / "http/httplib.h").is_file() or not (WORK / backend / "exllamav3").is_dir():
        parser.error("Run tools/prepare.py first.")
    import torch
    from torch.utils.cpp_extension import CUDA_HOME

    if not torch.version.cuda or not CUDA_HOME:
        parser.error("CUDA-enabled PyTorch and a matching toolkit with nvcc are required.")
    os.environ.setdefault("MAX_JOBS", "2")
    if not os.environ.get("TORCH_CUDA_ARCH_LIST"):
        if not torch.cuda.is_available():
            parser.error("Set TORCH_CUDA_ARCH_LIST if no GPU is visible at build time.")
        os.environ["TORCH_CUDA_ARCH_LIST"] = "%d.%d" % torch.cuda.get_device_capability()
    arch = os.environ["TORCH_CUDA_ARCH_LIST"]
    print("PyTorch", torch.__version__, "CUDA", CUDA_HOME, "architectures", arch, flush=True)
    os.environ.setdefault("CXXFLAGS", "-g0")
    os.environ.setdefault("CFLAGS", "-g0")
    if not args.backend_only:
        cxx = os.environ.get("CXX", "c++")
        inc = Path(sysconfig.get_path("include"))
        lib = Path(sysconfig.get_config_var("LIBDIR"))
        pyname = sysconfig.get_config_var("LDLIBRARY")
        if not (inc / "Python.h").is_file() or not (lib / pyname).is_file() or ".so" not in pyname:
            parser.error("Install the matching Python development headers and shared libpython.")
        cpp = ["-std=c++20", "-O2", "-g0", "-pthread", "-I" + str(inc)]
        run(
            cxx,
            *cpp,
            "host_linux.cpp",
            f'-DGLIMMER_PYTHON="{sys.executable}"',
            lib / pyname,
            "-Wl,-rpath," + str(lib),
            "-o",
            ROOT / "glimmer-exl3-cpp",
        )
        suffix = sysconfig.get_config_var("EXT_SUFFIX")
        shared = [
            *cpp,
            "-shared",
            "-fPIC",
            "-fvisibility=hidden",
            "-I" + str(Path(torch.__file__).parent / "include"),
        ]
        run(cxx, *shared, "round.cpp", "-o", "glimmer_round" + suffix)
        run(
            cxx,
            *shared,
            "-I" + str(WORK / "http"),
            "http.cpp",
            WORK / "http/httplib.cpp",
            "-o",
            "glimmer_http" + suffix,
        )
        run(sys.executable, "setup.py", "build_ext", "--inplace", "--build-temp", "obj")
        if "12.0" in arch:
            qkv = NATIVE / "glimmer_qkv.so"
            run(
                Path(CUDA_HOME) / "bin/nvcc",
                "qkv.cu",
                "-O3",
                "-arch=sm_120",
                "--shared",
                "-Xcompiler=-fPIC",
                "--cudart=static",
                "-o",
                qkv,
            )
            qkv.with_suffix(".sha256").write_text(
                hashlib.sha256(qkv.read_bytes()).hexdigest(), encoding="ascii"
            )
    if not args.native_only and backend == "src":
        run(
            sys.executable,
            "setup.py",
            "build_ext",
            "--inplace",
            "--build-temp",
            "obj",
            cwd=WORK / "src",
        )


if __name__ == "__main__":
    main()

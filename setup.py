#!/usr/bin/env python3
"""Build BINORYX, and the Capstone it needs, from source with pip.

    pip install .            # or: pip install binoryx

Nothing is downloaded at build time and no external build system is required:
the Capstone C sources are vendored under third_party/capstone and compiled into
the extension alongside the engine. The compiler is chosen per platform (see
detect_platform / CXX_CANDIDATES below): CXX from the environment wins, then
the platform's preferred C++ drivers on PATH — clang++ first on
Android/Termux and macOS, g++ first on desktop Linux and Windows (MinGW) —
with the other driver, a plain c++, versioned names, and finally zig as
fallbacks, so a Termux install that has g++ but no clang++ (or vice versa)
still builds. There is no cmake and no make in the path.

SPDX-License-Identifier: MIT
"""

import os
import shutil
import subprocess
import sys

from setuptools import Extension, setup
from setuptools.command.build_ext import build_ext as _build_ext

HERE = os.path.dirname(os.path.abspath(__file__))
CAPSTONE = os.path.join(HERE, "third_party", "capstone")

# --- platform / compiler detection ---------------------------------------
#
# The platform decides both which C++ driver to look for first and which
# standard library the link needs:
#
#   platform  preferred drivers          C++ stdlib (linked by the driver)
#   android   clang++, then g++, c++     libc++ (clang) / libstdc++ (gcc)
#   macos     clang++, then c++, g++     libc++
#   linux     g++, then clang++, c++     libstdc++
#   windows   g++ (MinGW), clang++, c++  libstdc++ (MinGW) / driver default
#   other     g++, then clang++, c++     driver default
#
# Termux is the reason this is explicit: its Python reports
# sys.platform == "linux", its clang++ links libc++ (there is no
# libstdc++ for the linker to find), and an install may have g++ without
# clang++ or clang++ without g++. Desktop Linux keeps its historical
# g++-first order. MSVC (cl.exe) is not supported: the flags below are
# GCC/Clang-style, so on Windows a MinGW-w64 g++ or LLVM clang++ is needed.


def detect_platform(platform=None, environ=None, isdir=os.path.isdir):
    """'android' | 'windows' | 'macos' | 'linux' | 'other'.

    Android/Termux is checked first because Termux Python reports
    sys.platform == 'linux' (newer CPython may report 'android').
    Arguments are injectable so the logic can be unit-tested by simulation.
    """
    platform = sys.platform if platform is None else platform
    environ = os.environ if environ is None else environ
    if (
        platform == "android"
        or environ.get("TERMUX_VERSION")
        or "com.termux" in environ.get("PREFIX", "")
        or isdir("/data/data/com.termux")
    ):
        return "android"
    if platform.startswith("win"):
        return "windows"
    if platform == "darwin":
        return "macos"
    if platform.startswith("linux"):
        return "linux"
    return "other"


# C++ drivers in order of preference per platform. `zig` is handled last in
# find_cxx because it needs the `c++` subcommand.
_VERSIONED = ["g++-14", "g++-13", "g++-12", "clang++-18", "clang++-17"]
CXX_CANDIDATES = {
    "android": ["clang++", "g++", "c++"] + _VERSIONED,
    "macos": ["clang++", "c++", "g++"] + _VERSIONED,
    "windows": ["g++", "clang++", "c++"] + _VERSIONED,
    "linux": ["g++", "clang++", "c++"] + _VERSIONED,
    "other": ["g++", "clang++", "c++"] + _VERSIONED,
}

_INSTALL_HINTS = {
    "android": "In Termux run: pkg install clang   (or: pkg install gcc)",
    "macos": "Run: xcode-select --install   (or: brew install gcc)",
    "windows": "Install MinGW-w64 g++ (e.g. via MSYS2) or LLVM clang++; "
    "MSVC cl.exe is not supported by this setup.py.",
    "linux": "Install g++ or clang++ (e.g. apt install g++, dnf install gcc-c++).",
    "other": "Install g++ or clang++ with your system package manager.",
}


def compiler_family(cxx):
    """'clang' | 'gnu' (g++) | 'gcc-c' (C driver) | 'zig' | 'c++' | 'other'.

    Scans every token so wrappers like 'ccache clang++' and 'zig c++'
    classify by the real driver.
    """
    tokens = [os.path.basename(t).lower() for t in cxx.split()]
    if "zig" in tokens:
        return "zig"
    for tok in tokens:
        if "clang" in tok:
            return "clang"
        if tok.startswith("g++"):
            return "gnu"
        if tok.startswith("gcc") or tok == "cc":
            return "gcc-c"
        if tok.startswith("c++"):
            return "c++"
    return "other"


def stdlib_link_args(platform_name, cxx):
    """Extra link args for the C++ standard library, usually none.

    The linker is the C++ driver itself (see BuildExt), so it already links
    its own standard library: libc++ for clang++/c++ on Android/Termux and
    macOS, libstdc++ for g++ everywhere (including Termux gcc and MinGW).
    An explicit -lstdc++ is therefore only added where the driver would not
    add it but the library is known to exist:

    - clang++ on desktop GNU/Linux (historical behaviour; libstdc++ is
      present there, and this keeps the link working even if clang was
      configured not to add a stdlib itself), and
    - a C driver (gcc/cc, only reachable via an explicit CXX) on
      Linux/Android/other Unix, where libstdc++ ships with gcc.

    It is never added for clang++/c++/g++ on Android/Termux or macOS:
    those link libc++ (or, for Termux g++, the driver's own libstdc++),
    and a bare -lstdc++ fails the link after the whole engine has compiled
    because there is no such library for the linker to find.
    """
    family = compiler_family(cxx)
    if platform_name == "linux" and family in ("clang", "gcc-c"):
        return ["-lstdc++"]
    if platform_name in ("android", "other") and family == "gcc-c":
        return ["-lstdc++"]
    return []


def find_cxx(platform_name=None, environ=None, which=shutil.which):
    """The C++ driver to build with, or None if none is available.

    An explicit CXX wins over PATH search; if it
    is set but not found that is an error, not a silent fallback to a
    different compiler than the user asked for. Arguments are injectable
    so the logic can be unit-tested by simulation.
    """
    environ = os.environ if environ is None else environ
    for env in ("CXX",):
        v = environ.get(env)
        if v:
            if which(v.split()[0]):
                return v
            raise SystemExit(
                "%s is set to %r but %r was not found on PATH. "
                "Fix %s or unset it to auto-detect a compiler."
                % (env, v, v.split()[0], env)
            )
    if platform_name is None:
        platform_name = detect_platform(environ=environ)
    for name in CXX_CANDIDATES[platform_name]:
        if which(name):
            return name
    if which("zig"):
        return "zig c++"
    return None


def select_compiler(platform_name=None, environ=None, which=shutil.which):
    """(platform, cxx) to build with, or SystemExit with install guidance."""
    if platform_name is None:
        platform_name = detect_platform(environ=environ)
    cxx = find_cxx(platform_name, environ=environ, which=which)
    if not cxx:
        raise SystemExit(
            "BINORYX needs a C++ compiler, but none of %s (or zig) was "
            "found on PATH.\n%s\nOr set CXX to the compiler you want to use."
            % (", ".join(CXX_CANDIDATES[platform_name][:3]), _INSTALL_HINTS[platform_name])
        )
    return platform_name, cxx


def engine_sources():
    out = []
    for root in ("src",):
        for dirpath, _dirs, files in os.walk(os.path.join(HERE, root)):
            for f in files:
                if f.endswith(".cpp"):
                    out.append(os.path.relpath(os.path.join(dirpath, f), HERE))
    return sorted(out)


def capstone_sources():
    out = []
    for sub in ("src", os.path.join("arch", "X86"), os.path.join("arch", "AArch64"),
                os.path.join("arch", "ARM")):
        d = os.path.join(CAPSTONE, sub)
        if not os.path.isdir(d):
            continue
        for f in sorted(os.listdir(d)):
            if f.endswith(".c"):
                out.append(os.path.relpath(os.path.join(d, f), HERE))
    return out


class BuildExt(_build_ext):
    """Compile everything with one driver, picking a working compiler."""

    def build_extensions(self):
        platform_name, cxx = select_compiler()
        print("BINORYX: building with %r on %s" % (cxx, platform_name))
        parts = cxx.split()
        self.compiler.set_executable("compiler_so", " ".join(parts))
        self.compiler.set_executable("compiler_cxx", " ".join(parts))
        self.compiler.set_executable("linker_so", " ".join(parts) + " -shared")
        for ext in self.extensions:
            ext.extra_compile_args = [
                "-std=c++20",
                # The driver override above drops setuptools' default PIC
                # flags for the C sources; without this the Capstone objects
                # cannot link into the shared extension.
                "-fPIC",
                "-O2",
                "-fno-strict-aliasing",
                "-Wno-unused-parameter",
                "-Wno-deprecated-declarations",
                # Only these three architectures are compiled in; Capstone's cs.c
                # registers every arch it was built with.
                # Capstone's own CMake sets these; without SYS_DYN_MEM its
                # allocator pointers stay NULL and cs_open returns CS_ERR_MEMSETUP.
                "-DCAPSTONE_USE_SYS_DYN_MEM",
                "-DCAPSTONE_HAS_X86",
                "-DCAPSTONE_HAS_ARM64",
                "-DCAPSTONE_HAS_ARM",
            ]
            # See stdlib_link_args: the C++ driver links its own stdlib
            # (libc++ on Termux/macOS, libstdc++ for g++), so -lstdc++ is
            # only added on desktop GNU/Linux clang / explicit gcc.
            ext.extra_link_args = stdlib_link_args(platform_name, cxx)
        # A C++ driver rejects `-std=c++20` for a `.c` file, and Capstone is C.
        # Drop the C++-only flags for those sources and keep them for the rest.
        original = self.compiler._compile
        cxx_only = ("-std=c++20",)

        def compile_one(obj, src, ext, cc_args, extra_postargs, pp_opts):
            post = [f for f in (extra_postargs or [])
                    if not (src.endswith(".c") and f in cxx_only)]
            # The extension is language="c++", so setuptools drives every
            # source through the C++ compiler; Capstone's C sources do not
            # compile as C++ (e.g. AArch64Disassembler.c uses enum values
            # unqualified). Force the language per file extension. `-x`
            # only applies to input files after it, so it must go in
            # cc_args (before the source), not extra_postargs (after it).
            cc = list(cc_args or [])
            if src.endswith(".c"):
                cc += ["-x", "c"]
            elif src.endswith((".cpp", ".cc", ".cxx")):
                cc += ["-x", "c++"]
            return original(obj, src, ext, cc, post, pp_opts)

        self.compiler._compile = compile_one
        super().build_extensions()


def main():
    if not os.path.isdir(CAPSTONE):
        raise SystemExit("third_party/capstone is missing; it ships with this package.")

    sources = engine_sources() + capstone_sources()
    # The Cython wrapper is generated at build time from _native.pyx when Cython
    # is available, otherwise a pre-generated _native.c is used.
    pyx = os.path.join(HERE, "python", "binoryx", "_native.pyx")
    # Pre-generated by Cython 3.3.2 (`cython --cplus -3 _native.pyx`) and
    # shipped in the package: builds without Cython available (pip
    # --no-build-isolation on a system without it, or offline) use it
    # directly. With build isolation, Cython comes from pyproject.toml's
    # [build-system] requires and the .pyx is cythonized fresh.
    gen_cpp = os.path.join(HERE, "python", "binoryx", "_native.cpp")
    gen_c = os.path.join(HERE, "python", "binoryx", "_native.c")
    pregenerated = gen_cpp if os.path.exists(gen_cpp) else gen_c
    if os.path.exists(pyx):
        try:
            from Cython.Build import cythonize

            gen = cythonize(
                [pyx],
                language="c++",
                language_level="3",
                build_dir=os.path.join(HERE, "build", "cython"),
                quiet=True,
            )[0].sources
            sources = [os.path.relpath(g, HERE) for g in gen] + sources
        except ImportError:
            if not os.path.exists(pregenerated):
                raise SystemExit(
                    "Cython is needed to build the native module (pip install cython), "
                    "or ship a pre-generated _native.cpp."
                )
            sources = [os.path.relpath(pregenerated, HERE)] + sources
    elif os.path.exists(pregenerated):
        sources = [os.path.relpath(pregenerated, HERE)] + sources
    else:
        raise SystemExit("no _native.pyx and no pre-generated _native.cpp: cannot build")

    ext = Extension(
        "binoryx._native",
        sources=sources,
        include_dirs=[
            os.path.join(HERE, "include"),
            os.path.join(CAPSTONE, "include"),
            CAPSTONE,
            os.path.join(CAPSTONE, "src"),
            os.path.join(CAPSTONE, "arch", "X86"),
            os.path.join(CAPSTONE, "arch", "AArch64"),
            os.path.join(CAPSTONE, "arch", "ARM"),
        ],
        language="c++",
    )
    setup(ext_modules=[ext], cmdclass={"build_ext": BuildExt})


if __name__ == "__main__":
    main()

# # build helpers
try:
    exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'compat.py'), encoding='utf-8').read())
except Exception:
    pass

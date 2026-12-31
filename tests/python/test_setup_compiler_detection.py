#!/usr/bin/env python3
"""Simulated platform x compiler matrix for setup.py compiler detection.

No real Termux/Windows/macOS machine is involved: detect_platform,
find_cxx, select_compiler and stdlib_link_args take injectable
platform/environ/which arguments, and these tests drive them with fakes.
That verifies the *logic*; an actual Termux (Python 3.14) build remains
untested until run on a device.

Run with:  python3 -m pytest tests/python/test_setup_compiler_detection.py
       or: python3 tests/python/test_setup_compiler_detection.py

SPDX-License-Identifier: MIT
"""

import importlib.util
import os
import sys
import types

try:
    import setuptools  # noqa: F401
except ImportError:
    # The detection logic under test does not need setuptools; stub just
    # enough for setup.py to import so this file runs anywhere.
    _st = types.ModuleType("setuptools")
    _st.Extension = object
    _st.setup = lambda **kw: None
    _cmd = types.ModuleType("setuptools.command")
    _be = types.ModuleType("setuptools.command.build_ext")
    _be.build_ext = object
    sys.modules.update(
        {"setuptools": _st, "setuptools.command": _cmd, "setuptools.command.build_ext": _be}
    )

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))

_spec = importlib.util.spec_from_file_location(
    "binoryx_setup_under_test", os.path.join(ROOT, "setup.py")
)
setup_py = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(setup_py)

TERMUX_ENV = {"TERMUX_VERSION": "0.118.0", "PREFIX": "/data/data/com.termux/files/usr"}


def fake_which(available):
    return lambda name: ("/usr/bin/" + name) if name in available else None


def pick(platform, available, environ=None):
    """(cxx, extra_link_args) the build would use on a simulated machine."""
    cxx = setup_py.find_cxx(platform, environ=environ or {}, which=fake_which(available))
    args = setup_py.stdlib_link_args(platform, cxx) if cxx else None
    return cxx, args


# --- platform detection ---------------------------------------------------

def test_detect_android_termux_despite_linux_sys_platform():
    # Termux Python reports sys.platform == "linux"; env/dir must win.
    assert setup_py.detect_platform("linux", TERMUX_ENV, isdir=lambda p: False) == "android"
    assert setup_py.detect_platform(
        "linux", {"PREFIX": "/data/data/com.termux/files/usr"}, isdir=lambda p: False
    ) == "android"
    assert setup_py.detect_platform("linux", {}, isdir=lambda p: True) == "android"
    assert setup_py.detect_platform("android", {}, isdir=lambda p: False) == "android"


def test_detect_desktop_platforms():
    no_dir = lambda p: False  # noqa: E731
    assert setup_py.detect_platform("linux", {}, isdir=no_dir) == "linux"
    assert setup_py.detect_platform("win32", {}, isdir=no_dir) == "windows"
    assert setup_py.detect_platform("darwin", {}, isdir=no_dir) == "macos"
    assert setup_py.detect_platform("freebsd14", {}, isdir=no_dir) == "other"


# --- the matrix: platform x available compilers -> driver + link args -----

def test_termux_with_clang_and_gxx_prefers_clang_no_libstdcxx():
    # libc++: a bare -lstdc++ would fail the link on Termux.
    assert pick("android", {"clang++", "g++", "c++"}) == ("clang++", [])


def test_termux_with_only_gxx_builds_with_gxx():
    # The case the user flagged: Termux without clang++.
    # g++ driver links its own libstdc++; no explicit flag needed.
    assert pick("android", {"g++"}) == ("g++", [])


def test_termux_with_only_cxx_or_versioned():
    assert pick("android", {"c++"}) == ("c++", [])
    assert pick("android", {"g++-13"}) == ("g++-13", [])


def test_termux_with_no_compiler_clear_error():
    assert pick("android", set()) == (None, None)
    try:
        setup_py.select_compiler("android", environ={}, which=fake_which(set()))
    except SystemExit as e:
        msg = str(e)
        assert "needs a C++ compiler" in msg
        assert "pkg install clang" in msg
        assert "pkg install gcc" in msg
    else:
        raise AssertionError("select_compiler should have raised SystemExit")


def test_linux_desktop_unchanged_gxx_first():
    assert pick("linux", {"g++", "clang++", "c++"}) == ("g++", [])
    assert pick("linux", {"c++"}) == ("c++", [])


def test_linux_clang_only_keeps_explicit_libstdcxx():
    # Historical desktop behaviour preserved by the Termux patch.
    assert pick("linux", {"clang++"}) == ("clang++", ["-lstdc++"])


def test_windows_mingw_gxx_first_no_explicit_stdlib():
    assert pick("windows", {"g++", "clang++"}) == ("g++", [])
    assert pick("windows", {"clang++"}) == ("clang++", [])


def test_macos_clang_first_libcxx_no_libstdcxx():
    assert pick("macos", {"clang++", "g++", "c++"}) == ("clang++", [])
    assert pick("macos", {"g++"}) == ("g++", [])


def test_zig_fallback_everywhere():
    for platform in ("android", "linux", "windows", "macos", "other"):
        assert pick(platform, {"zig"}) == ("zig c++", [])


# --- CXX environment -------------------------------------------------------

def test_cxx_env_respected_over_platform_order():
    env = {"CXX": "clang++"}
    assert pick("linux", {"g++", "clang++"}, environ=env) == ("clang++", ["-lstdc++"])
    env = {"CXX": "g++"}
    assert pick("android", {"clang++", "g++"}, environ=env) == ("g++", [])


def test_cxx_env_with_args_and_wrapper():
    env = {"CXX": "ccache clang++"}
    assert pick("android", {"ccache", "clang++"}, environ=env) == ("ccache clang++", [])
    assert setup_py.compiler_family("ccache clang++") == "clang"


def test_cxx_env_set_but_missing_is_clear_error_not_fallback():
    try:
        setup_py.find_cxx("linux", environ={"CXX": "nope++"}, which=fake_which({"g++"}))
    except SystemExit as e:
        assert "CXX is set to 'nope++'" in str(e)
    else:
        raise AssertionError("find_cxx should have raised SystemExit")




def test_explicit_gcc_c_driver_gets_libstdcxx_where_it_exists():
    env = {"CXX": "gcc"}
    assert pick("linux", {"gcc"}, environ=env) == ("gcc", ["-lstdc++"])
    assert pick("android", {"gcc"}, environ=env) == ("gcc", ["-lstdc++"])
    # macOS gcc is a clang alias linking libc++; never force libstdc++.
    assert pick("macos", {"gcc"}, environ=env) == ("gcc", [])


if __name__ == "__main__":
    failures = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn()
                print("PASS", name)
            except Exception as e:  # noqa: BLE001
                failures += 1
                print("FAIL", name, "->", repr(e))
    raise SystemExit(1 if failures else 0)

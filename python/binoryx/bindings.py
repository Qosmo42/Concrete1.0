"""ctypes binding to the BINORYX C ABI.

This module is the only place that knows about the native library. It mirrors
include/binoryx/api/binoryx_c.h exactly; if you change that header, change
this file in the same commit.

SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import ctypes
import ctypes.util
import json
import os
import sys
from typing import Any, Dict, List, Optional

from .exceptions import DecompileError, LibraryNotFound, OptionError

_LIB_CANDIDATES = (
    "libbinoryx.so",
    "libbinoryx.dylib",
    "binoryx.dll",
)


class _Result(ctypes.Structure):
    _fields_ = [
        ("ok", ctypes.c_int),
        ("error_code", ctypes.c_char_p),
        ("error_message", ctypes.c_char_p),
        ("c_source", ctypes.c_char_p),
        ("arch", ctypes.c_char_p),
        ("format", ctypes.c_char_p),
        ("elapsed_ms", ctypes.c_double),
        ("functions_total", ctypes.c_size_t),
        ("functions_complete", ctypes.c_size_t),
        ("instructions_total", ctypes.c_size_t),
        ("warnings", ctypes.c_int),
        ("errors", ctypes.c_int),
        ("coverage", ctypes.c_double),
        ("mean_confidence", ctypes.c_double),
        ("functions_discovered", ctypes.c_size_t),
        ("discovery_ms", ctypes.c_double),
        ("discovery_deadline_hit", ctypes.c_int),
        ("discovery_capped", ctypes.c_int),
        ("opaque", ctypes.c_void_p),
    ]


def _search_paths() -> List[str]:
    here = os.path.dirname(os.path.abspath(__file__))
    roots = [
        os.environ.get("BINORYX_LIBRARY_DIR", ""),
        os.path.join(here, "..", "..", "build"),
        os.path.join(here, "..", "..", "build", "lib"),
        os.path.join(here, "_native"),
        "/usr/local/lib",
        "/usr/lib",
    ]
    out = []
    for r in roots:
        if r:
            out.append(os.path.abspath(r))
    return out


def find_library() -> str:
    """Locate the native engine shared library."""
    explicit = os.environ.get("BINORYX_LIBRARY")
    if explicit:
        if os.path.exists(explicit):
            return explicit
        raise LibraryNotFound("BINORYX_LIBRARY points at a missing file: %s" % explicit)

    for d in _search_paths():
        for name in _LIB_CANDIDATES:
            p = os.path.join(d, name)
            if os.path.exists(p):
                return p

    found = ctypes.util.find_library("binoryx")
    if found:
        return found
    raise LibraryNotFound(
        "libbinoryx could not be found. Install with `pip install .`, build it with "
        "`cmake -S . -B build && cmake --build build`, or set "
        "BINORYX_LIBRARY=/path/to/libbinoryx.so"
    )


def get_engine(library: Optional[str] = None):
    """Return the fastest available engine implementation.

    The Cython extension is used when it was built; otherwise the ctypes
    bindings are used. Both expose the same methods and return the same dicts.
    """
    if library is None:
        try:
            from ._native import CythonEngine  # type: ignore
            return CythonEngine()
        except Exception:
            pass
    return NativeEngine(library)


class NativeEngine:
    """Thin, typed wrapper around one binoryx_context."""

    def __init__(self, library: Optional[str] = None):
        self.library_path = library or find_library()
        self._lib = ctypes.CDLL(self.library_path)
        self._bind()
        self._ctx = self._lib.binoryx_create()
        if not self._ctx:
            raise DecompileError("binoryx_create() failed", code="api.oom")

    # -- binding ---------------------------------------------------------
    def _bind(self) -> None:
        lib = self._lib
        lib.binoryx_create.restype = ctypes.c_void_p
        lib.binoryx_create.argtypes = []
        lib.binoryx_destroy.restype = None
        lib.binoryx_destroy.argtypes = [ctypes.c_void_p]
        lib.binoryx_set_option.restype = ctypes.c_int
        lib.binoryx_set_option.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_char_p]
        lib.binoryx_decompile.restype = ctypes.POINTER(_Result)
        lib.binoryx_decompile.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_char_p]
        lib.binoryx_result_free.restype = None
        lib.binoryx_result_free.argtypes = [ctypes.POINTER(_Result)]
        lib.binoryx_result_json.restype = ctypes.c_char_p
        lib.binoryx_result_json.argtypes = [ctypes.POINTER(_Result)]
        lib.binoryx_capabilities_json.restype = ctypes.c_char_p
        lib.binoryx_capabilities_json.argtypes = []
        lib.binoryx_version.restype = ctypes.c_char_p
        lib.binoryx_version.argtypes = []
        # Progress callback (done, total) in function-passes; optional in
        # older libraries, so bind it only when the symbol exists.
        self._progress_cb = None
        if hasattr(lib, "binoryx_set_progress"):
            lib.binoryx_set_progress.restype = None
            lib.binoryx_set_progress.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p]

    # -- lifecycle -------------------------------------------------------
    def close(self) -> None:
        if getattr(self, "_ctx", None):
            self._lib.binoryx_destroy(self._ctx)
            self._ctx = None

    def __del__(self):
        try:
            self.close()
        except Exception:
            pass

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
        return False

    # -- api -------------------------------------------------------------
    @property
    def version(self) -> str:
        return self._lib.binoryx_version().decode("utf-8", "replace")

    def capabilities(self) -> List[Dict[str, str]]:
        raw = self._lib.binoryx_capabilities_json()
        return json.loads(raw.decode("utf-8") if raw else "[]")

    def set_option(self, key: str, value: Any) -> None:
        rc = self._lib.binoryx_set_option(
            self._ctx, key.encode("utf-8"), str(value).encode("utf-8")
        )
        if rc != 0:
            raise OptionError("unknown option or bad value: %s=%r" % (key, value), code="api.option")

    def set_progress(self, callback) -> bool:
        """Register callback(done, total); returns False if unsupported."""
        if not hasattr(self._lib, "binoryx_set_progress"):
            return False
        if callback is None:
            self._progress_cb = None
            self._lib.binoryx_set_progress(self._ctx, None, None)
            return True
        cb_type = ctypes.CFUNCTYPE(None, ctypes.c_int, ctypes.c_int, ctypes.c_void_p)
        # Keep the trampoline alive for as long as the engine may call it.
        self._progress_cb = cb_type(lambda done, total, _user: callback(done, total))
        self._lib.binoryx_set_progress(
            self._ctx, ctypes.cast(self._progress_cb, ctypes.c_void_p), None
        )
        return True

    def decompile(self, input_file: str, output_file: Optional[str] = None) -> Dict[str, Any]:
        res = self._lib.binoryx_decompile(
            self._ctx,
            str(input_file).encode("utf-8"),
            output_file.encode("utf-8") if output_file else None,
        )
        if not res:
            raise DecompileError("binoryx_decompile() returned NULL", code="api.oom")
        try:
            r = res.contents
            payload = {
                "ok": bool(r.ok),
                "error_code": (r.error_code or b"").decode("utf-8", "replace"),
                "error_message": (r.error_message or b"").decode("utf-8", "replace"),
                "c_source": (r.c_source or b"").decode("utf-8", "replace"),
                "arch": (r.arch or b"").decode("utf-8", "replace"),
                "format": (r.format or b"").decode("utf-8", "replace"),
                "elapsed_ms": r.elapsed_ms,
                "functions_total": r.functions_total,
                "functions_complete": r.functions_complete,
                "instructions_total": r.instructions_total,
                "warnings": r.warnings,
                "errors": r.errors,
                "coverage": r.coverage,
                "mean_confidence": r.mean_confidence,
                "functions_discovered": r.functions_discovered,
                "discovery_ms": r.discovery_ms,
                "discovery_deadline_hit": bool(r.discovery_deadline_hit),
                "discovery_capped": bool(r.discovery_capped),
            }
            detail = self._lib.binoryx_result_json(res)
            if detail:
                try:
                    payload["report"] = json.loads(detail.decode("utf-8"))
                except ValueError:
                    payload["report"] = {}
            return payload
        finally:
            self._lib.binoryx_result_free(res)

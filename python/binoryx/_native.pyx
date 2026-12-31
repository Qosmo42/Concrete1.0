# cython: language_level=3
"""Compiled accelerator for the BINORYX C ABI.

This module is optional. When it is built, `binoryx` uses it instead of the
ctypes bindings: it calls the same C functions through Cython-generated C, so
there is no ctypes marshalling on the hot path. The public behaviour is
identical, and `python/binoryx/bindings.py` falls back to ctypes when this
extension is not present.

Build it with:  pip install .  (setup.py compiles this module)

SPDX-License-Identifier: MIT
"""

from libc.stdlib cimport free, malloc
from libc.string cimport memcpy, strlen

cdef extern from "binoryx/api/binoryx_c.h":
    ctypedef struct binoryx_result:
        int ok
        const char *error_code
        const char *error_message
        const char *c_source
        const char *arch
        const char *format
        double elapsed_ms
        size_t functions_total
        size_t functions_complete
        size_t instructions_total
        int warnings
        int errors
        double coverage
        double mean_confidence
        size_t functions_discovered
        double discovery_ms
        int discovery_deadline_hit
        int discovery_capped
        void *opaque

    ctypedef struct binoryx_context

    ctypedef void (*binoryx_progress_fn)(int done, int total, void *user)

    binoryx_context *binoryx_create()
    void binoryx_destroy(binoryx_context *ctx)
    void binoryx_set_progress(binoryx_context *ctx, binoryx_progress_fn fn, void *user)
    int binoryx_set_option(binoryx_context *ctx, const char *key, const char *value)
    binoryx_result *binoryx_decompile(binoryx_context *ctx, const char *input_file, const char *output_file) nogil
    void binoryx_result_free(binoryx_result *res)
    const char *binoryx_result_json(const binoryx_result *res)
    const char *binoryx_capabilities_json()
    const char *binoryx_version()


cdef bytes _b(value):
    if value is None:
        return b""
    if isinstance(value, bytes):
        return value
    return str(value).encode("utf-8")


cdef str _s(const char *p):
    if p == NULL:
        return ""
    return p.decode("utf-8", "replace")


cdef void _progress_trampoline(int done, int total, void *user) noexcept with gil:
    # Engine worker threads may call this; acquire the GIL before touching
    # the Python callback kept alive by CythonEngine._progress_cb.
    cdef object callback = <object>user
    if callback is not None:
        try:
            callback(done, total)
        except Exception:
            pass


cdef class CythonEngine:
    """Same surface as binoryx.bindings.NativeEngine, without ctypes."""

    cdef binoryx_context *_ctx
    cdef public object library_path
    cdef object _progress_cb

    def __cinit__(self, library=None):
        self._ctx = binoryx_create()
        if self._ctx == NULL:
            raise MemoryError("binoryx_create() failed")
        self.library_path = library or "<statically linked>"

    def __dealloc__(self):
        if self._ctx != NULL:
            binoryx_destroy(self._ctx)
            self._ctx = NULL

    def close(self):
        if self._ctx != NULL:
            binoryx_destroy(self._ctx)
            self._ctx = NULL

    @property
    def version(self):
        return _s(binoryx_version())

    def capabilities(self):
        import json
        return json.loads(_s(binoryx_capabilities_json()) or "[]")

    def set_option(self, key, value):
        if isinstance(value, bool):
            value = "1" if value else "0"
        if binoryx_set_option(self._ctx, _b(key), _b(value)) != 0:
            raise ValueError("unknown option or bad value: %s=%r" % (key, value))

    def set_progress(self, callback):
        self._progress_cb = callback
        if callback is None:
            binoryx_set_progress(self._ctx, NULL, NULL)
        else:
            binoryx_set_progress(self._ctx, _progress_trampoline,
                             <void *><object>callback)
        return True

    def decompile(self, input_file, output_file=None):
        import json
        cdef binoryx_result *res
        cdef bytes out = _b(output_file) if output_file else b""
        cdef bytes inp = _b(input_file)
        cdef const char *out_ptr = NULL
        cdef const char *in_ptr = inp
        if output_file:
            out_ptr = out
        # Release the GIL so progress callbacks from engine worker threads
        # can acquire it instead of deadlocking against this call.
        with nogil:
            res = binoryx_decompile(self._ctx, in_ptr, out_ptr)
        if res == NULL:
            raise MemoryError("binoryx_decompile() returned NULL")
        try:
            payload = {
                "ok": bool(res.ok),
                "error_code": _s(res.error_code),
                "error_message": _s(res.error_message),
                "c_source": _s(res.c_source),
                "arch": _s(res.arch),
                "format": _s(res.format),
                "elapsed_ms": res.elapsed_ms,
                "functions_total": res.functions_total,
                "functions_complete": res.functions_complete,
                "instructions_total": res.instructions_total,
                "warnings": res.warnings,
                "errors": res.errors,
                "coverage": res.coverage,
                "mean_confidence": res.mean_confidence,
                "functions_discovered": res.functions_discovered,
                "discovery_ms": res.discovery_ms,
                "discovery_deadline_hit": bool(res.discovery_deadline_hit),
                "discovery_capped": bool(res.discovery_capped),
            }
            detail = _s(binoryx_result_json(res))
            if detail:
                try:
                    payload["report"] = json.loads(detail)
                except ValueError:
                    payload["report"] = {}
            return payload
        finally:
            binoryx_result_free(res)

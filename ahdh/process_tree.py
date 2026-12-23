"""Own a Windows process tree for the lifetime of a task."""

import ctypes as c
from ctypes import wintypes as w
import time

kernel = c.WinDLL("kernel32", use_last_error=True)


def api(name, result, *arguments):
    call = getattr(kernel, name)
    call.restype = result
    call.argtypes = arguments
    return call


create = api("CreateJobObjectW", w.HANDLE, c.c_void_p, w.LPCWSTR)
set_info = api("SetInformationJobObject", w.BOOL, w.HANDLE, c.c_int, c.c_void_p, w.DWORD)
query_info = api("QueryInformationJobObject", w.BOOL, w.HANDLE, c.c_int, c.c_void_p, w.DWORD, c.c_void_p)
open_process = api("OpenProcess", w.HANDLE, w.DWORD, w.BOOL, w.DWORD)
assign = api("AssignProcessToJobObject", w.BOOL, w.HANDLE, w.HANDLE)
terminate = api("TerminateJobObject", w.BOOL, w.HANDLE, w.UINT)
close = api("CloseHandle", w.BOOL, w.HANDLE)


class BasicLimits(c.Structure):
    _fields_ = [
        ("process_time", c.c_longlong), ("job_time", c.c_longlong), ("flags", w.DWORD),
        ("min_working_set", c.c_size_t), ("max_working_set", c.c_size_t),
        ("process_limit", w.DWORD), ("affinity", c.c_size_t),
        ("priority", w.DWORD), ("scheduling", w.DWORD),
    ]


class ExtendedLimits(c.Structure):
    _fields_ = [("basic", BasicLimits), ("io_counters", c.c_ulonglong * 6),
                ("process_memory_limit", c.c_size_t), ("job_memory_limit", c.c_size_t),
                ("peak_process_memory", c.c_size_t), ("peak_job_memory", c.c_size_t)]


class Accounting(c.Structure):
    _fields_ = [("times", c.c_longlong * 4), ("faults", w.DWORD), ("processes", w.DWORD),
                ("active", w.DWORD), ("terminated", w.DWORD)]


class ProcessTree:
    def __enter__(self):
        self.handle = create(None, None)
        if not self.handle:
            raise c.WinError(c.get_last_error())
        limits = ExtendedLimits()
        limits.basic.flags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if not set_info(self.handle, 9, c.byref(limits), c.sizeof(limits)):
            error = c.WinError(c.get_last_error())
            close(self.handle)
            raise error
        return self

    def add(self, pid):
        handle = open_process(0x101, False, pid)  # PROCESS_SET_QUOTA | PROCESS_TERMINATE
        if not handle:
            raise c.WinError(c.get_last_error())
        try:
            if not assign(self.handle, handle):
                raise c.WinError(c.get_last_error())
        finally:
            close(handle)

    def peak_commit_bytes(self):
        result = ExtendedLimits()
        if query_info(self.handle, 9, c.byref(result), c.sizeof(result), None):
            return result.peak_job_memory or None
        return None

    def stop(self):
        if not terminate(self.handle, 1):
            raise c.WinError(c.get_last_error())
        deadline = time.monotonic() + 10
        while True:
            result = Accounting()
            if not query_info(self.handle, 1, c.byref(result), c.sizeof(result), None):
                raise c.WinError(c.get_last_error())
            if not result.active:
                return
            if time.monotonic() >= deadline:
                raise TimeoutError("Windows no confirmó la salida de los procesos de la tarea.")
            time.sleep(0.05)

    def __exit__(self, *_):
        close(self.handle)

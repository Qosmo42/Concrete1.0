"""Win32 process inventory and timeout-bounded local IPC; no UI automation."""
import contextlib
import ctypes as C
from ctypes import wintypes as W
import os
import time
from .errors import AgentError

INVALID = C.c_void_p(-1).value

def kernel():
    if os.name != "nt": raise AgentError("WINDOWS_REQUIRED", "Live FL control requires Windows")
    k = C.WinDLL("kernel32", use_last_error=True)
    signatures = {
        "OpenProcess": ([W.DWORD, W.BOOL, W.DWORD], W.HANDLE),
        "QueryFullProcessImageNameW": ([W.HANDLE, W.DWORD, W.LPWSTR, C.POINTER(W.DWORD)], W.BOOL),
        "CloseHandle": ([W.HANDLE], W.BOOL),
        "CreateToolhelp32Snapshot": ([W.DWORD, W.DWORD], W.HANDLE),
        "CreateFileW": ([W.LPCWSTR, W.DWORD, W.DWORD, W.LPVOID, W.DWORD, W.DWORD, W.HANDLE], W.HANDLE),
        "WaitNamedPipeW": ([W.LPCWSTR, W.DWORD], W.BOOL),
        "GetNamedPipeServerProcessId": ([W.HANDLE, C.POINTER(W.ULONG)], W.BOOL),
        "CreateEventW": ([W.LPVOID, W.BOOL, W.BOOL, W.LPCWSTR], W.HANDLE),
        "WaitForSingleObject": ([W.HANDLE, W.DWORD], W.DWORD),
        "GetOverlappedResult": ([W.HANDLE, W.LPVOID, C.POINTER(W.DWORD), W.BOOL], W.BOOL),
        "CancelIoEx": ([W.HANDLE, W.LPVOID], W.BOOL),
        "ReadFile": ([W.HANDLE, W.LPVOID, W.DWORD, C.POINTER(W.DWORD), W.LPVOID], W.BOOL),
        "WriteFile": ([W.HANDLE, W.LPCVOID, W.DWORD, C.POINTER(W.DWORD), W.LPVOID], W.BOOL),
        "CreateMutexW": ([W.LPVOID, W.BOOL, W.LPCWSTR], W.HANDLE),
        "ReleaseMutex": ([W.HANDLE], W.BOOL),
        "GetExitCodeProcess": ([W.HANDLE, C.POINTER(W.DWORD)], W.BOOL),
    }
    for name, (args, result) in signatures.items():
        fn = getattr(k, name); fn.argtypes, fn.restype = args, result
    return k

class ProcessEntry(C.Structure):
    _fields_ = [("dwSize", W.DWORD), ("cntUsage", W.DWORD), ("th32ProcessID", W.DWORD),
                ("th32DefaultHeapID", C.c_size_t), ("th32ModuleID", W.DWORD), ("cntThreads", W.DWORD),
                ("th32ParentProcessID", W.DWORD), ("pcPriClassBase", W.LONG), ("dwFlags", W.DWORD), ("szExeFile", W.WCHAR * 260)]

class Overlapped(C.Structure):
    _fields_ = [("Internal", C.c_size_t), ("InternalHigh", C.c_size_t), ("Offset", W.DWORD), ("OffsetHigh", W.DWORD), ("hEvent", W.HANDLE)]

def process_path(pid):
    k = kernel(); h = k.OpenProcess(0x1000, False, pid)
    if not h: raise AgentError("PROCESS_ACCESS_DENIED", "Cannot inspect target process", {"pid": pid, "winerror": C.get_last_error()})
    try:
        path = C.create_unicode_buffer(32768); count = W.DWORD(len(path))
        if not k.QueryFullProcessImageNameW(h, 0, path, C.byref(count)): raise AgentError("PROCESS_QUERY_FAILED", "Cannot read target executable")
        return path.value
    finally: k.CloseHandle(h)

def process_created_filetime(pid):
    """Kernel creation identity for owned-session records, not just a reusable PID."""
    k = kernel()
    k.GetProcessTimes.argtypes = [W.HANDLE, C.POINTER(W.FILETIME), C.POINTER(W.FILETIME), C.POINTER(W.FILETIME), C.POINTER(W.FILETIME)]
    k.GetProcessTimes.restype = W.BOOL
    h = k.OpenProcess(0x1000, False, pid)
    if not h:
        raise AgentError("PROCESS_ACCESS_DENIED", "Cannot inspect process creation time", {"pid": pid, "winerror": C.get_last_error()})
    try:
        created, exited, system, user = W.FILETIME(), W.FILETIME(), W.FILETIME(), W.FILETIME()
        if not k.GetProcessTimes(h, C.byref(created), C.byref(exited), C.byref(system), C.byref(user)):
            raise AgentError("PROCESS_QUERY_FAILED", "Cannot read process creation identity", {"pid": pid})
        return (created.dwHighDateTime << 32) | created.dwLowDateTime
    finally:
        k.CloseHandle(h)

def alive(pid):
    if os.name != "nt":
        try: os.kill(pid, 0); return True
        except OSError: return False
    k = kernel(); h = k.OpenProcess(0x1000, False, pid)
    if not h: return False
    try:
        code = W.DWORD(); return bool(k.GetExitCodeProcess(h, C.byref(code)) and code.value == 259)
    finally: k.CloseHandle(h)

def sessions():
    k = kernel(); h = k.CreateToolhelp32Snapshot(2, 0)
    if h == INVALID: raise AgentError("PROCESS_QUERY_FAILED", "Cannot enumerate processes")
    k.Process32FirstW.argtypes = k.Process32NextW.argtypes = [W.HANDLE, C.POINTER(ProcessEntry)]
    k.Process32FirstW.restype = k.Process32NextW.restype = W.BOOL
    result = []
    try:
        e = ProcessEntry(); e.dwSize = C.sizeof(e); ok = k.Process32FirstW(h, C.byref(e))
        while ok:
            if e.szExeFile.lower() == "fl64.exe":
                try: result.append({"pid": e.th32ProcessID, "executable": process_path(e.th32ProcessID)})
                except AgentError as ex: result.append({"pid": e.th32ProcessID, "error": ex.as_dict()})
            ok = k.Process32NextW(h, C.byref(e))
    finally: k.CloseHandle(h)
    return result

@contextlib.contextmanager
def instance_lock(pid, timeout=30):
    k = kernel(); h = k.CreateMutexW(None, False, "Local\\fl-agent-v1-instance-%d" % pid)
    if not h: raise AgentError("LOCK_FAILED", "Cannot create instance lock")
    status = k.WaitForSingleObject(h, int(timeout * 1000))
    if status not in (0, 0x80):
        k.CloseHandle(h); raise AgentError("INSTANCE_BUSY", "Another CLI operation owns this FL instance")
    try: yield
    finally: k.ReleaseMutex(h); k.CloseHandle(h)

class Pipe:
    def __init__(self, pid, timeout=30):
        self.pid, self.deadline, self.k, self.handle = pid, time.monotonic() + timeout, kernel(), None
        name = r"\\.\pipe\fl-agent-control-v1-%d" % pid
        while time.monotonic() < self.deadline:
            h = self.k.CreateFileW(name, 0xC0000000, 0, None, 3, 0x40000000, None)
            if h != INVALID:
                self.handle = h; break
            error = C.get_last_error()
            if error not in (2, 231): raise AgentError("PIPE_OPEN_FAILED", "Cannot connect to bridge", {"winerror": error})
            if error == 2: raise AgentError("BRIDGE_NOT_CONNECTED", "Run session attach for the target PID")
            self.k.WaitNamedPipeW(name, min(100, self.remaining_ms()))
        if self.handle is None: raise AgentError("INSTANCE_BUSY", "Bridge is processing another request")
        actual = W.ULONG()
        if not self.k.GetNamedPipeServerProcessId(self.handle, C.byref(actual)) or actual.value != pid:
            self.close(); raise AgentError("PIPE_PID_MISMATCH", "IPC server does not belong to target FL process")

    def remaining_ms(self): return max(1, int((self.deadline - time.monotonic()) * 1000))

    def io(self, data=None, size=0):
        writing = data is not None
        buf = C.create_string_buffer(data, len(data)) if writing else C.create_string_buffer(size)
        total, pos = len(data) if writing else size, 0
        while pos < total:
            if time.monotonic() >= self.deadline: raise AgentError("IPC_TIMEOUT", "Request outcome is indeterminate; reread state before retrying", {"state_may_have_changed": True})
            event = self.k.CreateEventW(None, True, False, None)
            if not event: raise AgentError("IPC_ERROR", "Cannot allocate I/O event")
            ov = Overlapped(); ov.hEvent = event; done = W.DWORD()
            try:
                fn = self.k.WriteFile if writing else self.k.ReadFile
                ok = fn(self.handle, C.byref(buf, pos), total - pos, C.byref(done), C.byref(ov))
                if not ok:
                    err = C.get_last_error()
                    if err != 997: raise AgentError("IPC_DISCONNECTED", "Bridge disconnected; request outcome may be indeterminate", {"winerror": err, "state_may_have_changed": True})
                    if self.k.WaitForSingleObject(event, self.remaining_ms()) != 0:
                        self.k.CancelIoEx(self.handle, C.byref(ov))
                        self.k.GetOverlappedResult(self.handle, C.byref(ov), C.byref(done), True)
                        raise AgentError("IPC_TIMEOUT", "Request outcome is indeterminate; do not blindly replay it", {"state_may_have_changed": True})
                    if not self.k.GetOverlappedResult(self.handle, C.byref(ov), C.byref(done), False): raise AgentError("IPC_DISCONNECTED", "Bridge closed during I/O", {"state_may_have_changed": True})
                if done.value == 0: raise AgentError("IPC_DISCONNECTED", "Bridge closed the pipe", {"state_may_have_changed": True})
                pos += done.value
            finally: self.k.CloseHandle(event)
        return None if writing else buf.raw

    def close(self):
        if self.handle is not None: self.k.CloseHandle(self.handle); self.handle = None
    def __enter__(self): return self
    def __exit__(self, *unused): self.close()

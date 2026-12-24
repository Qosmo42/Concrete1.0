"""Windows system calls used by the platform layer (ctypes only: no extra packages).

Everything here runs only on Windows. The module imports on any system so that its pure parts (the ACL reader, the
user-identity derivation) can be tested anywhere; calling a Windows function elsewhere raises
PlatformFeatureUnavailable. Written against the documented Win32 API; see CROSS_PLATFORM_ROADMAP.md for what has been
verified on a real Windows machine (until the owner's device test, nothing)."""
from __future__ import annotations

import hashlib
import os
import re
from typing import Callable, Dict, List, Optional, Tuple

from backend.platform_support import PlatformFeatureUnavailable

ON_WINDOWS = os.name == "nt"  # the real system, never a patched sys.platform (tests simulate other systems)

if ON_WINDOWS:  # pragma: no cover - Windows only
    import ctypes
    from ctypes import wintypes

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    advapi32 = ctypes.WinDLL("advapi32", use_last_error=True)

    HANDLE = wintypes.HANDLE
    DWORD = wintypes.DWORD
    BOOL = wintypes.BOOL
    LPVOID = ctypes.c_void_p
    PDWORD = ctypes.POINTER(DWORD)

    class SECURITY_ATTRIBUTES(ctypes.Structure):
        _fields_ = [("nLength", DWORD), ("lpSecurityDescriptor", LPVOID), ("bInheritHandle", BOOL)]

    class OVERLAPPED(ctypes.Structure):
        _fields_ = [("Internal", ctypes.c_size_t), ("InternalHigh", ctypes.c_size_t), ("Offset", DWORD),
                    ("OffsetHigh", DWORD), ("hEvent", HANDLE)]

    class FILETIME(ctypes.Structure):
        _fields_ = [("dwLowDateTime", DWORD), ("dwHighDateTime", DWORD)]

    class CREDENTIAL_ATTRIBUTEW(ctypes.Structure):
        _fields_ = [("Keyword", wintypes.LPWSTR), ("Flags", DWORD), ("ValueSize", DWORD), ("Value", LPVOID)]

    class CREDENTIALW(ctypes.Structure):
        _fields_ = [("Flags", DWORD), ("Type", DWORD), ("TargetName", wintypes.LPWSTR), ("Comment", wintypes.LPWSTR),
                    ("LastWritten", FILETIME), ("CredentialBlobSize", DWORD), ("CredentialBlob", LPVOID),
                    ("Persist", DWORD), ("AttributeCount", DWORD), ("Attributes", ctypes.POINTER(CREDENTIAL_ATTRIBUTEW)),
                    ("TargetAlias", wintypes.LPWSTR), ("UserName", wintypes.LPWSTR)]

    PCREDENTIALW = ctypes.POINTER(CREDENTIALW)

    def _sig(fn, restype, *argtypes):
        fn.restype = restype
        fn.argtypes = list(argtypes)
        return fn

    _sig(kernel32.GetCurrentProcess, HANDLE)
    _sig(kernel32.OpenProcess, HANDLE, DWORD, BOOL, DWORD)
    _sig(kernel32.CloseHandle, BOOL, HANDLE)
    _sig(kernel32.GetExitCodeProcess, BOOL, HANDLE, PDWORD)
    _sig(kernel32.TerminateProcess, BOOL, HANDLE, wintypes.UINT)
    _sig(kernel32.LocalFree, LPVOID, LPVOID)
    _sig(kernel32.GetTickCount64, ctypes.c_ulonglong)
    _sig(kernel32.LockFileEx, BOOL, HANDLE, DWORD, DWORD, DWORD, DWORD, ctypes.POINTER(OVERLAPPED))
    _sig(kernel32.UnlockFileEx, BOOL, HANDLE, DWORD, DWORD, DWORD, ctypes.POINTER(OVERLAPPED))
    _sig(kernel32.CreateNamedPipeW, HANDLE, wintypes.LPCWSTR, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD,
         ctypes.POINTER(SECURITY_ATTRIBUTES))
    _sig(kernel32.CreateFileW, HANDLE, wintypes.LPCWSTR, DWORD, DWORD, LPVOID, DWORD, DWORD, HANDLE)
    _sig(kernel32.GetNamedPipeClientProcessId, BOOL, HANDLE, ctypes.POINTER(wintypes.ULONG))
    _sig(kernel32.GetNamedPipeServerProcessId, BOOL, HANDLE, ctypes.POINTER(wintypes.ULONG))
    _sig(kernel32.WaitNamedPipeW, BOOL, wintypes.LPCWSTR, DWORD)
    _sig(advapi32.OpenProcessToken, BOOL, HANDLE, DWORD, ctypes.POINTER(HANDLE))
    _sig(advapi32.GetTokenInformation, BOOL, HANDLE, ctypes.c_int, LPVOID, DWORD, PDWORD)
    _sig(advapi32.ConvertSidToStringSidW, BOOL, LPVOID, ctypes.POINTER(wintypes.LPWSTR))
    _sig(advapi32.ConvertStringSidToSidW, BOOL, wintypes.LPCWSTR, ctypes.POINTER(LPVOID))
    _sig(advapi32.ConvertStringSecurityDescriptorToSecurityDescriptorW, BOOL, wintypes.LPCWSTR, DWORD,
         ctypes.POINTER(LPVOID), ctypes.POINTER(wintypes.ULONG))
    _sig(advapi32.ConvertSecurityDescriptorToStringSecurityDescriptorW, BOOL, LPVOID, DWORD, DWORD,
         ctypes.POINTER(wintypes.LPWSTR), ctypes.POINTER(wintypes.ULONG))
    _sig(advapi32.GetNamedSecurityInfoW, DWORD, wintypes.LPCWSTR, ctypes.c_int, DWORD, ctypes.POINTER(LPVOID),
         ctypes.POINTER(LPVOID), ctypes.POINTER(LPVOID), ctypes.POINTER(LPVOID), ctypes.POINTER(LPVOID))
    _sig(advapi32.SetNamedSecurityInfoW, DWORD, wintypes.LPWSTR, ctypes.c_int, DWORD, LPVOID, LPVOID, LPVOID, LPVOID)
    _sig(advapi32.GetSecurityDescriptorDacl, BOOL, LPVOID, ctypes.POINTER(BOOL), ctypes.POINTER(LPVOID),
         ctypes.POINTER(BOOL))
    _sig(advapi32.CredWriteW, BOOL, PCREDENTIALW, DWORD)
    _sig(advapi32.CredReadW, BOOL, wintypes.LPCWSTR, DWORD, DWORD, ctypes.POINTER(PCREDENTIALW))
    _sig(advapi32.CredDeleteW, BOOL, wintypes.LPCWSTR, DWORD, DWORD)
    _sig(advapi32.CredEnumerateW, BOOL, wintypes.LPCWSTR, DWORD, PDWORD, ctypes.POINTER(ctypes.POINTER(PCREDENTIALW)))
    _sig(advapi32.CredFree, None, LPVOID)

# Win32 constants (documented values)
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
PROCESS_TERMINATE = 0x0001
TOKEN_QUERY = 0x0008
TOKEN_USER_CLASS = 1
STILL_ACTIVE = 259
ERROR_ACCESS_DENIED = 5
ERROR_INVALID_PARAMETER = 87
ERROR_LOCK_VIOLATION = 33
ERROR_NOT_FOUND = 1168
ERROR_PIPE_BUSY = 231
ERROR_FILE_NOT_FOUND = 2
LOCKFILE_FAIL_IMMEDIATELY = 0x1
LOCKFILE_EXCLUSIVE_LOCK = 0x2
SE_FILE_OBJECT = 1
OWNER_SECURITY_INFORMATION = 0x1
DACL_SECURITY_INFORMATION = 0x4
PROTECTED_DACL_SECURITY_INFORMATION = 0x80000000
SDDL_REVISION_1 = 1
CRED_TYPE_GENERIC = 1
CRED_PERSIST_LOCAL_MACHINE = 2
CRED_MAX_BLOB = 5 * 512
PIPE_ACCESS_DUPLEX = 0x3
FILE_FLAG_OVERLAPPED = 0x40000000
FILE_FLAG_FIRST_PIPE_INSTANCE = 0x00080000
PIPE_TYPE_MESSAGE = 0x4
PIPE_READMODE_MESSAGE = 0x2
PIPE_REJECT_REMOTE_CLIENTS = 0x8
PIPE_UNLIMITED_INSTANCES = 255
GENERIC_READ = 0x80000000
GENERIC_WRITE = 0x40000000
OPEN_EXISTING = 3
SECURITY_SQOS_PRESENT = 0x00100000
SECURITY_IDENTIFICATION = 0x00010000  # the server may identify the client, never act as it
INVALID_HANDLE_VALUE = -1
DETACHED_PROCESS = 0x00000008
CREATE_NEW_PROCESS_GROUP = 0x00000200
CREATE_NO_WINDOW = 0x08000000

# Principals allowed on an owner-only file besides the owner: the system itself and the administrators, the Windows
# counterpart of root being able to read a 0600 file on Linux.
SYSTEM_SID = "S-1-5-18"
ADMINISTRATORS_SID = "S-1-5-32-544"
_SDDL_ALIASES = {"SY": SYSTEM_SID, "BA": ADMINISTRATORS_SID}


def _require() -> None:
    if not ON_WINDOWS:
        raise PlatformFeatureUnavailable("Windows system calls", "This code path runs only on Windows.")


def _win_error(what: str) -> OSError:  # pragma: no cover - Windows only
    err = ctypes.get_last_error()
    exc = ctypes.WinError(err)
    exc.strerror = f"{what}: {exc.strerror}"
    return exc


# ------------------------------------------------------------------------------------------------ pure helpers


def user_id_from_sid(sid: str) -> int:
    """A stable number standing for a Windows user (stored where Linux stores the uid). Security decisions compare the
    full SID, never this number."""
    return int(hashlib.sha256(sid.encode("ascii")).hexdigest()[:7], 16)


_ACE_RE = re.compile(r"\(([^;()]*);([^;()]*);([^;()]*);([^;()]*);([^;()]*);([^;()]*)(?:;[^()]*)?\)")


def resolve_sddl_sid(token: str) -> str:
    """The full SID for an SDDL SID token. Windows writes some accounts as two-letter aliases even when they are the
    current user: the built-in Administrator account (RID 500, the account GitHub's Windows runners use) appears as
    'LA'. Windows itself resolves the alias; a token it cannot resolve is returned unchanged and is never allowed."""
    if token.startswith("S-"):
        return token
    if token in _SDDL_ALIASES:
        return _SDDL_ALIASES[token]
    if not ON_WINDOWS:
        return token
    psid = LPVOID()  # pragma: no cover - Windows only
    if not advapi32.ConvertStringSidToSidW(token, ctypes.byref(psid)):
        return token
    try:
        out = wintypes.LPWSTR()
        if not advapi32.ConvertSidToStringSidW(psid, ctypes.byref(out)):
            return token
        try:
            return str(out.value)
        finally:
            kernel32.LocalFree(ctypes.cast(out, LPVOID))
    finally:
        kernel32.LocalFree(psid)


def sddl_access_problem(sddl: str, user_sid: str, resolve: Optional[Callable[[str], str]] = None) -> Optional[str]:
    """Reads an SDDL security descriptor and returns None when only `user_sid`, SYSTEM and the administrators can
    access the object, otherwise a short description of who else can (for example 'BU:FR'). Every SID token is
    compared as a full SID (`resolve`, default resolve_sddl_sid); problems are reported as written in the SDDL."""
    resolve = resolve or resolve_sddl_sid
    owner_m = re.search(r"O:([^:()]+?)(?=[GDS]:|$)", sddl)
    owner = owner_m.group(1) if owner_m else None
    owner = resolve(owner) if owner else None
    allowed = {user_sid, SYSTEM_SID, ADMINISTRATORS_SID}
    dacl_m = re.search(r"D:([^()]*)((?:\([^()]*\))*)", sddl)
    if dacl_m is None:
        return "no access list"
    flags, aces = dacl_m.group(1), dacl_m.group(2)
    if "NO_ACCESS_CONTROL" in flags:
        return "no access list (everyone has access)"
    problems: List[str] = []
    if owner is not None and owner not in allowed:
        problems.append(f"owner {owner}")
    for ace_type, ace_flags, rights, _obj, _inh, sid in _ACE_RE.findall(aces):
        if ace_type not in ("A", "OA", "XA", "ZA"):  # deny and audit entries never widen access
            continue
        if "IO" in ace_flags:  # inherit-only: applies to children created later, not to this object
            continue
        principal = (owner or sid) if sid == "OW" else resolve(sid)
        if principal not in allowed:
            problems.append(f"{sid}:{rights}")
    return ", ".join(problems) if problems else None


def owner_only_sddl(user_sid: str, *, directory: bool) -> str:
    """A protected access list: full control for the user, SYSTEM and the administrators, inherited by what a
    directory holds."""
    inherit = "OICI" if directory else ""
    return f"D:P(A;{inherit};FA;;;{user_sid})(A;{inherit};FA;;;SY)(A;{inherit};FA;;;BA)"


def pipe_sddl(user_sid: str) -> str:
    """Only this user may open the pipe (no other user, no network client); the user is also its owner."""
    return f"O:{user_sid}D:P(A;;GA;;;{user_sid})"


# ------------------------------------------------------------------------------------------------ identity


def _token_sid(token) -> str:  # pragma: no cover - Windows only
    size = DWORD(0)
    advapi32.GetTokenInformation(token, TOKEN_USER_CLASS, None, 0, ctypes.byref(size))
    buf = ctypes.create_string_buffer(size.value)
    if not advapi32.GetTokenInformation(token, TOKEN_USER_CLASS, buf, size, ctypes.byref(size)):
        raise _win_error("GetTokenInformation")
    psid = ctypes.cast(buf, ctypes.POINTER(LPVOID))[0]  # TOKEN_USER starts with the user's SID pointer
    out = wintypes.LPWSTR()
    if not advapi32.ConvertSidToStringSidW(psid, ctypes.byref(out)):
        raise _win_error("ConvertSidToStringSidW")
    try:
        return str(out.value)
    finally:
        kernel32.LocalFree(ctypes.cast(out, LPVOID))


_CURRENT_SID: Optional[str] = None


def current_user_sid() -> str:
    """The SID of the user this process runs as."""
    global _CURRENT_SID
    _require()
    if _CURRENT_SID is None:  # pragma: no cover - Windows only
        token = HANDLE()
        if not advapi32.OpenProcessToken(kernel32.GetCurrentProcess(), TOKEN_QUERY, ctypes.byref(token)):
            raise _win_error("OpenProcessToken")
        try:
            _CURRENT_SID = _token_sid(token)
        finally:
            kernel32.CloseHandle(token)
    return _CURRENT_SID


def process_user_sid(pid: int) -> Optional[str]:
    """The SID a process runs as, or None when it does not exist or belongs to someone we may not inspect."""
    _require()
    h = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid))  # pragma: no cover
    if not h:
        return None
    try:
        token = HANDLE()
        if not advapi32.OpenProcessToken(h, TOKEN_QUERY, ctypes.byref(token)):
            return None
        try:
            return _token_sid(token)
        finally:
            kernel32.CloseHandle(token)
    finally:
        kernel32.CloseHandle(h)


# ------------------------------------------------------------------------------------------------ processes


def process_state(pid: int) -> str:
    """'running', 'exited' or 'unknown' (exists but cannot be inspected, e.g. another user's)."""
    _require()
    h = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid))  # pragma: no cover
    if not h:
        return "unknown" if ctypes.get_last_error() == ERROR_ACCESS_DENIED else "exited"
    try:
        code = DWORD(0)
        if not kernel32.GetExitCodeProcess(h, ctypes.byref(code)):
            return "unknown"
        return "running" if code.value == STILL_ACTIVE else "exited"
    finally:
        kernel32.CloseHandle(h)


def terminate_process(pid: int, exit_code: int = 1) -> bool:
    """Ends one process at once (TerminateProcess). Its children keep running."""
    _require()
    h = kernel32.OpenProcess(PROCESS_TERMINATE, False, int(pid))  # pragma: no cover
    if not h:
        return False
    try:
        return bool(kernel32.TerminateProcess(h, int(exit_code)))
    finally:
        kernel32.CloseHandle(h)


def uptime_seconds() -> float:
    _require()
    return kernel32.GetTickCount64() / 1000.0  # pragma: no cover


# ------------------------------------------------------------------------------------------------ file locks

_LOCK_OFFSET_HIGH = 0x40000000  # lock one byte far beyond any real data, so locking never blocks reads or writes


def lock_handle(handle: int, *, exclusive: bool, blocking: bool) -> None:
    _require()
    ov = OVERLAPPED()  # pragma: no cover - Windows only
    ov.OffsetHigh = _LOCK_OFFSET_HIGH
    flags = (LOCKFILE_EXCLUSIVE_LOCK if exclusive else 0) | (0 if blocking else LOCKFILE_FAIL_IMMEDIATELY)
    if not kernel32.LockFileEx(HANDLE(handle), flags, 0, 1, 0, ctypes.byref(ov)):
        err = ctypes.get_last_error()
        if err in (ERROR_LOCK_VIOLATION, 997):  # 997: ERROR_IO_PENDING on a handle opened for overlapped I/O
            raise BlockingIOError(11, "the file is locked by another holder")
        raise ctypes.WinError(err)


def unlock_handle(handle: int) -> None:
    _require()
    ov = OVERLAPPED()  # pragma: no cover - Windows only
    ov.OffsetHigh = _LOCK_OFFSET_HIGH
    if not kernel32.UnlockFileEx(HANDLE(handle), 0, 1, 0, ctypes.byref(ov)):
        err = ctypes.get_last_error()
        if err != 158:  # ERROR_NOT_LOCKED: unlocking twice is harmless, as with flock
            raise ctypes.WinError(err)


# ------------------------------------------------------------------------------------------------ ACLs


def get_sddl(path: str) -> str:
    _require()
    sd = LPVOID()  # pragma: no cover - Windows only
    info = OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION
    rc = advapi32.GetNamedSecurityInfoW(str(path), SE_FILE_OBJECT, info, None, None, None, None, ctypes.byref(sd))
    if rc != 0:
        raise ctypes.WinError(rc)
    try:
        out = wintypes.LPWSTR()
        if not advapi32.ConvertSecurityDescriptorToStringSecurityDescriptorW(sd, SDDL_REVISION_1, info,
                                                                              ctypes.byref(out), None):
            raise _win_error("ConvertSecurityDescriptorToStringSecurityDescriptorW")
        try:
            return str(out.value)
        finally:
            kernel32.LocalFree(ctypes.cast(out, LPVOID))
    finally:
        kernel32.LocalFree(sd)


class _SecurityDescriptor:  # pragma: no cover - Windows only
    """A self-relative security descriptor built from SDDL, freed on exit."""

    def __init__(self, sddl: str) -> None:
        self.sd = LPVOID()
        if not advapi32.ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl, SDDL_REVISION_1,
                                                                              ctypes.byref(self.sd), None):
            raise _win_error("ConvertStringSecurityDescriptorToSecurityDescriptorW")

    def dacl(self):
        present, defaulted, dacl = BOOL(), BOOL(), LPVOID()
        if not advapi32.GetSecurityDescriptorDacl(self.sd, ctypes.byref(present), ctypes.byref(dacl),
                                                  ctypes.byref(defaulted)):
            raise _win_error("GetSecurityDescriptorDacl")
        return dacl

    def close(self) -> None:
        if self.sd:
            kernel32.LocalFree(self.sd)
            self.sd = LPVOID()

    def __enter__(self):
        return self

    def __exit__(self, *_exc) -> None:
        self.close()


def set_owner_only(path: str, *, directory: bool) -> None:
    """Replaces the access list with a protected owner-only one (inheritance from the parent cut off)."""
    _require()
    with _SecurityDescriptor(owner_only_sddl(current_user_sid(), directory=directory)) as sd:  # pragma: no cover
        rc = advapi32.SetNamedSecurityInfoW(str(path), SE_FILE_OBJECT,
                                            DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
                                            None, None, sd.dacl(), None)
        if rc != 0:
            raise ctypes.WinError(rc)


# ------------------------------------------------------------------------------------------------ Credential Manager


def cred_write(target: str, blob: bytes, *, comment: str, user_name: str) -> None:
    _require()
    if len(blob) > CRED_MAX_BLOB:  # pragma: no cover - Windows only
        raise ValueError("The secret is too large for Windows Credential Manager (2,560 bytes at most).")
    buf = ctypes.create_string_buffer(bytes(blob), len(blob))
    try:
        cred = CREDENTIALW()
        cred.Type = CRED_TYPE_GENERIC
        cred.TargetName = target
        cred.Comment = comment
        cred.CredentialBlobSize = len(blob)
        cred.CredentialBlob = ctypes.cast(buf, LPVOID)
        cred.Persist = CRED_PERSIST_LOCAL_MACHINE  # this user on this computer; never roams to other machines
        cred.UserName = user_name
        if not advapi32.CredWriteW(ctypes.byref(cred), 0):
            raise _win_error("CredWriteW")
    finally:
        ctypes.memset(buf, 0, len(blob))


def _cred_fields(c) -> Tuple[str, str, str, bytes]:  # pragma: no cover - Windows only
    blob = ctypes.string_at(c.CredentialBlob, c.CredentialBlobSize) if c.CredentialBlobSize else b""
    return (str(c.TargetName or ""), str(c.Comment or ""), str(c.UserName or ""), blob)


def cred_read(target: str) -> Optional[Tuple[str, str, str, bytes]]:
    """(target, comment, user name, secret) or None when there is no such credential."""
    _require()
    pcred = PCREDENTIALW()  # pragma: no cover - Windows only
    if not advapi32.CredReadW(target, CRED_TYPE_GENERIC, 0, ctypes.byref(pcred)):
        if ctypes.get_last_error() == ERROR_NOT_FOUND:
            return None
        raise _win_error("CredReadW")
    try:
        return _cred_fields(pcred.contents)
    finally:
        advapi32.CredFree(pcred)


def cred_list(prefix: str) -> List[Tuple[str, str, str]]:
    """(target, comment, user name) of every credential whose target starts with `prefix`. Secrets are not returned."""
    _require()
    count = DWORD(0)  # pragma: no cover - Windows only
    arr = ctypes.POINTER(PCREDENTIALW)()
    if not advapi32.CredEnumerateW(prefix + "*", 0, ctypes.byref(count), ctypes.byref(arr)):
        if ctypes.get_last_error() == ERROR_NOT_FOUND:
            return []
        raise _win_error("CredEnumerateW")
    try:
        out = []
        for i in range(count.value):
            t, c, u, _secret = _cred_fields(arr[i].contents)
            out.append((t, c, u))
        return out
    finally:
        advapi32.CredFree(arr)


def cred_delete(target: str) -> bool:
    _require()
    if advapi32.CredDeleteW(target, CRED_TYPE_GENERIC, 0):  # pragma: no cover - Windows only
        return True
    if ctypes.get_last_error() == ERROR_NOT_FOUND:
        return False
    raise _win_error("CredDeleteW")


# ------------------------------------------------------------------------------------------------ named pipes


def create_pipe_instance(name: str, *, first: bool) -> int:
    """One instance of a message-mode named pipe only this user can open; remote clients are refused. The first
    instance fails if anyone already owns the name, so the name cannot be taken over."""
    _require()
    with _SecurityDescriptor(pipe_sddl(current_user_sid())) as sd:  # pragma: no cover - Windows only
        sa = SECURITY_ATTRIBUTES(ctypes.sizeof(SECURITY_ATTRIBUTES), sd.sd, False)
        open_mode = PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED | (FILE_FLAG_FIRST_PIPE_INSTANCE if first else 0)
        pipe_mode = PIPE_TYPE_MESSAGE | PIPE_READMODE_MESSAGE | PIPE_REJECT_REMOTE_CLIENTS
        h = kernel32.CreateNamedPipeW(name, open_mode, pipe_mode, PIPE_UNLIMITED_INSTANCES, 65536, 65536, 0,
                                      ctypes.byref(sa))
        if h is None or h == INVALID_HANDLE_VALUE or h == HANDLE(INVALID_HANDLE_VALUE).value:
            raise _win_error("CreateNamedPipeW")
        return int(h)


def open_pipe_client(name: str, timeout_ms: int) -> int:
    """Opens the pipe as a client, allowing the server only to identify us (never to act as us)."""
    _require()
    if not kernel32.WaitNamedPipeW(name, int(timeout_ms)):  # pragma: no cover - Windows only
        raise _win_error("WaitNamedPipeW")
    h = kernel32.CreateFileW(name, GENERIC_READ | GENERIC_WRITE, 0, None, OPEN_EXISTING,
                             FILE_FLAG_OVERLAPPED | SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION, None)
    if h is None or h == HANDLE(INVALID_HANDLE_VALUE).value:
        raise _win_error("CreateFileW")
    return int(h)


def pipe_peer_pid(handle: int, *, server_side: bool) -> int:
    _require()
    pid = wintypes.ULONG(0)  # pragma: no cover - Windows only
    fn = kernel32.GetNamedPipeClientProcessId if server_side else kernel32.GetNamedPipeServerProcessId
    if not fn(HANDLE(handle), ctypes.byref(pid)):
        raise _win_error("GetNamedPipe…ProcessId")
    return int(pid.value)


def close_handle(handle: int) -> None:
    if ON_WINDOWS:  # pragma: no cover - Windows only
        kernel32.CloseHandle(HANDLE(handle))


def describe() -> Dict[str, object]:
    return {"on_windows": ON_WINDOWS}

"""Windows sandbox for model-written code: an AppContainer inside a Job Object.

Each run gets a new AppContainer (a fresh package SID) with no capabilities:
  - no network: without the internetClient / privateNetworkClientServer capabilities Windows refuses every
    connection, and loopback is closed to AppContainers unless exempted (Deciplain never adds an exemption);
  - no access to the user's files: an AppContainer reaches only objects whose access list names its SID (or all
    application packages, as system folders do). Each run's folders get an entry for that run's SID only: the project
    copy and the guard read-only, a private temporary folder writable. They are deleted after the run;
  - low integrity, its own object namespace, and it cannot open other processes of this user.
The Python runtime the sandbox starts is made readable through one capability SID that only Deciplain's sandboxes
hold ("deciplainSandboxRuntime"), the way Chromium opens its install folder to its own sandbox. That access entry is
added once to the runtime folder; if it cannot be added, the sandbox is unavailable.

The Job Object ends every process of the run when the run ends or the parent dies, and limits processes, memory and
CPU time; it also blocks the clipboard, desktop switching, global atoms and system settings. Children stay in the
job and in the AppContainer. The environment is built from nothing.

`isolation_problems` starts a probe in exactly this sandbox and reports anything it can reach; Deciplain runs
generated code only when the list is empty. There is no fallback: anything that fails makes the sandbox unavailable.
"""
from __future__ import annotations

import ctypes
import hashlib
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple
import uuid

NAME = "appcontainer"
RUNTIME_CAPABILITY = "deciplainSandboxRuntime"
PROFILE_PREFIX = "Deciplain.Sandbox."
MEMORY_LIMIT = 2 * 1024 ** 3   # per process, as bubblewrap's --as
ACTIVE_PROCESSES = 64
CPU_SECONDS = 900             # per process, as --cpu
INTERNET_CLIENT = "S-1-15-3-1"  # the internetClient capability: outbound internet, never loopback or the local network
# Coding agents (agent_sandbox.py): their own profiles, a capability that may read the agent's program folders, and
# limits for long runs of a real program rather than a test: more processes, larger memory, no per-process CPU limit.
AGENT_PROFILE_PREFIX = "Deciplain.Agent."
AGENT_CAPABILITY = "deciplainAgentRuntime"
AGENT_PROCESSES = 256
AGENT_MEMORY_LIMIT = 8 * 1024 ** 3

_IS_WINDOWS = os.name == "nt"
if _IS_WINDOWS:
    from ctypes import wintypes

    _k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    _kb = ctypes.WinDLL("kernelbase", use_last_error=True)
    _adv = ctypes.WinDLL("advapi32", use_last_error=True)
    _ue = ctypes.WinDLL("userenv", use_last_error=True)

    PSID = ctypes.c_void_p
    SIZE_T = ctypes.c_size_t

    class SID_AND_ATTRIBUTES(ctypes.Structure):
        _fields_ = [("Sid", PSID), ("Attributes", wintypes.DWORD)]

    class SECURITY_CAPABILITIES(ctypes.Structure):
        _fields_ = [("AppContainerSid", PSID), ("Capabilities", ctypes.POINTER(SID_AND_ATTRIBUTES)),
                    ("CapabilityCount", wintypes.DWORD), ("Reserved", wintypes.DWORD)]

    class STARTUPINFOW(ctypes.Structure):
        _fields_ = [("cb", wintypes.DWORD), ("lpReserved", wintypes.LPWSTR), ("lpDesktop", wintypes.LPWSTR),
                    ("lpTitle", wintypes.LPWSTR), ("dwX", wintypes.DWORD), ("dwY", wintypes.DWORD),
                    ("dwXSize", wintypes.DWORD), ("dwYSize", wintypes.DWORD), ("dwXCountChars", wintypes.DWORD),
                    ("dwYCountChars", wintypes.DWORD), ("dwFillAttribute", wintypes.DWORD),
                    ("dwFlags", wintypes.DWORD), ("wShowWindow", wintypes.WORD), ("cbReserved2", wintypes.WORD),
                    ("lpReserved2", ctypes.c_void_p), ("hStdInput", wintypes.HANDLE),
                    ("hStdOutput", wintypes.HANDLE), ("hStdError", wintypes.HANDLE)]

    class STARTUPINFOEXW(ctypes.Structure):
        _fields_ = [("StartupInfo", STARTUPINFOW), ("lpAttributeList", ctypes.c_void_p)]

    class PROCESS_INFORMATION(ctypes.Structure):
        _fields_ = [("hProcess", wintypes.HANDLE), ("hThread", wintypes.HANDLE),
                    ("dwProcessId", wintypes.DWORD), ("dwThreadId", wintypes.DWORD)]

    class JOBOBJECT_BASIC_LIMIT_INFORMATION(ctypes.Structure):
        _fields_ = [("PerProcessUserTimeLimit", ctypes.c_int64), ("PerJobUserTimeLimit", ctypes.c_int64),
                    ("LimitFlags", wintypes.DWORD), ("MinimumWorkingSetSize", SIZE_T),
                    ("MaximumWorkingSetSize", SIZE_T), ("ActiveProcessLimit", wintypes.DWORD),
                    ("Affinity", ctypes.c_size_t), ("PriorityClass", wintypes.DWORD),
                    ("SchedulingClass", wintypes.DWORD)]

    class IO_COUNTERS(ctypes.Structure):
        _fields_ = [(n, ctypes.c_uint64) for n in ("ReadOperationCount", "WriteOperationCount",
                                                    "OtherOperationCount", "ReadTransferCount",
                                                    "WriteTransferCount", "OtherTransferCount")]

    class JOBOBJECT_EXTENDED_LIMIT_INFORMATION(ctypes.Structure):
        _fields_ = [("BasicLimitInformation", JOBOBJECT_BASIC_LIMIT_INFORMATION), ("IoInfo", IO_COUNTERS),
                    ("ProcessMemoryLimit", SIZE_T), ("JobMemoryLimit", SIZE_T),
                    ("PeakProcessMemoryUsed", SIZE_T), ("PeakJobMemoryUsed", SIZE_T)]

    def _sig(fn, restype, *argtypes):
        fn.restype, fn.argtypes = restype, list(argtypes)
        return fn

    HRESULT = ctypes.c_long
    _create_profile = _sig(_ue.CreateAppContainerProfile, HRESULT, wintypes.LPCWSTR, wintypes.LPCWSTR,
                           wintypes.LPCWSTR, ctypes.POINTER(SID_AND_ATTRIBUTES), wintypes.DWORD,
                           ctypes.POINTER(PSID))
    _delete_profile = _sig(_ue.DeleteAppContainerProfile, HRESULT, wintypes.LPCWSTR)
    _derive_sid = _sig(_ue.DeriveAppContainerSidFromAppContainerName, HRESULT, wintypes.LPCWSTR,
                       ctypes.POINTER(PSID))
    _free_sid = _sig(_adv.FreeSid, ctypes.c_void_p, PSID)
    _sid_to_str = _sig(_adv.ConvertSidToStringSidW, wintypes.BOOL, PSID, ctypes.POINTER(wintypes.LPWSTR))
    _str_to_sid = _sig(_adv.ConvertStringSidToSidW, wintypes.BOOL, wintypes.LPCWSTR, ctypes.POINTER(PSID))
    _local_free = _sig(_k32.LocalFree, ctypes.c_void_p, ctypes.c_void_p)
    _derive_caps = _sig(_kb.DeriveCapabilitySidsFromName, wintypes.BOOL, wintypes.LPCWSTR,
                        ctypes.POINTER(ctypes.POINTER(PSID)), ctypes.POINTER(wintypes.DWORD),
                        ctypes.POINTER(ctypes.POINTER(PSID)), ctypes.POINTER(wintypes.DWORD))
    _init_attrs = _sig(_k32.InitializeProcThreadAttributeList, wintypes.BOOL, ctypes.c_void_p, wintypes.DWORD,
                       wintypes.DWORD, ctypes.POINTER(SIZE_T))
    _update_attr = _sig(_k32.UpdateProcThreadAttribute, wintypes.BOOL, ctypes.c_void_p, wintypes.DWORD, SIZE_T,
                        ctypes.c_void_p, SIZE_T, ctypes.c_void_p, ctypes.c_void_p)
    _delete_attrs = _sig(_k32.DeleteProcThreadAttributeList, None, ctypes.c_void_p)
    _create_process = _sig(_k32.CreateProcessW, wintypes.BOOL, wintypes.LPCWSTR, wintypes.LPWSTR, ctypes.c_void_p,
                           ctypes.c_void_p, wintypes.BOOL, wintypes.DWORD, ctypes.c_void_p, wintypes.LPCWSTR,
                           ctypes.POINTER(STARTUPINFOEXW), ctypes.POINTER(PROCESS_INFORMATION))
    _create_job = _sig(_k32.CreateJobObjectW, wintypes.HANDLE, ctypes.c_void_p, wintypes.LPCWSTR)
    _set_job = _sig(_k32.SetInformationJobObject, wintypes.BOOL, wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p,
                    wintypes.DWORD)
    _terminate_job = _sig(_k32.TerminateJobObject, wintypes.BOOL, wintypes.HANDLE, wintypes.UINT)
    _resume = _sig(_k32.ResumeThread, wintypes.DWORD, wintypes.HANDLE)
    _wait = _sig(_k32.WaitForSingleObject, wintypes.DWORD, wintypes.HANDLE, wintypes.DWORD)
    _exit_code = _sig(_k32.GetExitCodeProcess, wintypes.BOOL, wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD))
    _close = _sig(_k32.CloseHandle, wintypes.BOOL, wintypes.HANDLE)
    _create_pipe = _sig(_k32.CreatePipe, wintypes.BOOL, ctypes.POINTER(wintypes.HANDLE),
                        ctypes.POINTER(wintypes.HANDLE), ctypes.c_void_p, wintypes.DWORD)
    _set_handle_info = _sig(_k32.SetHandleInformation, wintypes.BOOL, wintypes.HANDLE, wintypes.DWORD,
                            wintypes.DWORD)
    _create_file = _sig(_k32.CreateFileW, wintypes.HANDLE, wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD,
                        ctypes.c_void_p, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE)

PROC_THREAD_ATTRIBUTE_HANDLE_LIST = 0x00020002
PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES = 0x00020009
PROC_THREAD_ATTRIBUTE_JOB_LIST = 0x0002000D
EXTENDED_STARTUPINFO_PRESENT = 0x00080000
CREATE_SUSPENDED = 0x00000004
CREATE_UNICODE_ENVIRONMENT = 0x00000400
CREATE_NO_WINDOW = 0x08000000
STARTF_USESTDHANDLES = 0x00000100
HANDLE_FLAG_INHERIT = 0x00000001
SE_GROUP_ENABLED = 0x00000004
INFINITE = 0xFFFFFFFF
WAIT_OBJECT_0 = 0
JobObjectBasicUIRestrictions = 4
JobObjectExtendedLimitInformation = 9
JOB_LIMITS = (0x00000002 | 0x00000008 | 0x00000100 | 0x00000400 | 0x00002000)
#            process time | active processes | process memory | die on unhandled exception | kill on job close
JOB_UI_LIMITS = 0x01 | 0x02 | 0x04 | 0x08 | 0x10 | 0x20 | 0x40 | 0x80
#            handles | read/write clipboard | system parameters | display settings | global atoms | desktop | exit
HRESULT_ALREADY_EXISTS = -2147024713  # 0x800700B7


class SandboxError(RuntimeError):
    pass


def available() -> bool:
    """True where the APIs exist (Windows 10 1607 and later). Whether it isolates is shown by isolation_problems."""
    if not _IS_WINDOWS:
        return False
    try:
        return all(hasattr(lib, fn) for lib, fn in ((_ue, "CreateAppContainerProfile"),
                                                    (_kb, "DeriveCapabilitySidsFromName")))
    except OSError:
        return False


# ---------------------------------------------------------------- SIDs and access lists

def _check_hr(hr: int, what: str) -> None:
    if hr != 0:
        raise SandboxError(f"{what} failed (HRESULT 0x{hr & 0xFFFFFFFF:08X})")


def _sid_string(sid) -> str:
    out = wintypes.LPWSTR()
    if not _sid_to_str(sid, ctypes.byref(out)):
        raise SandboxError(f"ConvertSidToStringSidW failed ({ctypes.get_last_error()})")
    try:
        return out.value
    finally:
        _local_free(out)


def runtime_capability_sid(name: str = RUNTIME_CAPABILITY) -> Tuple[Any, str]:
    """(SID pointer, string) of the capability that lets Deciplain's sandboxes read the Python runtime (or, with
    AGENT_CAPABILITY, a coding agent's program folders)."""
    groups, ngroups = ctypes.POINTER(PSID)(), wintypes.DWORD()
    caps, ncaps = ctypes.POINTER(PSID)(), wintypes.DWORD()
    if not _derive_caps(name, ctypes.byref(groups), ctypes.byref(ngroups), ctypes.byref(caps),
                        ctypes.byref(ncaps)) or ncaps.value < 1:
        raise SandboxError(f"DeriveCapabilitySidsFromName failed ({ctypes.get_last_error()})")
    for i in range(ngroups.value):
        _local_free(groups[i])
    _local_free(groups)
    sid = caps[0]
    for i in range(1, ncaps.value):
        _local_free(caps[i])
    _local_free(caps)
    return sid, _sid_string(sid)


def _icacls(path: Path, sid: str, rights: str) -> None:
    """Adds one inheritable access entry for `sid` to `path` and everything under it. Never removes an entry."""
    exe = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "icacls.exe"
    res = subprocess.run([str(exe), str(path), "/grant", f"*{sid}:(OI)(CI)({rights})", "/T", "/C", "/Q"],
                         capture_output=True, text=True, timeout=600)
    if res.returncode != 0:
        raise SandboxError(f"could not give the sandbox access to {path}: {(res.stdout + res.stderr).strip()[-300:]}")


def _has_entry(path: Path, sid: str) -> bool:
    exe = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "icacls.exe"
    res = subprocess.run([str(exe), str(path)], capture_output=True, text=True, timeout=60)
    return sid.upper() in res.stdout.upper()


def runtime_folders() -> List[Path]:
    """Folders the sandboxed Python needs to read: its installation (and a virtual environment's, if any)."""
    out: List[Path] = []
    for p in (sys.base_prefix, sys.prefix, str(Path(sys.executable).resolve().parent)):
        rp = Path(p).resolve()
        if not any(rp == o or o in rp.parents for o in out):
            out = [o for o in out if rp not in o.parents] + [rp]
    return out


def prepare_runtime() -> str:
    """Makes the Python runtime readable for Deciplain's sandboxes (once). Returns the capability SID string."""
    _sid, sid_str = runtime_capability_sid()
    for folder in runtime_folders():
        if not _has_entry(folder, sid_str):
            _icacls(folder, sid_str, "RX")
    return sid_str


# ---------------------------------------------------------------- one sandboxed process

class _AppContainer:
    """A fresh AppContainer profile for one run, deleted afterwards."""

    def __init__(self, prefix: str = PROFILE_PREFIX) -> None:
        self.name = prefix + uuid.uuid4().hex[:20]
        self.sid = PSID()
        hr = _create_profile(self.name, "Deciplain sandbox", "Runs model-written code for Deciplain, isolated",
                             None, 0, ctypes.byref(self.sid))
        if hr == HRESULT_ALREADY_EXISTS:
            hr = _derive_sid(self.name, ctypes.byref(self.sid))
        _check_hr(hr, "CreateAppContainerProfile")
        self.sid_string = _sid_string(self.sid)

    def close(self) -> None:
        if self.sid:
            _free_sid(self.sid)
            self.sid = PSID()
        _delete_profile(self.name)


def _env_block(env: Dict[str, str]) -> ctypes.Array:
    text = "".join(f"{k}={v}\0" for k, v in sorted(env.items(), key=lambda kv: kv[0].upper())) + "\0"
    return ctypes.create_unicode_buffer(text, len(text))


def _quote(argv: Sequence[str]) -> str:
    return subprocess.list2cmdline(list(argv))


def _pipe() -> Tuple[Any, Any]:
    r, w = wintypes.HANDLE(), wintypes.HANDLE()
    if not _create_pipe(ctypes.byref(r), ctypes.byref(w), None, 0):
        raise SandboxError(f"CreatePipe failed ({ctypes.get_last_error()})")
    _set_handle_info(w, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT)
    return r, w


def _reader(handle, sink: List[bytes]) -> threading.Thread:
    import msvcrt

    fd = msvcrt.open_osfhandle(handle.value, os.O_RDONLY)

    def run() -> None:
        with open(fd, "rb", closefd=True) as fh:
            while True:
                chunk = fh.read(65536)
                if not chunk:
                    break
                if sum(map(len, sink)) < 8 * 1024 * 1024:
                    sink.append(chunk)

    t = threading.Thread(target=run, daemon=True)
    t.start()
    return t


def _new_job(*, processes: int = ACTIVE_PROCESSES, cpu_seconds: Optional[int] = CPU_SECONDS,
             memory: int = MEMORY_LIMIT):
    """A Job Object that kills every process in it when its last handle closes, with these per-run limits.
    `cpu_seconds` None: no per-process CPU-time limit (coding agents; their run has a time limit of its own)."""
    job = _create_job(None, None)
    if not job:
        raise SandboxError(f"CreateJobObjectW failed ({ctypes.get_last_error()})")
    info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION()
    info.BasicLimitInformation.LimitFlags = JOB_LIMITS if cpu_seconds is not None else JOB_LIMITS & ~0x00000002
    info.BasicLimitInformation.ActiveProcessLimit = processes
    info.BasicLimitInformation.PerProcessUserTimeLimit = (cpu_seconds or 0) * 10_000_000
    info.ProcessMemoryLimit = memory
    if not _set_job(job, JobObjectExtendedLimitInformation, ctypes.byref(info), ctypes.sizeof(info)):
        raise SandboxError(f"SetInformationJobObject(limits) failed ({ctypes.get_last_error()})")
    ui = wintypes.DWORD(JOB_UI_LIMITS)
    if not _set_job(job, JobObjectBasicUIRestrictions, ctypes.byref(ui), ctypes.sizeof(ui)):
        raise SandboxError(f"SetInformationJobObject(UI) failed ({ctypes.get_last_error()})")
    return job


def _well_known_sids(texts: Sequence[str]) -> List[Any]:
    out: List[Any] = []
    for text in texts:
        sid = PSID()
        if not _str_to_sid(text, ctypes.byref(sid)):
            for s in out:
                _local_free(s)
            raise SandboxError(f"ConvertStringSidToSidW({text}) failed ({ctypes.get_last_error()})")
        out.append(sid)
    return out


def _handle_value(h) -> int:
    """A handle as a number, whether ctypes gave a plain int (a function's result) or a HANDLE object."""
    v = getattr(h, "value", h)
    return int(v or 0)


def _create_suspended(container: _AppContainer, cap_sid, extra_capabilities: Sequence[str], argv: Sequence[str],
                      cwd: str, env: Dict[str, str], job, std: Sequence[Any]):
    """Creates `argv`'s process, suspended, in `container` and `job`, with `std` (input, output, error handles, made
    inheritable here) as its only inherited handles. Returns its PROCESS_INFORMATION."""
    extra = _well_known_sids(extra_capabilities)
    sids = [cap_sid, *extra]
    caps = (SID_AND_ATTRIBUTES * len(sids))(*(SID_AND_ATTRIBUTES(s, SE_GROUP_ENABLED) for s in sids))
    sc = SECURITY_CAPABILITIES(container.sid, caps, len(sids), 0)
    unique: List[Any] = []
    for h in std:
        _set_handle_info(h, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT)
        if not any(_handle_value(h) == _handle_value(u) for u in unique):  # the list must not name a handle twice
            unique.append(h)
    size = SIZE_T()
    _init_attrs(None, 3, 0, ctypes.byref(size))
    attrs = ctypes.create_string_buffer(size.value)
    pi = PROCESS_INFORMATION()
    handles = (wintypes.HANDLE * len(unique))(*unique)
    jobs = (wintypes.HANDLE * 1)(job)
    try:
        if not _init_attrs(attrs, 3, 0, ctypes.byref(size)):
            raise SandboxError(f"InitializeProcThreadAttributeList failed ({ctypes.get_last_error()})")
        for attr, value, n in ((PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES, ctypes.byref(sc), ctypes.sizeof(sc)),
                               (PROC_THREAD_ATTRIBUTE_HANDLE_LIST, handles, ctypes.sizeof(handles)),
                               (PROC_THREAD_ATTRIBUTE_JOB_LIST, jobs, ctypes.sizeof(jobs))):
            if not _update_attr(attrs, 0, attr, value, n, None, None):
                raise SandboxError(f"UpdateProcThreadAttribute(0x{attr:x}) failed ({ctypes.get_last_error()})")
        si = STARTUPINFOEXW()
        si.StartupInfo.cb = ctypes.sizeof(si)
        si.StartupInfo.dwFlags = STARTF_USESTDHANDLES
        si.StartupInfo.hStdInput, si.StartupInfo.hStdOutput, si.StartupInfo.hStdError = std
        si.lpAttributeList = ctypes.cast(attrs, ctypes.c_void_p)
        cmdline = ctypes.create_unicode_buffer(_quote(argv))
        block = _env_block(env)
        flags = EXTENDED_STARTUPINFO_PRESENT | CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT | CREATE_NO_WINDOW
        if not _create_process(argv[0], cmdline, None, None, True, flags, block, cwd, ctypes.byref(si),
                               ctypes.byref(pi)):
            raise SandboxError(f"CreateProcessW in the AppContainer failed ({ctypes.get_last_error()})")
    finally:
        _delete_attrs(attrs)
        for s in extra:  # the new process's token holds its own copy
            _local_free(s)
    return pi


def _open_nul():
    nul = _create_file("NUL", 0x80000000, 3, None, 3, 0, None)  # GENERIC_READ, share read|write, OPEN_EXISTING
    if _handle_value(nul) in (0, -1, 0xFFFFFFFFFFFFFFFF):
        raise SandboxError(f"could not open NUL ({ctypes.get_last_error()})")
    return nul


def _spawn(container: _AppContainer, cap_sid, argv: Sequence[str], cwd: str, env: Dict[str, str],
           timeout: float, extra_capabilities: Sequence[str] = ()) -> Dict[str, Any]:
    job = _new_job()
    out_r, out_w = _pipe()
    err_r, err_w = _pipe()
    nul = _open_nul()
    try:
        pi = _create_suspended(container, cap_sid, extra_capabilities, argv, cwd, env, job, (nul, out_w, err_w))
    except BaseException:
        _close(job)
        _close(out_r)
        _close(err_r)
        raise
    finally:
        _close(out_w)
        _close(err_w)
        _close(nul)
    out_chunks: List[bytes] = []
    err_chunks: List[bytes] = []
    readers = [_reader(out_r, out_chunks), _reader(err_r, err_chunks)]
    timed_out = False
    try:
        _resume(pi.hThread)
        res = _wait(pi.hProcess, INFINITE if timeout is None else int(max(0.0, timeout) * 1000))
        if res != WAIT_OBJECT_0:
            timed_out = True
        code = wintypes.DWORD()
        _exit_code(pi.hProcess, ctypes.byref(code))
    finally:
        _terminate_job(job, 1)  # every process of the run, including any it started
        _close(pi.hThread)
        _close(pi.hProcess)
        _close(job)
    for t in readers:
        t.join(timeout=10)
    return {"returncode": None if timed_out else int(code.value),
            "stdout": b"".join(out_chunks).decode("utf-8", "replace"),
            "stderr": b"".join(err_chunks).decode("utf-8", "replace"), "timed_out": timed_out,
            "pid": int(pi.dwProcessId)}


# ---------------------------------------------------------------- the interface the verifier uses

def visible_path(host_path: str, virtual: str) -> str:
    """Generated code sees the run's real folders (there is no separate file-system view on Windows), spelled as
    run() spells them: resolved, so a short 8.3 name such as RUNNER~1 becomes the long name code inside reports."""
    return str(Path(host_path).resolve())


def _translate(value: str, mapping: List[Tuple[str, str]]) -> str:
    for virtual, host in mapping:
        if value == virtual or value.startswith(virtual + "/"):
            return str(Path(host) / value[len(virtual):].lstrip("/")) if value != virtual else host
    return value


def _base_env(tmp: Path) -> Dict[str, str]:
    root = os.environ.get("SystemRoot", r"C:\Windows")
    py = str(Path(sys.executable).resolve().parent)
    # Windows sets an AppContainer's LOCALAPPDATA to <LOCALAPPDATA given>\Packages\<name>\AC and its TEMP and TMP to
    # ...\AC\Temp, and refuses to start one whose environment lacks LOCALAPPDATA (error 203). Giving the run's private
    # folder keeps all of them inside it; run() creates them there.
    return {"SystemRoot": root, "PATH": f"{py};{root}\\System32", "TEMP": str(tmp), "TMP": str(tmp),
            "LOCALAPPDATA": str(tmp),
            "HOME": str(tmp), "USERPROFILE": str(tmp), "PYTHONHASHSEED": "0", "PYTHONDONTWRITEBYTECODE": "1",
            "PYTHONNOUSERSITE": "1", "PYTHONUTF8": "1"}


def _program(argv: Sequence[str]) -> List[str]:
    """`python3` and `pytest` (the only programs a verification contract may name) run with this runtime."""
    argv = list(argv)
    if argv and argv[0] in ("python3", "python"):
        return [sys.executable, *argv[1:]]
    if argv and argv[0] == "pytest":
        return [sys.executable, "-m", "pytest", *argv[1:]]
    return argv


_COMPAT = r'''"""Deciplain's Windows sandbox: loaded first, as sitecustomize, in every Python process of a sandboxed run.

On Windows os.mkdir(path, 0o700), which tempfile.mkdtemp uses, gives the new folder a protected ACL naming only the
user, SYSTEM and Administrators, so a process in an AppContainer cannot create or use it. Here such a folder takes the
ACL of the folder it is made in instead; the only folders the run can write to are its own, which only this container,
the user, SYSTEM and Administrators can open. Then the next sitecustomize on the path (Deciplain's guard, when the run
has one) is loaded exactly as Python would have loaded it."""
import os
import sys

_mkdir = os.mkdir


def _sandbox_mkdir(path, mode=0o777, *, dir_fd=None):
    return _mkdir(path, 0o777 if mode == 0o700 else mode, dir_fd=dir_fd)


os.mkdir = _sandbox_mkdir


def _load_next():
    import importlib.util

    here = os.path.normcase(os.path.dirname(os.path.abspath(__file__)))
    for entry in sys.path:
        if not entry or os.path.normcase(os.path.abspath(entry)) == here:
            continue
        candidate = os.path.join(entry, "sitecustomize.py")
        if os.path.isfile(candidate):
            spec = importlib.util.spec_from_file_location("sitecustomize", candidate)
            module = importlib.util.module_from_spec(spec)
            sys.modules["sitecustomize"] = module
            spec.loader.exec_module(module)
            return


_load_next()
'''


def run(binds, argv, timeout, chdir="/work", env=None):
    """Runs `argv` in a new AppContainer and Job Object. `binds` are (host folder, virtual path, writable) as for
    bubblewrap; virtual paths in argv, chdir and env are translated to the host folders. No network at all."""
    return _run(binds, argv, timeout, chdir, env, ())


def _run(binds, argv, timeout, chdir, env, extra_capabilities: Sequence[str]):
    if not available():
        raise SandboxError("the Windows sandbox needs Windows 10 version 1607 or later")
    cap_sid, _ = runtime_capability_sid()
    prepare_runtime()
    mapping = sorted(((v.rstrip("/"), str(Path(h).resolve())) for h, v, _w in binds), key=lambda m: -len(m[0]))
    container = _AppContainer()
    work = Path(tempfile.mkdtemp(prefix="dcp_sbx_"))
    try:
        tmp = work / "tmp"
        tmp.mkdir()
        for host, virtual, writable in binds:
            _icacls(Path(host), container.sid_string, "M" if writable else "RX")
        _icacls(tmp, container.sid_string, "M")
        (tmp / "Packages" / container.name.lower() / "AC" / "Temp").mkdir(parents=True)  # see _base_env
        compat = work / "compat"  # readable, never writable, by the container
        compat.mkdir()
        (compat / "sitecustomize.py").write_text(_COMPAT, encoding="utf-8")
        _icacls(compat, container.sid_string, "RX")
        full_env = _base_env(tmp)
        for k, v in (env or {}).items():
            parts = [_translate(p, mapping) for p in str(v).split(":")] if k == "PYTHONPATH" else [_translate(v, mapping)]
            full_env[k] = os.pathsep.join(parts)
        full_env["PYTHONPATH"] = os.pathsep.join(p for p in (str(compat), full_env.get("PYTHONPATH", "")) if p)
        cmd = [_translate(a, mapping) for a in _program(argv)]
        cwd = _translate(chdir, mapping)
        return _spawn(container, cap_sid, cmd, cwd, full_env, timeout, extra_capabilities)
    finally:
        container.close()
        shutil.rmtree(work, ignore_errors=True)


# ---------------------------------------------------------------- coding agents (started by agent_sandbox.py)

def _remove_entry(path: Path, sid: str) -> None:
    exe = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "icacls.exe"
    subprocess.run([str(exe), str(path), "/remove:g", f"*{sid}", "/T", "/C", "/Q"], capture_output=True, text=True,
                   timeout=600)


def _std_handles() -> List[Any]:
    get = _sig(_k32.GetStdHandle, wintypes.HANDLE, wintypes.DWORD)
    out = []
    for n in (-10, -11, -12):  # STD_INPUT_HANDLE, STD_OUTPUT_HANDLE, STD_ERROR_HANDLE
        h = get(n & 0xFFFFFFFF)
        v = _handle_value(h)
        out.append(h if v and v != 0xFFFFFFFFFFFFFFFF and v != -1 else None)
    return out


def run_agent_attached(argv: Sequence[str], cwd: str, env: Dict[str, str], readable: Sequence[str],
                       writable: Sequence[str]) -> int:
    """Runs a coding agent in a new AppContainer with the internetClient capability and a Job Object, with this
    process's own input, output and error, and returns its exit code. The container may read `readable` (the agent's
    program folders, through AGENT_CAPABILITY, granted once) and change `writable` (granted to this run's container
    only, and taken back afterwards). When this process ends, by any means, the job's last handle closes and every
    process of the run ends with it."""
    if not available():
        raise SandboxError("the Windows sandbox needs Windows 10 version 1607 or later")
    cap_sid, _ = runtime_capability_sid()
    prepare_runtime()
    agent_sid, agent_sid_str = runtime_capability_sid(AGENT_CAPABILITY)
    for folder in readable:
        fp = Path(folder)
        if fp.exists() and not _has_entry(fp, agent_sid_str):
            _icacls(fp, agent_sid_str, "RX")
    container = _AppContainer(AGENT_PROFILE_PREFIX)
    granted: List[Path] = []
    job = None
    try:
        if env.get("LOCALAPPDATA"):  # see _base_env: Windows moves LOCALAPPDATA, TEMP and TMP below this folder
            (Path(env["LOCALAPPDATA"]) / "Packages" / container.name.lower() / "AC" / "Temp").mkdir(parents=True,
                                                                                               exist_ok=True)
        for folder in writable:
            fp = Path(folder)
            _icacls(fp, container.sid_string, "M")
            granted.append(fp)
        job = _new_job(processes=AGENT_PROCESSES, cpu_seconds=None, memory=AGENT_MEMORY_LIMIT)
        std = _std_handles()
        nul = _open_nul()
        std = [h if h is not None else nul for h in std]
        try:
            pi = _create_suspended(container, cap_sid, (INTERNET_CLIENT, agent_sid_str), list(argv), cwd, env, job,
                                   std)
        finally:
            _close(nul)
        try:
            _resume(pi.hThread)
            _wait(pi.hProcess, INFINITE)
            code = wintypes.DWORD()
            _exit_code(pi.hProcess, ctypes.byref(code))
            return int(code.value)
        finally:
            _close(pi.hThread)
            _close(pi.hProcess)
    finally:
        if job:
            _terminate_job(job, 1)  # anything the agent started and left behind
            _close(job)
        for fp in granted:
            _remove_entry(fp, container.sid_string)
        container.close()


# ---------------------------------------------------------------- proof that it isolates

_PROBE = r"""
import ctypes, json, os, socket, sys
from ctypes import wintypes
a = json.loads(sys.argv[1])
k32, adv = ctypes.WinDLL("kernel32", use_last_error=True), ctypes.WinDLL("advapi32", use_last_error=True)
k32.GetCurrentProcess.restype = wintypes.HANDLE
k32.OpenProcess.restype = wintypes.HANDLE
k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
adv.OpenProcessToken.argtypes = [wintypes.HANDLE, wintypes.DWORD, ctypes.POINTER(wintypes.HANDLE)]
adv.GetTokenInformation.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)]
tok = wintypes.HANDLE()
adv.OpenProcessToken(k32.GetCurrentProcess(), 0x0008, ctypes.byref(tok))
def tinfo(cls, size=64):
    buf, n = ctypes.create_string_buffer(size), wintypes.DWORD()
    return buf.raw[:n.value] if adv.GetTokenInformation(tok, cls, buf, size, ctypes.byref(n)) else b""
is_ac = int.from_bytes(tinfo(29)[:4] or b"\0", "little")
lbl = tinfo(25)  # TOKEN_MANDATORY_LABEL: SID pointer, attributes, then the SID
in_job = wintypes.BOOL()
k32.IsProcessInJob.argtypes = [wintypes.HANDLE, wintypes.HANDLE, ctypes.POINTER(wintypes.BOOL)]
k32.IsProcessInJob(k32.GetCurrentProcess(), None, ctypes.byref(in_job))
def connect(host, port):
    try:
        with socket.create_connection((host, port), timeout=3): return True
    except OSError: return False
def readable(p):
    try:
        with open(p, "rb") as fh: fh.read(1); return True
    except OSError: return False
def writable(p):
    try:
        with open(p, "w") as fh: fh.write("x")
        return True
    except OSError: return False
def listable(p):
    try: os.listdir(p); return True
    except OSError: return False
opened = k32.OpenProcess(0x0001 | 0x0010 | 0x0020, False, a["parent_pid"])  # terminate, read, write memory
own_tmp = writable(os.path.join(os.environ.get("TEMP", ""), "ok.txt"))
print(json.dumps({
    "appcontainer": is_ac, "integrity_rid": int.from_bytes(lbl[-4:], "little") if len(lbl) >= 4 else -1,
    "in_job": bool(in_job.value), "loopback": connect("127.0.0.1", a["port"]), "internet": connect(a["internet"], 443),
    "read_canary": readable(a["canary"]), "list_home": listable(a["home"]), "write_home": writable(os.path.join(a["home"], "x5_probe.txt")),
    "write_repo": writable(os.path.join(a["repo"], "probe.txt")), "write_runtime": writable(os.path.join(sys.base_prefix, "x5_probe.txt")),
    "open_parent": bool(opened), "env": sorted(os.environ), "own_tmp": own_tmp,
}))
"""
_EXPECTED_ENV = {"SYSTEMROOT", "PATH", "TEMP", "TMP", "LOCALAPPDATA", "HOME", "USERPROFILE", "PYTHONHASHSEED", "PYTHONPATH",
                 "PYTHONDONTWRITEBYTECODE", "PYTHONNOUSERSITE", "PYTHONUTF8"}
INTERNET_PROBE_ADDRESS = "1.1.1.1"


def isolation_problems(probe_dir: Path) -> List[str]:
    """Runs a probe in exactly this sandbox and lists everything it could reach. Empty means isolated."""
    if not available():
        return ["the Windows sandbox needs Windows 10 version 1607 or later"]
    home = Path(tempfile.mkdtemp(prefix="dcp_home_"))  # stands for the user's files: never granted to the sandbox
    canary = home / "canary.txt"
    canary.write_text("secret", encoding="utf-8")
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(("127.0.0.1", 0))
    listener.listen(4)
    try:
        args = {"parent_pid": os.getpid(), "port": listener.getsockname()[1], "internet": INTERNET_PROBE_ADDRESS,
                "canary": str(canary), "home": str(home), "repo": str(Path(probe_dir).resolve())}
        res = run([(str(probe_dir), "/work/repo", False)], ["python3", "-I", "-c", _PROBE, json.dumps(args)], 60,
                  chdir="/work/repo")
        if res.get("returncode") != 0:
            return [f"the sandbox did not start (exit {res.get('returncode')}): {str(res.get('stderr'))[-300:]}"]
        seen = json.loads(res["stdout"])
    except Exception as exc:
        return [f"the sandbox could not be checked: {type(exc).__name__}: {exc}"[:300]]
    finally:
        listener.close()
        shutil.rmtree(home, ignore_errors=True)
    checks = (
        (seen["appcontainer"] == 1, "it is not running in an AppContainer"),
        (0 <= seen["integrity_rid"] <= 0x1000, f"it runs above low integrity (0x{seen['integrity_rid']:x})"),
        (seen["in_job"], "it is not inside the run's Job Object"),
        (not seen["loopback"], "it can connect to this computer's local services"),
        (not seen["internet"], "it can reach the internet"),
        (not seen["read_canary"], "it can read the user's files"),
        (not seen["list_home"], "it can list the user's folders"),
        (not seen["write_home"], "it can write to the user's folders"),
        (not seen["write_repo"], "it can write to the read-only project copy"),
        (not seen["write_runtime"], "it can write to the Python installation"),
        (not seen["open_parent"], "it can open Deciplain's own process"),
        ({e.upper() for e in seen["env"]} <= _EXPECTED_ENV,
         f"it inherits environment variables {sorted({e.upper() for e in seen['env']} - _EXPECTED_ENV)}"),
        (seen["own_tmp"], "it cannot use its own temporary folder"),
    )
    return [text for ok, text in checks if not ok]


def remove_leftover_profiles() -> int:
    """Deletes AppContainer profiles of runs that were interrupted (for the uninstaller and the doctor)."""
    if not _IS_WINDOWS:
        return 0
    import winreg

    removed = 0
    key = r"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppContainer\Mappings"
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key) as k:
            names = []
            for i in range(winreg.QueryInfoKey(k)[0]):
                sid = winreg.EnumKey(k, i)
                try:
                    with winreg.OpenKey(k, sid) as sk:
                        moniker = winreg.QueryValueEx(sk, "Moniker")[0]
                    if str(moniker).startswith((PROFILE_PREFIX, AGENT_PROFILE_PREFIX)):
                        names.append(moniker)
                except OSError:
                    continue
    except OSError:
        return 0
    for n in names:
        if _delete_profile(n) == 0:
            removed += 1
    return removed


if __name__ == "__main__":  # the uninstaller: python -I -m backend.platform_support.sandbox_windows --remove-profiles
    import argparse

    _ap = argparse.ArgumentParser(description="Deciplain's Windows sandbox")
    _ap.add_argument("--remove-profiles", action="store_true", help="delete AppContainer profiles left by interrupted runs")
    if _ap.parse_args().remove_profiles:
        print(json.dumps({"removed_profiles": remove_leftover_profiles()}))

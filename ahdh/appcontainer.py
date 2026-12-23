"""Launch one verifier in a Windows AppContainer without network capabilities."""

from contextlib import contextmanager
import ctypes as c
from ctypes import wintypes as w
import msvcrt
import os
import subprocess
import uuid

from .process_tree import ProcessTree, api, close

POINTER = c.c_void_p
SIZE_T = c.c_size_t
SECURITY_CAPABILITIES_ATTRIBUTE = 0x00020009
HANDLE_LIST_ATTRIBUTE = 0x00020002
CREATE_FLAGS = 0x08080404  # No window, extended startup, Unicode environment, suspended.
STARTF_USESTDHANDLES = 0x100


class StartupInfo(c.Structure):
    _fields_ = [
        ("size", w.DWORD), ("reserved", w.LPWSTR), ("desktop", w.LPWSTR), ("title", w.LPWSTR),
        ("x", w.DWORD), ("y", w.DWORD), ("width", w.DWORD), ("height", w.DWORD),
        ("columns", w.DWORD), ("rows", w.DWORD), ("fill", w.DWORD), ("flags", w.DWORD),
        ("show", w.WORD), ("reserved_size", w.WORD), ("reserved_data", POINTER),
        ("stdin", w.HANDLE), ("stdout", w.HANDLE), ("stderr", w.HANDLE),
    ]


class ExtendedStartupInfo(c.Structure):
    _fields_ = [("startup", StartupInfo), ("attributes", POINTER)]


class ProcessInfo(c.Structure):
    _fields_ = [("process", w.HANDLE), ("thread", w.HANDLE), ("pid", w.DWORD), ("tid", w.DWORD)]


class SecurityCapabilities(c.Structure):
    _fields_ = [("sid", POINTER), ("capabilities", POINTER), ("count", w.DWORD), ("reserved", w.DWORD)]


userenv = c.WinDLL("userenv", use_last_error=True)
advapi = c.WinDLL("advapi32", use_last_error=True)
create_profile = userenv.CreateAppContainerProfile
create_profile.argtypes = [w.LPCWSTR, w.LPCWSTR, w.LPCWSTR, POINTER, w.DWORD, c.POINTER(POINTER)]
create_profile.restype = c.c_long
delete_profile = userenv.DeleteAppContainerProfile
delete_profile.argtypes = [w.LPCWSTR]
delete_profile.restype = c.c_long
free_sid = advapi.FreeSid
free_sid.argtypes = [POINTER]
free_sid.restype = POINTER
sid_to_string = advapi.ConvertSidToStringSidW
sid_to_string.argtypes = [POINTER, c.POINTER(w.LPWSTR)]
sid_to_string.restype = w.BOOL
local_free = api("LocalFree", POINTER, POINTER)
initialize = api("InitializeProcThreadAttributeList", w.BOOL, POINTER, w.DWORD, w.DWORD, c.POINTER(SIZE_T))
update = api("UpdateProcThreadAttribute", w.BOOL, POINTER, w.DWORD, SIZE_T, POINTER, SIZE_T, POINTER, POINTER)
delete_attributes = api("DeleteProcThreadAttributeList", None, POINTER)
create_process = api("CreateProcessW", w.BOOL, w.LPCWSTR, w.LPWSTR, POINTER, POINTER, w.BOOL,
                     w.DWORD, POINTER, w.LPCWSTR, c.POINTER(ExtendedStartupInfo), c.POINTER(ProcessInfo))
resume = api("ResumeThread", w.DWORD, w.HANDLE)
wait = api("WaitForSingleObject", w.DWORD, w.HANDLE, w.DWORD)
get_exit_code = api("GetExitCodeProcess", w.BOOL, w.HANDLE, c.POINTER(w.DWORD))
terminate = api("TerminateProcess", w.BOOL, w.HANDLE, w.UINT)


def checked(result):
    if not result:
        raise c.WinError(c.get_last_error())
    return result


def verifier_profile_name(run):
    if len(run) != 32 or any(char not in "0123456789abcdef" for char in run):
        raise ValueError("Identificador de perfil AppContainer no válido.")
    return "AHDH.Verifier." + run


def remove_profile(name):
    result = delete_profile(name)
    if result:
        raise OSError(f"No se pudo eliminar AppContainer (HRESULT 0x{result & 0xffffffff:08x}).")


@contextmanager
def temporary_profile(name=None):
    name = name or verifier_profile_name(uuid.uuid4().hex)
    sid = POINTER()
    result = create_profile(name, name, "AHDH temporary verifier", None, 0, c.byref(sid))
    if result:
        raise OSError(f"No se pudo crear AppContainer (HRESULT 0x{result & 0xffffffff:08x}).")
    try:
        text = w.LPWSTR()
        checked(sid_to_string(sid, c.byref(text)))
        try:
            yield sid, text.value
        finally:
            local_free(c.cast(text, POINTER))
    finally:
        free_sid(sid)
        remove_profile(name)


@contextmanager
def process_attributes(capabilities, handles):
    length = SIZE_T()
    initialize(None, 2, 0, c.byref(length))
    data = c.create_string_buffer(length.value)
    checked(initialize(data, 2, 0, c.byref(length)))
    try:
        checked(update(data, 0, SECURITY_CAPABILITIES_ATTRIBUTE, c.byref(capabilities),
                       c.sizeof(capabilities), None, None))
        checked(update(data, 0, HANDLE_LIST_ATTRIBUTE, c.byref(handles), c.sizeof(handles), None, None))
        yield c.cast(data, POINTER)
    finally:
        delete_attributes(data)


def run(sid, command, cwd, environment, output, timeout=90):
    """Run a dedicated command, passing only NUL input and the caller-owned output handle."""
    process = ProcessInfo()
    line = c.create_unicode_buffer(subprocess.list2cmdline(command))
    env = c.create_unicode_buffer("\0".join(
        f"{key}={value}" for key, value in sorted(environment.items(), key=lambda item: item[0].casefold())
    ) + "\0")
    capabilities = SecurityCapabilities(sid, None, 0, 0)
    output_handle = msvcrt.get_osfhandle(output.fileno())
    was_inheritable = os.get_handle_inheritable(output_handle)
    with open(os.devnull, "rb") as stdin, ProcessTree() as tree:
        stdin_handle = msvcrt.get_osfhandle(stdin.fileno())
        handles = (w.HANDLE * 2)(stdin_handle, output_handle)
        with process_attributes(capabilities, handles) as attributes:
            startup = ExtendedStartupInfo()
            startup.startup.size = c.sizeof(startup)
            startup.startup.flags = STARTF_USESTDHANDLES
            startup.startup.stdin = stdin_handle
            startup.startup.stdout = startup.startup.stderr = output_handle
            startup.attributes = attributes
            try:
                os.set_handle_inheritable(stdin_handle, True)
                os.set_handle_inheritable(output_handle, True)
                checked(create_process(command[0], line, None, None, True, CREATE_FLAGS, env,
                                       str(cwd), c.byref(startup), c.byref(process)))
            finally:
                os.set_handle_inheritable(output_handle, was_inheritable)
            try:
                try:
                    tree.add(process.pid)
                    checked(resume(process.thread) != 0xffffffff)
                except OSError:
                    terminate(process.process, 1)
                    raise
                result = wait(process.process, int(timeout * 1000))
                if result == 0x102:
                    raise subprocess.TimeoutExpired(command, timeout)
                checked(result == 0)
                code = w.DWORD()
                checked(get_exit_code(process.process, c.byref(code)))
                return code.value
            finally:
                close(process.thread)
                close(process.process)
                tree.stop()

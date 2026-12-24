"""Deciplain's window on Windows: a normal desktop window that shows the interface through Microsoft Edge WebView2.

ctypes only, like _win32.py: no .NET, no extra Python package. The only added file is Microsoft's own, signed
WebView2Loader.dll, which build_bundle.py puts next to the bundled Python; it is loaded by its full path and from
nowhere else. The WebView2 runtime itself is part of Windows 11 and of up-to-date Windows 10.

What the page can do is reduced to what the interface needs: no developer tools, no web messages, no host objects (so
no bridge to this process), no saved passwords or form entries, every permission request (camera, location, ...)
refused, no other address in this window. WEBVIEW2_* environment variables, which could redirect the runtime or open a
debugging port, are dropped before it starts.

The interface numbers (vtable slots) and identifiers below come from WebView2.h in the Microsoft.Web.WebView2 SDK
1.0.4402.50; published WebView2 interfaces never change. The module imports on any system so the tables can be tested;
the window itself runs only on Windows."""
from __future__ import annotations

import hashlib
import os
import sys
import time
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from backend import desktop_window as dw
from backend.platform_support import PlatformFeatureUnavailable

ON_WINDOWS = os.name == "nt"
LOADER_NAME = "WebView2Loader.dll"
APP_USER_MODEL_ID = "me.boussen.Deciplain"  # the same id as on the Start-menu entry (deciplain.iss): one taskbar button
WINDOW_TITLE = "Deciplain"
READY_PROPERTY = "Deciplain.Ready"
BACKGROUND_RGB = (0x0D, 0x0F, 0x15)  # --bg-space in the interface, so the window never flashes white
TEXT_RGB = (0xAA, 0xB6, 0xC3)
DEFAULT_SIZE, MINIMUM_SIZE = (1280, 820), (720, 480)  # at 100 % scaling

TEXT_STARTING = "Starting Deciplain…"
TEXT_UNREACHABLE = "Deciplain's local service is not answering.\nOpen Deciplain again from the Start menu."
TEXT_ENGINE_STOPPED = "The window's web engine stopped.\nOpen Deciplain again from the Start menu."

# interface -> (identifier, {method: vtable slot})
INTERFACES: Dict[str, Any] = {
    "Environment": ("b96d755e-0319-4e92-a296-23436f46a1fc", {"CreateCoreWebView2Controller": 3, "get_BrowserVersionString": 5}),
    "Controller": ("4d00c0d1-9434-4eb6-8078-8697a560334f", {
        "put_IsVisible": 4, "put_Bounds": 6, "MoveFocus": 12, "add_AcceleratorKeyPressed": 19,
        "NotifyParentWindowPositionChanged": 23, "Close": 24, "get_CoreWebView2": 25}),
    "Controller2": ("c979903e-d4ca-4228-92eb-47ee3fa96eab", {"put_DefaultBackgroundColor": 27}),
    "WebView": ("76eceacb-0462-4d94-ac83-423a6793775e", {
        "get_Settings": 3, "Navigate": 5, "add_NavigationStarting": 7, "add_NavigationCompleted": 15,
        "add_FrameNavigationStarting": 17, "add_PermissionRequested": 23, "add_ProcessFailed": 25, "ExecuteScript": 29,
        "Reload": 31, "get_BrowserProcessId": 37, "add_NewWindowRequested": 44, "add_ContainsFullScreenElementChanged": 52,
        "get_ContainsFullScreenElement": 54, "add_WindowCloseRequested": 59}),
    "Settings": ("e562e4f0-d7fa-43ac-8d71-c05150499f00", {
        "get_IsWebMessageEnabled": 5, "put_IsWebMessageEnabled": 6, "get_AreDevToolsEnabled": 11,
        "put_AreDevToolsEnabled": 12, "get_AreHostObjectsAllowed": 15, "put_AreHostObjectsAllowed": 16}),
    "Settings4": ("cb56846c-4168-4d53-b04f-03b6d6796ff2", {"put_IsPasswordAutosaveEnabled": 26, "put_IsGeneralAutofillEnabled": 28}),
    "NavigationStartingArgs": ("5b495469-e119-438a-9b18-7604f25f2e49", {"get_Uri": 3, "get_IsUserInitiated": 4, "put_Cancel": 8}),
    "NavigationCompletedArgs": ("30d68b7d-20d9-4752-a9ca-ec8448fbb5c1", {"get_IsSuccess": 3, "get_WebErrorStatus": 4}),
    "NewWindowArgs": ("34acb11c-fc37-4418-9132-f9c21d1eafb9", {"get_Uri": 3, "put_Handled": 6, "get_IsUserInitiated": 8}),
    "PermissionArgs": ("973ae2ef-ff18-4894-8fb2-3c758f046810", {"get_PermissionKind": 4, "put_State": 7}),
    "ProcessFailedArgs": ("8155a9a4-1474-4a86-8cae-151b0fa6b8ca", {"get_ProcessFailedKind": 3}),
    "AcceleratorKeyArgs": ("9f760f8a-fb79-42be-9990-7b56900fa9c7", {"get_KeyEventKind": 3, "get_VirtualKey": 4, "put_Handled": 8}),
}
HANDLER_IDS: Dict[str, str] = {
    "EnvironmentCompleted": "4e8a3389-c9d8-4bd2-b6b5-124fee6cc14d",
    "ControllerCompleted": "6c4819f3-c9b7-4260-8127-c9f5bde7f68c",
    "NavigationStarting": "9adbe429-f36d-432b-9ddc-f8881fbd76e3",
    "NavigationCompleted": "d33a35bf-1c49-4f98-93ab-006e0533fe1c",
    "NewWindowRequested": "d4c185fe-c81c-4989-97af-2d3fa7ab5651",
    "PermissionRequested": "15e1c6a3-c72a-4df3-91d7-d097fbec6bfd",
    "ProcessFailed": "79e0aea4-990b-42d9-aa1d-0fcc2e5bc7f1",
    "WindowCloseRequested": "5c19e9e0-092f-486b-affa-ca8231913039",
    "AcceleratorKeyPressed": "b29c7e28-fa79-41a8-8e44-65811c76dcb2",
    "ContainsFullScreenElementChanged": "e45d98b1-afef-45be-8baf-6c7728867f73",
    "ExecuteScriptCompleted": "49511172-cc67-4bca-9923-137112f4c4cc",
}
IID_IUNKNOWN = "00000000-0000-0000-c000-000000000046"
PERMISSION_DENY = 2
PROCESS_BROWSER_EXITED, PROCESS_RENDER_EXITED = 0, 1

WM_DESTROY, WM_MOVE, WM_SIZE, WM_SETFOCUS, WM_PAINT, WM_CLOSE = 0x2, 0x3, 0x5, 0x7, 0xF, 0x10
WM_ERASEBKGND, WM_ENDSESSION, WM_GETMINMAXINFO, WM_KEYDOWN, WM_DPICHANGED = 0x14, 0x16, 0x24, 0x100, 0x2E0
WM_APP_SHOW = 0x8000 + 1  # from the launcher: come to the front and load the page, or let the open page sign in again
# Run in the open page when Deciplain is started again. The page can be locked, have an expired session or
# belong to a server that was restarted: then it loads again, which signs it in. A valid session leaves it as it is.
SIGN_IN_AGAIN_SCRIPT = ("fetch('/api/orchestrator/auth/session',{cache:'no-store'}).then(r=>r.json())"
                        ".then(s=>{if(s.authenticated===false)location.reload()}).catch(()=>{})")
VK_F11 = 0x7A
SW_SHOWNORMAL, SW_SHOWMAXIMIZED, SW_SHOWMINIMIZED, SW_RESTORE = 1, 3, 2, 9
WS_OVERLAPPEDWINDOW, WS_CLIPCHILDREN = 0x00CF0000, 0x02000000
GWL_STYLE = -16

if ON_WINDOWS:  # pragma: no cover - Windows only
    import ctypes
    from ctypes import wintypes

    HRESULT, LPVOID, HWND, BOOL, UINT = ctypes.c_long, ctypes.c_void_p, wintypes.HWND, wintypes.BOOL, wintypes.UINT
    LRESULT, WPARAM, LPARAM = ctypes.c_ssize_t, ctypes.c_size_t, ctypes.c_ssize_t
    RECT = wintypes.RECT
    WNDPROC = ctypes.WINFUNCTYPE(LRESULT, HWND, UINT, WPARAM, LPARAM)

    class GUID(ctypes.Structure):
        _fields_ = [("bytes", ctypes.c_ubyte * 16)]

        def __init__(self, text: str) -> None:
            super().__init__((ctypes.c_ubyte * 16)(*uuid.UUID(text).bytes_le))

    class COLOR(ctypes.Structure):
        _fields_ = [("A", ctypes.c_ubyte), ("R", ctypes.c_ubyte), ("G", ctypes.c_ubyte), ("B", ctypes.c_ubyte)]

    class WNDCLASSEXW(ctypes.Structure):
        _fields_ = [("cbSize", UINT), ("style", UINT), ("lpfnWndProc", WNDPROC), ("cbClsExtra", ctypes.c_int),
                    ("cbWndExtra", ctypes.c_int), ("hInstance", LPVOID), ("hIcon", LPVOID), ("hCursor", LPVOID),
                    ("hbrBackground", LPVOID), ("lpszMenuName", wintypes.LPCWSTR), ("lpszClassName", wintypes.LPCWSTR),
                    ("hIconSm", LPVOID)]

    class WINDOWPLACEMENT(ctypes.Structure):
        _fields_ = [("length", UINT), ("flags", UINT), ("showCmd", UINT), ("ptMinPosition", wintypes.POINT),
                    ("ptMaxPosition", wintypes.POINT), ("rcNormalPosition", RECT)]

    class MINMAXINFO(ctypes.Structure):
        _fields_ = [("ptReserved", wintypes.POINT), ("ptMaxSize", wintypes.POINT), ("ptMaxPosition", wintypes.POINT),
                    ("ptMinTrackSize", wintypes.POINT), ("ptMaxTrackSize", wintypes.POINT)]

    class MONITORINFO(ctypes.Structure):
        _fields_ = [("cbSize", wintypes.DWORD), ("rcMonitor", RECT), ("rcWork", RECT), ("dwFlags", wintypes.DWORD)]

    class PAINTSTRUCT(ctypes.Structure):
        _fields_ = [("hdc", LPVOID), ("fErase", BOOL), ("rcPaint", RECT), ("fRestore", BOOL), ("fIncUpdate", BOOL),
                    ("rgbReserved", ctypes.c_ubyte * 32)]

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    gdi32 = ctypes.WinDLL("gdi32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    ole32 = ctypes.WinDLL("ole32")
    shell32 = ctypes.WinDLL("shell32")

    def _sig(fn, restype, *argtypes):
        fn.restype, fn.argtypes = restype, list(argtypes)
        return fn

    _sig(user32.DefWindowProcW, LRESULT, HWND, UINT, WPARAM, LPARAM)
    _sig(user32.RegisterClassExW, wintypes.ATOM, ctypes.POINTER(WNDCLASSEXW))
    _sig(user32.CreateWindowExW, HWND, wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD, ctypes.c_int,
         ctypes.c_int, ctypes.c_int, ctypes.c_int, HWND, LPVOID, LPVOID, LPVOID)
    _sig(user32.DestroyWindow, BOOL, HWND)
    _sig(user32.ShowWindow, BOOL, HWND, ctypes.c_int)
    _sig(user32.UpdateWindow, BOOL, HWND)
    _sig(user32.FindWindowW, HWND, wintypes.LPCWSTR, wintypes.LPCWSTR)
    _sig(user32.IsWindow, BOOL, HWND)
    _sig(user32.IsIconic, BOOL, HWND)
    _sig(user32.PostMessageW, BOOL, HWND, UINT, WPARAM, LPARAM)
    _sig(user32.GetMessageW, ctypes.c_int, ctypes.POINTER(wintypes.MSG), HWND, UINT, UINT)
    _sig(user32.TranslateMessage, BOOL, ctypes.POINTER(wintypes.MSG))
    _sig(user32.DispatchMessageW, LRESULT, ctypes.POINTER(wintypes.MSG))
    _sig(user32.PostQuitMessage, None, ctypes.c_int)
    _sig(user32.SetForegroundWindow, BOOL, HWND)
    _sig(user32.AllowSetForegroundWindow, BOOL, wintypes.DWORD)
    _sig(user32.GetWindowThreadProcessId, wintypes.DWORD, HWND, ctypes.POINTER(wintypes.DWORD))
    _sig(user32.GetClientRect, BOOL, HWND, ctypes.POINTER(RECT))
    _sig(user32.GetWindowPlacement, BOOL, HWND, ctypes.POINTER(WINDOWPLACEMENT))
    _sig(user32.SetWindowPlacement, BOOL, HWND, ctypes.POINTER(WINDOWPLACEMENT))
    _sig(user32.SetWindowPos, BOOL, HWND, HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, UINT)
    _sig(user32.GetWindowLongW, ctypes.c_long, HWND, ctypes.c_int)
    _sig(user32.SetWindowLongW, ctypes.c_long, HWND, ctypes.c_int, ctypes.c_long)
    _sig(user32.MonitorFromRect, LPVOID, ctypes.POINTER(RECT), wintypes.DWORD)
    _sig(user32.MonitorFromWindow, LPVOID, HWND, wintypes.DWORD)
    _sig(user32.GetMonitorInfoW, BOOL, LPVOID, ctypes.POINTER(MONITORINFO))
    _sig(user32.SystemParametersInfoW, BOOL, UINT, UINT, LPVOID, UINT)
    _sig(user32.LoadImageW, LPVOID, LPVOID, wintypes.LPCWSTR, UINT, ctypes.c_int, ctypes.c_int, UINT)
    _sig(user32.LoadCursorW, LPVOID, LPVOID, LPVOID)
    _sig(user32.GetSystemMetrics, ctypes.c_int, ctypes.c_int)
    _sig(user32.SetPropW, BOOL, HWND, wintypes.LPCWSTR, LPVOID)
    _sig(user32.GetPropW, LPVOID, HWND, wintypes.LPCWSTR)
    _sig(user32.RemovePropW, LPVOID, HWND, wintypes.LPCWSTR)
    _sig(user32.InvalidateRect, BOOL, HWND, LPVOID, BOOL)
    _sig(user32.BeginPaint, LPVOID, HWND, ctypes.POINTER(PAINTSTRUCT))
    _sig(user32.EndPaint, BOOL, HWND, ctypes.POINTER(PAINTSTRUCT))
    _sig(user32.FillRect, ctypes.c_int, LPVOID, ctypes.POINTER(RECT), LPVOID)
    _sig(user32.DrawTextW, ctypes.c_int, LPVOID, wintypes.LPCWSTR, ctypes.c_int, ctypes.POINTER(RECT), UINT)
    _sig(gdi32.CreateSolidBrush, LPVOID, wintypes.DWORD)
    _sig(gdi32.CreateFontW, LPVOID, *([ctypes.c_int] * 5), *([wintypes.DWORD] * 8), wintypes.LPCWSTR)
    _sig(gdi32.SelectObject, LPVOID, LPVOID, LPVOID)
    _sig(gdi32.DeleteObject, BOOL, LPVOID)
    _sig(gdi32.SetTextColor, wintypes.DWORD, LPVOID, wintypes.DWORD)
    _sig(gdi32.SetBkMode, ctypes.c_int, LPVOID, ctypes.c_int)
    _sig(kernel32.GetModuleHandleW, LPVOID, wintypes.LPCWSTR)
    _sig(ole32.CoInitializeEx, HRESULT, LPVOID, wintypes.DWORD)
    _sig(ole32.CoUninitialize, None)
    _sig(ole32.CoTaskMemFree, None, LPVOID)
    _sig(shell32.SetCurrentProcessExplicitAppUserModelID, HRESULT, wintypes.LPCWSTR)


def window_class_name(state_root: Path) -> str:
    """One window per state folder: its class name identifies it, so a second start finds the open window."""
    key = os.path.normcase(str(Path(state_root).resolve()))
    return "Deciplain.Window." + hashlib.sha256(key.encode("utf-8", "surrogatepass")).hexdigest()[:24]


def _colorref(rgb) -> int:
    return rgb[0] | rgb[1] << 8 | rgb[2] << 16


def drop_webview_environment(environ=os.environ) -> List[str]:
    """Removes WEBVIEW2_* variables: they can point the runtime elsewhere, add browser arguments or open a debugger."""
    names = [n for n in list(environ) if n.upper().startswith("WEBVIEW2_")]
    for n in names:
        environ.pop(n, None)
    return names


# ------------------------------------------------------------------------------------------------ the loader

def loader_path() -> Path:
    return Path(sys.executable).resolve().parent / LOADER_NAME


def _load_loader():  # pragma: no cover - Windows only
    path = loader_path()
    dll = ctypes.WinDLL(str(path), winmode=0x00000100 | 0x00000800)  # its own folder and System32, nothing else
    _sig(dll.GetAvailableCoreWebView2BrowserVersionString, HRESULT, wintypes.LPCWSTR, ctypes.POINTER(LPVOID))
    _sig(dll.CreateCoreWebView2EnvironmentWithOptions, HRESULT, wintypes.LPCWSTR, wintypes.LPCWSTR, LPVOID, LPVOID)
    return dll


def _take_string(ptr) -> str:  # pragma: no cover - Windows only
    if not ptr.value:
        return ""
    try:
        return ctypes.wstring_at(ptr.value)
    finally:
        ole32.CoTaskMemFree(ptr)


def runtime_status() -> Dict[str, Any]:
    out: Dict[str, Any] = {"available": False, "engine": "webview2", "version": None, "reason": ""}
    if not ON_WINDOWS:
        return dict(out, reason="This window runs only on Windows.")
    if not loader_path().is_file():
        return dict(out, reason=f"{LOADER_NAME} is not next to this Python (it is part of the Windows installer).")
    try:
        drop_webview_environment()
        text = LPVOID()
        hr = _load_loader().GetAvailableCoreWebView2BrowserVersionString(None, ctypes.byref(text))
        version = _take_string(text)
    except OSError as exc:
        return dict(out, reason=f"{LOADER_NAME} could not be loaded ({exc}).")
    if hr < 0 or not version:
        return dict(out, reason="The Microsoft Edge WebView2 runtime is not installed.")
    return dict(out, available=True, version=version)


# ------------------------------------------------------------------------------------------------ talking to the window

def find_window(state_root: Path) -> Optional[int]:
    if not ON_WINDOWS:
        return None
    return user32.FindWindowW(window_class_name(state_root), None) or None


def window_pid(hwnd: int) -> int:  # pragma: no cover - Windows only
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    return int(pid.value)


def window_is_ready(hwnd: int) -> bool:  # pragma: no cover - Windows only
    """True once the web view exists, so the page can load at once."""
    return bool(user32.GetPropW(hwnd, READY_PROPERTY))


def show_window(hwnd: int) -> bool:  # pragma: no cover - Windows only
    user32.AllowSetForegroundWindow(window_pid(hwnd))
    return bool(user32.PostMessageW(hwnd, WM_APP_SHOW, 0, 0))


def close_window(state_root: Path, wait_seconds: float = 10.0) -> bool:
    """Asks the open window to close, as its X button does, and waits until it is gone. False when none is open."""
    hwnd = find_window(state_root)
    if hwnd is None:
        return False
    from backend.platform_support.processes import pid_alive

    pid = window_pid(hwnd)
    user32.PostMessageW(hwnd, WM_CLOSE, 0, 0)
    deadline = time.monotonic() + wait_seconds
    while time.monotonic() < deadline:
        if not pid_alive(pid):
            return True
        time.sleep(0.05)
    raise TimeoutError(f"Deciplain's window (process {pid}) did not close within {wait_seconds:.0f} s.")


# ------------------------------------------------------------------------------------------------ COM

if ON_WINDOWS:  # pragma: no cover - Windows only
    _INVOKE = ctypes.WINFUNCTYPE(HRESULT, LPVOID, LPVOID, LPVOID)
    _QUERY = ctypes.WINFUNCTYPE(HRESULT, LPVOID, ctypes.POINTER(GUID), ctypes.POINTER(LPVOID))
    _COUNT = ctypes.WINFUNCTYPE(ctypes.c_ulong, LPVOID)

    class ComObject:
        """A WebView2 interface pointer with the methods named in INTERFACES. `owned`: this object holds one reference
        and gives it back with release(); event arguments are only borrowed for the duration of the event."""

        def __init__(self, kind: str, ptr: int, *, owned: bool = True) -> None:
            if not ptr:
                raise OSError(f"no {kind} object")
            self.kind, self.ptr, self._owned = kind, int(ptr), owned
            self._slots = INTERFACES[kind][1]

        def _fn(self, slot: int, restype, *argtypes):
            table = ctypes.cast(self.ptr, ctypes.POINTER(ctypes.POINTER(LPVOID)))[0]
            return ctypes.WINFUNCTYPE(restype, LPVOID, *argtypes)(table[slot])

        def call(self, method: str, *args) -> None:
            """args: (ctypes type, value) pairs. A failing HRESULT raises OSError."""
            hr = self._fn(self._slots[method], HRESULT, *[t for t, _ in args])(self.ptr, *[v for _, v in args])
            if hr < 0:
                raise OSError(f"{self.kind}.{method} failed: 0x{hr & 0xFFFFFFFF:08X}")

        def get(self, method: str, ctype):
            value = ctype()
            self.call(method, (ctypes.POINTER(ctype), ctypes.byref(value)))
            return value

        def text(self, method: str) -> str:
            return _take_string(self.get(method, LPVOID))

        def query(self, kind: str) -> Optional["ComObject"]:
            out = LPVOID()
            iid = GUID(INTERFACES[kind][0])
            hr = self._fn(0, HRESULT, ctypes.POINTER(GUID), ctypes.POINTER(LPVOID))(self.ptr, ctypes.byref(iid), ctypes.byref(out))
            return ComObject(kind, out.value) if hr >= 0 and out.value else None

        def add_ref(self) -> "ComObject":
            self._fn(1, ctypes.c_ulong)(self.ptr)
            self._owned = True
            return self

        def release(self) -> None:
            if self._owned and self.ptr:
                self._owned = False
                self._fn(2, ctypes.c_ulong)(self.ptr)

    class Handler:
        """A callback object handed to WebView2. The window keeps every handler until the process ends, so its reference
        count never frees anything. An error inside a callback is logged, never raised into the caller."""

        def __init__(self, kind: str, fn: Callable[[int, int], None], log: Callable[[str], None]) -> None:
            accepted = {uuid.UUID(HANDLER_IDS[kind]).bytes_le, uuid.UUID(IID_IUNKNOWN).bytes_le}

            def query(this, iid, out):
                if bytes(iid.contents.bytes) in accepted:
                    out[0] = this
                    return 0
                out[0] = None
                return -2147467262  # E_NOINTERFACE

            def invoke(_this, a, b):
                try:
                    fn(a or 0, b or 0)
                except Exception as exc:
                    log(f"{kind}: {type(exc).__name__}: {exc}")
                return 0

            self._keep = (_QUERY(query), _COUNT(lambda _t: 2), _COUNT(lambda _t: 1), _INVOKE(invoke))
            self._table = (LPVOID * 4)(*[ctypes.cast(f, LPVOID).value for f in self._keep])
            self._object = LPVOID(ctypes.addressof(self._table))
            self.ptr = ctypes.addressof(self._object)


# ------------------------------------------------------------------------------------------------ the window

class AppWindow:  # pragma: no cover - Windows only
    def __init__(self, *, origin: str, state_root: Path, on_loaded: Optional[Callable[["AppWindow"], None]] = None) -> None:
        if not ON_WINDOWS:
            raise PlatformFeatureUnavailable("Deciplain's own window", "This window runs only on Windows.")
        self.origin, self.state_root = origin, Path(state_root)
        self.on_loaded = on_loaded
        self.hwnd = self.env = self.controller = self.webview = None
        self._handlers: List[Any] = []
        self._text = TEXT_STARTING
        self._show_page = self._wanted = self._engine_dead = False
        self._fullscreen: Optional[Any] = None
        self._reloads: List[float] = []
        self._exit_code = dw.EXIT_CLOSED
        self._t0 = time.monotonic()

    def log(self, text: str) -> None:
        """Local diagnostics without page content or full addresses."""
        try:
            with open(self.state_root / dw.WINDOW_LOG_FILENAME, "a", encoding="utf-8") as fh:
                fh.write(f"{time.strftime('%Y-%m-%dT%H:%M:%S')} +{time.monotonic() - self._t0:.3f}s {text[:300]}\n")
        except OSError:
            pass

    def _handler(self, kind: str, fn) -> int:
        h = Handler(kind, fn, self.log)
        self._handlers.append(h)
        return h.ptr

    def run(self) -> int:
        log_file = self.state_root / dw.WINDOW_LOG_FILENAME
        if log_file.is_symlink():
            raise PermissionError("SYMLINK_ESCAPE_FORBIDDEN: window.log cannot be a symlink.")
        log_file.write_text("", encoding="utf-8")  # one session per log
        drop_webview_environment()
        user32.SetProcessDpiAwarenessContext(LPVOID(-4))  # per monitor, version 2: sharp on every screen
        shell32.SetCurrentProcessExplicitAppUserModelID(APP_USER_MODEL_ID)
        if ole32.CoInitializeEx(None, 0x2) < 0:  # single-threaded apartment, which WebView2 requires
            self.log("COM could not be started")
            return dw.EXIT_ENGINE_FAILED
        try:
            self._create_window()
            try:
                self._start_engine()
            except OSError as exc:
                self.log(f"web view could not start: {exc}")
                return dw.EXIT_ENGINE_FAILED
            msg = wintypes.MSG()
            while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
                user32.TranslateMessage(ctypes.byref(msg))
                user32.DispatchMessageW(ctypes.byref(msg))
            return self._exit_code
        finally:
            ole32.CoUninitialize()

    # ---- window
    def _dpi(self) -> int:
        try:
            return int(user32.GetDpiForWindow(HWND(self.hwnd))) or 96
        except AttributeError:
            return 96

    def _icon(self, metric: int):
        for path in (Path(sys.executable).resolve().parent.parent / "Deciplain.ico",
                     Path(__file__).resolve().parents[2] / "brand" / "favicon.ico"):
            if path.is_file():
                size = user32.GetSystemMetrics(metric)
                icon = user32.LoadImageW(None, str(path), 1, size, size, 0x10)  # IMAGE_ICON from a file
                if icon:
                    return icon
        return None

    def _create_window(self) -> None:
        self._wndproc = WNDPROC(self._on_message)
        self._brush = gdi32.CreateSolidBrush(_colorref(BACKGROUND_RGB))
        cls = WNDCLASSEXW()
        cls.cbSize = ctypes.sizeof(WNDCLASSEXW)
        cls.lpfnWndProc = self._wndproc
        cls.hInstance = kernel32.GetModuleHandleW(None)
        cls.hIcon, cls.hIconSm = self._icon(11), self._icon(49)  # SM_CXICON, SM_CXSMICON
        cls.hCursor = user32.LoadCursorW(None, LPVOID(32512))
        cls.hbrBackground = self._brush
        cls.lpszClassName = window_class_name(self.state_root)
        if not user32.RegisterClassExW(ctypes.byref(cls)):
            raise ctypes.WinError(ctypes.get_last_error())
        self.hwnd = user32.CreateWindowExW(0, cls.lpszClassName, WINDOW_TITLE, WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
                                           -2147483648, 0, 800, 600, None, None, cls.hInstance, None)
        if not self.hwnd:
            raise ctypes.WinError(ctypes.get_last_error())
        try:  # dark title bar, to match the interface (Windows 10 20H1 and newer; ignored elsewhere)
            on = BOOL(1)
            ctypes.WinDLL("dwmapi").DwmSetWindowAttribute(HWND(self.hwnd), 20, ctypes.byref(on), 4)
        except OSError:
            pass
        self._place_window()
        user32.UpdateWindow(self.hwnd)

    def _place_window(self) -> None:
        saved = dw.load_window_state(self.state_root)
        rect = RECT(*saved["rect"]) if saved else None
        if rect is None or not user32.MonitorFromRect(ctypes.byref(rect), 0):  # that screen is no longer connected
            info = MONITORINFO(cbSize=ctypes.sizeof(MONITORINFO))
            user32.GetMonitorInfoW(user32.MonitorFromWindow(self.hwnd, 1), ctypes.byref(info))
            w = info.rcWork
            width, height = (min(size * self._dpi() // 96, limit) for size, limit in
                             zip(DEFAULT_SIZE, (w.right - w.left, w.bottom - w.top)))
            left, top = (w.right - w.left - width) // 2, (w.bottom - w.top - height) // 2  # workspace coordinates
            rect = RECT(left, top, left + width, top + height)
        place = WINDOWPLACEMENT(length=ctypes.sizeof(WINDOWPLACEMENT), rcNormalPosition=rect,
                                showCmd=SW_SHOWMAXIMIZED if saved.get("maximized") else SW_SHOWNORMAL)
        user32.SetWindowPlacement(self.hwnd, ctypes.byref(place))

    def _save_placement(self) -> None:
        place = self._fullscreen[1] if self._fullscreen else WINDOWPLACEMENT(length=ctypes.sizeof(WINDOWPLACEMENT))
        if self._fullscreen or user32.GetWindowPlacement(self.hwnd, ctypes.byref(place)):
            r = place.rcNormalPosition
            maximized = place.showCmd == SW_SHOWMAXIMIZED or (place.showCmd == SW_SHOWMINIMIZED and bool(place.flags & 2))
            dw.save_window_state(self.state_root, (r.left, r.top, r.right, r.bottom), maximized)

    def set_fullscreen(self, on: bool) -> None:
        if on == bool(self._fullscreen):
            return
        style = user32.GetWindowLongW(self.hwnd, GWL_STYLE)
        if on:
            place = WINDOWPLACEMENT(length=ctypes.sizeof(WINDOWPLACEMENT))
            info = MONITORINFO(cbSize=ctypes.sizeof(MONITORINFO))
            user32.GetWindowPlacement(self.hwnd, ctypes.byref(place))
            user32.GetMonitorInfoW(user32.MonitorFromWindow(self.hwnd, 2), ctypes.byref(info))
            self._fullscreen = (style, place)
            user32.SetWindowLongW(self.hwnd, GWL_STYLE, style & ~WS_OVERLAPPEDWINDOW)
            m = info.rcMonitor
            user32.SetWindowPos(self.hwnd, None, m.left, m.top, m.right - m.left, m.bottom - m.top, 0x20 | 0x200 | 0x4)
        else:
            old_style, place = self._fullscreen
            self._fullscreen = None
            user32.SetWindowLongW(self.hwnd, GWL_STYLE, old_style)
            user32.SetWindowPlacement(self.hwnd, ctypes.byref(place))
            user32.SetWindowPos(self.hwnd, None, 0, 0, 0, 0, 0x20 | 0x200 | 0x4 | 0x2 | 0x1)  # frame changed only

    def _paint(self) -> None:
        ps = PAINTSTRUCT()
        hdc = user32.BeginPaint(self.hwnd, ctypes.byref(ps))
        rect = RECT()
        user32.GetClientRect(self.hwnd, ctypes.byref(rect))
        user32.FillRect(hdc, ctypes.byref(rect), self._brush)
        font = gdi32.CreateFontW(-self._dpi() * 12 // 72, 0, 0, 0, 400, 0, 0, 0, 1, 0, 0, 5, 0, "Segoe UI")
        old = gdi32.SelectObject(hdc, font)
        gdi32.SetTextColor(hdc, _colorref(TEXT_RGB))
        gdi32.SetBkMode(hdc, 1)
        rect.top = max(0, (rect.bottom - rect.top) // 2 - self._dpi() * 24 // 96)
        user32.DrawTextW(hdc, self._text, -1, ctypes.byref(rect), 0x1)  # centred; "\n" breaks the line
        gdi32.SelectObject(hdc, old)
        gdi32.DeleteObject(font)
        user32.EndPaint(self.hwnd, ctypes.byref(ps))

    def _show_text(self, text: str) -> None:
        """Replaces the page with a plain message drawn by the window itself."""
        self._text, self._show_page = text, False
        if self.controller and not self._engine_dead:
            self.controller.call("put_IsVisible", (BOOL, 0))
        user32.InvalidateRect(self.hwnd, None, True)

    def _on_message(self, hwnd, msg, wparam, lparam):
        try:
            handled = self._handle(hwnd, msg, wparam, lparam)
            if handled is not None:
                return handled
        except Exception as exc:  # a window procedure must always answer
            self.log(f"message 0x{msg:X}: {type(exc).__name__}: {exc}")
        return user32.DefWindowProcW(hwnd, msg, wparam, lparam)

    def _handle(self, hwnd, msg, wparam, lparam) -> Optional[int]:
        live = self.controller is not None and not self._engine_dead
        if msg == WM_SIZE and live:
            self._fit(minimized=wparam == 1)
        elif msg == WM_MOVE and live:
            self.controller.call("NotifyParentWindowPositionChanged")
        elif msg == WM_SETFOCUS and live and self._show_page:
            self.controller.call("MoveFocus", (ctypes.c_int, 0))
            return 0
        elif msg == WM_PAINT and self.hwnd:
            self._paint()
            return 0
        elif msg == WM_KEYDOWN and wparam == VK_F11:
            self.set_fullscreen(not self._fullscreen)
            return 0
        elif msg == WM_GETMINMAXINFO and self.hwnd:
            info = ctypes.cast(lparam, ctypes.POINTER(MINMAXINFO)).contents
            info.ptMinTrackSize.x, info.ptMinTrackSize.y = (v * self._dpi() // 96 for v in MINIMUM_SIZE)
            return 0
        elif msg == WM_DPICHANGED and not self._fullscreen:
            r = ctypes.cast(lparam, ctypes.POINTER(RECT)).contents
            user32.SetWindowPos(hwnd, None, r.left, r.top, r.right - r.left, r.bottom - r.top, 0x4 | 0x10)
            return 0
        elif msg == WM_APP_SHOW:
            self._bring_up()
            return 0
        elif msg == WM_ENDSESSION and wparam:
            self._save_placement()
        elif msg == WM_CLOSE:
            self._save_placement()
            user32.RemovePropW(hwnd, READY_PROPERTY)
            if self.controller is not None:
                controller, self.controller, self.webview = self.controller, None, None
                if not self._engine_dead:
                    controller.call("Close")
            user32.DestroyWindow(hwnd)
            return 0
        elif msg == WM_DESTROY:
            user32.PostQuitMessage(0)
            return 0
        return None

    def _bring_up(self) -> None:
        if user32.IsIconic(self.hwnd):
            user32.ShowWindow(self.hwnd, SW_RESTORE)
        user32.SetForegroundWindow(self.hwnd)
        self._wanted = True
        if self._engine_dead:  # opened again after the web view's own process ended: start a new one in this window
            self.controller = self.webview = None
            self._engine_dead, self._text = False, TEXT_STARTING
            user32.InvalidateRect(self.hwnd, None, True)
            self._start_engine()
        elif self.webview is not None and not self._show_page:
            self._text = TEXT_STARTING
            user32.InvalidateRect(self.hwnd, None, True)
            self.webview.call("Navigate", (wintypes.LPCWSTR, self.origin + "/"))
        elif self.webview is not None:
            self.webview.call("ExecuteScript", (wintypes.LPCWSTR, SIGN_IN_AGAIN_SCRIPT), (LPVOID, None))

    def _fit(self, *, minimized: bool = False) -> None:
        if not minimized:
            rect = RECT()
            user32.GetClientRect(self.hwnd, ctypes.byref(rect))
            self.controller.call("put_Bounds", (RECT, rect))
        self.controller.call("put_IsVisible", (BOOL, int(self._show_page and not minimized)))

    # ---- web view
    def _start_engine(self) -> None:
        self._loader = _load_loader()
        profile = dw.window_profile_dir(self.state_root)
        hr = self._loader.CreateCoreWebView2EnvironmentWithOptions(
            None, str(profile), None, self._handler("EnvironmentCompleted", self._on_environment))
        if hr < 0:
            raise OSError(f"CreateCoreWebView2EnvironmentWithOptions failed: 0x{hr & 0xFFFFFFFF:08X}")

    def _give_up(self, what: str, hr: int) -> None:
        self.log(f"{what} failed: 0x{hr & 0xFFFFFFFF:08X}")
        self._exit_code = dw.EXIT_ENGINE_FAILED
        user32.DestroyWindow(self.hwnd)

    def _on_environment(self, hr: int, ptr: int) -> None:
        if hr & 0x80000000 or not ptr:
            return self._give_up("creating the web view environment", hr)
        self.env = ComObject("Environment", ptr, owned=False).add_ref()
        self.log(f"WebView2 runtime {self.env.text('get_BrowserVersionString')}")
        self.env.call("CreateCoreWebView2Controller", (HWND, self.hwnd),
                      (LPVOID, self._handler("ControllerCompleted", self._on_controller)))

    def _on_controller(self, hr: int, ptr: int) -> None:
        if hr & 0x80000000 or not ptr:
            return self._give_up("creating the web view", hr)
        try:
            self.controller = ComObject("Controller", ptr, owned=False).add_ref()
            self.webview = ComObject("WebView", self.controller.get("get_CoreWebView2", LPVOID).value)
            self._restrict()
            self._subscribe()
            self._fit()
        except OSError as exc:  # never show a page without the restrictions
            self.log(str(exc))
            self.controller = self.webview = None
            return self._give_up("preparing the web view", 0)
        user32.SetPropW(self.hwnd, READY_PROPERTY, LPVOID(1))
        self.log("ready")
        if self._wanted:
            self._bring_up()

    def _restrict(self) -> None:
        settings = ComObject("Settings", self.webview.get("get_Settings", LPVOID).value)
        for name in ("put_IsWebMessageEnabled", "put_AreDevToolsEnabled", "put_AreHostObjectsAllowed"):
            settings.call(name, (BOOL, 0))
        extra = settings.query("Settings4")
        if extra:
            extra.call("put_IsPasswordAutosaveEnabled", (BOOL, 0))
            extra.call("put_IsGeneralAutofillEnabled", (BOOL, 0))
            extra.release()
        settings.release()
        colour = self.controller.query("Controller2")
        if colour:
            colour.call("put_DefaultBackgroundColor", (COLOR, COLOR(255, *BACKGROUND_RGB)))
            colour.release()

    def _subscribe(self) -> None:
        events = (("NavigationStarting", self._on_navigation), ("NavigationCompleted", self._on_loaded_page),
                  ("NewWindowRequested", self._on_new_window), ("PermissionRequested", self._on_permission),
                  ("ProcessFailed", self._on_process_failed),
                  ("ContainsFullScreenElementChanged", self._on_page_fullscreen),
                  ("WindowCloseRequested", lambda _s, _a: user32.PostMessageW(self.hwnd, WM_CLOSE, 0, 0)))
        for name, fn in events:
            self._add_event(self.webview, f"add_{name}", name, fn)
        self._add_event(self.webview, "add_FrameNavigationStarting", "NavigationStarting", self._on_frame_navigation)
        self._add_event(self.controller, "add_AcceleratorKeyPressed", "AcceleratorKeyPressed", self._on_key)

    def _add_event(self, target, method: str, kind: str, fn) -> None:
        token = ctypes.c_int64()
        target.call(method, (LPVOID, self._handler(kind, fn)), (ctypes.POINTER(ctypes.c_int64), ctypes.byref(token)))

    def _open_outside(self, uri: str) -> None:
        self.log("web link opened in the default browser")
        os.startfile(uri)  # only addresses external_url() accepted (http and https)

    def _on_navigation(self, _sender: int, args_ptr: int) -> None:
        self._navigation(args_ptr, frame=False)

    def _on_frame_navigation(self, _sender: int, args_ptr: int) -> None:
        self._navigation(args_ptr, frame=True)

    def _navigation(self, args_ptr: int, *, frame: bool) -> None:
        args = ComObject("NavigationStartingArgs", args_ptr, owned=False)
        decision, uri = dw.BLOCK, ""
        try:
            uri = args.text("get_Uri")
            decision = dw.navigation_decision(uri, self.origin, user_initiated=bool(args.get("get_IsUserInitiated", BOOL).value))
        finally:  # an address that could not be read is not loaded
            if decision != dw.ALLOW:
                args.call("put_Cancel", (BOOL, 1))
                self.log(f"{'frame' if frame else 'page'} navigation kept out of the window ({decision})")
        if decision == dw.EXTERNAL and not frame:
            self._open_outside(uri)

    def _on_new_window(self, _sender: int, args_ptr: int) -> None:
        args = ComObject("NewWindowArgs", args_ptr, owned=False)
        args.call("put_Handled", (BOOL, 1))  # first: whatever follows, WebView2 opens no window of its own
        uri = args.text("get_Uri")
        user = bool(args.get("get_IsUserInitiated", BOOL).value)
        if dw.navigation_decision(uri, self.origin, user_initiated=user, new_window=True) == dw.EXTERNAL:
            self._open_outside(uri)
        else:
            self.log("new window blocked")

    def _on_permission(self, _sender: int, args_ptr: int) -> None:
        args = ComObject("PermissionArgs", args_ptr, owned=False)
        args.call("put_State", (ctypes.c_int, PERMISSION_DENY))
        self.log(f"permission request refused (kind {args.get('get_PermissionKind', ctypes.c_int).value})")

    def _on_loaded_page(self, _sender: int, args_ptr: int) -> None:
        args = ComObject("NavigationCompletedArgs", args_ptr, owned=False)
        if args.get("get_IsSuccess", BOOL).value:
            if not self._show_page:
                self._show_page = True
                self._fit(minimized=bool(user32.IsIconic(self.hwnd)))
                self.controller.call("MoveFocus", (ctypes.c_int, 0))
                self.log("page shown")
            if self.on_loaded:
                self.on_loaded(self)
            return
        status = args.get("get_WebErrorStatus", ctypes.c_int).value
        self.log(f"page did not load (status {status})")
        if status != 14 and not self._show_page:  # 14: cancelled, for example a link sent to the default browser
            self._show_text(TEXT_UNREACHABLE)

    def _on_process_failed(self, _sender: int, args_ptr: int) -> None:
        kind = ComObject("ProcessFailedArgs", args_ptr, owned=False).get("get_ProcessFailedKind", ctypes.c_int).value
        self.log(f"web view process failed (kind {kind})")
        now = time.monotonic()
        self._reloads = [t for t in self._reloads if now - t < 60]
        if kind == PROCESS_RENDER_EXITED and len(self._reloads) < 3:
            self._reloads.append(now)
            self.webview.call("Reload")
        elif kind in (PROCESS_BROWSER_EXITED, PROCESS_RENDER_EXITED):
            self._engine_dead = kind == PROCESS_BROWSER_EXITED
            self._show_text(TEXT_ENGINE_STOPPED)

    def _on_page_fullscreen(self, _sender: int, _args: int) -> None:
        self.set_fullscreen(bool(self.webview.get("get_ContainsFullScreenElement", BOOL).value))

    def _on_key(self, _sender: int, args_ptr: int) -> None:
        args = ComObject("AcceleratorKeyArgs", args_ptr, owned=False)
        if args.get("get_VirtualKey", UINT).value == VK_F11:
            args.call("put_Handled", (BOOL, 1))
            if args.get("get_KeyEventKind", ctypes.c_int).value == 0:
                self.set_fullscreen(not self._fullscreen)

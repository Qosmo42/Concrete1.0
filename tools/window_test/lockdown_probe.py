"""Part of window_test.py. Opens Deciplain's window class in this process, tries from inside the page what the page is
not allowed to do, and prints one line "PROBE {json}". Argument: the address and the state folder."""
import ctypes
import json
import os
import sys
import threading
import time
from pathlib import Path

from backend import desktop_window as dw
from backend.platform_support import window_windows as ww

SCRIPT = r"""(() => {
  const r = window.__r = {};
  r.secure_context = window.isSecureContext;
  r.web_crypto = !!(window.crypto && window.crypto.subtle);
  try { r.bridge = typeof window.chrome.webview.hostObjects.sync.anything; } catch (e) { r.bridge = 'undefined'; }
  const f = document.createElement('iframe'); f.src = 'https://example.com/'; document.body.appendChild(f);
  Notification.requestPermission().then(p => { r.notifications = p; });
  navigator.geolocation.getCurrentPosition(() => { r.geolocation = 'given'; }, () => { r.geolocation = 'refused'; });
  setTimeout(() => {
    r.location = window.location.origin === ORIGIN ? 'stayed' : 'left';
    try { r.frame_outside = f.contentWindow.location.href === 'about:blank' ? 'blocked' : f.contentWindow.location.href; }
    catch (e) { r.frame_outside = 'loaded another origin'; }
  }, 9000);
  // An injected script counts as a click for some seconds. These two come from the page itself when that is over.
  setTimeout(() => {
    window.location.href = 'https://example.com/navigation';
    r.popup = window.open('https://example.com/popup') === null ? 'blocked' : 'opened';
  }, 7000);
})()"""

LINK = r"""(() => { const a = document.createElement('a'); a.href = 'https://example.com/clicked'; a.target = '_blank';
  a.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#333;color:#fff'; a.textContent = 'link';
  document.body.replaceChildren(a); })()"""

result = {}
opened = []
os.startfile = lambda uri: opened.append(uri)  # never opens a real browser from the test


def on_loaded(win):
    win.on_loaded = None
    settings = ww.ComObject("Settings", win.webview.get("get_Settings", ww.LPVOID).value)
    for key, name in (("devtools", "get_AreDevToolsEnabled"), ("web_message", "get_IsWebMessageEnabled"),
                      ("host_objects", "get_AreHostObjectsAllowed")):
        result[key] = settings.get(name, ww.BOOL).value
    run(win, SCRIPT.replace("ORIGIN", json.dumps(win.origin)), None)
    after(win, 11, lambda: run(win, "JSON.stringify(window.__r)", collect))

    def collect(text):
        result.update(json.loads(json.loads(text)), opened_by_script=list(opened))
        run(win, LINK, lambda _t: threading.Thread(target=click_and_finish, args=(win,), daemon=True).start())


def after(win, seconds, fn):
    """Calls fn on the window's thread later, without running a script in the page in the meantime."""
    handle, wm = win._handle, 0x8000 + 77
    win._handle = lambda h, m, w, l: (fn(), 0)[1] if m == wm else handle(h, m, w, l)
    threading.Timer(seconds, lambda: ww.user32.PostMessageW(win.hwnd, wm, 0, 0)).start()


def click_and_finish(win):
    """A real mouse click on a web link: it must reach the default browser and leave the window where it is."""
    u, r = ctypes.windll.user32, ww.RECT()
    ww.user32.SetForegroundWindow(win.hwnd)
    time.sleep(1)
    u.GetWindowRect(ww.HWND(win.hwnd), ctypes.byref(r))
    u.SetCursorPos((r.left + r.right) // 2, (r.top + r.bottom) // 2)
    u.mouse_event(2, 0, 0, 0, 0)
    u.mouse_event(4, 0, 0, 0, 0)
    end = time.monotonic() + 8
    while "https://example.com/clicked" not in opened and time.monotonic() < end:
        time.sleep(0.1)
    result["clicked_link"] = list(opened)
    print("PROBE " + json.dumps(result), flush=True)
    ww.user32.PostMessageW(win.hwnd, ww.WM_CLOSE, 0, 0)


def run(win, script, then):
    def done(_hr, text_ptr):
        if then:
            then(ctypes.wstring_at(text_ptr) if text_ptr else "")

    win.webview.call("ExecuteScript", (ww.wintypes.LPCWSTR, script), (ww.LPVOID, win._handler("ExecuteScriptCompleted", done)))


window = ww.AppWindow(origin=dw.app_origin(sys.argv[1]), state_root=Path(sys.argv[2]), on_loaded=on_loaded)
window._wanted = True
code = window.run()
os._exit(code)

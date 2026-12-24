#!/usr/bin/env python3
"""Packaged entry point (also usable from source).
  Sorne --serve   run the panel service (used by the app launchers)
  Sorne --stop    ask a running panel service to quit
  Sorne           (default) make sure the service is running, then open the Sorne window"""
import os, shutil, subprocess, sys, time, urllib.request
if sys.stdout is None: sys.stdout = open(os.devnull, "w")   # windowed builds have no console
if sys.stderr is None: sys.stderr = open(os.devnull, "w")
import paths
PORT = os.environ.get("SORNE_PORT", "8765"); URL = f"http://127.0.0.1:{PORT}/"
def alive():
    try: return urllib.request.urlopen(URL, timeout=2).status == 200
    except Exception: return False
def serve():
    import panel; panel.main()
def start_service():
    if alive(): return True
    cmd = [sys.executable, "--serve"] if paths.FROZEN else [sys.executable, os.path.abspath(__file__), "--serve"]
    kw = dict(stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True)
    if sys.platform == "win32": kw["creationflags"] = 0x00000008 | 0x08000000 | 0x00000200   # DETACHED | NO_WINDOW | NEW_PROCESS_GROUP
    else: kw["start_new_session"] = True
    subprocess.Popen(cmd, **kw)
    for _ in range(80):
        if alive(): return True
        time.sleep(0.5)
    return False
def find_browser():
    if sys.platform == "win32":
        for base in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles"), os.environ.get("LOCALAPPDATA")):
            for rel in (r"Microsoft\Edge\Application\msedge.exe", r"Google\Chrome\Application\chrome.exe"):
                if base and os.path.exists(os.path.join(base, rel)): return os.path.join(base, rel)
        return None
    for n in ("google-chrome", "chromium", "chromium-browser", "microsoft-edge"):
        if shutil.which(n): return shutil.which(n)
def open_window():
    b = find_browser()
    if b: subprocess.Popen([b, f"--app={URL}", f"--user-data-dir={paths.DATA / 'browser'}", "--window-size=1320,820"])
    else:
        import webbrowser; webbrowser.open(URL)
def stop():
    try:
        tok = (paths.DATA / ".panel_token").read_text().strip()
        urllib.request.urlopen(urllib.request.Request(URL + "api/quit", data=f"t={tok}".encode(), method="POST"), timeout=5)
    except Exception: pass
def fail(msg):
    if sys.platform == "win32":
        import ctypes; ctypes.windll.user32.MessageBoxW(0, msg, "Sorne", 0x10)
    else: print(msg, file=sys.stderr)
def main():
    a = sys.argv[1:]
    if "--serve" in a: return serve()
    if "--stop" in a: return stop()
    if not start_service(): fail("Sorne could not start its background service. Check that port " + PORT + " is free."); sys.exit(1)
    open_window()
if __name__ == "__main__": main()

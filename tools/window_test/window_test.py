"""Checks and measures Deciplain's own window on Windows, with the packaged Python (CI, or any Windows desktop).

    python tools/window_test/window_test.py --bundle build/win/Deciplain [--report FILE] [--shots DIR] [--rounds 3]
        [--part window|browser|lockdown|fallback]   one part only (CI runs them side by side)
        [--remove-runtime]     last step: really uninstalls the WebView2 runtime (throwaway machines only)

It starts Deciplain the way the Start-menu entry does, with temporary state folders and ports, and checks: the window
opens and signs in by itself; a second start brings the same window back; minimise, maximise, full screen, resizing,
remembered position; closing ends every window process while the server keeps running; what the page may not do; and
the fallback to a browser window. It measures time to the window and to a signed-in page, and memory, for the window
and for the browser window it replaces. No key, no model, no request beyond 127.0.0.1. Standard library only
(Pillow, when installed, adds screenshots)."""
from __future__ import annotations

import argparse
import ctypes
import json
import os
import shutil
import socket
import sqlite3
import statistics
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent))
RESULTS: list = []
MEASURED: dict = {}


def check(name, ok, detail=""):
    RESULTS.append({"check": name, "status": "PASS" if ok else "FAIL", "detail": str(detail)[:1500]})
    print(f"{'PASS' if ok else 'FAIL'} {name}: {detail}", flush=True)
    return ok


def wait(fn, seconds, step=0.02):
    end = time.perf_counter() + seconds
    while time.perf_counter() < end:
        v = fn()
        if v:
            return v
        time.sleep(step)
    return None


class App:
    def __init__(self, bundle: Path, name: str, port: int) -> None:
        self.py, self.pyw = str(bundle / "runtime" / "python.exe"), str(bundle / "runtime" / "pythonw.exe")
        self.app, self.port = str(bundle / "app"), port
        self.state = Path(tempfile.mkdtemp(prefix=f"dcp_{name}_")).resolve() / "state"  # resolved: no 8.3 names

    def env(self, **extra):
        env = {k: v for k, v in os.environ.items() if not k.startswith("PYTHON")}
        env.update(LUNA_SOL_DISABLE_DESKTOP_NOTIFICATIONS="1", LUNA_SOL_SUPPRESS_DESKTOP_DIALOG="1", **extra)
        return env

    def cmd(self, *args, windowless=False):
        return [self.pyw if windowless else self.py, "-I", "-X", "utf8", "-m", "backend.orchestrator_launcher",
                "--state-root", str(self.state), "--port", str(self.port), *args]

    def run(self, *args, **extra):
        p = subprocess.run(self.cmd(*args), cwd=self.app, env=self.env(**extra), capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=120, stdin=subprocess.DEVNULL)
        txt = p.stdout[p.stdout.find("{"):] if "{" in p.stdout else "{}"
        return p.returncode, json.loads(txt), p.stderr

    def devices(self):
        db = next(iter(self.state.glob("*trusted*device*.db")), None) or next(iter(self.state.glob("**/*trusted*.db")), None)
        if db is None:
            return []
        try:
            con = sqlite3.connect(f"file:{db.as_posix()}?mode=ro", uri=True, timeout=1)
            try:
                return con.execute("SELECT device_id, status, last_used_at_epoch FROM trusted_devices").fetchall()
            finally:
                con.close()
        except sqlite3.Error:
            return []

    def watch_sign_in(self):
        return SignIn(self)

    def log(self):
        f = self.state / "window.log"
        return f.read_text(encoding="utf-8") if f.is_file() else ""


class SignIn(threading.Thread):
    """Times a completed sign-in from the trusted-device store. A new device becomes ACTIVE only when the page has
    proved its key. A known device is stamped twice: when the launcher arms it, and when the page has signed in."""

    def __init__(self, app: App) -> None:
        super().__init__(daemon=True)
        self.app, self.t0, self.seconds, self.stop = app, time.perf_counter(), None, False
        self.start_stamps = {d[0]: d[2] for d in app.devices() if d[1] == "ACTIVE"}
        self.start()

    def run(self):
        seen: dict = {}
        while not self.stop:
            for did, status, used in self.app.devices():
                if status != "ACTIVE":
                    continue
                if did not in self.start_stamps:
                    self.seconds = time.perf_counter() - self.t0
                    return
                if used != self.start_stamps[did]:
                    seen.setdefault(did, set()).add(used)
                    if len(seen[did]) >= 2:
                        self.seconds = time.perf_counter() - self.t0
                        return
            time.sleep(0.01)

    def result(self, timeout):
        self.join(timeout)
        self.stop = True
        return None if self.seconds is None else round(self.seconds, 2)


def processes():
    ps = ("$p=@{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process | % { $p[[int]$_.IDProcess]=$_.WorkingSetPrivate };"
          "Get-CimInstance Win32_Process | % { [pscustomobject]@{pid=$_.ProcessId;ppid=$_.ParentProcessId;name=$_.Name;"
          "cmd=$_.CommandLine;ws=$_.WorkingSetSize;private=$p[[int]$_.ProcessId]} } | ConvertTo-Json -Compress")
    out = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, encoding="utf-8",
                         errors="replace", timeout=90).stdout
    return json.loads(out)


def tree(procs, roots):
    ids, grown = set(roots), True
    while grown:
        more = {p["pid"] for p in procs if p["ppid"] in ids} - ids
        ids |= more
        grown = bool(more)
    return [p for p in procs if p["pid"] in ids]


def memory(roots_fn):
    procs = processes()
    mine = tree(procs, roots_fn(procs))
    by: dict = {}
    for p in mine:
        by.setdefault(p["name"], [0, 0.0])
        by[p["name"]][0] += 1
        by[p["name"]][1] += (p["private"] or 0) / 2**20
    return {"processes": len(mine), "private_working_set_mb": round(sum((p["private"] or 0) for p in mine) / 2**20, 1),
            "working_set_sum_mb": round(sum((p["ws"] or 0) for p in mine) / 2**20, 1),
            "by_program": {k: {"count": v[0], "private_mb": round(v[1], 1)} for k, v in by.items()}}


def shot(folder, name):
    try:
        from PIL import ImageGrab
        folder.mkdir(parents=True, exist_ok=True)
        ImageGrab.grab().save(folder / f"{name}.png")
    except Exception as exc:
        print(f"(no screenshot: {exc})", flush=True)


def window_checks(app: App, shots: Path, rounds: int) -> None:
    from ctypes import wintypes

    from backend.platform_support import window_windows as ww

    u = ww.user32
    ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    find = lambda: ww.find_window(app.state)

    def rect():
        r = wintypes.RECT()
        ctypes.windll.user32.GetWindowRect(wintypes.HWND(find()), ctypes.byref(r))
        return [r.left, r.top, r.right, r.bottom]

    def start(label):
        sign_in = app.watch_sign_in()
        t = time.perf_counter()
        # as the Start menu does it; the hostile variables must have no effect
        proc = subprocess.Popen(app.cmd(windowless=True), cwd=app.app, env=app.env(
            WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9333"))
        hwnd = wait(find, 60)
        t_window = time.perf_counter() - t
        page = wait(lambda: "page shown" in app.log(), 60)
        t_page = time.perf_counter() - t
        signed = sign_in.result(2 if label == "own_window_server_running" else 15)
        proc.wait(60)
        MEASURED.setdefault(label, []).append({"window_s": round(t_window, 2), "page_s": round(t_page, 2), "signed_in_s": signed})
        return bool(hwnd), bool(page), bool(signed)

    ok = start("own_window_first_start")
    check("window_opens_and_signs_in_by_itself", all(ok), f"window, page, signed in: {ok}; {MEASURED['own_window_first_start'][-1]}")
    time.sleep(3)
    shot(shots, "1_first_start")
    if not find():
        print(app.log())
        return
    with socket.socket() as s:
        s.settimeout(1)
        check("no_debugging_port_from_environment", s.connect_ex(("127.0.0.1", 9333)) != 0, "port 9333 closed")
    pid = ww.window_pid(find())
    MEASURED["own_window_memory"] = memory(lambda _p: {pid})
    check("one_paired_device", [d[1] for d in app.devices()].count("ACTIVE") == 1, app.devices())

    # a second start while the window is minimised
    hwnd = find()
    u.ShowWindow(hwnd, 6)
    wait(lambda: u.IsIconic(hwnd), 5)
    rc, res, err = app.run()
    back = wait(lambda: not u.IsIconic(hwnd), 10)
    check("second_start_brings_same_window_back", rc == 0 and back and find() == hwnd and res.get("window") == "app"
          and ww.window_pid(find()) == pid, f"rc={rc} window={res.get('window')} engine={res.get('window_engine')} {err[-300:]}")

    # opened again while the window is in front with an old page: after a server restart, and when the page's session is gone
    app.run("--stop")
    time.sleep(1)
    sign_in = app.watch_sign_in()
    rc, res, err = app.run()
    signed = sign_in.result(15)
    check("server_restarted_open_window_signs_in", rc == 0 and bool(signed) and find() == hwnd, f"{signed} s, rc={rc} {err[-300:]}")
    time.sleep(2)
    app.run("--stop")
    sign_in = app.watch_sign_in()
    app.run("--no-browser")  # a new server, and the window is not told: its page finds itself signed out
    print(f"(page signed in without being told: {sign_in.result(17)})", flush=True)  # 17 s: that sign-in offer has expired
    shot(shots, "2_signed_out_page")
    sign_in = app.watch_sign_in()
    rc, res, err = app.run()
    signed = sign_in.result(15)
    check("signed_out_open_window_signs_in", rc == 0 and bool(signed) and find() == hwnd and res["server"]["started_new"] is False,
          f"{signed} s, rc={rc} {err[-300:]}")
    time.sleep(1)
    shot(shots, "2_signed_in_again")

    # size, maximise, full screen
    u.SetWindowPos(hwnd, None, 60, 40, 900, 640, 0x4)
    time.sleep(0.5)
    normal = rect()
    u.SetWindowPos(hwnd, None, 60, 40, 300, 200, 0x4)
    time.sleep(0.3)
    small = rect()
    dpi = ctypes.windll.user32.GetDpiForWindow(wintypes.HWND(hwnd))
    check("minimum_size", small[2] - small[0] >= 720 * dpi // 96 and small[3] - small[1] >= 480 * dpi // 96, small)
    u.SetWindowPos(hwnd, None, 60, 40, 900, 640, 0x4)
    screen = [ctypes.windll.user32.GetSystemMetrics(i) for i in (0, 1)]
    u.PostMessageW(hwnd, ww.WM_KEYDOWN, ww.VK_F11, 0)
    time.sleep(1)
    full = rect()
    shot(shots, "2_full_screen")
    u.PostMessageW(hwnd, ww.WM_KEYDOWN, ww.VK_F11, 0)
    time.sleep(1)
    check("full_screen_and_back", full == [0, 0, *screen] and rect() == normal, f"screen {screen}, full {full}, back {rect()} == {normal}")
    u.ShowWindow(hwnd, 3)
    time.sleep(0.5)
    check("maximise", bool(ctypes.windll.user32.IsZoomed(wintypes.HWND(hwnd))), rect())
    u.ShowWindow(hwnd, 9)
    time.sleep(0.5)

    # close: every window process ends, the server stays
    mine = {p["pid"] for p in tree(processes(), {pid})}
    t = time.perf_counter()
    rc, res, err = app.run("--close-window")
    left = wait(lambda: not ({p["pid"] for p in processes()} & mine), 20)
    check("close_ends_all_window_processes", rc == 0 and res.get("window_closed") and left, f"{len(mine)} processes, {time.perf_counter() - t:.1f} s {err[-300:]}")
    check("server_keeps_running", app.run("--status")[1].get("running") is True)

    # later starts: same device, same place
    for i in range(rounds):
        ok = start("own_window_server_running")
        if i == 0:
            # The session (at most one idle hour) may still be valid, so the page need not sign in again: the picture
            # shows the workspace, and starts_with_server_stopped below proves the sign-in with the stored key.
            shot(shots, "4_next_start")
            check("next_start_opens_with_same_device", ok[0] and ok[1] and len(app.devices()) == 1, f"{ok} {app.devices()}")
            check("position_and_size_remembered", rect() == normal, f"{rect()} == {normal}")
        app.run("--close-window")
    for _ in range(rounds):
        app.run("--stop")
        ok = start("own_window_server_stopped")
        app.run("--close-window")
    check("starts_and_signs_in_with_server_stopped", all(ok) and len(app.devices()) == 1, f"{ok} {app.devices()}")
    print("--- window.log\n" + app.log(), flush=True)
    app.run("--stop")


def browser_baseline(app: App, shots: Path, rounds: int) -> None:
    """The window it replaces: --window browser."""
    def kill():
        for p in processes():
            if str(app.state).lower() in (p["cmd"] or "").lower() and p["name"].lower() in ("chrome.exe", "msedge.exe"):
                subprocess.run(["taskkill", "/PID", str(p["pid"]), "/T", "/F"], capture_output=True)

    def start(label):
        sign_in = app.watch_sign_in()
        proc = subprocess.Popen(app.cmd("--window", "browser", windowless=True), cwd=app.app, env=app.env())
        signed = sign_in.result(4 if label == "browser_server_running" else 30)
        MEASURED.setdefault(label, []).append({"signed_in_s": signed})
        proc.wait(60)
        return signed

    ok = start("browser_first_start")
    time.sleep(3)
    shot(shots, "3_browser_window")
    MEASURED["browser_memory"] = memory(lambda ps: {p["pid"] for p in ps if str(app.state).lower() in (p["cmd"] or "").lower()
                                                   and p["name"].lower() in ("chrome.exe", "msedge.exe")})
    check("browser_window_still_works", bool(ok), MEASURED["browser_first_start"][-1])
    check("browser_memory_measured", MEASURED["browser_memory"]["processes"] > 1, MEASURED["browser_memory"]["processes"])
    kill()
    for _ in range(rounds):
        start("browser_server_running")
        kill()
    for _ in range(rounds):
        app.run("--stop")
        start("browser_server_stopped")
        kill()
    # switching from the browser to the own window must pair the window by itself (what an update from rc.3 does)
    rc, res, err = app.run()
    active = wait(lambda: [d for d in app.devices() if d[1] == "ACTIVE"][1:], 30)
    check("update_from_browser_signs_in", rc == 0 and res.get("window") == "app" and bool(active), f"{app.devices()} {err[-300:]}")
    app.run("--close-window")
    app.run("--stop")  # ends every session, so the browser window must sign in with its own key
    sign_in = app.watch_sign_in()
    rc, res, err = app.run("--window", "browser")
    again = sign_in.result(20)
    check("browser_profile_keeps_its_own_device", rc == 0 and bool(again), app.devices())
    kill()
    app.run("--stop")


def lockdown(app: App) -> None:
    """Runs inside the packaged Python: the same window class, with scripts run in the page to try what is not allowed."""
    assert app.run("--no-browser")[0] == 0
    p = subprocess.run([app.py, "-I", "-X", "utf8", str(HERE / "lockdown_probe.py"), f"http://127.0.0.1:{app.port}", str(app.state)],
                       cwd=app.app, env=app.env(), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=90)
    line = next((x for x in p.stdout.splitlines() if x.startswith("PROBE ")), None)
    if not check("lockdown_probe_ran", line is not None, f"rc={p.returncode} {p.stderr[-800:]} {app.log()[-800:]}"):
        return
    r = json.loads(line[6:])
    for name, want in {"secure_context": True, "web_crypto": True, "bridge": "undefined", "devtools": 0, "web_message": 0,
                       "host_objects": 0, "popup": "blocked", "location": "stayed", "geolocation": "refused",
                       "notifications": "denied", "frame_outside": "blocked",
                       "opened_by_script": [], "clicked_link": ["https://example.com/clicked"]}.items():
        check(f"page_{name}", r.get(name) == want, f"{r.get(name)!r}, expected {want!r}")
    print("--- window.log\n" + app.log(), flush=True)
    app.run("--stop")


def fallback(bundle: Path, app: App, remove_runtime: bool) -> None:
    from backend.platform_support import window_windows as ww

    loader = bundle / "runtime" / ww.LOADER_NAME
    hidden = loader.with_suffix(".hidden")

    def expect_browser(name):
        rc, res, err = app.run("--window", "app")
        check(f"{name}_own_window_refused", rc == 1, err[-300:])
        rc, res, err = app.run()
        check(f"{name}_opens_browser_window", rc == 0 and res.get("window") == "browser", res.get("window_fallback_reason") or err[-300:])
        for p in processes():
            if str(app.state).lower() in (p["cmd"] or "").lower() and p["name"].lower() in ("chrome.exe", "msedge.exe"):
                subprocess.run(["taskkill", "/PID", str(p["pid"]), "/T", "/F"], capture_output=True)
        app.run("--stop")

    loader.rename(hidden)
    try:
        expect_browser("missing_loader")
    finally:
        hidden.rename(loader)
    # a web view that is there but cannot start: its profile folder is not a folder
    app.state.mkdir(parents=True, exist_ok=True)
    prof = app.state / "window_profile"
    shutil.rmtree(prof, ignore_errors=True)
    prof.write_text("not a folder")
    rc, res, err = app.run()
    check("broken_web_view_opens_browser_window", rc == 0 and res.get("window") == "browser", res.get("window_fallback_reason") or err[-300:])
    app.run("--stop")
    prof.unlink()
    if remove_runtime:
        base = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft" / "EdgeWebView" / "Application"
        for setup in base.glob("*/Installer/setup.exe"):
            subprocess.run([str(setup), "--uninstall", "--msedgewebview", "--system-level", "--force-uninstall", "--verbose-logging"], timeout=180)
        gone = wait(lambda: not list(base.glob("*/msedgewebview2.exe")), 60, 1)
        if check("runtime_really_removed", gone, base):
            expect_browser("missing_runtime")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--bundle", required=True)
    ap.add_argument("--report", default="window_test_report.json")
    ap.add_argument("--shots", default="window_shots")
    ap.add_argument("--rounds", type=int, default=3)
    ap.add_argument("--part", choices=("window", "browser", "lockdown", "fallback"))
    ap.add_argument("--remove-runtime", action="store_true")
    a = ap.parse_args()
    bundle, shots = Path(a.bundle).resolve(), Path(a.shots).resolve()
    ver = subprocess.run([str(bundle / "runtime" / "python.exe"), "-I", "-c",
                          "import json; from backend.desktop_window import runtime_status; print(json.dumps(runtime_status()))"],
                         cwd=bundle / "app", capture_output=True, text=True)
    status = json.loads(ver.stdout or "{}")
    parts = []
    if check("webview2_available", status.get("available"), status or ver.stderr[-500:]):
        every = {"window": lambda: window_checks(App(bundle, "win", 8771), shots, a.rounds),
                 "browser": lambda: browser_baseline(App(bundle, "chr", 8772), shots, a.rounds),
                 "lockdown": lambda: lockdown(App(bundle, "lock", 8773)),
                 "fallback": lambda: fallback(bundle, App(bundle, "fall", 8774), a.remove_runtime)}
        parts = [every[a.part]] if a.part else list(every.values())
    for part in parts:
        try:
            part()
        except Exception as exc:
            import traceback
            traceback.print_exc()
            check("test_program", False, f"{type(exc).__name__}: {exc}")
    for key, rows in MEASURED.items():
        if isinstance(rows, list) and len(rows) > 1:
            print(key, "median", {k: (round(statistics.median(v), 2) if len(v := [r[k] for r in rows if r[k] is not None]) == len(rows)
                                          else "session reused") for k in rows[0]}, flush=True)
    print(json.dumps(MEASURED, indent=1), flush=True)
    failed = [r["check"] for r in RESULTS if r["status"] != "PASS"]
    Path(a.report).write_text(json.dumps({"tool": "deciplain-window-test", "webview2": status, "passed": not failed,
                                          "measured": MEASURED, "results": RESULTS}, indent=2), encoding="utf-8")
    print(f"{len(RESULTS) - len(failed)} passed, {len(failed)} failed: {failed}", flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())

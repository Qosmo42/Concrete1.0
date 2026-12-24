import argparse
import functools
import http.client
import http.server
import json
import lzma
import os
import re
import shutil
import signal
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time

import probe_tracker

ROOT = os.path.dirname(os.path.abspath(__file__))
CERT = os.path.join(ROOT, "certs", "localhost.pem")
DUMP_DIR = os.path.join(ROOT, "dump")
CONFIG_DIR = os.path.join(ROOT, "config")
# Use user-writable path for dns.conf to avoid permission issues
DNS_CONF = os.path.join(tempfile.gettempdir(), "galberik_dns.conf")
DNS_SCRIPT = os.path.join(ROOT, "scripts", "fakedns.py")
AUTO_HEN_DEFAULT = os.path.join(ROOT, "artifacts", "aniketoshen-1400", "bootstrapper.elf")
AUTO_KSTUFF_DEFAULT = os.path.join(
    ROOT, "artifacts", "kstuff", "kstuff-ng-14.00-notf-fpkgp2-p3.elf"
)
PS5_IP = os.environ.get("PS5_IP", "")
AUTO_KSTUFF_CLI = AUTO_KSTUFF_DEFAULT
SHELLUI_RESET_HELPER = os.path.join(
    ROOT, "artifacts", "shellui-reset", "shellui-toolbox.elf"
)
AUTO_HEN = True
AUTO_HEN_CLI = AUTO_HEN_DEFAULT
AUTO_KSTUFF = True
AUTO_HEN_ON_SUCCESS = False
AUTO_JAILBREAK = False
_AUTO_HEN_LOCK = threading.Lock()
_AUTO_HEN_STARTED = False
_HEN_STATUS_LOCK = threading.Lock()
_HEN_STATUS = {"state": "idle", "message": "HEN has not been requested yet.", "updated": 0}
_GUIDE_LOCK = threading.Lock()
_GUIDE = {"last_seen": 0.0, "away_at": 0.0, "load_at": 0.0}
_SHELLUI_RESET_LOCK = threading.Lock()
_SHELLUI_RESET_STARTED = False
_SHELLUI_RESET = {"state": "idle", "message": "ShellUI has not been reset yet.", "updated": 0}
_STATE_LOCK = threading.Lock()
_STATE_CACHE = {"time": 0.0, "data": None}
_PROBE_TRACKER = None
_PROBE_TRACKER_LOCK = threading.Lock()
ACTIVE_PROBE = os.environ.get("KRAKEN_PROBE_SCRIPT", "")
_PS5_IP_LOCK = threading.Lock()
_AUTO_PS5_IP_ANNOUNCED = False


def learn_ps5_ip(client_address):
    """Auto-detect the PS5 IP from the first non-loopback request if --ps5 is unset."""
    global PS5_IP, _AUTO_PS5_IP_ANNOUNCED
    if not client_address:
        return
    try:
        ip = client_address[0] if isinstance(client_address, (tuple, list)) else str(client_address)
    except (TypeError, IndexError):
        return
    if not ip or ip.startswith("127.") or ip in ("::1", "0.0.0.0", "localhost"):
        return
    with _PS5_IP_LOCK:
        if PS5_IP:
            return
        PS5_IP = ip
        _STATE_CACHE["time"] = 0.0
        _STATE_CACHE["data"] = None
        if not _AUTO_PS5_IP_ANNOUNCED:
            _AUTO_PS5_IP_ANNOUNCED = True
            print("[LOG] PS5 IP auto-detected from request: %s" % ip, flush=True)


def set_hen_status(state, message):
    with _HEN_STATUS_LOCK:
        _HEN_STATUS.update({
            "state": state,
            "message": message,
            "updated": int(time.time()),
        })


def hen_status_snapshot():
    with _HEN_STATUS_LOCK:
        status = dict(_HEN_STATUS)
    # TLG's offline tile can load HEN without this host process sending the
    # bootstrapper, so the worker status alone may be stale after a reboot.
    # Refresh the public status from the console ports before serving it.
    try:
        live = console_state(force=True)
        if live.get("shellui") and live.get("hen_running"):
            status.update({
                "state": "live",
                "message": "HEN live (console reports ShellUI and HEN services).",
                "updated": int(time.time()),
            })
        elif not live.get("jailbroken"):
            status.update({
                "state": "idle",
                "message": "Console is not jailbroken yet.",
                "updated": int(time.time()),
            })
    except Exception:
        pass
    return status


def probe_tracker_instance():
    global _PROBE_TRACKER
    if _PROBE_TRACKER is None:
        with _PROBE_TRACKER_LOCK:
            if _PROBE_TRACKER is None:
                _PROBE_TRACKER = probe_tracker.ProbeTracker(
                    ROOT, os.path.join(ROOT, "probe_history.jsonl"),
                    active_probe=ACTIVE_PROBE)
    return _PROBE_TRACKER


def note_guide_seen():
    with _GUIDE_LOCK:
        _GUIDE["last_seen"] = time.time()


def note_guide_away():
    with _GUIDE_LOCK:
        _GUIDE["away_at"] = time.time()


def note_hen_load_request():
    now = time.time()
    with _GUIDE_LOCK:
        _GUIDE["load_at"] = now
        _GUIDE["away_at"] = 0.0


def guide_is_away(now=None):
    now = time.time() if now is None else now
    with _GUIDE_LOCK:
        away_at = _GUIDE["away_at"]
        last_seen = _GUIDE["last_seen"]
        load_at = _GUIDE["load_at"]
    if away_at and load_at and away_at >= load_at - 1.0 and now - away_at >= 0.8:
        return True, "page hidden/closed beacon"
    if load_at and now - max(last_seen, load_at) >= 2.5:
        return True, "no page polling"
    return False, ""


def set_shellui_reset_status(state, message):
    with _SHELLUI_RESET_LOCK:
        _SHELLUI_RESET.update({
            "state": state,
            "message": message,
            "updated": int(time.time()),
        })


def shellui_reset_snapshot():
    with _SHELLUI_RESET_LOCK:
        return dict(_SHELLUI_RESET)


def hen_health_shellui(timeout=0.8):
    health = fetch_json(5055, "/api/v1/health", timeout)
    data = health.get("data") if isinstance(health, dict) else None
    return bool(isinstance(data, dict) and data.get("shellui"))


def port_open(host, port, timeout=0.5):
    try:
        sock = socket.create_connection((host, port), timeout=timeout)
        sock.close()
        return True
    except OSError:
        return False


def fetch_json(port, path, timeout=0.8):
    conn = http.client.HTTPConnection(PS5_IP, port, timeout=timeout)
    try:
        conn.request("GET", path, headers={"Connection": "close"})
        response = conn.getresponse()
        if response.status != 200:
            return None
        return json.loads(response.read(8192).decode("utf-8", "replace"))
    except Exception:
        return None
    finally:
        try:
            conn.close()
        except Exception:
            pass


def console_state(force=False):
    """Best-effort view of the console from the host side.

    9021 is elfldr/socksrv (the jailbreak process stays alive after the probe);
    5055 is the HEN HTTP API and 9048 is its control listener.  The public
    /api/v1/health endpoint reports whether ShellUI/Toolbox is actually
    connected, which distinguishes a healthy HEN from a half-started one.
    """
    now = time.time()
    with _STATE_LOCK:
        if not force and _STATE_CACHE["data"] and now - _STATE_CACHE["time"] < 1.0:
            return dict(_STATE_CACHE["data"])
    ports = {port: port_open(PS5_IP, port, 0.25) for port in (9021, 5055, 9048)}
    health = fetch_json(5055, "/api/v1/health", 0.8) if ports[5055] else None
    health_data = health.get("data") if isinstance(health, dict) else None
    if not isinstance(health_data, dict):
        health_data = {}
    shellui = bool(health_data.get("shellui"))
    hen_http = bool(health_data)
    hen_running = bool(ports[5055] or ports[9048] or hen_http)
    jailbroken = bool(ports[9021])
    if jailbroken and shellui:
        label = "jailbroken + HEN healthy"
    elif jailbroken and hen_running:
        label = "jailbroken, HEN daemon up (ShellUI not connected)"
    elif jailbroken:
        label = "jailbroken, HEN not running"
    else:
        label = "not jailbroken"
    data = {
        "jailbroken": jailbroken,
        "hen_running": hen_running,
        "hen_http": hen_http,
        "shellui": shellui,
        "hen_version": str(health_data.get("version", "")) if health_data else "",
        "ports": {str(k): bool(v) for k, v in ports.items()},
        "label": label,
        "updated": int(now),
    }
    with _STATE_LOCK:
        _STATE_CACHE["time"] = now
        _STATE_CACHE["data"] = data
    return dict(data)


def wait_port(host, port, seconds):
    end = time.time() + seconds
    while time.time() < end:
        if port_open(host, port, 0.3):
            return True
        time.sleep(0.2)
    return port_open(host, port, 0.3)


def resolve_bootstrapper(path):
    """Return the bootstrapper path, decompressing the bundled .lzma on first use."""
    if os.path.isfile(path):
        return path
    archive = path + ".lzma"
    if os.path.isfile(archive):
        tmp = path + ".tmp"
        print("[LOG] unpacking bundled bootstrapper (%s -> %s)..." %
              (os.path.basename(archive), os.path.basename(path)), flush=True)
        with lzma.open(archive, "rb") as src, open(tmp, "wb") as dst:
            shutil.copyfileobj(src, dst)
        os.replace(tmp, path)
        try:
            os.chmod(path, 0o755)
        except OSError:
            pass
        print("[LOG] bootstrapper ready: %s" % path, flush=True)
    return path


def send_kstuff_to_9021(path):
    """Send the P3 kstuff ELF raw to socksrv :9021 before the HEN bootstrapper.

    kstuff-ng stays resident, so the connection may remain open after it prints
    `FPKG patch installed successfully`; stop reading on the success marker,
    EOF, or a short deadline and then let HEN load on top of it.
    """
    with open(path, "rb") as fp:
        data = fp.read()
    print("[LOG] AUTO-HEN: sending kstuff %s (%d bytes) to %s:9021" %
          (os.path.basename(path), len(data), PS5_IP), flush=True)
    sock = socket.create_connection((PS5_IP, 9021), timeout=10)
    sock.settimeout(0.5)
    t0 = time.time()
    sock.sendall(data)
    sent_s = time.time() - t0
    print("[LOG] AUTO-KSTUFF: sent in %.2fs; waiting for kstuff installation" % sent_s, flush=True)
    deadline = time.time() + 12.0
    buf = b""
    ok = False
    closed = False
    while time.time() < deadline:
        try:
            chunk = sock.recv(4096)
            if not chunk:
                closed = True
                break
            buf += chunk
            while b"\n" in buf:
                line, buf = buf.split(b"\n", 1)
                txt = line.decode("utf-8", "replace").strip()
                if txt:
                    print("[LOG] KSTUFF: " + txt, flush=True)
                    if ("FPKG patch installed successfully" in txt or
                            "already loaded" in txt or
                            "Prosp" in txt and "success" in txt):
                        ok = True
            if ok:
                break
        except socket.timeout:
            continue
    sock.close()
    if not ok and not closed:
        print("[LOG] AUTO-KSTUFF: no completion marker before deadline; continuing", flush=True)
    time.sleep(1.0)


def auto_hen_worker(force=False):
    global _AUTO_HEN_STARTED
    try:
        set_hen_status("waiting", "Waiting for socksrv on TCP 9021...")
        if not wait_port(PS5_IP, 9021, 25):
            print("[LOG] AUTO-HEN: TCP 9021 did not open", flush=True)
            set_hen_status("failed", "TCP 9021 did not open; is the jailbreak ready?")
            return
        if not force and wait_port(PS5_IP, 9048, 0.3):
            print("[LOG] AUTO-HEN: HEN already running (9048 open)", flush=True)
            set_hen_status("live", "HEN already running (TCP 9048 open).")
            return
        if AUTO_HEN:
            resolve_bootstrapper(AUTO_HEN_CLI)
        if not AUTO_HEN or not os.path.isfile(AUTO_HEN_CLI):
            print("[LOG] AUTO-HEN: bootstrapper missing: %s" % AUTO_HEN_CLI, flush=True)
            set_hen_status("failed", "bootstrapper missing on host: %s" % AUTO_HEN_CLI)
            return
        if AUTO_KSTUFF:
            if os.path.isfile(AUTO_KSTUFF_CLI):
                set_hen_status("kstuff", "Sending P3 kstuff (%d MB) to the PS5..." %
                               (os.path.getsize(AUTO_KSTUFF_CLI) // (1024 * 1024)))
                send_kstuff_to_9021(AUTO_KSTUFF_CLI)
                set_hen_status("sending", "P3 kstuff sent — waiting for User's Guide to close before sending AniketosHEN 2.1 bootstrapper...")
            else:
                print("[LOG] AUTO-HEN: kstuff missing (continuing): %s" % AUTO_KSTUFF_CLI, flush=True)
        # Do not inject into ShellUI until the User's Guide page has closed or
        # been backgrounded (auto-close window.close(), pagehide beacon, or no
        # page polling). This avoids the ShellUI-restart/system-error path.
        guide_wait_start = time.time()
        set_hen_status("waiting_home", "P3 kstuff ready — waiting for User's Guide to close (back out to Home if it stays open)...")
        away = False
        why = ""
        while time.time() - guide_wait_start < 20.0:
            away, why = guide_is_away()
            if away:
                break
            time.sleep(0.25)
        if away:
            print("[LOG] AUTO-HEN: User's Guide away (%s); sending bootstrapper" % why, flush=True)
        else:
            print("[LOG] AUTO-HEN: User's Guide still open after 20s; sending bootstrapper anyway", flush=True)
        with open(AUTO_HEN_CLI, "rb") as fp:
            data = fp.read()
        print("[LOG] AUTO-HEN: sending %s (%d bytes) to %s:9021" %
              (os.path.basename(AUTO_HEN_CLI), len(data), PS5_IP), flush=True)
        set_hen_status("sending", "Sending %s (%d MB) to the PS5..." %
                       (os.path.basename(AUTO_HEN_CLI), len(data) // (1024 * 1024)))
        sock = socket.create_connection((PS5_IP, 9021), timeout=10)
        sock.settimeout(60)
        t0 = time.time()
        sock.sendall(data)
        sent_s = time.time() - t0
        print("[LOG] AUTO-HEN: sent in %.2fs; HEN is injecting on Home; reading boot logs" % sent_s, flush=True)
        set_hen_status("sent", "Bootstrapper sent in %.2fs — stay on Home while HEN injects the Toolbox." % sent_s)
        sock.settimeout(1.0)
        deadline = time.time() + 100
        buf = b""
        while time.time() < deadline:
            try:
                chunk = sock.recv(4096)
                if not chunk:
                    break
                buf += chunk
                while b"\n" in buf:
                    line, buf = buf.split(b"\n", 1)
                    txt = line.decode("utf-8", "replace").strip()
                    if txt:
                        print("[LOG] HEN: " + txt, flush=True)
                        set_hen_status("booting", txt[:200])
            except socket.timeout:
                continue
        sock.close()
        if wait_port(PS5_IP, 9048, 30):
            print("[LOG] AUTO-HEN: HEN_LIVE (TCP 9048 open)", flush=True)
            set_hen_status("live", "HEN live (TCP 9048 open).")
        else:
            print("[LOG] AUTO-HEN: sent but TCP 9048 did not open", flush=True)
            set_hen_status("stalled", "Bootstrapper sent, but TCP 9048 did not open. Press Load HEN to retry.")
    except Exception as exc:
        print("[LOG] AUTO-HEN: failed: %s" % exc, flush=True)
        set_hen_status("failed", "HEN send failed: %s" % exc)
    finally:
        with _AUTO_HEN_LOCK:
            _AUTO_HEN_STARTED = False


def start_auto_hen(force=False):
    global _AUTO_HEN_STARTED
    if not AUTO_HEN:
        return
    with _AUTO_HEN_LOCK:
        if _AUTO_HEN_STARTED:
            return
        _AUTO_HEN_STARTED = True
    threading.Thread(target=auto_hen_worker, args=(force,), daemon=True).start()


def shellui_reset_worker(was_connected):
    global _SHELLUI_RESET_STARTED
    try:
        set_shellui_reset_status("running", "Resetting ShellUI and re-injecting the Toolbox...")
        if not wait_port(PS5_IP, 9021, 3):
            set_shellui_reset_status("failed", "Jailbreak socksrv (TCP 9021) is not running.")
            return
        if not os.path.isfile(SHELLUI_RESET_HELPER):
            set_shellui_reset_status("failed", "ShellUI reset helper missing on host: %s" %
                                     os.path.basename(SHELLUI_RESET_HELPER))
            return
        with open(SHELLUI_RESET_HELPER, "rb") as fp:
            data = fp.read()
        print("[LOG] SHELLUI_RESET: sending %s (%d bytes) to %s:9021" %
              (os.path.basename(SHELLUI_RESET_HELPER), len(data), PS5_IP), flush=True)
        sock = socket.create_connection((PS5_IP, 9021), timeout=10)
        sock.settimeout(10)
        sock.sendall(data)
        try:
            sock.shutdown(socket.SHUT_WR)
        except OSError:
            pass
        sock.close()
        print("[LOG] SHELLUI_RESET: helper sent; waiting for ShellUI respawn and Toolbox", flush=True)
        set_shellui_reset_status("running", "ShellUI reset sent; waiting for the Toolbox to reconnect...")

        # If ShellUI was connected before the reset, wait for the old bridge to
        # drop first so a stale health=true cannot be mistaken for success.
        if was_connected:
            down_deadline = time.time() + 12
            saw_down = False
            while time.time() < down_deadline:
                if not hen_health_shellui(0.5):
                    saw_down = True
                    break
                time.sleep(0.25)
            if not saw_down:
                set_shellui_reset_status("failed", "ShellUI did not restart; try Reload HEN.")
                return

        up_deadline = time.time() + 75
        while time.time() < up_deadline:
            if port_open(PS5_IP, 5055, 0.4) and hen_health_shellui(0.8):
                print("[LOG] SHELLUI_RESET: Toolbox reconnected (shellui:true)", flush=True)
                set_shellui_reset_status("done", "ShellUI reset — Toolbox reconnected.")
                return
            time.sleep(0.5)
        set_shellui_reset_status(
            "failed", "ShellUI reset sent, but the Toolbox did not reconnect. Try Reload HEN.")
    except Exception as exc:
        print("[LOG] SHELLUI_RESET: failed: %s" % exc, flush=True)
        set_shellui_reset_status("failed", "ShellUI reset failed: %s" % exc)
    finally:
        with _SHELLUI_RESET_LOCK:
            _SHELLUI_RESET_STARTED = False


def start_shellui_reset():
    global _SHELLUI_RESET_STARTED
    with _SHELLUI_RESET_LOCK:
        if _SHELLUI_RESET_STARTED:
            return
        _SHELLUI_RESET_STARTED = True
    state = console_state(force=True)
    was_connected = bool(state.get("shellui"))
    print("[LOG] SHELLUI_RESET requested (shellui=%s, hen_running=%s)" %
          ("true" if was_connected else "false",
           "true" if state.get("hen_running") else "false"), flush=True)
    threading.Thread(target=shellui_reset_worker, args=(was_connected,), daemon=True).start()


class RequestHandler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 30

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_request(self, code="-", size="-"):
        if not self.path.startswith("/beacon/"):
            print("[LOG] %s %s %s" % (self.command, self.path, code), flush=True)

    def log_error(self, fmt, *args):
        print("[LOG][ERR] " + (fmt % args), flush=True)

    def replace_locale(self):
        self.path = re.sub(r"^\/document\/(\w{2})\/ps5", "/document/en/ps5", self.path)

    def serve_inkjet_index(self):
        path = os.path.join(ROOT, "document", "en", "ps5", "index.html")
        with open(path, "r", encoding="utf-8") as fp:
            html = fp.read()
        cfg = []
        if AUTO_JAILBREAK:
            cfg.append("window.AUTO_JAILBREAK = true;")
        probe = ACTIVE_PROBE.strip()
        if probe and re.match(r"^[A-Za-z0-9._-]+\.js$", probe):
            cfg.append("window.POC_SCRIPT = %s;" % json.dumps(probe))
        if cfg:
            inject = "<script>\n" + "\n".join(cfg) + "\n</script>\n"
            html = html.replace("</head>", inject + "</head>", 1)
        body = html.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        learn_ps5_ip(self.client_address)
        if self.path.startswith("/document/en/ps5/index.html") and "frame=1" in self.path:
            self.path = "/document/en/ps5/frame_probe.html"
        self.replace_locale()
        path_only = self.path.split("?", 1)[0]
        if path_only == "/hen/status":
            note_guide_seen()
            body = json.dumps(hen_status_snapshot()).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return None
        if path_only in ("/probe/tracker", "/probe/tracker.html"):
            try:
                report = probe_tracker_instance().stats()
                body = probe_tracker.render_html(report).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as exc:
                body = ("probe tracker error: %s" % exc).encode("utf-8")
                self.send_response(500)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            return None
        if path_only in ("/probe/current.svg", "/probe/current"):
            try:
                report = probe_tracker_instance().stats()
                body = probe_tracker.render_current_svg(report).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "image/svg+xml; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as exc:
                body = ("probe current error: %s" % exc).encode("utf-8")
                self.send_response(500)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            return None
        if path_only in ("/probe/progression.svg", "/probe/progression"):
            try:
                report = probe_tracker_instance().stats()
                body = probe_tracker.render_progression_svg(report).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "image/svg+xml; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as exc:
                body = ("probe progression error: %s" % exc).encode("utf-8")
                self.send_response(500)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            return None
        if path_only in ("/probe/stats", "/probe/stats.json"):
            try:
                report = probe_tracker_instance().stats()
                body = json.dumps(probe_tracker.report_summary(report)).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as exc:
                body = json.dumps({"error": str(exc)}).encode("utf-8")
                self.send_response(500)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            return None
        if path_only == "/inkjet/status":
            note_guide_seen()
            state = console_state()
            hen_snapshot = hen_status_snapshot()
            # HEN status is process memory, so a console power cycle leaves it
            # saying "live" until HEN runs again. Do not let the launcher page
            # mistake that stale state for a live jailbreak/HEN on a fresh boot.
            if (hen_snapshot.get("state") in ("live", "done") and
                    not state.get("hen_running")):
                hen_snapshot["state"] = "idle"
                hen_snapshot["message"] = "HEN not running. Press Load HEN."
                hen_snapshot["updated"] = int(time.time())
            state["hen_status"] = hen_snapshot
            state["shellui_reset"] = shellui_reset_snapshot()
            body = json.dumps(state).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return None
        if path_only in ("/document/en/ps5/index.html", "/document/en/ps5/"):
            if "frame=1" not in self.path:
                return self.serve_inkjet_index()
        if self.path.startswith("/docs/") or self.path.startswith("/tools/"):
            self.send_error(404)
            return None
        return super().do_GET()

    def do_POST(self):
        learn_ps5_ip(self.client_address)
        self.replace_locale()
        if self.path.startswith("/beacon/"):
            return self.beacon()

        try:
            content_length = max(0, int(self.headers.get("Content-Length", "")))
        except (TypeError, ValueError):
            self.send_error(400, "Invalid Content-Length")
            return

        _prefix = "/document/en/ps5/"
        tn = self.path[len(_prefix):] if self.path.startswith(_prefix) else self.path
        print("!POST!: tn:\n" + tn)
        fn = tn
        if not tn.startswith("T_"):
            if fn != "a.bin":
                print("!POST!: INFO: " + str(self.rfile.read(content_length)), "utf-8")
                return
            fn = time.strftime("%Y%m%d-%H%M%S") + ".bin"

        os.makedirs(DUMP_DIR, exist_ok=True)
        out_path = os.path.join(DUMP_DIR, os.path.basename(fn))
        print("!POST!: " + self.path + " -->> " + out_path)
        print("test: %d" % content_length)
        data = self.rfile.read(content_length)
        with open(out_path, "wb") as f:
            f.write(data)

        self.send_response(200)
        self.send_header("Content-type", "text/html")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def beacon(self):
        tag = self.path[len("/beacon/"):]
        try:
            cl = max(0, int(self.headers.get("Content-Length", 0)))
        except (TypeError, ValueError):
            cl = 0
        data = self.rfile.read(cl).decode("utf-8", "replace")
        print("[LOG] beacon %s %s" % (tag, data), flush=True)
        try:
            probe_tracker_instance().on_beacon(tag, data)
        except Exception as exc:
            print("[LOG] probe_tracker error: %s" % exc, flush=True)
        if tag == "HEN_LOAD":
            note_hen_load_request()
            forced = ("force=1" in data) or ("retry=1" in data)
            start_auto_hen(force=forced)
        elif tag in ("GUIDE_CLOSED", "GUIDE_AWAY", "GUIDE_HIDDEN"):
            note_guide_away()
        elif tag == "SHELLUI_RESET":
            start_shellui_reset()
        elif AUTO_HEN_ON_SUCCESS and tag in ("P756$", "P1410$") and "verifyOk=1" in data and "rootFinal=1" in data:
            start_auto_hen()
        self.send_response(204)
        self.end_headers()


class TLSThreadingHTTPServer(http.server.ThreadingHTTPServer):
    """Threaded HTTPS server that does TLS handshakes in worker threads.

    Wrapping the listening socket makes SSLSocket.accept() perform the TLS
    handshake in the single accept loop; one speculative/half-open PS5
    connection can then block every request (white page, stalled probe).
    """

    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 128

    def __init__(self, server_address, handler, ssl_context):
        self.ssl_context = ssl_context
        super().__init__(server_address, handler)

    def finish_request(self, request, client_address):
        try:
            request.settimeout(10.0)
            tls = self.ssl_context.wrap_socket(request, server_side=True)
        except (OSError, ssl.SSLError):
            try:
                request.close()
            except OSError:
                pass
            return
        try:
            tls.settimeout(30.0)
            super().finish_request(tls, client_address)
        except (OSError, ssl.SSLError):
            pass
        finally:
            try:
                tls.close()
            except OSError:
                pass


def stop(signum, frame):
    raise KeyboardInterrupt


def local_ip():
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("1.1.1.1", 80))
        return sock.getsockname()[0]
    except OSError:
        return None
    finally:
        sock.close()


def ensure_cert():
    if os.path.isfile(CERT):
        return True

    os.makedirs(os.path.dirname(CERT), exist_ok=True)
    key = os.path.join(ROOT, "certs", "key.pem")
    crt = os.path.join(ROOT, "certs", "cert.pem")
    result = subprocess.run(
        [
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            key,
            "-out",
            crt,
            "-days",
            "3650",
            "-subj",
            "/CN=manuals.playstation.net",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    if result.returncode != 0:
        print("[LOG][ERR] failed to generate " + CERT, flush=True)
        return False

    with open(crt, "rb") as cert_file, open(key, "rb") as key_file:
        data = cert_file.read() + key_file.read()
    with open(CERT, "wb") as out:
        out.write(data)
    os.remove(key)
    os.remove(crt)
    print("[LOG] generated self-signed certificate: " + CERT, flush=True)
    return True


def start_dns(ip, port):
    os.makedirs(CONFIG_DIR, exist_ok=True)
    with open(DNS_CONF, "w") as f:
        f.write("A manuals.playstation.net %s\n" % ip)

    process = subprocess.Popen(
        [sys.executable, "-u", DNS_SCRIPT, "-c", DNS_CONF, "-p", str(port)],
    )
    time.sleep(1)
    if process.poll() is not None:
        return None
    return process


def main():
    global PS5_IP, AUTO_HEN_CLI, AUTO_KSTUFF_CLI, AUTO_HEN, AUTO_KSTUFF, AUTO_HEN_ON_SUCCESS, AUTO_JAILBREAK, ACTIVE_PROBE
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", default=os.environ.get("PS5_HOST_PORT", "443"))
    parser.add_argument("--dns-port", default=os.environ.get("PS5_DNS_PORT", "53"))
    parser.add_argument("--ip", default=os.environ.get("PS5_IP", ""))
    parser.add_argument("--no-dns", action="store_true")
    parser.add_argument("--ps5", default=PS5_IP)
    parser.add_argument("--auto-hen", default=AUTO_HEN_DEFAULT,
                        help="bootstrapper.elf sent when the Inkjet Load HEN button is pressed")
    parser.add_argument("--kstuff", default=AUTO_KSTUFF_DEFAULT,
                        help="P3 kstuff ELF sent before the bootstrapper on Load HEN")
    parser.add_argument("--no-kstuff", action="store_true",
                        help="skip sending the P3 kstuff ELF on Load HEN")
    parser.add_argument("--no-auto-hen", action="store_true")
    parser.add_argument("--auto-hen-on-success", action="store_true",
                        help="host sends bootstrapper immediately on successful probe verdict")
    parser.add_argument("--auto-jailbreak", action="store_true",
                        help="Inkjet page auto-presses Jailbreak when User's Guide opens")
    parser.add_argument("--probe-script", default=os.environ.get("KRAKEN_PROBE_SCRIPT", ""),
                        help="override the payload filename loaded by Inkjet (e.g. payload.probe757.exp.js)")
    args = parser.parse_args()
    ACTIVE_PROBE = args.probe_script
    PS5_IP = args.ps5
    AUTO_HEN_CLI = args.auto_hen
    AUTO_KSTUFF_CLI = args.kstuff
    AUTO_HEN = not args.no_auto_hen
    AUTO_KSTUFF = not args.no_kstuff
    AUTO_HEN_ON_SUCCESS = args.auto_hen_on_success
    AUTO_JAILBREAK = args.auto_jailbreak

    if not PS5_IP and (AUTO_HEN or AUTO_HEN_ON_SUCCESS):
        print("[LOG] --ps5 not set; will auto-detect the PS5 IP from its first request "
              "(or pass --ps5 <PS5_IP>).", flush=True)

    try:
        port = int(args.port)
        dns_port = int(args.dns_port)
    except ValueError:
        print("[LOG][ERR] invalid port", flush=True)
        return 1

    ip = args.ip or local_ip()
    if not ip:
        print("[LOG][ERR] cannot detect local IP, use --ip", flush=True)
        return 1

    if not ensure_cert():
        return 1

    dns_process = None
    if not args.no_dns:
        dns_process = start_dns(ip, dns_port)
        if dns_process is None:
            print("[LOG][ERR] dns failed on port %d" % dns_port, flush=True)
            return 1

    os.makedirs(DUMP_DIR, exist_ok=True)

    handler = functools.partial(RequestHandler, directory=ROOT)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(certfile=CERT)
    try:
        httpd = TLSThreadingHTTPServer(("0.0.0.0", port), handler, context)
    except OSError as error:
        print("[LOG][ERR] cannot bind port %d: %s" % (port, error), flush=True)
        if dns_process is not None:
            dns_process.terminate()
        return 1

    signal.signal(signal.SIGTERM, stop)
    print("[LOG] serving[%s]:%d" % (ip, port), flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
        if dns_process is not None:
            dns_process.terminate()
            try:
                dns_process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                dns_process.kill()
            print("[LOG] dns stopped", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())

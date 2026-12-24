#!/usr/bin/env python3
"""PS5 14.00 public Tester server (DNS + HTTPS page + HTTP bootstrapper pull).

All-in-one server for remote testers:
- UDP/53  : answers manuals.playstation.net -> this server's IP
- TCP/443 : serves the existing User's Guide exploit page and receives beacons
- TCP/80  : serves /hen/bootstrapper.elf for the console to pull

The page served to the console has `window.HEN_AUTOLOAD_URL` injected. After a
successful probe757, the page asks the local elfldr socksrv on port 9021 to
fetch that URL over HTTP and launch it, so no inbound connection to the
console is needed.

Run (needs privilege for ports 53/443/80):
    sudo python3 Tester/server.py --ip <PUBLIC_IP>
"""

import argparse
import base64
import functools
import hashlib
import http.server
import json
import lzma
import os
import pathlib
import re
import shutil
import signal
import socket
import ssl
import struct
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone
from urllib.parse import urlsplit

TESTER_DIR = pathlib.Path(__file__).resolve().parent
ROOT = TESTER_DIR.parent
DEFAULT_BOOTSTRAPPER = ROOT / "artifacts" / "aniketoshen-1400" / "bootstrapper.elf"
DEFAULT_CERT = ROOT / "certs" / "localhost.pem"
LOG_DIR = TESTER_DIR / "logs"
BOOTSTRAP_PATH = "/hen/bootstrapper.elf"
MANUALS_NAME = "manuals.playstation.net"


def utc_now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def local_clock():
    return time.strftime("%H:%M:%S")


def fields(data):
    return dict(re.findall(r"([A-Za-z0-9_]+)=([^|]*)", data))


class TesterState:
    """Small, focused telemetry store for the tester server."""

    def __init__(self, bootstrapper, bootstrapper_sha, verbose=False):
        self.bootstrapper = bootstrapper
        self.bootstrapper_sha = bootstrapper_sha
        self.verbose = verbose
        self.lock = threading.RLock()
        self.start_time = time.time()
        self.stats = {
            "page_loads": 0,
            "attempts": 0,
            "successes": 0,
            "tail_misses": 0,
            "candidate_misses": 0,
            "userland_failures": 0,
            "other_failures": 0,
            "bootstrapper_pulls": 0,
            "hen_confirmed": 0,
            "unique_ips": 0,
        }
        self.per_ip = {}
        self.page_ts = {}
        self.attempts = {}
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        self.events_path = LOG_DIR / "events.log"
        self.telemetry_path = LOG_DIR / "telemetry.jsonl"
        self.events_fp = self.events_path.open("a", encoding="utf-8", buffering=1)
        self.telemetry_fp = self.telemetry_path.open("a", encoding="utf-8", buffering=1)

    def _ip_state(self, ip):
        if ip not in self.per_ip:
            self.per_ip[ip] = {
                "first_seen": utc_now(),
                "last_seen": utc_now(),
                "page_loads": 0,
                "attempts": 0,
                "successes": 0,
                "last_result": None,
                "last_pid": None,
                "bootstrapper_pulls": 0,
                "hen_confirmed": 0,
            }
            self.stats["unique_ips"] = len(self.per_ip)
        st = self.per_ip[ip]
        st["last_seen"] = utc_now()
        return st

    def event(self, kind, ip=None, **data):
        ts = utc_now()
        rec = {"ts": ts, "kind": kind}
        if ip:
            rec["ip"] = ip
        rec.update(data)
        with self.lock:
            self.telemetry_fp.write(json.dumps(rec, separators=(",", ":")) + "\n")
            human = " ".join("%s=%s" % (k, v) for k, v in data.items() if v is not None)
            self.events_fp.write("[%s] %-18s %-15s %s\n" % (
                local_clock(), kind, ip or "-", human))
            line = "[%s] %-16s %-15s %s" % (
                local_clock(), kind, ip or "-", human)
            print(line, flush=True)

    def _current_pid(self, ip):
        for info in reversed(list(self.attempts.values())):
            if info.get("ip") == ip and info.get("open"):
                return info.get("pid")
        return None

    def on_beacon(self, tag, data, ip):
        f = fields(data)
        with self.lock:
            ipst = self._ip_state(ip)

        if tag == "BOOT":
            self.event("page_boot", ip, rev=f.get("rev", "?")[:120])

        elif tag in ("P1410A", "P756A"):
            pid = f.get("pid", "?")
            with self.lock:
                self.stats["attempts"] += 1
                ipst["attempts"] += 1
                self.attempts[(ip, pid)] = {
                    "ip": ip, "pid": pid, "open": True,
                    "started": time.time(), "result": None,
                }
            self.event("attempt_start", ip, pid=pid)

        elif tag in ("P1410E", "P756E"):
            c1 = f.get("c1tails", "")
            c2 = f.get("c2tails", "")
            tails = f.get("tails", "")
            note = f.get("note", "")
            has_tail = bool(c1 or c2 or tails)
            # Keep this one concise: it tells us whether the tail reclaim hit.
            self.event("attempt_setup", ip, pid=self._current_pid(ip),
                       tail_hit=1 if has_tail else 0,
                       c1_len=len(c1), c2_len=len(c2),
                       tails_len=len(tails),
                       note=note[:100])

        elif tag in ("P1410F", "P756F"):
            pid = self._current_pid(ip)
            self.event("attempt_candidate", ip, pid=pid,
                       ready=f.get("ready"), hit=f.get("hit"),
                       p24=f.get("p24"), tbB=f.get("tbB"),
                       tail=f.get("tail"))

        elif tag in ("P1410G",):
            pid = self._current_pid(ip)
            self.event("attempt_cred", ip, pid=pid,
                       ready=f.get("ready"), hit=f.get("hit"),
                       credOk=f.get("credOk"))

        elif tag in ("P1410JX", "P756JX"):
            step = f.get("step", "")
            if step == "entry":
                pid = self._current_pid(ip)
                ok = f.get("entryOk") == "1"
                self.event("probe_entry", ip, pid=pid,
                           ok=1 if ok else 0, out=f.get("out"),
                           codeexec=f.get("CODEEXEC"))

        elif tag in ("P1410$", "P756$"):
            pid = f.get("pid", "?")
            ok = f.get("verifyOk") == "1" and f.get("rootFinal") == "1"
            if ok:
                result = "success"
                self.stats["successes"] += 1
                with self.lock:
                    ipst["successes"] += 1
            elif f.get("leak") == "none" or f.get("ready") == "0":
                result = "tail_miss"
                self.stats["tail_misses"] += 1
            elif f.get("hit") == "-1":
                result = "candidate_miss"
                self.stats["candidate_misses"] += 1
            else:
                result = "other_fail"
                self.stats["other_failures"] += 1
            with self.lock:
                ipst["last_result"] = result
                ipst["last_pid"] = pid
                info = self.attempts.get((ip, pid))
                if info:
                    info["result"] = result
                    info["open"] = False
                    info["ended"] = time.time()
            self.event("probe_result", ip, pid=pid, result=result,
                       leak=f.get("leak", "?")[:60],
                       ready=f.get("ready"), hit=f.get("hit"),
                       verify=f.get("verifyOk"), root=f.get("rootFinal"))

        elif tag == "VERDICT":
            pid = data.strip()
            with self.lock:
                info = self.attempts.get((ip, pid))
                result = info.get("result") if info else "unknown"
                dur = (time.time() - info["started"]) if info and info.get("started") else None
            if not pid.isdigit():
                # Userland failure before the P756/P1410 kernel probe starts
                # (for example PACKED_CLEANUP_UNSAFE|err=WEAKPTR_SHAPE_FIRST).
                with self.lock:
                    self.stats["userland_failures"] += 1
                self.event("userland_fail", ip, reason=pid[:240],
                           duration_s=("%.1f" % dur) if dur is not None else None)
            else:
                self.event("verdict", ip, pid=pid, result=result,
                           duration_s=("%.1f" % dur) if dur is not None else None)

        elif tag in ("HEN_PULL", "HEN_PULL_ERR", "HEN_AUTOLOAD"):
            with self.lock:
                info = next((a for a in reversed(list(self.attempts.values()))
                             if a.get("ip") == ip), None)
            pid = info.get("pid") if info else None
            if tag == "HEN_PULL":
                done = f.get("done") == "1" or f.get("welcome") == "1"
                with self.lock:
                    if done:
                        self.stats["hen_confirmed"] += 1
                        ipst["hen_confirmed"] += 1
            self.event("hen_pull", ip, pid=pid, tag=tag, data=data[:300])

        elif tag == "STAGE_WEAK":
            # Userland preload/geometry diagnostic (see issue #6 Slim WEAKPTR).
            self.event("stage_weak", ip, pid=self._current_pid(ip),
                       data=data[:300])

        elif tag in ("POC_ERR", "POC_PREP_ERR", "POC_FINISH_ERR", "POC_LOAD_RETRY",
                     "STAGE_STOP", "STAGE_BOOT"):
            # Only report non-routine failures; avoids turning logs into noise.
            if self.verbose or "STAGE_" in tag or "POC_" in tag:
                self.event("probe_stage", ip, pid=self._current_pid(ip),
                           tag=tag, data=data[:160])

        elif tag == "LOG" and self.verbose:
            self.event("page_log", ip, text=data[:200])

        elif self.verbose:
            self.event("beacon", ip, tag=tag, data=data[:200])

    def on_bootstrapper_http(self, ip, size, range_header=None):
        with self.lock:
            self.stats["bootstrapper_pulls"] += 1
            ipst = self._ip_state(ip)
            ipst["bootstrapper_pulls"] += 1
        self.event("bootstrapper_http", ip, bytes=size,
                   range=range_header[:40] if range_header else None)

    def stats_snapshot(self):
        with self.lock:
            snap = dict(self.stats)
            snap["uptime_s"] = round(time.time() - self.start_time, 1)
            snap["per_ip"] = {ip: dict(v) for ip, v in self.per_ip.items()}
            return snap

    def summary(self):
        with self.lock:
            print("\n===== TESTER SUMMARY =====")
            print("uptime      : %.1f s" % (time.time() - self.start_time))
            print("unique IPs  : %d" % self.stats["unique_ips"])
            print("page loads  : %d" % self.stats["page_loads"])
            print("attempts    : %d" % self.stats["attempts"])
            print("successes   : %d" % self.stats["successes"])
            print("tail misses : %d" % self.stats["tail_misses"])
            print("cand misses : %d" % self.stats["candidate_misses"])
            print("userland    : %d" % self.stats["userland_failures"])
            print("other fails : %d" % self.stats["other_failures"])
            print("boot pulls  : %d" % self.stats["bootstrapper_pulls"])
            print("HEN confirm : %d" % self.stats["hen_confirmed"])
            for ip, st in sorted(self.per_ip.items()):
                print("  %-15s page=%d attempts=%d ok=%d last=%s boot=%d hen=%d" % (
                    ip, st["page_loads"], st["attempts"], st["successes"],
                    st["last_result"], st["bootstrapper_pulls"], st["hen_confirmed"]))
            print("==========================", flush=True)


class HttpsHandler(http.server.SimpleHTTPRequestHandler):
    server_version = "PS5Tester/1.0"
    protocol_version = "HTTP/1.1"

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, fmt, *args):
        if self.server.verbose:
            print("[http] " + (fmt % args), flush=True)

    def _serve_index(self):
        ip = self.client_address[0]
        state = self.server.state
        with state.lock:
            state.stats["page_loads"] += 1
            state._ip_state(ip)["page_loads"] += 1
        state.event("page_load", ip, ua=self.headers.get("User-Agent", "")[:80])
        html = (ROOT / "document" / "en" / "ps5" / "index.html").read_text(encoding="utf-8")
        cfg = ('<script>window.HEN_AUTOLOAD_URL = %s; window.HEN_AUTO_LOAD = true; window.AUTO_JAILBREAK = true;</script>\n' %
               json.dumps(self.server.autoload_url))
        html = html.replace("</head>", cfg + "</head>", 1)
        body = html.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlsplit(self.path)
        path = re.sub(r"^/document/\w{2}/ps5", "/document/en/ps5", parsed.path)
        if path == "/tester/stats":
            body = json.dumps(self.server.state.stats_snapshot(),
                              indent=2).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path in ("/document/en/ps5/", "/document/en/ps5/index.html"):
            if parsed.query == "frame=1":
                self.path = "/document/en/ps5/frame_probe.html"
            else:
                self._serve_index()
                return
        elif path.startswith("/document/en/ps5/"):
            self.path = path + (("?" + parsed.query) if parsed.query else "")
        else:
            self.path = parsed.path + (("?" + parsed.query) if parsed.query else "")
        if path.startswith("/docs/") or path.startswith("/tools/"):
            self.send_error(404)
            return
        return super().do_GET()

    def do_POST(self):
        parsed = urlsplit(self.path)
        path = re.sub(r"^/document/\w{2}/ps5", "/document/en/ps5", parsed.path)
        if path.startswith("/beacon/"):
            tag = path[len("/beacon/"):]
            length = int(self.headers.get("Content-Length", "0"))
            data = self.rfile.read(length).decode("utf-8", "replace")
            self.send_response(204)
            self.send_header("Content-Length", "0")
            self.end_headers()
            self.server.state.on_beacon(tag, data, self.client_address[0])
            return
        # Unknown POST -> 204 to avoid blocking the page.
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.end_headers()


class BootstrapperHandler(http.server.BaseHTTPRequestHandler):
    server_version = "PS5TesterHTTP/1.0"
    protocol_version = "HTTP/1.0"

    def log_message(self, fmt, *args):
        if self.server.verbose:
            print("[hen-http] " + (fmt % args), flush=True)

    def do_HEAD(self):
        self._send_headers_only()

    def do_GET(self):
        path = urlsplit(self.path).path
        if path in (BOOTSTRAP_PATH, BOOTSTRAP_PATH + "/"):
            self._send_bootstrapper()
            return
        if path == "/hen/health":
            snap = self.server.state.stats_snapshot()
            body = json.dumps({"ok": True, "sha256": self.server.state.bootstrapper_sha,
                               **{k: snap[k] for k in (
                                   "attempts", "successes", "tail_misses",
                                   "candidate_misses", "bootstrapper_pulls",
                                   "hen_confirmed", "unique_ips")}}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.send_error(404)

    def _send_headers_only(self):
        path = urlsplit(self.path).path
        if path not in (BOOTSTRAP_PATH, BOOTSTRAP_PATH + "/"):
            self.send_error(404)
            return
        size = self.server.state.bootstrapper.stat().st_size
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(size))
        self.send_header("Connection", "close")
        self.end_headers()

    def _send_bootstrapper(self):
        boot = self.server.state.bootstrapper
        size = boot.stat().st_size
        self.server.state.on_bootstrapper_http(
            self.client_address[0], size, self.headers.get("Range"))
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(size))
        self.send_header("Connection", "close")
        self.end_headers()
        try:
            with boot.open("rb") as fp:
                while True:
                    chunk = fp.read(128 * 1024)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass


class TesterHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 256


class TesterHTTPBootServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 256


def parse_dns_question(data):
    if len(data) < 12:
        return None
    qdcount = struct.unpack("!H", data[4:6])[0]
    if qdcount < 1:
        return None
    off = 12
    labels = []
    while off < len(data):
        ln = data[off]
        off += 1
        if ln == 0:
            break
        if ln & 0xC0 or off + ln > len(data):
            return None
        labels.append(data[off:off + ln].decode("ascii", "replace"))
        off += ln
    if off + 4 > len(data):
        return None
    qtype, qclass = struct.unpack("!HH", data[off:off + 4])
    qend = off + 4
    return ".".join(labels).lower(), qtype, qclass, qend


def build_dns_reply(data, qname, qtype, qend, rcode, answer_ip=None, ttl=30):
    flags = 0x8180 | (rcode & 0xF)  # QR=1, RD=1, RA=1, rcode
    qcount = 1
    acount = 1 if answer_ip else 0
    header = data[:2] + struct.pack("!HHHHH", flags, qcount, acount, 0, 0)
    question = data[12:qend]
    if not answer_ip:
        return header + question
    answer = b"\xc0\x0c" + struct.pack("!HHIH", 1, 1, ttl, 4) + socket.inet_aton(answer_ip)
    return header + question + answer


class DnsServer:
    def __init__(self, bind_addr, port, public_ip, state, upstream=None):
        self.bind_addr = bind_addr
        self.port = port
        self.public_ip = public_ip
        self.state = state
        self.upstream = upstream
        self.sock = None
        self.running = True
        self.thread = None

    def start(self):
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.sock.bind((self.bind_addr, self.port))
        self.sock.settimeout(0.5)
        self.thread = threading.Thread(target=self.run, name="dns", daemon=True)
        self.thread.start()

    def stop(self):
        self.running = False
        if self.sock:
            try:
                self.sock.close()
            except OSError:
                pass

    def _forward(self, data):
        q = parse_dns_question(data)
        if not q:
            return None
        qname, qtype, qclass, qend = q
        if not self.upstream:
            return build_dns_reply(data, qname, qtype, qend, 3)
        try:
            ups = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            ups.settimeout(1.0)
            ups.sendto(data, (self.upstream, 53))
            resp, _ = ups.recvfrom(2048)
            ups.close()
            return resp
        except OSError:
            return build_dns_reply(data, qname, qtype, qend, 3)

    def run(self):
        while self.running:
            try:
                data, addr = self.sock.recvfrom(2048)
            except socket.timeout:
                continue
            except OSError:
                break
            q = parse_dns_question(data)
            if not q:
                continue
            qname, qtype, qclass, qend = q
            if qname == MANUALS_NAME or qname.endswith("." + MANUALS_NAME):
                if qtype == 1:
                    reply = build_dns_reply(data, qname, qtype, qend, 0,
                                            self.public_ip)
                else:
                    reply = build_dns_reply(data, qname, qtype, qend, 0)
            elif any(k in qname for k in ("playstation", "sonyentertainmentnetwork", "scea")):
                reply = build_dns_reply(data, qname, qtype, qend, 3)
            else:
                reply = self._forward(data)
            if reply:
                try:
                    self.sock.sendto(reply, addr)
                except OSError:
                    pass


def ensure_cert(path):
    path = pathlib.Path(path)
    if path.is_file():
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    crt = path.with_suffix(".crt")
    key = path.with_suffix(".key")
    subprocess.run([
        "openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
        "-keyout", str(key), "-out", str(crt), "-days", "3650",
        "-subj", "/CN=" + MANUALS_NAME,
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    path.write_bytes(crt.read_bytes() + key.read_bytes())
    crt.unlink(missing_ok=True)
    key.unlink(missing_ok=True)
    return path


def public_url(ip, http_port):
    if http_port == 80:
        return "http://%s%s" % (ip, BOOTSTRAP_PATH)
    return "http://%s:%d%s" % (ip, http_port, BOOTSTRAP_PATH)


def main():
    ap = argparse.ArgumentParser(description="PS5 14.00 public tester server")
    ap.add_argument("--ip", default=os.environ.get("PS5_TESTER_IP", ""),
                    help="public IPv4 address returned for manuals.playstation.net")
    ap.add_argument("--bind", default="0.0.0.0")
    ap.add_argument("--dns-port", type=int, default=53)
    ap.add_argument("--https-port", type=int, default=443)
    ap.add_argument("--http-port", type=int, default=80)
    ap.add_argument("--no-dns", action="store_true")
    ap.add_argument("--no-http", action="store_true",
                    help="disable the HTTP bootstrapper server (HTTPS only)")
    ap.add_argument("--autoload-url", default="",
                    help="override URL injected as HEN_AUTOLOAD_URL")
    ap.add_argument("--bootstrapper", default=str(DEFAULT_BOOTSTRAPPER))
    ap.add_argument("--cert", default=str(DEFAULT_CERT))
    ap.add_argument("--upstream-dns", default="1.1.1.1",
                    help="forward non-PlayStation DNS queries here (empty disables)")
    ap.add_argument("--verbose", action="store_true",
                    help="log every page beacon and HTTP request")
    args = ap.parse_args()

    ip = args.ip
    if not ip:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.connect(("1.1.1.1", 80))
            ip = s.getsockname()[0]
        except OSError:
            ip = ""
        finally:
            s.close()
    if not ip:
        print("ERROR: pass --ip <PUBLIC_IP>", file=sys.stderr)
        return 1
    try:
        socket.inet_aton(ip)
    except OSError:
        print("ERROR: --ip must be an IPv4 address", file=sys.stderr)
        return 1

    boot = pathlib.Path(args.bootstrapper)
    if not boot.is_file():
        archive = pathlib.Path(str(boot) + ".lzma")
        if archive.is_file():
            print("Unpacking bundled bootstrapper (%s -> %s)..." % (archive.name, boot.name), flush=True)
            tmp = pathlib.Path(str(boot) + ".tmp")
            with lzma.open(archive, "rb") as src, open(tmp, "wb") as dst:
                shutil.copyfileobj(src, dst)
            os.replace(tmp, boot)
            try:
                os.chmod(boot, 0o755)
            except OSError:
                pass
    if not boot.is_file():
        print("ERROR: bootstrapper not found: %s" % boot, file=sys.stderr)
        return 1
    sha = hashlib.sha256(boot.read_bytes()).hexdigest()

    autoload = args.autoload_url or public_url(ip, args.http_port)
    state = TesterState(boot, sha, verbose=args.verbose)

    cert = ensure_cert(args.cert)

    dns = None
    if not args.no_dns:
        try:
            dns = DnsServer(args.bind, args.dns_port, ip, state,
                            upstream=args.upstream_dns or None)
            dns.start()
        except OSError as e:
            print("ERROR: DNS bind %s:%d failed: %s (try sudo or --no-dns)" %
                  (args.bind, args.dns_port, e), file=sys.stderr)
            return 1

    boot_server = None
    if not args.no_http:
        try:
            boot_server = TesterHTTPBootServer((args.bind, args.http_port),
                                               BootstrapperHandler)
        except OSError as e:
            print("ERROR: HTTP bind %s:%d failed: %s" %
                  (args.bind, args.http_port, e), file=sys.stderr)
            if dns:
                dns.stop()
            return 1

    handler = functools.partial(HttpsHandler, directory=str(ROOT))
    try:
        https_server = TesterHTTPServer((args.bind, args.https_port), handler)
    except OSError as e:
        print("ERROR: HTTPS bind %s:%d failed: %s" %
              (args.bind, args.https_port, e), file=sys.stderr)
        if dns:
            dns.stop()
        if boot_server:
            boot_server.server_close()
        return 1
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(certfile=str(cert))
    https_server.socket = context.wrap_socket(https_server.socket, server_side=True)
    https_server.autoload_url = autoload
    https_server.verbose = args.verbose
    https_server.state = state
    if boot_server:
        boot_server.state = state
        boot_server.verbose = args.verbose
        threading.Thread(target=boot_server.serve_forever,
                         name="hen-http", daemon=True).start()
    threading.Thread(target=https_server.serve_forever,
                     name="https", daemon=True).start()

    print("")
    print("============================================================")
    print("  PS5 14.00 / 14.10 — PUBLIC TESTER SERVER")
    print("============================================================")
    print("Public IP      : %s" % ip)
    print("DNS            : udp/%d  (manuals.playstation.net -> %s)" % (
        args.dns_port, ip))
    print("HTTPS          : https://%s:%d/" % (ip, args.https_port))
    print("Bootstrapper   : http://%s:%d%s" % (ip, args.http_port, BOOTSTRAP_PATH))
    print("Bootstrapper   : %d bytes  sha256 %s" % (boot.stat().st_size, sha[:16]))
    print("Page autoload  : %s" % autoload)
    print("")
    print("TESTER STEPS:")
    print("  1. Settings > Network > Settings > Set Up Internet Connection")
    print("  2. Your network > Options > Advanced Settings > DNS Settings > Manual")
    print("  3. Primary DNS = %s   |   Secondary = blank" % ip)
    print("  4. Open User's Guide, accept the certificate prompt once, keep page open")
    print("  5. Wait 20-40 s; if no HEN, close and reopen User's Guide")
    print("")
    print("Logs: %s" % state.events_path)
    print("      %s" % state.telemetry_path)
    print("Stats: https://%s:%d/tester/stats" % (ip, args.https_port))
    print("Press Ctrl-C to stop and print summary.\n", flush=True)

    def stop(signum, frame):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, stop)
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        state.summary()
        https_server.shutdown()
        https_server.server_close()
        if boot_server:
            boot_server.shutdown()
            boot_server.server_close()
        if dns:
            dns.stop()
    return 0


if __name__ == "__main__":
    sys.exit(main())

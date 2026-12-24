#!/usr/bin/env python3
"""Automate probe757 retries after a tail/tableB miss (fresh WebContent).

Prerequisites:
- The host server (`host.py` or `easy_hen_server.py`) is serving the exploit page
  and writing `host.log` in the repository root (or pass `--host-log`).
- A Linux controller bridge is available on the PC and manually armed.  By
  default this expects FORGE's `ps5_bridge.py` in the console-bridge directory
  (pass `--bridge-dir` or set `PS5_BRIDGE_DIR`).
- The PS5 is on 14.00 and reachable at `--ps5` (default `PS5_IP` env or
  192.168.1.185), on the User's Guide failure/log screen or a probe active.

Usage:
    python3 scripts/probe_retry.py --ps5 192.168.1.185

Behavior:
- Reads host.log state: any new beacon after the last VERDICT means a probe/page
  is active. It never presses Circle while a page or probe is active.
- Answers the browser's occasional "stop loading the page?" prompt with **No**
  (Left -> Cross) when an active probe's log stalls.
- Only after a confirmed miss (P756$ has no verifyOk/rootFinal and VERDICT is
  logged) does the fresh-WebContent retry: Circle -> Cross.
- Stops as soon as a successful VERDICT leaves TCP 9021 open.
"""
import argparse
import os
import pathlib
import re
import socket
import sys
import time

DEFAULT_BRIDGE_DIR = pathlib.Path(
    os.environ.get('PS5_BRIDGE_DIR',
                   '/home/squid/Documents/Project-FORGE/FORGE/toolbox/console-bridge'))
HOST_LOG = pathlib.Path(
    os.environ.get('PS5_HOST_LOG',
                   str(pathlib.Path(__file__).resolve().parent.parent / 'host.log')))
PS5 = os.environ.get('PS5_IP', '192.168.1.185')

def now():
    return time.strftime('%H:%M:%S')

def port_open(port=9021, timeout=0.5):
    try:
        with socket.create_connection((PS5, port), timeout=timeout):
            return True
    except OSError:
        return False

def read_new(f):
    out = []
    while True:
        line = f.readline()
        if not line:
            break
        out.append(line.decode('utf-8', 'replace'))
    return out

def parse_lines(lines, cur):
    """Update cur from log lines. Return 'success'/'miss'/None for an attempt."""
    for line in lines:
        if 'beacon P756A ' in line:
            m = re.search(r'pid=(\d+)', line)
            if m:
                cur['pid'] = m.group(1)
                cur['active'] = True
                print(f"[{now()}] attempt pid={cur['pid']} started", flush=True)
        elif 'beacon P756$ ' in line:
            m = re.search(r'pid=(-?\d+)', line)
            if m:
                cur['pid'] = m.group(1)
            cur['leak'] = (re.search(r'leak=([^|]+)', line) or [None, '?'])[1]
            hit = re.search(r'\|hit=(-?\d+)', line)
            ver = re.search(r'\|verifyOk=(\d+)', line)
            root = re.search(r'\|rootFinal=(\d+)', line)
            cur['hit'] = int(hit.group(1)) if hit else -1
            cur['verify'] = int(ver.group(1)) if ver else 0
            cur['root'] = int(root.group(1)) if root else 0
            cur['dollar'] = True
        elif 'beacon VERDICT ' in line:
            if not cur.get('pid') or not cur.get('dollar'):
                continue  # stale line flushed late
            ok = cur.get('verify') == 1 and cur.get('root') == 1
            return 'success' if ok else 'miss'
    return None

def press(btn):
    br.press(btn, 100)

def wait_success(cur):
    if port_open(9021, 0.2):
        print(f"[{now()}] SUCCESS pid={cur.get('pid')} leak={cur.get('leak')} (9021 open)", flush=True)
        return True
    t0 = time.time()
    while time.time() - t0 < 15:
        if port_open(9021, 0.25):
            print(f"[{now()}] SUCCESS pid={cur.get('pid')} leak={cur.get('leak')} 9021 open after {time.time()-t0:.2f}s", flush=True)
            return True
        time.sleep(0.2)
    print(f"[{now()}] VERDICT success but 9021 closed pid={cur.get('pid')}; treating as miss", flush=True)
    return False

DEFAULT_BOOTSTRAPPER = pathlib.Path(__file__).resolve().parent.parent / 'artifacts' / 'aniketoshen-1400' / 'bootstrapper.elf'


def wait_port(port, seconds):
    t0 = time.time()
    while time.time() - t0 < seconds:
        if port_open(port, 0.3):
            return True
        time.sleep(0.2)
    return port_open(port, 0.3)


def auto_send_hen(args, cur):
    """After a successful probe, send the AniketosHEN bootstrapper to 9021."""
    if not args.auto_hen:
        return
    if wait_port(9048, 0.3):
        print(f"[{now()}] HEN already running (TCP 9048 open); skipping bootstrapper send", flush=True)
        return
    path = pathlib.Path(args.bootstrapper)
    if not path.is_file():
        print(f"[{now()}] bootstrapper not found: {path}; skipping auto-HEN", flush=True)
        return
    data = path.read_bytes()
    print(f"[{now()}] AUTO-HEN: sending {path.name} ({len(data)} bytes) to {PS5}:9021", flush=True)
    try:
        s = socket.create_connection((PS5, 9021), timeout=10)
        s.settimeout(60)
        t0 = time.time()
        s.sendall(data)
        print(f"[{now()}] AUTO-HEN: sent in {time.time()-t0:.2f}s; waiting for boot logs", flush=True)
        s.settimeout(1.0)
        deadline = time.time() + 100
        buf = b''
        while time.time() < deadline:
            try:
                b = s.recv(4096)
                if not b:
                    break
                buf += b
                while b'\n' in buf:
                    line, buf = buf.split(b'\n', 1)
                    txt = line.decode('utf-8', 'replace').strip()
                    if txt:
                        print(f"[{now()}] HEN: {txt}", flush=True)
            except socket.timeout:
                continue
        s.close()
    except Exception as exc:
        print(f"[{now()}] AUTO-HEN: send failed: {exc}", flush=True)
        return
    if wait_port(9048, 30):
        print(f"[{now()}] HEN_LIVE: TCP 9048 open", flush=True)
    else:
        print(f"[{now()}] AUTO-HEN: sent but TCP 9048 did not open", flush=True)


def finish_success(args, cur):
    if not wait_success(cur):
        return False
    auto_send_hen(args, cur)
    return True


def retry_once():
    print(f"[{now()}] confirmed miss; retrying via Circle -> Cross", flush=True)
    # Let the browser finish its post-VERDICT cleanup, then give the Guide UI
    # time to animate back to the menu before pressing Cross to reopen it.
    time.sleep(1.0)
    press('circle')
    time.sleep(1.0)
    press('cross')
    print(f"[{now()}] Circle -> Cross sent; waiting for fresh Guide page", flush=True)
    return {'pid': None, 'dollar': False, 'verify': 0, 'root': 0, 'hit': -1,
            'leak': '?', 'active': False, 'last_line': time.time()}

def answer_no():
    print(f"[{now()}] active probe log stalled; answering stop-loading prompt with No (Left + Cross)", flush=True)
    press('left')
    time.sleep(0.25)
    press('cross')

def main():
    global br, PS5, HOST_LOG
    ap = argparse.ArgumentParser()
    ap.add_argument('--bridge-dir', default=str(DEFAULT_BRIDGE_DIR),
                    help='directory containing ps5_bridge.py')
    ap.add_argument('--ps5', default=PS5, help='PS5 LAN IP address')
    ap.add_argument('--host-log', default=str(HOST_LOG),
                    help='host.py/easy_hen_server.py log file')
    ap.add_argument('--max', type=int, default=20, help='max misses before giving up')
    ap.add_argument('--attempt-timeout', type=float, default=120.0)
    ap.add_argument('--stall-seconds', type=float, default=5.0)
    ap.add_argument('--no-log-timeout', type=float, default=15.0)
    ap.add_argument('--auto-hen', dest='auto_hen', action='store_true', default=True,
                    help='after a probe hit, send bootstrapper.elf to 9021 (default)')
    ap.add_argument('--no-auto-hen', dest='auto_hen', action='store_false',
                    help='stop after probe success; do not send HEN')
    ap.add_argument('--bootstrapper', default=str(DEFAULT_BOOTSTRAPPER),
                    help='path to AniketosHEN bootstrapper.elf')
    args = ap.parse_args()
    PS5 = args.ps5
    HOST_LOG = pathlib.Path(args.host_log)
    if not HOST_LOG.is_file():
        print(f"ERROR: host log not found: {HOST_LOG}", file=sys.stderr)
        print("Start host.py/easy_hen_server.py first or pass --host-log PATH.", file=sys.stderr)
        return 2
    bridge_dir = pathlib.Path(args.bridge_dir)
    if not bridge_dir.is_dir():
        print(f"ERROR: bridge directory not found: {bridge_dir}", file=sys.stderr)
        print("Pass --bridge-dir PATH or set PS5_BRIDGE_DIR.", file=sys.stderr)
        return 2
    sys.path.insert(0, str(bridge_dir))
    try:
        import ps5_bridge as br  # noqa: E402
    except Exception as exc:
        print(f"ERROR: could not import ps5_bridge from {bridge_dir}: {exc}", file=sys.stderr)
        print("This helper needs an armed PS5 controller bridge (see PROBE_RETRY_14.00.md).", file=sys.stderr)
        return 2

    f = HOST_LOG.open('rb')
    size = f.seek(0, 2)
    f.seek(max(0, size - 512 * 1024))
    tail = f.read().decode('utf-8', 'replace').splitlines()
    f.seek(0, 2)

    def is_activity_line(l):
        # Ignore post-verdict page console tail and the verdict itself; GETs and
        # page setup/exploit beacons mean a fresh page/attempt is active.
        if 'beacon VERDICT' in l or 'beacon LOG ' in l:
            return False
        if 'beacon ' in l:
            return True
        if l.startswith('[LOG] GET /document/en/ps5/'):
            return True
        return False

    last_verdict = max((i for i, l in enumerate(tail) if 'beacon VERDICT ' in l), default=-1)
    lines_after_verdict = tail[last_verdict + 1:] if last_verdict >= 0 else tail[-20:]
    active_lines = [l for l in lines_after_verdict if is_activity_line(l)]
    last_dollar = next((l for l in reversed(tail) if 'beacon P756$ ' in l), '')
    last_ok = 'verifyOk=1' in last_dollar and 'rootFinal=1' in last_dollar

    cur = {'pid': None, 'dollar': False, 'verify': 0, 'root': 0, 'hit': -1,
           'leak': '?', 'active': False, 'last_line': time.time()}
    misses = 0
    if active_lines:
        for l in reversed(lines_after_verdict):
            m = re.search(r'beacon P756A .*pid=(\d+)', l)
            if m:
                cur['pid'] = m.group(1)
                break
        print(f"[{now()}] page/probe already active{(' pid='+cur['pid']) if cur.get('pid') else ''}; leaving it alone", flush=True)
    else:
        # Give a just-opened Guide a couple seconds to emit its first beacon
        # before assuming the last attempt is finished and pressing Circle.
        grace = time.time() + 2.0
        print(f"[{now()}] no active attempt in log tail; waiting 2s for page activity", flush=True)
        while time.time() < grace:
            new = read_new(f)
            if new and any(is_activity_line(l) for l in new):
                cur['last_line'] = time.time()
                res = parse_lines(new, cur)
                if res == 'success' and finish_success(args, cur):
                    return 0
                cur['active'] = True
                break
            time.sleep(0.05)
        if not cur['active']:
            if last_ok and port_open(9021):
                print(f"[{now()}] last attempt already succeeded and TCP 9021 is open", flush=True)
                auto_send_hen(args, cur)
                return 0
            cur = retry_once()

    deadline = time.time() + args.attempt_timeout
    last_log = cur['last_line']
    last_nolog_action = time.time()
    logs_seen = bool(active_lines)
    stall_nudges = 0
    ui_nudges = 0
    heartbeat = time.time()
    cycle_start = time.time()
    last_tag = ''
    print(f"[{now()}] watching probe757 attempts...", flush=True)

    while True:
        lines = read_new(f)
        activity = [l for l in lines if is_activity_line(l)]
        if lines:
            result = parse_lines(lines, cur)
            if result == 'success' and finish_success(args, cur):
                return 0
            if result == 'miss':
                misses += 1
                print(f"[{now()}] MISS#{misses} pid={cur.get('pid')} leak={cur.get('leak')} hit={cur.get('hit')} verify={cur.get('verify')} root={cur.get('root')}", flush=True)
                if misses >= args.max:
                    print(f"[{now()}] exhausted max misses ({args.max})", flush=True)
                    return 1
                cur = retry_once()
                deadline = time.time() + args.attempt_timeout
                last_log = time.time(); last_nolog_action = time.time(); logs_seen = False; stall_nudges = 0; ui_nudges = 0
                heartbeat = time.time(); cycle_start = time.time(); last_tag = ''
                continue
        if activity:
            if not logs_seen:
                print(f"[{now()}] fresh Guide page activity detected ({len(activity)} beacon/GET lines)", flush=True)
            logs_seen = True
            last_log = time.time()
            cur['last_line'] = last_log
            for l in activity:
                m = re.search(r'beacon ([A-Za-z0-9_$#]+)', l)
                if m: last_tag = m.group(1)
            if cur.get('pid'):
                deadline = max(deadline, time.time() + args.attempt_timeout)
        if time.time() - heartbeat >= 5.0:
            state = f"pid={cur.get('pid')}" if cur.get('pid') else ('page-staging' if logs_seen else 'waiting-page')
            print(f"[{now()}] ... {state} last={last_tag or '-'} (elapsed {time.time() - cycle_start:.0f}s)", flush=True)
            heartbeat = time.time()

        if cur.get('pid'):
            # Active probe: answer a stalled stop-loading prompt with No, else
            # do not touch the controller.
            if time.time() - last_log >= args.stall_seconds and stall_nudges < 8:
                answer_no()
                last_log = time.time(); stall_nudges += 1
        elif logs_seen:
            # Inkjet page loaded but probe has not emitted any beacon yet: press
            # Cross to activate the autofocused Jailbreak button.
            if not last_tag and ui_nudges < 3 and time.time() - last_log >= 2.5:
                print(f"[{now()}] Inkjet ready; pressing Cross for Jailbreak", flush=True)
                press('cross')
                ui_nudges += 1
                last_log = time.time()
        else:
            # Nothing logged since Circle -> Cross. Try one Cross on Guide
            # selection (in case first Cross landed during animation), then if
            # still silent do a full Circle -> Cross again instead of waiting.
            idle = time.time() - last_nolog_action
            if idle >= 4.0 and stall_nudges == 0:
                print(f"[{now()}] no page activity after 4s; pressing Cross once", flush=True)
                press('cross')
                last_nolog_action = time.time(); stall_nudges = 1
            elif idle >= 4.0:
                print(f"[{now()}] page still not loading; retrying Circle -> Cross", flush=True)
                cur = retry_once()
                deadline = time.time() + args.attempt_timeout
                last_log = time.time(); last_nolog_action = time.time(); logs_seen = False; stall_nudges = 0; ui_nudges = 0; cycle_start = time.time()

        if time.time() > deadline:
            print(f"[{now()}] attempt timeout", flush=True)
            cur = retry_once()
            deadline = time.time() + args.attempt_timeout
            last_log = time.time(); last_nolog_action = time.time(); logs_seen = False; stall_nudges = 0; ui_nudges = 0; cycle_start = time.time()
        time.sleep(0.05)

if __name__ == '__main__':
    sys.exit(main())

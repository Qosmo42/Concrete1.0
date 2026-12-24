"""Deciplain macOS smoke check (Step X2): exercises the macOS parts of the portable core on a real Mac or a CI runner.

Run from the repository root:  python3 -I tools/platform_smoke/macos_smoke.py [--evidence ci|real-device] [--no-keychain]

It works in a temporary folder and, unless --no-keychain is given, writes one test item to the login Keychain under
"luna-sol-orchestrator/device-test-<random>/..." and deletes it again. It never runs model-written code or agents.
The report (macos_smoke_report_<stamp>.json, next to this script) hides the user name, the computer name and paths.
"""
import argparse
import getpass
import json
import os
import platform
import secrets
import socket
import subprocess
import sys
import tempfile
import time
import traceback
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
sys.path.insert(0, str(REPO))

RESULTS = []


def mask(text):
    text = str(text)
    for real, label in ((str(Path.home()), "~"), (getpass.getuser(), "<user>"), (socket.gethostname(), "<computer>")):
        if real and len(real) > 2:
            text = text.replace(real, label)
    return text


def check(name, fn, *, mac_only=True):
    if mac_only and sys.platform != "darwin":
        RESULTS.append({"check": name, "status": "SKIP", "detail": "not macOS"})
        return
    try:
        out = fn()
        status, detail = out if isinstance(out, tuple) else ("PASS", out)
    except Exception as exc:  # report, never stop
        status, detail = "FAIL", f"{type(exc).__name__}: {exc} | {traceback.format_exc(limit=3)}"
    RESULTS.append({"check": name, "status": status, "detail": mask(detail)})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--evidence", choices=("ci", "real-device"), default="real-device")
    ap.add_argument("--no-keychain", action="store_true")
    args = ap.parse_args()

    from backend.platform_support import MACOS, host_platform, capabilities, desktop
    from backend.platform_support import file_security as fs, locks, processes, local_ipc, paths
    work = Path(tempfile.mkdtemp(prefix="deciplain-macos-smoke-"))

    check("platform_detected", lambda: ("PASS" if host_platform() == MACOS else "FAIL", host_platform()), mac_only=False)

    def peer():
        a, b = socket.socketpair(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            pid, uid, gid = local_ipc.peer_credentials(a)
        finally:
            a.close(); b.close()
        ok = uid == os.getuid() and pid == os.getpid()
        return ("PASS" if ok else "FAIL", {"uid_matches": uid == os.getuid(), "pid_matches": pid == os.getpid()})
    check("peer_credentials_xucred", peer)

    def boot():
        bt = processes.boot_time_epoch()
        ok = 0 < time.time() - bt < 400 * 86400
        return ("PASS" if ok else "FAIL", {"uptime_hours": round((time.time() - bt) / 3600, 1)})
    check("boot_time_sysctl", boot)

    def liveness():
        child = subprocess.Popen([sys.executable, "-c", "pass"]); child.wait()
        ok = processes.pid_alive(os.getpid()) and not processes.pid_alive(child.pid) and processes.pid_alive_same_user(os.getpid())
        return ("PASS" if ok else "FAIL", "self alive, exited child not alive, same user")
    check("process_liveness", liveness)

    def lock():
        path = work / "x.lock"
        fd = os.open(path, os.O_RDWR | os.O_CREAT, 0o600)
        locks.lock_fd(fd, exclusive=True)
        code = ("import os,sys; sys.path.insert(0,sys.argv[2]); from backend.platform_support import locks\n"
                "fd=os.open(sys.argv[1],os.O_RDWR)\ntry:\n locks.lock_fd(fd,exclusive=True,blocking=False); print('GOT')\n"
                "except OSError: print('BLOCKED')")
        r = subprocess.run([sys.executable, "-I", "-c", code, str(path), str(REPO)], capture_output=True, text=True, timeout=30)
        locks.unlock_fd(fd); os.close(fd)
        return ("PASS" if r.stdout.strip() == "BLOCKED" else "FAIL", r.stdout.strip() or r.stderr[-300:])
    check("file_lock_excludes_other_process", lock)

    def links():
        target = work / "t"; target.write_text("x"); link = work / "l"; os.symlink(target, link)
        try:
            fs.open_nofollow(link, os.O_RDONLY)
            return ("FAIL", "a symbolic link was opened")
        except OSError:
            pass
        d = fs.ensure_private_dir(work / "private")
        mode = d.stat().st_mode & 0o777
        return ("PASS" if mode == 0o700 and fs.owner_only_problem(d) is None else "FAIL", oct(mode))
    check("links_refused_private_dir", links)

    def state_root():
        p = paths.native_state_root()
        return ("PASS" if p and "Library/Application Support/Deciplain" in str(p) else "FAIL", str(p))
    check("state_folder_location", state_root)

    def keychain():
        if args.no_keychain:
            return ("SKIP", "--no-keychain")
        from backend.platform_support.secrets import MacKeychainKeyring
        kr = MacKeychainKeyring()
        root = work / f"device-test-{secrets.token_hex(6)}"
        dev = "device-test-" + secrets.token_hex(6)
        blob = secrets.token_bytes(32)
        kr.store_device_private_key(state_root=root, device_id=dev, device_label="smoke test", private_key_bytes=blob)
        try:
            back = kr.load_device_private_key(state_root=root, device_id=dev)
            listed = [e for e in kr.list_device_entries(state_root=root)]
        finally:
            deleted = kr.delete_device_private_key(state_root=root, device_id=dev)
        gone = kr.load_device_private_key(state_root=root, device_id=dev) is None
        ok = back == blob and len(listed) == 1 and deleted and gone
        return ("PASS" if ok else "FAIL", {"round_trip": back == blob, "listed": len(listed), "deleted": deleted, "gone": gone})
    check("keychain_round_trip", keychain)

    def desk():
        return ("INFO", {"browsers_found": {k: bool(desktop.find_browser(k)) for k in ("chromium", "firefox")},
                         "folder_dialog_tool": [c[0][0] for c in desktop.folder_picker_commands("t", str(work))],
                         "notification_tool": (desktop.notification_command("t", "b") or [[None]])[0][0]})
    check("desktop_tools_present", desk)

    def sandbox():
        # Model-written code runs only in the Seatbelt sandbox, and only after its own probe finds nothing it can
        # reach. Coding agents (X6, experimental) run only in their Seatbelt profile with internet, after a probe
        # through the same launcher finds nothing else reachable; the unsandboxed test mode stays refused.
        from backend import platform_support as ps
        from backend.platform_support import agent_sandbox, sandbox as sb, sandbox_macos
        from integration.external_agent_controller import ExternalAgentController

        caps = {c["feature"]: c for c in capabilities.capabilities()}
        probe = Path(tempfile.mkdtemp(prefix="dcp_probe_", dir=str(work)))
        problems = sandbox_macos.isolation_problems(probe)
        agent_problems = agent_sandbox.agent_isolation_problems()
        try:
            agents_backend = sb.isolation_backend(sb.EXTERNAL_AGENTS)
        except ps.PlatformFeatureUnavailable:
            agents_backend = None
        try:
            ExternalAgentController(store=None, adapters={}, require_bwrap_isolation=False)  # type: ignore[arg-type]
            unsandboxed_refused = False
        except ps.PlatformFeatureUnavailable:
            unsandboxed_refused = True
        ok = (caps["sandbox_candidate_code"]["implemented"] and caps["sandbox_external_agents"]["implemented"]
              and sb.isolation_backend(sb.CANDIDATE_CODE) == sandbox_macos.NAME and not problems
              and not agent_problems and agents_backend == sandbox_macos.NAME and unsandboxed_refused)
        return ("PASS" if ok else "FAIL", {"isolation_problems": problems, "agent_isolation_problems": agent_problems,
                                           "agents_backend": agents_backend, "unsandboxed_refused": unsandboxed_refused})
    check("model_code_and_agents_sandboxed", sandbox)

    report = {"tool": "deciplain-macos-smoke", "version": 1, "evidence": args.evidence,
              "macos": platform.mac_ver()[0], "machine": platform.machine(), "python": platform.python_version(),
              "results": RESULTS,
              "counts": {s: sum(1 for r in RESULTS if r["status"] == s) for s in ("PASS", "FAIL", "SKIP", "INFO")}}
    out = HERE / f"macos_smoke_report_{time.strftime('%Y%m%d-%H%M%S')}.json"
    out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report["counts"]), "->", out.name)
    for r in RESULTS:
        print(f"{r['status']:5} {r['check']}")
    return 1 if report["counts"]["FAIL"] else 0


if __name__ == "__main__":
    sys.exit(main())

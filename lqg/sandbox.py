"""Run model-written code against hidden tests inside a bubblewrap sandbox.

Sandbox: read-only host filesystem, private /tmp, no network, own PID/IPC
namespaces, killed with the parent, hard wall-clock timeout. Each run gets a
fresh temp directory that is deleted afterwards.

Every test program prints one line:  LQG_RESULT {"passed":n,"total":m,"failures":[...]}
"""
import json
import os
import shutil
import signal
import subprocess
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
TEST_DIR = os.path.join(os.path.dirname(HERE), "suite", "tests")
FRAMEWORK = os.path.join(HERE, "framework")

UNSAFE_NO_SANDBOX = False  # set by the CLI flag --unsafe-no-sandbox


class ToolchainError(RuntimeError):
    pass


def toolchain_status() -> dict:
    node = shutil.which("node")
    node_ver = None
    if node:
        try:
            node_ver = subprocess.run([node, "--version"], capture_output=True, text=True, timeout=10).stdout.strip()
        except (OSError, subprocess.TimeoutExpired):
            node_ver = None
    bwrap_ok = False
    if shutil.which("bwrap"):
        try:
            bwrap_ok = subprocess.run(["bwrap", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc",
                                       "--unshare-all", "true"], capture_output=True, timeout=10).returncode == 0
        except (OSError, subprocess.TimeoutExpired):
            bwrap_ok = False
    return {"python3": shutil.which("python3"), "node": node, "node_version": node_ver,
            "g++": shutil.which("g++"), "bwrap": bwrap_ok}


def require_toolchains():
    st = toolchain_status()
    missing = [k for k in ("python3", "node", "g++") if not st[k]]
    if st["node_version"]:
        major = int(st["node_version"].lstrip("v").split(".")[0])
        if major < 23:
            missing.append(f"node>=23 (have {st['node_version']}; TypeScript tests need built-in type stripping)")
    if not st["bwrap"] and not UNSAFE_NO_SANDBOX:
        missing.append("bwrap (bubblewrap sandbox; or pass --unsafe-no-sandbox)")
    if missing:
        raise ToolchainError("missing toolchain(s): " + ", ".join(missing))
    return st


def _wrap(cmd: list[str], work: str) -> list[str]:
    if UNSAFE_NO_SANDBOX:
        return cmd
    return ["bwrap", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc",
            "--tmpfs", "/tmp", "--dir", "/tmp/w", "--bind", work, "/tmp/w", "--chdir", "/tmp/w",
            "--setenv", "HOME", "/tmp", "--setenv", "PYTHONDONTWRITEBYTECODE", "1",
            "--unshare-all", "--die-with-parent", "--new-session", *cmd]


def _exec(cmd, work, timeout):
    p = subprocess.Popen(_wrap(cmd, work), cwd=work, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                         text=True, start_new_session=True,
                         env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1", "NODE_NO_WARNINGS": "1"})
    try:
        out, err = p.communicate(timeout=timeout)
        return p.returncode, out, err, False
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, signal.SIGKILL)
        out, err = p.communicate()
        return None, out, err, True


def _parse_result(out: str):
    for line in reversed(out.splitlines()):
        if line.startswith("LQG_RESULT "):
            try:
                return json.loads(line[len("LQG_RESULT "):])
            except json.JSONDecodeError:
                return None
    return None


def run_tests(lang: str, code: str, test_file: str, timeout: int = 60) -> dict:
    """Run hidden tests. Returns {"passed","total","failures","stage","detail"}."""
    work = tempfile.mkdtemp(prefix="lqg-")
    os.chmod(work, 0o777)
    try:
        src = os.path.join(TEST_DIR, test_file)
        if lang == "python" or lang == "sql":
            shutil.copy(os.path.join(FRAMEWORK, "dtest.py"), work)
            name = "solution.sql" if lang == "sql" else "solution.py"
            with open(os.path.join(work, name), "w") as f:
                f.write(code)
            shutil.copy(src, os.path.join(work, "test_main.py"))
            cmd = ["python3", "-B", "-E", "-s", "test_main.py"]  # not -I: tests import ./solution.py
            rc, out, err, to = _exec(cmd, work, timeout)
        elif lang in ("ts", "js"):
            shutil.copy(os.path.join(FRAMEWORK, "dtest.mjs"), work)
            with open(os.path.join(work, "package.json"), "w") as f:
                f.write('{"type":"module"}')
            ext = "ts" if lang == "ts" else "mjs"
            with open(os.path.join(work, f"solution.{ext}"), "w") as f:
                f.write(code)
            shutil.copy(src, os.path.join(work, "test_main.mjs"))
            node = shutil.which("node")
            cmd = [node, "--experimental-transform-types", "--no-warnings", "test_main.mjs"] if lang == "ts" \
                else [node, "--no-warnings", "test_main.mjs"]
            rc, out, err, to = _exec(cmd, work, timeout)
        elif lang == "cpp":
            shutil.copy(os.path.join(FRAMEWORK, "dtest.hpp"), work)
            with open(os.path.join(work, "solution.hpp"), "w") as f:
                f.write(code)
            shutil.copy(src, os.path.join(work, "test_main.cpp"))
            rc, out, err, to = _exec(["g++", "-std=c++17", "-O0", "-w", "-o", "t", "test_main.cpp"], work, 120)
            if to or rc != 0:
                return {"passed": 0, "total": None, "failures": [], "stage": "compile",
                        "detail": ("timeout" if to else err[-1500:])}
            rc, out, err, to = _exec(["./t"], work, timeout)
        else:
            raise ValueError(lang)
        res = _parse_result(out)
        if res is None:
            return {"passed": 0, "total": None, "failures": [], "stage": "timeout" if to else "crash",
                    "detail": (err or out)[-1500:]}
        res["stage"] = "ran"
        res["detail"] = ""
        return res
    finally:
        shutil.rmtree(work, ignore_errors=True)

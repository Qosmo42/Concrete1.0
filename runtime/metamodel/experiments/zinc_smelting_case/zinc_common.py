#!/usr/bin/env python3
"""锌冶炼案例实验工具的公共部分：端口只读检查、按记录 PID 启停、float32 与寄存器编码。

测试工具，不是 Agent 生成程序，不进图谱。
- 端口检查只做本机 connect 探测与 lsof 只读查询，发现占用即报告，不结束占用者；
- 只停止本工具亲自启动并记录了 PID 的进程，停止前核对父进程、ps 完整命令行与实际工作目录，
  任何一项查询不到或不一致就保留进程并报告；
- 受保护端口与关注进程的前后记录只用 ps 与 lsof 只读查询，不连接受保护端口与用户已有服务端口；
- 不使用 pkill、killall 或按名称匹配进程。
"""
from __future__ import annotations

import hashlib
import json
import os
import signal
import socket
import struct
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
EXPERIMENTS = REPO / "metamodel" / "experiments"
DEFAULT_CASE = "zinc_smelting_case"
REQ = REPO / "dataset" / "zinc_smelting_case" / "conversion_requirements.json"
CASES = HERE / "verification_cases.json"
# 用户已有服务端口：只读检查，永不监听、永不结束占用者
PROTECTED_PORTS = (4840, 1883)
REFUSE_NAMES = ("vpn", "proxy", "packettunnel", "networkextension", "neo4j", "mcp")
# 案例配置里允许逐项覆盖的路径键
CASE_PATH_KEYS = ("task_list", "requirements", "verification_cases", "dataset_dir")


def load_json(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def _abs(p):
    p = Path(p)
    return p if p.is_absolute() else (REPO / p)


def case_config(case=None, **overrides):
    """解析案例配置：案例名或 case.json 路径 → 各输入文件的绝对路径。

    不给 case 时取默认案例（旧挥发窑案例），与历史行为一致；
    overrides 里的 task_list / requirements / verification_cases / dataset_dir 逐项覆盖，
    便于入口显式指定清单、需求文件与验证用例文件。"""
    ref = case or DEFAULT_CASE
    p = Path(ref)
    cfg_path = p if p.suffix == ".json" else (EXPERIMENTS / ref / "case.json")
    cfg_path = _abs(cfg_path)
    if not cfg_path.exists():
        raise SystemExit(f"❌ 案例配置不存在：{cfg_path}")
    cfg = load_json(cfg_path)
    cfg["case_config_path"] = str(cfg_path)
    cfg["case_dir"] = str(cfg_path.parent)
    for k in CASE_PATH_KEYS:
        v = overrides.get(k) or cfg.get(k)
        if v is None:
            raise SystemExit(f"❌ 案例 {cfg.get('case_id')} 的配置缺少 {k}")
        cfg[k] = str(_abs(v))
    missing = [k for k in CASE_PATH_KEYS if not Path(cfg[k]).exists()]
    if missing:
        raise SystemExit(f"❌ 案例 {cfg.get('case_id')} 的输入不存在：{[cfg[k] for k in missing]}")
    return cfg


def case_paths(cfg):
    """本次实际生效的各输入文件路径（含显式指定的），按角色给出。"""
    return {k: str(cfg[k]) for k in ("case_config_path",) + CASE_PATH_KEYS if cfg.get(k)}


def case_hashes(cfg):
    """案例输入文件的 SHA-256，按角色给出并带上当时的实际路径，
    使续跑既能恢复显式指定的路径，又能按角色核对内容是否变化。"""
    out = {}
    for k in ("case_config_path",) + CASE_PATH_KEYS:
        p = Path(cfg[k])
        if p.is_file():
            out[k] = {"path": str(p), "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
    return out


def case_hash_diff(was, now):
    """按角色比较两份 case_hashes；兼容旧记录（路径 → 哈希）的写法。返回内容不一致的角色或路径。"""
    if was and all(isinstance(v, str) for v in was.values()):      # 旧格式：路径 → 哈希
        now_by_path = {v["path"]: v["sha256"] for v in now.values()}
        now_by_rel = {}
        for path, sha in now_by_path.items():
            pp = Path(path)
            key = str(pp.relative_to(REPO)) if REPO in pp.parents else str(pp)
            now_by_rel[key] = sha
        return sorted(k for k, v in was.items() if now_by_rel.get(k) != v)
    return sorted(k for k, v in (was or {}).items()
                  if not isinstance(v, dict) or (now.get(k) or {}).get("sha256") != v.get("sha256"))


def sim_config(key, req=None):
    """仿真配置条目；req 省略时取默认案例的需求文件（历史行为）。"""
    return load_json(req or REQ)["simulation_config"][key]


def f32(x: float) -> float:
    """按 32 位单精度往返后的值。"""
    return struct.unpack(">f", struct.pack(">f", float(x)))[0]


def real_to_words_abcd(x: float):
    b = struct.pack(">f", float(x))
    return [int.from_bytes(b[0:2], "big"), int.from_bytes(b[2:4], "big")]


def words_abcd_to_real(hi: int, lo: int) -> float:
    return struct.unpack(">f", hi.to_bytes(2, "big") + lo.to_bytes(2, "big"))[0]


def port_listening(port: int, host: str = "127.0.0.1", timeout: float = 0.5) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def port_holders(port: int):
    """只读 lsof 查询监听者；lsof 不可用时返回 None。"""
    try:
        r = subprocess.run(["lsof", "-nP", f"-iTCP:{port}", "-sTCP:LISTEN"],
                           capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.TimeoutExpired):
        return None
    rows = [ln.split() for ln in r.stdout.splitlines()[1:] if ln.strip()]
    return [{"command": x[0], "pid": x[1]} for x in rows if len(x) > 1]


def require_free(ports, label=""):
    """启动前检查：受保护端口不得作为案例端口；案例端口被占用即报告并退出，不结束占用者。"""
    bad = [p for p in ports if p in PROTECTED_PORTS]
    if bad:
        sys.exit(f"❌ {label} 端口 {bad} 属于受保护端口，拒绝使用")
    busy = {p: port_holders(p) for p in ports if port_listening(p)}
    if busy:
        sys.exit(f"❌ {label} 端口已被占用，不结束占用进程，请换用空闲端口或先由占用方自行停止：{busy}")


def wait_listening(port, timeout=20.0, host="127.0.0.1"):
    end = time.time() + timeout
    while time.time() < end:
        if port_listening(port, host):
            return True
        time.sleep(0.2)
    return False


PROCESS_WATCH = ()
USER_SERVICE_PORTS = (4840, 1883)


def _run_ro(cmd, timeout=10):
    """只读命令；失败时返回 None，不抛出。"""
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired):
        return None


def listening_ports_ro(ports):
    """只读 lsof 查询监听状态，不向任何端口发起连接。
    返回 {port: {"listening": bool, "holders": [{command, pid}]}}；lsof 不可用时 listening 为 None。"""
    out = {}
    for p in ports:
        r = _run_ro(["lsof", "-nP", f"-iTCP:{p}", "-sTCP:LISTEN"])
        if r is None:
            out[str(p)] = {"listening": None, "holders": None, "note": "lsof 不可用"}
            continue
        rows = [ln.split() for ln in r.stdout.splitlines()[1:] if ln.strip()]
        holders = sorted({(x[0], x[1]) for x in rows if len(x) > 1})
        out[str(p)] = {"listening": bool(holders), "holders": [{"command": c, "pid": q} for c, q in holders]}
    return out


def watched_processes_ro(names=PROCESS_WATCH):
    """只读 ps 查询关注进程是否存活，只记录 pid 与可执行名，不记录参数，避免带出配置信息。"""
    r = _run_ro(["ps", "-axo", "pid=,comm="])
    if r is None:
        return {"available": False}
    found = {n: [] for n in names}
    for ln in r.stdout.splitlines():
        parts = ln.strip().split(None, 1)
        if len(parts) != 2:
            continue
        pid, comm = parts
        base = os.path.basename(comm)
        for n in names:
            if n.lower() in base.lower():
                found[n].append({"pid": pid, "comm": base})
    return {"available": True, "processes": found}


def protected_snapshot():
    """测试前后只读记录：关注进程、用户已有服务端口。
    全部经 ps 与 lsof 只读查询，不连接任何受保护端口与用户已有服务端口，不做任何修改。"""
    return {"platform": sys.platform,
            "processes": watched_processes_ro(),
            "user_service_ports": listening_ports_ro(USER_SERVICE_PORTS),
            "note": "只读 ps 与 lsof；隔离虚拟机内查不到宿主机进程属正常，结果只说明本环境"}


def compare_snapshots(before, after):
    """前后对照：关注进程的 pid 集合与服务端口监听者不得变化。"""
    diffs = []
    pb, pa = before.get("processes", {}).get("processes", {}), after.get("processes", {}).get("processes", {})
    for n in PROCESS_WATCH:
        if sorted(x["pid"] for x in pb.get(n, [])) != sorted(x["pid"] for x in pa.get(n, [])):
            diffs.append({"process": n, "before": pb.get(n), "after": pa.get(n)})
    for key in ("user_service_ports",):
        for port, v in before.get(key, {}).items():
            w = after.get(key, {}).get(port, {})
            if v.get("holders") != w.get("holders"):
                diffs.append({"port": port, "before": v, "after": w})
    return diffs


def _actual_cwd(pid):
    """查询进程实际工作目录：Linux 读 /proc，macOS 用只读 lsof -d cwd。查询不到返回 None，绝不用记录值代替。"""
    proc = Path(f"/proc/{pid}/cwd")
    if proc.exists():
        try:
            return os.readlink(proc)
        except OSError:
            return None
    r = _run_ro(["lsof", "-a", "-p", str(pid), "-d", "cwd", "-Fn"])
    if r is None or r.returncode != 0:
        return None
    for ln in r.stdout.splitlines():
        if ln.startswith("n"):
            return _lsof_unescape(ln[1:])
    return None


def _lsof_unescape(text):
    """lsof 会把不可打印字节写成 \\xNN；还原成原始字节后按 UTF-8 解码，解码失败返回原文。"""
    import re
    if "\\x" not in text:
        return text
    try:
        raw = re.sub(rb"\\x([0-9a-fA-F]{2})", lambda m: bytes([int(m.group(1), 16)]),
                     text.encode("utf-8", "surrogateescape"))
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return text


def _ps_field(pid, field):
    r = _run_ro(["ps", "-ww", "-o", f"{field}=", "-p", str(pid)], timeout=5)
    if r is None or r.returncode != 0:
        return None
    return r.stdout.strip()


class Started:
    """记录本工具启动的子进程：pid、完整命令行、工作目录、父进程。"""

    def __init__(self, name, cmd, cwd, log_path, env=None):
        """env 为 None 时继承当前环境（原行为）；给出时作为子进程的完整环境。"""
        self.name, self.cmd, self.cwd = name, [str(c) for c in cmd], str(cwd)
        self.log_path = Path(log_path)
        self.log_path.parent.mkdir(parents=True, exist_ok=True)
        self._fh = open(self.log_path, "w", encoding="utf-8")
        self.proc = subprocess.Popen(self.cmd, cwd=self.cwd, stdout=self._fh, stderr=subprocess.STDOUT,
                                     start_new_session=True, env=env)
        self.pid = self.proc.pid
        self.record = {"name": name, "pid": self.pid, "cmd": self.cmd, "cwd": self.cwd,
                       "parent_pid": os.getpid(), "log": str(self.log_path), "started_at": time.time()}

    def verify_identity(self):
        """逐项核对：PID 仍是本进程的子进程；ps 完整命令行与记录逐字相等；实际工作目录与记录一致；
        可执行名不属于受保护组件。任何一项无法查询或不一致即返回失败原因。"""
        problems = []
        cmdline = _ps_field(self.pid, "command")
        if not cmdline:
            problems.append("ps 查询不到完整命令行")
        elif cmdline != " ".join(self.cmd):
            problems.append(f"完整命令行不一致：实际 {cmdline!r}")
        ppid = _ps_field(self.pid, "ppid")
        if ppid is None or ppid.strip() != str(os.getpid()):
            problems.append(f"父进程不是本工具：ppid={ppid!r}")
        comm = _ps_field(self.pid, "comm") or ""
        if any(n in comm.lower() for n in REFUSE_NAMES):
            problems.append(f"可执行名疑似受保护组件：{comm}")
        cwd_now = _actual_cwd(self.pid)
        if cwd_now is None:
            problems.append("查询不到实际工作目录")
        elif os.path.realpath(cwd_now) != os.path.realpath(self.cwd):
            problems.append(f"实际工作目录不一致：{cwd_now}")
        return problems, {"ps_command": cmdline, "ppid": ppid, "comm": comm, "actual_cwd": cwd_now}

    def stop(self, timeout=10.0):
        """只停自己记录的 PID。核对不通过时保留进程并报告，不做任何模糊清理。"""
        base = {"name": self.name, "pid": self.pid, "recorded_cmd": self.cmd, "recorded_cwd": self.cwd}
        if self.proc.poll() is not None:
            self._fh.close()
            return {**base, "stopped": "already_exited", "returncode": self.proc.returncode}
        problems, seen = self.verify_identity()
        if problems:
            return {**base, "stopped": "kept_unverified", "problems": problems, "observed": seen}
        os.kill(self.pid, signal.SIGTERM)
        try:
            self.proc.wait(timeout=timeout)
            self._fh.close()
            return {**base, "stopped": "terminated", "returncode": self.proc.returncode, "observed": seen}
        except subprocess.TimeoutExpired:
            problems, seen2 = self.verify_identity()
            if problems:
                return {**base, "stopped": "sigterm_sent_kept_unverified", "problems": problems, "observed": seen2}
            os.kill(self.pid, signal.SIGKILL)
            self.proc.wait(timeout=5)
            self._fh.close()
            return {**base, "stopped": "killed_after_timeout", "returncode": self.proc.returncode}


# ── 验证客户端共用的失败记录 ────────────────────────────────────────────
class StageError(Exception):
    """带阶段与分类的失败：kind 取 connection_fault、write_failed、read_failed、config_mismatch 等。"""

    def __init__(self, stage, kind, message):
        super().__init__(f"[{stage}] {kind}: {message}")
        self.stage, self.kind, self.message = stage, kind, message


def exc_text(e):
    return f"{type(e).__name__}: {str(e)[:300]}"


def classify_s7_error(e, client=None):
    """区分 S7 的正常越界拒绝、数据块不存在与连接故障；无法判断时返回 unknown，不当作正常。"""
    msg = str(e)
    if "Address out of range" in msg:
        return "out_of_range"
    if "Item not available" in msg:
        return "db_not_available"
    connected = None
    if client is not None:
        try:
            connected = bool(client.get_connected())
        except Exception:  # noqa: BLE001
            connected = False
    if "ISO :" in msg or "TCP :" in msg or connected is False:
        return "connection_fault"
    return "unknown"


def is_connection_error(e):
    """OPC UA 与 Modbus 读写异常是否属于连接中断。"""
    if isinstance(e, (ConnectionError, OSError, TimeoutError)):
        return True
    name, msg = type(e).__name__, str(e)
    return any(k in name or k in msg for k in (
        "ConnectionException", "BadConnectionClosed", "BadSessionClosed", "BadServerNotConnected",
        "BadCommunicationError", "BadNotConnected", "BadSecureChannelClosed", "CancelledError",
        "ModbusIOException", "Connection"))


def finalize_report(rep, required):
    """只有全部必检项都已执行且通过才判通过；未执行的必检项列为 missing_checks。"""
    rep["required_checks"] = list(required)
    rep["missing_checks"] = [c for c in required if c not in rep["checks"]]
    rep["failed_checks"] = [c for c in required if c in rep["checks"] and not rep["checks"][c].get("passed")]
    if rep.get("status") in ("error", "not_ready"):
        return rep
    rep["status"] = "passed" if required and not rep["missing_checks"] and not rep["failed_checks"] else "failed"
    return rep


def emit(obj):
    print(json.dumps(obj, ensure_ascii=False), flush=True)

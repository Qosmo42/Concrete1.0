#!/usr/bin/env python3
"""正式实验工具的公共部分（测试工具，不是 Agent 生成程序，不进图谱，不进提示词）。

只做三件事：定位案例与任务、按已审核方式启动/停止被测套件、记录受保护服务状态。
被测程序的启动命令取自工具链配置，验证判定一律交给已审核的验证客户端，本文件不另写判据。
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
CASE_DIR = HERE.parent                                   # zinc_smelting_expanded_v2
REPO = CASE_DIR.parents[2]
ZINC = REPO / "metamodel/experiments/zinc_smelting_case"  # 公共编排与验证工具
GEN = REPO / "metamodel/generator"
for _p in (str(ZINC), str(GEN), str(REPO / "src")):
    if _p not in sys.path:
        sys.path.insert(0, _p)
sys.dont_write_bytecode = True

import zinc_common as ZC          # noqa: E402
import run_task_generation as R   # noqa: E402
import generate_suite as GS       # noqa: E402
import tcp_connection_check as TCC  # noqa: E402

PY = sys.executable
CASE_ID = "zinc_smelting_expanded_v2"
# 本目录的工具一律使用扩展案例：固定数据源、验证客户端的案例参数都由此而来，
# 不使用公共入口的默认案例（默认是原挥发窑小案例）。
CASE_CFG = R._apply_case(ZC.case_config(CASE_ID))
TASKS = ("M2U-A", "M2U-B", "U2S-A", "U2S-B")
MAPPINGS = {"M2U-A": 70, "M2U-B": 8, "U2S-A": 6, "U2S-B": 10}
ROLES = ("converter", "storage_server")
RUN_ENV = {**os.environ, "PYTHONUNBUFFERED": "1", "PYTHONDONTWRITEBYTECODE": "1"}


def now():
    from datetime import datetime, timezone
    return datetime.now(timezone.utc).isoformat()


def load_json(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def sha_file(p):
    import hashlib
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def jdump(p, obj):
    p = Path(p)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(obj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return p


def case_config():
    return ZC.case_config(CASE_ID)


def _local_path(p):
    """prepare.json 中的路径相对于仓库根目录 runtime/；绝对路径不存在时按 protocol-converter-metamodel
    下的相对位置换到本目录内的同一文件。内容哈希照常核对。"""
    if Path(p).is_absolute() and Path(p).exists():
        return p
    if not Path(p).is_absolute() and (REPO / p).exists():
        return str(REPO / p)
    marker = "protocol-converter-metamodel/"
    if marker in str(p):
        return str(REPO / str(p).split(marker, 1)[1])
    return p


def context_of(prepare_json):
    """从一次 prepare 记录取回 context（内容哈希须与记录一致）。"""
    prep = load_json(prepare_json)
    ctx = load_json(_local_path(prep["context"]["file"]))
    got = GS.content_sha256(ctx)
    if got != prep["context"]["content_sha256"]:
        sys.exit(f"❌ context 内容哈希与 prepare 记录不一致：{got[:16]}… != {prep['context']['content_sha256'][:16]}…")
    return prep, ctx


def run_cmd(role):
    """被测程序的启动命令：取自工具链配置，不在本文件里写死解释器用法。"""
    _, run, _ = GS.toolchain_commands("python", f"{role}.py", None)
    return run.split()


class Suite:
    """一套被测程序（converter.py + storage_server.py）的启动与停止。

    端口全部取自任务上下文的仿真配置；启动前只读检查端口空闲，绝不结束占用进程；
    停止时逐个核对 PID、完整命令行与工作目录，核对不通过就保留进程并如实记录。
    """

    def __init__(self, ctx, suite_dir, log_dir):
        self.ctx, self.dir, self.logs = ctx, Path(suite_dir), Path(log_dir)
        self.direction = ctx["task"]["direction"]
        self.wiring = R.DIRECTIONS[self.direction]
        sim = ctx["task"]["simulation_config"]
        self.ff, self.tp = sim["fixed_fixture"], sim["target_program"]
        self.ports = self.wiring["ports"](self.ff, self.tp)
        self.started, self.record = [], {"processes": [], "stops": [], "ports": self.ports}

    def _start(self, name, cmd, cwd):
        s = ZC.Started(name, cmd, cwd, self.logs / f"{name}.log", env=RUN_ENV)
        self.started.append(s)
        self.record["processes"].append(s.record)
        return s

    def start(self, wait_converter_s=3.0):
        """固定数据源 → 目标服务程序（等监听）→ 转换器。

        返回 None 表示全部就绪；否则返回 {"owner","stage","reason"}：
        owner=environment 表示案例端口被占用或固定数据源没起来（环境/工具问题，被测程序无责）；
        owner=program 表示被测的目标服务程序或转换器自身没能启动。"""
        try:
            ZC.require_free([p for _, p in self.ports.values()], "被测套件")
        except SystemExit as e:                    # 端口被占用属于环境问题，不结束占用者
            return {"owner": "environment", "stage": "port_preflight", "reason": str(e)}
        fh, fp = self.ports["fixed_fixture"]
        fx = self._start("fixed_fixture", [PY, str(ZINC / self.wiring["fixture_script"]),
                                           *self.wiring["fixture_args"](self.ff)], ZINC)
        if not ZC.wait_listening(fp, R.FIXTURE_READY_TIMEOUT_S, fh) or fx.proc.poll() is not None:
            return {"owner": "environment", "stage": "fixed_fixture",
                    "reason": f"固定数据源未在 {fh}:{fp} 就绪（退出码 {fx.proc.poll()}）"}
        # 与正式运行一致：还要等固定数据源打印 serving 行并与任务上下文核对（OPC UA 监听早于命名空间注册）
        self.record["fixture_serving"] = R.fixture_serving_check(self.ctx, fx.log_path)
        if not self.record["fixture_serving"]["passed"]:
            return {"owner": "environment", "stage": "fixed_fixture",
                    "reason": f"固定数据源的 serving 行与任务上下文不符：{self.record['fixture_serving']}"}
        th, tport = self.ports["target_program"]
        srv = self._start("storage_server", run_cmd("storage_server"), self.dir)
        if not ZC.wait_listening(tport, 30.0, th) or srv.proc.poll() is not None:
            return {"owner": "program", "stage": "storage_server",
                    "reason": f"目标服务程序未在 {th}:{tport} 就绪（退出码 {srv.proc.poll()}）"}
        R.wait_until(lambda: any(e.get("event") == "serving" for e in R.json_events(srv.log_path)), 5)
        self.record["serving_events"] = [e for e in R.json_events(srv.log_path) if e.get("event") == "serving"]
        conv = self._start("converter", run_cmd("converter"), self.dir)
        time.sleep(wait_converter_s)
        if conv.proc.poll() is not None:
            return {"owner": "program", "stage": "converter",
                    "reason": f"转换器启动后 {wait_converter_s} 秒内退出（退出码 {conv.proc.poll()}）"}
        return None

    def alive(self):
        return {s.name: s.proc.poll() is None for s in self.started}

    def stop(self):
        for s in reversed(self.started):
            self.record["stops"].append(s.stop())
        return self.record["stops"]


def verify_once(ctx, task_id, cases_file, out_file, extra=()):
    """调用已审核的验证客户端（子进程），用给定的验证用例文件判定一次。判据与正式验证完全相同。"""
    wiring = R.DIRECTIONS[ctx["task"]["direction"]]
    sim = ctx["task"]["simulation_config"]
    args = wiring["verify_args"](task_id, sim["fixed_fixture"], sim["target_program"], out_file)
    args = [a for a in args]
    for i, a in enumerate(args):                       # 换成本次评价用的用例文件
        if a == "--cases-file":
            args[i + 1] = str(cases_file)
    cmd = [PY, str(ZINC / wiring["verify_script"]), *args, *extra]
    t0 = time.monotonic()
    r = subprocess.run([str(c) for c in cmd], cwd=str(ZINC), capture_output=True, text=True, env=RUN_ENV)
    return {"cmd": [str(c) for c in cmd], "exit": r.returncode, "seconds": round(time.monotonic() - t0, 2),
            "status": R.VERIFY_EXIT.get(r.returncode, "unknown"),
            "stdout_tail": (r.stdout or "").splitlines()[-6:], "stderr_tail": (r.stderr or "").splitlines()[-6:]}

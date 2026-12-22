#!/usr/bin/env python3
"""锌冶炼案例生成前准备的本地检查脚本，在项目的 Python 环境中运行。

只做检查，不调用任何模型，不写图谱，不修改网络、代理、DNS、VPN、TUN 或系统配置。
- 图谱只经 context_builder 的 URI 守卫访问配置中 BOLT_PORT 指定的端口，只执行 MATCH；不连接其他数据库端口；
- 检查前后只读记录关注进程与用户已有服务端口的监听状态；
- 子步骤由 zinc_common.Started 启动并记录；超时停止前核对父进程、完整命令行与实际工作目录，
  核对不通过就保留并报告；子步骤内部再启动的进程由该子步骤自己（如 selftest_tools）按记录停止；
- 所有输出写到 --out-dir（默认系统临时目录），不写入仓库；会改写仓库内结果文件的已有测试默认不跑。
步骤：
  env          本环境库版本
  case_ports   案例端口 15512 14851 14852 10112 只读占用情况
  s7_probe     python-snap7 服务端注册 DB 区、自定义端口、Real 写入读回（端口被占用时改用空闲端口）
  nsu_probe    asyncua 命名空间 URI 解析，索引不是 2
  tool_tests   test_zinc_common.py
  task_tests   metamodel/generator/test_task_selection.py（离线种子模拟）
  selftest     selftest_tools.py 全部正确与错误样例
  existing     test_program_role_spec.py、stage10 test_stage10_checks.py、stage8 test_readback_checks.py
               （加 --include-writing-tests 时再跑 test_target_description.py 与 stage8 test_stage8_checks.py，
                二者会改写仓库内各自的结果 JSON）
  graph        加 --with-graph 时：只读计数、四个任务 context 构建、八份提示词 dry-run、磁盘产物核对、
               知识全部 validated 的内存模拟筛选、计数前后对照
用法：python3 run_local_checks.py [--with-graph] [--out-dir DIR] [--skip STEP ...] [--include-writing-tests]
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import importlib.metadata as md
import json
import os
import platform
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
GEN = REPO / "metamodel/generator"
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(GEN))

from zinc_common import (Started, case_config, compare_snapshots, listening_ports_ro,  # noqa: E402
                         load_json, protected_snapshot, sim_config)

CASE_CFG = case_config()                    # 默认原案例
LIST = Path(CASE_CFG["task_list"])
CASES = Path(CASE_CFG["verification_cases"])
REQ_FILE = Path(CASE_CFG["requirements"])
EXPECTED_COUNTS = dict(CASE_CFG["expected_mapping_counts"])
# 实库当前总量（两个案例共用同一个元模型库）；案例配置里可覆盖
EXPECTED_GRAPH = {"nodes": 770, "rels": 1265}


def select_case(cfg):
    """切换案例：清单、验证用例、需求文件与各任务映射数都跟着换，默认值保持原案例。"""
    global CASE_CFG, LIST, CASES, REQ_FILE, EXPECTED_COUNTS, EXPECTED_GRAPH
    CASE_CFG = cfg
    LIST = Path(cfg["task_list"])
    CASES = Path(cfg["verification_cases"])
    REQ_FILE = Path(cfg["requirements"])
    EXPECTED_COUNTS = dict(cfg["expected_mapping_counts"])
    EXPECTED_GRAPH = dict(cfg.get("graph_expected") or EXPECTED_GRAPH)
    return cfg
DELETED_RULES = ["rule:tr_round_cast_float32_uint16", "rule:tr_scale_int16_float32_0p01"]
CASE_PORTS = [15512, 14851, 14852, 10112]
ENV = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1"}


KEPT_UNVERIFIED = []   # 超时后核对不通过而保留的子步骤进程（Started 对象），供汇总报告


def run_step(name, cmd, cwd, out_dir, timeout, term_grace=30):
    """启动并记录子步骤进程（复用 zinc_common.Started）。超时后交给 Started.stop：先核对父进程、
    ps 完整命令行与实际工作目录，通过才发 SIGTERM 让子步骤自行按记录清理；term_grace 秒后仍在，
    再核对一次，通过才结束这个直接子进程。任一次核对不通过就保留进程，结果里报告核对问题，
    不按名称或端口查找、结束其他进程。"""
    log = out_dir / f"{name}.log"
    t0 = time.time()
    s = Started(name, cmd, cwd, log, env=ENV)
    rec = {"step": name, "pid": s.pid, "cmd": s.cmd, "cwd": s.cwd}
    try:
        rc = s.proc.wait(timeout=timeout)
        s.stop()                       # 已退出：只关闭日志句柄，返回 already_exited，不发信号
    except subprocess.TimeoutExpired:
        stop = s.stop(timeout=term_grace)
        rc = f"timeout_{stop['stopped']}"
        rec["timeout_stop"] = stop
        if stop["stopped"] in ("kept_unverified", "sigterm_sent_kept_unverified"):
            KEPT_UNVERIFIED.append(s)
            rec["kept_process"] = {"pid": s.pid, "problems": stop.get("problems"),
                                   "note": "身份核对不通过，进程已保留，需人工按记录核对后处理"}
        rec["after_timeout_check"] = "请核对 --out-dir 下 selftest_logs/started_processes.json 与 stopped_processes.json"
    text = log.read_text(encoding="utf-8", errors="replace")
    tail = [ln for ln in text.splitlines() if ln.strip()][-3:]
    return {**rec, "rc": rc, "passed": rc == 0, "duration_s": round(time.time() - t0, 1), "log": str(log), "tail": tail}


def env_versions():
    out = {"python": sys.version.split()[0], "platform": platform.platform(), "executable": sys.executable}
    for pkg in ("pymodbus", "asyncua", "python-snap7", "paho-mqtt", "neo4j"):
        try:
            out[pkg] = md.version(pkg)
        except md.PackageNotFoundError:
            out[pkg] = None
    expect = {"pymodbus": "3.5.4", "asyncua": "1.0.6", "python-snap7": "2.0.2", "paho-mqtt": "2.1.0"}
    out["matches_language_bindings"] = {k: out.get(k) == v for k, v in expect.items()}
    return out


def free_port():
    import socket
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


# ── 图谱相关（只读）──────────────────────────────────────────────────────
def graph_session():
    import context_builder as CB
    from neo4j import GraphDatabase
    env = CB.load_env()
    uri = CB.guard_uri(env["NEO4J_URI"], env.get("BOLT_PORT"))
    allowed = str(env.get("BOLT_PORT") or "")
    if not allowed or not uri.rstrip("/").endswith(f":{allowed}"):
        sys.exit(f"❌ 本脚本只允许访问配置中 BOLT_PORT 指定的端口，当前 URI 端口不符：{uri.rsplit(':', 1)[-1]}")
    drv = GraphDatabase.driver(uri, auth=(env.get("NEO4J_USER", "neo4j"), env["NEO4J_PASSWORD"]))
    return drv, uri


def graph_counts(session):
    n = session.run("MATCH (n) RETURN count(n) AS c").single()["c"]
    r = session.run("MATCH ()-[x]->() RETURN count(x) AS c").single()["c"]
    orphans = {u: session.run("MATCH (t:TransformRule {uid:$u}) RETURN count(t) AS c", u=u).single()["c"]
               for u in DELETED_RULES}
    return {"nodes": n, "rels": r, "deleted_rules_present": orphans}


def _pdu(binding):
    """源绑定的 PDU 地址：按地址表示方式解释，不按协议猜默认值。"""
    note = binding.get("address_notation")
    if note == "pdu_zero_based":
        return int(binding["address"])
    if note == "modicon_4xxxx":
        return int(binding["address"]) - 40001
    raise ValueError(f"未知的地址表示方式 {note!r}：{binding.get('uid')}")


def _bj(b):
    return json.loads(b.get("binding_json") or "{}")


def inspect_v2(tid, tc, ctx, dm, prompts, res):
    """扩展点位集（验证用例 schema=v2）的逐项核对：地址、类型、结构与读取分组。"""
    problems = []
    if tid == "M2U-A":
        got = sorted((tuple(_pdu(i["binding"]) for i in d["inputs"]), d["outputs"][0]["binding"]["address"],
                      d["outputs"][0]["binding"].get("local_type")) for d in dm.values())
        want = []
        for t in tc["targets"]:
            sp = t["source"]
            n = sp.get("register_count", 1)
            want.append((tuple(sp["pdu"] + k for k in range(n)), t["target_node"], t["data_type"]))
        if got != sorted(want):
            problems.append(f"源地址、目标节点与目标类型的对应与验证用例不一致（{len(got)} 条）")
        res["address_pairs_count"] = len(got)
    elif tid == "M2U-B":
        arrays = {t["target_node"]: t for t in tc["targets"] if t["kind"] == "array"}
        members = {m["target_node"]: (t, m) for t in tc["targets"] if t["kind"] == "object"
                   for m in t["members"]}
        for d in dm.values():
            ob = d["outputs"][0]["binding"]
            addr = ob["address"]
            if addr in arrays:
                a = arrays[addr]
                pdus = [_pdu(i["binding"]) for i in d["inputs"]]
                want = [x for e in sorted(a["elements"], key=lambda x: x["index"])
                        for x in (e["source"]["pdu"], e["source"]["pdu"] + 1)]
                if pdus != want:
                    problems.append(f"数组 {a['logical_point_id']} 的元素输入顺序与验证用例不一致")
                if ob.get("array_length") != a["array_length"]:
                    problems.append(f"数组 {a['logical_point_id']} 的目标长度不符")
            elif addr in members:
                t, m = members[addr]
                if _bj(ob).get("parent_object") != t["parent_object"]:
                    problems.append(f"成员 {m['name']} 的父 Object 与验证用例不一致")
                if ob.get("local_type") != m["data_type"]:
                    problems.append(f"成员 {m['name']} 的目标类型不符")
            else:
                problems.append(f"目标绑定 {addr} 不在验证用例的数组或结构成员中")
        res["composite_targets"] = len(arrays) + len(members)
    elif tid == "U2S-A":
        got = sorted((d["inputs"][0]["binding"]["address"], _bj(d["outputs"][0]["binding"])["byte_offset"],
                      _bj(d["outputs"][0]["binding"]).get("bit_offset")) for d in dm.values())
        want = sorted((p["source_node"], p["target"]["byte_offset"], p["target"].get("bit_offset"))
                      for p in tc["points"])
        if got != want:
            problems.append(f"源节点与目标字节/位偏移对应和验证用例不一致：{got[:3]} vs {want[:3]}")
        res["address_pairs"] = got
    else:
        got = sorted((json.loads(d["rules"][-1]["rule"]["parameters_json"])["index"],
                      _bj(d["outputs"][0]["binding"])["byte_offset"],
                      d["inputs"][0]["binding"]["address"]) for d in dm.values())
        want = sorted((e["index"], e["target"]["byte_offset"], a["source_node"])
                      for a in tc["arrays"] for e in a["elements"])
        if got != want:
            problems.append("数组下标、目标偏移与源数组节点的对应和验证用例不一致")
        srcs = {d["inputs"][0]["binding"]["uid"]: d["inputs"][0]["binding"] for d in dm.values()}
        if len(srcs) != len(tc["arrays"]) or any(b.get("array_length") != tc["arrays"][0]["array_length"]
                                                 for b in srcs.values()):
            problems.append("源数组绑定数量或长度与验证用例不符")
        if "定长一维数组" not in prompts.get("converter", ""):
            problems.append("转换器提示词没有把源数组描述为定长一维数组")
        res["index_offset_pairs"] = got
    # 读取分组：只保留本任务需要的分组，且覆盖全部源地址
    task = ctx.get("task") or {}
    groups = (task.get("data_access") or {}).get("groups")
    if groups is not None:
        import task_selection as TS
        addrs = [(_bj(i["binding"]).get("area"), i["binding"]["address"])
                 for d in dm.values() for i in d["inputs"] if _bj(i["binding"]).get("area")]
        problems += TS.check_read_groups(groups, addrs)
        res["read_groups"] = len(groups)
    return problems


def inspect_context_and_suite(tid, ctx_path, suite_root, cases):
    """读取磁盘上的 context 与 dry-run 产物逐项核对。"""
    import context_builder as CB
    import generate_suite as GS
    res, problems = {"task": tid}, []
    ctx = json.loads(Path(ctx_path).read_text(encoding="utf-8"))
    sha = CB.content_sha256(ctx)
    if sha != ctx.get("audit", {}).get("content_sha256"):
        problems.append("context 内容哈希与 audit 不一致")
    runs = sorted(Path(suite_root).glob(f"*__{tid}__*/run_*"))
    if len(runs) != 1:
        problems.append(f"dry-run 运行目录数 {len(runs)}，应为 1")
        res["problems"] = problems
        return res
    run = runs[0]
    man = json.loads((run / "ArtifactManifest.json").read_text(encoding="utf-8"))
    prompts = {}
    for art in man["artifacts"]:
        f = run / art["prompt_file"]
        text = f.read_text(encoding="utf-8") if f.exists() else ""
        prompts[art["role"]] = text
        if art["context_sha256_consumed"] != sha:
            problems.append(f"{art['role']} 消费哈希与 context 不一致")
        if hashlib.sha256(text.encode()).hexdigest() != art["prompt_sha256"]:
            problems.append(f"{art['role']} 提示词文件与 Manifest 哈希不一致")
    tb = GS.task_block(ctx)
    if not tb or any(tb not in p for p in prompts.values()):
        problems.append("任务级要求没有逐字进入两份提示词")
    maps = sorted({d["mapping"]["uid"] for d in ctx["directed_mappings"]} | {p["mapping"]["uid"] for p in ctx["points"]})
    lst = next(t for t in load_json(LIST)["tasks"] if t["task_id"] == tid)
    if maps != sorted(lst["mapping_uids"]) or len(maps) != EXPECTED_COUNTS[tid]:
        problems.append(f"映射集合 {maps} 与清单不等或数量不是 {EXPECTED_COUNTS[tid]}")
    if man.get("task", {}).get("task_id") != tid:
        problems.append("Manifest 未记录 task_id")
    res.update({"context": str(ctx_path), "content_sha256": sha, "suite_dir": str(run),
                "prompt_files": [str(run / a["prompt_file"]) for a in man["artifacts"]],
                "mapping_count": len(maps), "mapping_uids": maps})

    tc = cases["tasks"][tid]
    dm = {d["mapping"]["uid"]: d for d in ctx["directed_mappings"]}
    if cases.get("schema") == "v2":
        problems += inspect_v2(tid, tc, ctx, dm, prompts, res)
    elif tid == "M2U-A":
        got = sorted((tuple(int(i["binding"]["address"]) - 40001 for i in d["inputs"]), d["outputs"][0]["binding"]["address"])
                     for d in dm.values())
        want = sorted(((p["pdu"], p["pdu"] + 1), p["target_node"]) for p in tc["points"])
        if got != want:
            problems.append(f"源地址与目标节点对应和验证用例不一致：{got} vs {want}")
        res["address_pairs"] = got
    elif tid == "M2U-B":
        d = next(iter(dm.values()))
        pdus = [int(i["binding"]["address"]) - 40001 for i in d["inputs"]]
        want = [x for e in sorted(tc["array_target"]["elements"], key=lambda e: e["index"]) for x in (e["pdu"], e["pdu"] + 1)]
        if pdus != want:
            problems.append(f"数组元素输入顺序与验证用例不一致：{pdus} vs {want}")
        ob = d["outputs"][0]["binding"]
        if ob.get("array_length") != tc["array_target"]["array_length"] or ob["address"] != tc["array_target"]["target_node"]:
            problems.append("目标数组节点地址或长度不符")
        res["element_input_pdus"] = pdus
    elif tid == "U2S-A":
        got = sorted((d["inputs"][0]["binding"]["address"], json.loads(d["outputs"][0]["binding"]["binding_json"])["byte_offset"])
                     for d in dm.values())
        want = sorted((p["source_node"], p["byte_offset"]) for p in tc["points"])
        if got != want:
            problems.append(f"源节点与目标偏移对应和验证用例不一致：{got} vs {want}")
        res["address_pairs"] = got
    else:
        got = sorted((json.loads(d["rules"][-1]["rule"]["parameters_json"])["index"],
                      json.loads(d["outputs"][0]["binding"]["binding_json"])["byte_offset"]) for d in dm.values())
        want = sorted((e["index"], e["byte_offset"]) for e in tc["elements"])
        if got != want:
            problems.append(f"数组下标与目标偏移对应和验证用例不一致：{got} vs {want}")
        src = {d["inputs"][0]["binding"]["uid"]: d["inputs"][0]["binding"] for d in dm.values()}
        if len(src) != 1 or next(iter(src.values())).get("array_length") != tc["array_source"]["array_length"]:
            problems.append("源数组绑定不是唯一一个或长度不符")
        if "长度 2 的定长一维数组值" not in prompts.get("converter", ""):
            problems.append("转换器提示词没有把源数组描述为定长一维数组")
        res["index_offset_pairs"] = got
    if tid.startswith("U2S"):
        st = sim_config("s7_target", REQ_FILE)
        pr = ctx["target"]["profile"]
        pj = json.loads(pr.get("params_json") or "{}")
        dep = {"host": pr.get("host"), "port": pr.get("port"), "rack": pr.get("rack"), "slot": pr.get("slot"),
               "db_number": pj.get("db_number"), "db_size_bytes": pj.get("db_size_bytes")}
        if any(dep[k] != st[k] for k in dep):
            problems.append(f"S7 部署参数与仿真配置不一致：{dep}")
        res["deployment"] = dep
    res["problems"] = problems
    res["passed"] = not problems
    return res


def validated_simulation(session):
    """真实图谱候选行 + 内存中把状态改为 validated，检查任务筛选仍只取清单内映射。不写图谱。"""
    import context_builder as CB
    import task_selection as TS
    out = []
    for t in load_json(LIST)["tasks"]:
        many = lambda q, **kw: list(session.run(q, **kw))  # noqa: E731
        rows = copy.deepcopy(CB.fetch_directed_rows(many, t["device_uid"], t["source_endpoint_uid"],
                                                    t["target_endpoint_uid"], "true"))
        for r in rows:
            r["am"]["status"] = "validated"
            for x in r["rules"]:
                if x.get("rule"):
                    x["rule"]["validation_status"] = "validated"
        sel, outside = TS.apply_task_selection([r["am"]["uid"] for r in rows], t["mapping_uids"], t["task_id"])
        chosen = [r for r in rows if r["am"]["uid"] in sel]
        pm, pr = CB.pending_of_rows(chosen)
        CB.process_directed_rows(chosen, "normal", [])
        out.append({"task": t["task_id"], "candidates": len(rows), "selected": sel, "outside_task": outside,
                    "pending_after_simulation": pm + pr,
                    "passed": sel == sorted(t["mapping_uids"]) and not (pm or pr) and not set(outside) & set(sel)})
    return out


def graph_checks(out_dir):
    cases = load_json(CASES)
    drv, uri = graph_session()
    res = {"kg_port": uri.rsplit(":", 1)[-1]}
    with drv.session() as s:
        res["before"] = graph_counts(s)
    ctx_dir, suite_dir = out_dir / "contexts", out_dir / "suites"
    ctx_dir.mkdir(parents=True, exist_ok=True)
    steps = []
    for tid in EXPECTED_COUNTS:
        ctx = ctx_dir / f"ctx_{tid}.json"
        steps.append(run_step(f"context_{tid}", [sys.executable, str(GEN / "context_builder.py"), "--task-list", str(LIST),
                                                  "--task-id", tid, "--language", "python", "--mode", "experiment",
                                                  "--include-task-pending", "--out", str(ctx)], GEN, out_dir, 120))
        steps.append(run_step(f"dryrun_{tid}", [sys.executable, str(GEN / "generate_suite.py"), "--context", str(ctx),
                                                 "--out-dir", str(suite_dir), "--dry-run"], GEN, out_dir, 120))
    res["steps"] = steps
    res["inspections"] = [inspect_context_and_suite(tid, ctx_dir / f"ctx_{tid}.json", suite_dir, cases)
                          for tid in EXPECTED_COUNTS if (ctx_dir / f"ctx_{tid}.json").exists()]
    with drv.session() as s:
        res["validated_simulation"] = validated_simulation(s)
        res["after"] = graph_counts(s)
    drv.close()
    b, a = res["before"], res["after"]
    res["counts_unchanged"] = b == a
    res["counts_match_expected"] = b["nodes"] == EXPECTED_GRAPH["nodes"] and b["rels"] == EXPECTED_GRAPH["rels"]
    res["deleted_rules_absent"] = not any(b["deleted_rules_present"].values())
    res["passed"] = (all(x["passed"] for x in steps) and len(res["inspections"]) == 4
                     and all(x["passed"] for x in res["inspections"])
                     and all(x["passed"] for x in res["validated_simulation"])
                     and res["counts_unchanged"] and res["counts_match_expected"] and res["deleted_rules_absent"])
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out-dir", default="")
    ap.add_argument("--with-graph", action="store_true")
    ap.add_argument("--include-writing-tests", action="store_true")
    ap.add_argument("--skip", nargs="*", default=[])
    a = ap.parse_args()
    utc = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    out_dir = Path(a.out_dir) if a.out_dir else Path(tempfile.gettempdir()) / f"zinc_local_checks_{utc}"
    out_dir.mkdir(parents=True, exist_ok=True)
    summary = {"kind": "zinc_local_checks", "utc": utc, "out_dir": str(out_dir), "no_model_calls": True,
               "not_conversion_result": True, "steps": []}
    before = protected_snapshot()
    summary["env"] = env_versions()
    summary["case_ports"] = listening_ports_ro(CASE_PORTS)
    py = sys.executable
    if "s7_probe" not in a.skip:
        port = 10112 if not summary["case_ports"]["10112"]["listening"] else free_port()
        summary["steps"].append(run_step("s7_probe", [py, "s7_interface_probe.py", "--port", str(port),
                                                      "--out", str(out_dir / "s7_interface_probe_result.json")],
                                         HERE, out_dir, 60))
    if "nsu_probe" not in a.skip:
        summary["steps"].append(run_step("nsu_probe", [py, "opcua_nsu_interface_probe.py", "--pad", "3",
                                                       "--out", str(out_dir / "opcua_nsu_probe_result.json")],
                                         HERE, out_dir, 60))
    if "tool_tests" not in a.skip:
        summary["steps"].append(run_step("tool_tests", [py, "test_zinc_common.py", "--out",
                                                        str(out_dir / "test_zinc_common_result.json")], HERE, out_dir, 180))
    if "task_tests" not in a.skip:
        summary["steps"].append(run_step("task_tests", [py, str(GEN / "test_task_selection.py"), "--out",
                                                        str(out_dir / "test_task_selection_result.json")], GEN, out_dir, 300))
    if "selftest" not in a.skip:
        summary["steps"].append(run_step("selftest", [py, "selftest_tools.py", "--direction", "all", "--out",
                                                      str(out_dir / "selftest_result.json"), "--log-dir",
                                                      str(out_dir / "selftest_logs")], HERE, out_dir, 900))
    if "existing" not in a.skip:
        summary["steps"].append(run_step("existing_program_role_spec", [py, "test_program_role_spec.py"], GEN, out_dir, 180))
        summary["steps"].append(run_step("existing_stage10_checks", [py, "test_stage10_checks.py"],
                                         REPO / "metamodel/experiments/stage10_opcua", out_dir, 300))
        summary["steps"].append(run_step("existing_stage8_readback", [py, "test_readback_checks.py"],
                                         REPO / "metamodel/experiments/stage8", out_dir, 300))
        if a.include_writing_tests:
            summary["steps"].append(run_step("existing_target_description", [py, "test_target_description.py"], GEN, out_dir, 180))
            summary["steps"].append(run_step("existing_stage8_checks", [py, "test_stage8_checks.py"],
                                             REPO / "metamodel/experiments/stage8", out_dir, 600))
    if a.with_graph:
        try:
            summary["graph"] = graph_checks(out_dir)
        except SystemExit as e:
            summary["graph"] = {"passed": False, "refused": str(e)}
        except Exception as e:  # noqa: BLE001
            summary["graph"] = {"passed": False, "error": f"{type(e).__name__}: {str(e)[:300]}"}
    after = protected_snapshot()
    summary["kept_unverified_processes"] = [s.record for s in KEPT_UNVERIFIED]
    summary["protected_before"], summary["protected_after"] = before, after
    summary["protected_diffs"] = compare_snapshots(before, after)
    summary["all_passed"] = (all(s["passed"] for s in summary["steps"]) and not summary["protected_diffs"]
                             and (summary.get("graph", {}).get("passed", True)))
    (out_dir / "local_checks_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1, default=str) + "\n",
                                                       encoding="utf-8")
    print(json.dumps({"all_passed": summary["all_passed"], "out_dir": str(out_dir),
                      "steps": {s["step"]: s["rc"] for s in summary["steps"]},
                      "graph_passed": summary.get("graph", {}).get("passed"),
                      "protected_diffs": len(summary["protected_diffs"]), "env": summary["env"]},
                     ensure_ascii=False, indent=1))
    return 0 if summary["all_passed"] else 1


if __name__ == "__main__":
    sys.exit(main())

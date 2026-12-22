from __future__ import annotations
"""精简版 run_task_generation：只保留持续更新测试与示例运行用到的部分。

原文件负责任务的生成、验证与反馈修正全流程。本文件只保留固定数据源与验证客户端的接线（DIRECTIONS 及其参数函数）、
固定数据源就绪核对、日志事件读取与等待函数，以及它们依赖的常量。所有语句逐字取自原文件，顺序不变。
"""

import copy

import json

import time

from pathlib import Path

from urllib.parse import urlparse

import zinc_common as ZC  # noqa: E402

import run_local_checks as RLC  # noqa: E402

import generate_suite as GS  # noqa: E402

import failure_ownership as FO  # noqa: E402

CASE_CFG = ZC.case_config()                 # 默认原案例；prepare 等入口可用 --case 切换

LIST = Path(CASE_CFG["task_list"])

CASES = Path(CASE_CFG["verification_cases"])

def _apply_case(cfg):
    global CASE_CFG, LIST, CASES
    CASE_CFG = cfg
    LIST = Path(cfg["task_list"])
    CASES = Path(cfg["verification_cases"])
    RLC.select_case(cfg)
    return cfg

def case_args():
    """本次实际使用的案例配置：案例文件、需求文件与验证用例路径一并传给子程序，
    子程序不再回落到默认案例。对原案例同样成立（传的就是原案例的 case.json）。"""
    return ["--case", str(CASE_CFG["case_config_path"]),
            "--requirements", str(CASE_CFG["requirements"]),
            "--cases-file", str(CASE_CFG["verification_cases"])]

def _fixture_case_args():
    """固定数据源只接受案例与需求文件两项。"""
    return ["--case", str(CASE_CFG["case_config_path"]), "--requirements", str(CASE_CFG["requirements"])]

def _m2u_fixture_args(ff):
    return [*_fixture_case_args(), "--host", str(ff["host"]), "--port", str(ff["port"]),
            "--unit-id", str(ff["unit_id"])]

def _m2u_verify_args(task_id, ff, tp, out):
    return [*case_args(), "--task", task_id, "--source-host", str(ff["host"]),
            "--source-port", str(ff["port"]), "--unit-id", str(ff["unit_id"]),
            "--target-endpoint", str(tp["endpoint"]), "--out", str(out)]

def _m2u_ports(ff, tp):
    u = urlparse(tp["endpoint"])
    return {"fixed_fixture": (str(ff["host"]), int(ff["port"])), "target_program": (u.hostname, int(u.port))}

def _m2u_normalize(ctx, rep):
    """M2U 验证报告的轮次已按目标地址（NodeId）记录预期值与读值，原样交给共用分析。"""
    out = copy.deepcopy(rep) if isinstance(rep, dict) else {}
    out["report_adapter"] = {"kind": "rounds_keyed_by_target_address"}
    return out

def _port_check_side(msg, target_name, source_name):
    """port_check 失败消息形如 "<端点名> <host>:<port> 未监听"，按端点名区分目标服务程序与固定数据源。"""
    name = str(msg).split(" ", 1)[0]
    return {target_name: "target_program", source_name: "fixed_fixture"}.get(name)

def _m2u_failure_stage(stage, kind, msg):
    """verify_m2u 的失败阶段 → 出错的一方：target_program、fixed_fixture、verification_tool，None 为无法确定。
    Modbus 源连接、源寄存器写入与读回属于固定数据源；OPC UA 连接与目标侧读取中的连接故障属于目标服务程序。"""
    if stage == "port_check":
        return _port_check_side(msg, "opcua_target", "modbus_source")
    if stage == "modbus_connect" or (stage.startswith("round:") and (":write_source" in stage
                                                                     or ":readback_source" in stage)):
        return "fixed_fixture"
    if stage == "opcua_connect" or (kind == "connection_fault" and (":poll_target" in stage
                                                                    or not stage.startswith("round:"))):
        return "target_program"
    if kind == "unexpected":
        return "verification_tool"
    return None

def _u2s_fixture_args(ff):
    return [*_fixture_case_args(), "--endpoint", str(ff["endpoint"])]

def _u2s_verify_args(task_id, ff, tp, out):
    return [*case_args(), "--task", task_id, "--source-endpoint", str(ff["endpoint"]),
            "--s7-host", str(tp["host"]),
            "--s7-port", str(tp["port"]), "--rack", str(tp["rack"]), "--slot", str(tp["slot"]),
            "--db-number", str(tp["db_number"]), "--db-size", str(tp["db_size_bytes"]), "--out", str(out)]

def _u2s_ports(ff, tp):
    u = urlparse(ff["endpoint"])
    return {"fixed_fixture": (u.hostname, int(u.port)), "target_program": (str(tp["host"]), int(tp["port"]))}

def s7_location_bindings(ctx, db_number):
    """任务目标绑定 binding_json → 目标地址的位置映射。

    位置键为 "<数据块>/<字节>" 或 "<数据块>/<字节>.<位>"：同一字节内的两个位是不同位置，
    不会因为字节偏移相同而判为冲突。同时返回按字节偏移的映射（兼容只给偏移的旧报告），
    该映射中一个字节里有多个位目标时记为冲突，不参与点位判断。"""
    by_loc, by_off = {}, {}
    loc_seen, off_seen = {}, {}
    for addr, b in FO.target_bindings(ctx).items():
        try:
            bj = json.loads(b.get("binding_json") or "{}")
            off = int(bj["byte_offset"])
        except (TypeError, ValueError, KeyError, json.JSONDecodeError):
            continue
        if db_number is not None and bj.get("db_number") is not None and bj.get("db_number") != db_number:
            continue
        db = bj.get("db_number", db_number)
        bit = bj.get("bit_offset")
        loc = f"{db}/{off}" if bit is None else f"{db}/{off}.{int(bit)}"
        loc_seen.setdefault(loc, []).append(addr)
        off_seen.setdefault(off, []).append(addr)
    conflicts = {k: sorted(v) for k, v in loc_seen.items() if len(v) > 1}
    by_loc = {k: v[0] for k, v in loc_seen.items() if len(v) == 1}
    by_off = {k: v[0] for k, v in off_seen.items() if len(v) == 1}
    return by_loc, by_off, conflicts

def _u2s_normalize(ctx, rep):
    """verify_u2s 报告按数据块字节偏移记录各轮预期值与读值（expected_by_offset、read_by_offset），这里按任务目标绑定
    binding_json 的数据块号与字节偏移换成目标地址，交给共用分析；数据块大小核对结果（验证客户端对部署参数给出的
    数据块号与字节数的探测）记为该数据块内各目标地址的属性观测。字段缺失或格式不符时照样返回，不抛出。"""
    src = rep if isinstance(rep, dict) else {}
    out = copy.deepcopy(src)
    tp = (((ctx.get("task") or {}).get("simulation_config") or {}).get("target_program") or {})
    db = tp.get("db_number")
    by_loc, by_off, conflicts = s7_location_bindings(ctx, db)
    unmapped, rounds = set(), []
    raw_rounds = src.get("rounds") if isinstance(src.get("rounds"), list) else []
    for r in raw_rounds:
        if not isinstance(r, dict):
            continue
        exp, got = {}, {}
        for field, dst in (("expected_by_location", exp), ("read_by_location", got)):
            vals = r.get(field)
            for k, v in (vals.items() if isinstance(vals, dict) else []):
                if k in by_loc:
                    dst[by_loc[k]] = v
                else:
                    unmapped.add(str(k))
        for field, dst in (("expected_by_offset", exp), ("read_by_offset", got)):
            vals = r.get(field)
            for k, v in (vals.items() if isinstance(vals, dict) else []):
                try:
                    off = int(k)
                except (TypeError, ValueError):
                    unmapped.add(str(k))
                    continue
                if off in by_off:
                    dst[by_off[off]] = v
                else:
                    unmapped.add(str(k))
        outside = r.get("bytes_changed_outside_targets")
        out_bits = r.get("bits_changed_outside_targets")
        rounds.append({"label": r.get("label"), "expected": exp, "last_read": got, "latency_s": r.get("latency_s"),
                       "within_limit": r.get("within_limit"), "node_read_errors": {},
                       "bytes_changed_outside_targets": list(outside) if isinstance(outside, list) else [],
                       "bits_changed_outside_targets": list(out_bits) if isinstance(out_bits, list) else []})
    out["rounds"] = rounds
    checks = out.get("checks") if isinstance(out.get("checks"), dict) else {}
    out["checks"] = checks
    size = checks.get("db_size_matches_config")
    if isinstance(size, dict):
        ev = size.get("evidence") if isinstance(size.get("evidence"), dict) else {}
        checks[S7_SIZE_EVIDENCE_ID] = {
            "passed": size.get("passed"), "generated_by_report_adapter": True, "source_check": "db_size_matches_config",
            "evidence": {addr: {"db_size_verdict": ev.get("verdict"), "passed": size.get("passed")}
                         for addr in (by_loc or by_off).values()}}
    out["report_adapter"] = {"kind": "s7_locations_to_target_bindings", "db_number": db,
                             "location_to_address": dict(sorted(by_loc.items())),
                             "offset_to_address": {str(k): v for k, v in sorted(by_off.items())},
                             "offset_conflicts": conflicts, "unmapped_offsets": sorted(unmapped)}
    return out

S7_SIZE_EVIDENCE_ID = "report_adapter:db_size_matches_config_by_target_address"

def _u2s_failure_stage(stage, kind, msg):
    """verify_u2s 的失败阶段 → 出错的一方。OPC UA 源连接、源命名空间、源节点形态与源端写入属于固定数据源；
    S7 连接属于目标服务程序；数据块探测、哨兵写入、基线读取与目标轮询中，连接故障、数据块不存在或越界属于
    目标服务程序，其余 S7 异常无法归类；验证客户端自身未预期的异常属于验证工具。"""
    if stage == "port_check":
        return _port_check_side(msg, "s7_target", "opcua_source")
    if stage == "s7_connect":
        return "target_program"
    if stage in ("opcua_connect", "source_namespace_resolution", "source_node_shape") \
            or (stage.startswith("round:") and ":write_source" in stage):
        return "fixed_fixture"
    if stage.startswith(("db_size_probe", "neighbor_sentinel_write", "baseline_read")) or ":poll_target" in stage:
        if kind in ("connection_fault", "s7_db_not_available", "s7_out_of_range"):
            return "target_program"
    if kind == "unexpected":
        return "verification_tool"
    return None

DIRECTIONS = {
    # 修改对象的判断不在这里按方向写死，见 failure_ownership（按目标协议的属性规则与运行观测判断）；
    # 这里只放各方向固定装置与验证客户端的接口适配：启动参数、端口、验证报告格式、失败阶段的含义与观测说明
    "M2U": {"fixture_script": "modbus_fixed_source.py", "verify_script": "verify_m2u.py",
            "fixture_args": _m2u_fixture_args, "verify_args": _m2u_verify_args, "ports": _m2u_ports,
            "normalize_report": _m2u_normalize, "failure_stage": _m2u_failure_stage,
            "mismatch_keys": ("mismatched_nodes", "node"),
            "round_note": "验证客户端经 Modbus 写入本轮源寄存器并读回确认后轮询目标节点，"
                          "超过时限仍不一致的节点（只列本轮不一致的节点）"},
    "U2S": {"fixture_script": "opcua_fixed_source.py", "verify_script": "verify_u2s.py",
            "fixture_args": _u2s_fixture_args, "verify_args": _u2s_verify_args, "ports": _u2s_ports,
            "normalize_report": _u2s_normalize, "failure_stage": _u2s_failure_stage,
            "mismatch_keys": ("mismatched_addresses", "address"),
            "round_note": "验证客户端经 OPC UA 写入本轮源节点后，按目标对象的数据块字节偏移轮询并解码目标值，"
                          "超过时限仍不一致的目标地址（只列本轮不一致的地址）"},
}

FIXTURE_READY_TIMEOUT_S = 60      # 固定数据源监听端口的等待上限（asyncua 服务端初始化需要数秒）

FIXTURE_EVENT_TIMEOUT_S = 10      # 端口监听后等待固定数据源打印 serving 行的上限

VERIFY_EXIT = {0: "passed", 1: "failed", 2: "not_ready", 3: "error"}

def tail(path, n):
    try:
        lines = Path(path).read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return []
    return lines[-n:]

def json_events(path):
    evs = []
    for ln in tail(path, 400):
        ln = ln.strip()
        if ln.startswith("{") and '"event"' in ln:
            try:
                evs.append(json.loads(ln))
            except json.JSONDecodeError:
                pass
    return evs

def wait_until(pred, timeout, step=0.2):
    end = time.time() + timeout
    while time.time() < end:
        if pred():
            return True
        time.sleep(step)
    return pred()

def _same_config_value(key, a, b):
    if key == "endpoint":
        ua_, ub = urlparse(str(a)), urlparse(str(b))
        return (ua_.scheme, ua_.hostname, ua_.port) == (ub.scheme, ub.hostname, ub.port)
    return str(a) == str(b)

FIXTURE_EVENT_CONFIG_KEYS = ("endpoint", "namespace_uri", "host", "port", "unit_id")

def fixture_serving_check(ctx, log_path, timeout=None):
    """等待固定数据源的 serving 行，与任务上下文核对：
    - 该行列出了地址（node_ids 或 addresses）时，任务全部源绑定地址都要在其中；没有列出地址（例如只声明寄存器范围）只记录；
    - 该行给出的端点（按协议、主机与端口比较）、命名空间 URI、主机、端口、单元号与上下文固定装置配置中的同名项一致。"""
    wait_until(lambda: any(e.get("event") == "serving" for e in json_events(log_path)),
               FIXTURE_EVENT_TIMEOUT_S if timeout is None else timeout)
    events = [e for e in json_events(log_path) if e.get("event") == "serving"]
    wanted = sorted({b["address"] for b in GS.side_bindings(ctx, "source") if b.get("address")})
    ff = ((ctx.get("task") or {}).get("simulation_config") or {}).get("fixed_fixture") or {}
    listed, mismatches, compared = None, [], []
    for e in events:
        for key in ("node_ids", "addresses"):
            if isinstance(e.get(key), list):
                listed = sorted(set(listed or []) | {str(x) for x in e[key]})
        for key in FIXTURE_EVENT_CONFIG_KEYS:
            if key in e and key in ff:
                compared.append(key)
                if not _same_config_value(key, e[key], ff[key]):
                    mismatches.append({"key": key, "serving": e[key], "context": ff[key]})
    missing = [] if listed is None else [x for x in wanted if x not in listed]
    return {"events": events, "source_addresses": wanted, "listed_addresses": listed,
            "missing_source_addresses": missing, "config_keys_compared": sorted(set(compared)),
            "config_mismatches": mismatches, "passed": not missing and not mismatches,
            "note": None if listed is not None else ("serving 行没有列出地址，只核对端口监听" if events
                                                     else "未取得 serving 行，只核对端口监听")}

#!/usr/bin/env python3
"""锌冶炼案例 M2U 独立验证客户端（测试工具，不是 Agent 生成程序，不进图谱）。

被测对象：Agent 生成的转换器与 OPC UA 目标服务程序，二者须已由操作者启动；
固定 Modbus 数据源须已按 modbus_fixed_source.py 启动。
本工具以测试端身份：
  1. 经标准 Modbus 写入固定数据源的保持寄存器（含设定值寄存器隔离值），并读回确认；
  2. 以独立 OPC UA 客户端连接目标服务程序，按命名空间 URI 解析实际索引后读取目标节点；
  3. 依据 verification_cases.json 核对类型、点位对应、数值、数组长度与顺序、更新时限和设定值隔离。
全部判定基于本客户端的实际读值。任一阶段出现连接中断、读取失败或写入失败时，报告记录失败阶段、
错误信息与已有观测，状态为 error；必检项没有全部执行并通过时不会判为通过。
限值与 proposed 处理策略不作为必检项。
用法：python3 verify_m2u.py --task M2U-A|M2U-B [--out report.json] [--cycle-ms 1000]
      场景模式（可选，新增）：再加 --scenario <场景数据.json>，逐次写入场景源值并核对（见 scenario_common）；
      不加该选项时行为与判定和原来完全相同。
退出码：0 全部必检项通过；1 有必检项未通过；2 被测端未就绪；3 验证过程出错。
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import re
import sys
import time
import traceback
from urllib.parse import urlparse

from zinc_common import (CASES, StageError, case_config, emit, exc_text, f32, finalize_report,
                         is_connection_error, load_json, port_listening, real_to_words_abcd, sim_config)

POLL_S = 0.1
FLOAT_DATATYPE_I = 10


def split_nsu(addr):
    m = re.match(r"^nsu=([^;]+);(.+)$", addr)
    if not m:
        raise ValueError(f"不是 nsu 地址：{addr}")
    return m.group(1), m.group(2)


def round_writes(tc, rnd):
    """把本轮源值与隔离值展开为 [(PDU地址, [高字, 低字], 点位, 值)]。"""
    ids = {p["id"]: p for p in tc.get("points", [])}
    for e in (tc.get("array_target") or {}).get("elements", []):
        ids[e["id"]] = e
    for e in tc.get("isolation_registers", []):
        ids[e["id"]] = e
    return [(ids[pid]["pdu"], real_to_words_abcd(val), pid, val)
            for pid, val in list(rnd["source"].items()) + list(rnd.get("isolation", {}).items())]


def mb_call(stage, fn, *args, **kw):
    """Modbus 读写：异常或错误响应一律抛出 StageError。"""
    try:
        r = fn(*args, **kw)
    except Exception as e:  # noqa: BLE001
        raise StageError(stage, "connection_fault" if is_connection_error(e) else "modbus_exception", exc_text(e))
    if r is None or r.isError():
        raise StageError(stage, "modbus_error_response", str(r)[:300])
    return r


def _as_list(v):
    return v if isinstance(v, list) else [v]


def _same(got, exp):
    if isinstance(exp, list):
        return isinstance(got, list) and len(got) == len(exp) and all(
            isinstance(g, float) and g == f32(e) for g, e in zip(got, exp))
    return isinstance(got, float) and got == f32(exp)


async def verify_m2u(task, cases, src_host, src_port, unit_id, target_url, cycle_ms, max_cycles, margin_ms,
                     log=print):
    from asyncua import Client, ua
    from pymodbus.client import ModbusTcpClient
    tc = cases["tasks"][task]
    required = list(tc["checks"]) + ["namespace_resolution"]
    rep = {"kind": "zinc_m2u_verification", "task": task, "not_agent_generated_tool": True,
           "source": f"{src_host}:{src_port}", "target": target_url, "cycle_ms": cycle_ms,
           "max_cycles": max_cycles, "stage": "init", "checks": {}, "rounds": [], "observations": {},
           "status": None}
    mb, cl = None, None

    def stage(name):
        rep["stage"] = name

    try:
        stage("port_check")
        tu = urlparse(target_url)
        for name, host, port in (("modbus_source", src_host, src_port), ("opcua_target", tu.hostname, tu.port)):
            if not port_listening(port, host):
                rep["status"] = "not_ready"
                rep["failure"] = {"stage": "port_check", "kind": "not_listening", "message": f"{name} {host}:{port} 未监听"}
                return finalize_report(rep, required)
        stage("modbus_connect")
        mb = ModbusTcpClient(src_host, port=src_port)
        if not mb.connect():
            rep["status"] = "not_ready"
            rep["failure"] = {"stage": "modbus_connect", "kind": "connection_fault", "message": "Modbus 源连接失败"}
            return finalize_report(rep, required)
        stage("opcua_connect")
        cl = Client(target_url, timeout=4)
        try:
            await cl.connect()
        except Exception as e:  # noqa: BLE001
            cl = None
            rep["status"] = "not_ready"
            rep["failure"] = {"stage": "opcua_connect", "kind": "connection_fault", "message": exc_text(e)}
            return finalize_report(rep, required)

        targets = ([p["target_node"] for p in tc["points"]] if "points" in tc
                   else [tc["array_target"]["target_node"]])
        stage("namespace_resolution")
        idx, ns_err = {}, {}
        for u in sorted({split_nsu(t)[0] for t in targets}):
            try:
                idx[u] = await cl.get_namespace_index(u)
            except Exception as e:  # noqa: BLE001
                if is_connection_error(e):
                    raise StageError(rep["stage"], "connection_fault", exc_text(e))
                ns_err[u] = exc_text(e)
        rep["checks"]["namespace_resolution"] = {"passed": not ns_err, "evidence": idx or ns_err}
        if ns_err:
            rep["failure"] = {"stage": rep["stage"], "kind": "target_namespace_missing", "message": ns_err}
            rep["not_executed_reason"] = "目标服务程序未注册任务要求的命名空间 URI，后续检查无法执行"
            return finalize_report(rep, required)
        nodes = {t: cl.get_node(f"ns={idx[split_nsu(t)[0]]};{split_nsu(t)[1]}") for t in targets}

        stage("target_type_check")
        type_ev, type_ok = {}, True
        for t, n in nodes.items():
            try:
                dv = await n.read_data_value()
                vr = await n.read_value_rank()
                dims = await n.read_array_dimensions()
                dt = await n.read_data_type()
            except Exception as e:  # noqa: BLE001
                if is_connection_error(e):
                    raise StageError(rep["stage"], "connection_fault", f"{t}: {exc_text(e)}")
                type_ev[t] = {"read_error": exc_text(e), "passed": False}
                type_ok = False
                continue
            ev = {"variant_type": dv.Value.VariantType.name, "value_rank": vr, "array_dimensions": dims,
                  "data_type_nodeid": dt.to_string()}
            is_float = dt == ua.NodeId(FLOAT_DATATYPE_I, 0) and ev["variant_type"] == "Float"
            if "points" in tc:
                ok = is_float and vr == -1
            else:
                ok = is_float and vr == 1 and list(dims or []) == [tc["array_target"]["array_length"]]
            ev["passed"] = ok
            type_ok &= ok
            type_ev[t] = ev
        rep["checks"][f"{task}-C2"] = {"passed": type_ok, "evidence": type_ev}

        deadline_s = (max_cycles * cycle_ms + margin_ms) / 1000.0
        limit_s = (max_cycles * cycle_ms) / 1000.0 + 2 * POLL_S
        all_rounds_ok, iso_ok, len_ok = True, True, True
        for rnd in tc["rounds"]:
            entry = {"label": rnd["label"], "expected": rnd["expected"]}
            rep["rounds"].append(entry)
            writes = round_writes(tc, rnd)
            stage(f"round:{rnd['label']}:write_source")
            for pdu, words, pid, _ in writes:
                mb_call(f"{rep['stage']}:{pid}", mb.write_registers, pdu, words, slave=unit_id)
            stage(f"round:{rnd['label']}:readback_source")
            back = {}
            for pdu, words, pid, _ in writes:
                rr = mb_call(f"{rep['stage']}:{pid}", mb.read_holding_registers, pdu, 2, slave=unit_id)
                back[pid] = list(rr.registers) == words
            entry["source_readback_ok"] = back
            if not all(back.values()):
                raise StageError(rep["stage"], "fixture_readback_mismatch", json.dumps(back, ensure_ascii=False))
            stage(f"round:{rnd['label']}:poll_target")
            t0 = time.monotonic()
            last, matched_at, node_errors = {}, None, {}
            while time.monotonic() - t0 <= deadline_s:
                for t, n in nodes.items():
                    try:
                        last[t] = await n.read_value()
                    except Exception as e:  # noqa: BLE001
                        if is_connection_error(e):
                            entry["last_read"] = last
                            raise StageError(rep["stage"], "connection_fault", f"{t}: {exc_text(e)}")
                        last[t] = f"read_error:{type(e).__name__}"
                        node_errors[t] = exc_text(e)
                entry["last_read"] = dict(last)
                if all(_same(last.get(t), rnd["expected"][t]) for t in rnd["expected"]):
                    matched_at = time.monotonic() - t0
                    break
                await asyncio.sleep(POLL_S)
            iso_vals = [f32(v) for v in rnd.get("isolation", {}).values()]
            seen = [x for t in last for x in _as_list(last[t])]
            leak = sorted({v for v in iso_vals if any(isinstance(x, float) and x == v for x in seen)})
            if "array_target" in tc:
                L = tc["array_target"]["array_length"]
                lens = {t: (len(v) if isinstance(v, list) else None) for t, v in last.items()}
                len_ok &= all(x == L for x in lens.values())
                entry["array_lengths"] = lens
            r_ok = matched_at is not None and matched_at <= limit_s
            all_rounds_ok &= r_ok
            iso_ok &= not leak
            entry.update({"latency_s": None if matched_at is None else round(matched_at, 3), "within_limit": r_ok,
                          "isolation_values_found": leak, "node_read_errors": node_errors})
            log(json.dumps({"round": rnd["label"], "within_limit": r_ok, "latency_s": entry["latency_s"]},
                           ensure_ascii=False))

        stage("judge")
        values_ok = bool(rep["rounds"]) and all(r.get("latency_s") is not None for r in rep["rounds"])
        lat = [(r["label"], r.get("latency_s")) for r in rep["rounds"]]
        iso_ev = [(r["label"], r.get("isolation_values_found")) for r in rep["rounds"]]
        if task == "M2U-A":
            rep["checks"]["M2U-A-C1"] = {"passed": values_ok, "evidence": "按 PDU=D编号-1、每个 REAL 两个寄存器写入源端, 目标得到对应值"}
            rep["checks"]["M2U-A-C3"] = {"passed": values_ok, "evidence": "三个源点位每轮取互不相同的值, 各节点逐一精确相等"}
            rep["checks"]["M2U-A-C4"] = {"passed": values_ok, "evidence": "按 float32 往返值精确比较"}
            rep["checks"]["M2U-A-C5"] = {"passed": all_rounds_ok, "evidence": lat}
            rep["checks"]["M2U-A-C6"] = {"passed": iso_ok, "evidence": iso_ev}
        else:
            rep["checks"]["M2U-B-C1"] = {"passed": values_ok, "evidence": "三个源点位按 PDU=D编号-1 与 ABCD 字序写入源端, 数组得到对应值"}
            rep["checks"]["M2U-B-C3"] = {"passed": len_ok and type_ok, "evidence": "每轮读到的数组长度与 ArrayDimensions"}
            rep["checks"]["M2U-B-C4"] = {"passed": values_ok, "evidence": "下标 0 1 2 依次与各自源值精确相等"}
            rep["checks"]["M2U-B-C5"] = {"passed": values_ok, "evidence": "按 float32 往返值精确比较"}
            rep["checks"]["M2U-B-C6"] = {"passed": all_rounds_ok, "evidence": lat}
            rep["checks"]["M2U-B-C7"] = {"passed": iso_ok, "evidence": iso_ev}
        rep["not_checked"] = tc.get("not_checked", [])
        stage("done")
    except StageError as e:
        rep["status"] = "error"
        rep["failure"] = {"stage": e.stage, "kind": e.kind, "message": e.message}
    except Exception as e:  # noqa: BLE001
        rep["status"] = "error"
        rep["failure"] = {"stage": rep["stage"], "kind": "unexpected", "message": exc_text(e),
                          "traceback_tail": traceback.format_exc().splitlines()[-4:]}
    finally:
        closing = []
        if cl is not None:
            try:
                await cl.disconnect()
            except Exception as e:  # noqa: BLE001
                closing.append(f"opcua_disconnect: {exc_text(e)}")
        if mb is not None:
            try:
                mb.close()
            except Exception as e:  # noqa: BLE001
                closing.append(f"modbus_close: {exc_text(e)}")
        if closing:
            rep["closing_errors"] = closing
    return finalize_report(rep, required)


# ── 场景模式（--scenario，新增）：原有 verify_m2u() 与判定不变 ─────────────────────────────
async def verify_m2u_scenario(task, cases, scen, src_host, src_port, unit_id, target_url, cycle_ms, max_cycles,
                              margin_ms, log=print):
    """按场景数据逐次写入固定 Modbus 数据源并核对 OPC UA 目标。每次更新的判定规则见 scenario_common 模块说明；
    源点位到目标节点（及数组下标）的映射、寄存器地址与字序只取自验证用例，预期值由读回的实际源值换算为 Float32。"""
    from asyncua import Client
    from pymodbus.client import ModbusTcpClient
    from zinc_common import words_abcd_to_real
    import scenario_common as SC
    tc = cases["tasks"][task]
    deadline_s = (max_cycles * cycle_ms + margin_ms) / 1000.0
    limit_s = (max_cycles * cycle_ms) / 1000.0 + 2 * POLL_S
    rep = SC.new_report("zinc_m2u_scenario_verification", task, scen, source=f"{src_host}:{src_port}",
                        target=target_url, cycle_ms=cycle_ms, max_cycles=max_cycles, margin_ms=margin_ms,
                        limit_s=round(limit_s, 3), deadline_s=round(deadline_s, 3))
    if "points" in tc:
        mapping = {p["id"]: {"pdu": p["pdu"], "target": p["target_node"], "index": None} for p in tc["points"]}
        targets, length = [p["target_node"] for p in tc["points"]], None
    else:
        at = tc["array_target"]
        mapping = {e["id"]: {"pdu": e["pdu"], "target": at["target_node"], "index": e["index"]} for e in at["elements"]}
        targets, length = [at["target_node"]], at["array_length"]
    iso_pdu = {e["id"]: e["pdu"] for e in tc.get("isolation_registers", [])}
    iso_vals = {pid: float(v) for pid, v in (scen.get("isolation") or {}).items()}
    required = SC.required_checks(["namespace_resolution", "scenario_setpoint_isolation"])
    rep["mapping"] = {"source_to_target": mapping, "isolation_registers": {pid: iso_pdu.get(pid) for pid in iso_vals},
                      "basis": "verification_cases.json 中本任务的 points / array_target 与 isolation_registers"}
    probs = SC.check_keys(scen, mapping, iso_pdu) + SC.timing_problems(float(scen["refresh_s"]), deadline_s)
    if probs:
        rep["status"] = "error"
        rep["failure"] = {"stage": "scenario_load", "kind": "scenario_mismatch", "message": probs}
        return finalize_report(rep, required)
    planned = len(scen["rounds"])
    mb, cl, nodes = None, None, {}

    def stage(name):
        rep["stage"] = name

    def expected_of(src):
        if length is None:
            return {mapping[pid]["target"]: f32(v) for pid, v in src.items()}
        arr = [None] * length
        for pid, v in src.items():
            arr[mapping[pid]["index"]] = f32(v)
        return {targets[0]: arr}

    def item(values, t, i):
        g = values.get(t)
        if i is None:
            return g
        return g[i] if isinstance(g, list) and i < len(g) else None

    def matches(got, exp):
        for t, e in exp.items():
            g = got.get(t)
            if isinstance(e, list):
                if not (isinstance(g, list) and len(g) == len(e)
                        and all(isinstance(x, float) and x == y for x, y in zip(g, e))):
                    return False
            elif not (isinstance(g, float) and g == e):
                return False
        return True

    def iso_hits(got):
        vals = {f32(v) for v in iso_vals.values()}
        return [{"target": t, "value": x} for t, g in got.items() for x in _as_list(g)
                if isinstance(x, float) and x in vals]

    async def read_targets():
        got = {}
        for t, n in nodes.items():
            try:
                got[t] = await n.read_value()
            except Exception as e:  # noqa: BLE001
                if is_connection_error(e):
                    raise StageError(rep["stage"], "connection_fault", f"{t}: {exc_text(e)}")
                got[t] = f"read_error:{type(e).__name__}"
        return got

    async def timed_read(since):
        """读一次目标，返回读值与读取开始、完成时刻（相对 since，即本次写入完成）。"""
        a = time.monotonic() - since
        got = await read_targets()
        return got, round(a, 3), round(time.monotonic() - since, 3)

    def violations(got, el, exp, keep):
        return ([{"t_s": el, "target": t, "index": i, "read": item(got, t, i), "expected": item(exp, t, i)}
                 for t, i in keep if item(got, t, i) != item(exp, t, i)],
                [{"t_s": el, **h} for h in iso_hits(got)])

    try:
        stage("port_check")
        tu = urlparse(target_url)
        for name, host, port in (("modbus_source", src_host, src_port), ("opcua_target", tu.hostname, tu.port)):
            if not port_listening(port, host):
                rep["status"] = "not_ready"
                rep["failure"] = {"stage": "port_check", "kind": "not_listening", "message": f"{name} {host}:{port} 未监听"}
                return finalize_report(SC.summarize(rep, planned), required)
        stage("modbus_connect")
        mb = ModbusTcpClient(src_host, port=src_port)
        if not mb.connect():
            rep["status"] = "not_ready"
            rep["failure"] = {"stage": "modbus_connect", "kind": "connection_fault", "message": "Modbus 源连接失败"}
            return finalize_report(SC.summarize(rep, planned), required)
        stage("opcua_connect")
        cl = Client(target_url, timeout=4)
        try:
            await cl.connect()
        except Exception as e:  # noqa: BLE001
            cl = None
            rep["status"] = "not_ready"
            rep["failure"] = {"stage": "opcua_connect", "kind": "connection_fault", "message": exc_text(e)}
            return finalize_report(SC.summarize(rep, planned), required)
        stage("namespace_resolution")
        idx, ns_err = {}, {}
        for u in sorted({split_nsu(t)[0] for t in targets}):
            try:
                idx[u] = await cl.get_namespace_index(u)
            except Exception as e:  # noqa: BLE001
                if is_connection_error(e):
                    raise StageError(rep["stage"], "connection_fault", exc_text(e))
                ns_err[u] = exc_text(e)
        rep["checks"]["namespace_resolution"] = {"passed": not ns_err, "evidence": idx or ns_err}
        if ns_err:
            rep["failure"] = {"stage": rep["stage"], "kind": "target_namespace_missing", "message": ns_err}
            return finalize_report(SC.summarize(rep, planned), required)
        nodes = {t: cl.get_node(f"ns={idx[split_nsu(t)[0]]};{split_nsu(t)[1]}") for t in targets}
        stage("source_read_before_scenario")
        prev = {}
        for pid, m in mapping.items():
            rr = mb_call(f"{rep['stage']}:{pid}", mb.read_holding_registers, m["pdu"], 2, slave=unit_id)
            prev[pid] = words_abcd_to_real(*list(rr.registers))
        rep["observations"]["source_before_scenario"] = prev
        rep["observations"]["targets_before_scenario"] = await read_targets()
        refresh = float(scen["refresh_s"])
        final_hold_s = SC.last_hold_s(scen)
        last_k = scen["rounds"][-1]["k"]
        t0 = time.monotonic() + 0.2
        rep["observations"]["scenario_t0_utc"] = SC.utc_now()
        for row in scen["rounds"]:
            k = row["k"]
            planned_at = t0 + float(row["t_s"])
            now = time.monotonic()
            if now < planned_at:
                await asyncio.sleep(planned_at - now)
            r = {"k": k, "segment": row.get("segment"), "planned_offset_s": float(row["t_s"]), "completed": False}
            if k == last_k:
                r["final_hold_required"] = True
            rep["rounds"].append(r)
            r["schedule_slip_s"] = round(time.monotonic() - planned_at, 3)
            stage(f"scenario:{k}:write_source")
            values = {pid: float(v) for pid, v in row["values"].items()}
            writes = ([(mapping[pid]["pdu"], pid, v) for pid, v in values.items()]
                      + [(iso_pdu[pid], pid, v) for pid, v in iso_vals.items()])
            for pdu, pid, v in writes:
                mb_call(f"{rep['stage']}:{pid}", mb.write_registers, pdu, real_to_words_abcd(v), slave=unit_id)
            stage(f"scenario:{k}:readback_source")
            actual, confirmed = {}, True
            for pdu, pid, v in writes:
                rr = mb_call(f"{rep['stage']}:{pid}", mb.read_holding_registers, pdu, 2, slave=unit_id)
                words = list(rr.registers)
                actual[pid] = words_abcd_to_real(*words)
                confirmed &= words == real_to_words_abcd(v)
            write_done = time.monotonic()
            src_now = {pid: actual[pid] for pid in mapping}
            r.update({"write_done_offset_s": round(write_done - t0, 3), "write_done_utc": SC.utc_now(),
                      "write_confirmed": confirmed, "source_written": values, "source_actual": src_now,
                      "isolation_actual": {pid: actual[pid] for pid in iso_vals}})
            if not confirmed:
                raise StageError(rep["stage"], "fixture_readback_mismatch", json.dumps(actual, ensure_ascii=False))
            changed = sorted(pid for pid in mapping if src_now[pid] != prev[pid])
            exp = expected_of(src_now)
            keep = [(mapping[pid]["target"], mapping[pid]["index"]) for pid in mapping if pid not in changed]
            r.update({"kind": "change" if changed else "hold", "changed_sources": changed, "expected": exp})
            stage(f"scenario:{k}:poll_target")
            matched_at, got, unchanged_viol, iso_viol, reads = None, {}, [], [], 0
            while True:
                got = await read_targets()
                reads += 1
                el = time.monotonic() - write_done
                if reads == 1:
                    r["first_read"] = got
                unchanged_viol += [{"t_s": round(el, 3), "target": t, "index": i, "read": item(got, t, i),
                                    "expected": item(exp, t, i)} for t, i in keep if item(got, t, i) != item(exp, t, i)]
                iso_viol += [{"t_s": round(el, 3), **h} for h in iso_hits(got)]
                if matches(got, exp):
                    matched_at = el
                    break
                if el >= deadline_s:
                    break
                await asyncio.sleep(POLL_S)
            r.update({"matched_at_s": None if matched_at is None else round(matched_at, 3), "poll_reads": reads,
                      "last_poll_read": got, "within_limit": matched_at is not None and matched_at <= limit_s,
                      "latency_s": (round(matched_at, 3) if (changed and matched_at is not None) else None)})
            # 保持检查：下一次计划写入前 HOLD_CHECK_LEAD_S 读回（按写入完成计约为刷新间隔减 0.3 s）
            await SC.sleep_until(t0 + float(row["t_s"]) + refresh - SC.HOLD_CHECK_LEAD_S)
            stage(f"scenario:{k}:hold_check")
            got, a, b = await timed_read(write_done)
            u, iv = violations(got, b, exp, keep)
            unchanged_viol += u
            iso_viol += iv
            r.update({"hold_read": got, "hold_check_offset_s": round(time.monotonic() - t0, 3),
                      "hold_read_start_after_write_s": a, "hold_read_done_after_write_s": b,
                      "hold_ok": matches(got, exp)})
            if k == last_k:
                # 最后一组值之后没有下一次写入：写入完成满保持时长后再读回一次
                await SC.sleep_until(write_done + final_hold_s)
                stage(f"scenario:{k}:final_hold_check")
                got, a, b = await timed_read(write_done)
                u, iv = violations(got, b, exp, keep)
                unchanged_viol += u
                iso_viol += iv
                r.update({"final_hold_read": got, "final_hold_offset_s": round(time.monotonic() - t0, 3),
                          "final_hold_read_start_after_write_s": a, "final_hold_read_done_after_write_s": b,
                          "final_hold_ok": matches(got, exp)})
            r.update({"unchanged_violations": unchanged_viol[:10], "isolation_violations": iso_viol[:10],
                      "completed": True})
            log(json.dumps({"scenario_round": k, "kind": r["kind"], "latency_s": r["latency_s"],
                            "within_limit": r["within_limit"], "hold_ok": r["hold_ok"],
                            **({"final_hold_ok": r.get("final_hold_ok")} if k == last_k else {})},
                           ensure_ascii=False))
            prev = src_now
        stage("done")
    except StageError as e:
        rep["status"] = "error"
        rep["failure"] = {"stage": e.stage, "kind": e.kind, "message": e.message}
        if rep["rounds"] and not rep["rounds"][-1].get("completed"):
            rep["rounds"][-1]["error"] = f"{e.stage}: {e.kind}"
    except Exception as e:  # noqa: BLE001
        rep["status"] = "error"
        rep["failure"] = {"stage": rep["stage"], "kind": "unexpected", "message": exc_text(e),
                          "traceback_tail": traceback.format_exc().splitlines()[-4:]}
        if rep["rounds"] and not rep["rounds"][-1].get("completed"):
            rep["rounds"][-1]["error"] = f"{rep['stage']}: unexpected"
    finally:
        closing = []
        if cl is not None:
            try:
                await cl.disconnect()
            except Exception as e:  # noqa: BLE001
                closing.append(f"opcua_disconnect: {exc_text(e)}")
        if mb is not None:
            try:
                mb.close()
            except Exception as e:  # noqa: BLE001
                closing.append(f"modbus_close: {exc_text(e)}")
        if closing:
            rep["closing_errors"] = closing
    SC.summarize(rep, planned)
    done_all = rep["summary"]["rounds_completed"] == planned
    rep["checks"]["scenario_setpoint_isolation"] = {
        "passed": done_all and not any(r.get("isolation_violations") for r in rep["rounds"]),
        "evidence": {"isolation_constants": iso_vals}}
    return finalize_report(rep, required)


def scenario_main(a, cases):
    """--scenario 入口：读取并校验场景文件后运行场景模式，报告格式与退出码约定同原入口。"""
    import scenario_common as SC
    scen, probs = SC.load_scenario(a.scenario)
    if probs or scen.get("task") != a.task:
        rep = {"kind": "zinc_m2u_scenario_verification", "task": a.task, "mode": "scenario", "status": "error",
               "checks": {}, "failure": {"stage": "scenario_load", "kind": "scenario_invalid",
                                         "message": probs or [f"场景文件属于任务 {scen.get('task')}，不是 {a.task}"]}}
    else:
        try:
            rep = asyncio.run(verify_m2u_scenario(a.task, cases, scen, a.source_host, a.source_port, a.unit_id,
                                                  a.target_endpoint, a.cycle_ms, a.max_cycles, a.margin_ms))
        except BaseException as e:  # noqa: BLE001
            rep = {"kind": "zinc_m2u_scenario_verification", "task": a.task, "mode": "scenario", "status": "error",
                   "checks": {}, "failure": {"stage": "asyncio_run", "kind": "unexpected", "message": exc_text(e)}}
    txt = json.dumps(rep, ensure_ascii=False, indent=1, default=str)
    if a.out:
        open(a.out, "w", encoding="utf-8").write(txt + "\n")
    else:
        print(txt)
    emit({"verdict": rep["status"], "task": a.task, "mode": "scenario", "summary": rep.get("summary"),
          "failed_checks": rep.get("failed_checks"), "missing_checks": rep.get("missing_checks"),
          "failure": rep.get("failure")})
    return EXIT.get(rep["status"], 3)


EXIT = {"passed": 0, "failed": 1, "not_ready": 2, "error": 3}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--case", default=None, help="案例名或 case.json 路径，默认原案例")
    ap.add_argument("--requirements", default=None, help="显式指定需求文件")
    ap.add_argument("--cases-file", default=None, help="显式指定验证用例文件")
    ap.add_argument("--task", required=True, choices=["M2U-A", "M2U-B"])
    ap.add_argument("--source-host", default=None)
    ap.add_argument("--source-port", type=int, default=0)
    ap.add_argument("--unit-id", type=int, default=0)
    ap.add_argument("--target-endpoint", default=None)
    ap.add_argument("--cycle-ms", type=int, default=0)
    ap.add_argument("--max-cycles", type=int, default=0)
    ap.add_argument("--margin-ms", type=int, default=0)
    ap.add_argument("--out", default="")
    ap.add_argument("--scenario", default="", help="可选：场景数据文件；给出时改为逐次场景验证，不给时行为与判定不变")
    a = ap.parse_args()
    cfg = case_config(a.case, requirements=a.requirements, verification_cases=a.cases_file)
    src_key = ((cfg.get("fixed_sources") or {}).get("modbus") or {}).get("config_key", "modbus_source")
    tgt_key = (cfg.get("target_config_keys") or {}).get("M2U", "opcua_m2u_target")
    ms, ut = sim_config(src_key, cfg["requirements"]), sim_config(tgt_key, cfg["requirements"])
    cases = load_json(cfg["verification_cases"])
    a.source_host = a.source_host or ms["host"]
    a.source_port = a.source_port or ms["port"]
    a.unit_id = a.unit_id or ms["unit_id"]
    a.target_endpoint = a.target_endpoint or ut["endpoint"]
    a.cycle_ms = a.cycle_ms or cases["timing"]["cycle_ms"]
    a.max_cycles = a.max_cycles or cases["timing"]["max_cycles"]
    a.margin_ms = a.margin_ms or cases["timing"]["margin_ms"]
    if a.scenario:
        logging.basicConfig(level=logging.WARNING)
        logging.getLogger("asyncua").setLevel(logging.ERROR)
        return scenario_main(a, cases)
    logging.basicConfig(level=logging.WARNING)
    logging.getLogger("asyncua").setLevel(logging.ERROR)
    eff = {"case_id": cfg["case_id"], "case_config": cfg["case_config_path"],
           "requirements": cfg["requirements"], "cases_file": cfg["verification_cases"],
           "source_config_key": src_key, "target_config_key": tgt_key,
           "source": {k: ms.get(k) for k in ("host", "port", "unit_id", "read_function_code",
                                             "coil_function_code", "holding_register_capacity",
                                             "coil_capacity") if k in ms},
           "target": {k: ut.get(k) for k in ("endpoint", "namespace_uri") if k in ut}}
    if cases.get("schema") == "v2":
        from verify_expanded import verify_m2u_v2
        run_one = lambda: verify_m2u_v2(a.task, cases, a.source_host, a.source_port, a.unit_id,   # noqa: E731
                                        a.target_endpoint, a.cycle_ms, a.max_cycles, a.margin_ms,
                                        effective_config=eff)
    else:
        run_one = lambda: verify_m2u(a.task, cases, a.source_host, a.source_port, a.unit_id,      # noqa: E731
                                     a.target_endpoint, a.cycle_ms, a.max_cycles, a.margin_ms)
    try:
        rep = asyncio.run(run_one())
    except BaseException as e:  # noqa: BLE001
        rep = {"kind": "zinc_m2u_verification", "task": a.task, "status": "error", "checks": {},
               "failure": {"stage": "asyncio_run", "kind": "unexpected", "message": exc_text(e)}}
    txt = json.dumps(rep, ensure_ascii=False, indent=1, default=str)
    if a.out:
        open(a.out, "w", encoding="utf-8").write(txt + "\n")
    else:
        print(txt)
    emit({"verdict": rep["status"], "task": a.task, "failed_checks": rep.get("failed_checks"),
          "missing_checks": rep.get("missing_checks"), "failure": rep.get("failure")})
    return EXIT.get(rep["status"], 3)


if __name__ == "__main__":
    sys.exit(main())

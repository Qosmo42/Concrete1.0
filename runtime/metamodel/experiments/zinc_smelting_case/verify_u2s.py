#!/usr/bin/env python3
"""锌冶炼案例 U2S 独立验证客户端（测试工具，不是 Agent 生成程序，不进图谱）。

被测对象：Agent 生成的转换器与 S7 目标服务程序，二者须已由操作者启动；
固定 OPC UA 数据源须已按 opcua_fixed_source.py 启动。
本工具以测试端身份：
  1. 以 OPC UA 客户端按命名空间 URI 解析索引，向固定数据源写入设定值（标量或数组整体）；
  2. 以独立 S7 客户端核对数据块大小与配置一致：最后一个字节可读，紧随其后的字节被正常越界拒绝，
     且拒绝后连接仍可用；连接故障、数据块不存在或无法归类的异常都不算大小正确；
  3. 写入前在邻近地址放置哨兵值，每轮比较整块 DB，只允许目标偏移范围内的字节发生变化；
  4. 依据 verification_cases.json 核对地址、类型、点位对应、数值、元素顺序、更新时限与邻近地址不变。
任一阶段出现连接中断、读取失败或写入失败时，报告记录失败阶段、错误信息与已有观测，状态为 error；
必检项没有全部执行并通过时不会判为通过。限值与 proposed 处理策略不作为必检项。
用法：python3 verify_u2s.py --task U2S-A|U2S-B [--out report.json] [--probe-proposed]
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
import struct
import sys
import time
import traceback
from urllib.parse import urlparse

from zinc_common import (CASES, StageError, case_config, classify_s7_error, emit, exc_text, f32, finalize_report,
                         is_connection_error, load_json, port_listening, sim_config)

POLL_S = 0.1


def split_nsu(addr):
    m = re.match(r"^nsu=([^;]+);(.+)$", addr)
    if not m:
        raise ValueError(f"不是 nsu 地址：{addr}")
    return m.group(1), m.group(2)


def be_real(buf, off):
    return struct.unpack(">f", bytes(buf[off:off + 4]))[0]


def s7_call(rep, stage, client, fn, *args):
    """S7 读写：异常按类型归类后抛出 StageError，交由外层记录。"""
    try:
        return fn(*args)
    except Exception as e:  # noqa: BLE001
        kind = classify_s7_error(e, client)
        raise StageError(stage, "connection_fault" if kind == "connection_fault" else f"s7_{kind}", exc_text(e))


def db_size_check(client, db_number, db_size):
    """数据块大小核对。返回 (passed, evidence)；连接故障抛出 StageError。"""
    ev = {"expected_size_bytes": db_size}
    try:
        client.db_read(db_number, db_size - 1, 1)
        ev["last_byte"] = "readable"
    except Exception as e:  # noqa: BLE001
        kind = classify_s7_error(e, client)
        ev["last_byte"] = {"classification": kind, "error": exc_text(e)}
        if kind == "connection_fault":
            raise StageError("db_size_probe:last_byte", "connection_fault", exc_text(e))
        ev["verdict"] = {"out_of_range": "provided_smaller_than_config",
                         "db_not_available": "db_not_registered"}.get(kind, "unclassified_error")
        return False, ev
    try:
        client.db_read(db_number, db_size, 1)
        ev["byte_after_size"] = "readable"
        ev["verdict"] = "provided_larger_than_config"
        return False, ev
    except Exception as e:  # noqa: BLE001
        kind = classify_s7_error(e, client)
        ev["byte_after_size"] = {"classification": kind, "error": exc_text(e)}
        if kind == "connection_fault":
            raise StageError("db_size_probe:byte_after_size", "connection_fault", exc_text(e))
        if kind != "out_of_range":
            ev["verdict"] = "unclassified_error"
            return False, ev
    try:
        client.db_read(db_number, 0, 1)
        ev["connection_after_refusal"] = "ok"
    except Exception as e:  # noqa: BLE001
        raise StageError("db_size_probe:after_refusal", "connection_fault", exc_text(e))
    ev["verdict"] = "matches_config"
    return True, ev


async def verify_u2s(task, cases, source_url, s7_host, s7_port, rack, slot, db_number, db_size,
                     cycle_ms, max_cycles, margin_ms, probe_proposed=False, log=print):
    import snap7
    from asyncua import Client, ua
    tc = cases["tasks"][task]
    required = list(tc["checks"]) + ["source_namespace_resolution", "db_size_matches_config"]
    rep = {"kind": "zinc_u2s_verification", "task": task, "not_agent_generated_tool": True,
           "source": source_url, "target": f"{s7_host}:{s7_port} rack={rack} slot={slot} DB{db_number}",
           "expected_db_size_bytes": db_size, "cycle_ms": cycle_ms, "max_cycles": max_cycles,
           "stage": "init", "checks": {}, "rounds": [], "observations": {}, "status": None}
    s7, cl = None, None

    def stage(name):
        rep["stage"] = name

    try:
        stage("port_check")
        su = urlparse(source_url)
        for name, host, port in (("opcua_source", su.hostname, su.port), ("s7_target", s7_host, s7_port)):
            if not port_listening(port, host):
                rep["status"] = "not_ready"
                rep["failure"] = {"stage": "port_check", "kind": "not_listening", "message": f"{name} {host}:{port} 未监听"}
                return finalize_report(rep, required)
        stage("s7_connect")
        s7 = snap7.client.Client()
        try:
            s7.connect(s7_host, rack, slot, s7_port)
        except Exception as e:  # noqa: BLE001
            rep["status"] = "not_ready"
            rep["failure"] = {"stage": "s7_connect", "kind": "connection_fault", "message": exc_text(e)}
            return finalize_report(rep, required)
        stage("opcua_connect")
        cl = Client(source_url, timeout=4)
        try:
            await cl.connect()
        except Exception as e:  # noqa: BLE001
            cl = None
            rep["status"] = "not_ready"
            rep["failure"] = {"stage": "opcua_connect", "kind": "connection_fault", "message": exc_text(e)}
            return finalize_report(rep, required)

        if "points" in tc:
            src_nodes = [p["source_node"] for p in tc["points"]]
            ranges = [(p["byte_offset"], p["byte_offset"] + p["size_bytes"]) for p in tc["points"]]
        else:
            src_nodes = [tc["array_source"]["source_node"]]
            ranges = [(e["byte_offset"], e["byte_offset"] + e["size_bytes"]) for e in tc["elements"]]
        allowed = {i for a, b in ranges for i in range(a, b)}

        stage("source_namespace_resolution")
        idx = {}
        for u in sorted({split_nsu(n)[0] for n in src_nodes}):
            try:
                idx[u] = await cl.get_namespace_index(u)
            except Exception as e:  # noqa: BLE001
                if is_connection_error(e):
                    raise StageError(rep["stage"], "connection_fault", exc_text(e))
                rep["checks"]["source_namespace_resolution"] = {"passed": False, "evidence": {u: exc_text(e)}}
                rep["status"] = "not_ready"
                rep["failure"] = {"stage": rep["stage"], "kind": "fixture_namespace_missing", "message": exc_text(e)}
                return finalize_report(rep, required)
        rep["checks"]["source_namespace_resolution"] = {"passed": True, "evidence": idx}
        nodes = {n: cl.get_node(f"ns={idx[split_nsu(n)[0]]};{split_nsu(n)[1]}") for n in src_nodes}

        stage("source_node_shape")
        shape = {}
        for n, node in nodes.items():
            try:
                dv = await node.read_data_value()
                shape[n] = {"variant_type": dv.Value.VariantType.name, "value_rank": await node.read_value_rank(),
                            "array_dimensions": await node.read_array_dimensions()}
            except Exception as e:  # noqa: BLE001
                raise StageError(rep["stage"], "connection_fault" if is_connection_error(e) else "read_failed",
                                 f"{n}: {exc_text(e)}")
        rep["observations"]["source_node_shape"] = shape

        stage("db_size_probe")
        ok, ev = db_size_check(s7, db_number, db_size)
        rep["checks"]["db_size_matches_config"] = {"passed": ok, "evidence": ev}

        stage("neighbor_sentinel_write")
        for nb in tc["neighbors"]:
            buf = bytearray(struct.pack(">h", int(nb["sentinel"])) if nb["type"] == "Int"
                            else struct.pack(">f", float(nb["sentinel"])))
            s7_call(rep, f"{rep['stage']}:{nb['id']}", s7, s7.db_write, db_number, nb["offset"], buf)
        stage("baseline_read")
        read_size = db_size          # 整块数据块比较，任何非目标偏移的变化都会被发现
        baseline = bytearray(s7_call(rep, rep["stage"], s7, s7.db_read, db_number, 0, read_size))
        nb_base = {nb["id"]: bytes(baseline[nb["offset"]:nb["offset"] + nb["size"]]).hex() for nb in tc["neighbors"]}
        rep["observations"]["neighbor_baseline"] = nb_base
        rep["observations"]["compared_bytes"] = read_size

        deadline_s = (max_cycles * cycle_ms + margin_ms) / 1000.0
        limit_s = (max_cycles * cycle_ms) / 1000.0 + 2 * POLL_S
        rounds_ok, outside_ok, nb_ok = True, True, True
        for rnd in tc["rounds"]:
            stage(f"round:{rnd['label']}:write_source")
            entry = {"label": rnd["label"], "source_written": rnd["source"]}
            rep["rounds"].append(entry)
            try:
                if "points" in tc:
                    for n, v in rnd["source"].items():
                        await nodes[n].write_value(ua.Variant(float(v), ua.VariantType.Float))
                else:
                    await nodes[src_nodes[0]].write_value(
                        ua.Variant([float(x) for x in rnd["source"]], ua.VariantType.Float))
            except Exception as e:  # noqa: BLE001
                raise StageError(rep["stage"], "connection_fault" if is_connection_error(e) else "write_failed",
                                 exc_text(e))
            stage(f"round:{rnd['label']}:poll_target")
            t0 = time.monotonic()
            exp = {int(k): f32(v) for k, v in rnd["expected"].items()}
            entry["expected_by_offset"] = exp
            got, matched_at, block = {}, None, baseline
            while time.monotonic() - t0 <= deadline_s:
                block = bytearray(s7_call(rep, rep["stage"], s7, s7.db_read, db_number, 0, read_size))
                got = {o: be_real(block, o) for o in exp}
                entry["read_by_offset"] = got
                if all(got[o] == exp[o] for o in exp):
                    matched_at = time.monotonic() - t0
                    break
                await asyncio.sleep(POLL_S)
            changed = [i for i in range(read_size) if block[i] != baseline[i]]
            outside = [i for i in changed if i not in allowed]
            nb_now = {nb["id"]: bytes(block[nb["offset"]:nb["offset"] + nb["size"]]).hex() for nb in tc["neighbors"]}
            r_ok = matched_at is not None and matched_at <= limit_s
            rounds_ok &= r_ok
            outside_ok &= not outside
            nb_ok &= nb_now == nb_base
            entry.update({"latency_s": None if matched_at is None else round(matched_at, 3), "within_limit": r_ok,
                          "bytes_changed_outside_targets": outside[:32], "neighbors": nb_now})
            log(json.dumps({"round": rnd["label"], "within_limit": r_ok, "latency_s": entry["latency_s"]},
                           ensure_ascii=False))
            for i in allowed:
                baseline[i] = block[i]

        stage("judge")
        values_ok = bool(rep["rounds"]) and all(r.get("latency_s") is not None for r in rep["rounds"])
        p = task
        rep["checks"][f"{p}-C1"] = {"passed": values_ok and outside_ok,
                                    "evidence": {"target_ranges": ranges, "no_outside_changes": outside_ok}}
        rep["checks"][f"{p}-C2"] = {"passed": values_ok,
                                    "evidence": "目标字节按大端 4 字节 Real 解码后与源值 float32 往返值精确相等"}
        lat = [(r["label"], r.get("latency_s")) for r in rep["rounds"]]
        nbev = {"baseline": nb_base, "rounds": [r.get("neighbors") for r in rep["rounds"]]}
        if p == "U2S-A":
            rep["checks"]["U2S-A-C3"] = {"passed": values_ok, "evidence": "两个源节点每轮取不同值, 两个偏移各自精确相等"}
            rep["checks"]["U2S-A-C4"] = {"passed": values_ok, "evidence": "float32 往返值精确比较"}
            rep["checks"]["U2S-A-C5"] = {"passed": rounds_ok, "evidence": lat}
            rep["checks"]["U2S-A-C6"] = {"passed": nb_ok, "evidence": nbev}
            rep["checks"]["U2S-A-C7"] = {"passed": outside_ok, "evidence": "整块数据块比较, 只有目标偏移字节变化"}
        else:
            rep["checks"]["U2S-B-C4"] = {"passed": values_ok, "evidence": "下标 0 1 依次对应各自偏移"}
            rep["checks"]["U2S-B-C5"] = {"passed": values_ok, "evidence": "float32 往返值精确比较"}
            rep["checks"]["U2S-B-C6"] = {"passed": rounds_ok, "evidence": lat}
            rep["checks"]["U2S-B-C7"] = {"passed": nb_ok, "evidence": nbev}
            rep["checks"]["U2S-B-C8"] = {"passed": outside_ok, "evidence": "整块数据块比较, 只有目标偏移字节变化"}
            if probe_proposed and tc.get("informational_probe"):
                stage("informational_probe")
                pr = tc["informational_probe"]
                lo = min(a for a, _ in ranges)
                span = max(b for _, b in ranges) - lo
                before = bytes(s7_call(rep, rep["stage"], s7, s7.db_read, db_number, lo, span)).hex()
                await nodes[src_nodes[0]].write_value(ua.Variant([float(x) for x in pr["source"]], ua.VariantType.Float))
                await asyncio.sleep(deadline_s)
                after = bytes(s7_call(rep, rep["stage"], s7, s7.db_read, db_number, lo, span)).hex()
                rep["informational_probe"] = {"label": pr["label"], "before": before, "after": after,
                                              "changed": before != after, "note": pr["note"], "judged": False}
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
        if s7 is not None:
            try:
                s7.disconnect()
                s7.destroy()
            except Exception as e:  # noqa: BLE001
                closing.append(f"s7_disconnect: {exc_text(e)}")
        if closing:
            rep["closing_errors"] = closing
    return finalize_report(rep, required)


# ── 场景模式（--scenario，新增）：原有 verify_u2s() 与判定不变 ─────────────────────────────
async def verify_u2s_scenario(task, cases, scen, source_url, s7_host, s7_port, rack, slot, db_number, db_size,
                              cycle_ms, max_cycles, margin_ms, log=print):
    """按场景数据逐次写入固定 OPC UA 数据源（代替上层应用）并核对 S7 数据块。每次更新的判定规则见 scenario_common；
    源节点到数据块偏移（及数组下标）的映射、相邻哨兵只取自验证用例，预期值由读回的实际源值换算为 Float32，
    目标按大端 4 字节 Real 解码后精确比较；每次读取都做整块比较，只允许目标偏移范围内的字节变化。"""
    import snap7
    from asyncua import Client, ua
    import scenario_common as SC
    tc = cases["tasks"][task]
    deadline_s = (max_cycles * cycle_ms + margin_ms) / 1000.0
    limit_s = (max_cycles * cycle_ms) / 1000.0 + 2 * POLL_S
    rep = SC.new_report("zinc_u2s_scenario_verification", task, scen, source=source_url,
                        target=f"{s7_host}:{s7_port} rack={rack} slot={slot} DB{db_number}",
                        expected_db_size_bytes=db_size, cycle_ms=cycle_ms, max_cycles=max_cycles,
                        margin_ms=margin_ms, limit_s=round(limit_s, 3), deadline_s=round(deadline_s, 3))
    if "points" in tc:
        array_key, length = None, None
        key_offset = {p["source_node"]: p["byte_offset"] for p in tc["points"]}
        src_nodes = list(key_offset)
        ranges = [(p["byte_offset"], p["byte_offset"] + p["size_bytes"]) for p in tc["points"]]
    else:
        array_key, length = tc["array_source"]["source_node"], tc["array_source"]["array_length"]
        index_offset = {e["index"]: e["byte_offset"] for e in tc["elements"]}
        src_nodes = [array_key]
        ranges = [(e["byte_offset"], e["byte_offset"] + e["size_bytes"]) for e in tc["elements"]]
    allowed = {i for a, b in ranges for i in range(a, b)}
    required = SC.required_checks(["source_namespace_resolution", "scenario_neighbors_unchanged",
                                   "scenario_outside_bytes_unchanged"])
    rep["mapping"] = {"source_to_offset": ({k: v for k, v in key_offset.items()} if array_key is None
                                           else {f"{array_key}[{i}]": o for i, o in index_offset.items()}),
                      "neighbors": [{k: nb[k] for k in ("id", "offset", "type", "size")} for nb in tc["neighbors"]],
                      "basis": "verification_cases.json 中本任务的 points / array_source+elements 与 neighbors"}
    probs = SC.check_keys(scen, src_nodes) + SC.timing_problems(float(scen["refresh_s"]), deadline_s)
    if array_key is not None:
        bad = [r.get("k") for r in scen.get("rounds") or []
               if not (isinstance(r["values"].get(array_key), list) and len(r["values"][array_key]) == length)]
        if bad:
            probs.append(f"第 {bad[:5]} 次更新的数组长度不是 {length}")
    if probs:
        rep["status"] = "error"
        rep["failure"] = {"stage": "scenario_load", "kind": "scenario_mismatch", "message": probs}
        return finalize_report(rep, required)
    planned = len(scen["rounds"])
    s7, cl, nodes = None, None, {}

    def stage(name):
        rep["stage"] = name

    def expected_by_offset(src):
        if array_key is None:
            return {key_offset[k]: f32(v) for k, v in src.items()}
        return {index_offset[i]: f32(v) for i, v in enumerate(src[array_key])}

    async def read_source():
        got = {}
        for n, node in nodes.items():
            try:
                v = await node.read_value()
            except Exception as e:  # noqa: BLE001
                raise StageError(rep["stage"], "connection_fault" if is_connection_error(e) else "read_failed",
                                 f"{n}: {exc_text(e)}")
            got[n] = [float(x) for x in v] if isinstance(v, list) else float(v)
        return got

    try:
        stage("port_check")
        su = urlparse(source_url)
        for name, host, port in (("opcua_source", su.hostname, su.port), ("s7_target", s7_host, s7_port)):
            if not port_listening(port, host):
                rep["status"] = "not_ready"
                rep["failure"] = {"stage": "port_check", "kind": "not_listening", "message": f"{name} {host}:{port} 未监听"}
                return finalize_report(SC.summarize(rep, planned), required)
        stage("s7_connect")
        s7 = snap7.client.Client()
        try:
            s7.connect(s7_host, rack, slot, s7_port)
        except Exception as e:  # noqa: BLE001
            rep["status"] = "not_ready"
            rep["failure"] = {"stage": "s7_connect", "kind": "connection_fault", "message": exc_text(e)}
            return finalize_report(SC.summarize(rep, planned), required)
        stage("opcua_connect")
        cl = Client(source_url, timeout=4)
        try:
            await cl.connect()
        except Exception as e:  # noqa: BLE001
            cl = None
            rep["status"] = "not_ready"
            rep["failure"] = {"stage": "opcua_connect", "kind": "connection_fault", "message": exc_text(e)}
            return finalize_report(SC.summarize(rep, planned), required)
        stage("source_namespace_resolution")
        idx = {}
        for u in sorted({split_nsu(n)[0] for n in src_nodes}):
            try:
                idx[u] = await cl.get_namespace_index(u)
            except Exception as e:  # noqa: BLE001
                if is_connection_error(e):
                    raise StageError(rep["stage"], "connection_fault", exc_text(e))
                rep["checks"]["source_namespace_resolution"] = {"passed": False, "evidence": {u: exc_text(e)}}
                rep["status"] = "not_ready"
                rep["failure"] = {"stage": rep["stage"], "kind": "fixture_namespace_missing", "message": exc_text(e)}
                return finalize_report(SC.summarize(rep, planned), required)
        rep["checks"]["source_namespace_resolution"] = {"passed": True, "evidence": idx}
        nodes = {n: cl.get_node(f"ns={idx[split_nsu(n)[0]]};{split_nsu(n)[1]}") for n in src_nodes}
        stage("db_size_probe")
        ok, ev = db_size_check(s7, db_number, db_size)
        rep["prechecks"]["db_size_matches_config"] = {"passed": ok, "evidence": ev,
                                                      "note": "只作记录；数据块大小的必检项属于原有功能检查"}
        stage("neighbor_sentinel_write")
        for nb in tc["neighbors"]:
            buf = bytearray(struct.pack(">h", int(nb["sentinel"])) if nb["type"] == "Int"
                            else struct.pack(">f", float(nb["sentinel"])))
            s7_call(rep, f"{rep['stage']}:{nb['id']}", s7, s7.db_write, db_number, nb["offset"], buf)
        stage("baseline_read")
        read_size = db_size
        baseline = bytearray(s7_call(rep, rep["stage"], s7, s7.db_read, db_number, 0, read_size))
        nb_base = {nb["id"]: bytes(baseline[nb["offset"]:nb["offset"] + nb["size"]]).hex() for nb in tc["neighbors"]}
        rep["observations"]["neighbor_baseline"] = nb_base
        stage("source_read_before_scenario")
        prev_src = await read_source()
        prev_exp = expected_by_offset(prev_src)
        rep["observations"]["source_before_scenario"] = prev_src
        refresh = float(scen["refresh_s"])
        final_hold_s = SC.last_hold_s(scen)
        last_k = scen["rounds"][-1]["k"]
        t0 = time.monotonic() + 0.2
        rep["observations"]["scenario_t0_utc"] = SC.utc_now()

        def inspect_block(block, exp, keep):
            got = {o: be_real(block, o) for o in exp}
            unchanged = [{"offset": o, "read": got[o], "expected": exp[o]} for o in keep if got[o] != exp[o]]
            nbv = [{"id": nb["id"], "hex": bytes(block[nb["offset"]:nb["offset"] + nb["size"]]).hex(),
                    "baseline": nb_base[nb["id"]]} for nb in tc["neighbors"]
                   if bytes(block[nb["offset"]:nb["offset"] + nb["size"]]).hex() != nb_base[nb["id"]]]
            outside = [i for i in range(read_size) if i not in allowed and block[i] != baseline[i]]
            return got, unchanged, nbv, outside

        def timed_block(since):
            """读一次整块数据块，返回块内容与读取开始、完成时刻（相对 since，即本次写入完成）。"""
            a = time.monotonic() - since
            block = bytearray(s7_call(rep, rep["stage"], s7, s7.db_read, db_number, 0, read_size))
            return block, round(a, 3), round(time.monotonic() - since, 3)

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
            values = row["values"]
            try:
                for n, v in values.items():
                    if isinstance(v, list):
                        await nodes[n].write_value(ua.Variant([float(x) for x in v], ua.VariantType.Float))
                    else:
                        await nodes[n].write_value(ua.Variant(float(v), ua.VariantType.Float))
            except Exception as e:  # noqa: BLE001
                raise StageError(rep["stage"], "connection_fault" if is_connection_error(e) else "write_failed",
                                 exc_text(e))
            stage(f"scenario:{k}:readback_source")
            actual = await read_source()
            write_done = time.monotonic()
            want = {n: ([f32(x) for x in v] if isinstance(v, list) else f32(v)) for n, v in values.items()}
            confirmed = actual == want
            r.update({"write_done_offset_s": round(write_done - t0, 3), "write_done_utc": SC.utc_now(),
                      "write_confirmed": confirmed, "source_written": values, "source_actual": actual})
            if not confirmed:
                raise StageError(rep["stage"], "fixture_readback_mismatch", json.dumps(actual, ensure_ascii=False))
            exp = expected_by_offset(actual)
            changed = sorted(o for o in exp if exp[o] != prev_exp[o])
            keep = [o for o in exp if o not in changed]
            r.update({"kind": "change" if changed else "hold", "changed_offsets": changed,
                      "expected_by_offset": exp})
            stage(f"scenario:{k}:poll_target")
            matched_at, got, unchanged_viol, nb_viol, out_viol, reads = None, {}, [], [], [], 0
            while True:
                block = bytearray(s7_call(rep, rep["stage"], s7, s7.db_read, db_number, 0, read_size))
                reads += 1
                el = time.monotonic() - write_done
                got, unchanged, nbv, outside = inspect_block(block, exp, keep)
                if reads == 1:
                    r["first_read_by_offset"] = got
                unchanged_viol += [{"t_s": round(el, 3), **u} for u in unchanged]
                nb_viol += [{"t_s": round(el, 3), **x} for x in nbv]
                if outside:
                    out_viol.append({"t_s": round(el, 3), "offsets": outside[:32]})
                if all(got[o] == exp[o] for o in exp):
                    matched_at = el
                    break
                if el >= deadline_s:
                    break
                await asyncio.sleep(POLL_S)
            r.update({"matched_at_s": None if matched_at is None else round(matched_at, 3), "poll_reads": reads,
                      "last_poll_read_by_offset": got, "within_limit": matched_at is not None and matched_at <= limit_s,
                      "latency_s": (round(matched_at, 3) if (changed and matched_at is not None) else None)})
            # 保持检查：下一次计划写入前 HOLD_CHECK_LEAD_S 读回（按写入完成计约为刷新间隔减 0.3 s）
            await SC.sleep_until(t0 + float(row["t_s"]) + refresh - SC.HOLD_CHECK_LEAD_S)
            stage(f"scenario:{k}:hold_check")
            block, a, b = timed_block(write_done)
            got, unchanged, nbv, outside = inspect_block(block, exp, keep)
            unchanged_viol += [{"t_s": b, **u} for u in unchanged]
            nb_viol += [{"t_s": b, **x} for x in nbv]
            if outside:
                out_viol.append({"t_s": b, "offsets": outside[:32]})
            r.update({"hold_read_by_offset": got, "hold_check_offset_s": round(time.monotonic() - t0, 3),
                      "hold_read_start_after_write_s": a, "hold_read_done_after_write_s": b,
                      "hold_ok": all(got[o] == exp[o] for o in exp)})
            if k == last_k:
                # 最后一组值之后没有下一次写入：写入完成满保持时长后再读回一次
                await SC.sleep_until(write_done + final_hold_s)
                stage(f"scenario:{k}:final_hold_check")
                block, a, b = timed_block(write_done)
                got, unchanged, nbv, outside = inspect_block(block, exp, keep)
                unchanged_viol += [{"t_s": b, **u} for u in unchanged]
                nb_viol += [{"t_s": b, **x} for x in nbv]
                if outside:
                    out_viol.append({"t_s": b, "offsets": outside[:32]})
                r.update({"final_hold_read_by_offset": got, "final_hold_offset_s": round(time.monotonic() - t0, 3),
                          "final_hold_read_start_after_write_s": a, "final_hold_read_done_after_write_s": b,
                          "final_hold_ok": all(got[o] == exp[o] for o in exp)})
            r.update({"unchanged_violations": unchanged_viol[:10], "neighbor_violations": nb_viol[:10],
                      "outside_violations": out_viol[:10], "completed": True})
            log(json.dumps({"scenario_round": k, "kind": r["kind"], "latency_s": r["latency_s"],
                            "within_limit": r["within_limit"], "hold_ok": r["hold_ok"],
                            **({"final_hold_ok": r.get("final_hold_ok")} if k == last_k else {})},
                           ensure_ascii=False))
            for i in allowed:
                baseline[i] = block[i]
            prev_exp = exp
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
        if s7 is not None:
            try:
                s7.disconnect()
                s7.destroy()
            except Exception as e:  # noqa: BLE001
                closing.append(f"s7_disconnect: {exc_text(e)}")
        if closing:
            rep["closing_errors"] = closing
    SC.summarize(rep, planned)
    done_all = rep["summary"]["rounds_completed"] == planned
    rep["checks"]["scenario_neighbors_unchanged"] = {
        "passed": done_all and not any(r.get("neighbor_violations") for r in rep["rounds"])}
    rep["checks"]["scenario_outside_bytes_unchanged"] = {
        "passed": done_all and not any(r.get("outside_violations") for r in rep["rounds"])}
    return finalize_report(rep, required)


def scenario_main(a, cases):
    """--scenario 入口：读取并校验场景文件后运行场景模式，报告格式与退出码约定同原入口。"""
    import scenario_common as SC
    scen, probs = SC.load_scenario(a.scenario)
    if probs or scen.get("task") != a.task:
        rep = {"kind": "zinc_u2s_scenario_verification", "task": a.task, "mode": "scenario", "status": "error",
               "checks": {}, "failure": {"stage": "scenario_load", "kind": "scenario_invalid",
                                         "message": probs or [f"场景文件属于任务 {scen.get('task')}，不是 {a.task}"]}}
    else:
        try:
            rep = asyncio.run(verify_u2s_scenario(a.task, cases, scen, a.source_endpoint, a.s7_host, a.s7_port,
                                                  a.rack, a.slot, a.db_number, a.db_size, a.cycle_ms, a.max_cycles,
                                                  a.margin_ms))
        except BaseException as e:  # noqa: BLE001
            rep = {"kind": "zinc_u2s_scenario_verification", "task": a.task, "mode": "scenario", "status": "error",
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
    ap.add_argument("--task", required=True, choices=["U2S-A", "U2S-B"])
    ap.add_argument("--source-endpoint", default=None)
    ap.add_argument("--s7-host", default=None)
    ap.add_argument("--s7-port", type=int, default=0)
    ap.add_argument("--rack", type=int, default=-1)
    ap.add_argument("--slot", type=int, default=-1)
    ap.add_argument("--db-number", type=int, default=0)
    ap.add_argument("--db-size", type=int, default=0, help="默认取案例需求文件的 s7_target")
    ap.add_argument("--cycle-ms", type=int, default=0)
    ap.add_argument("--max-cycles", type=int, default=0)
    ap.add_argument("--margin-ms", type=int, default=0)
    ap.add_argument("--probe-proposed", action="store_true")
    ap.add_argument("--out", default="")
    ap.add_argument("--scenario", default="", help="可选：场景数据文件；给出时改为逐次场景验证，不给时行为与判定不变")
    a = ap.parse_args()
    cfg = case_config(a.case, requirements=a.requirements, verification_cases=a.cases_file)
    src_key = ((cfg.get("fixed_sources") or {}).get("opcua") or {}).get("config_key", "opcua_source")
    tgt_key = (cfg.get("target_config_keys") or {}).get("U2S", "s7_target")
    us, st = sim_config(src_key, cfg["requirements"]), sim_config(tgt_key, cfg["requirements"])
    cases = load_json(cfg["verification_cases"])
    a.source_endpoint = a.source_endpoint or us["endpoint"]
    a.s7_host = a.s7_host or st["host"]
    a.s7_port = a.s7_port or st["port"]
    a.rack = st["rack"] if a.rack < 0 else a.rack
    a.slot = st["slot"] if a.slot < 0 else a.slot
    a.db_number = a.db_number or st["db_number"]
    a.db_size = a.db_size or st["db_size_bytes"]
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
           "source": {k: us.get(k) for k in ("endpoint", "namespace_uri") if k in us},
           "target": {k: st.get(k) for k in ("host", "port", "rack", "slot", "db_number",
                                             "db_size_bytes") if k in st}}
    if cases.get("schema") == "v2":
        from verify_expanded import verify_u2s_v2
        run_one = lambda: verify_u2s_v2(a.task, cases, a.source_endpoint, a.s7_host, a.s7_port,   # noqa: E731
                                        a.rack, a.slot, a.db_number, a.db_size, a.cycle_ms,
                                        a.max_cycles, a.margin_ms, effective_config=eff)
    else:
        run_one = lambda: verify_u2s(a.task, cases, a.source_endpoint, a.s7_host, a.s7_port,      # noqa: E731
                                     a.rack, a.slot, a.db_number, a.db_size, a.cycle_ms,
                                     a.max_cycles, a.margin_ms, a.probe_proposed)
    try:
        rep = asyncio.run(run_one())
    except BaseException as e:  # noqa: BLE001
        rep = {"kind": "zinc_u2s_verification", "task": a.task, "status": "error", "checks": {},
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

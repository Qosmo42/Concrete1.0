#!/usr/bin/env python3
"""扩展点位集（验证用例 schema=v2）的独立验证逻辑（测试工具，不是 Agent 生成程序，不进图谱）。

支持的数据形态：
- Modbus 源：保持寄存器的 Float32（ABCD 两字）与有符号 Int16（单字），以及线圈布尔量；
- OPC UA 目标：Float / Int16 / Boolean 标量、定长一维数组、Object 下的成员 Variable；
- OPC UA 源：Float / Boolean 标量与定长一维数组；
- S7 目标：Real 按 4 字节大端、Bool 按位；同字节其它位与其它字节必须保持不变。

报告格式与共用分析程序对齐：
- 每轮保留目标地址、预期值、实际读值、读取错误、更新时延与时限判定；
- M2U 按目标 NodeId 记录，U2S 按数据块位置 "<DB>/<字节>[.<位>]" 记录，
  位目标与同字节的另一个位是不同位置，不会因为字节偏移相同而冲突；
- 属性检查按目标地址给出 DataType、ValueRank、ArrayDimensions、Variant 类型等证据；
- 非目标区域由本任务的目标地址自动推导：整个数据块与写入前基线比较，
  目标 Real 的字节范围、目标位所在字节的指定位之外的任何变化都记为失败证据（含前后值）。
"""
from __future__ import annotations

import asyncio
import json
import re
import struct
import time
import traceback
from urllib.parse import urlparse

from zinc_common import (StageError, exc_text, f32, finalize_report, is_connection_error,
                         port_listening, real_to_words_abcd)

POLL_S = 0.1
MAX_REPORTED_CHANGES = 32


# ── 编码：测试端独立实现，不引用被测程序 ─────────────────────────────────
def int16_to_word(v):
    return struct.unpack(">H", struct.pack(">h", int(v)))[0]


def word_to_int16(w):
    return struct.unpack(">h", struct.pack(">H", int(w) & 0xFFFF))[0]


def be_real(buf, off):
    return struct.unpack(">f", bytes(buf[off:off + 4]))[0]


def bit_of(buf, off, bit):
    return bool(buf[off] >> bit & 1)


def split_nsu(addr):
    m = re.match(r"^nsu=([^;]+);(.+)$", addr)
    if not m:
        raise ValueError(f"不是 nsu 地址：{addr}")
    return m.group(1), m.group(2)


def s7_location(target):
    """数据块位置键：字节目标为 "<DB>/<字节>"，位目标为 "<DB>/<字节>.<位>"。"""
    db, off = target.get("db_number"), target.get("byte_offset")
    bit = target.get("bit_offset")
    return f"{db}/{off}" if bit is None else f"{db}/{off}.{bit}"


def same_value(got, want, dtype):
    """按目标类型精确比较；浮点按 float32 往返值比较，数组逐元素比较。"""
    if isinstance(want, list):
        return (isinstance(got, list) and len(got) == len(want)
                and all(same_value(g, w, dtype) for g, w in zip(got, want)))
    if dtype == "Boolean":
        return isinstance(got, bool) and got is bool(want)
    if dtype == "Int16":
        return isinstance(got, int) and not isinstance(got, bool) and got == int(want)
    return isinstance(got, float) and got == f32(want)


def m2u_specs(tc):
    """把验证用例展开成 (目标节点 → 规格) 与 (数据值 id → 源写入方式)。"""
    nodes, sources, objects = {}, {}, []
    for tg in tc.get("targets", []):
        if tg["kind"] == "scalar":
            nodes[tg["target_node"]] = {"data_type": tg["data_type"], "value_rank": -1,
                                        "array_length": None, "ids": [tg["id"]]}
            sources[tg["id"]] = tg["source"]
        elif tg["kind"] == "array":
            nodes[tg["target_node"]] = {"data_type": tg["data_type"], "value_rank": 1,
                                        "array_length": tg["array_length"],
                                        "ids": [e["id"] for e in tg["elements"]]}
            for e in tg["elements"]:
                sources[e["id"]] = e["source"]
        else:
            objects.append({"parent": tg["parent_object"],
                            "members": [m["target_node"] for m in tg["members"]]})
            for m in tg["members"]:
                nodes[m["target_node"]] = {"data_type": m["data_type"], "value_rank": -1,
                                           "array_length": None, "ids": [m["id"]]}
                sources[m["id"]] = m["source"]
    return nodes, sources, objects


def mb_call(stage, fn, *args, **kw):
    try:
        r = fn(*args, **kw)
    except Exception as e:  # noqa: BLE001
        raise StageError(stage, "connection_fault" if is_connection_error(e) else "modbus_exception",
                         exc_text(e))
    if r is None or r.isError():
        raise StageError(stage, "modbus_error_response", str(r)[:300])
    return r


def write_source(stage, mb, unit, spec, value):
    """按源规格写入固定数据源，并读回确认；读回不符立即抛出。"""
    if spec["area"] == "coils":
        mb_call(stage, mb.write_coil, spec["pdu"], bool(value), slave=unit)
        rr = mb_call(stage, mb.read_coils, spec["pdu"], 1, slave=unit)
        return bool(rr.bits[0]) is bool(value)
    if spec["encoding"] == "float32_abcd":
        words = real_to_words_abcd(value)
    else:
        words = [int16_to_word(value)]
    mb_call(stage, mb.write_registers, spec["pdu"], words, slave=unit)
    rr = mb_call(stage, mb.read_holding_registers, spec["pdu"], len(words), slave=unit)
    return list(rr.registers) == words


async def verify_m2u_v2(task, cases, src_host, src_port, unit_id, target_url, cycle_ms, max_cycles,
                        margin_ms, log=print, effective_config=None):
    from asyncua import Client, ua
    from pymodbus.client import ModbusTcpClient
    tc = cases["tasks"][task]
    required = list(tc["checks"])
    rep = {"kind": "zinc_m2u_verification_v2", "task": task, "not_agent_generated_tool": True,
           "cases_schema": cases.get("schema"), "cases_case_id": cases.get("case_id"),
           "effective_config": effective_config or {}, "source": f"{src_host}:{src_port}",
           "target": target_url, "cycle_ms": cycle_ms, "max_cycles": max_cycles, "stage": "init",
           "checks": {}, "rounds": [], "observations": {}, "status": None}
    specs, sources, objects = m2u_specs(tc)
    rep["observations"]["target_nodes"] = {t: {"data_type": s["data_type"], "value_rank": s["value_rank"],
                                               "array_length": s["array_length"]}
                                           for t, s in specs.items()}
    mb, cl = None, None

    def stage(n):
        rep["stage"] = n

    try:
        stage("port_check")
        tu = urlparse(target_url)
        for name, host, port in (("modbus_source", src_host, src_port),
                                 ("opcua_target", tu.hostname, tu.port)):
            if not port_listening(port, host):
                rep["status"] = "not_ready"
                rep["failure"] = {"stage": "port_check", "kind": "not_listening",
                                  "message": f"{name} {host}:{port} 未监听"}
                return finalize_report(rep, required)
        stage("modbus_connect")
        mb = ModbusTcpClient(src_host, port=src_port)
        if not mb.connect():
            rep["status"] = "not_ready"
            rep["failure"] = {"stage": "modbus_connect", "kind": "connection_fault",
                              "message": "Modbus 源连接失败"}
            return finalize_report(rep, required)
        stage("opcua_connect")
        cl = Client(target_url, timeout=8)
        try:
            await cl.connect()
        except Exception as e:  # noqa: BLE001
            cl = None
            rep["status"] = "not_ready"
            rep["failure"] = {"stage": "opcua_connect", "kind": "connection_fault", "message": exc_text(e)}
            return finalize_report(rep, required)

        stage("namespace_resolution")
        idx, ns_err = {}, {}
        for u in sorted({split_nsu(t)[0] for t in specs}):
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
        nodes = {t: cl.get_node(f"ns={idx[split_nsu(t)[0]]};{split_nsu(t)[1]}") for t in specs}

        stage("address_and_type")
        want_variant = {"Float": "Float", "Int16": "Int16", "Boolean": "Boolean"}
        type_ev, type_ok, unreadable = {}, True, []
        for t, n in nodes.items():
            sp = specs[t]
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
                unreadable.append(t)
                continue
            got_vt = dv.Value.VariantType.name
            ok = got_vt == want_variant[sp["data_type"]] and vr == sp["value_rank"]
            if sp["array_length"]:
                ok = ok and list(dims or []) == [sp["array_length"]]
            type_ev[t] = {"variant_type": got_vt, "value_rank": vr, "array_dimensions": dims,
                          "data_type_nodeid": dt.to_string(), "local_type": sp["data_type"],
                          "expected": {"variant_type": want_variant[sp["data_type"]],
                                       "value_rank": sp["value_rank"],
                                       "array_dimensions": [sp["array_length"]] if sp["array_length"] else None},
                          "passed": ok}
            type_ok &= ok
        rep["checks"]["address_and_type"] = {"passed": type_ok and not unreadable,
                                             "evidence": type_ev, "unreadable_nodes": unreadable}
        if "array_length_and_order" in required:
            arr = {t: type_ev[t] for t, sp in specs.items() if sp["array_length"]}
            rep["checks"]["array_length_and_order"] = {
                "passed": bool(arr) and all(e.get("passed") for e in arr.values()),
                "evidence": arr, "note": "长度与维度在此核对，元素顺序由各轮取值逐元素比较"}
        if objects:
            stage("object_members")
            ev, ok = {}, True
            member_ev = {}
            for o in objects:
                try:
                    pu, pid = split_nsu(o["parent"])
                    parent = cl.get_node(f"ns={idx[pu]};{pid}")
                    kids = {k.nodeid.to_string() for k in await parent.get_children()}
                except Exception as e:  # noqa: BLE001
                    if is_connection_error(e):
                        raise StageError(rep["stage"], "connection_fault", exc_text(e))
                    ev[o["parent"]] = {"read_error": exc_text(e), "passed": False}
                    ok = False
                    continue
                want = {nodes[m].nodeid.to_string(): m for m in o["members"]}
                hit = set(want) <= kids
                ev[o["parent"]] = {"children": sorted(kids), "expected_members": sorted(want),
                                   "member_addresses": o["members"], "passed": hit}
                for nid, addr in want.items():
                    member_ev[addr] = {"parent_object": o["parent"] if nid in kids else None,
                                       "expected_parent_object": o["parent"],
                                       "passed": nid in kids}
                ok &= hit
            rep["checks"]["object_members"] = {"passed": ok, "evidence": ev}
            rep["checks"]["object_member_parent_by_address"] = {
                "passed": ok, "evidence": member_ev,
                "note": "按成员地址给出实际所属 Object（未挂在要求的 Object 下时为 null），供修改对象判断使用"}

        iso = tc.get("isolation") or {}
        iso_specs = [({"area": "holding_registers", "pdu": e["pdu"], "register_count": e["register_count"],
                       "encoding": "float32_abcd"}, e["value"], e["id"])
                     for e in iso.get("holding_registers", [])]
        iso_specs += [({"area": "coils", "pdu": e["pdu"], "bit_count": 1, "encoding": "coil_bit"},
                       e["value"], e["id"]) for e in iso.get("coils", [])]
        if iso_specs:
            stage("isolation_write")
            for sp, v, pid in iso_specs:
                if not write_source(f"{rep['stage']}:{pid}", mb, unit_id, sp, v):
                    raise StageError(rep["stage"], "fixture_readback_mismatch", f"隔离值写入读回不符：{pid}")
            rep["observations"]["isolation_written"] = {pid: v for _, v, pid in iso_specs}

        deadline_s = (max_cycles * cycle_ms + margin_ms) / 1000.0
        limit_s = (max_cycles * cycle_ms) / 1000.0 + 2 * POLL_S
        all_ok, iso_ok = True, True
        iso_values = [f32(v) for _, v, _ in iso_specs
                      if isinstance(v, (int, float)) and not isinstance(v, bool)]
        for rnd in tc["rounds"]:
            entry = {"label": rnd["label"], "expected": dict(rnd["expected"])}
            rep["rounds"].append(entry)
            stage(f"round:{rnd['label']}:write_source")
            back = {}
            for pid, val in rnd["source"].items():
                back[pid] = write_source(f"{rep['stage']}:{pid}", mb, unit_id, sources[pid], val)
            entry["source_readback_ok"] = all(back.values())
            if not entry["source_readback_ok"]:
                raise StageError(rep["stage"], "fixture_readback_mismatch",
                                 json.dumps([k for k, v in back.items() if not v][:8], ensure_ascii=False))
            stage(f"round:{rnd['label']}:poll_target")
            t0, matched_at, last, errs = time.monotonic(), None, {}, {}
            while time.monotonic() - t0 <= deadline_s:
                errs = {}
                for t, n in nodes.items():
                    try:
                        last[t] = await n.read_value()
                    except Exception as e:  # noqa: BLE001
                        if is_connection_error(e):
                            entry["last_read"] = dict(last)
                            raise StageError(rep["stage"], "connection_fault", f"{t}: {exc_text(e)}")
                        last[t] = f"read_error:{type(e).__name__}"
                        errs[t] = exc_text(e)
                if all(same_value(last.get(t), v, specs[t]["data_type"]) for t, v in rnd["expected"].items()):
                    matched_at = time.monotonic() - t0
                    break
                await asyncio.sleep(POLL_S)
            bad = [t for t, v in rnd["expected"].items()
                   if not same_value(last.get(t), v, specs[t]["data_type"])]
            leak = []
            for t, v in last.items():
                for x in (v if isinstance(v, list) else [v]):
                    if isinstance(x, float) and x in iso_values:
                        leak.append({"target": t, "value": x})
            r_ok = matched_at is not None and matched_at <= limit_s
            all_ok &= r_ok
            iso_ok &= not leak
            entry.update({"last_read": dict(last), "node_read_errors": errs,
                          "latency_s": None if matched_at is None else round(matched_at, 3),
                          "within_limit": r_ok, "mismatched_nodes": bad,
                          "mismatched_count": len(bad),
                          "isolation_values_found": sorted({x["value"] for x in leak})})
            log(json.dumps({"round": rnd["label"], "within_limit": r_ok,
                            "latency_s": entry["latency_s"], "mismatched": len(bad)}, ensure_ascii=False))

        stage("judge")
        values_ok = bool(rep["rounds"]) and all(r.get("mismatched_count") == 0 for r in rep["rounds"])
        rep["checks"]["values_all_points"] = {
            "passed": values_ok,
            "evidence": [{"round": r["label"], "mismatched": r["mismatched_count"],
                          "examples": [{"node": n, "expected": r["expected"].get(n),
                                        "last_read": r["last_read"].get(n)}
                                       for n in r["mismatched_nodes"][:5]]} for r in rep["rounds"]]}
        rep["checks"]["continuous_update"] = {
            "passed": all_ok, "evidence": [{"round": r["label"], "latency_s": r.get("latency_s"),
                                            "within_limit": r.get("within_limit")} for r in rep["rounds"]]}
        if "isolation" in required:
            rep["checks"]["isolation"] = {
                "passed": iso_ok and bool(iso_specs),
                "evidence": [{"round": r["label"], "found": r.get("isolation_values_found")}
                             for r in rep["rounds"]]}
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


# ── U2S ────────────────────────────────────────────────────────────────
def u2s_specs(tc):
    """源节点规格与目标位置：返回 (源节点 → 类型/长度, 数据值 id → 目标位置)。"""
    src, tgt = {}, {}
    for p in tc.get("points", []):
        src[p["source_node"]] = {"data_type": p["data_type"], "array_length": None}
        tgt[p["id"]] = p["target"]
    for arr in tc.get("arrays", []):
        src[arr["source_node"]] = {"data_type": arr["element_type"], "array_length": arr["array_length"]}
        for e in arr["elements"]:
            tgt[e["id"]] = e["target"]
    return src, tgt


def allowed_regions(targets):
    """由本任务的目标地址推导允许变化的位置：
    返回 (整字节可变的偏移集合, {目标位所在字节: 允许变化的位集合})。不依赖固定哨兵或任务名称。"""
    whole, bits = set(), {}
    for t in targets.values():
        off = t["byte_offset"]
        if t.get("bit_offset") is None:
            whole |= set(range(off, off + int(t.get("size_bytes") or 1)))
        else:
            bits.setdefault(off, set()).add(int(t["bit_offset"]))
    return whole, bits


def canvas_byte(off):
    """非目标区域的已知图案：与偏移相关的确定值，便于发现任何误写。"""
    return (off * 7 + 0x5A) & 0xFF


def region_diff(base, now, whole, bits, limit=MAX_REPORTED_CHANGES):
    """整块比较：返回非目标字节与目标字节中非目标位的实际变化（含前后值）。"""
    byte_changes, bit_changes = [], []
    for off in range(min(len(base), len(now))):
        if base[off] == now[off]:
            continue
        if off in whole:
            continue
        if off in bits:
            allowed = bits[off]
            changed = [b for b in range(8)
                       if ((base[off] >> b) & 1) != ((now[off] >> b) & 1) and b not in allowed]
            if changed:
                bit_changes.append({"byte_offset": off, "bits": changed,
                                    "before": base[off], "after": now[off],
                                    "allowed_bits": sorted(allowed)})
            continue
        byte_changes.append({"byte_offset": off, "before": base[off], "after": now[off]})
        if len(byte_changes) >= limit:
            break
    return byte_changes, bit_changes


async def verify_u2s_v2(task, cases, source_url, s7_host, s7_port, rack, slot, db_number, db_size,
                        cycle_ms, max_cycles, margin_ms, log=print, effective_config=None):
    import snap7
    from asyncua import Client, ua
    from verify_u2s import db_size_check, s7_call
    tc = cases["tasks"][task]
    required = list(tc["checks"]) + ["db_size_matches_config"]
    rep = {"kind": "zinc_u2s_verification_v2", "task": task, "not_agent_generated_tool": True,
           "cases_schema": cases.get("schema"), "cases_case_id": cases.get("case_id"),
           "effective_config": effective_config or {}, "source": source_url,
           "target": f"{s7_host}:{s7_port} rack={rack} slot={slot} DB{db_number}",
           "expected_db_size_bytes": db_size, "cycle_ms": cycle_ms, "max_cycles": max_cycles,
           "stage": "init", "checks": {}, "rounds": [], "observations": {}, "status": None}
    src_specs, targets = u2s_specs(tc)
    loc_of = {i: s7_location(t) for i, t in targets.items()}
    by_loc = {loc_of[i]: t for i, t in targets.items()}
    whole, bits = allowed_regions(targets)
    rep["observations"]["target_locations"] = {i: {"location": loc_of[i], **targets[i]} for i in targets}
    rep["observations"]["allowed_regions"] = {"whole_bytes": sorted(whole),
                                              "bit_bytes": {str(k): sorted(v) for k, v in bits.items()},
                                              "basis": "本任务目标绑定的数据块号、字节偏移、长度与位偏移"}
    neighbors = tc.get("neighbors") or []
    nbits = tc.get("neighbor_bits") or []
    s7, cl = None, None

    def stage(n):
        rep["stage"] = n

    try:
        stage("port_check")
        su = urlparse(source_url)
        for name, host, port in (("opcua_source", su.hostname, su.port), ("s7_target", s7_host, s7_port)):
            if not port_listening(port, host):
                rep["status"] = "not_ready"
                rep["failure"] = {"stage": "port_check", "kind": "not_listening",
                                  "message": f"{name} {host}:{port} 未监听"}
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
        cl = Client(source_url, timeout=8)
        try:
            await cl.connect()
        except Exception as e:  # noqa: BLE001
            cl = None
            rep["status"] = "not_ready"
            rep["failure"] = {"stage": "opcua_connect", "kind": "connection_fault", "message": exc_text(e)}
            return finalize_report(rep, required)

        stage("db_size_probe")
        ok, ev = db_size_check(s7, db_number, db_size)
        rep["checks"]["db_size_matches_config"] = {"passed": ok, "evidence": ev}

        stage("source_namespace_resolution")
        idx, ns_err = {}, {}
        for u in sorted({split_nsu(t)[0] for t in src_specs}):
            try:
                idx[u] = await cl.get_namespace_index(u)
            except Exception as e:  # noqa: BLE001
                if is_connection_error(e):
                    raise StageError(rep["stage"], "connection_fault", exc_text(e))
                ns_err[u] = exc_text(e)
        rep["checks"]["namespace_resolution"] = {"passed": not ns_err, "evidence": idx or ns_err}
        if ns_err:
            rep["failure"] = {"stage": rep["stage"], "kind": "source_namespace_missing", "message": ns_err}
            rep["not_executed_reason"] = "固定数据源未注册任务要求的命名空间 URI，后续检查无法执行"
            return finalize_report(rep, required)
        snodes = {t: cl.get_node(f"ns={idx[split_nsu(t)[0]]};{split_nsu(t)[1]}") for t in src_specs}
        vt = {"Float": ua.VariantType.Float, "Boolean": ua.VariantType.Boolean,
              "Int16": ua.VariantType.Int16}

        stage("neighbor_sentinel_write")
        for nb in neighbors:
            buf = bytearray(struct.pack(">f", float(nb["sentinel"])))
            s7_call(rep, f"{rep['stage']}:{nb['id']}", s7, s7.db_write, db_number, nb["byte_offset"], buf)
        if nbits:
            for off in sorted({b["byte_offset"] for b in nbits}):
                cur = bytearray(s7_call(rep, rep["stage"], s7, s7.db_read, db_number, off, 1))
                for b in [x for x in nbits if x["byte_offset"] == off]:
                    if b["sentinel"]:
                        cur[0] |= 1 << b["bit_offset"]
                    else:
                        cur[0] &= ~(1 << b["bit_offset"]) & 0xFF
                s7_call(rep, f"{rep['stage']}:byte{off}", s7, s7.db_write, db_number, off, cur)
        stage("non_target_canvas_write")
        # 非目标区域先写成已知图案：这样"目标值正确但误改其它字节/位"也能被发现，
        # 不依赖被测程序启动时刻，也不依赖固定哨兵地址。目标字节与目标位保持不动。
        cur = bytearray(s7_call(rep, rep["stage"], s7, s7.db_read, db_number, 0, db_size))
        canvas = bytearray(cur)
        for off in range(db_size):
            if off in whole:
                continue
            if off in bits:
                mask = 0
                for b in bits[off]:
                    mask |= 1 << b
                canvas[off] = (canvas_byte(off) & ~mask & 0xFF) | (cur[off] & mask)
            else:
                canvas[off] = canvas_byte(off)
        for nb in neighbors:                      # 哨兵覆盖在图案之上，保留原有邻近值检查
            canvas[nb["byte_offset"]:nb["byte_offset"] + 4] = struct.pack(">f", float(nb["sentinel"]))
        for b in nbits:
            off, bit = b["byte_offset"], b["bit_offset"]
            canvas[off] = (canvas[off] | (1 << bit)) if b["sentinel"] else (canvas[off] & ~(1 << bit) & 0xFF)
        s7_call(rep, rep["stage"], s7, s7.db_write, db_number, 0, bytearray(canvas))
        stage("baseline_read")
        baseline = bytearray(s7_call(rep, rep["stage"], s7, s7.db_read, db_number, 0, db_size))
        wrote_ok, _ = region_diff(canvas, baseline, whole, bits)
        rep["observations"]["baseline"] = {
            "db_number": db_number, "bytes": db_size, "canvas_written": True,
            "canvas_rule": "非目标字节 = (偏移 * 7 + 0x5A) & 0xFF；哨兵与目标位保留",
            "canvas_readback_mismatch": wrote_ok[:8],
            "note": "轮次开始前把非目标区域写成已知图案，之后任何与图案不同的字节或位都是误写"}
        baseline = canvas

        deadline_s = (max_cycles * cycle_ms + margin_ms) / 1000.0
        limit_s = (max_cycles * cycle_ms) / 1000.0 + 2 * POLL_S

        def decode(block, spec):
            off = spec["byte_offset"]
            if spec["type"] == "Bool":
                return bit_of(block, off, spec["bit_offset"])
            return be_real(block, off)

        all_ok, nb_ok, bit_ok, region_ok = True, True, True, True
        non_target_writes = []
        for rnd in tc["rounds"]:
            entry = {"label": rnd["label"],
                     "expected_by_location": {loc_of[i]: v for i, v in rnd["expected"].items()}}
            rep["rounds"].append(entry)
            stage(f"round:{rnd['label']}:write_source")
            for node_id, val in rnd["source"].items():
                sp = src_specs[node_id]
                v = ([f32(x) for x in val] if sp["array_length"] and sp["data_type"] == "Float"
                     else (f32(val) if sp["data_type"] == "Float" and not isinstance(val, bool) else val))
                try:
                    await snodes[node_id].write_value(ua.DataValue(ua.Variant(v, vt[sp["data_type"]])))
                    got = await snodes[node_id].read_value()
                except Exception as e:  # noqa: BLE001
                    raise StageError(rep["stage"], "connection_fault" if is_connection_error(e)
                                     else "source_write_failed", f"{node_id}: {exc_text(e)}")
                if not same_value(got, v, sp["data_type"]):
                    raise StageError(rep["stage"], "fixture_readback_mismatch",
                                     f"{node_id} 写入读回不符：{got} != {v}")
            stage(f"round:{rnd['label']}:poll_target")
            t0, matched_at, block = time.monotonic(), None, None
            while time.monotonic() - t0 <= deadline_s:
                block = bytearray(s7_call(rep, rep["stage"], s7, s7.db_read, db_number, 0, db_size))
                if all(same_value(decode(block, targets[i]), v,
                                  "Boolean" if targets[i]["type"] == "Bool" else "Float")
                       for i, v in rnd["expected"].items()):
                    matched_at = time.monotonic() - t0
                    break
                await asyncio.sleep(POLL_S)
            read_by_loc = {loc_of[i]: decode(block, targets[i]) for i in targets}
            bad = [loc_of[i] for i, v in rnd["expected"].items()
                   if not same_value(read_by_loc[loc_of[i]], v,
                                     "Boolean" if targets[i]["type"] == "Bool" else "Float")]
            nb_bad = [{"id": nb["id"], "byte_offset": nb["byte_offset"],
                       "expected": f32(nb["sentinel"]), "actual": be_real(block, nb["byte_offset"])}
                      for nb in neighbors if be_real(block, nb["byte_offset"]) != f32(nb["sentinel"])]
            bit_bad = [{"id": b["id"], "byte_offset": b["byte_offset"], "bit_offset": b["bit_offset"],
                        "expected": bool(b["sentinel"]),
                        "actual": bit_of(block, b["byte_offset"], b["bit_offset"])}
                       for b in nbits
                       if bit_of(block, b["byte_offset"], b["bit_offset"]) is not bool(b["sentinel"])]
            byte_changes, bit_changes = region_diff(baseline, block, whole, bits)
            for c in byte_changes:
                item = {"round": rnd["label"], "location": f"{db_number}/{c['byte_offset']}",
                        "byte_offset": c["byte_offset"], "before": c["before"], "after": c["after"]}
                if c["byte_offset"] + 4 <= len(block):
                    val = be_real(block, c["byte_offset"])
                    hit = [loc for loc, v in entry["expected_by_location"].items()
                           if isinstance(v, (int, float)) and not isinstance(v, bool) and f32(v) == val]
                    if hit:
                        item["expected_value_of"] = hit
                        item["decoded_real"] = val
                non_target_writes.append(item)
            for c in bit_changes:
                non_target_writes.append({"round": rnd["label"],
                                          "location": f"{db_number}/{c['byte_offset']}.{c['bits']}",
                                          "byte_offset": c["byte_offset"], "bits": c["bits"],
                                          "before": c["before"], "after": c["after"]})
            r_ok = matched_at is not None and matched_at <= limit_s
            all_ok &= r_ok
            nb_ok &= not nb_bad
            bit_ok &= not bit_bad and not bit_changes
            region_ok &= not byte_changes and not bit_changes
            entry.update({"read_by_location": read_by_loc,
                          "latency_s": None if matched_at is None else round(matched_at, 3),
                          "within_limit": r_ok, "mismatched_locations": bad, "mismatched_count": len(bad),
                          "neighbors_changed": nb_bad, "neighbor_bits_changed": bit_bad,
                          "bytes_changed_outside_targets": byte_changes,
                          "bits_changed_outside_targets": bit_changes})
            log(json.dumps({"round": rnd["label"], "within_limit": r_ok, "latency_s": entry["latency_s"],
                            "mismatched": len(bad), "outside_bytes": len(byte_changes),
                            "outside_bits": len(bit_changes)}, ensure_ascii=False))

        stage("judge")
        rep["non_target_writes"] = non_target_writes[:MAX_REPORTED_CHANGES]
        values_ok = bool(rep["rounds"]) and all(r.get("mismatched_count") == 0 for r in rep["rounds"])
        rep["checks"]["values_all_points"] = {
            "passed": values_ok,
            "evidence": [{"round": r["label"], "mismatched": r["mismatched_count"],
                          "examples": [{"location": loc, "expected": r["expected_by_location"].get(loc),
                                        "read": r["read_by_location"].get(loc)}
                                       for loc in r["mismatched_locations"][:5]]} for r in rep["rounds"]]}
        rep["checks"]["continuous_update"] = {
            "passed": all_ok, "evidence": [{"round": r["label"], "latency_s": r.get("latency_s"),
                                            "within_limit": r.get("within_limit")} for r in rep["rounds"]]}
        rep["checks"]["address_and_type"] = {
            "passed": values_ok and rep["checks"]["db_size_matches_config"]["passed"],
            "evidence": {"note": "按目标绑定的数据块号、字节偏移、位偏移与大端 Real 编码独立解码后逐项比较",
                         "locations": {i: loc_of[i] for i in sorted(targets)}}}
        if "neighbor_bytes_unchanged" in required:
            rep["checks"]["neighbor_bytes_unchanged"] = {
                "passed": nb_ok and bool(neighbors),
                "evidence": [{"round": r["label"], "changed": r.get("neighbors_changed")}
                             for r in rep["rounds"]]}
        if "bit_write_protection" in required:
            rep["checks"]["bit_write_protection"] = {
                "passed": bit_ok and bool(nbits),
                "evidence": [{"round": r["label"], "sentinel_bits_changed": r.get("neighbor_bits_changed"),
                              "other_bits_changed": r.get("bits_changed_outside_targets")}
                             for r in rep["rounds"]]}
        if "non_target_region_unchanged" in required:
            rep["checks"]["non_target_region_unchanged"] = {
                "passed": region_ok,
                "evidence": [{"round": r["label"], "bytes": r.get("bytes_changed_outside_targets"),
                              "bits": r.get("bits_changed_outside_targets")} for r in rep["rounds"]],
                "note": "整个数据块与写入前基线比较；允许变化的位置由本任务目标地址推导，见 observations.allowed_regions"}
        if "array_read_and_split" in required:
            rep["checks"]["array_read_and_split"] = {
                "passed": values_ok,
                "evidence": "源侧整组写入定长数组，目标侧按下标逐元素比较各自字节"}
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
            except Exception as e:  # noqa: BLE001
                closing.append(f"s7_disconnect: {exc_text(e)}")
        if closing:
            rep["closing_errors"] = closing
    return finalize_report(rep, required)

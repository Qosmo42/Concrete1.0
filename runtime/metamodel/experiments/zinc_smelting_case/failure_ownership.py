#!/usr/bin/env python3
"""功能检查未通过时判断修改对象（通用，测试工具，不是 Agent 生成程序，不进图谱）。

预期属性取自任务上下文：每个目标地址的目标绑定（local_type、array_length）。按目标协议选择属性规则，
与验证报告中实际读到的属性逐项比较，每项结果为 match、mismatch、unobserved（未观测）或 not_judged（不作判断）：
- 未观测的属性既不算符合也不算不符，本身不能作为修改任何程序的依据；已观测且不符才是依据；
- OPC UA：建节点属性（存在性、DataType、ValueRank、ArrayDimensions）已观测且不符 → 目标服务程序；
- Siemens S7：目标对象所在数据块的注册与大小（预期取自目标绑定 binding_json 的数据块号与目标部署参数 params_json 的
  字节数，实际取自验证客户端对该数据块的大小探测结论）已观测且不符 → 目标服务程序；探测结论无法归类时不作判断。

失败点位逐个判断，只使用该点位自己的观测（属性、各轮读值、读取错误、设定值隔离命中、超时轮次）：
- 该点位有已观测且不符的建节点属性 → 目标服务程序；
- 该点位自身有数值类失败（读值不符、超时或出现源侧设定值），且自身的目标值在验证期间发生变化或出现源侧设定值，
  说明确实在被写入但结果不对 → 转换器；已观测的当前值类型不符且该点位在更新 → 转换器；
- 其余（例如该点位始终不更新、只有属性检查未通过而已观测属性没有不符项、只有读取失败）→ 该点位无法确定，
  不借用其他点位的变化。
全局的明确证据保留原有判断：命名空间解析失败、写入被目标服务端按权限拒绝 → 目标服务程序；验证期间转换器进程退出 → 转换器。
汇总：有点位指向目标服务程序时先修目标服务程序；否则有点位指向转换器时修转换器，同时列出无法确定的点位；
没有任何点位或全局证据时，修改对象为无法确定（owner 为 None）。
属性规则只用于对应协议；没有规则的协议不要求验证报告提供节点属性。
不含任务编号、检查项编号、节点地址、字段名、数组长度或测试值的特判。
"""
from __future__ import annotations

import json
import struct

TARGET_PROGRAM = "storage_server"
CONVERTER = "converter"
# 单精度浮点类型名（OPC UA Float、S7 Real 等）：比较预期值与读回值时按 32 位往返比较
FLOAT32_TYPE_NAMES = {"float", "real", "float32", "single"}


def target_bindings(ctx):
    """任务上下文中的全部目标绑定：{协议地址: 绑定}。"""
    out = {}
    for pt in ctx.get("points") or []:
        b = pt.get("target_binding") or {}
        if b.get("address"):
            out.setdefault(b["address"], b)
    for d in ctx.get("directed_mappings") or []:
        for o in d.get("outputs") or []:
            b = o.get("binding") or {}
            if b.get("address"):
                out.setdefault(b["address"], b)
    return out


# ── OPC UA 节点属性规则 ───────────────────────────────────────────────────
def _opcua_variant_type(local_type):
    from asyncua import ua
    if not local_type:
        return None
    return next((m for m in ua.VariantType if m.name.lower() == str(local_type).lower()), None)


def opcua_expected(ctx):
    """目标绑定给出 array_length 时为定长一维数组（ValueRank 1，ArrayDimensions [长度]），否则为标量
    （ValueRank -1，没有 ArrayDimensions）；DataType 为 local_type 对应的内置类型 NodeId。"""
    out = {}
    for addr, b in target_bindings(ctx).items():
        vt = _opcua_variant_type(b.get("local_type"))
        n = b.get("array_length")
        try:
            parent = (json.loads(b.get("binding_json") or "{}") or {}).get("parent_object")
        except (TypeError, ValueError):
            parent = None
        out[addr] = {"local_type": b.get("local_type"), "variant_type": vt.name if vt else None,
                     "data_type_nodeid": f"i={vt.value}" if vt else None,
                     "value_rank": 1 if n is not None else -1,
                     "array_dimensions": [int(n)] if n is not None else None,
                     "parent_object": parent,
                     "basis": "目标绑定 local_type、array_length 与 binding_json.parent_object"}
    return out


def _dims(v):
    if v in (None, [], ()):
        return None
    try:
        return [int(x) for x in v]
    except (TypeError, ValueError):
        return v


def _attr(attribute, status, expected=None, actual=None, owner=None, note=None):
    d = {"attribute": attribute, "status": status, "expected": expected, "actual": actual}
    if owner:
        d["owner"] = owner
    if note:
        d["note"] = note
    return d


def opcua_compare(exp, act):
    """逐项比较，返回属性结果列表。
    - DataType、ValueRank、当前值 Variant 类型：键缺失或值为 None 视为未观测（这些属性存在时不会为空）；
    - ArrayDimensions：键存在即为已观测，null 或空列表表示没有维度（标量节点的合法取值）；键缺失为未观测；
    - 节点读取失败时只报告存在性不符，其余属性无从观测。"""
    if act.get("read_error"):
        return [_attr("节点存在且可读", "mismatch", True, act["read_error"], TARGET_PROGRAM)]
    out = []
    if exp["data_type_nodeid"] is None:
        out.append(_attr("DataType", "not_judged", None, act.get("data_type_nodeid"),
                         note=f"任务元素类型 {exp['local_type']!r} 无法对应到 OPC UA 内置类型，DataType 与 Variant 类型不作判断"))
    elif act.get("data_type_nodeid") is None:
        out.append(_attr("DataType", "unobserved", exp["data_type_nodeid"]))
    else:
        ok = act["data_type_nodeid"] == exp["data_type_nodeid"]
        out.append(_attr("DataType", "match" if ok else "mismatch", exp["data_type_nodeid"], act["data_type_nodeid"],
                         None if ok else TARGET_PROGRAM))
    if act.get("value_rank") is None:
        out.append(_attr("ValueRank", "unobserved", exp["value_rank"]))
    else:
        ok = act["value_rank"] == exp["value_rank"]
        out.append(_attr("ValueRank", "match" if ok else "mismatch", exp["value_rank"], act["value_rank"],
                         None if ok else TARGET_PROGRAM))
    if "array_dimensions" not in act:
        out.append(_attr("ArrayDimensions", "unobserved", exp["array_dimensions"]))
    else:
        ok = _dims(act["array_dimensions"]) == exp["array_dimensions"]
        out.append(_attr("ArrayDimensions", "match" if ok else "mismatch", exp["array_dimensions"],
                         act["array_dimensions"], None if ok else TARGET_PROGRAM))
    if exp.get("parent_object"):
        if "parent_object" not in act:
            out.append(_attr("父 Object", "unobserved", exp["parent_object"]))
        else:
            ok = act["parent_object"] == exp["parent_object"]
            out.append(_attr("父 Object", "match" if ok else "mismatch", exp["parent_object"],
                             act["parent_object"], None if ok else TARGET_PROGRAM))
    if exp["variant_type"] is None:
        out.append(_attr("当前值的 Variant 类型", "not_judged", None, act.get("variant_type")))
    elif act.get("variant_type") is None:
        out.append(_attr("当前值的 Variant 类型", "unobserved", exp["variant_type"]))
    else:
        ok = act["variant_type"] == exp["variant_type"]
        out.append(_attr("当前值的 Variant 类型", "match" if ok else "mismatch", exp["variant_type"], act["variant_type"],
                         None if ok else "written_value"))
    return out


# ── S7 数据块属性规则 ─────────────────────────────────────────────────────
def _json_obj(text):
    try:
        v = json.loads(text or "{}")
    except (TypeError, ValueError):
        return {}
    return v if isinstance(v, dict) else {}


def s7_expected(ctx):
    """每个目标地址所在的数据块：数据块号、字节偏移与长度取自目标绑定 binding_json，数据块字节数取自目标部署参数
    params_json。"""
    pj = _json_obj(((ctx.get("target") or {}).get("profile") or {}).get("params_json"))
    out = {}
    for addr, b in target_bindings(ctx).items():
        bj = _json_obj(b.get("binding_json"))
        out[addr] = {"local_type": b.get("local_type"), "db_number": bj.get("db_number"),
                     "byte_offset": bj.get("byte_offset"), "size_bytes": bj.get("size_bytes"),
                     "db_size_bytes": pj.get("db_size_bytes"),
                     "basis": "目标绑定 binding_json 的数据块号与字节范围、目标部署参数 params_json 的数据块字节数"}
    return out


# 数据块大小探测结论 → (比较结果, 实际情况说明)
S7_DB_SIZE_VERDICTS = {
    "matches_config": ("match", "已注册，大小与部署参数一致"),
    "provided_smaller_than_config": ("mismatch", "已注册，但小于部署参数给出的字节数"),
    "provided_larger_than_config": ("mismatch", "已注册，但大于部署参数给出的字节数"),
    "db_not_registered": ("mismatch", "未注册"),
}


def s7_compare(exp, act):
    """数据块注册与大小：探测结论缺失为未观测；结论无法归类（例如探测时出现未识别的异常）不作判断。"""
    attribute = "目标对象所在数据块的注册与大小"
    want = f"DB{exp.get('db_number')} 已注册，大小为 {exp.get('db_size_bytes')} 字节"
    verdict = act.get("db_size_verdict")
    if verdict is None:
        return [_attr(attribute, "unobserved", want)]
    if verdict not in S7_DB_SIZE_VERDICTS:
        return [_attr(attribute, "not_judged", want, verdict, note=f"数据块大小探测结论 {verdict!r} 无法归类，不作判断")]
    status, text = S7_DB_SIZE_VERDICTS[verdict]
    return [_attr(attribute, status, want, f"DB{exp.get('db_number')} {text}（{verdict}）",
                  None if status == "match" else TARGET_PROGRAM)]


ATTRIBUTE_RULES = {
    "OPC UA": {"expected": opcua_expected, "compare": opcua_compare,
               "evidence_keys": ("data_type_nodeid", "value_rank", "array_dimensions", "variant_type",
                                 "parent_object", "read_error"),
               "namespace_check_ids": ("namespace_resolution",),
               "write_rejection_codes": ("BadNotWritable", "BadUserAccessDenied")},
    # S7 服务端的越界与数据块不存在错误也可能由客户端写错位置引起，不作为写入被拒的依据
    "Siemens S7": {"expected": s7_expected, "compare": s7_compare, "evidence_keys": ("db_size_verdict",),
                   "namespace_check_ids": (), "write_rejection_codes": ()},
}


# ── 观测整理 ─────────────────────────────────────────────────────────────
def collect_attribute_evidence(report, keys):
    """验证报告各检查项证据里按地址给出的属性观测（不依赖检查项编号）。只收录实际出现的键，
    缺失的键保持缺失，以便区分未观测；同时记录该地址出现在哪些检查项、哪些检查项对它判为未通过。"""
    out = {}
    for cid, c in (report.get("checks") or {}).items():
        ev = c.get("evidence") if isinstance(c, dict) else None
        if not isinstance(ev, dict):
            continue
        for addr, v in ev.items():
            if isinstance(v, dict) and any(k in v for k in keys):
                slot = out.setdefault(addr, {"from_checks": [], "failed_checks": []})
                slot.update({k: v[k] for k in keys if k in v})
                slot["from_checks"].append(cid)
                if v.get("passed", c.get("passed")) is False:
                    slot["failed_checks"].append(cid)
    return out


def values_changed(report):
    """各轮最后读值是否发生过变化：{地址: bool}。只有一轮或没有读值时为 False。"""
    return {addr: o["changed"] for addr, o in point_observations(report, {}).items()}


def _f32(x):
    return struct.unpack(">f", struct.pack(">f", float(x)))[0]


def values_match(expected, got, local_type=None):
    """按目标绑定的元素类型比较预期值与读回值：单精度类型按 32 位往返比较，其余按值相等；数组要求长度一致并逐元素比较。"""
    if isinstance(expected, (list, tuple)):
        return isinstance(got, (list, tuple)) and len(got) == len(expected) and all(
            values_match(e, g, local_type) for e, g in zip(expected, got))
    if isinstance(got, (list, tuple)):
        return False
    if isinstance(expected, bool) or isinstance(got, bool):
        return type(expected) is type(got) and expected == got
    if isinstance(expected, (int, float)) and isinstance(got, (int, float)):
        if str(local_type or "").lower() in FLOAT32_TYPE_NAMES:
            try:
                return _f32(expected) == _f32(got)
            except (OverflowError, struct.error):
                return False
        return expected == got
    return expected == got


def _numbers(v):
    items = v if isinstance(v, (list, tuple)) else [v]
    return [x for x in items if isinstance(x, (int, float)) and not isinstance(x, bool)]


def point_observations(report, bindings):
    """逐点位整理验证记录，每个点位只含自己的观测：各轮有效读值、与预期相符和不符的轮次、
    验证客户端判定超时的轮次、读取错误轮次、出现源侧设定值（隔离值）的轮次。"""
    obs = {}
    for idx, r in enumerate(report.get("rounds") or [], 1):
        expected = r.get("expected") or {}
        last = r.get("last_read") or {}
        errors = r.get("node_read_errors") or {}
        iso = _numbers(r.get("isolation_values_found") or [])
        late = r.get("latency_s") is not None and r.get("within_limit") is False
        for addr in sorted(set(expected) | set(last) | set(errors)):
            o = obs.setdefault(addr, {"reads": [], "matched_rounds": [], "mismatched_rounds": [], "late_rounds": [],
                                      "read_error_rounds": [], "isolation_rounds": []})
            got = last.get(addr)
            read_failed = addr in errors or (isinstance(got, str) and got.startswith("read_error"))
            if read_failed:
                o["read_error_rounds"].append(idx)
            elif addr in last:
                o["reads"].append(got)
            if addr in expected and not read_failed:
                if values_match(expected[addr], got, (bindings.get(addr) or {}).get("local_type")):
                    o["matched_rounds"].append(idx)
                    if late:
                        o["late_rounds"].append(idx)
                else:
                    o["mismatched_rounds"].append(idx)
            if iso and not read_failed and any(x in iso for x in _numbers(got)):
                o["isolation_rounds"].append(idx)
    for o in obs.values():
        o["changed"] = len({json.dumps(x, sort_keys=True, default=str) for x in o["reads"]}) > 1
        o["failed"] = bool(o["mismatched_rounds"] or o["late_rounds"] or o["read_error_rounds"] or o["isolation_rounds"])
    return obs


def _problems(p):
    parts = []
    if p.get("mismatched_rounds"):
        parts.append(f"第 {p['mismatched_rounds']} 轮读值与预期不符")
    if p.get("late_rounds"):
        parts.append(f"第 {p['late_rounds']} 轮超过更新时限")
    if p.get("isolation_rounds"):
        parts.append(f"第 {p['isolation_rounds']} 轮出现源侧设定值")
    if p.get("read_error_rounds"):
        parts.append(f"第 {p['read_error_rounds']} 轮读取失败")
    return "，".join(parts) or "所在检查项未通过"


def judge_point(addr, node, p):
    """只用该点位自己的观测给出 (修改对象, 依据类别, 理由)。
    归转换器需要同一点位同时满足：自身有数值类失败（读值不符、超时或出现源侧设定值），且有被写入的迹象
    （读值在各轮变化或出现源侧设定值）；只有属性检查未通过而已观测属性没有不符项、或只有读取失败时，无法确定。"""
    attrs = (node or {}).get("attributes", [])
    mism = [m for m in attrs if m["status"] == "mismatch"]
    server = [m for m in mism if m.get("owner") == TARGET_PROGRAM]
    written = [m for m in mism if m.get("owner") == "written_value"]
    unobserved = [m["attribute"] for m in attrs if m["status"] == "unobserved"] or (node or {}).get("unobserved") or []
    p = p or {}
    value_failed = bool(p.get("mismatched_rounds") or p.get("late_rounds") or p.get("isolation_rounds"))
    being_written = bool(p.get("changed") or p.get("isolation_rounds"))
    if server:
        desc = "；".join(f"{m['attribute']} 期望 {m['expected']}，实际 {m['actual']}" for m in server)
        return TARGET_PROGRAM, "node_attributes", f"{addr} 已观测的建节点属性不符：{desc}"
    if written and p.get("changed"):
        desc = "；".join(f"{m['attribute']} 期望 {m['expected']}，实际 {m['actual']}" for m in written)
        return CONVERTER, "written_value_type", f"{addr} 的目标值在验证期间持续被写入，但 {desc}"
    if value_failed and being_written:
        how = "发生变化" if p.get("changed") else "出现源侧设定值"
        return CONVERTER, "values_written_but_wrong", f"{addr} 自身的目标值在验证期间{how}，说明确实在被写入，但{_problems(p)}"
    if value_failed:
        reason = f"{addr} 自身的目标值在验证期间没有变化（{_problems(p)}），无法区分转换器未写入与写入未生效"
    elif p.get("read_error_rounds"):
        reason = f"{addr} {_problems(p)}，没有已观测的属性不符项，读取失败本身不指向某一程序"
    else:
        reason = f"{addr} 的读值没有数值类失败，未通过的是属性检查，但已观测的属性没有不符项"
    if unobserved:
        reason += f"；属性 {unobserved} 未观测，不作为依据"
    return None, "undetermined", reason


def decide_owner(ctx, report, converter_log="", alive=None):
    proto = ((ctx.get("target") or {}).get("protocol") or {}).get("name")
    rule = ATTRIBUTE_RULES.get(proto)
    bindings = target_bindings(ctx)
    fset = set(report.get("failed_checks") or []) | set(report.get("missing_checks") or [])
    out = {"target_protocol": proto, "failed_or_missing": sorted(fset)}
    nodes = {}
    if rule is None:
        out["attribute_rule"] = {"applicable": False,
                                 "reason": f"目标协议 {proto!r} 没有节点属性规则，不要求验证报告提供节点属性"}
    else:
        expected = rule["expected"](ctx)
        actual = collect_attribute_evidence(report, rule["evidence_keys"])
        listed = []
        for addr, exp in expected.items():
            act = actual.get(addr)
            if act is None:
                n = {"address": addr, "expected": exp, "actual": None, "attributes": [], "mismatches": [],
                     "unobserved": ["全部"], "notes": ["验证报告没有该节点的属性观测"], "attribute_check_failed": False}
            else:
                attrs = rule["compare"](exp, act)
                n = {"address": addr, "expected": exp, "actual": act, "attributes": attrs,
                     "mismatches": [m for m in attrs if m["status"] == "mismatch"],
                     "unobserved": [m["attribute"] for m in attrs if m["status"] == "unobserved"],
                     "notes": [m["note"] for m in attrs if m.get("note")],
                     "attribute_check_failed": bool(act.get("failed_checks"))}
            nodes[addr] = n
            listed.append(n)
        out["attribute_rule"] = {"applicable": True, "protocol": proto, "nodes": listed}
    points = point_observations(report, bindings)
    out["values_changed"] = {a: p["changed"] for a, p in points.items()}
    failing = {a for a, p in points.items() if p["failed"]}
    failing |= {a for a, n in nodes.items() if n["mismatches"] or n["attribute_check_failed"]}
    verdicts = {a: judge_point(a, nodes.get(a), points.get(a)) for a in sorted(failing)}
    out["failing_points"] = sorted(failing)
    out["point_verdicts"] = {a: {"owner": v[0], "basis": v[1], "reason": v[2]} for a, v in verdicts.items()}
    out["undetermined_points"] = sorted(a for a, v in verdicts.items() if v[0] is None)

    def done(owner, basis, reason):
        out.update(owner=owner, basis=basis, reason=reason)
        return out

    if not fset:
        return done(None, "no_failure", "没有未通过或未执行的功能检查项")
    if rule and set(rule["namespace_check_ids"]) & fset:
        return done(TARGET_PROGRAM, "namespace", "目标服务器上未能按任务给出的命名空间 URI 解析出命名空间")
    server_points = [a for a, v in verdicts.items() if v[0] == TARGET_PROGRAM]
    if server_points:
        return done(TARGET_PROGRAM, "node_attributes",
                    "目标节点已观测的建节点属性与任务要求不符：" + "；".join(verdicts[a][2] for a in server_points))
    if rule:
        codes = [c for c in rule["write_rejection_codes"] if c in (converter_log or "")]
        if codes:
            return done(TARGET_PROGRAM, "write_rejected", f"转换器的写入被目标服务端以 {codes} 拒绝")
    # 非目标位置发生变化只作为证据记录：转换器与目标服务程序都是被测程序，都可能写错位置，
    # 单凭"谁应当决定写入位置"推断实际写入者属于按职责推断，不作为确定修改对象的依据。
    nt = report.get("non_target_writes") or []
    if nt:
        out["non_target_writes"] = nt[:8]
        out["non_target_write_note"] = (
            "目标数据块中非目标位置发生变化；转换器与目标服务程序都可能写入该区域，"
            "现有观测不能确定实际写入者，只作为证据记录，不据此指定修改对象")
    if (alive or {}).get(CONVERTER) is False:
        return done(CONVERTER, "converter_exited", "验证期间转换器进程退出")
    conv_points = [a for a, v in verdicts.items() if v[0] == CONVERTER]
    if conv_points:
        reason = "；".join(verdicts[a][2] for a in conv_points)
        if out["undetermined_points"]:
            reason += f"。另有点位 {out['undetermined_points']} 缺少指向某一程序的观测，未据其他点位推断"
        return done(CONVERTER, verdicts[conv_points[0]][1], reason)
    if not failing:
        extra = ("；另有非目标位置变化 " + "、".join(str(x.get("location")) for x in nt[:5])) if nt else ""
        return done(None, "undetermined",
                    "未通过的检查项无法关联到任何点位的观测，信息不足，无法确定修改对象" + extra)
    return done(None, "undetermined", "失败点位都缺少指向某一程序的观测，无法确定修改对象："
                + "；".join(verdicts[a][2] for a in out["undetermined_points"]))

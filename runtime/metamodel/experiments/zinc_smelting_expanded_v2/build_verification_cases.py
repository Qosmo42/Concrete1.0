#!/usr/bin/env python3
"""由已审核的扩展点位表生成验证用例（测试工具输入，不是生成输入，不进图谱、不进提示词）。

取值规则：
- 有已确认上下限的字段，取值落在该范围内；
- 运行工况识别码保留原资料给出的 0 至 4，取排列并逐轮轮换，使每个点位的多轮取值组合互不相同；
- 布尔量按轮次取不同真值组合；
- 没有确认范围的字段（本数据集中只有布尔量）只做类型与位编码测试，标为 tool_test_encoding_value，
  不写成现场运行范围。
- 隔离与邻位哨兵取自任务之外、但在容量内的地址：Modbus 取本轮排除的 D320（PDU 319）与未分配地址，
  S7 取目标字节之间的空档、原表最大偏移处以及同字节的其它位。

用法：python3 build_verification_cases.py [--out verification_cases.json]
"""
from __future__ import annotations

import argparse
import csv
import json
import struct
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
DS = REPO / "dataset/zinc_smelting_case/expanded_v2"


def f32(x):
    return struct.unpack(">f", struct.pack(">f", float(x)))[0]


def rows(name):
    with open(DS / name, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


class FloatValues:
    """在已确认范围内为每个点位取三轮取值。

    同一范围内的多个点位分到互不相同的位置，使串值、元素错位与成员互换能够被发现；
    三轮取值互不相同，用于发现不更新。取值一律落在点位表给出的上下限内，
    并刻意避开整数，使"测试值不得出现在提示词里"的检查能够按值区分。"""

    def __init__(self, rows_in_order):
        rank, groups = {}, {}
        for key, r in rows_in_order:
            lo, hi = num(r["lower_limit"]), num(r["upper_limit"])
            if lo is None or hi is None:
                continue
            g = groups.setdefault((lo, hi), [])
            rank[key] = (lo, hi, len(g))
            g.append(key)
        self.values = {}
        used = [set(), set(), set()]        # 每轮已用取值，全局去重
        for key, (lo, hi, j) in rank.items():
            n = len(groups[(lo, hi)])
            span = (hi - lo) if hi > lo else 1.0
            f1 = (j + 0.37) / (n + 0.74)      # 取非整数位置，使测试值带小数、便于泄漏检查区分
            base = (f1, 0.5 * f1 + 0.24, 0.5 * f1 + 0.47)
            vals = []
            for k, f in enumerate(base):
                for step in range(0, 40):
                    ff = min(0.98, max(0.02, f + step * 0.0065 * (1 if step % 2 else -1)))
                    v = f32(round(lo + span * ff, 4))
                    if v not in used[k]:
                        break
                used[k].add(v)
                vals.append(v)
            if vals[0] == vals[2]:          # 三轮之间必须可区分
                v = f32(round(lo + span * max(0.02, base[2] - 0.07), 4))
                used[2].discard(vals[2])
                vals[2] = v
                used[2].add(v)
            self.values[key] = vals

    def three(self, key):
        return list(self.values[key])


def modbus_source(r):
    if r["exp_addr_area"] == "coils":
        return {"area": "coils", "pdu": int(r["exp_addr_start"]), "bit_count": 1,
                "encoding": "coil_bit"}
    enc = "float32_abcd" if r["member_type"] == "Float32" else "int16_signed_be"
    return {"area": "holding_registers", "pdu": int(r["exp_addr_start"]),
            "register_count": int(r["exp_addr_count"]), "encoding": enc}


def s7_target(r):
    t = {"db_number": int(r["s7_db_number"]), "byte_offset": int(r["s7_byte_offset"])}
    if r["s7_bit_offset"] != "":
        t.update({"bit_offset": int(r["s7_bit_offset"]), "size_bytes": 1, "type": "Bool"})
    else:
        t.update({"size_bytes": int(r["exp_addr_count"]), "type": "Real"})
    return t


ROUND_LABELS = ("round_one_distinct", "round_two_single_change", "round_three_all_change",
                "round_four_discrete_toggle")
N_ROUNDS = len(ROUND_LABELS)


def float_seq(vals, changes_in_round_two):
    """浮点四轮取值：第二轮只有被指定的字段变化，第四轮保持第三轮取值（第四轮专查离散量）。"""
    v1, v2, v3 = vals
    return [v1, v2 if changes_in_round_two else v1, v3, v3]


def bool_seq(idx):
    """开关量四轮取值：每个都经历真值与假值；相邻开关量取互补序列，互换即可发现。
    第二轮与第一轮相同，保留单字段变化检查。"""
    first = (idx % 2 == 0)
    return [first, first, not first, first]


def code_seq(base, step):
    """工况码四轮取值：保留原资料给出的 0 至 4；不同字段的起点与步长不同，互换即可发现。
    第二轮与第一轮相同，保留单字段变化检查。"""
    return [base % 5, base % 5, (base + step) % 5, (base + 2 * step) % 5]


def build():
    mb = rows("modbus_points.csv")
    s7 = rows("s7_points.csv")
    ua = rows("opcua_points.csv")
    req = json.loads((DS / "conversion_requirements.json").read_text(encoding="utf-8"))
    UAT = {r["business_data_id"]: r for r in ua if r["endpoint_role"] == "opcua_m2u_target"}
    UAS = {r["business_data_id"]: r for r in ua if r["endpoint_role"] == "opcua_u2s_source"}
    INT_ORDER = (1, 3, 0, 4, 2)                    # 工况码排列，逐轮轮换
    FV_MB = FloatValues([(r["business_data_id"], r) for r in mb if r["member_type"] == "Float32"])
    FV_S7 = FloatValues([(r["business_data_id"], r) for r in s7 if r["member_type"] == "Float32"])
    tasks = {}

    # ── M2U-A：70 个独立标量（Float32 63、Int16 5、Boolean 2）────────────
    scal = [r for r in mb if r["task_id"] == "M2U-A"]
    targets, rounds = [], [{"label": ROUND_LABELS[i], "source": {}, "expected": {}} for i in range(N_ROUNDS)]
    n_int = n_bool = 0
    for i, r in enumerate(scal):
        bid = r["business_data_id"]
        t = UAT[bid]
        entry = {"id": bid, "kind": "scalar", "member_type": r["member_type"],
                 "source": modbus_source(r), "target_node": t["opcua_node_id"],
                 "data_type": t["member_type"], "value_rank": -1,
                 "source_point_id": r["source_point_id"]}
        if r["member_type"] == "Float32":
            vals = float_seq(FV_MB.three(bid), changes_in_round_two=(i == 0))
            entry["value_basis"] = "in_confirmed_range"
        elif r["member_type"] == "Int16":
            vals = code_seq(INT_ORDER[n_int % len(INT_ORDER)], 1 + n_int % 3)
            entry["value_basis"] = "in_confirmed_range"     # 工况码 0 至 4
            n_int += 1
        else:
            vals = bool_seq(n_bool)
            entry["value_basis"] = "tool_test_encoding_value"
            n_bool += 1
        targets.append(entry)
        for k in range(N_ROUNDS):
            rounds[k]["source"][bid] = vals[k]
            rounds[k]["expected"][t["opcua_node_id"]] = vals[k]
    if len(rounds) > 1:
        rounds[1]["note"] = "只改第一个点位，其余保持第一轮取值：用于发现串值与不更新"
    if len(rounds) > 3:
        rounds[3]["note"] = "浮点保持第三轮取值，只改开关量与工况码：用于发现固定输出与同类型字段互换"
    tasks["M2U-A"] = {
        "direction": "M2U", "word_order": "ABCD",
        "config_refs": {"source": "simulation_config.modbus_source",
                        "target": "simulation_config.opcua_m2u_target"},
        "targets": targets, "rounds": rounds,
        "isolation": {"holding_registers": [{"id": "MB-D320-excluded", "pdu": 319, "register_count": 2,
                                             "value": 987.625,
                                             "note": "本轮排除的点位，转换器不应读取或转发"},
                                            {"id": "unassigned-1998", "pdu": 1998, "register_count": 2,
                                             "value": 654.375}],
                      "coils": [{"id": "unassigned-coil-1001", "pdu": 1001, "value": True}]},
        "checks": ["address_and_type", "values_all_points", "continuous_update", "isolation",
                   "namespace_resolution"],
    }

    # ── M2U-B：两个数组 + 两个结构体 ───────────────────────────────────
    comp = {c["logical_point_id"]: c for c in req["composite_points"]}
    MB = {r["business_data_id"]: r for r in mb}
    targets, rounds = [], [{"label": ROUND_LABELS[i], "source": {}, "expected": {}} for i in range(N_ROUNDS)]
    for lp in ("CoStirrerSpeed", "CoFeederSpeed"):
        c = comp[lp]
        first = UAT[c["source_definition"]["members"][0]["business_data_id"]]
        elements = []
        for m in c["source_definition"]["members"]:
            r = MB[m["business_data_id"]]
            vals = float_seq(FV_MB.three(m["business_data_id"]),
                             changes_in_round_two=(m["array_index"] == 2))
            elements.append({"index": m["array_index"], "id": m["business_data_id"],
                             "source": modbus_source(r), "value_basis": "in_confirmed_range"})
            for k in range(N_ROUNDS):
                rounds[k]["source"][m["business_data_id"]] = vals[k]
        targets.append({"logical_point_id": lp, "kind": "array", "target_node": first["opcua_node_id"],
                        "data_type": first["member_type"], "value_rank": 1,
                        "array_length": c["member_count"], "elements": elements})
    for lp in ("Cu1Status", "Cu2Status"):
        c = comp[lp]
        members = []
        for m in c["source_definition"]["members"]:
            r = MB[m["business_data_id"]]
            t = UAT[m["business_data_id"]]
            name = m["struct_member_name"]
            if r["member_type"] == "Float32":
                vals = float_seq(FV_MB.three(m["business_data_id"]),
                                 changes_in_round_two=(name == "potential" and lp == "Cu1Status"))
                basis = "in_confirmed_range"
            else:
                # 两个结构体的工况码取不同起点与步长，互换成员即可发现
                n_struct = ("Cu1Status", "Cu2Status").index(lp)
                vals = code_seq(1 + 2 * n_struct, 1 + n_struct)
                basis = "in_confirmed_range"
            members.append({"name": name, "id": m["business_data_id"], "source": modbus_source(r),
                            "target_node": t["opcua_node_id"], "data_type": t["member_type"],
                            "value_rank": -1, "value_basis": basis})
            for k in range(N_ROUNDS):
                rounds[k]["source"][m["business_data_id"]] = vals[k]
        targets.append({"logical_point_id": lp, "kind": "object",
                        "parent_object": c["target_definition"]["parent_object"], "members": members})
    for k in range(N_ROUNDS):
        for tg in targets:
            if tg["kind"] == "array":
                rounds[k]["expected"][tg["target_node"]] = [
                    rounds[k]["source"][e["id"]] for e in sorted(tg["elements"], key=lambda x: x["index"])]
            else:
                for m in tg["members"]:
                    rounds[k]["expected"][m["target_node"]] = rounds[k]["source"][m["id"]]
    if len(rounds) > 1:
        rounds[1]["note"] = "只改数组下标 2 与 Cu1Status.potential：用于发现元素错位与成员串值"
    if len(rounds) > 3:
        rounds[3]["note"] = "两个结构体的工况码按不同步长轮换：互换两个 condition_code 即可发现"
    tasks["M2U-B"] = {
        "direction": "M2U", "word_order": "ABCD",
        "config_refs": {"source": "simulation_config.modbus_source",
                        "target": "simulation_config.opcua_m2u_target"},
        "targets": targets, "rounds": rounds,
        "isolation": {"holding_registers": [{"id": "unassigned-1998", "pdu": 1998, "register_count": 2,
                                             "value": 321.5}], "coils": []},
        "checks": ["address_and_type", "array_length_and_order", "object_members", "values_all_points",
                   "continuous_update", "isolation", "namespace_resolution"],
    }

    # ── U2S-A：4 个 Real + 2 个位开关量 ─────────────────────────────────
    S7 = {r["business_data_id"]: r for r in s7}
    points, rounds = [], [{"label": ROUND_LABELS[i], "source": {}, "expected": {}} for i in range(N_ROUNDS)]
    n_bool = 0
    for i, r in enumerate([x for x in s7 if x["task_id"] == "U2S-A"]):
        bid = r["business_data_id"]
        src = UAS[bid]
        tgt = s7_target(r)
        if tgt["type"] == "Real":
            vals = float_seq(FV_S7.three(bid), changes_in_round_two=(i == 0))
            basis = "in_confirmed_range"
        else:
            vals = bool_seq(n_bool)
            basis = "tool_test_encoding_value"
            n_bool += 1
        points.append({"id": bid, "source_node": src["opcua_node_id"], "data_type": src["member_type"],
                       "target": tgt, "value_basis": basis, "source_point_id": r["source_point_id"]})
        for k in range(N_ROUNDS):
            rounds[k]["source"][src["opcua_node_id"]] = vals[k]
            rounds[k]["expected"][bid] = vals[k]
    if len(rounds) > 1:
        rounds[1]["note"] = "只改第一个 Real：用于发现串值与不更新"
    if len(rounds) > 3:
        rounds[3]["note"] = "Real 保持第三轮取值，只改两个位：用于发现固定输出与位写入破坏邻位"
    used_bits = {(p["target"]["byte_offset"], p["target"].get("bit_offset"))
                 for p in points if p["target"]["type"] == "Bool"}
    tasks["U2S-A"] = {
        "direction": "U2S", "byte_order": "big",
        "config_refs": {"source": "simulation_config.opcua_u2s_source",
                        "target": "simulation_config.s7_target"},
        "points": points, "rounds": rounds,
        "neighbors": [{"id": "gap-584", "byte_offset": 584, "size": 4, "type": "Real", "sentinel": 12.25},
                      {"id": "gap-600", "byte_offset": 600, "size": 4, "type": "Real", "sentinel": 33.75},
                      {"id": "orig-max-1244", "byte_offset": 1244, "size": 4, "type": "Real",
                       "sentinel": 44.5}],
        "neighbor_bits": [{"id": f"byte0-bit{b}", "byte_offset": 0, "bit_offset": b, "sentinel": True}
                          for b in range(8) if (0, b) not in used_bits],
        "checks": ["address_and_type", "values_all_points", "continuous_update", "bit_write_protection",
                   "neighbor_bytes_unchanged", "non_target_region_unchanged", "namespace_resolution"],
    }

    # ── U2S-B：两个数组拆分写入扩展区 ───────────────────────────────────
    arrays, rounds = [], [{"label": ROUND_LABELS[i], "source": {}, "expected": {}} for i in range(N_ROUNDS)]
    for lp in ("CoPotentialSet", "CoConcentrationSet"):
        c = comp[lp]
        first = UAS[c["source_definition"]["members"][0]["business_data_id"]]
        elements, vals_by_round = [], [[] for _ in range(N_ROUNDS)]
        for m in c["source_definition"]["members"]:
            r = S7[m["business_data_id"]]
            vals = float_seq(FV_S7.three(m["business_data_id"]),
                             changes_in_round_two=(m["array_index"] == 3))
            elements.append({"index": m["array_index"], "id": m["business_data_id"],
                             "target": s7_target(r), "value_basis": "in_confirmed_range"})
            for k in range(N_ROUNDS):
                vals_by_round[k].append((m["array_index"], vals[k]))
                rounds[k]["expected"][m["business_data_id"]] = vals[k]
        for k in range(N_ROUNDS):
            rounds[k]["source"][first["opcua_node_id"]] = [v for _, v in sorted(vals_by_round[k])]
        arrays.append({"logical_point_id": lp, "source_node": first["opcua_node_id"],
                       "array_length": c["member_count"], "element_type": first["member_type"],
                       "elements": elements})
    if len(rounds) > 1:
        rounds[1]["note"] = "每个数组只改下标 3 的元素：用于发现元素错位与整组重写"
    tasks["U2S-B"] = {
        "direction": "U2S", "byte_order": "big",
        "config_refs": {"source": "simulation_config.opcua_u2s_source",
                        "target": "simulation_config.s7_target"},
        "arrays": arrays, "rounds": rounds,
        "neighbors": [{"id": "gap-1244", "byte_offset": 1244, "size": 4, "type": "Real", "sentinel": 44.5},
                      {"id": "gap-596", "byte_offset": 596, "size": 4, "type": "Real", "sentinel": 55.25}],
        "neighbor_bits": [],
        "checks": ["address_and_type", "array_read_and_split", "values_all_points", "continuous_update",
                   "neighbor_bytes_unchanged", "non_target_region_unchanged", "namespace_resolution"],
    }

    return {
        "kind": "zinc_expanded_v2_verification_cases",
        "schema": "v2",
        "version": "0.1",
        "case_id": req["case_id"],
        "generated_by": "metamodel/experiments/zinc_smelting_expanded_v2/build_verification_cases.py",
        "derived_from": {k: v for k, v in req["files"].items() if k.endswith("points") or k == "readme"},
        "not_generation_input": True,
        "note": "测试端输入与预期，只供独立验证客户端使用；不得进入生成提示词，也不进图谱。",
        "value_policy": {
            "in_confirmed_range": "取值落在点位表给出的上下限内",
            "tool_test_encoding_value": "点位表未给出范围（布尔量），取值只用于类型与位编码测试，不是现场运行范围",
            "process_curve": "工艺仿真曲线另行确认，本文件不含随时间变化的过程数据",
        },
        "timing": {"cycle_ms": req["simulation_config"]["execution_cycle_ms"]["value"],
                   "max_cycles": 3, "margin_ms": 1500},
        "tasks": tasks,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(HERE / "verification_cases.json"))
    a = ap.parse_args()
    doc = build()
    Path(a.out).write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({"out": a.out,
                      "tasks": {k: {"rounds": len(v["rounds"]),
                                    "targets": len(v.get("targets") or v.get("points") or v.get("arrays") or [])}
                                for k, v in doc["tasks"].items()}}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()

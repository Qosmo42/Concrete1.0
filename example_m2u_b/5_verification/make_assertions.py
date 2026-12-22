#!/usr/bin/env python3
"""Step 5: write the verification assertions of a task as a table, from its test cases.

Usage: python make_assertions.py --task M2U-B   (or U2S-B)
Reads <example>/5_verification/solving_test_cases.json (and, for U2S-B, the data block size of the task
configuration in <example>/1_instance/task_instance.json) and writes <example>/5_verification/assertions.csv.

Each row is one assertion made by the verification client
runtime/metamodel/experiments/zinc_smelting_case/verify_expanded.py (verify_m2u_v2 or verify_u2s_v2).
The criterion column says how the client decides it; test_case_path gives the fields of the test cases
the row was taken from. Values are copied from the test cases as they are.
"""
import argparse, csv, json
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
EXAMPLES = {"M2U-B": REPO / "example_m2u_b", "U2S-B": REPO / "example_u2s_b"}
COLUMNS = ["round", "logical_point", "member_or_index", "source", "source_value", "target",
           "expected_value", "check", "criterion", "test_case_path"]
POLL_S = 0.1  # verify_expanded.POLL_S


def num(v):
    return json.dumps(v)


def timing_rows(task, rounds, timing, rows):
    c, n, m = timing["cycle_ms"], timing["max_cycles"], timing["margin_ms"]
    limit, deadline = n * c / 1000 + 2 * POLL_S, (n * c + m) / 1000
    for k, r in enumerate(rounds):
        rows.append([r["label"], "all points of the round", "", "all source values of the round", "",
                     "all target addresses", "all expected values of the round", "continuous_update",
                     f"all expected values of the round match within {limit:g} s ({n} x {c} ms + 2 x {POLL_S} s) "
                     f"after the source values are written; the target is read every {POLL_S} s "
                     f"for at most {deadline:g} s (({n} x {c} + {m}) ms)",
                     f"timing; tasks.{task}.rounds[{k}]"])


def m2u(task, tc, timing):
    rows, p = [], f"tasks.{task}"
    targets = []  # (node, logical point, member or index, element, json path, data type)
    for i, tg in enumerate(tc["targets"]):
        if tg["kind"] == "array":
            for j, e in enumerate(tg["elements"]):
                targets.append((tg["target_node"], tg["logical_point_id"], f"index {e['index']}", e,
                                f"{p}.targets[{i}].elements[{j}]", tg["data_type"], e["index"]))
        elif tg["kind"] == "scalar":
            targets.append((tg["target_node"], tg["logical_point_id"], "", tg, f"{p}.targets[{i}]", tg["data_type"], None))
        else:
            for j, mb in enumerate(tg["members"]):
                targets.append((mb["target_node"], tg["logical_point_id"], f"member {mb['name']}", mb,
                                f"{p}.targets[{i}].members[{j}]", mb["data_type"], None))
    uris = sorted({t[0].split(";", 1)[0][4:] for t in targets})
    rows.append(["before the rounds", "", "", "", "", "namespace URI " + ", ".join(uris), "", "namespace_resolution",
                 "the namespace URI of the target addresses resolves to a namespace index on the target server",
                 f"{p}.targets[*].target_node"])
    for i, tg in enumerate(tc["targets"]):
        nodes = [(tg["target_node"], tg["data_type"], 1, tg["array_length"])] if tg["kind"] == "array" else \
                [(tg["target_node"], tg["data_type"], -1, None)] if tg["kind"] == "scalar" else \
                [(mb["target_node"], mb["data_type"], -1, None) for mb in tg["members"]]
        for node, dt, vr, n in nodes:
            dims = f", array dimensions [{n}]" if n else ""
            rows.append(["before the rounds", tg["logical_point_id"], "", "", "", node, "", "address_and_type",
                         f"the node can be read; variant type {dt}, value rank {vr}{dims}", f"{p}.targets[{i}]"])
            if n:
                rows.append(["before the rounds", tg["logical_point_id"], "", "", "", node, "", "array_length_and_order",
                             f"array dimensions [{n}]; element order is checked by the value rows of each element",
                             f"{p}.targets[{i}].array_length"])
        if tg["kind"] == "object":
            names = ", ".join(mb["name"] for mb in tg["members"])
            rows.append(["before the rounds", tg["logical_point_id"], f"members {names}", "", "", tg["parent_object"], "",
                         "object_members", "the nodes of all members are children of this object node",
                         f"{p}.targets[{i}].parent_object; {p}.targets[{i}].members[*].target_node"])
    iso = tc.get("isolation") or {}
    for k, e in enumerate(iso.get("holding_registers", [])):
        rows.append(["before the rounds", e["id"], "", f"holding_registers {e['pdu']}-{e['pdu'] + e['register_count'] - 1}"
                     " (float32_abcd)", num(e["value"]), "all target nodes", "not present", "isolation",
                     "this register is not used by any mapping; float32 of its value is not found in any value read "
                     "from any target node in any round", f"{p}.isolation.holding_registers[{k}]"])
    for k, r in enumerate(tc["rounds"]):
        for node, lp, mi, e, path, dt, idx in targets:
            s = e["source"]
            last = s["pdu"] + s["register_count"] - 1
            src = f"{s['area']} {s['pdu']}" + (f"-{last}" if last != s["pdu"] else "") + f" ({s['encoding']})"
            want = r["expected"][node] if idx is None else r["expected"][node][idx]
            what = "the value read" if idx is None else f"element {idx} of the array read"
            how = "an integer equal to the expected value" if dt == "Int16" else \
                  "a boolean equal to the expected value" if dt == "Boolean" else "a float equal to float32(expected value)"
            exp_path = f'{p}.rounds[{k}].expected["{node}"]' + ("" if idx is None else f"[{idx}]")
            rows.append([r["label"], lp, mi, src, num(r["source"][e["id"]]), node, num(want), "values_all_points",
                         f"{what} from the target node is {how}", f"{path}; {p}.rounds[{k}].source.{e['id']}; {exp_path}"])
    timing_rows(task, tc["rounds"], timing, rows)
    return rows


def u2s(task, tc, timing):
    rows, p = [], f"tasks.{task}"
    uris = sorted({a["source_node"].split(";", 1)[0][4:] for a in tc["arrays"]})
    rows.append(["before the rounds", "", "", "namespace URI " + ", ".join(uris), "", "", "", "namespace_resolution",
                 "the namespace URI of the source addresses resolves to a namespace index on the source server",
                 f"{p}.arrays[*].source_node"])
    tp = json.loads((EXAMPLES[task] / "1_instance/task_instance.json").read_text(encoding="utf-8"))["task"][
        "simulation_config"]["target_program"]
    size, db = tp["db_size_bytes"], tp["db_number"]
    rows.append(["before the rounds", "", "", "", "", f"DB{db}", f"{size} bytes", "db_size_matches_config",
                 f"byte {size - 1} of the data block can be read and byte {size} is refused as out of range",
                 "not in the test cases; 1_instance/task_instance.json task.simulation_config.target_program.db_size_bytes"])
    rows.append(["after the rounds", "", "", "", "", "whole data block", "", "address_and_type",
                 "values_all_points passed and the size of the data block equals the size in the task configuration",
                 f"{p}.arrays[*].elements[*].target"])
    rows.append(["after the rounds", "", "", "", "", "", "", "array_read_and_split",
                 "passed when values_all_points passed: each array is written whole at the source and compared "
                 "element by element at the target", f"{p}.arrays"])
    dbs = sorted({e["target"]["db_number"] for a in tc["arrays"] for e in a["elements"]})
    for k, nb in enumerate(tc.get("neighbors") or []):
        rows.append(["every round", nb["id"], "", "", "", f"DB{'/'.join(map(str, dbs))} byte {nb['byte_offset']} ({nb['type']}, {nb['size']} bytes)",
                     num(nb["sentinel"]), "neighbor_bytes_unchanged",
                     "this sentinel is written before the rounds; after each round the 4 bytes decoded as big endian "
                     "Real equal float32(sentinel)", f"{p}.neighbors[{k}]"])
    rows.append(["every round", "", "", "", "", "every byte outside the target bytes", "unchanged",
                 "non_target_region_unchanged", "before the rounds every byte outside the target bytes is set to "
                 "(offset x 7 + 0x5A) & 0xFF, sentinels kept; after each round no such byte differs",
                 f"{p}.arrays[*].elements[*].target"])
    for k, r in enumerate(tc["rounds"]):
        for i, a in enumerate(tc["arrays"]):
            for j, e in enumerate(a["elements"]):
                t = e["target"]
                tgt = f"DB{t['db_number']} byte {t['byte_offset']} ({t['type']}, {t['size_bytes']} bytes, big endian)"
                rows.append([r["label"], a["logical_point_id"], f"index {e['index']}", f"{a['source_node']} [{e['index']}]",
                             num(r["source"][a["source_node"]][e["index"]]), tgt, num(r["expected"][e["id"]]),
                             "values_all_points", "the bytes at the target offset, decoded as big endian Real, "
                             "equal float32(expected value)",
                             f'{p}.arrays[{i}].elements[{j}]; {p}.rounds[{k}].source["{a["source_node"]}"][{e["index"]}]; '
                             f"{p}.rounds[{k}].expected.{e['id']}"])
    timing_rows(task, tc["rounds"], timing, rows)
    return rows


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--task", required=True, choices=sorted(EXAMPLES))
    a = ap.parse_args()
    d = EXAMPLES[a.task] / "5_verification"
    cases = json.loads((d / "solving_test_cases.json").read_text(encoding="utf-8"))
    tc = cases["tasks"][a.task]
    rows = (m2u if "targets" in tc else u2s)(a.task, tc, cases["timing"])
    with open(d / "assertions.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(COLUMNS)
        w.writerows(rows)
    print(f"{len(rows)} assertions -> {(d / 'assertions.csv').relative_to(REPO)}")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""独立评价用例：每项任务 10 个用例，每个用例连续更新三轮，每轮检查该任务**全部**目标数据。

取值与结构完全复用已审核的 build_verification_cases.py：同样从已审核点位表读取上下限与地址，
同样按 (下限, 上限) 分组保证同范围内点位取值互不相同；本文件只替换"取哪三组值、按什么模式变化"，
并用固定种子记录下来。用例覆盖：数值变化、只改一个成员、全部改变、数组顺序、结构体成员对应、
开关量与工况码变化、接近上下限、极接近的相邻取值、先保持再变化。

这些用例、预期结果与评价报告**不进入任何生成或修正提示词**，只用于程序固定之后的独立评价。
用法：python3 build_eval_cases.py [--seed 20260921] [--cases 10] [--out independent_eval_cases.json]
"""
from __future__ import annotations

import argparse
import json
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent))
import fe_common as F  # noqa: E402
import build_verification_cases as BV  # noqa: E402  已审核的用例生成器（取值范围与结构的唯一来源）

# 每个用例的取值模式：(浮点取值区间, 三轮浮点模式, 离散量模式)
PATTERNS = [
    ("all_distinct",       (0.05, 0.95), "distinct",    "rotate"),
    ("single_change",      (0.05, 0.95), "single",      "hold"),
    ("all_change",         (0.05, 0.95), "distinct",    "rotate"),
    ("discrete_only",      (0.05, 0.95), "hold",        "rotate"),
    ("array_order",        (0.10, 0.90), "monotonic",   "rotate"),
    ("member_distinct",    (0.10, 0.90), "spread",      "rotate"),
    ("near_bounds",        (0.02, 0.98), "bounds",      "rotate"),
    ("close_values",       (0.40, 0.60), "close",       "rotate"),
    ("hold_then_change",   (0.05, 0.95), "hold_change", "hold_change"),
    ("random_in_range",    (0.05, 0.95), "random",      "rotate"),
]
N_ROUNDS = 3


def seeded_float_values(pattern, frac_range, rng):
    """返回一个与 BV.FloatValues 接口相同的类：three(key) 给出三轮取值，全部落在点位表给出的范围内。"""
    lo_f, hi_f = frac_range

    class SeededFloatValues:
        def __init__(self, rows_in_order):
            groups, rank = {}, {}
            for key, r in rows_in_order:
                lo, hi = BV.num(r["lower_limit"]), BV.num(r["upper_limit"])
                if lo is None or hi is None:
                    continue
                g = groups.setdefault((lo, hi), [])
                rank[key] = (lo, hi, len(g))
                g.append(key)
            self.values = {}
            used = [set() for _ in range(N_ROUNDS)]
            for key, (lo, hi, j) in rank.items():
                n = len(groups[(lo, hi)])
                span = (hi - lo) if hi > lo else 1.0
                width = hi_f - lo_f
                slot = lo_f + width * (j + 0.5) / n            # 同范围内的点位分到互不相同的位置
                jit = rng.uniform(-0.45, 0.45) * width / max(n, 1)
                b = min(hi_f, max(lo_f, slot + jit))
                if pattern == "monotonic":
                    fr = [b, min(hi_f, b + 0.03), min(hi_f, b + 0.06)]
                elif pattern == "bounds":
                    fr = [lo_f, hi_f, (lo_f + hi_f) / 2]
                elif pattern == "close":
                    fr = [b, min(hi_f, b + 0.004), min(hi_f, b + 0.008)]
                elif pattern == "hold":                        # 浮点三轮保持不变，只查离散量
                    fr = [b, b, b]
                elif pattern == "hold_change":                 # 前两轮保持，第三轮变化
                    fr = [b, b, min(hi_f, max(lo_f, b + 0.21))]
                elif pattern == "single":                      # 只有第一个点位变化
                    fr = [b, b if j else min(hi_f, max(lo_f, b + 0.17)), b]
                elif pattern == "spread":
                    fr = [b, min(hi_f, max(lo_f, b + 0.25)), min(hi_f, max(lo_f, b - 0.25))]
                elif pattern == "random":
                    fr = [rng.uniform(lo_f, hi_f) for _ in range(N_ROUNDS)]
                else:                                           # distinct
                    fr = [b, min(hi_f, max(lo_f, b + 0.19)), min(hi_f, max(lo_f, b - 0.19))]
                vals = []
                for k, f in enumerate(fr):
                    v = BV.f32(round(lo + span * f, 4))
                    step = 0
                    while v in used[k] and step < 60 and pattern not in ("hold", "hold_change", "single"):
                        step += 1
                        f2 = min(hi_f, max(lo_f, f + step * 0.0031 * (1 if step % 2 else -1)))
                        v = BV.f32(round(lo + span * f2, 4))
                    used[k].add(v)
                    vals.append(v)
                self.values[key] = vals

        def three(self, key):
            return list(self.values[key])

    return SeededFloatValues


def build_case(idx, seed):
    """构造一个用例的四项任务轮次：复用 BV.build()，只替换取值序列与轮次标签。"""
    name, frac, fpat, dpat = PATTERNS[idx]
    rng = random.Random(f"{seed}:{idx}:{name}")
    labels = tuple(f"case{idx + 1:02d}_{name}_round{i + 1}" for i in range(N_ROUNDS))

    def float_seq(vals, changes_in_round_two):
        return list(vals)[:N_ROUNDS]

    def bool_seq(i):
        first = ((i + idx) % 2 == 0)
        if dpat == "hold":
            return [first, first, not first]
        if dpat == "hold_change":
            return [first, first, not first]
        return [first, not first, first]           # 每个开关量三轮内都经历真值与假值

    def code_seq(base, step):
        b = (base + idx) % 5
        if dpat == "hold":
            return [b, b, (b + step) % 5]
        if dpat == "hold_change":
            return [b, b, (b + 1 + step) % 5]
        return [b, (b + step) % 5, (b + 2 * step + 1) % 5]

    saved = (BV.ROUND_LABELS, BV.N_ROUNDS, BV.float_seq, BV.bool_seq, BV.code_seq, BV.FloatValues)
    BV.ROUND_LABELS, BV.N_ROUNDS = labels, N_ROUNDS
    BV.float_seq, BV.bool_seq, BV.code_seq = float_seq, bool_seq, code_seq
    BV.FloatValues = seeded_float_values(fpat, frac, rng)
    try:
        doc = BV.build()
    finally:
        (BV.ROUND_LABELS, BV.N_ROUNDS, BV.float_seq, BV.bool_seq, BV.code_seq, BV.FloatValues) = saved
    return name, doc


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", default="20260921-independent-eval")
    ap.add_argument("--cases", type=int, default=len(PATTERNS))
    ap.add_argument("--out", default=str(HERE / "independent_eval_cases.json"))
    a = ap.parse_args()
    if not 1 <= a.cases <= len(PATTERNS):
        sys.exit(f"❌ --cases 取值范围 1..{len(PATTERNS)}")
    base = BV.build()                                   # 结构（目标、邻位哨兵、隔离值、必检项）的来源
    out = {"kind": "zinc_expanded_v2_independent_eval_cases", "schema": "v2", "version": "1.0",
           "case_id": F.CASE_ID, "seed": a.seed, "rounds_per_case": N_ROUNDS,
           "generated_by": "formal_experiment/build_eval_cases.py（复用 build_verification_cases.py 的范围与结构）",
           "not_generation_input": "本文件与其预期结果、评价报告一律不进入生成或修正提示词",
           "derived_from": base.get("derived_from"), "value_policy": base.get("value_policy"),
           "timing": base.get("timing"), "tasks": {}}
    cases = [build_case(i, a.seed) for i in range(a.cases)]
    for task in F.TASKS:
        t = json.loads(json.dumps(base["tasks"][task]))   # 结构照搬，轮次另给
        t.pop("rounds", None)
        entries = []
        for i, (name, doc) in enumerate(cases, 1):
            entries.append({"case_id": f"{task}-EC{i:02d}", "pattern": name,
                            "rounds": doc["tasks"][task]["rounds"]})
        out["tasks"][task] = {**t, "eval_cases": entries}
    F.jdump(a.out, out)
    # 与反馈用验证用例的取值必须不同，避免"按反馈调好就一定通过独立评价"
    vc = F.load_json(F.CASE_DIR / "verification_cases.json")
    same = []
    for task in F.TASKS:
        vsrc = [r["source"] for r in vc["tasks"][task]["rounds"]]
        for e in out["tasks"][task]["eval_cases"]:
            for r in e["rounds"]:
                if r["source"] in vsrc:
                    same.append((task, e["case_id"], r["label"]))
    print(json.dumps({"任务数": len(out["tasks"]),
                      "每项用例数": {t: len(v["eval_cases"]) for t, v in out["tasks"].items()},
                      "每个用例轮数": N_ROUNDS,
                      "与反馈验证取值重复的轮次": same[:5], "重复数": len(same),
                      "输出": a.out}, ensure_ascii=False))
    return 1 if same else 0


if __name__ == "__main__":
    sys.exit(main())

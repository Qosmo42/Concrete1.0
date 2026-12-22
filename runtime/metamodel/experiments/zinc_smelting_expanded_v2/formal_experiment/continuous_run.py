#!/usr/bin/env python3
"""连续更新测试入口：轮数可配置，正式目标为每项任务 10,000 轮（本轮只做短程自检）。

每一轮都经真实协议服务完成：把本轮取值写入固定数据源（Modbus / OPC UA），
等待被测转换器按自身周期搬运，再由独立验证客户端从目标服务（OPC UA / S7）读回并判定，
不做任何离线计算替代通信。注入与读回的节奏、时限判定全部沿用已审核的验证客户端，
本文件不另设更宽松的判据，也不在运行途中修改被测程序或调用模型。

实现方式：把 N 轮切成若干块，每块生成一份只含该块轮次的验证用例文件，调用一次验证客户端；
块与块之间只读采样被测进程的存活与 TCP 连接数量。每块的原始报告全部保留，便于复核。

**判定不只看"数值是否按时更新"**：通过要求同时满足
  ① 计划轮数全部执行完；② 每一块验证客户端 status=passed，且该任务全部必检项都已执行并通过
     （非目标区域被改、位写入破坏邻位、数组顺序错等都会在必检项上体现）；
  ③ 三个进程全程存活；④ 每一块的连接数量采样成功。任一项不满足即为失败，并列出原因。
用法：python3 continuous_run.py --task U2S-A --suite <绝对路径> --from-run <运行目录>
        --rounds 10000 [--block 50] --out <绝对路径>
"""
from __future__ import annotations

import argparse
import json
import random
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent))
import fe_common as F  # noqa: E402
import build_eval_cases as BEC  # noqa: E402
import build_verification_cases as BV  # noqa: E402
import tcp_connection_check as TCC  # noqa: E402
import resource_sampler as RS  # noqa: E402  CPU 与内存采样


def block_rounds(task, seed, start, count):
    """生成第 start..start+count-1 轮的取值与预期：取值规则与已审核用例相同（范围内、同组互不相同）。"""
    rng = random.Random(f"{seed}:{task}:{start}")
    labels = tuple(f"round{start + i:06d}" for i in range(count))

    def float_seq(vals, changes_in_round_two):
        return [vals[i % len(vals)] for i in range(count)]

    def bool_seq(i):
        return [bool((start + k + i) % 2) for k in range(count)]

    def code_seq(base, step):
        return [(base + step * (start + k)) % 5 for k in range(count)]

    saved = (BV.ROUND_LABELS, BV.N_ROUNDS, BV.float_seq, BV.bool_seq, BV.code_seq, BV.FloatValues)
    BV.ROUND_LABELS, BV.N_ROUNDS = labels, count
    BV.float_seq, BV.bool_seq, BV.code_seq = float_seq, bool_seq, code_seq
    BV.FloatValues = BEC.seeded_float_values("random", (0.05, 0.95), rng)
    try:
        doc = BV.build()
    finally:
        (BV.ROUND_LABELS, BV.N_ROUNDS, BV.float_seq, BV.bool_seq, BV.code_seq, BV.FloatValues) = saved
    return doc["tasks"][task]["rounds"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--task", required=True, choices=list(F.TASKS))
    ap.add_argument("--suite", required=True)
    ap.add_argument("--from-run", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--rounds", type=int, default=10000)
    ap.add_argument("--block", type=int, default=50, help="每次调用验证客户端判定的轮数")
    ap.add_argument("--seed", default="20260921-continuous")
    ap.add_argument("--label", default="")
    ap.add_argument("--note", default="", help="记录用说明，例如：工具自检，不是正式一万轮结果")
    a = ap.parse_args()
    suite, out = Path(a.suite), Path(a.out)
    if not (suite.is_absolute() and out.is_absolute()):
        sys.exit("❌ --suite 与 --out 必须是绝对路径")
    out.mkdir(parents=True, exist_ok=True)
    prep, ctx = F.context_of(Path(a.from_run) / "prepare.json")
    if ctx["task"]["task_id"] != a.task:
        sys.exit(f"❌ --from-run 的任务是 {ctx['task']['task_id']}，与 --task 不符")
    eval_doc = F.load_json(HERE / "independent_eval_cases.json")
    struct = {k: v for k, v in eval_doc["tasks"][a.task].items() if k != "eval_cases"}
    required = list(struct.get("checks") or [])                    # 该任务的全部必检项
    top = {k: v for k, v in eval_doc.items() if k != "tasks"}      # timing 等顶层字段与评价用例一致
    sampler = TCC.lsof_sampler()
    rec = {"kind": "zinc_expanded_v2_continuous_run", "task": a.task, "label": a.label, "note": a.note,
           "suite": str(suite), "rounds_planned": a.rounds, "block": a.block, "seed": a.seed,
           "no_model_calls": True, "no_correction_during_run": True,
           "source_sha256": {r: F.sha_file(suite / f"{r}.py") for r in F.ROLES},
           "started_at": F.now(), "protected_before": F.ZC.protected_snapshot(), "blocks": []}
    s = F.Suite(ctx, suite, out / "logs")
    t0 = time.monotonic()
    err = s.start()
    rec["startup"] = {"failed_reason": err, "ports": s.ports}
    done = ok_rounds = late_rounds = bad_rounds = 0
    lat = []
    if err:
        rec["outcome"] = "startup_failed"
    else:
        rec["outcome"] = "completed"
        pids = [p["pid"] for p in s.record["processes"] if p["name"] in F.ROLES]
        res = RS.ResourceSampler({p["name"]: p["pid"] for p in s.record["processes"]},
                                 out / "resource_samples.csv")
        res.start()
        while done < a.rounds:
            n = min(a.block, a.rounds - done)
            rounds = block_rounds(a.task, a.seed, done + 1, n)
            cf = F.jdump(out / "cases" / f"block_{done + 1:06d}.json",
                         {**top, "kind": "zinc_expanded_v2_continuous_block", "schema": "v2",
                          "first_round": done + 1, "not_generation_input": True,
                          "tasks": {a.task: {**struct, "rounds": rounds}}})
            rp = out / "reports" / f"block_{done + 1:06d}.json"
            rp.parent.mkdir(parents=True, exist_ok=True)
            run = F.verify_once(ctx, a.task, cf, rp)
            rep = F.load_json(rp) if rp.exists() else {}
            rs = rep.get("rounds") or []
            for r in rs:
                if r.get("within_limit"):
                    ok_rounds += 1
                    if r.get("latency_s") is not None:
                        lat.append(r["latency_s"])
                elif r.get("mismatched_count"):
                    bad_rounds += 1
                else:
                    late_rounds += 1
            alive = s.alive()
            sok, socks, serr = sampler(pids) if pids else (False, {}, "no pids")
            conn = {str(p): len(socks.get(p, [])) for p in pids} if sok else None
            checks = rep.get("checks") or {}
            missing = [c for c in required if c not in checks]
            failed = sorted([k for k, v in checks.items() if not v.get("passed")])
            block_ok = (run["exit"] == 0 and rep.get("status") == "passed" and not missing and not failed
                        and len(rs) == n and all(alive.values()) and sok)
            rec["blocks"].append({"first_round": done + 1, "rounds": n, "verify_exit": run["exit"],
                                  "status": rep.get("status"), "seconds": run["seconds"],
                                  "rounds_reported": len(rs),
                                  "required_checks": required, "missing_checks": missing,
                                  "failed_checks": failed, "block_passed": block_ok,
                                  "alive": alive, "tcp_connections": conn,
                                  "connection_sample_ok": sok, "connection_sample_error": serr,
                                  "verify_stderr_tail": run["stderr_tail"], "report": str(rp)})
            done += len(rs) if rs else n
            print(json.dumps({"rounds_done": done, "ok": ok_rounds, "late": late_rounds,
                              "mismatched": bad_rounds, "alive": alive}, ensure_ascii=False), flush=True)
            if not all(alive.values()) or run["exit"] not in (0, 1):
                rec["outcome"] = "stopped_early"
                rec["stopped_reason"] = f"被测程序退出或验证客户端异常：alive={alive} exit={run['exit']}"
                break
        res.stop()
        rec["resource"] = res.summary()
        rec["alive_after"] = s.alive()
    rec["stops"] = s.stop()
    rec["processes"] = s.record["processes"]
    rec["protected_after"] = F.ZC.protected_snapshot()
    rec["protected_diffs"] = F.ZC.compare_snapshots(rec["protected_before"], rec["protected_after"])
    rec["source_unchanged"] = rec["source_sha256"] == {r: F.sha_file(suite / f"{r}.py") for r in F.ROLES}
    lat_sorted = sorted(lat)
    blocks = rec["blocks"]
    bad_blocks = [b for b in blocks if not b.get("block_passed")]
    failed_checks_all = sorted({c for b in blocks for c in (b.get("failed_checks") or [])})
    missing_all = sorted({c for b in blocks for c in (b.get("missing_checks") or [])})
    reasons = []
    if done != a.rounds:
        reasons.append(f"计划 {a.rounds} 轮，实际完成 {done} 轮")
    if ok_rounds != done:
        reasons.append(f"有 {done - ok_rounds} 轮未按时更新或数值不符")
    if failed_checks_all or missing_all:
        reasons.append(f"必检项未通过 {failed_checks_all}；未执行 {missing_all}")
    if not all(all(b.get("alive", {}).values()) for b in blocks) or not all((rec.get("alive_after") or {}).values()):
        reasons.append("被测程序在测试期间退出")
    if not all(b.get("connection_sample_ok") for b in blocks):
        reasons.append("连接数量采样失败")
    if rec["outcome"] != "completed":
        reasons.append(f"运行结局 {rec['outcome']}")
    rec["summary"] = {"rounds_planned": a.rounds, "rounds_run": done, "within_limit": ok_rounds,
                      "over_time": late_rounds, "mismatched": bad_rounds,
                      "blocks": len(blocks), "blocks_passed": len(blocks) - len(bad_blocks),
                      "failed_checks": failed_checks_all, "missing_checks": missing_all,
                      "programs_alive_throughout": all(all(b.get("alive", {}).values()) for b in blocks)
                                                   and all((rec.get("alive_after") or {}).values()),
                      "connection_samples_ok": all(b.get("connection_sample_ok") for b in blocks) if blocks else False,
                      "latency_s": {"min": lat_sorted[0] if lat else None,
                                    "median": lat_sorted[len(lat_sorted) // 2] if lat else None,
                                    "max": lat_sorted[-1] if lat else None},
                      "seconds": round(time.monotonic() - t0, 2),
                      "all_rounds_within_limit": bool(done and ok_rounds == done),
                      "failure_reasons": reasons,
                      "passed": bool(blocks and not bad_blocks and not reasons)}
    rec["finished_at"] = F.now()
    F.jdump(out / "continuous_report.json", rec)
    print(json.dumps({"task": a.task, **rec["summary"]}, ensure_ascii=False))
    return 0 if rec["summary"]["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())

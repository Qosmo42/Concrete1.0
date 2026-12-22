# -*- coding: utf-8 -*-
"""阶段四：系统级评估（只读 test 一次）。

评估的不是"模型准确率"，而是"整条链路对目标用户是否可靠"：
  A. 端到端路由结果：自动派单比例、自动派单正确率、误派率（最危险的一类错误）、
     转人工比例、建议标签的可回收率（top-3 是否含真值）；
  B. 延迟与资源：单条端到端 p50/p95/p99、批量吞吐、进程峰值内存；
  C. 异常输入：12 种畸形请求的 HTTP 状态与错误码是否与契约一致；
  D. 鲁棒性：大小写、HTML 实体、截断、词缺失、占位符化、重复粘贴、非英文；
  E. 集成测试：跑一遍 unittest，记录用例数与结果；
  F. 与非 AI 工作流的对比：按显式假设的人工工时折算。

所有假设都写进 JSON 的 assumptions 字段，报告直接引用，不靠文字另说一套。
"""
from __future__ import annotations

import json
import re
import statistics
import subprocess
import sys
import time
import tracemalloc
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import numpy as np

from cfpb_triage import config, metrics
from cfpb_triage.api import handle
from cfpb_triage.data_access import load_sample, split_records
from cfpb_triage.service import InputError, TriageService

# 人工工时假设（全部标注为假设，用于与非 AI 工作流对比）
ASSUMPTIONS = {
    "manual_triage_seconds": 90,     # 无系统时人工判断产品的平均耗时
    "review_seconds": 50,            # 有建议标签时复核一条
    "escalate_seconds": 90,          # 无建议时专家从零判断
}


def pct(x: float) -> float:
    return round(x * 100, 2)


def run_service(service: TriageService, rows, measure: bool = True):
    """逐条走完整链路（校验→预处理→推理→路由→解释）。"""
    records = []
    lat = []
    for c in rows:
        t0 = time.perf_counter()
        try:
            out = service.triage({"narrative": c.narrative, "request_id": c.complaint_id})
        except InputError as exc:
            # 校验拒绝不是崩溃：线上返回 422，客服端提示补充信息
            out = {"status": "rejected", "label": None, "top3": [], "route": "退回补充",
                   "confidence": 0.0, "reasons": [exc.message], "explanation": [],
                   "desk": "退回补充", "error_code": exc.code}
        dt = (time.perf_counter() - t0) * 1000
        if measure:
            lat.append(dt)
        records.append((c, out))
    return records, lat


def routing_stats(records) -> dict:
    n = len(records)
    auto = [1 for _, o in records if o["status"] == "auto"]
    review = [1 for _, o in records if o["status"] == "review"]
    escalate = [1 for _, o in records if o["status"] == "escalate"]
    rejected = [1 for _, o in records if o["status"] == "rejected"]
    auto_ok = [1 for c, o in records if o["status"] == "auto" and o["label"] == c.product]
    mis = [1 for c, o in records if o["status"] == "auto" and o["label"] != c.product]
    top3 = [1 for c, o in records
            if any(t["label"] == c.product for t in o["top3"])]
    review_hit = [1 for c, o in records
                  if o["status"] == "review" and o["label"] == c.product]
    preds = [o["label"] if o["status"] == "auto" else metrics.ABSTAIN for _, o in records]
    y = [c.product for c, _ in records]
    labels = sorted({c.product for c, _ in records}
                    | {o["label"] for _, o in records if o.get("label")})
    covered = [(yy, pp) for yy, pp in zip(y, preds) if pp != metrics.ABSTAIN]
    return {
        "n": n,
        "auto_share": pct(len(auto) / n),
        "review_share": pct(len(review) / n),
        "escalate_share": pct(len(escalate) / n),
        "rejected_share": pct(len(rejected) / n),
        "auto_precision": pct(len(auto_ok) / max(len(auto), 1)),
        "misroute_rate": pct(len(mis) / n),
        "e2e_success_rate": pct(1 - len(mis) / n),
        "first_pass_rate": pct(1 - (len(mis) + len(rejected)) / n),
        "review_suggestion_hit": pct(len(review_hit) / max(len(review), 1)),
        "top3_recall": pct(len(top3) / n),
        "macro_f1_auto_subset": metrics.macro_f1(
            [a for a, p in zip(y, preds) if p != metrics.ABSTAIN],
            [p for p in preds if p != metrics.ABSTAIN], labels=labels),
        "accuracy_on_auto": metrics.accuracy([a for a, p in zip(y, preds) if p != metrics.ABSTAIN],
                                            [p for p in preds if p != metrics.ABSTAIN])
        if covered else 0.0,
        "coverage": pct(len(covered) / n),
    }


def expected_cost(records, cost: dict) -> dict:
    total = 0.0
    for c, o in records:
        if o["status"] == "auto":
            if o["label"] != c.product:
                total += cost["miss"]
        elif o["status"] == "rejected":
            total += cost["review"]           # 退回补充由人工接单，等价于一次复核
        elif o["status"] == "review":
            total += cost["review"]
            if o["label"] != c.product:
                total += cost["review_anchor_penalty"]
        else:
            total += cost["escalate"]
    n = len(records)
    return {"cost_per_1000": round(total / n * 1000, 1),
            "cost_per_case": round(total / n, 4)}


def malformed_suite(service: TriageService) -> list:
    ok_text = ("I have disputed this account three times and the credit bureau keeps "
               "verifying it without sending me any documentation.")
    cases = [
        ("空 body", "POST", "/triage", b"", "application/json", 400),
        ("非法 JSON", "POST", "/triage", b"{narrative:}", "application/json", 400),
        ("缺少 narrative", "POST", "/triage", b'{"text": "x"}', "application/json", 422),
        ("narrative 非字符串", "POST", "/triage", b'{"narrative": 12345}', "application/json", 422),
        ("空白叙述", "POST", "/triage", b'{"narrative": "   \\n  "}', "application/json", 422),
        ("过短叙述", "POST", "/triage", b'{"narrative": "I am upset"}', "application/json", 422),
        ("控制字符", "POST", "/triage",
         json.dumps({"narrative": "\x00\x01\x02\x03" * 20}).encode(), "application/json", 422),
        ("非英文", "POST", "/triage",
         json.dumps({"narrative": "银行在没有通知我的情况下冻结了账户并拒绝说明原因，"
                                  "我多次致电客服都没有得到答复，要求立即恢复账户。"}).encode(),
         "application/json", 422),
        ("Content-Type 错误", "POST", "/triage",
         json.dumps({"narrative": ok_text}).encode(), "text/plain", 415),
        ("请求体过大", "POST", "/triage", b"{" + b"a" * (1 << 20) + b"}", "application/json", 413),
        ("错误方法", "GET", "/triage", b"", "application/json", 405),
        ("未知路径", "POST", "/unknown", b"{}", "application/json", 404),
        ("空数组 body", "POST", "/triage", b"[]", "application/json", 400),
        ("正常请求", "POST", "/triage",
         json.dumps({"narrative": ok_text}).encode(), "application/json", 200),
    ]
    out = []
    for name, method, path, body, ctype, expect in cases:
        status, payload = handle(service, method, path, body, ctype)
        out.append({"case": name, "expected_status": expect, "status": status,
                    "pass": status == expect,
                    "code": (payload.get("error") or {}).get("code", "OK")})
    return out


def perturb(text: str, kind: str) -> str:
    if kind == "as_is":
        return text
    if kind == "uppercase":
        return text.upper()
    if kind == "html_entity":
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    if kind == "truncate_200":
        return text[:200]
    if kind == "dropout_30":
        words = text.split()
        rng = np.random.default_rng(7)
        keep = [w for w in words if rng.random() > 0.30]
        return " ".join(keep)
    if kind == "duplicate_x3":
        return " ".join([text] * 3)
    if kind == "placeholder_only":
        return re.sub(r"[A-Za-z]{2,}", "XXXX", text)
    raise ValueError(kind)


def robustness(service: TriageService, rows) -> dict:
    kinds = ["as_is", "uppercase", "html_entity", "truncate_200",
             "dropout_30", "duplicate_x3", "placeholder_only"]
    out = {}
    for kind in kinds:
        recs = []
        for c in rows:
            txt = perturb(c.narrative, kind)
            try:
                o = service.triage({"narrative": txt})
            except Exception as exc:                     # 记录被拒的原因而不是崩溃
                recs.append((c, {"status": "rejected", "label": None,
                                 "top3": [], "error": type(exc).__name__}))
                continue
            recs.append((c, o))
        n = len(recs)
        rejected = sum(1 for _, o in recs if o["status"] == "rejected")
        auto = [1 for c, o in recs if o["status"] == "auto"]
        auto_ok = [1 for c, o in recs if o["status"] == "auto" and o["label"] == c.product]
        preds = [o["label"] if o["status"] == "auto" else metrics.ABSTAIN for _, o in recs]
        y = [c.product for c, _ in recs]
        esc = sum(1 for _, o in recs if o["status"] == "escalate")
        ans = [(yy, pp) for yy, pp in zip(y, preds) if pp != metrics.ABSTAIN]
        out[kind] = {
            "rejected": rejected,
            "rejected_share": pct(rejected / n),
            "auto_share": pct(len(auto) / n),
            "auto_precision": pct(len(auto_ok) / max(len(auto), 1)),
            "escalate_share": pct(esc / n),
            "macro_f1_auto_subset": metrics.macro_f1(
                [a for a, _ in ans], [b for _, b in ans], labels=service.labels) if ans else 0.0,
        }
    return out


def integration_tests() -> dict:
    root = Path(__file__).resolve().parents[1]
    t0 = time.perf_counter()
    p = subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-t", "tests"],
                       cwd=root, capture_output=True, text=True)
    dt = time.perf_counter() - t0
    text = (p.stdout + p.stderr)
    m = re.search(r"Ran (\d+) tests?", text)
    return {"n_tests": int(m.group(1)) if m else 0,
            "ok": "\nOK" in text or text.strip().endswith("OK"),
            "seconds": round(dt, 2),
            "tail": text.strip().splitlines()[-1] if text.strip() else ""}


def demo_cases(records) -> dict:
    """三个演示场景：正常成功 / 困难但有效 / 失败或弃权。"""
    def brief(c, o):
        return {"complaint_id": c.complaint_id, "date": c.date,
                "true_label": c.product,
                "true_zh": config.PRODUCT_LABELS_ZH.get(c.product, c.product),
                "status": o["status"], "route": o["route"],
                "desk": o.get("desk"), "pred": o["label"], "conf": o["confidence"],
                "top3": [t["label"] for t in o["top3"]],
                "explanation": o["explanation"][:3],
                "reasons": o["reasons"],
                "text": c.narrative[:420],
                "chars": len(c.narrative)}

    success = hard = fail = abst = None
    for c, o in records:
        if success is None and o["status"] == "auto" and o["label"] == c.product \
                and o["confidence"] > 0.9:
            success = (c, o)
        if hard is None and o["status"] == "review" and o["label"] == c.product \
                and len(c.narrative) > 900:
            hard = (c, o)
        if fail is None and o["status"] == "auto" and o["label"] != c.product:
            fail = (c, o)
        if abst is None and o["status"] == "escalate":
            abst = (c, o)
        if all(x is not None for x in (success, hard, fail, abst)):
            break
    return {k: brief(*v) for k, v in
            (("success", success), ("hard", hard), ("failure", fail), ("abstain", abst))
            if v is not None}


def main() -> None:
    t_start = time.perf_counter()
    tracemalloc.start()
    service = TriageService()
    rows = load_sample()
    test = split_records(rows)["test"]
    print(f"[eval] model={service.manifest['version']} test={len(test):,}")

    # 内存：把"加载峰值"与"单请求增量"分开测，避免把评估脚手架的内存算到服务头上
    tracemalloc.reset_peak()
    base_mem = tracemalloc.get_traced_memory()[0]
    for c in test[:300]:
        try:
            service.triage({"narrative": c.narrative})
        except InputError:
            pass
    peak_mem = tracemalloc.get_traced_memory()[1]
    memory = {"load_peak_mb": round(base_mem / 1e6, 1),
              "per_request_peak_mb": round((peak_mem - base_mem) / 1e6, 2),
              "artifact_mb": round(service.artifact_path.stat().st_size / 1e6, 2)}
    tracemalloc.stop()

    records, lat = run_service(service, test)
    rates = routing_stats(records)
    cost_cfg = service.manifest["cost_model"]
    cost = expected_cost(records, cost_cfg)

    lat_sorted = sorted(lat)
    latency = {
        "p50_ms": round(lat_sorted[len(lat_sorted) // 2], 2),
        "p95_ms": round(lat_sorted[int(len(lat_sorted) * 0.95)], 2),
        "p99_ms": round(lat_sorted[int(len(lat_sorted) * 0.99)], 2),
        "max_ms": round(lat_sorted[-1], 2),
        "mean_ms": round(statistics.fmean(lat), 2),
        "single_thread_rps": round(1000 / statistics.fmean(lat), 1),
    }
    # 批量吞吐：一次 64 条，取 1,000 条能通过校验的样本
    sample = []
    for c in test:
        try:
            service.validate({"narrative": c.narrative})
        except InputError:
            continue
        sample.append(c)
        if len(sample) >= 1000:
            break
    t0 = time.perf_counter()
    for i in range(0, len(sample), 64):
        service.batch([{"narrative": c.narrative} for c in sample[i:i + 64]])
    batch_s = time.perf_counter() - t0

    malformed = malformed_suite(service)
    # 鲁棒性抽样：按产品分层各取 100 条
    strat = []
    seen = {}
    for c in test:
        if seen.get(c.product, 0) < 100:
            strat.append(c)
            seen[c.product] = seen.get(c.product, 0) + 1
    robust = robustness(service, strat)
    integ = integration_tests()

    # 与非 AI 工作流的工时对比（假设见 ASSUMPTIONS）
    n = len(test)
    auto_n = rates["auto_share"] / 100 * n
    review_n = rates["review_share"] / 100 * n
    esc_n = rates["escalate_share"] / 100 * n
    manual_hours = n * ASSUMPTIONS["manual_triage_seconds"] / 3600
    system_hours = (auto_n * 0 + review_n * ASSUMPTIONS["review_seconds"]
                    + esc_n * ASSUMPTIONS["escalate_seconds"]) / 3600
    work = {
        "manual_hours_per_1000": round(1000 * ASSUMPTIONS["manual_triage_seconds"] / 3600, 1),
        "system_hours_per_1000": round(
            (rates["review_share"] / 100 * ASSUMPTIONS["review_seconds"]
             + rates["escalate_share"] / 100 * ASSUMPTIONS["escalate_seconds"]) * 1000 / 3600, 1),
        "manual_hours_test": round(manual_hours, 1),
        "system_hours_test": round(system_hours, 1),
        "saved_share": pct(1 - system_hours / manual_hours),
    }

    payload = {
        "model_version": service.manifest["version"],
        "test_rows": n,
        "taus": service.manifest["taus"],
        "routing": rates,
        "cost": cost,
        "cost_model": cost_cfg,
        "latency": latency,
        "batch": {"size": len(sample), "batch_size": 64,
                  "seconds": round(batch_s, 2),
                  "items_per_second": round(len(sample) / batch_s, 1)},
        "memory": memory,
        "malformed": malformed,
        "malformed_pass": sum(1 for m in malformed if m["pass"]),
        "robustness": robust,
        "robustness_subset": len(strat),
        "integration_tests": integ,
        "workload": work,
        "assumptions": ASSUMPTIONS,
        "demos": demo_cases(records),
        "dev_metrics": service.manifest["dev_metrics"],
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }
    (config.RESULTS / "system_eval.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"[eval] 自动 {rates['auto_share']}% 误派 {rates['misroute_rate']}% "
          f"复核 {rates['review_share']}% 升级 {rates['escalate_share']}%")
    print(f"[eval] p50={latency['p50_ms']}ms p95={latency['p95_ms']}ms "
          f"rps={latency['single_thread_rps']}; 批量 {payload['batch']['items_per_second']}/s")
    print(f"[eval] 异常输入 {payload['malformed_pass']}/{len(malformed)}; "
          f"集成测试 {integ['n_tests']} 项 ok={integ['ok']}")
    print(f"[eval] 总耗时 {time.perf_counter() - t_start:.1f}s")


if __name__ == "__main__":
    main()

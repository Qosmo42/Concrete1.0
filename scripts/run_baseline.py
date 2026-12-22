# -*- coding: utf-8 -*-
"""训练与评估全部基线，产出 results/baseline.json 与报告用表格。

协议（报告 §5 必须逐条对应）：
  * train 2015-03~2021-12 拟合；dev 2022 全年仅用于选择 NB 的词表规模；
  * test 2023-01~2025-09 只评估一次，不参与任何选择；
  * 四个基线：majority / stratified_random / keyword_rules（阶段一原型）/ naive_bayes；
  * 主指标宏平均 F1，辅以准确率、覆盖率、已答准确率，均带 1000 次自助法 95% CI。
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cfpb_triage import config, metrics
from cfpb_triage.baselines import (CentroidBaseline, MajorityBaseline,
                                   MultinomialNB, StratifiedRandomBaseline)
from cfpb_triage.data_access import load_sample, split_records


def run_model(model, train, test, task="product") -> dict:
    tr_texts = [c.narrative for c in train]
    tr_labels = [c.product if task == "product" else c.issue for c in train]
    te_texts = [c.narrative for c in test]
    te_labels = [c.product if task == "product" else c.issue for c in test]

    t0 = time.perf_counter()
    model.fit(tr_texts, tr_labels)
    fit_s = time.perf_counter() - t0

    t0 = time.perf_counter()
    preds = model.predict(te_texts)
    predict_s = time.perf_counter() - t0

    abstained = [False] * len(preds)
    if isinstance(model, CentroidBaseline):
        pairs = [model.predict_one(t) for t in te_texts]
        preds = [p or model.majority for p, _ in pairs]
        abstained = [a for _, a in pairs]

    res = metrics.evaluate(te_labels, preds, abstained, n_boot=1000)
    res.update({
        "model": model.name,
        "fit_seconds": round(fit_s, 2),
        "predict_seconds": round(predict_s, 2),
        "rows_per_second": round(len(te_texts) / predict_s, 1) if predict_s > 0 else None,
    })
    return res


def dev_sweep(splits, task="product") -> list:
    """仅在 dev 上选择词表规模；记录全部配置，避免"只看最优"的选择性报告。"""
    tr, dev = splits["train"], splits["dev"]
    tr_texts = [c.narrative for c in tr]
    tr_labels = [c.product if task == "product" else c.issue for c in tr]
    dev_texts = [c.narrative for c in dev]
    dev_labels = [c.product if task == "product" else c.issue for c in dev]

    out = []
    for min_df in (2, 3, 5):
        for max_features in (10000, 20000, 50000):
            m = MultinomialNB(min_df=min_df, max_features=max_features)
            m.fit(tr_texts, tr_labels)
            pred = m.predict(dev_texts)
            out.append({
                "min_df": min_df, "max_features": max_features,
                "vocab": m.vectorizer.dim,
                "dev_macro_f1": round(metrics.macro_f1(dev_labels, pred), 4),
                "dev_accuracy": round(metrics.accuracy(dev_labels, pred), 4),
            })
            print(f"  dev sweep min_df={min_df} max_features={max_features} "
                  f"vocab={m.vectorizer.dim} macroF1={out[-1]['dev_macro_f1']}")
    return out


def main() -> int:
    rows = load_sample()
    splits = split_records(rows)
    tr, dev, te = splits["train"], splits["dev"], splits["test"]
    print(f"train={len(tr)} dev={len(dev)} test={len(te)}")

    sweep = dev_sweep(splits)
    best = max(sweep, key=lambda r: r["dev_macro_f1"])
    print(f"选定 NB 配置：min_df={best['min_df']}, max_features={best['max_features']}")

    models = [
        MajorityBaseline(),
        StratifiedRandomBaseline(),
        CentroidBaseline(min_df=best["min_df"], max_features=best["max_features"], tau=0.10),
        MultinomialNB(min_df=best["min_df"], max_features=best["max_features"]),
    ]

    results = {}
    for task in ("product", "issue"):
        results[task] = []
        for m in models:
            print(f"[{task}] {m.name} ...", flush=True)
            results[task].append(run_model(m, tr, te, task))

    payload = {
        "config": {"seed": config.SEED, "sample_p": config.SAMPLE_P,
                   "windows": {"train": [config.TRAIN_START, config.TRAIN_END],
                               "dev": [config.DEV_START, config.DEV_END],
                               "test": [config.TEST_START, config.TEST_END]},
                   "n": {"train": len(tr), "dev": len(dev), "test": len(te)}},
        "dev_sweep": sweep,
        "selected": {"min_df": best["min_df"], "max_features": best["max_features"]},
        "results": results,
    }
    config.RESULTS.mkdir(parents=True, exist_ok=True)
    (config.RESULTS / "baseline.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n任务 | 模型 | 准确率 | 宏F1 | 覆盖率 | 已答准确率 | 秒")
    for task, rs in results.items():
        for r in rs:
            print(f"{task:7s} | {r['model']:17s} | {r['accuracy']:.2%} | {r['macro_f1']:.2%} "
                  f"| {r['coverage']:.1%} | {r['answered_accuracy']:.2%} | {r['predict_seconds']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

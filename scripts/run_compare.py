# -*- coding: utf-8 -*-
"""阶段三主实验：六种方法在同一划分、同一特征上的比较。

协议（对应报告 §3）：
  * train 2015-03~2021-12 拟合，dev 2022 只用于选超参与弃权门限，
    test 2023-01~2025-09 只评估一次；
  * 特征共享：所有学习型模型共用同一个 FeatureBank（min_df / max_features
    取自阶段二在 dev 上的选择），差别只在分类器；
  * 随机性：确定性模型（majority / centroid / naive_bayes）跑一次；
    参数模型跑 3 个种子，报告均值与标准差；
  * 输出 results/compare.json，报告的表格与图全部由它生成。

用法：python scripts/run_compare.py
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cfpb_triage import config, metrics
from cfpb_triage.baselines import (CentroidBaseline, MajorityBaseline,
                                   MultinomialNB)
from cfpb_triage.data_access import load_sample, split_records
from cfpb_triage.models import (FeatureBank, abstain_by_confidence, count_params,
                                make_model)

SEEDS = [20261015, 20261016, 20261017]
MIN_DF, MAX_FEATURES = 3, 20000

# dev 上的候选网格（不看 test）
GRID = {
    "logreg": [{"C": c, "class_weight": w, "max_iter": 300}
               for c in (0.5, 1.0, 4.0) for w in ("balanced", None)],
    "svm": [{"C": c, "class_weight": w}
            for c in (0.1, 0.5, 2.0) for w in ("balanced", None)],
    "mlp": [{"hidden": (64,), "alpha": a, "max_iter": 40, "lr": 1e-3}
            for a in (1e-4, 1e-3)],
}


def labels_of(rows, task):
    return [c.product if task == "product" else c.issue for c in rows]


def texts_of(rows):
    return [c.narrative for c in rows]


def eval_builtin(model, texts, yte, fit_texts=None, fit_labels=None) -> dict:
    """阶段二的两个基线（纯标准库实现）走自己的接口。"""
    if fit_texts is not None:
        t0 = time.perf_counter()
        model.fit(fit_texts, fit_labels)
        fit_s = time.perf_counter() - t0
    else:
        fit_s = 0.0
    t0 = time.perf_counter()
    preds = model.predict(texts)
    pred_s = time.perf_counter() - t0
    res = metrics.evaluate(yte, preds, None, n_boot=1000)
    res.update({"fit_seconds": round(fit_s, 3), "predict_seconds": round(pred_s, 3),
                "rows_per_second": round(len(yte) / pred_s, 1) if pred_s else None,
                "n_params": 0})
    return res


def eval_sk(kind, params, Xtr, ytr, Xte, yte, seed) -> dict:
    m = make_model(kind, seed=seed, **params)
    t0 = time.perf_counter()
    m.fit(Xtr, ytr)
    fit_s = time.perf_counter() - t0
    t0 = time.perf_counter()
    proba = m.predict_proba(Xte)
    pred_s = time.perf_counter() - t0
    preds, abst = abstain_by_confidence(proba, m.labels, tau=0.0)
    res = metrics.evaluate(yte, preds, abst, n_boot=1000)
    res.update({"fit_seconds": round(fit_s, 3), "predict_seconds": round(pred_s, 3),
                "rows_per_second": round(len(yte) / pred_s, 1) if pred_s else None,
                "n_params": count_params(m)})
    return res


def summarise(runs):
    """把多个种子的结果压成 mean / std（不含 per_class 与 confusion 的均值）。"""
    keys = ("accuracy", "macro_f1", "weighted_f1", "coverage", "answered_accuracy")
    agg = {}
    for k in keys:
        vals = [r[k] for r in runs]
        agg[k] = float(np.mean(vals))
        agg[k + "_std"] = float(np.std(vals, ddof=1)) if len(vals) > 1 else 0.0
    agg["macro_f1_ci"] = runs[0]["macro_f1_ci"]
    agg["fit_seconds"] = float(np.mean([r["fit_seconds"] for r in runs]))
    agg["predict_seconds"] = float(np.mean([r["predict_seconds"] for r in runs]))
    agg["rows_per_second"] = float(np.mean([r["rows_per_second"] for r in runs]))
    agg["n_params"] = runs[0]["n_params"]
    return agg


def main() -> int:
    rows = load_sample()
    splits = split_records(rows)
    tr, dev, te = splits["train"], splits["dev"], splits["test"]
    print(f"train={len(tr)} dev={len(dev)} test={len(te)}", flush=True)

    payload = {"config": {"seed": config.SEED, "seeds": SEEDS,
                          "min_df": MIN_DF, "max_features": MAX_FEATURES,
                          "n": {"train": len(tr), "dev": len(dev), "test": len(te)}},
               "grid": {}, "selected": {}, "results": {}, "per_class": {}}

    for task in ("product", "issue"):
        print(f"\n===== 任务：{task} =====", flush=True)
        ytr, ydv, yte = labels_of(tr, task), labels_of(dev, task), labels_of(te, task)

        t0 = time.perf_counter()
        fb = FeatureBank(min_df=MIN_DF, max_features=MAX_FEATURES)
        Xtr = fb.fit_transform(texts_of(tr))
        Xdv = fb.transform(texts_of(dev))
        Xte = fb.transform(texts_of(te))
        print(f"特征：dim={fb.dim} nnz={Xtr.nnz} 用时 {time.perf_counter()-t0:.1f}s",
              flush=True)

        # ---- dev 网格：只在这里看 dev ----
        grid_rows, chosen = [], {}
        for kind, cand in GRID.items():
            best = None
            for params in cand:
                m = make_model(kind, seed=SEEDS[0], **params).fit(Xtr, ytr)
                pred = m.predict(Xdv)
                f1 = metrics.macro_f1(ydv, pred)
                grid_rows.append({"model": kind, "params": params,
                                  "dev_macro_f1": round(f1, 4),
                                  "dev_accuracy": round(metrics.accuracy(ydv, pred), 4)})
                print(f"  [grid] {kind:7s} {params} devF1={f1:.4f}", flush=True)
                if best is None or f1 > best[0]:
                    best = (f1, params)
            chosen[kind] = best[1]
        payload["grid"][task] = [
            {**r, "params": {k: (list(v) if isinstance(v, tuple) else v)
                             for k, v in r["params"].items()}} for r in grid_rows]
        payload["selected"][task] = {
            k: {kk: (list(vv) if isinstance(vv, tuple) else vv) for kk, vv in v.items()}
            for k, v in chosen.items()}

        # ---- test 一次性评估 ----
        res = []
        res.append({"model": "majority",
                    **eval_builtin(MajorityBaseline(), texts_of(te), yte, texts_of(tr), ytr)})
        res.append({"model": "centroid",
                    **eval_builtin(CentroidBaseline(min_df=MIN_DF,
                                                    max_features=MAX_FEATURES, tau=0.0),
                                   texts_of(te), yte, texts_of(tr), ytr)})
        res.append({"model": "naive_bayes",
                    **eval_builtin(MultinomialNB(min_df=MIN_DF,
                                                 max_features=MAX_FEATURES),
                                   texts_of(te), yte, texts_of(tr), ytr)})

        for kind in ("logreg", "svm", "mlp"):
            runs = []
            for seed in SEEDS:
                r = eval_sk(kind, chosen[kind], Xtr, ytr, Xte, yte, seed)
                runs.append(r)
                print(f"  [test] {kind:7s} seed={seed} macroF1={r['macro_f1']:.4f} "
                      f"acc={r['accuracy']:.4f} ({r['fit_seconds']}s)", flush=True)
            res.append({"model": kind, "params": chosen[kind], "runs": runs,
                        "mean": summarise(runs)})

        payload["results"][task] = res
        payload.setdefault("per_class", {})[task] = {}
        payload.setdefault("confusion", {})[task] = {}
        for r in res:
            if r["model"] == "logreg":
                payload["per_class"][task]["logreg"] = r["runs"][0]["per_class"]
                payload["confusion"][task]["logreg"] = r["runs"][0]["confusion"]
            elif r["model"] in ("centroid", "naive_bayes"):
                payload["per_class"][task][r["model"]] = r.get("per_class")
                payload["confusion"][task][r["model"]] = r.get("confusion")

        print(f"\n[{task}] 汇总", flush=True)
        for r in res:
            a = r.get("mean", r)
            print(f"  {r['model']:13s} F1={a['macro_f1']:.4f} acc={a['accuracy']:.4f} "
                  f"fit={a['fit_seconds']}s", flush=True)

    config.RESULTS.mkdir(parents=True, exist_ok=True)
    (config.RESULTS / "compare.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2, default=float),
        encoding="utf-8")
    print("\n已写入 results/compare.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())

# -*- coding: utf-8 -*-
"""阶段四：把阶段三选定的模型冻结成可部署工件，并在 dev 上确定路由门限。

流程（报告 §5.1 逐步对应）：
  1. 用 train（2015-03~2021-12）拟合 FeatureBank 与线性 SVM，参数取阶段三
     dev 网格选中的一组，**不再调参**；
  2. 在 dev（2022 全年）上按期望代价网格搜索两条门限，代价函数写进
     manifest，便于审计；
  3. 把特征、分类器、manifest 一起序列化为单个 pkl，并另存一份可读的
     manifest.json；
  4. 打印 dev 上的路由分布与代价，test 留给 run_system_eval.py 只评估一次。

注意：本脚本**不读 test**，因此门限选择不构成对测试集的调参。
"""
from __future__ import annotations

import json
import pickle
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import numpy as np

from cfpb_triage import config, metrics
from cfpb_triage.data_access import load_sample, split_records
from cfpb_triage.models import FeatureBank, make_model
from cfpb_triage.service import decide

VERSION = "triage-product-v1"
FEATURES = {"min_df": 3, "max_features": 20000,
            "use_bigrams": True, "sublinear_tf": True}
PARAMS = {"C": 0.1, "class_weight": "balanced"}
COST = {"miss": 10.0, "review": 1.0, "review_anchor_penalty": 0.8,
        "escalate": 1.3,
        "note": "误派一次 = 10 次复核；复核一条 = 1.0，若建议标签错误再加 0.8"
                "（锚定效应，复核员要先推翻建议）；升级（无建议）= 1.3"}
TAU_REVIEW_GRID = [round(0.10 + 0.05 * i, 2) for i in range(11)]     # 0.10–0.60
TAU_AUTO_GRID = [round(0.45 + 0.05 * i, 2) for i in range(10)]      # 0.45–0.90


def expected_cost(proba: np.ndarray, chars: np.ndarray, y: list, labels: list,
                  tau_auto: float, tau_review: float) -> dict:
    """在 dev 上算平均期望代价与路由分布（与线上 decide() 完全同一套规则）。"""
    total = 0.0
    auto = auto_ok = review = escalate = 0
    wrong_auto = {}
    for i in range(len(y)):
        d = decide(proba[i], int(chars[i]), labels, tau_auto, tau_review)
        if d.status == "auto":
            auto += 1
            if d.label == y[i]:
                auto_ok += 1
            else:
                total += COST["miss"]
                key = f"{y[i]}->{d.label}"
                wrong_auto[key] = wrong_auto.get(key, 0) + 1
        elif d.status == "review":
            review += 1
            total += COST["review"]
            if d.label != y[i]:
                total += COST["review_anchor_penalty"]
        else:
            escalate += 1
            total += COST["escalate"]
    n = len(y)
    return {
        "tau_auto": tau_auto, "tau_review": tau_review,
        "cost_per_case": total / n,
        "cost_per_1000": total / n * 1000,
        "auto_share": auto / n,
        "auto_correct_rate": (auto_ok / auto) if auto else 0.0,
        "misroute_rate": (auto - auto_ok) / n,
        "review_share": review / n,
        "escalate_share": escalate / n,
        "top_misroutes": sorted(wrong_auto.items(), key=lambda kv: -kv[1])[:5],
    }


def main() -> None:
    t_start = time.perf_counter()
    rows = load_sample()
    sp = split_records(rows)
    tr, dv = sp["train"], sp["dev"]
    print(f"[freeze] train={len(tr):,} dev={len(dv):,}")

    fb = FeatureBank(**FEATURES)
    Xtr = fb.fit_transform([c.narrative for c in tr])
    Xdv = fb.transform([c.narrative for c in dv])
    ytr = [c.product for c in tr]
    ydv = [c.product for c in dv]
    print(f"[freeze] 特征 {fb.dim:,} 维，nnz(train)={Xtr.nnz:,}")

    t0 = time.perf_counter()
    model = make_model("svm", seed=config.SEED, **PARAMS).fit(Xtr, ytr)
    fit_s = time.perf_counter() - t0
    labels = list(model.labels)
    proba = model.predict_proba(Xdv)
    chars = np.array([len(c.narrative) for c in dv])

    best = None
    grid = []
    for ta in TAU_AUTO_GRID:
        for tr_ in TAU_REVIEW_GRID:
            if tr_ >= ta:
                continue
            r = expected_cost(proba, chars, ydv, labels, ta, tr_)
            grid.append(r)
            if best is None or r["cost_per_case"] < best["cost_per_case"]:
                best = r
    print(f"[freeze] 门限网格 {len(grid)} 组，最优 "
          f"τ_auto={best['tau_auto']:.2f} τ_review={best['tau_review']:.2f} "
          f"代价/千条={best['cost_per_1000']:.1f}")

    # 参考点：全自动（不弃权）与全人工，用于报告中的对比
    always_auto = expected_cost(proba, chars, ydv, labels, 0.0, 0.0)
    always_auto.update({"tau_auto": 0.0, "tau_review": 0.0,
                        "policy": "全自动"})
    naive_070 = expected_cost(proba, chars, ydv, labels, 0.70, 0.40)
    naive_070.update({"policy": "经验门限 0.70/0.40"})

    preds = [decide(proba[i], int(chars[i]), labels,
                    best["tau_auto"], best["tau_review"]).label or metrics.ABSTAIN
             for i in range(len(ydv))]
    dev_metrics = {
        "macro_f1": metrics.macro_f1(ydv, preds, labels=labels),
        "accuracy": metrics.accuracy(ydv, preds),
        "coverage": best["auto_share"],
        "answered_accuracy": metrics.accuracy(
            [y for y, p in zip(ydv, preds) if p != metrics.ABSTAIN],
            [p for p in preds if p != metrics.ABSTAIN]),
    }

    manifest = {
        "version": VERSION,
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "model": {"kind": "svm", "params": PARAMS, "seed": config.SEED,
                  "fit_seconds": round(fit_s, 2)},
        "features": FEATURES,
        "labels": labels,
        "labels_zh": {k: config.PRODUCT_LABELS_ZH.get(k, k) for k in labels},
        "trained_window": [config.TRAIN_START, config.TRAIN_END],
        "train_rows": len(tr),
        "dev_rows": len(dv),
        "taus": {"auto": best["tau_auto"], "review": best["tau_review"]},
        "cost_model": COST,
        "dev_metrics": dev_metrics,
        "dev_routing": {k: best[k] for k in
                        ("auto_share", "auto_correct_rate", "misroute_rate",
                         "review_share", "escalate_share", "cost_per_1000",
                         "top_misroutes")},
        "threshold_search": {
            "grid_size": len(grid),
            "best": best,
            "always_auto": always_auto,
            "naive_0.70_0.40": naive_070,
            "grid": grid,
        },
        "limitations": [
            "仅英文叙述；非英文直接拒绝（E_LANG）",
            "标签体系固定为 10 类产品，新增类别需重训并升版本",
            "训练窗口止于 2021-12-31，2024 年官方分类法变更后需重新评估",
            "置信度为 softmax(2z) 伪概率，未经概率校准，不能当作真实命中率",
        ],
    }

    config.MODELS.mkdir(parents=True, exist_ok=True)
    with open(config.ARTIFACT, "wb") as f:
        pickle.dump({"feature_bank": fb, "classifier": model,
                     "manifest": manifest}, f, protocol=4)
    config.MANIFEST.write_text(
        json.dumps({k: v for k, v in manifest.items() if k != "threshold_search"},
                   ensure_ascii=False, indent=2), encoding="utf-8")
    (config.RESULTS / "threshold_search.json").write_text(
        json.dumps(manifest["threshold_search"], ensure_ascii=False, indent=2),
        encoding="utf-8")

    size_mb = config.ARTIFACT.stat().st_size / 1e6
    print(f"[freeze] 写入 {config.ARTIFACT.name}（{size_mb:.1f} MB）；"
          f"dev 宏 F1={dev_metrics['macro_f1']:.4f} 自动率={best['auto_share']:.3f} "
          f"误派率={best['misroute_rate']:.4f} 耗时 {time.perf_counter()-t_start:.1f}s")


if __name__ == "__main__":
    main()

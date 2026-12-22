# -*- coding: utf-8 -*-
"""受控消融与敏感性实验（全部在 dev 上决策，test 只用于最终确认）。

五组实验：
  A. 特征开关  : bigram / 子线性 tf / 词表规模 / min_df 的逐项关闭
  B. 类别权重  : balanced 与 natural 先验对宏 F1 与准确率的取舍
  C. 输入长度  : 只取叙述前 400 字符 vs 全文
  D. 弃权门限  : τ 网格在 dev 上选，test 上只报一次
  E. 学习曲线  : 25/50/75/100% 训练量，判断数据是否饱和

用法：python scripts/run_ablation.py
"""
from __future__ import annotations

import json
import random
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cfpb_triage import config, metrics
from cfpb_triage.data_access import load_sample, split_records
from cfpb_triage.models import FeatureBank, abstain_by_confidence, make_model

SEED = config.SEED
BASE = {"min_df": 3, "max_features": 20000, "use_bigrams": True, "sublinear_tf": True}
LR = {"C": 1.0, "class_weight": "balanced", "max_iter": 300}
TAUS = [0.0, 0.20, 0.30, 0.40, 0.50, 0.60]


def labels_of(rows, task):
    return [c.product if task == "product" else c.issue for c in rows]


def fit_eval(tr_texts, ytr, dv_texts, ydv, feat=None, lr=None):
    fb = FeatureBank(**(feat or BASE))
    Xtr = fb.fit_transform(tr_texts)
    Xdv = fb.transform(dv_texts)
    m = make_model("logreg", seed=SEED, **(lr or LR)).fit(Xtr, ytr)
    pred = m.predict(Xdv)
    return (round(metrics.macro_f1(ydv, pred), 4),
            round(metrics.accuracy(ydv, pred), 4), fb.dim)


def main() -> int:
    rows = load_sample()
    splits = split_records(rows)
    tr, dev, te = splits["train"], splits["dev"], splits["test"]
    out = {"config": {"base": BASE, "logreg": LR, "seed": SEED}, "feature": {},
           "weight": {}, "truncation": {}, "abstain": {}, "learning_curve": {}}

    for task in ("product", "issue"):
        ytr, ydv, yte = labels_of(tr, task), labels_of(dev, task), labels_of(te, task)
        tr_texts, dv_texts, te_texts = ([c.narrative for c in tr],
                                        [c.narrative for c in dev],
                                        [c.narrative for c in te])
        print(f"\n===== {task} =====", flush=True)

        # A. 特征开关
        variants = [
            ("full", {}),
            ("no_bigram", {"use_bigrams": False}),
            ("no_sublinear", {"sublinear_tf": False}),
            ("vocab_10k", {"max_features": 10000}),
            ("vocab_50k", {"max_features": 50000}),
            ("min_df_1", {"min_df": 1}),
            ("min_df_5", {"min_df": 5}),
        ]
        out["feature"][task] = []
        for name, patch in variants:
            feat = {**BASE, **patch}
            f1, acc, dim = fit_eval(tr_texts, ytr, dv_texts, ydv, feat=feat)
            out["feature"][task].append({"variant": name, "dev_macro_f1": f1,
                                         "dev_accuracy": acc, "dim": dim})
            print(f"  [A] {name:13s} dim={dim:6d} F1={f1:.4f} acc={acc:.4f}", flush=True)

        # B. 类别权重
        out["weight"][task] = []
        for wname, w in (("balanced", "balanced"), ("natural", None)):
            lr = {**LR, "class_weight": w}
            f1, acc, _ = fit_eval(tr_texts, ytr, dv_texts, ydv, lr=lr)
            out["weight"][task].append({"class_weight": wname, "dev_macro_f1": f1,
                                        "dev_accuracy": acc})
            print(f"  [B] class_weight={wname:9s} F1={f1:.4f} acc={acc:.4f}", flush=True)

        # C. 输入长度
        out["truncation"][task] = [
            {"variant": "full", "dev_macro_f1": out["feature"][task][0]["dev_macro_f1"],
             "dev_accuracy": out["feature"][task][0]["dev_accuracy"]}]
        cut = [t[:400] for t in tr_texts]
        cut_dv = [t[:400] for t in dv_texts]
        f1, acc, _ = fit_eval(cut, ytr, cut_dv, ydv)
        out["truncation"][task].append({"variant": "first_400_chars",
                                        "dev_macro_f1": f1, "dev_accuracy": acc})
        print(f"  [C] first_400_chars F1={f1:.4f} acc={acc:.4f}", flush=True)

        # D. 弃权门限：dev 选 τ，test 只报一次
        fb = FeatureBank(**BASE)
        Xtr = fb.fit_transform(tr_texts)
        Xdv = fb.transform(dv_texts)
        Xte = fb.transform(te_texts)
        m = make_model("logreg", seed=SEED, **LR).fit(Xtr, ytr)
        pdv = m.predict_proba(Xdv)
        pte = m.predict_proba(Xte)
        rows_d = []
        for tau in TAUS:
            pred, abst = abstain_by_confidence(pdv, m.labels, tau)
            r = metrics.evaluate(ydv, pred, abst, n_boot=200)
            rows_d.append({"tau": tau, "dev_macro_f1": round(r["macro_f1"], 4),
                           "dev_accuracy": round(r["accuracy"], 4),
                           "coverage": round(r["coverage"], 4),
                           "answered_accuracy": round(r["answered_accuracy"], 4)})
            print(f"  [D] tau={tau:.2f} F1={r['macro_f1']:.4f} cov={r['coverage']:.3f} "
                  f"ans={r['answered_accuracy']:.4f}", flush=True)
        best_tau = max(rows_d, key=lambda r: r["dev_macro_f1"])["tau"]
        pred, abst = abstain_by_confidence(pte, m.labels, best_tau)
        r_test = metrics.evaluate(yte, pred, abst, n_boot=1000)
        out["abstain"][task] = {"dev_curve": rows_d, "selected_tau": best_tau,
                                "test": {"macro_f1": round(r_test["macro_f1"], 4),
                                         "macro_f1_ci": r_test["macro_f1_ci"],
                                         "coverage": round(r_test["coverage"], 4),
                                         "answered_accuracy": round(
                                             r_test["answered_accuracy"], 4),
                                         "accuracy": round(r_test["accuracy"], 4)}}
        print(f"  [D] 选中 tau={best_tau}，test F1={r_test['macro_f1']:.4f} "
              f"cov={r_test['coverage']:.3f}", flush=True)

        # E. 学习曲线
        rng = random.Random(SEED)
        idx = list(range(len(tr_texts)))
        rng.shuffle(idx)
        out["learning_curve"][task] = []
        for frac in (0.25, 0.50, 0.75, 1.00):
            k = int(len(idx) * frac)
            sub = [idx[i] for i in range(k)]
            f1, acc, _ = fit_eval([tr_texts[i] for i in sub], [ytr[i] for i in sub],
                                  dv_texts, ydv)
            out["learning_curve"][task].append({"frac": frac, "n_train": k,
                                                "dev_macro_f1": f1, "dev_accuracy": acc})
            print(f"  [E] {frac:.0%} n={k} F1={f1:.4f} acc={acc:.4f}", flush=True)

    (config.RESULTS / "ablation.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=2, default=float), encoding="utf-8")
    print("\n已写入 results/ablation.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())

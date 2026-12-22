# -*- coding: utf-8 -*-
"""错误分析：混淆对、子组退化、模型分歧、标签歧义与置信度校准。

全部在 test 上做（模型已冻结，不再调参），输出 results/errors.json。
报告的 §5 与图表全部由它生成，案例文本按原文截断 400 字符保存，便于人工复核。

用法：python scripts/run_error_analysis.py
"""
from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cfpb_triage import config, metrics
from cfpb_triage.baselines import CentroidBaseline, MultinomialNB
from cfpb_triage.data_access import load_sample, split_records
from cfpb_triage.models import FeatureBank, make_model
from cfpb_triage.preprocess import clean

SEED = config.SEED
LR_DEFAULT = {"C": 1.0, "class_weight": "balanced", "max_iter": 300}
MIN_DF, MAX_FEATURES = 3, 20000


def selected_params(task: str) -> dict:
    """优先用 run_compare.py 在 dev 上选出的配置，保证与主表同一个模型。"""
    p = config.RESULTS / "compare.json"
    if p.exists():
        sel = json.loads(p.read_text(encoding="utf-8")).get("selected", {})
        got = (sel.get(task) or {}).get("logreg")
        if got:
            return {**LR_DEFAULT, **got}
    return dict(LR_DEFAULT)


def labels_of(rows, task):
    return [c.product if task == "product" else c.issue for c in rows]


def len_bin(n: int) -> str:
    if n < 200:
        return "<200"
    if n < 600:
        return "200-599"
    if n < 1500:
        return "600-1499"
    return ">=1500"


def subgroup_stats(rows, y_true, y_pred, key_fn) -> dict:
    buckets = defaultdict(list)
    for i, r in enumerate(rows):
        buckets[key_fn(r, i)].append(i)
    out = {}
    for k, idx in sorted(buckets.items()):
        t = [y_true[i] for i in idx]
        p = [y_pred[i] for i in idx]
        out[k] = {"n": len(idx), "accuracy": round(metrics.accuracy(t, p), 4),
                  "macro_f1": round(metrics.macro_f1(t, p), 4)}
    return out


def main() -> int:
    rows = load_sample()
    splits = split_records(rows)
    tr, te = splits["train"], splits["test"]
    out = {}

    for task in ("product", "issue"):
        ytr, yte = labels_of(tr, task), labels_of(te, task)
        tr_texts = [c.narrative for c in tr]
        te_texts = [c.narrative for c in te]

        fb = FeatureBank(min_df=MIN_DF, max_features=MAX_FEATURES)
        Xtr = fb.fit_transform(tr_texts)
        Xte = fb.transform(te_texts)

        lr = make_model("logreg", seed=SEED, **selected_params(task)).fit(Xtr, ytr)
        proba = lr.predict_proba(Xte)
        pred_lr = [lr.labels[i] for i in proba.argmax(axis=1)]
        conf = proba.max(axis=1).tolist()

        nb = MultinomialNB(min_df=MIN_DF, max_features=MAX_FEATURES).fit(tr_texts, ytr)
        pred_nb = nb.predict(te_texts)
        cen = CentroidBaseline(min_df=MIN_DF, max_features=MAX_FEATURES, tau=0.0)
        cen.fit(tr_texts, ytr)
        pred_cen = cen.predict(te_texts)

        # ---- 1. 混淆对 ----
        pairs = Counter((t, p) for t, p in zip(yte, pred_lr) if t != p)
        top_pairs = [{"true": t, "pred": p, "n": n,
                      "share_of_errors": round(n / sum(pairs.values()), 4)}
                     for (t, p), n in pairs.most_common(12)]

        # ---- 2. 子组 ----
        def year_of(r, i):
            return r.date[:4]

        def ph_of(r, i):
            return "has_placeholder" if any(tok in r.narrative
                                            for tok in config.REDACTION_TOKENS) else "clean"

        sub = {
            "year": subgroup_stats(te, yte, pred_lr, year_of),
            "length": subgroup_stats(te, yte, pred_lr, lambda r, i: len_bin(len(r.narrative))),
            "placeholder": subgroup_stats(te, yte, pred_lr, ph_of),
        }
        if task == "product":
            sub["true_class"] = subgroup_stats(te, yte, pred_lr, lambda r, i: r.product)

        # ---- 3. 模型分歧 ----
        lr_ok = [a == b for a, b in zip(yte, pred_lr)]
        nb_ok = [a == b for a, b in zip(yte, pred_nb)]
        cen_ok = [a == b for a, b in zip(yte, pred_cen)]
        disagree = {
            "lr_ok_nb_wrong": sum(1 for a, b in zip(lr_ok, nb_ok) if a and not b),
            "nb_ok_lr_wrong": sum(1 for a, b in zip(nb_ok, lr_ok) if a and not b),
            "both_wrong": sum(1 for a, b in zip(lr_ok, nb_ok) if not a and not b),
            "both_ok": sum(1 for a, b in zip(lr_ok, nb_ok) if a and b),
            "all_three_wrong": sum(1 for a, b, c in zip(lr_ok, nb_ok, cen_ok)
                                   if not a and not b and not c),
        }

        # ---- 4. 标签歧义：清洗后完全相同的叙述是否有不同标签 ----
        by_text = defaultdict(set)
        for r, y in zip(te, yte):
            by_text[clean(r.narrative)].add(y)
        ambiguous = [len(by_text[clean(r.narrative)]) > 1 for r in te]
        n_amb = sum(ambiguous)
        err_idx = [i for i, ok in enumerate(lr_ok) if not ok]
        amb_in_err = sum(1 for i in err_idx if ambiguous[i])
        ambiguity = {
            "test_rows": len(te),
            "ambiguous_rows": n_amb,
            "ambiguous_share": round(n_amb / len(te), 4),
            "errors_total": len(err_idx),
            "errors_on_ambiguous": amb_in_err,
            "error_rate_on_ambiguous": round(
                amb_in_err / n_amb, 4) if n_amb else None,
            "error_rate_on_unambiguous": round(
                (len(err_idx) - amb_in_err) / (len(te) - n_amb), 4) if n_amb < len(te) else None,
        }

        # ---- 5. 置信度校准 ----
        bins = [(0.0, 0.3), (0.3, 0.5), (0.5, 0.7), (0.7, 0.9), (0.9, 1.01)]
        calibration = []
        c_arr = np.asarray(conf)
        ok_arr = np.asarray(lr_ok)
        for lo, hi in bins:
            mask = (c_arr >= lo) & (c_arr < hi)
            n = int(mask.sum())
            calibration.append({"lo": lo, "hi": hi, "n": n,
                                "share": round(n / len(te), 4),
                                "accuracy": round(float(ok_arr[mask].mean()), 4) if n else None})

        # ---- 6. 案例：按 (真实, 预测) 抽 3 条高置信错误 ----
        cases = []
        for (t, p), _n in pairs.most_common(4):
            picked = 0
            for i, (yt, yp) in enumerate(zip(yte, pred_lr)):
                if yt == t and yp == p and picked < 3:
                    cases.append({
                        "true": t, "pred": p, "confidence": round(conf[i], 3),
                        "year": te[i].date[:4], "chars": len(te[i].narrative),
                        "text": te[i].narrative[:400].replace("\n", " "),
                    })
                    picked += 1

        # 两模型都错、且置信度极高的样本（最可能是标签噪声）
        hard = []
        for i, (a, b) in enumerate(zip(lr_ok, nb_ok)):
            if not a and not b and conf[i] >= 0.85 and len(hard) < 6:
                hard.append({"true": yte[i], "pred": pred_lr[i], "nb_pred": pred_nb[i],
                             "confidence": round(conf[i], 3),
                             "text": te[i].narrative[:400].replace("\n", " ")})

        out[task] = {
            "n_test": len(te),
            "macro_f1": round(metrics.macro_f1(yte, pred_lr), 4),
            "accuracy": round(metrics.accuracy(yte, pred_lr), 4),
            "per_class": metrics.per_class(yte, pred_lr, sorted(set(yte))),
            "top_confusions": top_pairs,
            "subgroups": sub,
            "disagreement": disagree,
            "ambiguity": ambiguity,
            "calibration": calibration,
            "cases": cases,
            "hard_cases": hard,
        }
        print(f"[{task}] F1={out[task]['macro_f1']:.4f} 歧义行={n_amb} "
              f"({out[task]['ambiguity']['ambiguous_share']:.1%}) 完成", flush=True)

    (config.RESULTS / "errors.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=2, default=float), encoding="utf-8")
    print("已写入 results/errors.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())

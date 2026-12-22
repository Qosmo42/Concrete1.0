# -*- coding: utf-8 -*-
"""评估指标：逐类 P/R/F1、宏/加权平均、混淆矩阵、自助法置信区间。

约定：
  * 弃权（abstain=True）在"总体指标"中计为错误，同时单独报告覆盖率与已答准确率；
  * 主指标是宏平均 F1——类别占比极不均衡时，准确率会被多数类主导；
  * 所有区间均为 1000 次分层无放回重抽样的 2.5/97.5 分位（seed 固定）。
"""
from __future__ import annotations

import random
from collections import Counter, defaultdict
from typing import Dict, List, Sequence, Tuple

ABSTAIN = "__ABSTAIN__"


def confusion(y_true: Sequence[str], y_pred: Sequence[str]) -> Dict[Tuple[str, str], int]:
    m: Dict[Tuple[str, str], int] = defaultdict(int)
    for t, p in zip(y_true, y_pred):
        m[(t, p)] += 1
    return dict(m)


def per_class(y_true: Sequence[str], y_pred: Sequence[str],
              labels: Sequence[str] | None = None) -> Dict[str, Dict[str, float]]:
    labels = sorted(labels or set(y_true) | set(y_pred))
    out: Dict[str, Dict[str, float]] = {}
    for lb in labels:
        tp = sum(1 for t, p in zip(y_true, y_pred) if t == lb and p == lb)
        fp = sum(1 for t, p in zip(y_true, y_pred) if t != lb and p == lb)
        fn = sum(1 for t, p in zip(y_true, y_pred) if t == lb and p != lb)
        prec = tp / (tp + fp) if tp + fp else 0.0
        rec = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
        out[lb] = {"support": tp + fn, "tp": tp, "fp": fp, "fn": fn,
                   "precision": prec, "recall": rec, "f1": f1}
    return out


def macro_f1(y_true: Sequence[str], y_pred: Sequence[str],
             labels: Sequence[str] | None = None) -> float:
    pc = per_class(y_true, y_pred, labels)
    return sum(v["f1"] for v in pc.values()) / len(pc) if pc else 0.0


def weighted_f1(y_true: Sequence[str], y_pred: Sequence[str],
                labels: Sequence[str] | None = None) -> float:
    pc = per_class(y_true, y_pred, labels)
    n = sum(v["support"] for v in pc.values()) or 1
    return sum(v["f1"] * v["support"] for v in pc.values()) / n


def accuracy(y_true: Sequence[str], y_pred: Sequence[str]) -> float:
    return sum(t == p for t, p in zip(y_true, y_pred)) / len(y_true) if y_true else 0.0


def bootstrap_ci(y_true: Sequence[str], y_pred: Sequence[str],
                 metric_fn=macro_f1, n_boot: int = 1000,
                 seed: int = 20261015) -> Tuple[float, float, float]:
    """返回 (点估计, 下界, 上界)，对样本做有放回重抽样。"""
    rng = random.Random(seed)
    m = len(y_true)
    if m == 0:
        return 0.0, 0.0, 0.0
    point = metric_fn(y_true, y_pred)
    vals: List[float] = []
    for _ in range(n_boot):
        idx = [rng.randrange(m) for _ in range(m)]
        vals.append(metric_fn([y_true[i] for i in idx], [y_pred[i] for i in idx]))
    vals.sort()
    lo = vals[int(0.025 * n_boot)]
    hi = vals[min(n_boot - 1, int(0.975 * n_boot))]
    return point, lo, hi


def _scores_from_pairs(pairs: Dict[Tuple[str, str], int], labels: Sequence[str],
                       total: int) -> Tuple[float, float]:
    """由 (真实, 预测) 计数直接算准确率与宏 F1，避免重复扫描样本列表。"""
    if total <= 0:
        return 0.0, 0.0
    correct = sum(c for (t, p), c in pairs.items() if t == p)
    acc = correct / total
    tp = {lb: pairs.get((lb, lb), 0) for lb in labels}
    pred = {lb: 0 for lb in labels}
    true = {lb: 0 for lb in labels}
    for (t, p), c in pairs.items():
        if p in pred:
            pred[p] += c
        if t in true:
            true[t] += c
    f1s = []
    for lb in labels:
        p_ = tp[lb] / pred[lb] if pred[lb] else 0.0
        r_ = tp[lb] / true[lb] if true[lb] else 0.0
        f1s.append(2 * p_ * r_ / (p_ + r_) if p_ + r_ else 0.0)
    return acc, (sum(f1s) / len(f1s) if f1s else 0.0)


def _draw_multinomial(rng, probs: Sequence[float], n: int) -> List[int]:
    """从多项分布抽 n 个计数（逐次二项，O(K) 而非 O(n)）。

    Python >= 3.12 提供 random.binomialvariate；旧版本退回 choices 枚举。
    """
    if hasattr(rng, "binomialvariate"):
        out: List[int] = []
        remaining = n
        rem_p = 1.0
        for p in probs[:-1]:
            if remaining <= 0 or rem_p <= 1e-12:
                out.append(0)
                continue
            q = min(1.0, max(0.0, p / rem_p))
            k = rng.binomialvariate(remaining, q)
            out.append(k)
            remaining -= k
            rem_p -= p
        out.append(remaining)
        return out
    idx = rng.choices(range(len(probs)), weights=probs, k=n)
    cnt = [0] * len(probs)
    for i in idx:
        cnt[i] += 1
    return cnt


def bootstrap_ci_pairs(y_true: Sequence[str], y_pred: Sequence[str],
                       n_boot: int = 1000, seed: int = 20261015,
                       labels: Sequence[str] | None = None) -> Dict[str, List[float]]:
    """基于混淆矩阵计数的自助法：同时给出准确率与宏 F1 的 95% 区间。

    与逐样本重抽样等价（多项分布重抽样），但每次迭代只做 O(K) 次二项抽样
    （K 为不同的"真实-预测"配对数，通常 < 100），把 24,000 条样本 × 1000 次
    的计算量从十几分钟降到不足一秒。
    """
    labels = sorted(labels or set(y_true))
    pairs = Counter(zip(y_true, y_pred))
    keys = list(pairs)
    counts = [pairs[k] for k in keys]
    total = sum(counts)
    if total == 0:
        return {"accuracy": [0.0, 0.0], "macro_f1": [0.0, 0.0]}
    probs = [c / total for c in counts]
    rng = random.Random(seed)
    accs: List[float] = []
    f1s: List[float] = []
    for _ in range(n_boot):
        draws = _draw_multinomial(rng, probs, total)
        sample = {k: d for k, d in zip(keys, draws) if d}
        a, f = _scores_from_pairs(sample, labels, total)
        accs.append(a)
        f1s.append(f)
    accs.sort()
    f1s.sort()
    lo, hi = int(0.025 * n_boot), min(n_boot - 1, int(0.975 * n_boot))
    return {"accuracy": [accs[lo], accs[hi]], "macro_f1": [f1s[lo], f1s[hi]]}


def evaluate(y_true: Sequence[str], y_pred: Sequence[str],
             abstained: Sequence[bool] | None = None,
             n_boot: int = 1000) -> Dict[str, object]:
    """一次性给出报告所需的全部指标。

    语义约定：弃权在总体指标中计为错误（预测置为 __ABSTAIN__，不参与真实类别
    集合的宏平均），同时单独报告覆盖率与已答准确率，避免"少答以提高准确率"。
    """
    n = len(y_true)
    abstained = list(abstained or [False] * n)
    labels = sorted(set(y_true))
    pred_eff = [ABSTAIN if a else p for p, a in zip(y_pred, abstained)]
    kept_true = [t for t, a in zip(y_true, abstained) if not a]
    kept_pred = [p for p, a in zip(y_pred, abstained) if not a]
    acc = accuracy(y_true, pred_eff)
    mf1 = macro_f1(y_true, pred_eff, labels)
    ci = bootstrap_ci_pairs(y_true, pred_eff, n_boot=n_boot, labels=labels)
    acc_lo, acc_hi = ci["accuracy"]
    f1_lo, f1_hi = ci["macro_f1"]
    return {
        "n": n,
        "abstained": sum(1 for a in abstained if a),
        "coverage": sum(1 for a in abstained if not a) / n if n else 0.0,
        "accuracy": acc, "accuracy_ci": [acc_lo, acc_hi],
        "macro_f1": mf1, "macro_f1_ci": [f1_lo, f1_hi],
        "weighted_f1": weighted_f1(y_true, pred_eff, labels),
        "answered_accuracy": accuracy(kept_true, kept_pred) if kept_true else 0.0,
        "per_class": per_class(y_true, pred_eff, labels),
        "confusion": {f"{t}->{p}": v for (t, p), v in
                      sorted(confusion(y_true, pred_eff).items(), key=lambda kv: -kv[1])},
    }

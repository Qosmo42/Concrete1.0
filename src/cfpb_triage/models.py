# -*- coding: utf-8 -*-
"""阶段三的比较模型：统一"特征 -> 分类器 -> 概率"接口。

设计约定（报告 §2、§3 必须逐条对应）：
  * 特征共享：所有学习型模型共用同一个 `FeatureBank`（同一词表、同一 IDF、
    同一 L2 归一），唯一差别是分类器本身，保证比较公平；
  * 概率统一：`predict_proba` 一律给出 (n, K) 的后验，线性 SVM 的
    decision_function 经 softmax(缩放) 转成伪概率，弃权门限才有可比口径；
  * 弃权外置：模型本身不弃权，由 `abstain_by_confidence` 统一施加门限，
    这样同一模型可以在不同 τ 下复用（敏感性分析只需一次训练）。
"""
from __future__ import annotations

from typing import Dict, List, Sequence, Tuple

import numpy as np
from scipy import sparse as sp
from sklearn.linear_model import LogisticRegression
from sklearn.neural_network import MLPClassifier
from sklearn.svm import LinearSVC

from .features import TfidfVectorizer


class FeatureBank:
    """把 `TfidfVectorizer` 的稀疏行列表转成 scipy CSR，供 sklearn 使用。"""

    def __init__(self, min_df: int = 3, max_features: int = 20000,
                 use_bigrams: bool = True, sublinear_tf: bool = True) -> None:
        self.vec = TfidfVectorizer(max_features=max_features, min_df=min_df,
                                   use_bigrams=use_bigrams,
                                   sublinear_tf=sublinear_tf)

    def fit(self, texts: Sequence[str]) -> "FeatureBank":
        self.vec.fit(texts)
        return self

    def transform(self, texts: Sequence[str]) -> sp.csr_matrix:
        indptr = [0]
        indices: List[int] = []
        data: List[float] = []
        for t in texts:
            row = self.vec.transform(t)
            for j, v in row:
                indices.append(j)
                data.append(v)
            indptr.append(len(indices))
        return sp.csr_matrix(
            (np.asarray(data, dtype=np.float64),
             np.asarray(indices, dtype=np.int32),
             np.asarray(indptr, dtype=np.int64)),
            shape=(len(texts), self.vec.dim))

    def fit_transform(self, texts: Sequence[str]) -> sp.csr_matrix:
        return self.fit(texts).transform(texts)

    @property
    def dim(self) -> int:
        return self.vec.dim


def _softmax(z: np.ndarray) -> np.ndarray:
    z = z - z.max(axis=1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(axis=1, keepdims=True)


class SkClassifier:
    """三种分类器的统一外壳。

    kind:
      * ``logreg``  : L2 正则多项逻辑回归（判别式线性，权重可解释）
      * ``svm``     : 线性支持向量机（平方 hinge，最大间隔）
      * ``mlp``     : 单隐层 ReLU 网络（非线性）
    """

    def __init__(self, kind: str, seed: int = 20261015, **kwargs) -> None:
        self.kind = kind
        self.seed = seed
        self.params: Dict[str, object] = dict(kwargs)
        self.labels: List[str] = []
        self.clf = None

    @property
    def name(self) -> str:
        return self.kind

    def _make(self):
        p = self.params
        if self.kind == "logreg":
            return LogisticRegression(
                C=float(p.get("C", 1.0)), solver="lbfgs",
                max_iter=int(p.get("max_iter", 300)), tol=1e-4,
                class_weight=p.get("class_weight"),
                random_state=self.seed)
        if self.kind == "svm":
            return LinearSVC(
                C=float(p.get("C", 0.5)), loss="squared_hinge", dual=True,
                class_weight=p.get("class_weight"),
                random_state=self.seed, max_iter=int(p.get("max_iter", 3000)),
                tol=1e-4)
        if self.kind == "mlp":
            return MLPClassifier(
                hidden_layer_sizes=tuple(p.get("hidden", (64,))),
                activation="relu", solver="adam",
                alpha=float(p.get("alpha", 1e-4)),
                batch_size=int(p.get("batch_size", 256)),
                learning_rate_init=float(p.get("lr", 1e-3)),
                max_iter=int(p.get("max_iter", 60)),
                early_stopping=False, shuffle=True,
                random_state=self.seed)
        raise ValueError(f"未知模型类型：{self.kind}")

    def fit(self, X: sp.csr_matrix, y: Sequence[str]) -> "SkClassifier":
        self.labels = sorted(set(y))
        self.clf = self._make()
        self.clf.fit(X, np.asarray(y))
        return self

    def predict_proba(self, X: sp.csr_matrix) -> np.ndarray:
        if hasattr(self.clf, "predict_proba"):
            proba = self.clf.predict_proba(X)
            # 保证列顺序与 self.labels 一致（sklearn 按 classes_ 排序，通常已一致）
            if list(self.clf.classes_) != self.labels:
                order = [list(self.clf.classes_).index(lb) for lb in self.labels]
                proba = proba[:, order]
            return proba
        z = self.clf.decision_function(X)
        if z.ndim == 1:
            z = np.column_stack([-z, z])
        return _softmax(z * 2.0)  # 缩放使伪概率不至于过度平坦

    def predict(self, X: sp.csr_matrix) -> List[str]:
        idx = self.predict_proba(X).argmax(axis=1)
        return [self.labels[i] for i in idx]


def count_params(model: "SkClassifier") -> int:
    """可训练参数个数（线性模型为 coef + intercept，MLP 为各层权重与偏置）。"""
    clf = getattr(model, "clf", None)
    if clf is None:
        return 0
    total = 0
    for attr in ("coef_", "intercept_", "coefs_", "intercepts_"):
        v = getattr(clf, attr, None)
        if v is None:
            continue
        if isinstance(v, list):
            total += sum(int(np.asarray(a).size) for a in v)
        else:
            total += int(np.asarray(v).size)
    return total


def abstain_by_confidence(proba: np.ndarray, labels: Sequence[str],
                          tau: float) -> Tuple[List[str], List[bool]]:
    """最大后验低于 tau 时弃权；tau=0 表示永不弃权。"""
    idx = proba.argmax(axis=1)
    conf = proba.max(axis=1)
    preds = [labels[i] for i in idx]
    abstained = (conf < tau).tolist() if tau > 0 else [False] * len(preds)
    return preds, abstained


def make_model(kind: str, seed: int = 20261015, **kwargs) -> SkClassifier:
    return SkClassifier(kind, seed=seed, **kwargs)

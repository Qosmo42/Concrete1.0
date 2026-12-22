# -*- coding: utf-8 -*-
"""基线模型（全部为纯标准库实现，可逐行审计）。

B0 majority       : 全部预测训练集多数类，衡量"什么都不做"的下限。
B1 stratified     : 按训练集类别先验随机抽样，衡量"忽略文本"的下限。
B2 keyword_rules  : 阶段一的词典 + 门控原型（可解释基线）。
B3 naive_bayes    : 多项朴素贝叶斯，特征为 train 上拟合的 TF-IDF。
"""
from __future__ import annotations

import math
import random
from collections import Counter, defaultdict
from typing import Dict, List, Sequence, Tuple

from . import config
from .features import TfidfVectorizer
from .preprocess import featurize


class MajorityBaseline:
    name = "majority"

    def __init__(self) -> None:
        self.label = ""

    def fit(self, texts: Sequence[str], labels: Sequence[str]) -> "MajorityBaseline":
        self.label = Counter(labels).most_common(1)[0][0]
        return self

    def predict(self, texts: Sequence[str]) -> List[str]:
        return [self.label] * len(texts)


class StratifiedRandomBaseline:
    name = "stratified_random"

    def __init__(self, seed: int = config.SEED) -> None:
        self.rng = random.Random(seed)
        self.prior: List[Tuple[str, float]] = []

    def fit(self, texts: Sequence[str], labels: Sequence[str]) -> "StratifiedRandomBaseline":
        c = Counter(labels)
        total = sum(c.values())
        self.prior = sorted((lb, n / total) for lb, n in c.items())
        return self

    def predict(self, texts: Sequence[str]) -> List[str]:
        labels = [lb for lb, _ in self.prior]
        weights = [p for _, p in self.prior]
        return self.rng.choices(labels, weights=weights, k=len(texts))


class CentroidBaseline:
    """类重心基线（Rocchio / 最近质心）：可解释、无迭代、训练近乎零成本。

    每类取训练样本 TF-IDF 向量的均值并 L2 归一作为“类重心”，预测时取余弦相似度
    最大的类别；最大相似度低于 tau 时弃权（说明该文本与任何类别都不接近）。
    这是文本分类的经典基线，也是阶段一"词典打分"思路的正规化版本：用整类的
    平均词权重替代人工挑选的关键词，避免极小类产生极端权重。
    """
    name = "centroid"

    def __init__(self, min_df: int = 3, max_features: int = 20000,
                 tau: float = 0.10, use_bigrams: bool = True) -> None:
        self.vectorizer = TfidfVectorizer(max_features=max_features, min_df=min_df,
                                          use_bigrams=use_bigrams)
        self.tau = tau
        self.centroids: Dict[str, Dict[int, float]] = {}
        self.majority = ""

    def fit(self, texts: Sequence[str], labels: Sequence[str]) -> "CentroidBaseline":
        self.vectorizer.fit(texts)
        sums: Dict[str, Dict[int, float]] = defaultdict(lambda: defaultdict(float))
        counts: Counter = Counter()
        for t, y in zip(texts, labels):
            counts[y] += 1
            for j, w in self.vectorizer.transform(t):
                sums[y][j] += w
        for lb, vec in sums.items():
            n = counts[lb] or 1
            avg = {j: v / n for j, v in vec.items()}
            norm = math.sqrt(sum(v * v for v in avg.values())) or 1.0
            self.centroids[lb] = {j: v / norm for j, v in avg.items()}
        self.majority = counts.most_common(1)[0][0] if counts else ""
        return self

    def predict_one(self, text: str) -> Tuple[str, bool]:
        vec = self.vectorizer.transform(text)
        if not vec:
            return "", True
        best_label, best_sim = "", -1.0
        for lb, cent in self.centroids.items():
            sim = sum(w * cent.get(j, 0.0) for j, w in vec)
            if sim > best_sim:
                best_label, best_sim = lb, sim
        return best_label, best_sim < self.tau

    def predict(self, texts: Sequence[str]) -> List[str]:
        return [p or self.majority for p, _ in (self.predict_one(t) for t in texts)]


class MultinomialNB:
    """多项朴素贝叶斯（Laplace 平滑），特征权重取 TF-IDF 的整数值近似。

    为保持纯标准库与可解释性，这里直接在离散词计数上做 NB：tf-idf 向量只用于
    B4 的对照，NB 本身使用原始词频（这是文本分类中的经典基线）。
    """
    name = "naive_bayes"

    def __init__(self, min_df: int = 3, max_features: int = 20000,
                 alpha: float = 1.0, use_bigrams: bool = True) -> None:
        self.vectorizer = TfidfVectorizer(max_features=max_features, min_df=min_df,
                                          use_bigrams=use_bigrams)
        self.alpha = alpha
        self.log_prior: Dict[str, float] = {}
        self.log_lik: Dict[str, List[float]] = {}
        self.labels: List[str] = []

    def fit(self, texts: Sequence[str], labels: Sequence[str]) -> "MultinomialNB":
        self.vectorizer.fit(texts)
        vocab = self.vectorizer.vocab
        dim = len(vocab)
        self.labels = sorted(set(labels))
        counts: Dict[str, List[float]] = {c: [0.0] * dim for c in self.labels}
        doc_counts = Counter(labels)
        n = len(labels)
        for t, y in zip(texts, labels):
            row = counts[y]
            for w in featurize(t, self.vectorizer.use_bigrams):
                j = vocab.get(w)
                if j is not None:
                    row[j] += 1.0
        for c in self.labels:
            row = counts[c]
            tot = sum(row) + self.alpha * dim
            self.log_lik[c] = [math.log((v + self.alpha) / tot) for v in row]
            self.log_prior[c] = math.log(doc_counts[c] / n)
        return self

    def predict(self, texts: Sequence[str]) -> List[str]:
        vocab = self.vectorizer.vocab
        out: List[str] = []
        for t in texts:
            idx = [vocab[w] for w in featurize(t, self.vectorizer.use_bigrams) if w in vocab]
            best, best_score = self.labels[0], -1e18
            for c in self.labels:
                s = self.log_prior[c]
                lik = self.log_lik[c]
                for j in idx:
                    s += lik[j]
                if s > best_score:
                    best, best_score = c, s
            out.append(best)
        return out

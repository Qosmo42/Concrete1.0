# -*- coding: utf-8 -*-
"""特征表示：只在训练集上拟合的 TF-IDF（含词表截断与子线性 tf）。

防泄漏的关键约定：
  * 词表、文档频率、IDF 全部只在 train 上估计；
  * transform 对 dev/test 只做查表，未登录词直接忽略；
  * 词表规模固定（top_k），避免测试期词表扩张。
"""
from __future__ import annotations

import math
from collections import Counter
from dataclasses import dataclass, field
from typing import Dict, Iterable, List, Sequence, Tuple

from .preprocess import featurize


@dataclass
class TfidfVectorizer:
    max_features: int = 20000
    min_df: int = 3
    use_bigrams: bool = True
    sublinear_tf: bool = True
    vocab: Dict[str, int] = field(default_factory=dict)
    idf: Dict[str, float] = field(default_factory=dict)
    n_docs: int = 0

    def fit(self, texts: Sequence[str]) -> "TfidfVectorizer":
        df: Counter = Counter()
        self.n_docs = len(texts)
        for t in texts:
            df.update(set(featurize(t, self.use_bigrams)))
        kept = [(w, c) for w, c in df.items() if c >= self.min_df]
        kept.sort(key=lambda kv: (-kv[1], kv[0]))
        kept = kept[: self.max_features]
        self.vocab = {w: i for i, (w, _) in enumerate(kept)}
        self.idf = {w: math.log((1 + self.n_docs) / (1 + c)) + 1.0 for w, c in kept}
        return self

    def transform(self, text: str) -> List[Tuple[int, float]]:
        """返回稀疏向量 [(feature_index, weight)]，L2 归一化。"""
        toks = featurize(text, self.use_bigrams)
        if not toks:
            return []
        tf = Counter(toks)
        vec: List[Tuple[int, float]] = []
        for w, c in tf.items():
            j = self.vocab.get(w)
            if j is None:
                continue
            weight = (1.0 + math.log(c)) if self.sublinear_tf else float(c)
            vec.append((j, weight * self.idf[w]))
        norm = math.sqrt(sum(v * v for _, v in vec))
        if norm == 0:
            return []
        return sorted((j, v / norm) for j, v in vec)

    def transform_many(self, texts: Iterable[str]) -> List[List[Tuple[int, float]]]:
        return [self.transform(t) for t in texts]

    @property
    def dim(self) -> int:
        return len(self.vocab)

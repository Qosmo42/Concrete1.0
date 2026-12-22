# -*- coding: utf-8 -*-
"""阶段三模型的实现正确性测试。

重点不是"跑得通"，而是每个模型在**可控的合成数据**上表现出应有的性质：
可分数据要能学会、线性不可分数据线性模型学不会而 MLP 能学会、类别权重确实
把决策推向少数类、弃权语义与覆盖率口径一致。
"""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np
from scipy import sparse as sp

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from cfpb_triage.models import (FeatureBank, _softmax, abstain_by_confidence,
                                count_params, make_model)


def separable_corpus(n=60, seed=0):
    rng = np.random.default_rng(seed)
    texts, labels = [], []
    for _ in range(n):
        a = "alpha " * int(rng.integers(4, 8))
        b = "beta " * int(rng.integers(4, 8))
        texts.append(a + "shared text here")
        labels.append("cat_a")
        texts.append(b + "shared text here")
        labels.append("cat_b")
    return texts, labels


class TestFeatureBank(unittest.TestCase):
    def test_shape_matches_vocab(self):
        texts, _ = separable_corpus(10)
        fb = FeatureBank(min_df=1, max_features=50)
        X = fb.fit_transform(texts)
        self.assertEqual(X.shape[0], len(texts))
        self.assertEqual(X.shape[1], fb.dim)
        self.assertGreater(X.nnz, 0)

    def test_transform_ignores_unseen_words(self):
        texts, _ = separable_corpus(5)
        fb = FeatureBank(min_df=1, max_features=50).fit(texts)
        X = fb.transform(["zzz_unknown_token zzz_unknown_token"])
        self.assertEqual(X.nnz, 0)

    def test_l2_normalised_rows(self):
        texts, _ = separable_corpus(5)
        X = FeatureBank(min_df=1, max_features=50).fit_transform(texts)
        norms = np.sqrt(np.asarray(X.multiply(X).sum(axis=1)).ravel())
        self.assertTrue(np.allclose(norms, 1.0, atol=1e-6))


class TestSoftmax(unittest.TestCase):
    def test_rows_sum_to_one(self):
        z = np.array([[1.0, 2.0, 3.0], [-5.0, 0.0, 5.0]])
        p = _softmax(z)
        self.assertTrue(np.allclose(p.sum(axis=1), 1.0))
        self.assertTrue(np.all(p >= 0))

    def test_stable_under_large_logits(self):
        z = np.array([[1000.0, 1001.0]])
        self.assertFalse(np.isnan(_softmax(z)).any())


class TestAbstain(unittest.TestCase):
    def test_tau_zero_never_abstains(self):
        proba = np.array([[0.4, 0.35, 0.25], [0.9, 0.05, 0.05]])
        preds, abst = abstain_by_confidence(proba, ["a", "b", "c"], 0.0)
        self.assertEqual(preds, ["a", "a"])
        self.assertEqual(abst, [False, False])

    def test_high_tau_abstains_on_low_confidence(self):
        proba = np.array([[0.4, 0.35, 0.25], [0.9, 0.05, 0.05]])
        _, abst = abstain_by_confidence(proba, ["a", "b", "c"], 0.5)
        self.assertEqual(abst, [True, False])

    def test_threshold_is_strict(self):
        proba = np.array([[0.5, 0.5]])
        _, abst = abstain_by_confidence(proba, ["a", "b"], 0.5)
        self.assertEqual(abst, [False])


class TestClassifiersOnSyntheticData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        texts, labels = separable_corpus(40, seed=7)
        fb = FeatureBank(min_df=1, max_features=100)
        cls.X = fb.fit_transform(texts)
        cls.y = labels

    def test_all_three_learn_separable_data(self):
        for kind in ("logreg", "svm", "mlp"):
            with self.subTest(kind=kind):
                m = make_model(kind, seed=1, max_iter=200, C=1.0,
                               hidden=(8,)).fit(self.X, self.y)
                acc = float(np.mean(np.asarray(m.predict(self.X)) == np.asarray(self.y)))
                self.assertGreaterEqual(acc, 0.95)

    def test_predictions_length_and_vocabulary(self):
        m = make_model("logreg", seed=1, max_iter=100).fit(self.X, self.y)
        preds = m.predict(self.X)
        self.assertEqual(len(preds), len(self.y))
        self.assertTrue(set(preds) <= {"cat_a", "cat_b"})

    def test_labels_are_sorted(self):
        m = make_model("logreg", seed=1, max_iter=100).fit(self.X, self.y)
        self.assertEqual(m.labels, sorted(m.labels))

    def test_proba_sums_to_one(self):
        for kind in ("logreg", "svm", "mlp"):
            with self.subTest(kind=kind):
                m = make_model(kind, seed=1, max_iter=100, hidden=(8,)).fit(self.X, self.y)
                p = m.predict_proba(self.X)
                self.assertTrue(np.allclose(p.sum(axis=1), 1.0, atol=1e-6))

    def test_class_weight_shifts_towards_minority(self):
        """把 cat_b 压到 6 条：balanced 权重应预测出更多 cat_b。"""
        texts, labels = separable_corpus(30, seed=3)
        idx_a = [i for i, lb in enumerate(labels) if lb == "cat_a"]
        idx_b = [i for i, lb in enumerate(labels) if lb == "cat_b"][:6]
        keep = idx_a + idx_b
        X = FeatureBank(min_df=1, max_features=100).fit_transform([texts[i] for i in keep])
        y = [labels[i] for i in keep]

        natural = make_model("logreg", seed=1, max_iter=200, C=1.0).fit(X, y)
        balanced = make_model("logreg", seed=1, max_iter=200, C=1.0,
                              class_weight="balanced").fit(X, y)
        n_nat = natural.predict(X).count("cat_b")
        n_bal = balanced.predict(X).count("cat_b")
        self.assertGreaterEqual(n_bal, n_nat)
        self.assertGreater(n_bal, 0)


class TestNonlinearity(unittest.TestCase):
    def test_mlp_fits_xor_where_linear_struggles(self):
        """XOR 是线性模型无法表达的最小反例：验证 MLP 的隐藏层确实带来非线性。"""
        rng = np.random.default_rng(11)
        base = np.array([[0.0, 0.0], [0.0, 1.0], [1.0, 0.0], [1.0, 1.0]])
        y_base = ["neg", "pos", "pos", "neg"]
        Xs, ys = [], []
        for _ in range(60):
            for (x1, x2), lb in zip(base, y_base):
                Xs.append([x1, x2] + rng.normal(0, 0.03, 2).tolist())
                ys.append(lb)
        X = sp.csr_matrix(np.asarray(Xs))

        lr = make_model("logreg", seed=2, max_iter=300, C=1.0).fit(X, ys)
        mlp = make_model("mlp", seed=2, hidden=(8,), alpha=1e-5,
                         max_iter=800, lr=5e-3).fit(X, ys)
        acc_lr = float(np.mean(np.asarray(lr.predict(X)) == np.asarray(ys)))
        acc_mlp = float(np.mean(np.asarray(mlp.predict(X)) == np.asarray(ys)))
        self.assertLess(acc_lr, 0.80)
        self.assertGreater(acc_mlp, 0.90)


class TestParamCount(unittest.TestCase):
    def test_linear_model_counts_coefficients_and_intercept(self):
        texts, labels = separable_corpus(20, seed=5)
        fb = FeatureBank(min_df=1, max_features=100)
        X = fb.fit_transform(texts)
        m = make_model("logreg", seed=1, max_iter=100).fit(X, labels)
        # 二分类：coef 为 (1, V)，intercept 为 1 个
        self.assertEqual(count_params(m), fb.dim + 1)

    def test_mlp_counts_all_layers(self):
        texts, labels = separable_corpus(20, seed=5)
        fb = FeatureBank(min_df=1, max_features=100)
        X = fb.fit_transform(texts)
        m = make_model("mlp", seed=1, hidden=(8,), max_iter=20).fit(X, labels)
        # 第一层的输入维度必须等于词表维度，隐藏层宽度必须等于 hidden
        self.assertEqual(m.clf.coefs_[0].shape[0], fb.dim)
        self.assertEqual(m.clf.coefs_[0].shape[1], 8)
        expected = (sum(a.size for a in m.clf.coefs_)
                    + sum(a.size for a in m.clf.intercepts_))
        self.assertEqual(count_params(m), expected)


if __name__ == "__main__":
    unittest.main()

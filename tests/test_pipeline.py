# -*- coding: utf-8 -*-
"""文本清洗、TF-IDF 拟合与基线模型的测试。"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cfpb_triage import metrics
from cfpb_triage.baselines import (CentroidBaseline, MajorityBaseline,
                                   MultinomialNB, StratifiedRandomBaseline)
from cfpb_triage.features import TfidfVectorizer
from cfpb_triage.preprocess import clean, featurize, tokenize


class TestCleaning(unittest.TestCase):
    def test_placeholders_are_removed_before_tokenizing(self):
        toks = tokenize("I paid {$120.00} on XX/XX/XXXX to account XXXX and they lost it")
        for bad in ("xxxx", "xx", "120", "00"):
            self.assertNotIn(bad, toks)
        self.assertIn("paid", toks)
        self.assertIn("account", toks)

    def test_urls_are_stripped(self):
        self.assertNotIn("https", clean("see https://example.com/abc for details").split())

    def test_stopwords_and_short_tokens_are_dropped(self):
        toks = tokenize("The bank is not my bank and I am so mad")
        self.assertNotIn("the", toks)
        self.assertNotIn("is", toks)
        self.assertNotIn("am", toks)
        self.assertIn("bank", toks)

    def test_bigrams_are_generated(self):
        feats = featurize("credit report error", use_bigrams=True)
        self.assertIn("credit_report", feats)
        self.assertIn("report_error", feats)

    def test_non_string_input_raises(self):
        with self.assertRaises(TypeError):
            clean(None)


class TestTfidf(unittest.TestCase):
    def setUp(self):
        self.docs = [
            "credit report error on my credit file",
            "credit report shows wrong balance again",
            "debt collector called me about a debt",
            "debt collection letter arrived yesterday",
        ]

    def test_vocabulary_is_built_only_from_fit_corpus(self):
        v = TfidfVectorizer(min_df=1, max_features=100).fit(self.docs)
        self.assertIn("credit", v.vocab)
        self.assertNotIn("mortgage", v.vocab)

    def test_unseen_words_are_ignored_at_transform_time(self):
        v = TfidfVectorizer(min_df=1, max_features=100).fit(self.docs)
        vec = v.transform("mortgage escrow shortage credit")
        self.assertEqual(len(vec), 1)  # 只有 credit 在词表里

    def test_vectors_are_l2_normalized(self):
        v = TfidfVectorizer(min_df=1, max_features=100).fit(self.docs)
        vec = v.transform("credit report error")
        norm = sum(w * w for _, w in vec) ** 0.5
        self.assertAlmostEqual(norm, 1.0, places=6)

    def test_empty_text_transforms_to_empty_vector(self):
        v = TfidfVectorizer(min_df=1, max_features=100).fit(self.docs)
        self.assertEqual(v.transform(""), [])

    def test_max_features_caps_vocabulary(self):
        v = TfidfVectorizer(min_df=1, max_features=3).fit(self.docs)
        self.assertLessEqual(v.dim, 3)


class TestBaselines(unittest.TestCase):
    def setUp(self):
        self.texts = [
            "credit report error wrong balance on my report",
            "credit report dispute about a wrong account",
            "debt collector keeps calling about the debt",
            "collection agency sent a letter for a debt",
        ]
        self.labels = ["credit_reporting", "credit_reporting", "debt_collection", "debt_collection"]

    def test_majority_baseline_predicts_single_class(self):
        m = MajorityBaseline().fit(self.texts, self.labels)
        self.assertEqual(set(m.predict(["anything", "else"])), {"credit_reporting"})

    def test_stratified_random_is_reproducible_with_same_seed(self):
        a = StratifiedRandomBaseline(seed=7).fit(self.texts, self.labels).predict(["x"] * 50)
        b = StratifiedRandomBaseline(seed=7).fit(self.texts, self.labels).predict(["x"] * 50)
        self.assertEqual(a, b)

    def test_centroid_baseline_learns_separable_classes(self):
        m = CentroidBaseline(min_df=1, max_features=100, tau=0.0).fit(self.texts, self.labels)
        self.assertEqual(m.predict(["the debt collector called about my debt"])[0], "debt_collection")
        self.assertEqual(m.predict(["my credit report has a wrong balance"])[0], "credit_reporting")

    def test_centroid_baseline_abstains_on_empty_text(self):
        m = CentroidBaseline(min_df=1, max_features=100, tau=0.1).fit(self.texts, self.labels)
        _, abstained = m.predict_one("   ")
        self.assertTrue(abstained)

    def test_naive_bayes_learns_two_separable_classes(self):
        m = MultinomialNB(min_df=1, max_features=100).fit(self.texts, self.labels)
        pred = m.predict(["credit report wrong balance", "debt collector letter"])
        self.assertEqual(pred[0], "credit_reporting")
        self.assertEqual(pred[1], "debt_collection")


class TestMetrics(unittest.TestCase):
    def test_per_class_on_hand_computed_example(self):
        y_true = ["a", "a", "b", "b"]
        y_pred = ["a", "b", "b", "b"]
        pc = metrics.per_class(y_true, y_pred)
        self.assertAlmostEqual(pc["a"]["precision"], 1.0)
        self.assertAlmostEqual(pc["a"]["recall"], 0.5)
        self.assertAlmostEqual(pc["b"]["precision"], 2 / 3)
        self.assertAlmostEqual(pc["b"]["recall"], 1.0)

    def test_macro_f1_rewards_rare_class_recall_unlike_accuracy(self):
        # 99 条 a 全对，1 条 b 判错：准确率 99%，宏 F1 只有 0.5
        y_true = ["a"] * 99 + ["b"]
        y_pred = ["a"] * 100
        self.assertGreater(metrics.accuracy(y_true, y_pred), 0.98)
        self.assertLess(metrics.macro_f1(y_true, y_pred), 0.51)

    def test_bootstrap_interval_brackets_point_estimate(self):
        y_true = ["a", "a", "b", "b"] * 50
        y_pred = ["a", "b", "b", "b"] * 50
        point, lo, hi = metrics.bootstrap_ci(y_true, y_pred, metrics.accuracy, n_boot=200)
        self.assertAlmostEqual(point, metrics.accuracy(y_true, y_pred))
        self.assertLessEqual(lo, hi)
        self.assertGreaterEqual(point, lo - 1e-9)
        self.assertLessEqual(point, hi + 1e-9)

    def test_coverage_and_answered_accuracy_with_abstention(self):
        y_true = ["a", "b", "a"]
        y_pred = ["a", "a", "a"]
        res = metrics.evaluate(y_true, y_pred, [False, True, False], n_boot=50)
        self.assertAlmostEqual(res["coverage"], 2 / 3)
        self.assertAlmostEqual(res["answered_accuracy"], 1.0)
        self.assertAlmostEqual(res["accuracy"], 2 / 3)  # 弃权在总体指标中计为错误


class TestFastBootstrap(unittest.TestCase):
    def test_pair_bootstrap_matches_index_bootstrap(self):
        """快速路径（多项分布计数）应与逐样本重抽样给出接近的区间。"""
        import random as _r
        rng = _r.Random(0)
        labels = ["a", "b", "c"]
        y_true = [rng.choice(labels) for _ in range(600)]
        y_pred = [rng.choice(labels) for _ in range(600)]
        fast = metrics.bootstrap_ci_pairs(y_true, y_pred, n_boot=400)
        slow = metrics.bootstrap_ci(y_true, y_pred, metrics.macro_f1, n_boot=400)
        self.assertLess(abs(fast["macro_f1"][0] - slow[1]), 0.05)
        self.assertLess(abs(fast["macro_f1"][1] - slow[2]), 0.05)

    def test_pair_bootstrap_is_reproducible(self):
        y_true = ["a", "a", "b", "b"] * 20
        y_pred = ["a", "b", "b", "b"] * 20
        a = metrics.bootstrap_ci_pairs(y_true, y_pred, n_boot=200)
        b = metrics.bootstrap_ci_pairs(y_true, y_pred, n_boot=200)
        self.assertEqual(a, b)

if __name__ == "__main__":
    unittest.main()

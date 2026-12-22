# -*- coding: utf-8 -*-
"""阶段四：服务层与 API 层测试（不依赖真实数据集，用合成工件）。"""
from __future__ import annotations

import json
import pickle
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import numpy as np

from cfpb_triage import api
from cfpb_triage.models import FeatureBank, make_model
from cfpb_triage.service import (InputError, QUEUE_BY_LABEL, TriageService, decide)

CORPUS = {
    "credit_reporting": [
        "my credit report shows an account that is not mine and the bureau refuses to remove it",
        "there is an incorrect late payment on my credit report that was never late",
        "i disputed the inaccurate information on my credit report three times with no response",
        "the credit reporting agency keeps verifying a fraudulent account on my report",
    ],
    "debt_collection": [
        "a debt collector keeps calling me about a debt that i already paid in full",
        "this collection agency is harassing my family and calling after hours every day",
        "i received a collection notice for a debt i do not recognize at all",
        "the collection company refuses to send me written validation of this debt",
    ],
    "credit_card": [
        "my credit card company charged me an annual fee that i never agreed to",
        "there is an unauthorized charge on my credit card and they will not reverse it",
        "the bank closed my credit card account without any notice to me",
        "my credit card payment was applied twice and the balance is still wrong",
    ],
}


def build_artifact(dir_: Path) -> Path:
    texts, labels = [], []
    for lb, rows in CORPUS.items():
        for _ in range(6):                      # 重复以通过 min_df
            texts.extend(rows)
            labels.extend([lb] * len(rows))
    fb = FeatureBank(min_df=1, max_features=500)
    X = fb.fit_transform(texts)
    model = make_model("svm", seed=1, C=1.0, class_weight="balanced").fit(X, labels)
    manifest = {
        "version": "test-v0",
        "labels": list(model.labels),
        "labels_zh": {k: k for k in model.labels},
        "trained_window": ["2015-03-01", "2021-12-31"],
        "train_rows": len(texts),
        "taus": {"auto": 0.55, "review": 0.35},
        "cost_model": {"miss": 10.0, "review": 1.0,
                       "review_anchor_penalty": 0.8, "escalate": 1.3},
        "dev_metrics": {"macro_f1": 0.5, "accuracy": 0.5, "coverage": 0.4,
                        "answered_accuracy": 0.8},
        "limitations": ["合成工件，仅用于测试"],
    }
    p = dir_ / "artifact.pkl"
    with open(p, "wb") as f:
        pickle.dump({"feature_bank": fb, "classifier": model, "manifest": manifest}, f)
    return p


class ServiceCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.path = build_artifact(Path(cls.tmp.name))
        cls.svc = TriageService(cls.path)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def req(self, text="my credit report shows an account that is not mine and the bureau "
                       "refuses to remove it after three disputes"):
        return {"narrative": text}


class TestValidation(ServiceCase):
    def test_missing_narrative(self):
        with self.assertRaises(InputError) as ctx:
            self.svc.validate({})
        self.assertEqual(ctx.exception.code, "E_MISSING")

    def test_non_string(self):
        with self.assertRaises(InputError) as ctx:
            self.svc.validate({"narrative": 42})
        self.assertEqual(ctx.exception.code, "E_TYPE")

    def test_empty(self):
        with self.assertRaises(InputError) as ctx:
            self.svc.validate({"narrative": "   \n "})
        self.assertEqual(ctx.exception.code, "E_EMPTY")

    def test_too_short(self):
        with self.assertRaises(InputError) as ctx:
            self.svc.validate({"narrative": "I am upset"})
        self.assertEqual(ctx.exception.code, "E_TOO_SHORT")

    def test_too_long(self):
        with self.assertRaises(InputError) as ctx:
            self.svc.validate({"narrative": "word " * 5000})
        self.assertEqual(ctx.exception.code, "E_TOO_LONG")

    def test_control_characters(self):
        with self.assertRaises(InputError) as ctx:
            self.svc.validate({"narrative": "\x00\x01\x02" * 30})
        self.assertEqual(ctx.exception.code, "E_CONTROL_CHARS")

    def test_non_english(self):
        with self.assertRaises(InputError) as ctx:
            self.svc.validate({"narrative": "银行在没有通知我的情况下冻结了我的账户，"
                                            "我多次致电客服都没有得到任何答复，"
                                            "也没有收到书面说明，要求立即恢复账户并解释原因。"})
        self.assertEqual(ctx.exception.code, "E_LANG")

    def test_too_few_words(self):
        with self.assertRaises(InputError) as ctx:
            self.svc.validate({"narrative": "X" * 60})
        self.assertEqual(ctx.exception.code, "E_TOO_FEW_WORDS")

    def test_valid_returns_trimmed(self):
        text = self.svc.validate(self.req("  my credit report is wrong and i need help now  "))
        self.assertFalse(text.startswith(" "))


class TestRouting(ServiceCase):
    def test_decide_auto_band(self):
        d = decide(np.array([0.9, 0.06, 0.04]), 500, ["a", "b", "c"], 0.55, 0.35)
        self.assertEqual(d.status, "auto")
        self.assertEqual(d.label, "a")
        self.assertIn("自动门限", d.reasons[0])

    def test_decide_review_band(self):
        d = decide(np.array([0.45, 0.35, 0.20]), 500, ["a", "b", "c"], 0.55, 0.35)
        self.assertEqual(d.status, "review")
        self.assertEqual(d.label, "a")

    def test_decide_escalate_band(self):
        d = decide(np.array([0.20, 0.28, 0.30]), 500, ["a", "b", "c"], 0.55, 0.35)
        self.assertEqual(d.status, "escalate")
        self.assertIsNone(d.label)

    def test_other_label_never_auto(self):
        d = decide(np.array([0.9, 0.05, 0.05]), 500, ["other", "b", "c"], 0.55, 0.35)
        self.assertEqual(d.status, "review")

    def test_short_narrative_never_auto(self):
        d = decide(np.array([0.9, 0.05, 0.05]), 50, ["a", "b", "c"], 0.55, 0.35)
        self.assertEqual(d.status, "review")
        self.assertIn("偏短", d.reasons[0])

    def test_response_schema(self):
        out = self.svc.triage(self.req())
        for key in ("request_id", "status", "desk", "route", "label", "confidence",
                    "top3", "explanation", "reasons", "latency_ms", "model_version"):
            self.assertIn(key, out)
        self.assertEqual(len(out["top3"]), 3)
        self.assertLessEqual(out["top3"][0]["score"], 1.0001)

    def test_deterministic(self):
        a = self.svc.triage(self.req())
        b = self.svc.triage(self.req())
        self.assertEqual(a["label"], b["label"])
        self.assertEqual(a["confidence"], b["confidence"])

    def test_explanation_terms_are_vocabulary(self):
        out = self.svc.triage(self.req())
        vocab = self.svc.feature_bank.vec.vocab
        for item in out["explanation"]:
            self.assertIn(item["term"], vocab)

    def test_auto_route_is_queue(self):
        out = self.svc.triage(self.req())
        if out["status"] == "auto":
            self.assertEqual(out["route"], QUEUE_BY_LABEL[out["label"]])
        else:
            self.assertIn(out["desk"], ("人工复核台", "专家分诊台"))

    def test_empty_feature_vector_escalates(self):
        out = self.svc.triage({"narrative": "zzz qqq www vvv uuu ttt rrr sss "
                                            "ppp nnn mmm lll kkk"})
        self.assertIn(out["status"], ("escalate", "review"))


class TestModelCard(ServiceCase):
    def test_card_fields(self):
        card = self.svc.model_card()
        self.assertEqual(card["model_version"], "test-v0")
        self.assertEqual(card["taus"], {"auto": 0.55, "review": 0.35})
        self.assertEqual(len(card["artifact_sha256"]), 16)
        self.assertEqual(len(card["labels"]), 3)

    def test_missing_artifact_raises(self):
        with self.assertRaises(FileNotFoundError):
            TriageService(self.path.parent / "nope.pkl")


class TestApi(ServiceCase):
    def body(self, **kw):
        return json.dumps(kw).encode("utf-8")

    def test_health(self):
        status, payload = api.handle(self.svc, "GET", "/health")
        self.assertEqual(status, 200)
        self.assertEqual(payload["status"], "ok")

    def test_model_endpoint(self):
        status, payload = api.handle(self.svc, "GET", "/model")
        self.assertEqual(status, 200)
        self.assertIn("taus", payload)

    def test_bad_json(self):
        status, payload = api.handle(self.svc, "POST", "/triage", b"{oops", "application/json")
        self.assertEqual(status, 400)
        self.assertEqual(payload["error"]["code"], "E_JSON")

    def test_array_body_rejected(self):
        status, payload = api.handle(self.svc, "POST", "/triage", b"[]", "application/json")
        self.assertEqual(status, 400)
        self.assertEqual(payload["error"]["code"], "E_BODY")

    def test_wrong_content_type(self):
        status, _ = api.handle(self.svc, "POST", "/triage",
                               self.body(narrative="x" * 100), "text/plain")
        self.assertEqual(status, 415)

    def test_validation_error_status(self):
        status, payload = api.handle(self.svc, "POST", "/triage",
                                     self.body(narrative="short"), "application/json")
        self.assertEqual(status, 422)
        self.assertIn("code", payload["error"])

    def test_oversize_body(self):
        status, payload = api.handle(self.svc, "POST", "/triage",
                                     b"{" + b"a" * (1 << 20) + b"}", "application/json")
        self.assertEqual(status, 413)

    def test_unknown_path(self):
        status, _ = api.handle(self.svc, "GET", "/nope")
        self.assertEqual(status, 404)

    def test_wrong_method(self):
        status, _ = api.handle(self.svc, "GET", "/triage")
        self.assertEqual(status, 405)

    def test_success_roundtrip(self):
        status, payload = api.handle(
            self.svc, "POST", "/triage",
            self.body(narrative="my credit report shows an account that is not mine and "
                                "the bureau refuses to remove it after three disputes"),
            "application/json")
        self.assertEqual(status, 200)
        self.assertIn("request_id", payload)


if __name__ == "__main__":
    unittest.main()

"""Check the contract between QA sampling, verification and the policy update."""

import json
import unittest
from pathlib import Path

from sampling import generate
from training.__main__ import parse_case
from training.grpo import fit
from training.reward import evaluate


class PipelineTest(unittest.TestCase):
    def test_all_difficulties_reach_training(self):
        path = Path(__file__).with_name("sampling") / "example.json"
        rows = generate(json.loads(path.read_text(encoding="utf-8")), limit=3)
        cases = [parse_case(r) for r in rows]
        self.assertEqual({c.difficulty for c in cases}, {"easy", "general", "hard"})
        for case in cases:
            label = evaluate(case, case.answer, case.support, set(case.support.chunks))
            self.assertEqual(label["score"], 1)
            self.assertEqual(label["passed"], 1)
        summary, state = fit(cases, epochs=20)
        start, end = summary["history"]
        self.assertGreater(end["sampled_score"], start["sampled_score"])
        self.assertEqual(set(state["logits"]), {c.question for c in cases})

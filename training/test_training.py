import json
import math
import tempfile
import unittest
from pathlib import Path
from statistics import fmean

from .__main__ import parse_case, read_cases
from .grpo import fit, gradient, softmax
from .reward import Case, Packet, answer_weight, evaluate

TOY = Path(__file__).with_name("toy.jsonl")


class TestReward(unittest.TestCase):
    def test_evidence_and_answer_are_verified_separately(self):
        case = read_cases(TOY)[0]
        observed = set(case.support.chunks)
        correct = evaluate(case, case.answer + "。", case.support, observed)
        self.assertEqual(correct["score"], 1.0)
        self.assertEqual(correct["passed"], 1.0)
        guessed = evaluate(case, case.answer, case.support, set())
        self.assertEqual(guessed["retrieval_score"], 0)
        self.assertEqual(guessed["passed"], 0)
        wrong = evaluate(case, "错误答案", case.support, observed)
        self.assertGreater(wrong["score"], 0)
        self.assertEqual(wrong["bench_reward"], 0)

    def test_missing_or_reversed_edges(self):
        case = read_cases(TOY)[0]
        s, p, o, c = case.support.edges[0]
        reversed_path = Packet((c,), ((o, p, s, c),))
        metrics = evaluate(case, case.answer, reversed_path, {c})
        self.assertEqual(metrics["reasoning_score"], 0.25)
        self.assertEqual(metrics["retrieval_score"], 1)
        minimal = Case("one", "题目", "easy", "答案", Packet((c,)))
        self.assertEqual(evaluate(minimal, "答案", minimal.support, {c})["score"], 0.85)

    def test_groups_with_overlapping_alternatives(self):
        row = {
            "id": "g",
            "question": "题目",
            "difficulty": "hard",
            "answer": "答案",
            "evidence": ["x", "y", "z"],
            "evidence_groups": [["x", "y"], ["x", "z"]],
        }
        case = parse_case(row)
        hit = evaluate(case, "答案", Packet(("x",)), {"x"})
        self.assertEqual(hit["evidence_group_recall"], 1)
        self.assertEqual(hit["passed"], 1)
        self.assertEqual(answer_weight(case), 0.30)
        partial = evaluate(case, "答案", Packet(("z", "x")), {"z"})
        self.assertEqual(partial["evidence_group_recall"], 0.5)
        self.assertEqual(partial["citation_precision"], 0.5)
        self.assertEqual(partial["passed"], 0)
        with self.assertRaises(ValueError):
            parse_case({**row, "evidence_groups": [["x"]]})

    def test_shortcut_weights_and_flood_penalty(self):
        for count, expected in [(1, 0.30), (3, 0.15), (6, 0.108), (9, 0.08)]:
            support = Packet(tuple(str(i) for i in range(count)))
            case = Case("case", "题目", "easy", "答案", support)
            self.assertAlmostEqual(answer_weight(case), expected)
        leak = Case("case", "答案是什么", "easy", "答案", Packet(("0",)))
        self.assertEqual(answer_weight(leak), 0)
        flood = Packet(("0", "1", "2", "3"))
        self.assertEqual(
            evaluate(leak, "答案", flood, set(flood.chunks))["score"],
            round((0.15 + 0.65 * 0.7) * 0.5, 6),
        )


class TestGRPO(unittest.TestCase):
    def test_clipped_gradient_by_finite_differences(self):
        logits, old = [0.5, 0.0, -0.5], [1 / 3] * 3
        advantages = [0.1, 0.2, -0.3]
        actions = range(3)

        def objective(z):
            p = softmax(z)
            terms = []
            for i, a in enumerate(advantages):
                ratio = p[i] / old[i]
                terms.append(min(a * ratio, a * min(1.28, max(0.8, ratio))))
            entropy = -sum(q * math.log(q) for q in p)
            return fmean(terms) + 0.0001 * entropy - 0.001 * (math.log(3) - entropy)

        delta = 1e-5
        for i, g in enumerate(gradient(logits, old, actions, advantages)):
            low, high = logits.copy(), logits.copy()
            low[i] -= delta
            high[i] += delta
            self.assertAlmostEqual(g, (objective(high) - objective(low)) / (2 * delta), places=8)

    def test_reproducible_training(self):
        cases = read_cases(TOY)
        metrics, state = fit(cases, epochs=20)
        self.assertEqual((metrics, state), fit(cases, epochs=20))
        first, last = metrics["history"]
        self.assertGreater(last["sampled_score"], first["sampled_score"])
        self.assertGreater(first["active_groups"], 0)
        self.assertEqual(metrics["train_greedy"]["passed"], 1)
        for heads in state["logits"].values():
            for z in heads:
                self.assertGreater(max(z), min(z))

    def test_bad_data(self):
        row = json.loads(TOY.read_text(encoding="utf-8").splitlines()[0])
        for key, value in (("difficulty", "unknown"), ("answer", "不符"), ("proof", [[]])):
            with self.assertRaises(ValueError):
                parse_case({**row, key: value})
        for chunks in ([], "abc", ["wrong"]):
            with self.assertRaises(ValueError):
                parse_case({**row, "evidence": chunks})
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "duplicate.jsonl"
            path.write_text((json.dumps(row) + "\n") * 2, encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "第 2 行"):
                read_cases(path)


if __name__ == "__main__":
    unittest.main()

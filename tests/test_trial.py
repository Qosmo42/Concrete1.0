import unittest

from pilot.session import CONDITIONS, MAX_COMPARISONS, PHRASE, OutOfSequence, Trial


def sample(step, condition="baseline", interval=140, duration=80):
    return {
        "step": step,
        "condition": condition,
        "gaps": [interval] * (len(PHRASE) - 1),
        "holds": [duration] * len(PHRASE),
    }


class TrialTests(unittest.TestCase):
    def setUp(self):
        self.trial = Trial()

    def enroll(self):
        for i in range(8):
            feedback = self.trial.record(sample(i))
            self.assertEqual(feedback["enrolled"], i + 1)
            self.assertNotIn("outcome", feedback)
        self.assertEqual(self.trial.samples, [])
        self.assertIsNotNone(self.trial.template)
        self.assertEqual(self.trial.comparisons, 0)

    def test_template_never_adapts(self):
        self.enroll()
        template = self.trial.template
        for step in range(8, 11):
            output = self.trial.record(sample(step, "keyboard", duration=330))
            self.assertEqual(output["outcome"], "review")
        self.assertEqual(output["counts"]["keyboard"], {"matches": 0, "attempts": 3})
        self.assertIs(template, self.trial.template)
        self.assertEqual(self.trial.record(sample(11, "usual"))["outcome"], "match")

    def test_report_separates_all_conditions(self):
        self.enroll()
        for step, name in enumerate(CONDITIONS, 8):
            summary = self.trial.record(sample(step, name))
            self.assertEqual(summary["outcome"], "match")
        for row in summary["counts"].values():
            self.assertEqual(row, {"attempts": 1, "matches": 1})
        self.assertEqual(self.trial.comparisons, 4)
        self.assertNotIn("score", summary)
        self.assertNotIn("holds", summary)

    def test_no_partial_updates(self):
        for change in (
            {"gaps": [True] * 10},
            {"holds": [float("nan")] * 11},
            {"gaps": [1e-300] * 10},
            {"holds": [4000] * 11},
            {"gaps": [144] * 9},
            {"holds": None},
            {"score": 100},
            {"step": False},
            {"phrase": "never"},
            {"condition": "usual"},
        ):
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.trial.record({**sample(0), **change})
        self.assertEqual(self.trial.summary()["step"], 0)

    def test_step_cannot_repeat_or_skip(self):
        self.trial.record(sample(0))
        for n in (0, 2, 10):
            with self.assertRaises(OutOfSequence):
                self.trial.record(sample(n))
        self.assertEqual(len(self.trial.samples), 1)

    def test_total_limit_and_condition(self):
        self.enroll()
        for label in ("baseline", "unknown", None):
            with self.assertRaises(OutOfSequence):
                self.trial.record(sample(8, label))
        for step in range(8, 8 + MAX_COMPARISONS):
            self.trial.record(sample(step, "usual"))
        self.assertEqual(self.trial.summary()["remaining"], 0)
        with self.assertRaises(OutOfSequence):
            self.trial.record(sample(8 + MAX_COMPARISONS, "usual"))

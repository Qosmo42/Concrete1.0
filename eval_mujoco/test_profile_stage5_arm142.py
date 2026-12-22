"""CPU-only replay checks for attribution and the resume guard."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import profile_stage5_arm142 as profile


def inspector(arm):
    return json.loads((profile.MODELS / arm / "layers.json").read_text())["Layers"]


class GraphAttributionTests(unittest.TestCase):
    def archived_profile(self, arm):
        out = profile.ROOT / "results/can-stage5" / arm / "profile"
        if not (out / "graph-on.sqlite").is_file():
            self.skipTest(f"Requires a recorded {arm} Nsight trace")
        return out

    def test_archived_reference_traces(self):
        for arm, precision, count in (("arm1", "FP16", 100), ("arm2", "FP8", 30)):
            with self.subTest(arm=arm):
                out = self.archived_profile(arm)
                _, trace = profile.analyze(arm, out, inspector(arm))
                self.assertEqual(trace["target"]["precision"], precision)
                self.assertEqual(len(trace["calls"]), 5)
                for call in trace["calls"]:
                    graph, target = call["graph"]["categories"], call["target"]
                    self.assertEqual(graph["Myelin_Slic_prefix"]["count"], 240)
                    self.assertEqual(target["subgraph"]["count"], count)
                    self.assertEqual(target["weight_pad"]["count"], 10 if arm == "arm1" else 0)
                    self.assertEqual(target["gather_fused"]["count"], 10 if arm == "arm2" else 0)
                    self.assertEqual(target["split_k"]["count"], 10 if arm == "arm1" else 0)
                    self.assertEqual(graph["outside_target"]["count"], 1720)
                    self.assertAlmostEqual(
                        graph["all"]["summed_ms"],
                        target["subgraph"]["summed_ms"] + graph["outside_target"]["summed_ms"],
                    )
                    self.assertEqual(
                        sum(r["category"] == "excluded" for r in call["target_window_nodes"]), 60
                    )

    def test_rejects_mismatched_tactic(self):
        out = self.archived_profile("arm2")
        layers = inspector("arm2")
        _, records = profile.inspector_window(layers)
        [core] = [r for r in records if r["category"] == "core_main"]
        layers[core["index"]]["TacticName"] = "wrong_tactic"
        with self.assertRaisesRegex(ValueError, "Cannot map Inspector"):
            profile.analyze("arm2", out, layers)

    def test_resume_checks_evidence_without_collecting(self):
        with (
            TemporaryDirectory() as tmp,
            patch.object(profile, "OUT", Path(tmp)),
            patch.object(profile, "collect_trace") as collect,
        ):
            out = Path(tmp) / "arm4/profile"
            out.mkdir(parents=True)
            for name in profile.RAW:
                (out / name).write_text("fixture")
            config = {"arm": "arm4"}
            profile.write_json(
                out / "run.json",
                dict(configuration=config, raw_sha256={f: profile.digest(out / f) for f in profile.RAW}),
            )
            self.assertEqual(profile.record("arm4", config, True), out)
            with self.assertRaises(ValueError):
                profile.record("arm4", {}, False)
            (out / "graph-on.sqlite").write_text("changed")
            with self.assertRaises(ValueError):
                profile.record("arm4", config, False)
            collect.assert_not_called()


if __name__ == "__main__":
    unittest.main()

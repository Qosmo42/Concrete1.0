"""CPU checks for Stage 5 validation, with optional local experiment archives."""

from pathlib import Path
from tempfile import TemporaryDirectory
from typing import cast
import unittest
from unittest.mock import patch

import h5py
import numpy as np

import validate_stage5_arm142 as validation


class ValidationTests(unittest.TestCase):
    def test_axis_angle_branch_crossing(self):
        actual = np.zeros((1, 1, 7))
        actual[0, 0, 3] = np.pi - 0.001
        comparison = validation.compare_commands(actual, -actual)
        self.assertTrue(comparison["branch"].item())
        self.assertAlmostEqual(comparison["cosine"].item(), -1)
        self.assertAlmostEqual(comparison["angles"].item(), np.degrees(0.002))

    def test_resume_rejects_changed_fingerprint(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp)
            (path / "offline.json").write_text('{"plugin_sha256": "original"}')
            with self.assertRaisesRegex(ValueError, "Configuration mismatch"):
                validation.read_outputs(path, {"plugin_sha256": "changed"})

    def test_frozen_directories_excluded(self):
        for arm in ("arm1", "arm2"):
            self.assertEqual(validation.directory(arm), validation.OUT / arm)
        self.assertEqual(validation.directory("arm4"), validation.STAGE / "arm4")


@unittest.skipUnless(
    (validation.STAGE / "closedloop/run.json").is_file() and validation.GOLDEN.is_file(),
    "Requires the Stage 5 baseline run and Golden replay data",
)
class OfflineRegression(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reports, cls.outputs = {}, {}
        with patch.object(validation, "ARMS", ("arm1", "arm2")):
            config = validation.fingerprints()
        for arm, expected in config.items():
            cls.reports[arm], cls.outputs[arm] = validation.read_outputs(validation.STAGE / arm, expected)

    def test_legacy_metrics(self):
        with h5py.File(validation.GOLDEN, "r") as h5:
            _, cal, held = validation.split_rows(h5)
            subsets = {"calibration_320": cal, "holdout_80": held, "all_400": np.arange(400)}
            golden = {key: cast(h5py.Dataset, h5["outputs/" + key])[:] for key in validation.FIELDS}
            for arm, arrays in self.outputs.items():
                scores = validation.split_scores(
                    arrays, golden, subsets, h5, cast(h5py.Dataset, h5["scheduler/timesteps"])[:]
                )
                self.assertEqual(scores, self.reports[arm]["scores"])

    def test_axis_angle_branch_accounting(self):
        with h5py.File(validation.GOLDEN, "r") as h5:
            result = validation.diagnostics(h5, self.outputs)
        arm1 = result["arm1"]
        self.assertAlmostEqual(
            arm1["branch_contribution_to_delta"] + arm1["other_contribution_to_delta"],
            arm1["mean_cosine_delta_from_arm2"],
            places=14,
        )
        self.assertEqual(result["arm2"]["mean_cosine_delta_from_arm2"], 0)
        row = next(
            item for item in arm1["noteworthy_commands"] if item["row"] == 167 and item["command_index"] == 7
        )
        self.assertTrue(row["near_pi_branch_crossing"])
        self.assertLess(row["cosine"], 0)
        self.assertLess(row["geodesic_deg"], 0.3)


if __name__ == "__main__":
    unittest.main()

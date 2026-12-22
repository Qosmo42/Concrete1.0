"""Automated unit tests for landmark normalization, feature sets, and ReliabilityGate."""

import unittest
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

try:
    import numpy as np
    from modules.landmark_extraction import build_feature_vector, normalize_landmarks
    HAS_NUMPY = True
except ImportError:
    HAS_NUMPY = False

from modules.prediction import ReliabilityGate


class TestReliabilityGate(unittest.TestCase):
    def test_confidence_stability_cooldown_and_release_rule(self) -> None:
        gate = ReliabilityGate(
            confidence_threshold=0.75,
            stability_frames=3,
            stability_window_sec=1.0,
            cooldown_seconds=5.0,
            require_release=True,
            suppress_duplicate_pending=True,
        )

        # Uncertain prediction rejected
        trig, status, cnt = gate.process("water", 0.50, now=0.0)
        self.assertIsNone(trig)
        self.assertEqual(status, "uncertain_rejected")
        self.assertEqual(cnt, 0)

        # Hold for 3 frames spanning >= 1.0s
        self.assertIsNone(gate.process("water", 0.90, now=1.0)[0])
        self.assertIsNone(gate.process("water", 0.90, now=1.5)[0])
        trig, status, _ = gate.process("water", 0.90, now=2.1)
        self.assertEqual(trig, "water")
        self.assertEqual(status, "triggered")

        # Same gesture blocked by Release Rule even after cooldown passes
        trig, status, _ = gate.process("water", 0.95, now=10.0)
        self.assertIsNone(trig)
        self.assertEqual(status, "awaiting_release")

        # Different gesture STILL allowed even while water is pending
        self.assertIsNone(gate.process("food", 0.90, pending_types={"water"}, now=11.0)[0])
        self.assertIsNone(gate.process("food", 0.90, pending_types={"water"}, now=11.5)[0])
        trig_food, _, _ = gate.process("food", 0.90, pending_types={"water"}, now=12.1)
        self.assertEqual(trig_food, "food")

        # Pending duplicate suppression blocks water while pending after No-Hand release
        gate.handle_no_hand()
        trig_dup, dup_status, _ = gate.process("water", 0.95, pending_types={"water"}, now=15.0)
        self.assertIsNone(trig_dup)
        self.assertEqual(dup_status, "duplicate_pending")

    def test_no_hand_resets_buffer(self) -> None:
        gate = ReliabilityGate(stability_frames=3, stability_window_sec=1.0)
        gate.process("assistance", 0.9, now=0.0)
        gate.process("assistance", 0.9, now=0.6)
        trig, status, cnt = gate.handle_no_hand()
        self.assertIsNone(trig)
        self.assertEqual(status, "no_hand")
        self.assertEqual(cnt, 0)


@unittest.skipUnless(HAS_NUMPY, "NumPy not installed in this environment")
class TestLandmarkExtraction(unittest.TestCase):
    def test_wrist_to_mcp9_scale_and_feature_dimensions(self) -> None:
        base = [(float(i) * 0.01, float(i) * 0.02, 0.0) for i in range(21)]
        shifted = [(x * 2.5 + 0.4, y * 2.5 - 0.1, z * 2.5) for x, y, z in base]

        f1, deg1 = normalize_landmarks(base, hand_used="right")
        f2, deg2 = normalize_landmarks(shifted, hand_used="right")
        self.assertFalse(deg1)
        self.assertFalse(deg2)
        self.assertEqual(f1.shape, (63,))
        self.assertTrue(np.allclose(f1, f2, atol=1e-5))

        # Feature set dimensions
        self.assertEqual(build_feature_vector(f1, "FS-A").shape, (63,))
        self.assertEqual(build_feature_vector(f1, "FS-B").shape, (42,))
        self.assertEqual(build_feature_vector(f1, "FS-C").shape, (77,))

    def test_degenerate_scale_handled(self) -> None:
        zero_hand = [(0.5, 0.5, 0.0)] * 21
        vec, deg = normalize_landmarks(zero_hand)
        self.assertTrue(deg)
        self.assertEqual(float(np.sum(np.abs(vec))), 0.0)


if __name__ == "__main__":
    unittest.main()

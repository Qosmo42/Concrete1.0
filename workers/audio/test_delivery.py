import unittest

from delivery import delivery, dynamics


class DeliveryTests(unittest.TestCase):
    def test_distinct_performances_keep_timing_and_unvoiced_frames(self):
        note = [0.0] + [439.0, 441.0] * 30 + [0.0]
        takes = [
            delivery(note, style, 440)
            for style in (6000, 3003, 3002, 3013, 3008, 3010, 3011, 3012)
        ]
        self.assertEqual(len(set(map(tuple, takes))), 8)
        for take in takes:
            self.assertEqual(len(take), len(note))
            self.assertEqual(take[0], 0)
            self.assertEqual(take[-1], 0)
        self.assertEqual(takes[0], note)
        self.assertTrue(all(200 < hz < 240 for hz in takes[3][1:-1]))
        self.assertTrue(all(200 < hz < 240 for hz in takes[6][1:-1]))
        self.assertLess(takes[4][1], takes[4][-2])
        self.assertGreater(max(takes[2]), 442)

    def test_dynamics_shape_the_vowel_without_a_gain_step_at_note_edges(self):
        # Zundamon accents the start, Metan swells and Hau trails away.
        for style in (6000, 3003, 3002, 3013, 3008, 3010, 3011, 3012):
            gain = dynamics(40, style)
            self.assertEqual(len(gain), 40)
            self.assertAlmostEqual(gain[0], 1)
            self.assertAlmostEqual(gain[-1], 1)
            self.assertTrue(all(0.6 < v < 1.45 for v in gain))
            self.assertEqual(dynamics(1, style), [1])
        self.assertGreater(dynamics(40, 3003)[8], 1.2)
        self.assertGreater(dynamics(40, 3002)[20], 1.15)
        self.assertLess(dynamics(40, 3010)[31], 0.8)

    def test_performance_knobs_control_the_sung_note(self):
        held = [0.0] + [440.0] * 50
        self.assertEqual(delivery(held, 3002, 440, vibrato=0), held)
        self.assertGreater(max(delivery(held, 6000, 440, vibrato=85)), 450)
        self.assertEqual(delivery([0, 420, 450], 6000, 440, tuning=100), [0, 440, 440])
        self.assertEqual(dynamics(30, 3003, expression=0), [1.0] * 30)
        self.assertGreater(
            max(dynamics(30, 3003, expression=90)), max(dynamics(30, 3003))
        )

    def test_long_notes_do_not_drift_flat(self):
        held = delivery([440.0] * 200, 3010, 440)
        self.assertGreater(min(held), 440 * 2 ** (-0.5 / 12))

    def test_robot_flattens_pitch_but_keeps_consonants(self):
        self.assertEqual(
            delivery([0.0, 431.0, 452.0, 0.0], 3012, 440), [0, 440, 440, 0]
        )

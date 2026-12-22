import unittest
import numpy as np
from ramp import draw_ramp, endpoints, measure


class RampTests(unittest.TestCase):
    def test_pixels(self):
        self.assertEqual(endpoints(draw_ramp()), [(80, 120), (560, 300)])

    def test_three_four_five(self):
        r = measure((0, 0), (400, 300), 301)
        self.assertEqual(r["start"], (0, 3))
        self.assertEqual(r["end"], (4, 0))
        self.assertAlmostEqual(r["length"], 5)
        self.assertAlmostEqual(r["angle"], -36.869898, places=5)

    def test_flat(self):
        self.assertEqual(measure(*endpoints(draw_ramp(0)), 481)["angle"], 0)

    def test_uphill(self):
        self.assertGreater(measure(*endpoints(draw_ramp(-60)), 481)["angle"], 0)

    def test_scale(self):
        a, b = endpoints(draw_ramp())
        r, s = [measure(a, b, 481, scale) for scale in (100, 200)]
        self.assertAlmostEqual(r["length"], 2 * s["length"])
        self.assertAlmostEqual(r["angle"], s["angle"])

    def test_blank(self):
        with self.assertRaises(ValueError):
            endpoints(np.full((10, 10), 255, dtype=np.uint8))

    def test_invalid_inputs(self):
        with self.assertRaises(ValueError):
            measure((1, 1), (1, 1), 10)
        with self.assertRaises(ValueError):
            measure((1, 1), (2, 2), 10, 0)

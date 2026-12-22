import unittest
import numpy as np
import cv2
from day2 import demo, preprocess
from ramp import endpoints, measure


class PhotoTests(unittest.TestCase):
    def test_shadow_and_dots(self):
        stages, before, after = preprocess(demo())
        self.assertEqual((before, after), (4, 1))
        self.assertEqual(stages[2][100, 80], 255)
        self.assertEqual(stages[-1][100, 80], 0)
        self.assertEqual(stages[-1][160, 120], 255)
        # Day 1 expects black ink. Invert the mask to reuse it.
        angle = measure(*endpoints(255 - stages[-1]), 640)["angle"]
        self.assertAlmostEqual(angle, -22.62, delta=0.5)

    def test_ball_and_ground(self):
        image = demo()
        cv2.circle(image, (220, 100), 45, 15, 4)
        cv2.line(image, (840, 460), (930, 460), 15, 5)
        stages, _, after = preprocess(image)
        self.assertEqual(after, 2)
        self.assertEqual(stages[-1][100, 265], 255)
        self.assertEqual(stages[-1][460, 900], 255)

    def test_blank(self):
        stages, _, after = preprocess(np.full((360, 480), 210, np.uint8))
        self.assertEqual(after, 0)
        self.assertFalse(stages[-1].any())

    def test_resize(self):
        stages, _, _ = preprocess(np.full((2400, 1600), 255, np.uint8))
        self.assertEqual(stages[0].shape, (1200, 800))

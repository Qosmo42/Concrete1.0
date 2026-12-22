import unittest
from day3 import detect, cv2, np


class ShapeTests(unittest.TestCase):
    def test_empty(self):
        self.assertFalse(detect(np.zeros((600,800),np.uint8))[0])

    def test_distinguish_top_and_bottom(self):
        for y in (200,400):
            mask = np.zeros((600,800),np.uint8)
            cv2.line(mask,(100,200),(580,400),255,4)
            cv2.line(mask,(100,y),(730,y),255,4)
            data,_ = detect(mask)
            self.assertAlmostEqual(data['angle_deg'],-22.62,delta=1)
            self.assertEqual('ground' in data, y==400)

    def test_circle(self):
        mask = np.zeros((600,800),np.uint8)
        cv2.line(mask,(100,200),(580,400),255,4)
        cv2.circle(mask,(160,105),50,255,4)
        data,_ = detect(mask)
        np.testing.assert_allclose(data['ball'],[160,105,50],atol=6)

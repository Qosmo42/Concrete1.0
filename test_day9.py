import unittest
from unittest.mock import patch
from tempfile import TemporaryDirectory
from pathlib import Path
import numpy as np
from day8 import example, compare
from day9 import distances


class ReleaseTests(unittest.TestCase):
    def test_no_private_photos(self):
        with TemporaryDirectory() as folder, patch('day8.ROOT', Path(folder)):
            result = example()
            self.assertNotIn('sample disk', result['note'])
            run = compare(dict(**result['params'], gravity=9.81,friction=.55,bounce=.15))
            self.assertEqual(run['outside'],[])
            self.assertEqual(len(run['errors']),20)

    def test_millimetres(self):
        self.assertAlmostEqual(distances(np.array([[.003,.004]]),np.zeros((1,2)))[0],5)

    def test_reject_misaligned(self):
        with self.assertRaises(ValueError):
            distances(np.zeros((1,2)),np.zeros((20,2)))

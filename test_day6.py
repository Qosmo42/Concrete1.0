import unittest
import random
from day6 import rows, FIELDS, FEATURES
from features import engineer


class DatasetTests(unittest.TestCase):
    def test_repeat(self):
        a = list(rows(1,random.Random(42)))
        self.assertEqual(a,list(rows(1,random.Random(42))))
        self.assertEqual([r[-3] for r in a],[k/50 for k in range(1,21)])

    def test_no_targets_needed(self):
        row = dict(zip(FIELDS,next(rows(2,random.Random(2)))))
        f = engineer({k:row[k] for k in FEATURES})
        self.assertEqual(f,engineer(row))
        self.assertGreater(f['predicted_contact_s'],.02)
        self.assertAlmostEqual(row['y0_m']-f['freefall_m'],row['y_m'],delta=.0001)

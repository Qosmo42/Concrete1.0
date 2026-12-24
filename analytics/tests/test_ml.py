"""Unit tests for the ML layer: cleaning, metrics and leakage safeguards (synthetic data only)."""
import numpy as np
import pandas as pd
from django.test import SimpleTestCase

from ml import data as mdata
from ml.forecasting import make_samples, origin_features
from ml.metrics import regression_metrics


def _raw():
    d = pd.Timestamp("2011-01-03 10:00")
    rows = [
        ["1001", "A1", "WIDGET", 2, d, 3.0, 1.0, "United Kingdom"],
        ["1001", "A1", "WIDGET", 2, d, 3.0, 1.0, "United Kingdom"],            # exact duplicate
        ["1002", "B2", "GADGET", 1, d, 5.0, np.nan, "France"],                 # no customer: kept
        ["1003", "POST", "POSTAGE", 1, d, 18.0, 2.0, "Germany"],               # non-merchandise
        ["1004", "C3", "BAD", -3, d, 1.0, 3.0, "Spain"],                       # negative qty, not cancellation
        ["1005", "D4", "FREE", 1, d, 0.0, 3.0, "Spain"],                       # zero price
        ["C1006", "A1", "WIDGET", -1, d, 3.0, 1.0, "United Kingdom"],          # return
    ]
    return pd.DataFrame(rows, columns=["InvoiceNo", "StockCode", "Description", "Quantity",
                                       "InvoiceDate", "UnitPrice", "CustomerID", "Country"])


class CleaningTests(SimpleTestCase):
    def test_clean_rules(self):
        sales, returns, report = mdata.clean(_raw())
        self.assertEqual(set(sales["InvoiceNo"].astype(str)), {"1001", "1002"})
        self.assertEqual(len(sales), 2)
        self.assertEqual(len(returns), 1)
        self.assertTrue((sales["Quantity"] > 0).all() and (sales["UnitPrice"] > 0).all())

    def test_missing_columns_raise(self):
        with self.assertRaises(mdata.DatasetError):
            mdata.normalise_columns(pd.DataFrame({"foo": [1]}))


class MetricTests(SimpleTestCase):
    def test_perfect_and_known_errors(self):
        m = regression_metrics([1, 2, 3], [1, 2, 3])
        self.assertEqual(m["MAE"], 0)
        self.assertEqual(m["RMSE"], 0)
        self.assertEqual(m["R2"], 1)
        m = regression_metrics([0, 0, 0, 0], [1, 1, 1, 1])
        self.assertAlmostEqual(m["MAE"], 1.0)
        self.assertAlmostEqual(m["RMSE"], 1.0)


class LeakageTests(SimpleTestCase):
    def setUp(self):
        rng = np.random.default_rng(0)
        self.dates = pd.bdate_range("2011-01-03", periods=120)
        self.values = rng.gamma(5, 1000, size=120)

    def test_features_use_only_the_past(self):
        base = origin_features(self.values)
        altered = self.values.copy()
        altered[80:] *= 100                      # change the "future" after origin 79
        base2 = origin_features(altered)
        pd.testing.assert_frame_equal(base.iloc[:80], base2.iloc[:80])

    def test_targets_are_strictly_after_origin(self):
        s = make_samples(self.values, self.dates, hmax=10)
        self.assertTrue((s["q"] > s["o"]).all())
        self.assertTrue(np.allclose(s["y"].values, self.values[s["q"].values]))
        self.assertTrue((s["q"] - s["o"] == s["h"]).all())

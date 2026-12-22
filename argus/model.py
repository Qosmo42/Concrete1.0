"""Load trained artifacts and score transactions with decisions + human-readable reasons."""
from __future__ import annotations

import json
import math
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd

from .features import CATEGORICAL, FEATURES

ART = Path(__file__).resolve().parents[1] / "artifacts"
DECISIONS = ("approve", "review", "block")


def _fmt_money(x):
    return f"£{x:,.0f}" if x >= 10 else f"£{x:,.2f}"


# Features that carry the same signal and must surface as one reason.
SAME_SIGNAL = {"log_amount": "amount"}


def reason_text(f: str, v) -> str:
    """Turn a feature + its value into language an analyst (or customer) understands."""
    nan = v is None or (isinstance(v, float) and math.isnan(v))
    texts = {
        "device_known": lambda: "Payment from a device this customer has never used" if v == 0 else "",
        "device_n_customers_7d": lambda: f"Device also used by {int(v)} other account(s) this week" if not nan and v else "",
        "payee_new": lambda: "First ever payment to this payee" if v == 1 else "",
        "payee_senders_24h": lambda: (f"No other customer has paid this payee in 24h" if int(v) == 0 else f"Payee received money from {int(v)} other customer{'' if int(v) == 1 else 's'} in 24h") if not nan else "",
        "payee_senders_7d": lambda: (f"No other customer has paid this payee this week" if int(v) == 0 else f"Payee received money from {int(v)} other customer{'' if int(v) == 1 else 's'} this week") if not nan else "",
        "payee_account_age_days": lambda: f"Payee account is only {int(v)} days old" if not nan and v < 120 else "",
        "cop_result": lambda: {"no_match": "Payee name does NOT match the account (Confirmation of Payee)",
                       "close_match": "Payee name is only a close match"}.get(str(v), ""),
        "small_txn_1h": lambda: f"{int(v)} tiny online payments in the last hour (card-testing pattern)" if not nan else "",
        "distinct_merchants_1h": lambda: f"{int(v)} different merchants in the last hour" if not nan else "",
        "ip_foreign": lambda: "Connection from outside the customer's usual country" if v == 1 else "",
        "ip_country_new": lambda: "First time seen from this country" if v == 1 else "",
        "speed_kmh": lambda: f"Implied travel speed {v:,.0f} km/h since last payment" if not nan else "",
        "km_from_home": lambda: f"{v:,.0f} km from the customer's usual area" if not nan else "",
        "cust_txn_7d": lambda: f"{int(v)} payments from this customer this week" if not nan and v else "",
        "cust_n_devices_7d": lambda: f"{int(v)} different devices used this week" if not nan and v > 1 else "",
        "km_from_last": lambda: f"{v:,.0f} km from where they last paid" if not nan and v >= 1 else "",
        "amount_z": lambda: f"Amount is {v:.1f} std above this customer's normal" if not nan and v > 0.5 else "",
        "amount_to_max_transfer": lambda: f"{v:.1f}x the customer's largest previous transfer" if not nan else "",
        "amount_to_max_7d": lambda: f"{v:.1f}x the customer's largest payment this week" if not nan else "",
        "amount": lambda: f"High amount ({_fmt_money(v)})" if not nan else "",
        "log_amount": lambda: f"High amount ({_fmt_money(round(math.exp(v), 2))})" if not nan else "",
        "payee_inflow_24h": lambda: f"Payee received {_fmt_money(v)} from other customers in 24h" if not nan and v else "",
        "cust_amt_sum_24h": lambda: f"{_fmt_money(v)} spent in the last 24h" if not nan else "",
        "cust_transfers_7d": lambda: f"{int(v)} transfers this week" if not nan else "",
        "is_night": lambda: "Night-time activity (00:00-06:00)" if v == 1 else "",
        "hour": lambda: f"Unusual time of day ({int(v):02d}:00)" if not nan else "",
        "category_first_time": lambda: "First purchase in this category" if v == 1 else "",
        "category": lambda: f"Merchant category: {str(v).replace('_', ' ')}",
        "channel": lambda: f"Channel: {str(v).replace('_', ' ')}",
        "cust_txn_1h": lambda: f"{int(v)} payments in the last hour (velocity)" if not nan else "",
        "cust_txn_24h": lambda: f"{int(v)} payments in the last 24h" if not nan else "",
        "cust_new_payees_24h": lambda: f"{int(v)} new payees added in 24h" if not nan else "",
        "log_secs_since_last": lambda: "Rapid succession of payments" if not nan and v < 6 else "",
        "cust_history_len": lambda: "Little history on this account" if not nan and v < 20 else "",
        "device_age_days": lambda: ("Device first seen less than an hour ago" if v < 1 / 24 else
                                    "Device first seen today" if v < 1 else
                                    f"Device first seen {v:.0f} day{'' if round(v) == 1 else 's'} ago") if not nan and v < 7 else "",
    }
    make = texts.get(f)
    if make is None:
        return f.replace("_", " ")
    try:                       # only build the message for this feature
        return make()
    except (TypeError, ValueError):
        return f.replace("_", " ")


class Scorer:
    def __init__(self, art: Path = ART):
        self.booster = lgb.Booster(model_file=str(art / "model.txt"))
        cal = json.loads((art / "calibrator.json").read_text())
        self.cx, self.cy = np.array(cal["x"]), np.array(cal["y"])
        self.policy = json.loads((art / "policy.json").read_text())
        self.t_review, self.t_block = self.policy["t_review"], self.policy["t_block"]
        # The booster stores category order from training; serve with exactly those codes.
        cats = self.booster.pandas_categorical or [CATEGORICAL[c] for c in CATEGORICAL]
        self._codes = {col: {str(v): float(i) for i, v in enumerate(cs)} for col, cs in zip(CATEGORICAL, cats)}
        self._num_threads = 1      # one payment at a time: thread start-up costs more than it saves

    def frame(self, feats: list[dict]) -> pd.DataFrame:
        df = pd.DataFrame(feats)[FEATURES]
        for col, cats in CATEGORICAL.items():
            df[col] = pd.Categorical(df[col].astype(str), categories=cats)
        for col in FEATURES:
            if col not in CATEGORICAL:
                df[col] = pd.to_numeric(df[col], errors="coerce").astype(float)
        return df

    def matrix(self, feats: list[dict]) -> np.ndarray:
        """Features as the float matrix LightGBM reads natively: about 50x faster than a DataFrame."""
        X = np.empty((len(feats), len(FEATURES)), dtype=np.float64)
        for i, f in enumerate(feats):
            for j, col in enumerate(FEATURES):
                v = f.get(col)
                if col in self._codes:
                    X[i, j] = self._codes[col].get(str(v), np.nan)
                else:
                    try:
                        X[i, j] = np.nan if v is None else float(v)
                    except (TypeError, ValueError):
                        X[i, j] = np.nan
        return X

    def score(self, feats: list[dict], top_k: int = 3) -> list[dict]:
        X = self.matrix(feats)
        threads = self._num_threads if len(feats) < 64 else 0
        raw = self.booster.predict(X, num_threads=threads)
        p = np.interp(raw, self.cx, self.cy)
        contrib = (self.booster.predict(X, pred_contrib=True, num_threads=threads) if top_k
                   else np.zeros((len(X), len(FEATURES) + 1)))  # TreeSHAP
        out = []
        for i in range(len(X)):
            d = 2 if p[i] >= self.t_block else (1 if p[i] >= self.t_review else 0)
            c = contrib[i, :-1]
            order = np.argsort(-c)
            reasons = []
            for j in order[: top_k + 10]:
                if c[j] <= 0 or len(reasons) >= top_k:
                    break
                f = FEATURES[j]
                v = feats[i].get(f)
                text = reason_text(f, v)
                if not text:                                             # benign state: nothing to say
                    continue
                group = SAME_SIGNAL.get(f, f)
                twin = next((r for r in reasons if SAME_SIGNAL.get(r["feature"], r["feature"]) == group or r["text"] == text), None)
                if twin:                                                 # one signal seen twice (amount and log_amount): one reason
                    twin["impact"] = round(twin["impact"] + float(c[j]), 3)
                    continue
                reasons.append({"feature": f, "value": None if (isinstance(v, float) and math.isnan(v)) else v,
                                "impact": round(float(c[j]), 3), "text": text})
            out.append({"risk": round(float(p[i]), 5), "raw": float(raw[i]), "decision": DECISIONS[d],
                        "reasons": reasons})
        return out

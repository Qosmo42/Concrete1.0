"""Online feature engine: one implementation for training AND serving.

`FeatureEngine.process(txn)` returns the features for a transaction using only
what was known *before* it arrived, then folds the transaction into state.
Building the training set means replaying history through this same object,
so there is no training/serving skew and no look-ahead leakage.
"""
from __future__ import annotations

import math
from collections import deque, defaultdict
from dataclasses import dataclass, field

H1, H24, D7 = 3600.0, 86_400.0, 7 * 86_400.0

CHANNELS = ["in_store", "online", "transfer"]
CATEGORIES = ["grocery", "restaurants", "fuel", "fashion", "electronics", "travel", "utilities",
              "entertainment", "health", "digital_goods", "gift_cards", "crypto_exchange", "transfer"]
COP = ["match", "close_match", "no_match", "none"]
CATEGORICAL = {"channel": CHANNELS, "category": CATEGORIES, "cop_result": COP}

FEATURES = [
    "amount", "log_amount", "channel", "category", "hour", "is_night",
    "cust_history_len", "cust_txn_1h", "cust_txn_24h", "cust_txn_7d", "cust_amt_sum_24h",
    "amount_z", "amount_to_max_7d", "log_secs_since_last",
    "small_txn_1h", "distinct_merchants_1h", "category_first_time",
    "device_known", "device_age_days", "device_n_customers_7d", "cust_n_devices_7d",
    "ip_foreign", "ip_country_new", "km_from_home", "km_from_last", "speed_kmh",
    "payee_new", "payee_account_age_days", "cop_result", "payee_senders_24h", "payee_senders_7d",
    "payee_inflow_24h", "cust_new_payees_24h", "amount_to_max_transfer", "cust_transfers_7d",
]
NAN = float("nan")


def haversine_km(lat1, lon1, lat2, lon2):
    if None in (lat1, lon1, lat2, lon2):
        return NAN
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6371.0 * math.asin(min(1.0, math.sqrt(a)))


@dataclass
class _Cust:
    events: deque = field(default_factory=deque)     # (ts, amount, channel, merchant, payee, is_new_payee)
    n: int = 0
    ew_mean: float = 3.3                              # log-amount running stats (prior ~ £27)
    ew_var: float = 1.0
    max_transfer: float = 0.0
    devices: dict = field(default_factory=dict)       # device -> (first_seen, last_seen)
    countries: dict = field(default_factory=lambda: defaultdict(int))
    categories: set = field(default_factory=set)
    payees: set = field(default_factory=set)
    home: tuple | None = None
    last_ts: float | None = None
    last_loc: tuple | None = None


class FeatureEngine:
    def __init__(self):
        self.cust: dict[str, _Cust] = defaultdict(_Cust)
        self.payee: dict[str, deque] = defaultdict(deque)      # (ts, sender, amount)
        self.device: dict[str, dict] = defaultdict(dict)       # device -> {customer: last_ts}

    # -------------------------------------------------------------------------
    def process(self, t: dict, update: bool = True) -> dict:
        ts, amt, ch = t["ts"], float(t["amount"]), t["channel"]
        c = self.cust[t["customer_id"]]
        while c.events and ts - c.events[0][0] > D7:
            c.events.popleft()

        ev1h = [e for e in c.events if ts - e[0] <= H1]
        ev24 = [e for e in c.events if ts - e[0] <= H24]
        la = math.log1p(amt)
        hour = (ts % H24) / 3600.0
        max7 = max((e[1] for e in c.events), default=0.0)

        f = {
            "amount": amt,
            "log_amount": la,
            "channel": ch,
            "category": t["category"] or "transfer",
            "hour": round(hour, 2),
            "is_night": int(hour < 6),
            "cust_history_len": min(c.n, 20),          # capped: "new vs established", not a clock
            "cust_txn_1h": len(ev1h),
            "cust_txn_24h": len(ev24),
            "cust_txn_7d": len(c.events),
            "cust_amt_sum_24h": sum(e[1] for e in ev24),
            "amount_z": (la - c.ew_mean) / math.sqrt(c.ew_var + 0.05) if c.n >= 3 else NAN,
            "amount_to_max_7d": amt / max7 if max7 > 0 else NAN,
            "log_secs_since_last": math.log1p(ts - c.last_ts) if c.last_ts is not None else NAN,
            "small_txn_1h": sum(1 for e in ev1h if e[1] <= 6 and e[2] == "online"),
            "distinct_merchants_1h": len({e[3] for e in ev1h if e[3]}),
            "category_first_time": int((t["category"] or "transfer") not in c.categories) if c.n >= 5 else NAN,
        }

        # device signals (not available for chip-and-pin in store)
        dev = t.get("device_id")
        if dev:
            known = dev in c.devices
            dcust = self.device[dev]
            f["device_known"] = int(known)
            # capped at 7 days: the signal is "brand-new device"; uncapped it just counts days since the sim began
            f["device_age_days"] = min((ts - c.devices[dev][0]) / H24, 7.0) if known else 0.0
            f["device_n_customers_7d"] = sum(1 for k, v in dcust.items() if ts - v <= D7 and k != t["customer_id"])
        else:
            f["device_known"] = f["device_age_days"] = f["device_n_customers_7d"] = NAN
        f["cust_n_devices_7d"] = sum(1 for (_, last) in c.devices.values() if ts - last <= D7)

        # location / IP
        home_country = max(c.countries, key=c.countries.get) if c.countries else None
        ipc = t.get("ip_country")
        f["ip_foreign"] = int(ipc != home_country) if (ipc and home_country) else NAN
        f["ip_country_new"] = int(ipc not in c.countries) if (ipc and c.countries) else NAN
        lat, lon = t.get("lat"), t.get("lon")
        f["km_from_home"] = haversine_km(lat, lon, *c.home) if c.home else NAN
        if c.last_loc and c.last_ts is not None:
            km = haversine_km(lat, lon, *c.last_loc)
            f["km_from_last"] = km
            f["speed_kmh"] = km / max((ts - c.last_ts) / 3600.0, 1 / 60) if km == km else NAN
        else:
            f["km_from_last"] = f["speed_kmh"] = NAN

        # transfers / payee network
        pid = t.get("payee_id")
        if pid:
            pq = self.payee[pid]
            while pq and ts - pq[0][0] > D7:
                pq.popleft()
            f["payee_new"] = int(pid not in c.payees)
            f["payee_account_age_days"] = t.get("payee_account_age_days")
            f["cop_result"] = t.get("cop_result") or "none"
            f["payee_senders_24h"] = len({s for (pts, s, _) in pq if ts - pts <= H24 and s != t["customer_id"]})
            f["payee_senders_7d"] = len({s for (_, s, _) in pq if s != t["customer_id"]})
            f["payee_inflow_24h"] = sum(a for (pts, _, a) in pq if ts - pts <= H24)
            f["amount_to_max_transfer"] = amt / c.max_transfer if c.max_transfer > 0 else NAN
        else:
            for k in ("payee_new", "payee_account_age_days", "payee_senders_24h", "payee_senders_7d",
                      "payee_inflow_24h", "amount_to_max_transfer"):
                f[k] = NAN
            f["cop_result"] = "none"
        f["cust_new_payees_24h"] = sum(1 for e in ev24 if e[5])
        f["cust_transfers_7d"] = sum(1 for e in c.events if e[2] == "transfer")

        if update:
            self._update(t, c)
        return f

    # -------------------------------------------------------------------------
    def _update(self, t: dict, c: _Cust):
        ts, amt = t["ts"], float(t["amount"])
        pid = t.get("payee_id")
        new_payee = bool(pid) and pid not in c.payees
        c.events.append((ts, amt, t["channel"], t.get("merchant_id"), pid, new_payee))
        la = math.log1p(amt)
        alpha = 0.3 if c.n < 10 else 0.05
        d = la - c.ew_mean
        c.ew_mean += alpha * d
        c.ew_var = (1 - alpha) * (c.ew_var + alpha * d * d)
        c.n += 1
        c.categories.add(t["category"] or "transfer")
        if pid:
            c.payees.add(pid)
            c.max_transfer = max(c.max_transfer, amt)
            self.payee[pid].append((ts, t["customer_id"], amt))
        dev = t.get("device_id")
        if dev:
            first = c.devices[dev][0] if dev in c.devices else ts
            c.devices[dev] = (first, ts)
            self.device[dev][t["customer_id"]] = ts
        if t.get("ip_country"):
            c.countries[t["ip_country"]] += 1
        lat, lon = t.get("lat"), t.get("lon")
        if lat is not None:
            if c.home is None:
                c.home = (lat, lon)
            elif t["channel"] == "in_store":
                c.home = (c.home[0] * 0.98 + lat * 0.02, c.home[1] * 0.98 + lon * 0.02)
            c.last_loc = (lat, lon)
        c.last_ts = ts

"""Synthetic payments world for Argus.

A UK-style digital bank with card payments and bank transfers. Legitimate
customers have habits (categories, hours, devices, payees, travel). Fraud is
injected as *episodes* that play out over minutes to days, the way real attacks
do:

  card_testing      stolen card details: a burst of tiny online "tests", then cash-out buys
  account_takeover  fraudster logs in from a new device and wires money to mule accounts
  app_scam          the real customer, on their own phone, is tricked into paying a scammer
  crypto_cashout    NOT used in training: a novel attack for the live drift demo

The same World drives both the offline training set and the live website
stream, so the model is trained on exactly what it will score.
"""
from __future__ import annotations

import heapq
import itertools
import math
from dataclasses import dataclass, field

import numpy as np

DAY = 86_400.0
HOUR = 3_600.0
MINUTE = 60.0

# (name, lat, lon, country)
HOME_CITIES = [
    ("London", 51.507, -0.128, "GB"), ("Manchester", 53.483, -2.244, "GB"),
    ("Birmingham", 52.486, -1.890, "GB"), ("Leeds", 53.801, -1.549, "GB"),
    ("Glasgow", 55.864, -4.252, "GB"), ("Edinburgh", 55.953, -3.188, "GB"),
    ("Bristol", 51.455, -2.588, "GB"), ("Liverpool", 53.408, -2.991, "GB"),
    ("Cardiff", 51.481, -3.179, "GB"), ("Newcastle", 54.978, -1.618, "GB"),
]
HOME_WEIGHTS = np.array([30, 9, 9, 6, 6, 5, 5, 5, 4, 4], dtype=float)
FOREIGN_CITIES = [
    ("Paris", 48.857, 2.352, "FR"), ("Barcelona", 41.385, 2.173, "ES"),
    ("Amsterdam", 52.368, 4.904, "NL"), ("Berlin", 52.520, 13.405, "DE"),
    ("Dublin", 53.350, -6.260, "IE"), ("Lisbon", 38.722, -9.139, "PT"),
    ("Rome", 41.903, 12.496, "IT"), ("Warsaw", 52.230, 21.012, "PL"),
    ("New York", 40.713, -74.006, "US"), ("Dubai", 25.205, 55.271, "AE"),
    ("Singapore", 1.352, 103.820, "SG"), ("Mumbai", 19.076, 72.878, "IN"),
    ("Lagos", 6.524, 3.379, "NG"), ("Bucharest", 44.427, 26.103, "RO"),
    ("Sao Paulo", -23.551, -46.633, "BR"), ("Toronto", 43.653, -79.383, "CA"),
]

# category -> (median amount GBP, lognormal sigma, can be in-store, can be online, base popularity)
CATEGORIES = {
    "grocery":         (32, 0.6, True,  True,  10.0),
    "restaurants":     (26, 0.6, True,  True,  7.0),
    "fuel":            (48, 0.4, True,  False, 4.0),
    "fashion":         (55, 0.8, True,  True,  3.5),
    "electronics":     (160, 1.0, True, True,  1.2),
    "travel":          (220, 1.0, False, True, 1.0),
    "utilities":       (65, 0.4, False, True,  2.0),
    "entertainment":   (18, 0.7, True,  True,  3.0),
    "health":          (24, 0.7, True,  True,  1.5),
    "digital_goods":   (9, 0.9, False,  True,  2.5),
    "gift_cards":      (35, 0.7, True,  True,  0.4),
    "crypto_exchange": (140, 1.1, False, True, 0.05),
}
CAT_NAMES = list(CATEGORIES)

FRAUD_TYPES = ("card_testing", "account_takeover", "app_scam", "crypto_cashout")
TRAINED_FRAUD_TYPES = ("card_testing", "account_takeover", "app_scam")


@dataclass
class SimConfig:
    n_customers: int = 6000
    n_merchants: int = 900
    n_billers: int = 120            # popular legit payees (landlords, councils, gyms...)
    n_mules: int = 160              # money-mule accounts used by fraudsters
    n_fraud_devices: int = 40       # devices in fraudster "farms", reused across victims
    mean_txn_per_day: float = 2.0
    # fraud episodes per day across the whole customer base
    episode_rates: dict = field(default_factory=lambda: {
        "card_testing": 6.0, "account_takeover": 3.0, "app_scam": 3.5, "crypto_cashout": 0.0,
    })
    trip_rate_per_day: float = 1 / 120   # legit travel
    new_device_rate: float = 0.008       # legit new phones / laptops / browsers per online txn
    vpn_rate: float = 0.03               # legit online sessions through a VPN (foreign IP)
    gamer_share: float = 0.05            # customers who make bursts of tiny top-ups
    household_share: float = 0.10       # customers sharing a family tablet with someone
    unreported_fraud: float = 0.06       # fraud the victim never reports -> labelled legit
    friendly_fraud: float = 0.0006       # legit purchases later disputed as fraud
    seed: int = 7


@dataclass
class Customer:
    cid: str
    home: tuple                     # (city, lat, lon, country)
    spend_scale: float
    rate: float                     # txns per day
    cat_probs: np.ndarray
    peak_hour: float
    devices: list
    payees: list
    channel_mix: np.ndarray         # in_store, online, transfer
    trip: tuple | None = None       # (city tuple, ends_at)
    gamer: bool = False


def _haversine_jitter(rng, lat, lon, km):
    """Random point within ~km of (lat, lon)."""
    d = km * math.sqrt(rng.random())
    theta = rng.random() * 2 * math.pi
    dlat = (d / 111.0) * math.cos(theta)
    dlon = (d / (111.0 * max(math.cos(math.radians(lat)), 0.2))) * math.sin(theta)
    return round(lat + dlat, 4), round(lon + dlon, 4)


class World:
    """Event-driven simulation. Iterate `stream(start, end)` for time-ordered transactions."""

    def __init__(self, cfg: SimConfig | None = None):
        self.cfg = cfg or SimConfig()
        self.rng = np.random.default_rng(self.cfg.seed)
        self._seq = itertools.count()
        self._txn_counter = itertools.count(1)
        self._heap: list = []
        self._build_population()

    # ------------------------------------------------------------------ setup
    def _build_population(self):
        rng, cfg = self.rng, self.cfg
        base = np.array([CATEGORIES[c][4] for c in CAT_NAMES])
        self.merchants = []
        for i in range(cfg.n_merchants):
            cat = CAT_NAMES[rng.choice(len(CAT_NAMES), p=base / base.sum())]
            city = HOME_CITIES[rng.choice(len(HOME_CITIES), p=HOME_WEIGHTS / HOME_WEIGHTS.sum())]
            self.merchants.append({"mid": f"M{i:04d}", "cat": cat, "city": city})
        self.merchants_by_cat = {c: [m for m in self.merchants if m["cat"] == c] for c in CAT_NAMES}
        # foreign in-store merchants for travellers
        self.foreign_merchants = {
            c[0]: [{"mid": f"MF{j:03d}{k}", "cat": cat, "city": c}
                   for k, cat in enumerate(["grocery", "restaurants", "fashion", "entertainment", "health"])]
            for j, c in enumerate(FOREIGN_CITIES)
        }

        # payee directory: billers (old, popular), people (customers' contacts), mules
        self.payee_meta = {}
        for i in range(cfg.n_billers):
            self.payee_meta[f"B{i:03d}"] = {"age_days": int(rng.uniform(800, 9000)), "kind": "biller"}
        for i in range(cfg.n_mules):
            young = rng.random() < 0.6
            age = int(rng.uniform(3, 60)) if young else int(rng.uniform(200, 4000))
            self.payee_meta[f"X{i:04d}"] = {"age_days": age, "kind": "mule"}
        self.mule_ids = [p for p, m in self.payee_meta.items() if m["kind"] == "mule"]
        self.fraud_devices = [f"DF{i:03d}" for i in range(cfg.n_fraud_devices)]

        self.customers: list[Customer] = []
        for i in range(cfg.n_customers):
            cid = f"C{i:05d}"
            home = HOME_CITIES[rng.choice(len(HOME_CITIES), p=HOME_WEIGHTS / HOME_WEIGHTS.sum())]
            prefs = base.copy()
            if rng.random() > 0.03:          # most people never touch crypto
                prefs[CAT_NAMES.index("crypto_exchange")] = 0.0
            else:
                prefs[CAT_NAMES.index("crypto_exchange")] = 1.5
            cat_probs = rng.dirichlet(prefs * 2 + 1e-3)
            n_contacts = int(rng.integers(2, 7))
            contacts = [f"P{i:05d}{k}" for k in range(n_contacts)]
            billers = [f"B{int(b):03d}" for b in rng.choice(cfg.n_billers, size=int(rng.integers(1, 4)), replace=False)]
            for p in contacts:
                young = rng.random() < 0.05
                self.payee_meta[p] = {"age_days": int(rng.uniform(10, 90) if young else rng.lognormal(7.5, 0.7)),
                                      "kind": "person"}
            self.customers.append(Customer(
                cid=cid, home=home,
                spend_scale=float(rng.lognormal(0, 0.45)),
                rate=float(cfg.mean_txn_per_day * rng.lognormal(-0.18, 0.6)),
                cat_probs=cat_probs,
                peak_hour=float(np.clip(rng.normal(14, 3), 8, 21)),
                devices=[f"D{i:05d}a"],
                payees=contacts + billers,
                channel_mix=rng.dirichlet([10, 6, 3]),
            ))

        n_house = int(cfg.n_customers * cfg.household_share / 2)
        idx = rng.permutation(cfg.n_customers)[: 2 * n_house]
        for k in range(n_house):
            tablet = f"DH{k:04d}"
            for j in (idx[2 * k], idx[2 * k + 1]):
                self.customers[j].devices.insert(0, tablet)
        for c in self.customers:
            c.gamer = rng.random() < cfg.gamer_share

    # ------------------------------------------------------------------ helpers
    def _push(self, ts, kind, payload):
        heapq.heappush(self._heap, (ts, next(self._seq), kind, payload))

    def _hour_weight(self, cust: Customer, ts: float) -> float:
        h = (ts % DAY) / HOUR
        d = min(abs(h - cust.peak_hour), 24 - abs(h - cust.peak_hour))
        return 0.03 + math.exp(-(d ** 2) / (2 * 4.0 ** 2))

    def _base_txn(self, ts, cust: Customer, channel: str):
        return {
            "txn_id": f"T{next(self._txn_counter):09d}",
            "ts": round(float(ts), 1),
            "customer_id": cust.cid,
            "channel": channel,
            "amount": 0.0,
            "category": "transfer" if channel == "transfer" else None,
            "merchant_id": None,
            "payee_id": None,
            "payee_account_age_days": None,
            "cop_result": None,
            "device_id": None,
            "ip_country": None,
            "lat": None, "lon": None,
            "is_fraud": 0,
            "fraud_type": None,
            "label_delay_hours": None,
        }

    def _current_city(self, cust: Customer, ts: float):
        if cust.trip and ts < cust.trip[1]:
            return cust.trip[0]
        cust.trip = None
        return cust.home

    def _amount(self, cat, scale=1.0):
        med, sig = CATEGORIES[cat][0], CATEGORIES[cat][1]
        return round(float(np.clip(self.rng.lognormal(math.log(med * scale), sig), 0.5, 25_000)), 2)

    def _cop(self, kind):
        r = self.rng.random()
        if kind == "known":
            return "match"
        if kind == "legit_new":
            return "match" if r < 0.80 else ("close_match" if r < 0.95 else "no_match")
        if kind == "legit_business":     # trading names rarely match exactly
            return "match" if r < 0.55 else ("close_match" if r < 0.90 else "no_match")
        if kind == "scam":               # scammers often hand victims the mule's real name
            return "match" if r < 0.55 else ("close_match" if r < 0.75 else "no_match")
        return "match" if r < 0.85 else "close_match"   # ATO: fraudster types the mule's real name

    def _pick_mule(self):
        # heavy reuse of a "hot" subset: mule accounts receive from many victims
        hot = self.mule_ids[: max(10, len(self.mule_ids) // 4)]
        pool = hot if self.rng.random() < 0.6 else self.mule_ids
        return pool[int(self.rng.integers(len(pool)))]

    # ------------------------------------------------------------------ legit behaviour
    def _legit_txn(self, ts, cust: Customer):
        rng = self.rng
        channel = ["in_store", "online", "transfer"][rng.choice(3, p=cust.channel_mix)]
        city = self._current_city(cust, ts)
        travelling = city is not cust.home
        txn = self._base_txn(ts, cust, channel)

        if channel == "transfer":
            new_payee = rng.random() < 0.05
            if new_payee:
                pid = f"P{cust.cid[1:]}n{int(rng.integers(1e6))}"
                young = rng.random() < 0.08
                self.payee_meta[pid] = {"age_days": int(rng.uniform(5, 120) if young else rng.lognormal(7.3, 0.8)),
                                        "kind": "person"}
                if rng.random() < 0.15:   # deposit, car, builder, tuition: big, new, often a business
                    amt = float(np.clip(rng.lognormal(math.log(2200), 0.8), 300, 20_000))
                    if rng.random() < 0.3:
                        self.payee_meta[pid]["age_days"] = int(rng.uniform(5, 200))
                    txn["cop_result"] = self._cop("legit_business")
                else:
                    amt = float(np.clip(rng.lognormal(math.log(110), 1.25), 1, 20_000))
                    txn["cop_result"] = self._cop("legit_new")
                if rng.random() < 0.6:
                    cust.payees.append(pid)
            else:
                pid = cust.payees[int(rng.integers(len(cust.payees)))]
                amt = float(np.clip(rng.lognormal(math.log(75 * cust.spend_scale), 0.9), 1, 15_000))
                txn["cop_result"] = self._cop("known")
            txn.update(payee_id=pid, amount=round(amt, 2),
                       payee_account_age_days=self.payee_meta[pid]["age_days"])
        else:
            cats = np.array([CATEGORIES[c][2 if channel == "in_store" else 3] for c in CAT_NAMES], dtype=float)
            p = cust.cat_probs * cats
            if p.sum() <= 0:
                p = cats
            cat = CAT_NAMES[rng.choice(len(CAT_NAMES), p=p / p.sum())]
            if channel == "in_store" and travelling:
                pool = [m for m in self.foreign_merchants.get(city[0], []) if m["cat"] == cat] or \
                    self.foreign_merchants.get(city[0], [])
                if not pool:   # domestic trip
                    pool = [m for m in self.merchants_by_cat[cat] if m["city"] == city] or self.merchants_by_cat[cat]
            elif channel == "in_store":
                local = [m for m in self.merchants_by_cat[cat] if m["city"] == city]
                pool = local if (local and rng.random() < 0.9) else self.merchants_by_cat[cat]
            else:
                pool = self.merchants_by_cat[cat]
            m = pool[int(rng.integers(len(pool)))]
            cat = m["cat"]
            txn.update(category=cat, merchant_id=m["mid"], amount=self._amount(cat, cust.spend_scale))
            if channel == "online" and rng.random() < 0.012:     # £0-1 card verification / ride pre-auth
                txn["amount"] = round(float(rng.choice([0.0, 0.01, 1.0]) + rng.uniform(0, 0.5)), 2)
            if channel == "online" and cust.gamer and rng.random() < 0.25:
                t2 = ts
                for _ in range(int(rng.integers(2, 7))):
                    t2 += rng.exponential(240)
                    g = self.merchants_by_cat["digital_goods"]
                    extra = self._base_txn(t2, cust, "online")
                    extra.update(category="digital_goods", merchant_id=g[int(rng.integers(len(g)))]["mid"],
                                 amount=round(float(rng.choice([0.79, 0.99, 1.99, 2.49, 4.99, 9.99])), 2),
                                 device_id=cust.devices[-1], ip_country=city[3])
                    extra["lat"], extra["lon"] = _haversine_jitter(rng, city[1], city[2], 15)
                    self._push(t2, "txn", extra)
            if channel == "in_store":
                txn["lat"], txn["lon"] = _haversine_jitter(rng, m["city"][1], m["city"][2], 8)
                txn["ip_country"] = None

        if channel != "in_store":
            if rng.random() < self.cfg.new_device_rate:
                cust.devices.append(f"{cust.cid.replace('C', 'D')}{chr(97 + len(cust.devices))}")
            txn["device_id"] = cust.devices[-1] if rng.random() < 0.85 else cust.devices[int(rng.integers(len(cust.devices)))]
            ipc = FOREIGN_CITIES[int(rng.integers(len(FOREIGN_CITIES)))] if rng.random() < self.cfg.vpn_rate else city
            txn["ip_country"] = ipc[3]
            txn["lat"], txn["lon"] = _haversine_jitter(rng, ipc[1], ipc[2], 15)
        if rng.random() < self.cfg.friendly_fraud and channel == "online" and txn["amount"] > 40:
            txn.update(is_fraud=1, fraud_type="first_party", label_delay_hours=round(float(rng.uniform(48, 900)), 1))
        return txn

    # ------------------------------------------------------------------ fraud episodes
    def _fraud_ip_city(self, p_foreign):
        if self.rng.random() < p_foreign:
            return FOREIGN_CITIES[int(self.rng.integers(len(FOREIGN_CITIES)))]
        return HOME_CITIES[int(self.rng.integers(len(HOME_CITIES)))]

    def _mark(self, txn, ftype, delay_h, reported: bool = True):
        if reported:
            txn.update(is_fraud=1, fraud_type=ftype, label_delay_hours=round(float(delay_h), 1))
        return txn          # unreported fraud stays labelled legit: real label noise

    def _episode(self, t0, ftype, cust: Customer | None = None, immediate: bool = False):
        rng = self.rng
        cust = cust or self.customers[int(rng.integers(len(self.customers)))]
        out = []
        rep = immediate or rng.random() >= self.cfg.unreported_fraud
        if ftype == "card_testing":
            dev = self.fraud_devices[int(rng.integers(len(self.fraud_devices)))] if rng.random() < 0.4 \
                else f"DX{int(rng.integers(1e7))}"
            stealth = rng.random() < 0.4              # slow tests from a UK IP at everyday merchants
            city = self._fraud_ip_city(0.0 if stealth else 0.5)
            t = t0
            delay = rng.uniform(24, 24 * 30)          # chargeback arrives days later
            for _ in range(int(rng.integers(2, 6) if stealth else rng.integers(3, 12))):
                t += rng.exponential(20 * MINUTE if stealth else 90)
                cats = ["digital_goods", "grocery", "fashion", "entertainment"] if stealth else ["digital_goods", "gift_cards", "entertainment"]
                probs = [0.4, 0.25, 0.15, 0.2] if stealth else [0.6, 0.25, 0.15]
                cat = cats[rng.choice(len(cats), p=probs)]
                m = self.merchants_by_cat[cat][int(rng.integers(len(self.merchants_by_cat[cat])))]
                tx = self._base_txn(t, cust, "online")
                amt = rng.uniform(1, 15) if stealth else rng.uniform(0.5, 6)
                tx.update(category=cat, merchant_id=m["mid"], amount=round(float(amt), 2),
                          device_id=dev, ip_country=city[3])
                tx["lat"], tx["lon"] = _haversine_jitter(rng, city[1], city[2], 20)
                out.append(self._mark(tx, ftype, delay, rep))
            t += rng.uniform(5, 90) * MINUTE
            for _ in range(int(rng.integers(1, 4))):
                t += rng.exponential(300)
                cat = ["electronics", "gift_cards", "travel", "fashion"][rng.choice(4, p=[0.4, 0.3, 0.15, 0.15])]
                m = self.merchants_by_cat[cat][int(rng.integers(len(self.merchants_by_cat[cat])))]
                tx = self._base_txn(t, cust, "online")
                tx.update(category=cat, merchant_id=m["mid"],
                          amount=round(float(np.clip(rng.lognormal(math.log(180 if stealth else 350), 0.7), 25, 6000)), 2),
                          device_id=dev, ip_country=city[3])
                tx["lat"], tx["lon"] = _haversine_jitter(rng, city[1], city[2], 20)
                out.append(self._mark(tx, ftype, delay, rep))

        elif ftype == "account_takeover":
            r = rng.random()
            if r < 0.35:      # spoofed fingerprint: looks like the victim's own phone
                dev = cust.devices[-1]
            elif r < 0.6:
                dev = self.fraud_devices[int(rng.integers(len(self.fraud_devices)))]
            else:
                dev = f"DX{int(rng.integers(1e7))}"
            city = self._fraud_ip_city(0.35)
            # attackers like the night, but not always
            hour = rng.choice([rng.uniform(0, 6), rng.uniform(6, 24)], p=[0.55, 0.45])
            t = math.floor(t0 / DAY) * DAY + hour * HOUR
            t = t if t > t0 else t + DAY
            if immediate:
                t = t0
            delay = rng.uniform(2, 72)                  # victim notices within hours/days
            mules = [self._pick_mule() for _ in range(int(rng.integers(1, 3)))]
            for k in range(int(rng.integers(1, 4))):
                t += rng.uniform(2, 40) * MINUTE
                pid = mules[k % len(mules)]
                tx = self._base_txn(t, cust, "transfer")
                tx.update(payee_id=pid, payee_account_age_days=self.payee_meta[pid]["age_days"],
                          cop_result=self._cop("ato"),
                          amount=round(float(np.clip(rng.lognormal(math.log(850), 0.7), 100, 9000)), 2),
                          device_id=dev, ip_country=city[3])
                tx["lat"], tx["lon"] = _haversine_jitter(rng, city[1], city[2], 20)
                out.append(self._mark(tx, ftype, delay, rep))

        elif ftype == "app_scam":
            # the customer themselves, own phone, own town, normal hours: the hard case
            pid = self._pick_mule()
            t = t0
            delay = rng.uniform(12, 24 * 10)
            amt = float(rng.uniform(150, 900))
            for k in range(int(rng.integers(1, 6))):
                gap = rng.uniform(1, 15) * MINUTE if immediate else rng.uniform(10 * MINUTE, 1.5 * DAY)
                t += gap if k else 0
                h = (t % DAY) / HOUR
                if not immediate and (h < 7 or h > 22):
                    t += (9 - h) * HOUR if h < 7 else (33 - h) * HOUR
                city = self._current_city(cust, t)
                tx = self._base_txn(t, cust, "transfer")
                tx.update(payee_id=pid, payee_account_age_days=self.payee_meta[pid]["age_days"],
                          cop_result=self._cop("scam"), amount=round(min(amt, 15_000), 2),
                          device_id=cust.devices[-1], ip_country=city[3])
                tx["lat"], tx["lon"] = _haversine_jitter(rng, city[1], city[2], 15)
                out.append(self._mark(tx, ftype, delay, rep))
                amt *= rng.uniform(1.1, 2.0)           # escalating "investment" payments

        elif ftype == "crypto_cashout":
            # novel: remote-access malware on the victim's own phone, buying crypto fast
            t = t0
            delay = rng.uniform(6, 96)
            city = self._current_city(cust, t)
            for _ in range(int(rng.integers(3, 8))):
                t += rng.uniform(1, 12) * MINUTE
                m = self.merchants_by_cat["crypto_exchange"][int(rng.integers(len(self.merchants_by_cat["crypto_exchange"])))]
                tx = self._base_txn(t, cust, "online")
                tx.update(category="crypto_exchange", merchant_id=m["mid"],
                          amount=round(float(np.clip(rng.lognormal(math.log(420), 0.5), 50, 5000)), 2),
                          device_id=cust.devices[-1], ip_country=city[3])
                tx["lat"], tx["lon"] = _haversine_jitter(rng, city[1], city[2], 15)
                out.append(self._mark(tx, ftype, delay, rep))
        return out

    # ------------------------------------------------------------------ public API
    def schedule(self, start: float):
        """Seed the event queue from time `start`."""
        rng = self.rng
        for idx, c in enumerate(self.customers):
            self._push(start + rng.exponential(DAY / c.rate), "cust", idx)
            self._push(start + rng.exponential(1 / self.cfg.trip_rate_per_day) * DAY, "trip", idx)
        for ftype, rate in self.cfg.episode_rates.items():
            if rate > 0:
                self._push(start + rng.exponential(DAY / rate), "episode", ftype)

    def launch_attack(self, ftype: str, at_ts: float, n_victims: int = 5):
        """Inject an attack campaign starting at `at_ts` (used by the live demo)."""
        assert ftype in FRAUD_TYPES, ftype
        for _ in range(n_victims):
            self._push(at_ts + self.rng.uniform(0, 10 * MINUTE), "attack", ftype)

    def stream(self, start: float, end: float | None = None):
        """Yield transactions in time order from `start` until `end` (or forever)."""
        if not self._heap:
            self.schedule(start)
        rng = self.rng
        while self._heap:
            ts, _, kind, payload = heapq.heappop(self._heap)
            if end is not None and ts >= end:
                heapq.heappush(self._heap, (ts, next(self._seq), kind, payload))
                return
            if kind == "cust":
                c = self.customers[payload]
                if rng.random() < self._hour_weight(c, ts):
                    yield self._legit_txn(ts, c)
                # thinning: propose at peak rate, accept by hour weight
                self._push(ts + rng.exponential(DAY / (c.rate * 2.2)), "cust", payload)
            elif kind == "trip":
                c = self.customers[payload]
                if rng.random() < 0.7:
                    dest = FOREIGN_CITIES[int(rng.integers(len(FOREIGN_CITIES)))]
                else:
                    dest = HOME_CITIES[int(rng.integers(len(HOME_CITIES)))]
                c.trip = (dest, ts + rng.uniform(2, 10) * DAY)
                self._push(ts + rng.exponential(1 / self.cfg.trip_rate_per_day) * DAY, "trip", payload)
            elif kind in ("episode", "attack"):
                for tx in self._episode(ts, payload, immediate=(kind == "attack")):
                    self._push(tx["ts"], "txn", tx)
                if kind == "episode":
                    self._push(ts + rng.exponential(DAY / self.cfg.episode_rates[payload]), "episode", payload)
            elif kind == "txn":
                yield payload

"""Guards for the two bugs that quietly ruin fraud models: leakage and train/serve skew."""
import math

from argus.features import FEATURES, FeatureEngine
from argus.simulator import DAY, SimConfig, World


def _txn(**kw):
    base = dict(txn_id="T1", ts=1000.0, customer_id="C1", channel="online", amount=20.0, category="grocery",
                merchant_id="M1", payee_id=None, payee_account_age_days=None, cop_result=None,
                device_id="D1", ip_country="GB", lat=51.5, lon=-0.1)
    base.update(kw)
    return base


def test_features_use_only_the_past():
    fe = FeatureEngine()
    f1 = fe.process(_txn())
    assert f1["cust_txn_1h"] == 0 and f1["cust_history_len"] == 0
    f2 = fe.process(_txn(txn_id="T2", ts=1060.0))
    assert f2["cust_txn_1h"] == 1, "second txn sees exactly one earlier txn"


def test_update_false_does_not_mutate_state():
    fe = FeatureEngine()
    fe.process(_txn())
    a = fe.process(_txn(txn_id="T2", ts=1100.0), update=False)
    b = fe.process(_txn(txn_id="T3", ts=1100.0), update=False)
    assert a == b


def test_new_payee_and_mule_fan_in():
    fe = FeatureEngine()
    for i in range(5):
        fe.process(_txn(txn_id=f"T{i}", customer_id=f"C{i}", channel="transfer", category=None,
                        payee_id="X9", payee_account_age_days=10, cop_result="no_match", ts=1000.0 + i))
    f = fe.process(_txn(txn_id="T9", customer_id="C9", channel="transfer", category=None,
                        payee_id="X9", payee_account_age_days=10, cop_result="no_match", ts=2000.0))
    assert f["payee_new"] == 1
    assert f["payee_senders_24h"] == 5


def test_replay_is_deterministic_and_complete():
    def run():
        w, fe, out = World(SimConfig(n_customers=200, seed=3)), FeatureEngine(), []
        for t in w.stream(0, 2 * DAY):
            out.append(fe.process(t))
        return out
    a, b = run(), run()
    assert len(a) == len(b) > 100
    assert set(a[0]) == set(FEATURES)
    same = all((x == y) or (isinstance(x, float) and math.isnan(x) and math.isnan(y))
               for fa, fb in zip(a, b) for x, y in zip(fa.values(), fb.values()))
    assert same


def test_simulator_injects_every_trained_fraud_type():
    w = World(SimConfig(n_customers=500, seed=1))
    types = {t["fraud_type"] for t in w.stream(0, 4 * DAY) if t["is_fraud"]}
    assert {"card_testing", "account_takeover", "app_scam"} <= types

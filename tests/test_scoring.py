"""The live API scores whatever the simulator emits: no row may crash the reason-code path."""
from argus.features import FeatureEngine
from argus.model import Scorer, reason_text
from argus.simulator import DAY, SimConfig, World


def test_reason_text_never_raises_on_any_type():
    for f in ["category", "channel", "cop_result", "device_n_customers_7d", "payee_senders_7d", "amount", "hour"]:
        for v in ["restaurants", "transfer", "no_match", 0, 3, 2.5, None, float("nan")]:
            assert isinstance(reason_text(f, v), str)


def test_score_full_day_of_live_traffic():
    w, fe, sc = World(SimConfig(seed=11, n_customers=600)), FeatureEngine(), Scorer()
    feats = [fe.process(t) for t in w.stream(0.0, 3 * DAY)]
    out = sc.score(feats[-3000:])                      # every category / channel / payee mix
    assert len(out) == 3000
    assert {o["decision"] for o in out} <= {"approve", "review", "block"}
    assert all(r["text"] for o in out for r in o["reasons"])

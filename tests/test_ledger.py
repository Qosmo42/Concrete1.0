import json, os
import pytest
from unasked import ledger


def rec(i):
    return {"id": f"h{i}", "sealed_on": "2026-01-05", "claim": f"claim {i}", "evidence": {"p": 0.001 * i}}


def test_chain_verifies_and_is_idempotent(tmp_path):
    root = str(tmp_path)
    assert ledger.append_batch([rec(1), rec(2)], "2026-01-05", root)
    assert ledger.append_batch([rec(3)], "2026-01-05", root) is None
    ledger.append_batch([rec(3)], "2026-01-12", root)
    batches, n, head = ledger.verify(root)
    assert (batches, n) == (2, 3) and len(head) == 64


@pytest.mark.parametrize("mutate", ["record", "chain"])
def test_tampering_is_detected(tmp_path, mutate):
    root = str(tmp_path)
    ledger.append_batch([rec(1), rec(2)], "2026-01-05", root)
    ledger.append_batch([rec(3)], "2026-01-12", root)
    if mutate == "record":
        p = os.path.join(root, "seals", "2026-01-05.jsonl")
        lines = open(p).read().splitlines()
        r = json.loads(lines[0]); r["claim"] = "edited after the fact"
        r = ledger.seal_record(r)  # even a re-hashed record breaks the batch hash
        lines[0] = ledger.canonical(r)
        open(p, "w").write("\n".join(lines) + "\n")
    else:
        p = os.path.join(root, "chain.jsonl")
        links = [json.loads(x) for x in open(p)]
        links[1]["prev"] = "f" * 64
        open(p, "w").write("".join(ledger.canonical(l) + "\n" for l in links))
    with pytest.raises(ValueError):
        ledger.verify(root)


def test_hypothesis_id_is_stable():
    assert ledger.hypothesis_id("IN:1", "D1", "protective") == ledger.hypothesis_id("IN:1", "D1", "protective")
    assert ledger.hypothesis_id("IN:1", "D1", "protective") != ledger.hypothesis_id("IN:1", "D1", "harmful")

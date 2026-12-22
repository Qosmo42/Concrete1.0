from conftest import T0, make_snapshot

from app.engine import EvaluateMemory, advance_memory, evaluate


def run(seq: int, delay_min: float, age_sec: float, now: float, mem: EvaluateMemory | None):
    snap = make_snapshot(
        now=now,
        sched_arr=T0 - 600,
        delay_min=delay_min,
        sched_dep=T0 + 1800,
        observed_age_sec=age_sec,
        evidence_seq=seq,
        next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
    )
    decision = evaluate(snap, now, mem)
    return snap, decision, advance_memory(mem, snap, decision)


def test_out_of_order_older_seq_after_newer_returns_previous_decision_and_never_regresses():
    _, first_decision, first_mem = run(1, 0, 20, T0, None)  # SAFE
    assert first_decision.state == "SAFE"

    _, second_decision, second_mem = run(2, 30, 15, T0 + 60, first_mem)  # AT_RISK
    assert second_decision.state == "AT_RISK"

    # Older seq 1 (SAFE-looking data) arrives after seq 2.
    _, older_decision, older_mem = run(1, 0, 10, T0 + 70, second_mem)
    assert older_decision is second_decision  # previous decision returned verbatim
    assert older_decision.state == "AT_RISK"
    assert older_mem.state == "AT_RISK"
    assert older_mem.evidence_seq == 2
    assert older_mem.last_decision is second_decision


def test_duplicate_delivery_same_seq_does_not_change_state_or_advance_memory():
    _, first_decision, first_mem = run(5, 30, 15, T0, None)
    assert first_decision.state == "AT_RISK"

    # Same seq, different (benign) payload, later clock.
    _, dup_decision, dup_mem = run(5, 0, 10, T0 + 120, first_mem)
    assert dup_decision is first_decision
    assert dup_decision.state == "AT_RISK"
    assert dup_mem == first_mem
    assert dup_mem.evidence_seq == 5
    assert dup_mem.stale_streak == 0


def test_older_observed_at_is_ignored_even_with_higher_seq():
    _, first_decision, first_mem = run(10, 30, 15, T0, None)  # AT_RISK, observedAt = T0 - 15
    assert first_decision.state == "AT_RISK"

    snap = make_snapshot(
        now=T0 + 30,
        sched_arr=T0 - 600,
        delay_min=0,
        sched_dep=T0 + 1800,
        observed_age_sec=300,  # observedAt = T0 - 270, older than T0 - 15
        evidence_seq=11,
        next_services=[{"trainNo": "20001", "schedDep": T0 + 3600}],
    )
    d = evaluate(snap, T0 + 30, first_mem)
    assert d is first_decision
    assert d.state == "AT_RISK"


def test_genuinely_newer_seq_proceeds_and_fresh_evidence_clears_at_risk_in_two_steps():
    _, first_decision, first_mem = run(1, 30, 15, T0, None)
    assert first_decision.state == "AT_RISK"

    # Fresh evidence clears AT_RISK -> WATCH (canonical pLow > 0.50 exit).
    _, later_decision, later_mem = run(2, 0, 10, T0 + 60, first_mem)
    assert later_decision is not first_decision
    assert later_decision.state == "WATCH"
    assert any(r.rule_id == "AT_RISK_EXIT" for r in later_decision.reasons)
    assert later_mem.evidence_seq == 2
    assert later_mem.state == "WATCH"
    assert later_mem.last_decision is later_decision

    # The next fresh tick exits WATCH -> SAFE (pLow > 0.60).
    _, cleared_decision, cleared_mem = run(3, 0, 10, T0 + 120, later_mem)
    assert cleared_decision.state == "SAFE"
    assert any(r.rule_id == "WATCH_EXIT" for r in cleared_decision.reasons)
    assert cleared_mem.evidence_seq == 3
    assert cleared_mem.state == "SAFE"
    assert cleared_mem.last_decision is cleared_decision


def test_advance_memory_leaves_memory_untouched_when_handed_stale_or_duplicate_decision():
    _, first_decision, first_mem = run(3, 30, 15, T0, None)
    older_snap = make_snapshot(evidence_seq=2, delay_min=0)
    mem_after = advance_memory(first_mem, older_snap, first_decision)
    assert mem_after == first_mem
    assert mem_after.evidence_seq == 3
    assert mem_after is not first_mem


def test_evidence_seq_is_optional_and_observed_at_guards_out_of_order_data():
    snap1 = make_snapshot(
        now=T0, sched_arr=T0 - 600, delay_min=30, sched_dep=T0 + 1800, observed_age_sec=15
    )
    snap1.evidence_seq = None
    d1 = evaluate(snap1, T0, None)
    assert d1.state == "AT_RISK"
    mem = advance_memory(None, snap1, d1)
    assert mem.evidence_seq is None

    snap2 = make_snapshot(
        now=T0 + 10, sched_arr=T0 - 600, delay_min=0, sched_dep=T0 + 1800, observed_age_sec=500
    )
    snap2.evidence_seq = None
    d2 = evaluate(snap2, T0 + 10, mem)
    assert d2 is d1  # observedAt T0-490 is older than T0-15
    assert d2.state == "AT_RISK"

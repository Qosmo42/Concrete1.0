from __future__ import annotations
import math
from typing import Any
from .simulator import SimulationResult


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return float(sorted_vals[0])
    rank = (len(sorted_vals) - 1) * (pct / 100.0)
    lo = math.floor(rank)
    hi = math.ceil(rank)
    if lo == hi:
        return float(sorted_vals[lo])
    return float(sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (rank - lo))


def jains_fairness_index(values: list[float]) -> float:
    """Indeks keadilan Jain (0..1); 1.0 berarti seluruh master terlayani sama adil."""
    positive = [v for v in values if v > 0]
    if not positive:
        return 0.0
    s = sum(positive)
    s2 = sum(v * v for v in positive)
    return (s * s) / (len(positive) * s2)


def compute_metrics(
    result: SimulationResult,
    masters_config: list[dict],
    starvation_threshold: int = 12,
) -> dict[str, Any]:
    """Hitung metrik utama kinerja, keadilan, starvation, dan biaya relatif."""
    all_served = list(result.transactions)
    # Transaksi yang sedang dalam status transfer saat simulasi berhenti tetap dihitung wait time-nya
    in_flight_waits = [
        tx.wait_cycles for tx in result.pending_transactions if tx.start_cycle is not None and tx.wait_cycles is not None
    ]
    # Transaksi yang masih tertahan di antrean saat akhir simulasi -> lower-bound wait time
    queued_end_waits = [
        result.total_cycles - tx.arrival_cycle
        for tx in result.pending_transactions
        if tx.start_cycle is None
    ]
    completed_waits = [tx.wait_cycles for tx in all_served if tx.wait_cycles is not None]
    observed_waits = sorted(float(w) for w in (completed_waits + in_flight_waits))
    all_including_pending = sorted(float(w) for w in (completed_waits + in_flight_waits + queued_end_waits))

    total_cycles = max(1, result.total_cycles)
    avg_wait = sum(observed_waits) / len(observed_waits) if observed_waits else 0.0
    max_wait_served = max(observed_waits) if observed_waits else 0.0
    max_wait_overall = max(all_including_pending) if all_including_pending else 0.0
    p95_wait = _percentile(observed_waits, 95.0)

    starved_served = sum(1 for w in observed_waits if w > starvation_threshold)
    starved_unserved = sum(1 for w in queued_end_waits if w > starvation_threshold)

    per_master: dict[str, dict[str, Any]] = {}
    service_rates: list[float] = []
    for cfg in sorted(masters_config, key=lambda x: x["id"]):
        mid = int(cfg["id"])
        mname = str(cfg["name"])
        m_served = [tx for tx in all_served if tx.master_id == mid and tx.wait_cycles is not None]
        m_pending_queued = [tx for tx in result.pending_transactions if tx.master_id == mid and tx.start_cycle is None]
        m_pending_inflight = [tx for tx in result.pending_transactions if tx.master_id == mid and tx.start_cycle is not None]
        m_dropped = [tx for tx in result.dropped_transactions if tx.master_id == mid]
        m_total_gen = len(m_served) + len(m_pending_queued) + len(m_pending_inflight) + len(m_dropped)

        m_waits = [tx.wait_cycles for tx in m_served] + [tx.wait_cycles for tx in m_pending_inflight if tx.wait_cycles is not None]
        m_pending_waits = [result.total_cycles - tx.arrival_cycle for tx in m_pending_queued]
        m_all_waits = m_waits + m_pending_waits
        m_avg = sum(m_waits) / len(m_waits) if m_waits else 0.0
        m_max_all = max(m_all_waits) if m_all_waits else 0.0
        completion_ratio = (len(m_served) + len(m_pending_inflight)) / m_total_gen if m_total_gen > 0 else 0.0
        if m_total_gen > 0:
            # Gunakan completion_ratio + offset kecil agar master dengan 0 layanan terukur jelas
            service_rates.append(completion_ratio if completion_ratio > 0 else 1e-6)

        per_master[mname] = {
            "master_id": mid,
            "generated": m_total_gen,
            "completed": len(m_served),
            "pending_unserved": len(m_pending_queued),
            "dropped": len(m_dropped),
            "completion_ratio_pct": round(completion_ratio * 100.0, 2),
            "avg_wait_cycles": round(m_avg, 2),
            "max_wait_overall_cycles": round(m_max_all, 2),
            "starved_count": sum(1 for w in m_all_waits if w > starvation_threshold),
        }

    utilization_pct = (result.transfer_cycles / total_cycles) * 100.0
    overhead_pct = (result.arb_overhead_cycles / total_cycles) * 100.0
    throughput = (len(all_served) / total_cycles) * 100.0
    fairness = jains_fairness_index(service_rates)

    return {
        "arbiter_name": result.arbiter_name,
        "total_cycles": result.total_cycles,
        "completed_tx": len(all_served),
        "pending_tx": len(result.pending_transactions),
        "dropped_tx": len(result.dropped_transactions),
        "avg_wait_cycles": round(avg_wait, 2),
        "p95_wait_cycles": round(p95_wait, 2),
        "max_wait_served_cycles": round(max_wait_served, 2),
        "max_wait_overall_cycles": round(max_wait_overall, 2),
        "bus_utilization_pct": round(utilization_pct, 2),
        "arb_overhead_pct": round(overhead_pct, 2),
        "throughput_tx_per_100_cycles": round(throughput, 2),
        "jains_fairness_index": round(fairness, 4),
        "starvation_events_served": starved_served,
        "starvation_events_unserved": starved_unserved,
        "starvation_events_total": starved_served + starved_unserved,
        "relative_hardware_cost_units": result.hardware_cost["total_relative_cost_units"],
        "invariant_violations": len(result.invariant_violations),
        "per_master": per_master,
    }

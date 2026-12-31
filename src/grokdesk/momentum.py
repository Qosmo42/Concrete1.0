"""SIGNAL: a transparent momentum score from recorded curve snapshots.

The score is evidence for the desk, never a buy signal or a risk clearance.
Every component is returned so a human can see exactly how it was built.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from grokdesk.ledger import Ledger, iso, parse_iso, utc_now
from grokdesk.pumpfun import LAMPORTS_PER_SOL, CurveState

# Inflow that earns the full component score (SOL net into the curve).
FULL_INFLOW_1M_SOL = 1.5
FULL_INFLOW_5M_SOL = 5.0


def _inflow(snaps: list[dict[str, Any]], now_sol: int, window: timedelta) -> float | None:
    cutoff = utc_now() - window
    older = [s for s in snaps if parse_iso(s["ts_utc"]) <= cutoff]
    base = older[-1] if older else (snaps[0] if snaps else None)
    if base is None:
        return None
    return (now_sol - int(base["real_sol_reserves"])) / LAMPORTS_PER_SOL


def momentum(ledger: Ledger, mint: str, curve: CurveState) -> dict[str, Any]:
    since = iso(utc_now() - timedelta(minutes=10))
    snaps = ledger.snapshots(mint, since)
    ledger.snapshot(
        mint, curve.real_sol_reserves, curve.virtual_sol_reserves, curve.virtual_token_reserves, curve.complete
    )
    inflow_1m = _inflow(snaps, curve.real_sol_reserves, timedelta(minutes=1))
    inflow_5m = _inflow(snaps, curve.real_sol_reserves, timedelta(minutes=5))
    if inflow_1m is None or inflow_5m is None:
        return {
            "mint": mint,
            "status": "INSUFFICIENT_DATA",
            "detail": "first snapshot recorded; run again in 60+ seconds",
            "ts_utc": iso(utc_now()),
        }
    c1 = max(0.0, min(1.0, inflow_1m / FULL_INFLOW_1M_SOL)) * 35
    c5 = max(0.0, min(1.0, inflow_5m / FULL_INFLOW_5M_SOL)) * 40
    progress = float(curve.graduation_progress)
    # Reward the middle of the curve: very early is noise, very late leaves little room.
    cp = (1 - abs(progress - 0.5) * 2) * 25
    score = round(c1 + c5 + cp)
    confidence = "LOW" if len(snaps) < 3 else ("MEDIUM" if len(snaps) < 10 else "HIGH")
    return {
        "mint": mint,
        "status": "OK",
        "score": score,
        "confidence": confidence,
        "components": {
            "inflow_1m_sol": round(inflow_1m, 4),
            "inflow_1m_points": round(c1, 1),
            "inflow_5m_sol": round(inflow_5m, 4),
            "inflow_5m_points": round(c5, 1),
            "graduation_progress": round(progress, 4),
            "curve_position_points": round(cp, 1),
        },
        "snapshots_used": len(snaps),
        "note": "Evidence only. Not a buy signal and not a RISK clearance.",
        "ts_utc": iso(utc_now()),
    }

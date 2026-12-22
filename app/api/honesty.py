"""Honesty table rows for ``/api/meta`` and ``/api/demo``.

Consistent with README "Honesty and limits" and docs/DATA.md: every row says
what the claim is, how it is known (measured / inferred / guessed) and where it
came from, including what Fog Mode does not know.
"""

from __future__ import annotations

from typing import Any

HONESTY: list[dict[str, str]] = [
    {
        "claim": "Winter delay prior: MEX p90 95 min, SUF 156, RAJ 289, SHT 123, VNDB 70, PAS 89 (min)",
        "basis": "measured",
        "source": (
            "pjay-in/indian-railways-delays (Hugging Face, CC-BY-4.0); sampled from 3 winter days "
            "(20 Dec 2025, 10 & 15 Jan 2026) — a prior, not a prediction"
        ),
    },
    {
        "claim": (
            "Fog priors cover Delhi/Lucknow/Patna/Amritsar airports only (e.g. VIDP Dec 33.7% of "
            "hours under 1 km; 06–09 IST is the worst band)"
        ),
        "basis": "measured",
        "source": (
            "IEM ASOS METARs Dec 2025–Feb 2026; airport METAR is a proxy for line-side fog, "
            "not a train-delay measurement"
        ),
    },
    {
        "claim": (
            "Fog stretch: +50% walk at full fog risk, +round(25 × fogRisk) min buffer, "
            "0.30 earlier-service line; visibility is not delay minutes"
        ),
        "basis": "guessed",
        "source": (
            "Uncalibrated heuristic constants; fogRisk only stretches platform changes and "
            "suggests an earlier service"
        ),
    },
    {
        "claim": "Platform counts P (e.g. NDLS 16, CNB 10, PRYJ 10)",
        "basis": "measured",
        "source": "Wikipedia infoboxes; OSM refs corroborate NDLS/CNB/PRYJ",
    },
    {
        "claim": "Footbridges, step-free flags, p90 and platform-change minutes (chg) for all stations",
        "basis": "inferred",
        "source": (
            "Fog Mode platform-change formula clamp(ceil((4 + 0.40·d·D + V)·M), 6, 25); TDL = 10 min; "
            "alternate stations carry platforms only (footbridges/step-free guessed)"
        ),
    },
    {
        "claim": "Probability you make it (pMake) and 90% worst case (pLow)",
        "basis": "inferred",
        "source": (
            "Engine model Φ(slack/σ) and Φ(slack/σ − 1.28), σ = max(60, hypot(σarr, σwalk, σdep)); "
            "a decision aid, not a guarantee"
        ),
    },
    {
        "claim": (
            "Stale feed rule: stale data caps raw AT_RISK at WATCH; AT_RISK clears only on fresh "
            "evidence; UNKNOWN only for missing data"
        ),
        "basis": "inferred",
        "source": "State-machine rule in app/engine/risk.py, checked against the golden scenarios",
    },
    {
        "claim": "Live train delay and platform (RAILRADAR_KEY configured only)",
        "basis": "measured",
        "source": (
            "RailRadar live API (credited, crowdsourced GPS); when no key is configured this "
            "deployment uses replay/simulated fixtures and timetable baseline only"
        ),
    },
    {
        "claim": (
            "Leg timings and next services come from the timetable when a leg is not live "
            "(this deployment ships a synthetic timetable fixture)"
        ),
        "basis": "guessed",
        "source": (
            "SIMULATED fixtures/timetable.json seeded from the sandbox scenarios; railgrid-india "
            "(MIT) is the planned production base"
        ),
    },
    {
        "claim": "Next-service catchability (dep ≥ arrEst + walk + 120 s) and running days",
        "basis": "inferred",
        "source": "Same engine + timetable fixture; running days are not confirmed live",
    },
    {
        "claim": "Fog protocol season is Dec 1 – Feb 28; outside it fogRisk is 0",
        "basis": "inferred",
        "source": (
            "Season window from press reports (no primary PDF verified); priors from Dec–Feb "
            "METARs only"
        ),
    },
    {
        "claim": (
            "No affiliation with Indian Railways or IRCTC; NTES is not used at runtime, in tests "
            "or in fixtures"
        ),
        "basis": "measured",
        "source": (
            "Fog Mode project: public fixtures are synthetic or railgrid-derived; no NTES captures "
            "or NTES calls happen in the API, workers, tests or fixtures"
        ),
    },
]


def honesty_rows() -> list[dict[str, Any]]:
    return [dict(row) for row in HONESTY]


__all__ = ["HONESTY", "honesty_rows"]

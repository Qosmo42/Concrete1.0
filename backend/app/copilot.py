"""Grounded Ops Copilot: answers purely from computed run state (+ optional LLM phrasing)."""

from __future__ import annotations

import json
import re
from collections import defaultdict
from typing import Any

import httpx

from backend.app.config import settings
from backend.app.state import ScenarioState


def _gather_facts(question: str, st: ScenarioState) -> tuple[str, dict[str, Any], str]:
    """Execute deterministic queries against live ScenarioState. Returns (intent, facts, fallback_answer)."""
    st.ensure_optimised()
    q = question.lower()
    summary = st.last_summary
    orders_by_id = {o["order_id"]: o for o in st.day["orders"]}

    # 1. What-if riders sick / absent -> actually re-plan live!
    m_sick = re.search(r"(\d+)\s*rider", q)
    if any(k in q for k in ("sick", "absent", "call in", "leave", "breakdown", "missing")):
        n = int(m_sick.group(1)) if m_sick else 3
        res = st.apply_disruption("rider_absent", count=min(max(n, 1), 10))
        d = res["disruption"]
        facts = {
            "disruption": d["label"],
            "solve_ms": d["solve_ms"],
            "before_km": d["before"]["total_km"],
            "after_km": d["after"]["total_km"],
            "delta_km": d["delta_km"],
            "before_on_time_pct": d["before"]["on_time_pct"],
            "after_on_time_pct": d["after"]["on_time_pct"],
            "changed_riders": d["changed_riders_count"],
        }
        ans = (
            f"Re-planned for **{d['label']}** in **{d['solve_ms']:.0f} ms**: "
            f"total distance moved from {d['before']['total_km']:.1f} km to {d['after']['total_km']:.1f} km "
            f"({d['delta_km']:+.1f} km), on-time rate shifted {d['before']['on_time_pct']:.1f}% → {d['after']['on_time_pct']:.1f}%, "
            f"and {d['changed_riders_count']} rider routes were updated."
        )
        return "what_if_disruption", facts, ans

    # 2. Specific order explanation ("why was order ORD-42-0001 routed last?")
    m_ord = re.search(r"(ord-[\w-]+|srg-[\w-]+|#\d+)", q)
    if m_ord or "routed last" in q or "why was" in q:
        target_id = None
        if m_ord:
            tok = m_ord.group(1).upper().lstrip("#")
            if tok in orders_by_id:
                target_id = tok
            elif tok.isdigit():
                matches = [oid for oid in orders_by_id if oid.endswith(f"{int(tok):04d}")]
                if matches:
                    target_id = matches[0]
        # Default to the last stop of the highest-risk route if user asks generally
        if target_id is None:
            cand = max(
                (st_item for r in st.vrp_res["routes"] for st_item in r["stops"][-2:]),
                key=lambda s: s["p_fail_avg"],
                default=None,
            )
            if cand:
                target_id = cand["order_ids"][0]
        if target_id and target_id in orders_by_id:
            o = orders_by_id[target_id]
            pred = st.preds_by_id[target_id]
            interv = st.interventions["decisions"].get(target_id, {})
            route_info = None
            for r in st.vrp_res["routes"]:
                for pos, s in enumerate(r["stops"], start=1):
                    if target_id in s["order_ids"]:
                        route_info = (r["rider_id"], pos, len(r["stops"]), s["arrival_min"], s["tw_start_min"], s["tw_end_min"])
                        break
            if route_info:
                rid, pos, total, arr, tw_s, tw_e = route_info
                arr_hh = 9 + int(arr // 60)
                arr_mm = int(arr % 60)
                facts = {
                    "order_id": target_id,
                    "rider_id": rid,
                    "stop_position": f"{pos}/{total}",
                    "eta": f"{arr_hh:02d}:{arr_mm:02d}",
                    "preferred_slot": o["time_window_slot"],
                    "p_fail": pred["p_fail"],
                    "top_reasons": [x["label"] for x in pred["top_reasons"]],
                    "intervention": interv.get("label", "None"),
                    "net_benefit_inr": interv.get("net_benefit_inr", 0.0),
                }
                ans = (
                    f"**{target_id}** ({o['area']}, {o['pincode']}) is assigned to **{rid}** at stop **{pos}/{total}** "
                    f"(ETA {arr_hh:02d}:{arr_mm:02d}, preferred slot `{o['time_window_slot']}`). "
                    f"Predicted failure risk is **{pred['p_fail']*100:.1f}%** ({pred['risk_bucket']}), driven by: "
                    f"{', '.join(x['label'] for x in pred['top_reasons'])}. "
                    f"Recommended action: **{interv.get('label', 'None')}** (net benefit ₹{interv.get('net_benefit_inr', 0):.2f})."
                )
                return "explain_order", facts, ans

    # 3. Pincode failure hotspots
    if any(k in q for k in ("pincode", "area", "zone", "hotspot", "most fail", "worst")):
        by_pin: dict[str, list[float]] = defaultdict(list)
        areas: dict[str, str] = {}
        for o in st.day["orders"]:
            by_pin[o["pincode"]].append(st.preds_by_id[o["order_id"]]["p_fail"])
            areas[o["pincode"]] = o["area"]
        ranked = sorted(
            [
                {
                    "pincode": p,
                    "area": areas[p],
                    "orders": len(v),
                    "avg_p_fail_pct": round((sum(v) / len(v)) * 100.0, 1),
                    "expected_failures": round(sum(v), 1),
                }
                for p, v in by_pin.items()
            ],
            key=lambda x: x["expected_failures"],
            reverse=True,
        )
        top3 = ranked[:3]
        facts = {"top_pincodes": top3}
        lines = [
            f"- **{p['pincode']} ({p['area']})**: {p['expected_failures']:.1f} expected failures "
            f"({p['avg_p_fail_pct']:.1f}% rate across {p['orders']} orders)"
            for p in top3
        ]
        ans = "Top failure-risk pincodes on the current day:\n" + "\n".join(lines)
        return "pincode_hotspots", facts, ans

    # 4. Fairness / rider balance
    if any(k in q for k in ("fair", "workload", "balance", "hours", "wellbeing")):
        fc = summary["fairness_comparison"]
        facts = fc
        ans = (
            f"Current workload Gini is **{summary['fairness']['gini_hours']:.3f}** "
            f"(min {summary['fairness']['min_hours']:.1f}h, max {summary['fairness']['max_hours']:.1f}h, "
            f"spread {summary['fairness']['spread_hours']:.1f}h). "
            f"Enabling fairness mode changes routing cost by **₹{fc['cost_of_fairness_per_delivery_inr']:+.2f}/delivery**."
        )
        return "fairness", facts, ans

    # 5. Default: cost waterfall & savings breakdown
    wf = {w["step"]: w["value"] for w in summary["waterfall"]}
    facts = {
        "baseline_cpd": summary["baseline"]["cost_per_delivery_inr"],
        "optimised_cpd": summary["optimised"]["cost_per_delivery_inr"],
        "saving_inr": summary["saving_per_delivery_inr"],
        "saving_pct": summary["saving_pct"],
        "daily_saving_inr": summary["total_daily_saving_inr"],
        "waterfall": wf,
        "stops_reduced_pct": summary["consolidation"]["stops_reduced_pct"],
        "on_time_pct": summary["optimised"]["on_time_pct"],
        "first_attempt_success_pct": summary["optimised"]["first_attempt_success_pct"],
    }
    ans = (
        f"DropWise saves **₹{facts['saving_inr']:.2f}/delivery ({facts['saving_pct']:.1f}%)** — "
        f"₹{facts['baseline_cpd']:.2f} baseline → ₹{facts['optimised_cpd']:.2f} optimised "
        f"(**₹{facts['daily_saving_inr']:,.0f}/day** across {len(st.day['orders'])} orders).\n"
        f"- Consolidation: ₹{abs(wf.get('Consolidation', 0)):.2f}/delivery ({facts['stops_reduced_pct']:.1f}% fewer stops)\n"
        f"- Smart routing (VRPTW): ₹{abs(wf.get('Smart Routing', 0)):.2f}/delivery\n"
        f"- Failure prevention: ₹{abs(wf.get('Failure Prevention', 0)):.2f}/delivery\n"
        f"- On-time: {facts['on_time_pct']:.1f}%, first-attempt success: {facts['first_attempt_success_pct']:.1f}%."
    )
    return "cost_summary", facts, ans


def _phrase_with_llm(question: str, facts: dict[str, Any]) -> tuple[str | None, str]:
    sys_prompt = (
        "You are DropWise Ops Copilot. Answer concisely in 2-4 bullet points or sentences. "
        "CRITICAL: Use ONLY the numbers inside the JSON facts provided. Never invent or round differently."
    )
    user_msg = f"Question: {question}\n\nComputed facts JSON:\n{json.dumps(facts, indent=2)}"

    if settings.gemini_api_key:
        try:
            r = httpx.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={settings.gemini_api_key}",
                json={"contents": [{"parts": [{"text": f"{sys_prompt}\n\n{user_msg}"}]}]},
                timeout=8.0,
            )
            r.raise_for_status()
            txt = r.json()["candidates"][0]["content"]["parts"][0]["text"]
            return txt.strip(), "gemini"
        except Exception:
            pass

    if settings.anthropic_api_key:
        try:
            r = httpx.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": settings.anthropic_api_key,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": "claude-3-5-haiku-latest",
                    "max_tokens": 300,
                    "system": sys_prompt,
                    "messages": [{"role": "user", "content": user_msg}],
                },
                timeout=8.0,
            )
            r.raise_for_status()
            txt = r.json()["content"][0]["text"]
            return txt.strip(), "anthropic"
        except Exception:
            pass

    return None, "deterministic"


def ask_copilot(question: str, st: ScenarioState) -> dict[str, Any]:
    intent, facts, fallback_ans = _gather_facts(question, st)
    llm_ans, provider = _phrase_with_llm(question, facts)
    return {
        "intent": intent,
        "provider": provider,
        "answer": llm_ans or fallback_ans,
        "facts": facts,
    }

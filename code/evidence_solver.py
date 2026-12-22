"""Evidence-grounded deterministic analytical solver and constraint helper."""

from __future__ import annotations

import math
import re
from datetime import datetime, timedelta
from typing import Any

from tools import DatasetToolbox


_MONTHS = {
    "january": 1, "jan": 1,
    "february": 2, "feb": 2,
    "march": 3, "mar": 3,
    "april": 4, "apr": 4,
    "may": 5,
    "june": 6, "jun": 6,
    "july": 7, "jul": 7,
    "august": 8, "aug": 8,
    "september": 9, "sep": 9, "sept": 9,
    "october": 10, "oct": 10,
    "november": 11, "nov": 11,
    "december": 12, "dec": 12,
}


def _parse_dollar(pattern: str, text: str) -> float | None:
    m = re.search(pattern, text, flags=re.IGNORECASE)
    if not m:
        return None
    try:
        return float(m.group(1).replace(",", ""))
    except ValueError:
        return None


def _parse_date_with_year(text: str, default_year: int) -> datetime | None:
    # ISO YYYY-MM-DD
    m_iso = re.search(r"\b(20\d{2}-\d{2}-\d{2})\b", text)
    if m_iso:
        return datetime.strptime(m_iso.group(1), "%Y-%m-%d")
    # Month Day
    m_md = re.search(
        r"\b(January|February|March|April|May|June|July|August|September|October|November|December|"
        r"Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+(\d{1,2})(?:,?\s*(20\d{2}))?\b",
        text,
        flags=re.IGNORECASE,
    )
    if m_md:
        mon = _MONTHS[m_md.group(1).lower()]
        day = int(m_md.group(2))
        yr = int(m_md.group(3)) if m_md.group(3) else default_year
        return datetime(yr, mon, day)
    return None


def _extract_test_specs(question: str, ad_limit_reasons: list[str], as_of: str) -> dict[str, Any]:
    combined = question + "\n" + "\n".join(ad_limit_reasons)
    default_yr = int(as_of[:4])

    # Media cost per arm + one-time setup fee
    per_arm = (
        _parse_dollar(r"\$(\d+(?:\.\d+)?)\s*(?:of media )?(?:for each|per) arm", combined)
        or _parse_dollar(r"media floor is \$(\d+(?:\.\d+)?)\s*for each arm", combined)
        or _parse_dollar(r"\$(\d+(?:\.\d+)?)-per-arm", combined)
    )
    setup_fee = (
        _parse_dollar(r"(?:readout )?setup is \$(\d+(?:\.\d+)?)\s*once", combined)
        or _parse_dollar(r"one-time (?:setup )?fee of \$(\d+(?:\.\d+)?)", combined)
        or 0.0
    )
    estimated_cost = None
    if per_arm is not None:
        estimated_cost = round(2.0 * per_arm + setup_fee, 2)
        if float(estimated_cost).is_integer():
            estimated_cost = int(estimated_cost)

    # Timing / deadline feasibility
    fits_deadline: bool | None = None
    m_slot = re.search(
        r"test slot is\s+([A-Za-z]+\s+\d{1,2}(?:,?\s*20\d{2})?|20\d{2}-\d{2}-\d{2})",
        combined,
        flags=re.IGNORECASE,
    )
    m_need = re.search(r"book\s+(\d+)\s+distinct\s+eligible", combined, flags=re.IGNORECASE)
    m_avail = re.search(r"with\s+(\d+)\s+available\s+per\s+arm", combined, flags=re.IGNORECASE)
    m_rate = re.search(r"and\s+(\d+)\s+assigned\s+per\s+arm\s+per\s+day", combined, flags=re.IGNORECASE)
    m_rev = re.search(
        r"allow\s+(one|two|three|four|five|\d+)\s+days?\s+after\s+delivery",
        combined,
        flags=re.IGNORECASE,
    )
    word_to_int = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5}

    # Find target result date in question
    q_deadline = None
    for pat in [
        r"report by\s+([A-Za-z]+\s+\d{1,2}(?:,?\s*20\d{2})?|20\d{2}-\d{2}-\d{2})",
        r"([A-Za-z]+\s+\d{1,2}(?:,?\s*20\d{2})?|20\d{2}-\d{2}-\d{2})\s+result deadline",
        r"result(?:s)? by\s+([A-Za-z]+\s+\d{1,2}(?:,?\s*20\d{2})?|20\d{2}-\d{2}-\d{2})",
    ]:
        m_dl = re.search(pat, question, flags=re.IGNORECASE)
        if m_dl:
            q_deadline = _parse_date_with_year(m_dl.group(1), default_yr)
            break

    if m_slot and m_need and m_rate and m_rev and q_deadline:
        start_dt = _parse_date_with_year(m_slot.group(1), default_yr)
        needed = int(m_need.group(1))
        avail = int(m_avail.group(1)) if m_avail else needed
        per_day = int(m_rate.group(1))
        rev_raw = m_rev.group(1).lower()
        review_days = word_to_int.get(rev_raw, int(rev_raw) if rev_raw.isdigit() else 2)
        if start_dt and per_day > 0:
            if avail < needed:
                fits_deadline = False
            else:
                delivery_days = math.ceil(needed / per_day)
                result_dt = start_dt + timedelta(days=delivery_days + review_days)
                fits_deadline = result_dt <= q_deadline

    return {
        "estimated_cost_usd": estimated_cost,
        "fits_deadline": fits_deadline,
    }


def _extract_signed_contribution(reason: str | None) -> float | None:
    if not reason:
        return None
    m = re.search(r"Contribution is \$(\d+(?:\.\d+)?)\s+per qualifying", reason, flags=re.IGNORECASE)
    if m:
        return float(m.group(1))
    return None


def _needs_proposed_test(question: str) -> bool:
    ql = question.lower()
    if re.search(r"\b(propose|draft a controlled|sketch the two-arm|follow-up|experiment|testable sentence|justify switching)\b", ql):
        return True
    if re.search(r"\b(opening-shot test|opening edit|test next|future test|delivery-message test|creative test|copy test|a/b test)\b", ql):
        return True
    ql_clean = re.sub(r"test[\s_-]*checkout", "", ql)
    if re.search(r"(?<!stress-)\btest\b", ql_clean) and any(w in ql_clean for w in ("arm", "opening", "cut", "edit", "compare", "price", "quote", "deadline", "settle")):
        return True
    return False


def _needs_creative_rec(question: str, has_video_segs: bool) -> bool:
    ql = question.lower()
    if re.search(r"\b(propose|recommend|suggest|draft|sketch|edit|borrow|new creative|opening-shot|opening edit|testable sentence|designer)\b", ql):
        return True
    if has_video_segs and _needs_proposed_test(question):
        return True
    return False


def build_deterministic_plan(
    req: dict[str, Any],
    toolbox: DatasetToolbox,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Retrieve all relevant evidence via Toolbox and compute an exact constraint-valid plan."""
    case_id = req["case_id"]
    campaign_id = req["campaign_id"]
    as_of = req["as_of"]
    question = req["question"]
    ql = question.lower()
    budget = float(req["budget_usd"])
    objective = req["objective"]
    success_event = req["success_event"]
    sec_metric = req["secondary_metric"]
    sec_op = req["secondary_operator"]
    sec_lim = float(req["secondary_limit_pct"])
    ov = float(req["outcome_value_usd"]) if req.get("outcome_value_usd") not in (None, "") else None
    ic = float(req["incentive_cost_usd"]) if req.get("incentive_cost_usd") not in (None, "") else 0.0

    trace_steps: list[dict[str, Any]] = []

    brief = toolbox.get_campaign_brief(campaign_id)
    trace_steps.append({"turn": 0, "tool": "get_campaign_brief", "args": {"campaign_id": campaign_id}, "result_preview": str(brief)[:500]})

    ev = toolbox.get_case_evidence(
        case_id=case_id,
        campaign_id=campaign_id,
        as_of=as_of,
        objective=objective,
        success_event=success_event,
        secondary_metric=sec_metric,
        secondary_operator=sec_op,
        secondary_limit_pct=sec_lim,
        outcome_value_usd=ov,
        incentive_cost_usd=ic,
    )
    trace_steps.append({"turn": 0, "tool": "get_case_evidence", "args": {"case_id": case_id}, "result_preview": f"scopes={len(ev['scopes'])}, ab_tests={len(ev['ab_tests'])}, video_segs={len(ev['video_segment_metrics'])}"})

    # Peer / explicit delivery lookup if mentioned
    peer_info: dict[str, Any] | None = None
    m_del = re.search(r"\b(delivery_\d+)\b", question)
    if m_del:
        did = m_del.group(1)
        peer_info = toolbox.get_delivery_details(did, as_of)
        trace_steps.append({"turn": 1, "tool": "get_delivery_details", "args": {"delivery_id": did}, "result_preview": str(peer_info)[:500]})
    elif "peer" in ql or any(a.get("ad_source") == "peer" for a in ev["ads_catalog"]):
        if "peer" in ql or "borrow" in ql:
            peer_info = toolbox.search_peer_deliveries(campaign_id, as_of)
            trace_steps.append({"turn": 1, "tool": "search_peer_deliveries", "args": {"campaign_id": campaign_id}, "result_preview": str(peer_info)[:500]})

    # Parse question-specific constraints
    min_outcomes_req = 0
    m_min = re.search(r"at least\s+(\d+)\s+confirmed\s+outcomes?", ql)
    if m_min:
        min_outcomes_req = int(m_min.group(1))

    is_single_block_mode = (
        "no partial block" in ql
        or "book at most one complete block" in ql
        or "full-budget alternatives" in ql
        or "at most one" in ql and ("block" in ql or "reservation" in ql)
    )

    ads_by_id = {a["ad_id"]: a for a in ev["ads_catalog"]}
    decision_metrics: list[dict[str, Any]] = []
    evidence_refs: list[dict[str, str]] = [
        {
            "source_id": case_id,
            "detail": f"Budget ${budget:g}, objective {objective}, secondary {sec_metric} {sec_op} {sec_lim}%, as_of {as_of}.",
        }
    ]
    seen_refs: set[str] = {case_id}

    def add_ref(sid: str, detail: str) -> None:
        if sid and sid not in seen_refs:
            seen_refs.add(sid)
            evidence_refs.append({"source_id": sid, "detail": detail})

    candidates: list[dict[str, Any]] = []
    all_limit_reasons: list[str] = []

    for s_entry in ev["scopes"]:
        scope = s_entry["scope"]
        sid = scope["scope_id"]
        is_elig = bool(scope.get("eligible"))
        scope_cap = float(scope["max_spend_usd"]) if scope.get("max_spend_usd") is not None else budget

        if is_elig:
            add_ref(sid, f"Eligible {scope.get('region') or scope.get('country')} scope; max_spend_usd=${scope_cap:g}.")

        for ad_entry in s_entry["ads"]:
            aid = ad_entry["ad_variant_id"]
            prim = dict(ad_entry["primary_metric"])
            sec = dict(ad_entry["secondary_metric"])
            spend = float(ad_entry["spend_usd"])
            outcomes = ad_entry["qualifying_outcomes"]
            eff_cap = ad_entry["effective_max_spend_usd"]
            active_lim = ad_entry["active_ad_limit"]

            if active_lim:
                all_limit_reasons.append(active_lim.get("reason") or "")
                add_ref(active_lim["limit_id"], f"Limit for {aid} in {sid}: max_spend=${active_lim['max_spend_usd']}; {active_lim.get('reason','')[:120]}")

            # Check signed contribution in ad_limit reason for net_value
            signed_ov = _extract_signed_contribution(active_lim.get("reason") if active_lim else None)
            effective_ov = signed_ov if signed_ov is not None else ov

            # Block projection mode if requested
            projected_outcomes = None
            projected_net_val = None
            if is_single_block_mode and eff_cap and spend > 0 and outcomes is not None:
                projected_outcomes = math.floor((eff_cap / spend) * outcomes)
                if objective == "max_confirmed_outcomes":
                    prim = {
                        "name": objective,
                        "value": projected_outcomes,
                        "unit": "count",
                        "status": "projected",
                    }
                elif objective == "net_value" and effective_ov is not None:
                    projected_net_val = round(projected_outcomes * (effective_ov - ic) - eff_cap, 2)
                    prim = {
                        "name": objective,
                        "value": projected_net_val,
                        "unit": "USD",
                        "status": "projected",
                    }
            elif objective == "net_value" and outcomes is not None and effective_ov is not None:
                nv = round(outcomes * (effective_ov - ic) - spend, 2)
                prim = {"name": "net_value", "value": nv, "unit": "USD", "status": prim["status"]}

            # Record decision_metrics for eligible scopes (or any scope if no eligible scopes exist)
            if is_elig:
                dm_sec = {
                    "name": sec["name"],
                    "value": sec["value"],
                    "unit": sec["unit"],
                    "status": sec["status"],
                    "operator": sec["operator"],
                    "limit": sec["limit"],
                    "meets_limit": sec["meets_limit"],
                }
                if sec["numerator"] is not None:
                    dm_sec["numerator"] = sec["numerator"]
                if sec["denominator"] is not None:
                    dm_sec["denominator"] = sec["denominator"]
                if sec.get("expected_settles_on"):
                    dm_sec["expected_settles_on"] = sec["expected_settles_on"]

                dm_prim = {
                    "name": prim["name"],
                    "value": prim["value"],
                    "unit": prim["unit"],
                    "status": prim["status"],
                }
                decision_metrics.append(
                    {
                        "ad_variant_id": aid,
                        "scope": {"scope_id": sid},
                        "spend_usd": spend,
                        "qualifying_outcomes": outcomes,
                        "primary": dm_prim,
                        "secondary": dm_sec,
                    }
                )

            for d_item in ad_entry["deliveries"]:
                d = d_item["delivery"]
                add_ref(d["delivery_id"], f"{aid} in {scope.get('region')} on {d['delivery_date']}: ${d['spend_usd']} spend, {d['clicks']} clicks.")
                if d_item["qualifying_outcome"]:
                    oc = d_item["qualifying_outcome"]
                    add_ref(oc["report_id"], f"Outcome {oc['event']}={oc['count']} ({oc['status']}).")
                if d_item["secondary_report"]:
                    sr = d_item["secondary_report"]
                    add_ref(sr["report_id"], f"Secondary {sr['metric']}: {sr['numerator']}/{sr['denominator']} ({sr['status']}).")

            # Candidate eligibility for allocation
            can_fund = (
                is_elig
                and eff_cap is not None
                and eff_cap > 0
                and sec["status"] == "confirmed"
                and sec["meets_limit"] is True
                and (outcomes is not None)
                and (outcomes >= min_outcomes_req)
                and (spend > 0)
            )
            if not is_single_block_mode:
                can_fund = can_fund and (prim["status"] == "confirmed") and (prim["value"] is not None)
            else:
                can_fund = can_fund and (eff_cap <= budget + 1e-6)
                if objective == "net_value":
                    can_fund = can_fund and (projected_net_val is not None) and (projected_net_val > 0)

            if can_fund:
                # Efficiency score (higher is better)
                if is_single_block_mode:
                    score = float(projected_net_val if objective == "net_value" else (projected_outcomes or 0))
                elif objective == "cost_per_outcome":
                    cpo = float(prim["value"])
                    score = (1.0 / cpo) if cpo > 0 else 1e9
                elif objective == "max_confirmed_outcomes":
                    # Outcomes per dollar spent historically
                    score = float(outcomes) / spend if spend > 0 else 0.0
                elif objective == "net_value":
                    # Net contribution per dollar spent
                    score = float(prim["value"]) / spend if spend > 0 else 0.0
                else:
                    score = 0.0

                candidates.append(
                    {
                        "scope_id": sid,
                        "region": scope.get("region"),
                        "ad_variant_id": aid,
                        "eff_cap": float(eff_cap),
                        "scope_cap": scope_cap,
                        "score": score,
                        "primary_val": prim["value"],
                        "outcomes": outcomes,
                        "spend": spend,
                        "projected_outcomes": projected_outcomes,
                        "projected_net_val": projected_net_val,
                    }
                )

    # Sort candidates by efficiency descending, deterministic tie-breakers
    candidates.sort(key=lambda c: (-c["score"], -(c["outcomes"] or 0), c["scope_id"], c["ad_variant_id"]))

    allocations: list[dict[str, Any]] = []
    remaining_budget = budget
    scope_remaining: dict[str, float] = {
        s_entry["scope"]["scope_id"]: float(s_entry["scope"]["max_spend_usd"])
        for s_entry in ev["scopes"]
        if s_entry["scope"].get("eligible") and s_entry["scope"].get("max_spend_usd") is not None
    }

    if is_single_block_mode:
        if candidates:
            best = candidates[0]
            amt = best["eff_cap"]
            if amt <= remaining_budget + 1e-6:
                amt_clean = int(amt) if float(amt).is_integer() else round(amt, 2)
                allocations.append(
                    {
                        "ad_variant_id": best["ad_variant_id"],
                        "scope": {"scope_id": best["scope_id"]},
                        "allocation_usd": amt_clean,
                    }
                )
                remaining_budget = round(remaining_budget - amt, 2)
    else:
        for cand in candidates:
            if remaining_budget <= 1e-6:
                break
            sid = cand["scope_id"]
            s_rem = scope_remaining.get(sid, remaining_budget)
            amt = min(remaining_budget, s_rem, cand["eff_cap"])
            if amt > 1e-6:
                amt_clean = int(amt) if float(amt).is_integer() else round(amt, 2)
                allocations.append(
                    {
                        "ad_variant_id": cand["ad_variant_id"],
                        "scope": {"scope_id": sid},
                        "allocation_usd": amt_clean,
                    }
                )
                remaining_budget = round(remaining_budget - amt, 2)
                scope_remaining[sid] = round(s_rem - amt, 2)

    unallocated = int(remaining_budget) if float(remaining_budget).is_integer() else round(remaining_budget, 2)

    # Analyze completed A/B tests
    comparisons: list[dict[str, Any]] = []
    for t in ev["ab_tests"]:
        cid_ab = t["comparison_id"]
        add_ref(cid_ab, f"Completed A/B comparison with {len(t['arms'])} arms.")
        arms_ids = []
        arm_summaries = []
        varied_set = []
        held_fixed_set = []
        for arm in t["arms"]:
            arms_ids.append(arm["arm_id"])
            dd = arm["delivery_details"]
            d = dd.get("delivery", {})
            oc = dd.get("outcomes", {}).get("qualifying_outcome_report") or {}
            sc = dd.get("secondary") or {}
            sp = d.get("spend_usd")
            cnt = oc.get("count")
            cpo = round(sp / cnt, 2) if (sp is not None and cnt) else None
            sec_str = f"{sc.get('value_pct')}%" if sc.get("value_pct") is not None else sc.get("status")
            arm_summaries.append(
                f"{arm['arm_id']} ({d.get('ad_id')}): spend ${sp}, outcomes {cnt}, CPO ${cpo}, {sec_metric} {sec_str}"
            )
            if arm.get("changed_element"):
                varied_set.append(arm["changed_element"])
            if arm.get("held_fixed"):
                held_fixed_set.append(arm["held_fixed"])

        comparisons.append(
            {
                "status": "analyzed",
                "comparison_id": cid_ab,
                "arms": list(dict.fromkeys(arms_ids)),
                "varied": [varied_set[-1]] if varied_set else ["creative variant"],
                "held_fixed": [held_fixed_set[0]] if held_fixed_set else ["audience", "placement"],
                "finding": "; ".join(arm_summaries),
            }
        )

    # Creative recommendations & video segment inspection
    creative_recs: list[dict[str, Any]] = []
    has_video_segs = len(ev["video_segment_metrics"]) > 0
    if has_video_segs:
        # Find highest CTA-per-100-starts segment after the opening segment
        segs = sorted(ev["video_segment_metrics"], key=lambda x: x["segment_start_ms"])
        best_seg = max(segs, key=lambda x: (x.get("cta_clicks_per_100_starts") or -1.0))
        add_ref(
            best_seg["segment_report_id"],
            f"Segment {best_seg['timestamp_range']} had {best_seg['cta_clicks']} CTA clicks / {best_seg['playbacks_at_start']} starts ({best_seg['cta_clicks_per_100_starts']} per 100).",
        )
        if _needs_creative_rec(question, has_video_segs):
            # Inspect frames locally or via vision if available
            try:
                vis = toolbox.inspect_creative_media(
                    best_seg["ad_id"],
                    case_id=case_id,
                    timestamp_range_ms=[best_seg["segment_start_ms"], best_seg["segment_end_ms"]],
                    focus_question="Describe what appears in this segment.",
                )
                trace_steps.append({"turn": 1, "tool": "inspect_creative_media", "args": {"ad_id": best_seg["ad_id"]}, "result_preview": str(vis)[:300]})
            except Exception:
                pass
            creative_recs.append(
                {
                    "ad_variant_id": best_seg["ad_id"],
                    "element": "video opening",
                    "reference": best_seg["timestamp_range"],
                    "proposed_change": f"Move the {best_seg['timestamp_range']} scene to the opening of the cut while keeping copy and CTA fixed.",
                    "reason": f"Segment {best_seg['timestamp_range']} achieved {best_seg['cta_clicks_per_100_starts']} CTA clicks per 100 starts ({best_seg['cta_clicks']} of {best_seg['playbacks_at_start']}).",
                    "source_id": best_seg["segment_report_id"],
                }
            )
    elif _needs_creative_rec(question, False):
        # Pick funded ad or first campaign ad
        target_aid = allocations[0]["ad_variant_id"] if allocations else (
            next((a["ad_id"] for a in ev["ads_catalog"] if a.get("ad_source") == "campaign"), None)
        )
        ad_obj = ads_by_id.get(target_aid, {}) if target_aid else {}
        if target_aid:
            add_ref(target_aid, f"Ad copy: {ad_obj.get('ad_copy','')[:100]}")
            creative_recs.append(
                {
                    "ad_variant_id": target_aid,
                    "element": "primary copy / visual framing",
                    "reference": ad_obj.get("ad_copy") or ad_obj.get("media_path") or target_aid,
                    "proposed_change": "Test a single isolated change in copy or visual framing aligned with eligible campaign criteria while holding audience, placement, and CTA fixed.",
                    "reason": "Isolates one creative variable against the primary objective and secondary guardrail.",
                    "source_id": target_aid,
                }
            )

    if _needs_proposed_test(question):
        test_specs = _extract_test_specs(question, all_limit_reasons, as_of)
        prop: dict[str, Any] = {
            "status": "proposed",
            "comparison_id": None,
            "arms": ["Current control creative", "Single-variable treatment creative"],
            "varied": [creative_recs[0]["element"] if creative_recs else "isolated creative element"],
            "held_fixed": ["eligible audience", "placement", "CTA", "offer", "equal arm spend"],
            "decision_rule": f"Switch to treatment if {objective} improves and {sec_metric} stays {sec_op} {sec_lim}% after both arms settle.",
        }
        if test_specs["estimated_cost_usd"] is not None:
            est = test_specs["estimated_cost_usd"]
            prop["estimated_cost_usd"] = est
            prop["available_for_test_usd"] = unallocated
            prop["fits_budget"] = bool(unallocated >= est)
        if test_specs["fits_deadline"] is not None:
            prop["fits_deadline"] = test_specs["fits_deadline"]
        comparisons.append(prop)

    # Default rich evidence-grounded rationale
    parts: list[str] = []
    if allocations:
        alloc_txt = ", ".join(f"{a['ad_variant_id']} in {a['scope']['scope_id']} (${a['allocation_usd']})" for a in allocations)
        parts.append(f"Allocate {alloc_txt} (${unallocated} unallocated from ${budget:g}) using eligible placements passing {sec_metric} {sec_op} {sec_lim}% by {as_of}.")
    else:
        parts.append(f"Hold the full ${budget:g} unallocated at {as_of} because no eligible placement meets both confirmed outcome criteria and {sec_metric} {sec_op} {sec_lim}% within active caps.")

    # Mention notable failing or pending ads in eligible scopes
    excluded_notes: list[str] = []
    for dm in decision_metrics:
        aid = dm["ad_variant_id"]
        sid = dm["scope"]["scope_id"]
        if any(a["ad_variant_id"] == aid and a["scope"]["scope_id"] == sid for a in allocations):
            continue
        sec_d = dm["secondary"]
        prim_d = dm["primary"]
        if sec_d["status"] == "pending" or prim_d["status"] == "pending":
            settle = sec_d.get("expected_settles_on") or prim_d.get("expected_settles_on")
            s_note = f" (settles {settle})" if settle else ""
            excluded_notes.append(f"{aid} ({sid}) is pending at cutoff{s_note}")
        elif sec_d["meets_limit"] is False:
            excluded_notes.append(f"{aid} ({sid}) fails guardrail at {sec_d['value']}%")
    if excluded_notes:
        parts.append("Excluded: " + "; ".join(excluded_notes[:3]) + ".")

    for cmp in comparisons:
        if cmp["status"] == "analyzed":
            parts.append(f"Test {cmp['comparison_id']}: {cmp['finding']}.")
        elif cmp["status"] == "proposed":
            feas = []
            if "fits_budget" in cmp:
                feas.append(f"cost ${cmp['estimated_cost_usd']} vs ${cmp['available_for_test_usd']} available ({'fits budget' if cmp['fits_budget'] else 'exceeds budget'})")
            if "fits_deadline" in cmp:
                feas.append("meets result deadline" if cmp["fits_deadline"] else "misses result deadline")
            if feas:
                parts.append("Proposed test " + ", ".join(feas) + ".")

    if creative_recs:
        cr = creative_recs[0]
        parts.append(f"Creative edit on {cr.get('ad_variant_id') or 'new ad'} ({cr['element']}): {cr['proposed_change']}")

    rationale = " ".join(parts)

    plan = {
        "case_id": case_id,
        "allocations_json": allocations,
        "unallocated_budget_usd": unallocated,
        "decision_metrics_json": decision_metrics,
        "creative_recommendations_json": creative_recs,
        "comparisons_json": comparisons,
        "evidence_refs_json": evidence_refs,
        "rationale": rationale,
    }
    return plan, trace_steps

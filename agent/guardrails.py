"""Deterministic output checks; invalid plans fail closed to zero spend."""
import json
from typing import Any
from .schema import Plan
from .thresholds import resolve_thresholds, eligible_value
from .tools import query_performance
from . import data_access

def validate(plan: Plan, request: dict[str,str], scopes: list[dict[str,Any]], known_ads: set[str], trace_sources: set[str] | None = None, constraints: Any = None) -> list[str]:
    errors=[]; budget=float(request["budget_usd"]); total=0.0; scope_map={s["scope_id"]:s for s in scopes}; seen_placements=set(); scope_totals={}; ad_scope_totals={}; ad_totals={}; thresholds=resolve_thresholds(constraints)
    allowed_sources=data_access.known_source_ids()
    for ref in plan.evidence_refs_json:
        if ref.get("source_id") not in allowed_sources: errors.append(f"unknown evidence source {ref.get('source_id')}")
        elif trace_sources is not None and ref.get("source_id") not in trace_sources: errors.append(f"evidence source not present in retrieved tool results: {ref.get('source_id')}")
    all_limits=data_access.rows("ad_limits.sqlite","ad_limits")
    def active_limits(ad_id,scope_id=None):
        rows=[x for x in all_limits if x.get("ad_id")==ad_id and (scope_id is None or x.get("scope_id") in (None,"",scope_id)) and x.get("effective_on") and x["effective_on"]<=request["as_of"] and x.get("reported_on") and x["reported_on"]<=request["as_of"]]
        latest={}
        for row in rows:
            key=row.get("scope_id") or ""
            if key not in latest or (row["reported_on"],row["effective_on"])>(latest[key]["reported_on"],latest[key]["effective_on"]): latest[key]=row
        return list(latest.values())
    for a in plan.allocations_json:
        ad=a.get("ad_variant_id"); scope=(a.get("scope") or {}).get("scope_id"); amount=a.get("allocation_usd")
        pair=(ad,scope)
        if pair in seen_placements: errors.append(f"duplicate_placement: {ad}/{scope}")
        seen_placements.add(pair)
        try: amount=float(amount)
        except (TypeError,ValueError): errors.append("allocation amount is not numeric"); continue
        if amount < 0: errors.append("negative allocation")
        if ad not in known_ads: errors.append(f"unknown ad {ad}")
        s=scope_map.get(scope)
        if not s: errors.append(f"unknown_placement: scope {scope} is not in this case")
        elif not eligible_value(s.get("eligible")): errors.append(f"ineligible_placement: scope {scope} is marked ineligible")
        if s: scope_totals[scope]=scope_totals.get(scope,0.0)+amount
        if ad and scope:
            ad_scope_totals[(ad,scope)]=ad_scope_totals.get((ad,scope),0.0)+amount
            ad_totals[ad]=ad_totals.get(ad,0.0)+amount
        if scope and ad:
            limits=active_limits(ad,scope)
            if any(x.get("remaining_capacity") is not None and int(x["remaining_capacity"])<=0 for x in limits): errors.append(f"ad has no remaining fulfillment capacity for {ad}/{scope}")
        if s and ad in known_ads:
            metric=request["secondary_metric"]; operator=request.get("secondary_operator","<=")
            if operator not in ("<=",">="): errors.append(f"unsupported secondary operator: {operator}")
            groups=query_performance(request["case_id"],request["as_of"],{"ad_id":ad,"scope_id":scope}).get("groups",[])
            group=groups[0] if groups else None
            if not group or group["outcomes"].get(request["success_event"],0) < thresholds.min_confirmed_outcomes:
                errors.append(f"unsupported or low-volume qualifying evidence for {ad}/{scope}")
            elif thresholds.min_impressions is not None and int(group.get("impressions") or 0)<thresholds.min_impressions:
                errors.append(f"insufficient settled impressions for {ad}/{scope}")
            elif thresholds.min_spend_per_arm_usd is not None and float(group.get("spend_usd") or 0)<thresholds.min_spend_per_arm_usd:
                errors.append(f"insufficient settled spend for {ad}/{scope}")
            else:
                sec=group.get("secondary_metrics",{}).get(metric)
                if metric in group.get("pending_secondary_metrics",[]): errors.append(f"secondary metric is still pending for {ad}/{scope}")
                elif not sec or sec.get("rate_pct") is None: errors.append(f"secondary metric is unavailable for {ad}/{scope}")
                elif operator in ("<=",">="):
                    rate=float(sec["rate_pct"]); limit_pct=float(request["secondary_limit_pct"])
                    passed=(rate<=limit_pct) if operator=="<=" else rate>=limit_pct
                    if not passed: errors.append(f"secondary limit not met for {ad}/{scope}")
                detail=next((m for m in plan.decision_metrics_json if m.get("ad_variant_id")==ad and (m.get("scope") or {}).get("scope_id")==scope),None)
                if detail:
                    reported=detail.get("secondary",{}).get("value")
                    if reported is not None and sec and sec.get("rate_pct") is not None and abs(float(reported)-float(sec["rate_pct"]))>0.02: errors.append(f"secondary value does not match raw report counts for {ad}/{scope}")
        total += amount
    for scope, amount in scope_totals.items():
        s=scope_map.get(scope)
        if s and s.get("max_spend_usd") is not None and amount>float(s["max_spend_usd"])+0.005: errors.append(f"cumulative scope cap exceeded for {scope}")
    for (ad,scope),amount in ad_scope_totals.items():
        matching=active_limits(ad,scope)
        matching=[x for x in matching if x.get("scope_id")==scope]
        if matching:
            latest=max(matching,key=lambda x:(x["reported_on"],x["effective_on"]))
            if latest.get("max_spend_usd") is not None and amount>float(latest["max_spend_usd"])+0.005: errors.append(f"cumulative ad spend limit exceeded for {ad}/{scope}")
    for ad,amount in ad_totals.items():
        matching=[x for x in active_limits(ad) if x.get("scope_id") in (None,"")]
        if matching:
            latest=max(matching,key=lambda x:(x["reported_on"],x["effective_on"]))
            if latest.get("max_spend_usd") is not None and amount>float(latest["max_spend_usd"])+0.005: errors.append(f"campaign-wide ad spend limit exceeded for {ad}")
    if total > budget+0.005: errors.append("budget exceeded")
    if thresholds.testing_allowance_usd is not None and total>thresholds.testing_allowance_usd+0.005: errors.append("testing allowance exceeded")
    if abs((budget-total)-plan.unallocated_budget_usd)>0.02: errors.append("unallocated budget does not reconcile")
    for m in plan.decision_metrics_json:
        sec=m.get("secondary",{}); val=sec.get("value"); lim=sec.get("limit"); op=sec.get("operator")
        if any(a.get("ad_variant_id")==m.get("ad_variant_id") and (a.get("scope") or {}).get("scope_id")==((m.get("scope") or {}).get("scope_id")) for a in plan.allocations_json) and op not in ("<=",">="): errors.append(f"unsupported secondary operator: {op}")
        failed=(op=="<=" and val is not None and lim is not None and float(val)>float(lim)+1e-9) or (op==">=" and val is not None and lim is not None and float(val)<float(lim)-1e-9)
        if failed:
            if any(a.get("ad_variant_id")==m.get("ad_variant_id") and (a.get("scope") or {}).get("scope_id")==((m.get("scope") or {}).get("scope_id")) for a in plan.allocations_json): errors.append("funded placement violates secondary limit")
    return errors

def conservative(request: dict[str,str], reason: str) -> Plan:
    budget=float(request["budget_usd"])
    return Plan(case_id=request["case_id"],allocations_json=[],unallocated_budget_usd=budget,decision_metrics_json=[],creative_recommendations_json=[],comparisons_json=[],evidence_refs_json=[],rationale=f"No allocation: {reason}. All budget remains unallocated pending verified evidence.")

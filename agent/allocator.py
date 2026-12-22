"""Deterministic, data-backed candidate ranking and budget allocation."""
from . import data_access,tools
from .thresholds import resolve_thresholds, eligible_value

def propose_allocation(request, constraints=None, placement_filter=None):
    cid=request["case_id"]; budget=float(request["budget_usd"]); as_of=request["as_of"]
    scopes=data_access.rows("case_scopes.sqlite","case_scopes",{"case_id":cid})
    ads=[a for a in data_access.rows("ads.sqlite","ads") if a.get("campaign_id")==request["campaign_id"] and a.get("ad_source")=="campaign"]
    limits=data_access.rows("ad_limits.sqlite","ad_limits")
    thresholds=resolve_thresholds(constraints); min_n=thresholds.min_confirmed_outcomes
    net_value_raw=request.get("outcome_value_usd")
    try: net_unit_value=float(net_value_raw) if net_value_raw not in (None,"") else None
    except (TypeError,ValueError): net_unit_value=None
    try: incentive_unit_cost=float(request.get("incentive_cost_usd") or 0)
    except (TypeError,ValueError): incentive_unit_cost=0.0
    placement_filter=set(placement_filter) if placement_filter is not None else None
    scope_left={s["scope_id"]:(float(s["max_spend_usd"]) if s.get("max_spend_usd") is not None else budget) for s in scopes}
    rows=[]; excluded=[]
    performance=tools.query_performance(cid,as_of)
    if performance.get("error"):
        performance_error=performance["error"].get("message","unknown query error")
        group_map={}
    else:
        group_map={(g.get("group",{}).get("ad_id"),g.get("group",{}).get("scope_id")):g for g in performance.get("groups",[])}
    for s in scopes:
        for ad in ads:
            if performance.get("error"):
                excluded.append({"ad_id":ad["ad_id"],"scope_id":s["scope_id"],"reason":"performance_query_error","detail":performance_error}); continue
            g=group_map.get((ad["ad_id"],s["scope_id"])); n=(g or {}).get("outcomes",{}).get(request["success_event"],0); sec=(g or {}).get("secondary_metrics",{}).get(request["secondary_metric"])
            reason=None
            if not eligible_value(s.get("eligible")): reason="ineligible_scope"
            elif request.get("secondary_operator") not in ("<=",">="): reason="unsupported_secondary_operator"
            elif g and n<min_n and request["success_event"] in g.get("pending_outcome_events",[]): reason="outcome_window_incomplete"
            elif not g or n<min_n: reason="insufficient_settled_outcomes"
            elif thresholds.min_impressions is not None and int(g.get("impressions") or 0)<thresholds.min_impressions: reason="insufficient_settled_impressions"
            elif thresholds.min_spend_per_arm_usd is not None and float(g.get("spend_usd") or 0)<thresholds.min_spend_per_arm_usd: reason="insufficient_settled_spend"
            elif request["secondary_metric"] in g.get("pending_secondary_metrics",[]): reason="secondary_window_incomplete"
            elif not sec or sec.get("rate_pct") is None: reason="secondary_unavailable_or_pending"
            elif not (sec["rate_pct"]<=float(request["secondary_limit_pct"]) if request["secondary_operator"]=="<=" else sec["rate_pct"]>=float(request["secondary_limit_pct"])): reason="secondary_limit_failed"
            elif request["objective"]=="net_value" and net_unit_value is None: reason="net_value_unavailable"
            elif request["objective"]=="net_value" and (net_unit_value-incentive_unit_cost)*n-float(g["spend_usd"])<=0: reason="negative_net_contribution"
            elif scope_left[s["scope_id"]]<=0: reason="scope_cap_zero"
            active=[x for x in limits if x.get("ad_id")==ad["ad_id"] and x.get("scope_id") in (None,"",s["scope_id"]) and x.get("effective_on") and x["effective_on"]<=as_of and x.get("reported_on") and x["reported_on"]<=as_of]
            by_scope={}
            for approval_row in active:
                scope_key=approval_row.get("scope_id") or ""
                if scope_key not in by_scope or (approval_row["reported_on"],approval_row["effective_on"])>(by_scope[scope_key]["reported_on"],by_scope[scope_key]["effective_on"]): by_scope[scope_key]=approval_row
            approvals=list(by_scope.values())
            if not reason and any(x.get("remaining_capacity") is not None and int(x["remaining_capacity"])<=0 for x in approvals): reason="approval_capacity_exhausted"
            if reason: excluded.append({"ad_id":ad["ad_id"],"scope_id":s["scope_id"],"reason":reason}); continue
            spend=float(g["spend_usd"])
            if request["objective"]=="cost_per_outcome": score=-(spend/n)
            elif request["objective"]=="max_confirmed_outcomes": score=float(n)
            else:
                net=(net_unit_value-incentive_unit_cost)*n-spend
                score=net/spend if spend else net
            if placement_filter is not None and (ad["ad_id"],s["scope_id"]) not in placement_filter:
                excluded.append({"ad_id":ad["ad_id"],"scope_id":s["scope_id"],"reason":"omitted_by_validated_deviation"}); continue
            rows.append((score,ad["ad_id"],s["scope_id"],approvals))
    rows.sort(key=lambda x:(-x[0],x[1],x[2]))
    ranked_candidates=[]
    for score,ad,sid,approvals in rows:
        group=group_map.get((ad,sid)) or {}
        ranked_candidates.append({"ad_id":ad,"scope_id":sid,"objective_score":round(score,6),"objective":request["objective"],"spend_usd":round(float(group.get("spend_usd") or 0),2),"outcomes":int(group.get("outcomes",{}).get(request["success_event"],0)),"secondary":group.get("secondary_metrics",{}).get(request["secondary_metric"]),"scope_cap_usd":next((s.get("max_spend_usd") for s in scopes if s.get("scope_id")==sid),None),"approval_caps_usd":[x.get("max_spend_usd") for x in approvals if x.get("max_spend_usd") is not None],"approval_capacity_units":[x.get("remaining_capacity") for x in approvals if x.get("remaining_capacity") is not None]})
    allocations=[]; remaining=min(budget,thresholds.testing_allowance_usd) if thresholds.testing_allowance_usd is not None else budget; used={k:0.0 for k in scope_left}; used_ad_scope={}; used_ad_campaign={}
    for score,ad,sid,approvals in rows:
        cap=scope_left[sid]-used[sid]
        scope_approvals=[x for x in approvals if x.get("scope_id") not in (None,"")]
        campaign_approvals=[x for x in approvals if x.get("scope_id") in (None,"")]
        scope_ad_cap=min((float(x["max_spend_usd"]) for x in scope_approvals if x.get("max_spend_usd") is not None),default=budget)
        campaign_ad_cap=min((float(x["max_spend_usd"]) for x in campaign_approvals if x.get("max_spend_usd") is not None),default=budget)
        amount=min(remaining,cap,scope_ad_cap-used_ad_scope.get((ad,sid),0.0),campaign_ad_cap-used_ad_campaign.get(ad,0.0))
        if amount<=0:
            if remaining<=0 and thresholds.testing_allowance_usd is not None: excluded.append({"ad_id":ad,"scope_id":sid,"reason":"testing_allowance_exhausted"})
            continue
        allocations.append({"ad_variant_id":ad,"scope":{"scope_id":sid},"allocation_usd":round(amount,2)})
        remaining-=amount; used[sid]+=amount; used_ad_scope[(ad,sid)]=used_ad_scope.get((ad,sid),0.0)+amount; used_ad_campaign[ad]=used_ad_campaign.get(ad,0.0)+amount
    allocated=sum(float(x["allocation_usd"]) for x in allocations)
    return {"case_id":cid,"allocations":allocations,"unallocated_budget_usd":round(budget-allocated,2),"ranked_candidates":ranked_candidates,"excluded_candidates":excluded}

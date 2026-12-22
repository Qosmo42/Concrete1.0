"""Deterministic builders for primary/secondary metrics and source citations."""
from . import tools,data_access

def build_decision_metrics(request, allocations=None):
    """Build one metric row per settled performance candidate, funded or not."""
    rows=[]
    groups=tools.query_performance(request["case_id"],request["as_of"]).get("groups",[])
    for g in groups:
        ad=g["group"].get("ad_id"); sid=g["group"].get("scope_id")
        if not ad or not sid: continue
        n=int(g["outcomes"].get(request["success_event"],0)); spend=float(g["spend_usd"])
        objective=request["objective"]
        if objective=="cost_per_outcome": p={"name":objective,"unit":"USD","value":round(spend/n,2) if n else None,"status":"confirmed" if n else "unavailable"}
        elif objective=="max_confirmed_outcomes": p={"name":objective,"unit":"count","value":n if n else None,"status":"confirmed" if n else "unavailable"}
        else:
            raw_value=request.get("outcome_value_usd")
            if raw_value in (None,"") or not n:
                p={"name":"net_value","unit":"USD","value":None,"status":"unavailable"}
            else:
                value=(float(raw_value)-float(request.get("incentive_cost_usd") or 0))*n-spend
                p={"name":"net_value","unit":"USD","value":round(value,2),"status":"confirmed"}
        metric=g.get("secondary_metrics",{}).get(request["secondary_metric"]); pending=request["secondary_metric"] in g.get("pending_secondary_metrics",[])
        rate=round(metric["rate_pct"],2) if metric else None; op=request["secondary_operator"]; limit=float(request["secondary_limit_pct"])
        meets=(rate<=limit if op=="<=" else rate>=limit) if rate is not None else None
        s={"name":request["secondary_metric"],"unit":"percent","value":rate,"status":"confirmed" if metric else "pending" if pending else "unavailable","operator":op,"limit":limit,"meets_limit":meets}
        rows.append({"ad_variant_id":ad,"scope":{"scope_id":sid},"spend_usd":round(spend,2),"qualifying_outcomes":n,"primary":p,"secondary":s})
    return rows

def build_evidence_refs(request, decision_metrics):
    refs=[]; as_of=request["as_of"]; known=data_access.known_source_ids()
    if request["case_id"] in known:
        refs.append({"source_id":request["case_id"],"detail":f"{request['objective']} objective; budget ${float(request['budget_usd']):g}; evidence cutoff {as_of}."})
    # Include excluded placements too: eligibility is a decision fact, not a reason to hide evidence.
    groups=tools.query_performance(request["case_id"],as_of,{"eligible_only":False}).get("groups",[])
    scopes={s["scope_id"]:s for s in data_access.rows("case_scopes.sqlite","case_scopes",{"case_id":request["case_id"]})}
    ads={a["ad_id"]:a for a in data_access.rows("ads.sqlite","ads") if a.get("campaign_id")==request["campaign_id"] and a.get("ad_source")=="campaign"}
    deliveries={d["delivery_id"]:d for d in data_access.rows("delivery_report.sqlite","delivery_report")}
    outcome_rows=data_access.rows("outcome_reports.sqlite","outcome_reports")
    secondary_rows=data_access.rows("secondary_reports.sqlite","secondary_reports")
    limit_rows=data_access.rows("ad_limits.sqlite","ad_limits")
    ab_rows=data_access.rows("ab_tests.sqlite","ab_tests")
    segment_rows=data_access.rows("video_segment_metrics.sqlite","video_segment_metrics")
    def date_label(value):
        try:
            from datetime import date
            return date.fromisoformat(value).strftime("%b %d").replace(" 0"," ")
        except (TypeError,ValueError): return value
    for g in groups:
        ad=g["group"].get("ad_id"); sid=g["group"].get("scope_id")
        if not ad or not sid: continue
        scope=scopes.get(sid,{})
        if ad in ads and ad in known:
            refs.append({"source_id":ad,"detail":f"{ads[ad].get('brand') or 'Campaign'} ad copy, CTA, and linked creative."})
        if sid in known:
            cap=scope.get("max_spend_usd"); cap_text=f"${float(cap):g}" if cap is not None else "not stated"
            eligibility="Eligible" if scope.get("eligible")==1 else "Ineligible"
            refs.append({"source_id":sid,"detail":f"{eligibility} placement in {scope.get('region') or scope.get('country') or sid}. Spend cap {cap_text}."})
        for src in g.get("outcome_source_map",{}).get(request["success_event"],[]):
            refs.append({"source_id":src,"detail":f"{scope.get('region') or 'Scope'} qualifying outcome report for {ad}."})
        pair_delivery_ids=set(g.get("delivery_ids",[]))
        for report in outcome_rows:
            if report.get("delivery_id") in pair_delivery_ids and report.get("event")==request["success_event"] and report.get("report_id") not in g.get("outcome_source_map",{}).get(request["success_event"],[]):
                # Keep pending outcome IDs and expected timing visible without adding them to settled totals.
                expected=report.get("settles_on") if report.get("settles_on") and report["settles_on"]>as_of else report.get("reported_on")
                detail=f"{request['success_event']} outcome report is pending settlement or publication"
                if expected and expected>as_of: detail+=f". Expected {date_label(expected)}."
                else: detail+=" by the as_of cutoff."
                refs.append({"source_id":report["report_id"],"detail":detail})
        sec=g.get("secondary_metrics",{}).get(request["secondary_metric"])
        settled_secondary=set(g.get("secondary_source_map",{}).get(request["secondary_metric"],[]))
        for src in settled_secondary:
            refs.append({"source_id":src,"detail":f"{request['secondary_metric']} was {sec['numerator']} of {sec['denominator']} over {next((r.get('window_days') for r in secondary_rows if r.get('report_id')==src),0)} days."})
        for report in secondary_rows:
            if report.get("delivery_id") not in pair_delivery_ids or report.get("metric")!=request["secondary_metric"] or report.get("report_id") in settled_secondary: continue
            pending=not report.get("reported_on") or report["reported_on"]>as_of or bool(report.get("settles_on") and report["settles_on"]>as_of)
            if pending:
                expected=report.get("settles_on") if report.get("settles_on") and report["settles_on"]>as_of else report.get("reported_on")
                detail=f"{request['secondary_metric']} is pending"+(f". Expected {date_label(expected)}." if expected else ".")
            else:
                detail=f"{request['secondary_metric']} was {report.get('numerator')} of {report.get('denominator')} over {report.get('window_days')} days."
            refs.append({"source_id":report["report_id"],"detail":detail})
        for limit in limit_rows:
            if limit.get("ad_id")!=ad or limit.get("scope_id")!=sid: continue
            if not limit.get("effective_on") or limit["effective_on"]>as_of or not limit.get("reported_on") or limit["reported_on"]>as_of: continue
            cap=limit.get("max_spend_usd"); detail=limit.get("reason") or f"{ad}/{sid} approval cap ${float(cap):g}"
            refs.append({"source_id":limit["limit_id"],"detail":detail})
        for delivery_id in sorted(pair_delivery_ids):
            delivery=deliveries.get(delivery_id,{})
            if delivery_id not in known or not delivery: continue
            date_text=date_label(delivery.get("delivery_date"))
            region=scope.get("region") or scope.get("country") or sid
            refs.append({"source_id":delivery_id,"detail":f"{ad} ran in {region} on {date_text}. ${float(delivery.get('spend_usd') or 0):g} spent, {int(delivery.get('impressions') or 0):,} impressions, {int(delivery.get('clicks') or 0):,} clicks."})
        for report in ab_rows:
            if report.get("delivery_id") in pair_delivery_ids and report.get("reported_on") and report["reported_on"]<=as_of:
                refs.append({"source_id":report["comparison_id"],"detail":f"Completed comparison {report['comparison_id']} arm {report.get('arm_id')} for {ad}."})
        for report in segment_rows:
            if report.get("delivery_id") in pair_delivery_ids and report.get("reported_on") and report["reported_on"]<=as_of:
                refs.append({"source_id":report["segment_report_id"],"detail":f"Video segment evidence from {report.get('segment_start_ms')} to {report.get('segment_end_ms')} ms for {ad}."})
    seen=set(); unique=[]
    for ref in refs:
        key=ref["source_id"]
        if key not in seen and key in data_access.known_source_ids(): seen.add(key); unique.append(ref)
    return unique

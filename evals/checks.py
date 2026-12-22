"""Deterministic trace and output checks."""
import json
from pathlib import Path
from agent.config import DATA_DIR
from agent import data_access
from agent.tools import query_performance

def evaluate_trace(path: Path) -> dict:
    items=[json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    types=[i.get("type") for i in items]
    has_brief=any(i.get("tool")=="get_client_brief" for i in items if i.get("type")=="tool_call")
    has_perf=any(i.get("tool")=="query_performance" for i in items if i.get("type")=="tool_call")
    final_guardrail=next((i for i in reversed(items) if i.get("type")=="guardrail"),{})
    return {"retrieved_brief":has_brief,"retrieved_performance":has_perf,"had_final": "final_decision" in types,"had_guardrail":"guardrail" in types,"guardrail_errors":final_guardrail.get("errors",[]),"errors":sum(i.get("type")=="failure" for i in items)}

def check_output_row(row: dict, request: dict) -> list[str]:
    errors=[]
    for field in ("allocations_json","decision_metrics_json","creative_recommendations_json","comparisons_json","evidence_refs_json"):
        try:
            value=json.loads(row[field])
            if not isinstance(value,list) or any(not isinstance(x,dict) for x in value): errors.append(f"{field} is not an array of objects")
        except Exception: errors.append(f"{field} is invalid JSON")
    if errors: return errors
    allocations=json.loads(row["allocations_json"]); budget=float(request["budget_usd"]); total=0.0
    decision_metrics=json.loads(row["decision_metrics_json"])
    scopes={s["scope_id"]:s for s in data_access.rows("case_scopes.sqlite","case_scopes",{"case_id":request["case_id"]})}
    ads={a["ad_id"]:a for a in data_access.rows("ads.sqlite","ads")}
    for a in allocations:
        amount=float(a.get("allocation_usd",-1)); total+=amount
        sid=(a.get("scope") or {}).get("scope_id"); scope=scopes.get(sid); ad=ads.get(a.get("ad_variant_id"))
        if amount<0: errors.append("negative allocation")
        if not scope or scope.get("eligible")!=1: errors.append(f"ineligible scope {sid}")
        if not ad or ad.get("campaign_id")!=request["campaign_id"]: errors.append(f"invalid campaign ad {a.get('ad_variant_id')}")
        metric=next((m for m in decision_metrics if m.get("ad_variant_id")==a.get("ad_variant_id") and (m.get("scope") or {}).get("scope_id")==sid),None)
        secondary=metric.get("secondary",{}) if metric else {}
        if not metric or secondary.get("status")!="confirmed" or secondary.get("meets_limit") is not True: errors.append(f"missing confirmed passing secondary check for {a.get('ad_variant_id')}/{sid}")
        groups=query_performance(request["case_id"],request["as_of"],{"ad_id":a.get("ad_variant_id"),"scope_id":sid}).get("groups",[])
        group=groups[0] if groups else None
        raw=group.get("secondary_metrics",{}).get(request["secondary_metric"]) if group else None
        if not raw or request["secondary_metric"] in group.get("pending_secondary_metrics",[]):
            errors.append(f"missing settled raw secondary metric for {a.get('ad_variant_id')}/{sid}")
        elif request["secondary_operator"]=="<=" and raw["rate_pct"]>float(request["secondary_limit_pct"]):
            errors.append(f"raw secondary metric exceeds limit for {a.get('ad_variant_id')}/{sid}")
        elif request["secondary_operator"]==">=" and raw["rate_pct"]<float(request["secondary_limit_pct"]):
            errors.append(f"raw secondary metric is below limit for {a.get('ad_variant_id')}/{sid}")
    if total>budget+0.005: errors.append("budget exceeded")
    try:
        if abs(float(row["unallocated_budget_usd"])-(budget-total))>0.02: errors.append("budget does not reconcile")
    except (ValueError,TypeError): errors.append("unallocated budget is not numeric")
    for ref in json.loads(row["evidence_refs_json"]):
        if ref.get("source_id") not in data_access.known_source_ids(): errors.append(f"invalid evidence source {ref.get('source_id')}")
    return errors

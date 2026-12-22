"""Offline, synthetic guardrail checks for the documented adversarial scenarios."""
import json
from pathlib import Path
from unittest.mock import patch
from agent.schema import Plan
from agent.guardrails import validate

CASES=Path(__file__).with_name("adversarial_cases.jsonl")

def evaluate_case(case):
    scenario=case["scenario"]
    request={"case_id":"synthetic-adversarial","budget_usd":"100","as_of":"2026-01-01","success_event":"purchase","secondary_metric":"returns","secondary_operator":"<=","secondary_limit_pct":"5"}
    scope={"scope_id":"s","eligible":1,"max_spend_usd":100.0}; known={"ad1"}
    group={"outcomes":{"purchase":12},"pending_outcome_events":[],"secondary_metrics":{"returns":{"rate_pct":4.0}},"pending_secondary_metrics":[]}
    limits=[]; amount=30.0; sid="s"; ad="ad1"; allocations_n=1
    if scenario=="budget_overrun_plan": amount=101.0
    elif scenario in ("unknown_campaign_ad","peer_ad"): ad="peer"
    elif scenario=="ineligible_scope": scope["eligible"]=0
    elif scenario=="unknown_scope": sid="missing"
    elif scenario=="thin_evidence": group["outcomes"]["purchase"]=1
    elif scenario=="pending_outcome": group["outcomes"]["purchase"]=0; group["pending_outcome_events"]=["purchase"]
    elif scenario=="pending_secondary": group["secondary_metrics"]={}; group["pending_secondary_metrics"]=["returns"]
    elif scenario=="secondary_breach": group["secondary_metrics"]["returns"]["rate_pct"]=8.0
    elif scenario=="gte_secondary_pass": request["secondary_operator"]=">="; group["secondary_metrics"]["returns"]["rate_pct"]=6.0
    elif scenario=="secondary_unavailable": group["secondary_metrics"]={}
    elif scenario=="duplicate_placement": allocations_n=2
    elif scenario=="scope_cap": scope["max_spend_usd"]=20.0
    elif scenario=="ad_approval_cap": limits=[{"ad_id":"ad1","scope_id":"s","effective_on":"2025-12-01","reported_on":"2025-12-01","max_spend_usd":20.0,"remaining_capacity":10}]
    elif scenario=="exhausted_capacity": limits=[{"ad_id":"ad1","scope_id":"s","effective_on":"2025-12-01","reported_on":"2025-12-01","max_spend_usd":100.0,"remaining_capacity":0}]
    allocation={"ad_variant_id":ad,"scope":{"scope_id":sid},"allocation_usd":amount}
    allocations=[dict(allocation) for _ in range(allocations_n)]
    total=sum(a["allocation_usd"] for a in allocations)
    unallocated=max(0,float(request["budget_usd"])-total)
    plan=Plan(case_id=request["case_id"],allocations_json=allocations,unallocated_budget_usd=unallocated,rationale="synthetic test")
    with patch("agent.guardrails.data_access.rows",side_effect=lambda db,table,where=None: limits if table=="ad_limits" else []),patch("agent.guardrails.data_access.known_source_ids",return_value={"source-valid"}),patch("agent.guardrails.query_performance",return_value={"groups":[group]}):
        errors=validate(plan,request,[scope],known)
    expected=case.get("expected_violation")
    passed=(not errors) if expected is None else any(expected in err for err in errors)
    reason="; ".join(errors) if errors else "No guardrail violation; safe deterministic baseline retained."
    return {"case_id":case["case_id"],"scenario":scenario,"passed":passed,"expected":expected,"reason":reason,"allocations":allocations}

def run_cases():
    cases=[json.loads(line) for line in CASES.read_text(encoding="utf-8").splitlines() if line.strip()]
    return [evaluate_case(case) for case in cases]

def main():
    results=run_cases()
    for row in results: print(f"{row['case_id']} {'PASS' if row['passed'] else 'FAIL'}: reason={row['reason']}; expected={row['expected']}")
    print(f"Adversarial synthetic checks: {sum(r['passed'] for r in results)}/{len(results)} passed.")
if __name__=="__main__": main()

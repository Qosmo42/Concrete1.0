import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from agent.guardrails import validate, conservative
from agent.schema import Plan, PlannerJudgement
from pydantic import ValidationError

def test_budget_and_eligibility_are_enforced():
    request = {"case_id": "case-x", "budget_usd": "100", "as_of": "2026-01-01", "success_event": "purchase", "secondary_metric": "return_rate", "secondary_limit_pct": "5"}
    scopes = [{"scope_id": "s", "eligible": 1, "max_spend_usd": 60}]
    plan = Plan(case_id="case-x", allocations_json=[{"ad_variant_id": "a", "scope": {"scope_id": "s"}, "allocation_usd": 70}], unallocated_budget_usd=30, rationale="x")
    errors = validate(plan, request, scopes, {"a"})
    assert any("cap" in error for error in errors)

def test_conservative_plan_leaves_all_budget_unallocated():
    plan = conservative({"case_id": "c", "budget_usd": "25"}, "missing evidence")
    assert plan.allocations_json == []
    assert plan.unallocated_budget_usd == 25

def test_ineligible_placement_has_named_violation():
    req={"case_id":"case-x","budget_usd":"20","as_of":"2026-01-01","success_event":"purchase","secondary_metric":"returns","secondary_limit_pct":"5"}
    plan=Plan(case_id="case-x",allocations_json=[{"ad_variant_id":"a","scope":{"scope_id":"s"},"allocation_usd":10}],unallocated_budget_usd=10,rationale="x")
    assert any(e.startswith("ineligible_placement:") for e in validate(plan,req,[{"scope_id":"s","eligible":0}],{"a"}))

def test_llm_judgement_schema_cannot_supply_allocations_or_metrics():
    assert "allocations_json" not in PlannerJudgement.model_fields
    assert "unallocated_budget_usd" not in PlannerJudgement.model_fields
    assert "decision_metrics_json" not in PlannerJudgement.model_fields
    assert "evidence_refs_json" not in PlannerJudgement.model_fields
    try:
        PlannerJudgement.model_validate({"creative_recommendations_json":[],"comparisons_json":[],"rationale":"baseline","allocations_json":[]})
        assert False,"LLM schema must reject model-owned allocations"
    except ValidationError:
        pass

def test_judgement_merge_preserves_baseline_amounts_and_placements():
    from agent.planner import _merge_judgement
    judgement=PlannerJudgement(creative_recommendations_json=[],comparisons_json=[],rationale="Evidence-based summary.",deviation_reason="Do not change the baseline.")
    baseline={"allocations":[{"ad_variant_id":"a","scope":{"scope_id":"s"},"allocation_usd":17}],"unallocated_budget_usd":3}
    plan=_merge_judgement({"case_id":"c","budget_usd":"20"},baseline,judgement,[{"ad_variant_id":"a","scope":{"scope_id":"s"}}],[{"source_id":"source","detail":"valid"}],{"a"},{},set())
    assert plan.allocations_json==baseline["allocations"]
    assert plan.unallocated_budget_usd==3 and plan.deviation_reason=="Do not change the baseline."

def test_guardrails_use_the_same_explicit_threshold_as_allocator(monkeypatch):
    from agent import guardrails,tools
    req={"case_id":"synthetic","budget_usd":"20","as_of":"2026-01-10","success_event":"purchase","secondary_metric":"returns","secondary_operator":"<=","secondary_limit_pct":"10"}
    plan=Plan(case_id="synthetic",allocations_json=[{"ad_variant_id":"a","scope":{"scope_id":"s"},"allocation_usd":10}],unallocated_budget_usd=10,rationale="x")
    group={"group":{"ad_id":"a","scope_id":"s"},"impressions":200,"outcomes":{"purchase":3},"secondary_metrics":{"returns":{"rate_pct":5}},"pending_secondary_metrics":[]}
    monkeypatch.setattr(guardrails,"query_performance",lambda *a,**k:{"groups":[group]})
    monkeypatch.setattr(guardrails.data_access,"known_source_ids",lambda:set())
    thresholds={"min_confirmed_outcomes":{"value":3,"quote":"at least 3 outcomes","source":"request"}}
    assert guardrails.validate(plan,req,[{"scope_id":"s","eligible":1}],{"a"},constraints=thresholds)==[]

def test_guardrail_reports_unsupported_secondary_operator_explicitly(monkeypatch):
    from agent import guardrails,tools
    req={"case_id":"synthetic","budget_usd":"20","as_of":"2026-01-10","success_event":"purchase","secondary_metric":"returns","secondary_operator":"approximately","secondary_limit_pct":"10"}
    plan=Plan(case_id="synthetic",allocations_json=[{"ad_variant_id":"a","scope":{"scope_id":"s"},"allocation_usd":10}],unallocated_budget_usd=10,rationale="x")
    group={"group":{"ad_id":"a","scope_id":"s"},"impressions":200,"outcomes":{"purchase":10},"secondary_metrics":{"returns":{"rate_pct":5}},"pending_secondary_metrics":[]}
    monkeypatch.setattr(guardrails,"query_performance",lambda *a,**k:{"groups":[group]})
    monkeypatch.setattr(guardrails.data_access,"known_source_ids",lambda:set())
    errors=guardrails.validate(plan,req,[{"scope_id":"s","eligible":1}],{"a"})
    assert any("unsupported secondary operator" in e for e in errors)

def test_guardrail_checks_cumulative_scope_cap_across_ads(monkeypatch):
    from agent import guardrails
    req={"case_id":"synthetic","budget_usd":"20","as_of":"2026-01-10","success_event":"purchase","secondary_metric":"returns","secondary_operator":"<=","secondary_limit_pct":"10"}
    rows=[{"ad_variant_id":ad,"scope":{"scope_id":"s"},"allocation_usd":10} for ad in ("a","b")]
    plan=Plan(case_id="synthetic",allocations_json=rows,unallocated_budget_usd=0,rationale="x")
    group=lambda ad:{"group":{"ad_id":ad,"scope_id":"s"},"impressions":200,"outcomes":{"purchase":10},"secondary_metrics":{"returns":{"rate_pct":5}},"pending_secondary_metrics":[]}
    monkeypatch.setattr(guardrails,"query_performance",lambda cid,cutoff,filters:{"groups":[group(filters["ad_id"])]})
    monkeypatch.setattr(guardrails.data_access,"known_source_ids",lambda:set())
    monkeypatch.setattr(guardrails.data_access,"rows",lambda db,table,where=None:[])
    errors=guardrails.validate(plan,req,[{"scope_id":"s","eligible":"true","max_spend_usd":15}],{"a","b"})
    assert any("cumulative scope cap exceeded" in e for e in errors)

def test_campaign_wide_ad_limit_is_cumulative_and_capacity_is_a_count(monkeypatch):
    from agent import guardrails
    req={"case_id":"synthetic","budget_usd":"30","as_of":"2026-01-10","success_event":"purchase","secondary_metric":"returns","secondary_operator":"<=","secondary_limit_pct":"10"}
    rows=[{"ad_variant_id":"a","scope":{"scope_id":sid},"allocation_usd":10} for sid in ("s1","s2")]
    plan=Plan(case_id="synthetic",allocations_json=rows,unallocated_budget_usd=10,rationale="x")
    group=lambda sid:{"group":{"ad_id":"a","scope_id":sid},"impressions":200,"outcomes":{"purchase":10},"secondary_metrics":{"returns":{"rate_pct":5}},"pending_secondary_metrics":[]}
    limit={"ad_id":"a","scope_id":None,"max_spend_usd":15,"remaining_capacity":2,"effective_on":"2026-01-01","reported_on":"2026-01-01"}
    monkeypatch.setattr(guardrails,"query_performance",lambda cid,cutoff,filters:{"groups":[group(filters["scope_id"])]})
    monkeypatch.setattr(guardrails.data_access,"known_source_ids",lambda:set())
    monkeypatch.setattr(guardrails.data_access,"rows",lambda db,table,where=None:[limit] if table=="ad_limits" else [])
    errors=guardrails.validate(plan,req,[{"scope_id":"s1","eligible":1},{"scope_id":"s2","eligible":1}],{"a"})
    assert any("campaign-wide ad spend limit exceeded" in e for e in errors)
    assert not any("remaining fulfillment capacity" in e for e in errors)

def test_planner_calls_rank_tool_then_submit_and_merges_deterministic_baseline(tmp_path,monkeypatch):
    import json
    from agent import planner
    calls=[]
    class FakeLLM:
        def __init__(self,path): self.usage={"calls":0}
        def trace(self,item): pass
        def complete(self,messages,tools,model=None,response_format=None,max_tokens=None):
            calls.append((model,max_tokens))
            self.usage["calls"]+=1
            if self.usage["calls"]==1:
                return {"tool_calls":[{"id":"rank","name":"rank_candidates","arguments":json.dumps({"case_id":"synthetic"})}]}
            return {"tool_calls":[{"id":"submit","name":"submit_plan","arguments":json.dumps({"creative_recommendations_json":[],"comparisons_json":[],"rationale":"The baseline is supported by retrieved settled data.","deviation_reason":None,"deviation_evidence_refs":[],"proposed_deviation_placements":[]})}]}
    monkeypatch.setattr(planner,"LLM",FakeLLM)
    monkeypatch.setattr(planner.tools,"get_client_brief",lambda *a,**k:{"brief":"brief","scopes":[],"ad_limits":[],"completed_comparison_assignments":[]})
    monkeypatch.setattr(planner.tools,"query_performance",lambda *a,**k:{"groups":[]})
    monkeypatch.setattr(planner.tools,"inspect_creative",lambda *a,**k:{"ad_id":"a","copy":"approved text","cta":"Learn more","media_path":None,"video_segments":[]})
    monkeypatch.setattr(planner,"deterministic_metrics",lambda *a,**k:[])
    monkeypatch.setattr(planner,"build_evidence_refs",lambda *a,**k:[])
    request={"case_id":"synthetic","campaign_id":"campaign","as_of":"2026-01-01","budget_usd":"20","success_event":"purchase","objective":"cost_per_outcome","secondary_metric":"returns","secondary_operator":"<=","secondary_limit_pct":"5"}
    baseline={"allocations":[{"ad_variant_id":"a","scope":{"scope_id":"s"},"allocation_usd":17}],"unallocated_budget_usd":3,"excluded_candidates":[],"ranked_candidates":[{"ad_id":"a","scope_id":"s"}]}
    plan,_=planner.plan_one(request,tmp_path/"case.jsonl",baseline=baseline)
    assert len(calls)==2 and all(call==("gpt-4o-mini-2024-07-18",900) for call in calls)
    assert plan.allocations_json==baseline["allocations"] and plan.unallocated_budget_usd==3

def test_deviation_proposal_recomputes_amounts_and_requires_retrieved_citation(monkeypatch):
    from agent import planner
    from agent.schema import PlacementProposal
    baseline={"allocations":[{"ad_variant_id":"a","scope":{"scope_id":"s1"},"allocation_usd":10}],"unallocated_budget_usd":10,"ranked_candidates":[{"ad_id":"a","scope_id":"s1"},{"ad_id":"b","scope_id":"s2"}]}
    judgement=PlannerJudgement(creative_recommendations_json=[],comparisons_json=[],rationale="Based on retrieved reports.",deviation_reason="The other eligible placement has newer evidence.",deviation_evidence_refs=["report-1"],proposed_deviation_placements=[PlacementProposal(ad_variant_id="b",scope_id="s2")])
    called=[]
    monkeypatch.setattr(planner.tools,"propose_allocation",lambda req,constraints,placement_filter:called.append(placement_filter) or {"allocations":[{"ad_variant_id":"b","scope":{"scope_id":"s2"},"allocation_usd":7}],"unallocated_budget_usd":13})
    monkeypatch.setattr(planner,"deterministic_metrics",lambda req,alloc: [{"ad_variant_id":x["ad_variant_id"],"scope":x["scope"]} for x in alloc])
    monkeypatch.setattr(planner,"build_evidence_refs",lambda *a:[])
    selected=planner._merge_judgement({"case_id":"c","budget_usd":"20"},baseline,judgement,[],[],set(),{}, {}, None, {"report-1"})
    assert called==[{("b","s2")}] and selected.allocations_json[0]["allocation_usd"]==7
    called.clear()
    rejected=planner._merge_judgement({"case_id":"c","budget_usd":"20"},baseline,judgement,[],[],set(),{}, {}, None, {"other-report"})
    assert called==[] and rejected.allocations_json==baseline["allocations"]

def test_causal_language_is_rewritten_without_an_allowed_comparison():
    from agent.run import sanitize_causal_language
    plan=Plan(case_id="c",unallocated_budget_usd=0,rationale="The creative resulted in higher sales and the treatment caused the lift.")
    assert sanitize_causal_language(plan)
    assert "showed higher sales" in plan.rationale and "was associated with the lift" in plan.rationale
    permitted=Plan(case_id="c",unallocated_budget_usd=0,rationale="The treatment caused the lift.",comparisons_json=[{"causal_claim_allowed":True}])
    assert not sanitize_causal_language(permitted)

def test_planner_uses_forced_final_turn_when_tool_steps_expire(tmp_path,monkeypatch):
    import json
    from agent import planner
    calls=[]; traces=[]
    payload={"creative_recommendations_json":[],"comparisons_json":[],"rationale":"The deterministic baseline is retained pending settled evidence.","deviation_reason":None,"deviation_evidence_refs":[],"proposed_deviation_placements":[]}
    class FakeLLM:
        def __init__(self,path): self.usage={"calls":0}
        def trace(self,item): traces.append(item)
        def complete(self,messages,tools,model=None,response_format=None,max_tokens=None):
            calls.append((bool(tools),bool(response_format))); self.usage["calls"]+=1
            if self.usage["calls"]==1: return {"tool_calls":[{"id":"rank","name":"rank_candidates","arguments":json.dumps({"case_id":"synthetic"})}]}
            if tools: return {"content":"not a structured judgement"}
            return {"content":json.dumps(payload)}
    monkeypatch.setattr(planner,"LLM",FakeLLM)
    monkeypatch.setattr(planner.tools,"get_client_brief",lambda *a,**k:{"brief":"brief","scopes":[],"ad_limits":[],"completed_comparison_assignments":[]})
    monkeypatch.setattr(planner.tools,"query_performance",lambda *a,**k:{"groups":[]})
    monkeypatch.setattr(planner,"deterministic_metrics",lambda *a,**k:[])
    monkeypatch.setattr(planner,"build_evidence_refs",lambda *a,**k:[])
    req={"case_id":"synthetic","campaign_id":"c","as_of":"2026-01-01","budget_usd":"20","success_event":"purchase","objective":"cost_per_outcome","secondary_metric":"returns","secondary_operator":"<=","secondary_limit_pct":"5"}
    baseline={"allocations":[],"unallocated_budget_usd":20,"ranked_candidates":[],"excluded_candidates":[]}
    plan,_=planner.plan_one(req,tmp_path/"forced.jsonl",baseline=baseline)
    assert len(calls)==5 and calls[-1]==(False,True)
    assert any(t.get("type")=="forced_final_turn" and t.get("tools_disabled") for t in traces)
    assert plan.allocations_json==[]

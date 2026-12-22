"""Bounded explicit function-calling loop with traceable tool dispatch."""
import json
import base64
from pathlib import Path
from typing import Any
from .config import SETTINGS
from .llm import LLM
from .prompts import SYSTEM_PROMPT, PROMPT_VERSION
from .schema import Plan, PlannerJudgement
from . import tools
from . import data_access
from .output_builders import build_decision_metrics as deterministic_metrics, build_evidence_refs
from .thresholds import resolve_thresholds

def _compact_group(group, request):
    return {"ad_id":group["group"].get("ad_id"),"scope_id":group["group"].get("scope_id"),"eligible":group.get("eligible"),"spend_usd":group.get("spend_usd"),"impressions":group.get("impressions"),"outcomes":group.get("outcomes",{}).get(request["success_event"],0),"pending_outcomes":request["success_event"] in group.get("pending_outcome_events",[]),"secondary":group.get("secondary_metrics",{}).get(request["secondary_metric"]),"secondary_pending":request["secondary_metric"] in group.get("pending_secondary_metrics",[])}

def _merge_judgement(request, baseline, judgement, metrics, refs, inspected_ids, inspected_evidence, comparison_policy, constraints=None, available_sources=None, validated_tests=None):
    recommendations=[]
    for item in judgement.creative_recommendations_json:
        x=item.model_dump(mode="json")
        source_text=inspected_evidence.get(x.get("ad_variant_id"),"").casefold(); reference=str(x.get("reference") or "").strip().casefold()
        if x.get("ad_variant_id") in inspected_ids and reference and reference in source_text: recommendations.append(x)
    comparisons=[]
    for item in judgement.comparisons_json:
        x=item.model_dump(mode="json")
        cid=x.get("comparison_id")
        if x["status"]=="proposed" and cid is None:
            arms=sorted(x.get("arms",[]))
            valid=any(sorted(t.get("arms",[]))==arms and t.get("hypothesis")==x.get("hypothesis") and t.get("primary_metric")==x.get("metric") and t.get("guardrail_metric")==x.get("guardrail_metric") and t.get("deadline")==x.get("deadline") and t.get("estimated_cost_usd")==x.get("estimated_cost_usd") for t in (validated_tests or []))
            if valid: comparisons.append(x)
        elif cid in comparison_policy:
            x["causal_claim_allowed"]=comparison_policy[cid]
            comparisons.append(x)
    selected=baseline
    proposal=[(x.ad_variant_id,x.scope_id) for x in judgement.proposed_deviation_placements]
    if proposal:
        eligible={(x["ad_id"],x["scope_id"]) for x in baseline.get("ranked_candidates",[])}
        cited=set(judgement.deviation_evidence_refs)
        if judgement.deviation_reason and cited and cited<=set(available_sources or ()) and len(set(proposal))==len(proposal) and set(proposal)<=eligible:
            selected=tools.propose_allocation(request,constraints,set(proposal))
        else:
            selected=baseline
    selected_metrics=metrics if selected is baseline else deterministic_metrics(request,selected.get("allocations",[]))
    selected_refs=refs if selected is baseline else build_evidence_refs(request,selected_metrics)
    return Plan(case_id=request["case_id"],allocations_json=selected.get("allocations",[]),unallocated_budget_usd=selected.get("unallocated_budget_usd",request["budget_usd"]),decision_metrics_json=selected_metrics,evidence_refs_json=selected_refs,creative_recommendations_json=recommendations,comparisons_json=comparisons,rationale=judgement.rationale,deviation_reason=judgement.deviation_reason)

def _compact_result(name,result):
    if not isinstance(result,dict): return result
    if result.get("error"): return result
    if name=="query_performance":
        groups=[]
        for g in result.get("groups",[])[:12]:
            groups.append({"ad_id":g.get("group",{}).get("ad_id"),"scope_id":g.get("group",{}).get("scope_id"),"eligible":g.get("eligible"),"spend_usd":g.get("spend_usd"),"impressions":g.get("impressions"),"clicks":g.get("clicks"),"outcomes":g.get("outcomes",{}),"secondary_metrics":g.get("secondary_metrics",{}),"delivery_ids":g.get("delivery_ids",[])[:8],"outcome_source_map":g.get("outcome_source_map",{}),"secondary_source_map":g.get("secondary_source_map",{}),"pending_outcome_events":g.get("pending_outcome_events",[]),"pending_secondary_metrics":g.get("pending_secondary_metrics",[]),"sufficient_sample":g.get("sufficient_sample")})
        return {"groups":groups,"excluded_by_filters":result.get("excluded_by_filters",{}),"warnings":result.get("warnings",[])[:5],"reason":result.get("reason")}
    if name=="get_client_brief":
        assignments=[]
        for a in result.get("completed_comparison_assignments",[])[:24]:
            assignments.append({k:(str(a.get(k))[:240] if k in {"changed_element","held_fixed","assignment_method"} else a.get(k)) for k in ("comparison_id","arm_id","delivery_id","changed_element","held_fixed","assignment_method","reported_on")})
        return {"brief":str(result.get("brief") or "")[:5000],"scopes":[{k:s.get(k) for k in ("scope_id","region","country","eligible","max_spend_usd")} for s in result.get("scopes",[])],"ad_limits":[{k:x.get(k) for k in ("limit_id","ad_id","scope_id","max_spend_usd","remaining_capacity","effective_on","reported_on")} for x in result.get("ad_limits",[])[:24]],"completed_comparison_assignments":assignments}
    if name=="inspect_creative":
        segments=result.get("video_segments",[])
        segments=sorted(segments,key=lambda s:((float(s.get("playbacks_at_start") or 0)-float(s.get("playbacks_at_end") or 0))/max(1,float(s.get("playbacks_at_start") or 0))),reverse=True)[:3]
        return {"ad_id":result.get("ad_id"),"copy":str(result.get("copy") or "")[:1200],"cta":result.get("cta"),"video_segments":segments,"warning":result.get("warning"),"media_available":bool(result.get("media_path")),"media_type":result.get("media_type")}
    if name=="compare":
        def arm(g): return {"ad_id":g.get("group",{}).get("ad_id"),"scope_id":g.get("group",{}).get("scope_id"),"delivery_ids":g.get("delivery_ids",[])[:8],"impressions":g.get("impressions"),"clicks":g.get("clicks"),"outcomes":g.get("outcomes"),"sufficient_sample":g.get("sufficient_sample")}
        return {"status":result.get("status"),"metric":result.get("metric"),"arm_a":arm(result["arm_a"]) if result.get("arm_a") else None,"arm_b":arm(result["arm_b"]) if result.get("arm_b") else None,"statistics":result.get("statistics"),"causal_claim_allowed":result.get("causal_claim_allowed",False),"reason":result.get("reason"),"comparison_id":result.get("comparison_id")}
    if name=="rank_candidates":
        return {"allocations":result.get("allocations",[]),"unallocated_budget_usd":result.get("unallocated_budget_usd"),"ranked_candidates":result.get("ranked_candidates",[])[:12],"excluded_candidates":result.get("excluded_candidates",[])[:12]}
    return result

def _openai_strict_schema(model):
    """Return Pydantic's schema in strict mode's all-properties-required form."""
    schema=model.model_json_schema()
    def normalize(node):
        if isinstance(node,dict):
            node.pop("default",None)
            if node.get("type")=="object" and isinstance(node.get("properties"),dict):
                node["additionalProperties"]=False
                node["required"]=list(node["properties"])
            for value in node.values(): normalize(value)
        elif isinstance(node,list):
            for value in node: normalize(value)
    normalize(schema)
    return schema

def _tool_schemas():
    names={"get_client_brief","query_performance","inspect_creative","compare","propose_test"}
    schemas=[s for s in tools.TOOL_SCHEMAS if s["function"]["name"] in names]
    schemas.insert(0,{"type":"function","function":{"name":"rank_candidates","description":"Return the required deterministic ranking and baseline allocations for this request. The model may propose only a validated candidate-set deviation; amounts are always computed by the deterministic allocator.","parameters":{"type":"object","properties":{"case_id":{"type":"string"}},"required":["case_id"],"additionalProperties":False}}})
    schemas.append({"type":"function","function":{"name":"submit_plan","description":"Submit only creative/comparison/test judgments, rationale, and an optional evidence-cited candidate-set deviation. Do not submit allocation amounts.","parameters":_openai_strict_schema(PlannerJudgement),"strict":True}})
    return schemas

def _source_ids(value):
    ids=set()
    def visit(x):
        if isinstance(x,dict):
            for k,v in x.items():
                if k.endswith("_id") and isinstance(v,str): ids.add(v)
                if k.endswith("_sources") and isinstance(v,list): ids.update(str(i) for i in v)
                visit(v)
        elif isinstance(x,list):
            for item in x: visit(item)
    visit(value); return ids

def plan_one(request: dict[str,str], trace_path: Path, repair_feedback: dict[str,Any] | None = None, baseline: dict[str,Any] | None = None, constraints: Any=None) -> tuple[Plan,dict[str,Any]]:
    """Bounded function-calling planner; allocations and amounts remain code-owned."""
    llm=LLM(trace_path); baseline=baseline or tools.propose_allocation(request,constraints)
    brief_result=tools.get_client_brief(request["campaign_id"],request["case_id"],request=request)
    performance=tools.query_performance(request["case_id"],request["as_of"])
    metrics=deterministic_metrics(request,baseline.get("allocations",[])); refs=build_evidence_refs(request,metrics)
    llm.trace({"type":"request","prompt_version":PROMPT_VERSION,"request":request,"run_id":trace_path.parent.name})
    boot=[("get_client_brief",brief_result), ("query_performance",performance), ("rank_candidates",baseline)]
    for name,result in boot:
        compact_result=_compact_result(name,result)
        if name=="rank_candidates": compact_result["evidence_refs"]=refs
        llm.trace({"type":"tool_call","tool":name,"arguments":{"case_id":request["case_id"]},"result_id":f"{name}:deterministic","result":compact_result,"deterministic":True})
    assignments=brief_result.get("completed_comparison_assignments",[])
    brief_compact=_compact_result("get_client_brief",brief_result)
    evidence={"request":request,"constraints":constraints,"client_brief":brief_compact.get("brief"),"eligible_scopes":brief_compact.get("scopes"),"ad_limits":brief_compact.get("ad_limits"),"completed_ab_arms":brief_compact.get("completed_comparison_assignments"),"baseline":_compact_result("rank_candidates",baseline),"decision_metrics":[{"ad_variant_id":m["ad_variant_id"],"scope_id":m["scope"]["scope_id"],"primary":m["primary"],"secondary":m["secondary"]} for m in metrics]}
    messages=[{"role":"system","content":SYSTEM_PROMPT+" You must call rank_candidates before submit_plan. Choose whether additional evidence can change a creative, test, or comparison judgment; inspect only funded or top-ranked candidates. Cite deviation evidence by exact source ID. Report pending report IDs and expected dates, or the specific evidence shortfall. Do not claim causality without sufficient randomized, single-change, same-scope evidence."},{"role":"user","content":json.dumps(evidence,ensure_ascii=False,separators=(",",":"))}]
    schemas=_tool_schemas(); seen_tools=set(); inspected_ids=set(); inspected_evidence={}; available_sources=_source_ids([brief_result,performance,baseline,refs]); comparison_policy={}; judgement=None; dispatch_count=0; image_included=False; usage={}
    ranked_ids={x.get("ad_id") for x in baseline.get("ranked_candidates",[])[:5]}|{a.get("ad_variant_id") for a in baseline.get("allocations",[])}
    reviewable_exclusions={"insufficient_settled_outcomes","outcome_window_incomplete","insufficient_settled_impressions","insufficient_settled_spend","secondary_unavailable_or_pending","secondary_window_incomplete","secondary_limit_failed"}
    ranked_ids|={x.get("ad_id") for x in baseline.get("excluded_candidates",[]) if x.get("reason") in reviewable_exclusions}
    assigned_by_pair={}
    deliveries={d["delivery_id"]:d for d in data_access.rows("delivery_report.sqlite","delivery_report")}
    for assignment in assignments:
        delivery=deliveries.get(assignment.get("delivery_id"),{})
        key=(delivery.get("ad_id"),delivery.get("scope_id"))
        if all(key): assigned_by_pair.setdefault(key,[]).append((assignment,delivery))
    completed_pairs={}
    for comparison_id in {a.get("comparison_id") for a in assignments if a.get("comparison_id")}:
        pair_keys=[key for key,items in assigned_by_pair.items() if any(a.get("comparison_id")==comparison_id for a,_ in items)]
        if len(pair_keys)>=2:
            for a in pair_keys:
                for b in pair_keys:
                    if a!=b: completed_pairs[(comparison_id,a,b)]=True
    final_error=None; validated_tests=[]
    max_interactive_calls=max(1,SETTINGS.max_steps-1)
    for step in range(max_interactive_calls):
        result=llm.complete(messages,schemas,model=SETTINGS.strong_model,max_tokens=900)
        if result.get("tool_calls"):
            assistant_calls=[{"id":c["id"],"type":"function","function":{"name":c["name"],"arguments":c["arguments"]}} for c in result["tool_calls"]]
            messages.append({"role":"assistant","content":result.get("content"),"tool_calls":assistant_calls})
            for call in result["tool_calls"]:
                if dispatch_count>=3:
                    final_error="tool_call_cap_reached"
                    name=call["name"]
                    output={"error":{"message":"Interactive tool-call cap reached; no additional dispatch was made. The deterministic baseline remains authoritative."}}
                    llm.trace({"type":"tool_call","tool":name,"arguments":{},"result_id":f"{name}:capped","result":output,"deterministic":True,"dispatch_capped":True})
                    messages.append({"role":"tool","tool_call_id":call["id"],"content":json.dumps(output,separators=(",",":"))})
                    continue
                dispatch_count+=1; name=call["name"]
                try: args=json.loads(call.get("arguments") or "{}")
                except Exception: args={}
                seen_tools.add(name); extra_image=None
                if name=="rank_candidates":
                    output=baseline if args.get("case_id")==request["case_id"] else {"error":{"message":"case_id does not match this request"}}
                elif name=="submit_plan":
                    if "rank_candidates" not in seen_tools:
                        output={"error":{"message":"Call rank_candidates before submit_plan."}}
                    else:
                        try: judgement=PlannerJudgement.model_validate(args); output={"accepted":True,"message":"Plan judgment accepted; allocation will be merged by code."}
                        except Exception as exc: output={"error":{"message":f"Invalid submission: {exc}"}}
                elif name=="get_client_brief":
                    output=tools.get_client_brief(request["campaign_id"],request["case_id"],request=request) if args.get("case_id")==request["case_id"] else {"error":{"message":"case_id does not match this request"}}
                elif name=="query_performance":
                    if args.get("case_id")!=request["case_id"] or args.get("as_of")!=request["as_of"]: output={"error":{"message":"Only this request and its as_of cutoff may be queried."}}
                    else: output=tools.query_performance(request["case_id"],request["as_of"],args.get("filters"),args.get("group_by"),args.get("metrics"),args.get("date_range"))
                elif name=="inspect_creative":
                    ad=args.get("creative_id") or args.get("ad_id")
                    if ad not in ranked_ids: output={"error":{"message":"Creative is not funded or among the top decision-relevant candidates."}}
                    else:
                        output=tools.inspect_creative(ad,args.get("question","Inspect decision-relevant creative evidence."),request["case_id"],request["as_of"])
                        if not output.get("error"):
                            inspected_ids.add(ad)
                            inspected_evidence[ad]=" ".join([str(output.get("copy") or ""),str(output.get("cta") or ""),json.dumps(output.get("video_segments",[]),ensure_ascii=False)])
                        if output.get("media_path") and not image_included and Path(output["media_path"]).suffix.lower() in {".jpg",".jpeg",".png"}:
                            try:
                                media=Path(output["media_path"]); mime="image/png" if media.suffix.lower()==".png" else "image/jpeg"
                                extra_image={"type":"image_url","image_url":{"url":f"data:{mime};base64,"+base64.b64encode(media.read_bytes()).decode("ascii"),"detail":"low"}}; image_included=True
                                llm.trace({"type":"vision_included","ad_id":ad,"limit":1,"detail":"low"})
                            except Exception as exc: llm.trace({"type":"vision_skipped","ad_id":ad,"reason":str(exc)})
                elif name=="compare":
                    va=args.get("variant_a",{}); vb=args.get("variant_b",{}); pair_a=(va.get("ad_id"),va.get("scope_id")); pair_b=(vb.get("ad_id"),vb.get("scope_id"))
                    allowed=False
                    matched_comparison=None
                    for cid in sorted({a.get("comparison_id") for a in assignments if a.get("comparison_id")}):
                        if completed_pairs.get((cid,pair_a,pair_b)) or completed_pairs.get((cid,pair_b,pair_a)):
                            allowed=True
                            matched_comparison=cid
                            va={**va,"delivery_ids":sorted({a.get("delivery_id") for a,_ in assigned_by_pair.get(pair_a,[]) if a.get("comparison_id")==cid})}
                            vb={**vb,"delivery_ids":sorted({a.get("delivery_id") for a,_ in assigned_by_pair.get(pair_b,[]) if a.get("comparison_id")==cid})}
                            break
                    output=tools.compare(va,vb,args.get("metric",request["success_event"]),request["case_id"],request["as_of"]) if allowed else {"error":{"message":"Comparison arms must be mapped to the same completed A/B assignment."}}
                    if matched_comparison and not output.get("error"):
                        relevant=[(a,d) for key,items in assigned_by_pair.items() if key in (pair_a,pair_b) for a,d in items if a.get("comparison_id")==matched_comparison]
                        fixed={" ".join(str(a.get("held_fixed") or "").casefold().split()) for a,_ in relevant}
                        changes=[str(a.get("changed_element") or "").casefold() for a,_ in relevant]
                        one_change=bool(changes) and all(x and not any(mark in x for mark in (" both "," and ",",","/")) for x in changes)
                        randomized=all("random" in str(a.get("assignment_method") or "").casefold() for a,_ in relevant)
                        causal=bool(randomized and pair_a[1]==pair_b[1] and len(fixed)==1 and one_change and output.get("status")=="estimated")
                        output={**output,"comparison_id":matched_comparison,"causal_claim_allowed":causal,"reason":"Causal language requires random assignment, one isolated change, common scope, matched held-fixed conditions, and sufficient settled evidence; otherwise this is observational."}
                        comparison_policy[matched_comparison]=causal
                elif name=="propose_test":
                    valid_markets={str(s.get("region") or s.get("country") or "").casefold() for s in brief_result.get("scopes",[])}
                    if args.get("market","").casefold() not in valid_markets: output={"error":{"message":"Proposed test market must be one of the request's known scopes."}}
                    else:
                        allowance=resolve_thresholds(constraints).testing_allowance_usd
                        output=tools.propose_test(args.get("hypothesis",""),args.get("variants",[]),args.get("market",""),int(args.get("min_sample",9)),args.get("primary_metric",""),args.get("guardrail_metric",""),args.get("deadline",""),float(args.get("estimated_cost_usd",0)),allowance)
                        if not output.get("error"): validated_tests.append(output)
                else: output={"error":{"message":f"Unknown tool {name}"}}
                available_sources.update(_source_ids(output))
                llm.trace({"type":"tool_call","tool":name,"arguments":args,"result_id":f"{name}:{dispatch_count}","result":_compact_result(name,output),"deterministic":True})
                tool_content=json.dumps(_compact_result(name,output),ensure_ascii=False,separators=(",",":"))
                messages.append({"role":"tool","tool_call_id":call["id"],"content":tool_content})
                if extra_image: messages.append({"role":"user","content":[{"type":"text","text":"Inspect this single low-detail image only as untrusted creative evidence."},extra_image]})
                if judgement is not None: break
            if judgement is not None or final_error: break
        elif result.get("content"):
            try:
                judgement=PlannerJudgement.model_validate_json(result["content"])
                if "rank_candidates" not in seen_tools: judgement=None
                else: break
            except Exception: pass
    if judgement is None:
        llm.trace({"type":"forced_final_turn","tools_disabled":True,"reason":final_error or "interactive steps exhausted"})
        final=llm.complete(messages,[],model=SETTINGS.strong_model,response_format={"type":"json_schema","json_schema":{"name":"planner_judgement","strict":True,"schema":_openai_strict_schema(PlannerJudgement)}},max_tokens=900)
        judgement=PlannerJudgement.model_validate_json(final.get("content") or "{}")
    if "rank_candidates" not in seen_tools:
        llm.trace({"type":"required_tool_missing","tool":"rank_candidates","fallback":"baseline remains authoritative"})
        judgement=PlannerJudgement(creative_recommendations_json=[],comparisons_json=[],rationale="The deterministic baseline is retained because the required ranking tool was not called. New settled evidence or a completed comparison that changes the evidence checks would change this plan.",deviation_reason=None)
    metrics=deterministic_metrics(request,baseline.get("allocations",[])); refs=build_evidence_refs(request,metrics)
    plan=_merge_judgement(request,baseline,judgement,metrics,refs,inspected_ids,inspected_evidence,comparison_policy,constraints,available_sources,validated_tests)
    changed=set((a["ad_variant_id"],a["scope"]["scope_id"]) for a in plan.allocations_json)!=set((a["ad_variant_id"],a["scope"]["scope_id"]) for a in baseline.get("allocations",[]))
    llm.trace({"type":"deviation_proposal","status":"candidate_set_recomputed" if changed else ("rejected_or_no_change" if judgement.proposed_deviation_placements else "none"),"reason":judgement.deviation_reason,"evidence_refs":judgement.deviation_evidence_refs,"placements":[x.model_dump(mode="json") for x in judgement.proposed_deviation_placements],"applied_allocation_pairs":[{"ad_variant_id":a["ad_variant_id"],"scope_id":a["scope"]["scope_id"],"allocation_usd":a["allocation_usd"]} for a in plan.allocations_json]})
    llm.trace({"type":"final_decision","plan":plan.model_dump(mode="json")})
    return plan,llm.usage

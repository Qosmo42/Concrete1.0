"""Batch CLI: resumable per-request processing and exact CSV output."""
import argparse, csv, json, os, sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from dotenv import load_dotenv
from . import data_access
from .config import OUTPUT_PATH, REQUESTS_PATH, SETTINGS, TRACE_DIR
from .guardrails import conservative, validate
from .planner import plan_one
from .schema import OUTPUT_COLUMNS
from . import tools
from .output_builders import build_decision_metrics,build_evidence_refs
from .llm import BudgetCapReached,ledger_snapshot
from evals.numeric_claims import numeric_claim_check

def _canonical_numbers(value,key=None):
    if isinstance(value,dict): return {k:_canonical_numbers(v,k) for k,v in value.items()}
    if isinstance(value,list): return [_canonical_numbers(v) for v in value]
    if isinstance(value,float) and value.is_integer() and key=="allocation_usd": return int(value)
    return value

def compact(value): return json.dumps(_canonical_numbers(value),ensure_ascii=False,separators=(",",":"))

def format_budget(value):
    from decimal import Decimal
    return format(Decimal(str(value)).normalize(),"f")

def trace_source_ids(items):
    wanted={"case_id","campaign_id","scope_id","ad_id","delivery_id","report_id","limit_id","comparison_id","arm_id","segment_report_id"}
    found=set()
    def visit(value):
        if isinstance(value,dict):
            for key,item in value.items():
                if key in wanted and isinstance(item,str): found.add(item)
                if key.endswith("_sources") and isinstance(item,list): found.update(str(x) for x in item if x)
                visit(item)
        elif isinstance(value,list):
            for item in value: visit(item)
    visit(items)
    return found

def repair_evidence_refs(plan, request, trace_items):
    """Replace unsupported citations with source IDs returned by the actual tool results."""
    sources=trace_source_ids(trace_items); exact={}
    pairs={(m.get("ad_variant_id"),(m.get("scope") or {}).get("scope_id")) for m in plan.decision_metrics_json if isinstance(m.get("scope"),dict)}
    pairs.update((a.get("ad_variant_id"),(a.get("scope") or {}).get("scope_id")) for a in plan.allocations_json)
    for ad,scope in pairs:
        if not ad or not scope: continue
        groups=tools.query_performance(request["case_id"],request["as_of"],{"ad_id":ad,"scope_id":scope}).get("groups",[])
        if not groups: continue
        group=groups[0]; count=group["outcomes"].get(request["success_event"],0)
        for source in group.get("outcome_source_map",{}).get(request["success_event"],[]):
            exact[source]=f"Settled qualifying outcome reports for {ad} in {scope}: {count} {request['success_event']} outcomes by {request['as_of']}."
        for metric,values in group.get("secondary_metrics",{}).items():
            detail=f"Settled {metric} reports for {ad} in {scope}: {values['numerator']}/{values['denominator']} ({values['rate_pct']:.2f}%) by {request['as_of']}."
            for source in group.get("secondary_source_map",{}).get(metric,[]): exact[source]=detail
    fixed=[]
    for ref in plan.evidence_refs_json:
        source=ref.get("source_id"); detail=ref.get("detail","")
        if source in sources and (not str(source).startswith(("outcome-report_","secondary-report_")) or source in exact):
            fixed.append({"source_id":source,"detail":exact.get(source,detail or "Supports the decision with retrieved evidence.")}); continue
        low=str(detail).lower()
        if any(word in low for word in ("signed contribution","published terms","request","budget","guardrail","limit")) and request["case_id"] in sources:
            fixed.append({"source_id":request["case_id"],"detail":detail or "Request includes the applicable terms and budget."})
    for source,detail in exact.items():
        if source in sources and source not in {x.get("source_id") for x in fixed}: fixed.append({"source_id":source,"detail":detail})
    plan.evidence_refs_json=fixed
    return plan

def repair_metric_checks(plan, request):
    """Recompute the requested secondary check from settled raw reports."""
    limit=float(request["secondary_limit_pct"]); operator=request["secondary_operator"]
    for metric in plan.decision_metrics_json:
        ad=metric.get("ad_variant_id"); scope=(metric.get("scope") or {}).get("scope_id")
        if not ad or not scope: continue
        groups=tools.query_performance(request["case_id"],request["as_of"],{"ad_id":ad,"scope_id":scope}).get("groups",[])
        group=groups[0] if groups else None
        raw=group.get("secondary_metrics",{}).get(request["secondary_metric"]) if group else None
        if not raw or request["secondary_metric"] in group.get("pending_secondary_metrics",[]): continue
        rate=float(raw["rate_pct"]); passed=(rate<=limit) if operator=="<=" else (rate>=limit)
        metric["secondary"]={"name":request["secondary_metric"],"value":rate,"unit":"percent","status":"confirmed","operator":operator,"limit":limit,"meets_limit":passed}
    return plan

def record_verified_metrics(plan, request, trace_path):
    """Persist the deterministic raw queries that validate candidate placements."""
    pairs={(m.get("ad_variant_id"),(m.get("scope") or {}).get("scope_id")) for m in plan.decision_metrics_json}
    pairs.update((a.get("ad_variant_id"),(a.get("scope") or {}).get("scope_id")) for a in plan.allocations_json)
    recorded=[]
    for ad,scope in sorted(p for p in pairs if all(p)):
        args={"case_id":request["case_id"],"as_of":request["as_of"],"filters":{"ad_id":ad,"scope_id":scope}}
        result=tools.query_performance(**args)
        item={"type":"tool_call","tool":"query_performance","arguments":args,"result_id":f"query_performance:verified:{ad}:{scope}","result":result,"verification":"deterministic post-plan evidence check"}
        recorded.append(item)
    if recorded:
        with trace_path.open("a",encoding="utf-8",newline="\n") as f:
            for item in recorded: f.write(compact(item)+"\n")
    return recorded

def record_deterministic_evidence(plan, trace_path):
    sources=sorted({str(x.get("source_id")) for x in plan.evidence_refs_json if x.get("source_id")})
    with trace_path.open("a",encoding="utf-8",newline="\n") as f:
        f.write(compact({"type":"deterministic_evidence_query","evidence_sources":sources,"count":len(sources)})+"\n")

def keep_supported_allocations(plan, req, scopes, known, trace_items, constraints=None):
    budget=float(req["budget_usd"]); sources=trace_source_ids(trace_items); kept=[]; spent=0.0; seen=set()
    for allocation in plan.allocations_json:
        pair=(allocation.get("ad_variant_id"),(allocation.get("scope") or {}).get("scope_id"))
        if pair in seen: continue
        seen.add(pair)
        amount=float(allocation.get("allocation_usd",0))
        if amount<=0 or spent+amount>budget+0.005: continue
        single=plan.model_copy(update={"allocations_json":[allocation],"unallocated_budget_usd":budget-amount,"evidence_refs_json":[]})
        errors=validate(single,req,scopes,known,sources,constraints)
        if not errors: kept.append(allocation); spent+=amount
    plan.allocations_json=kept
    plan.unallocated_budget_usd=round(budget-spent,2)
    pairs={(a.get("ad_variant_id"),(a.get("scope") or {}).get("scope_id")) for a in kept}
    plan.decision_metrics_json=[m for m in plan.decision_metrics_json if (m.get("ad_variant_id"),(m.get("scope") or {}).get("scope_id")) in pairs]
    plan.rationale=(plan.rationale.rstrip()+" Unsupported placements were removed by the evidence and constraint checks; the remainder is unallocated.").strip()
    plan=repair_evidence_refs(plan,req,trace_items)
    return plan

def build_rationale(request, plan, excluded_candidates=None):
    """Summarize only validated decision metrics and cite the reports backing them."""
    req_id=request["case_id"]; pieces=[]
    pending_refs=[r for r in plan.evidence_refs_json if "pending" in str(r.get("detail","")).lower()]
    reason_labels={"ineligible_scope":"ineligible inventory","unsupported_secondary_operator":"unsupported secondary operator","insufficient_settled_outcomes":"thin settled outcome evidence","outcome_window_incomplete":"pending qualifying outcomes","insufficient_settled_impressions":"thin impression evidence","insufficient_settled_spend":"thin spend evidence","secondary_unavailable_or_pending":"unavailable secondary evidence","secondary_window_incomplete":"pending secondary evidence","secondary_limit_failed":"secondary limit breach","scope_cap_zero":"no remaining scope cap","approval_capacity_exhausted":"exhausted approval capacity","negative_net_contribution":"negative net contribution","net_value_unavailable":"missing unit value for net-value calculation","testing_allowance_exhausted":"testing allowance used"}
    reasons=list(dict.fromkeys(reason_labels.get(x.get("reason"),"additional eligibility or cap rule") for x in (excluded_candidates or [])))
    pending_text=" Pending reports: "+"; ".join(f"[{r['source_id']}] {r.get('detail','pending evidence')}" for r in pending_refs[:3])+"." if pending_refs else ""
    exclusion_text=(" Excluded candidates: "+", ".join(reasons)+".") if reasons else ""
    if not plan.allocations_json:
        refs=[r["source_id"] for r in plan.evidence_refs_json if r.get("source_id")]
        cite="; evidence references: "+", ".join(dict.fromkeys(refs[:4])) if refs else f"; request: {req_id}"
        return (f"No spend is allocated because no candidate passed the settled evidence, eligibility, cap and secondary checks. The deterministic proposal leaves the budget unallocated.{exclusion_text}{pending_text} Reconsider when the cited pending reports settle or new settled outcome and secondary evidence makes an eligible candidate pass the request guardrail{cite}.")
    for allocation in plan.allocations_json:
        ad=allocation["ad_variant_id"]; scope=allocation["scope"]["scope_id"]; amount=float(allocation["allocation_usd"])
        metric=next((m for m in plan.decision_metrics_json if m.get("ad_variant_id")==ad and (m.get("scope") or {}).get("scope_id")==scope),None)
        if not metric: continue
        primary=metric.get("primary",{}); secondary=metric.get("secondary",{})
        pval=primary.get("value"); svalue=secondary.get("value"); limit=secondary.get("limit")
        primary_text=f"{primary.get('name')}={pval} {primary.get('unit')} ({primary.get('status')})" if pval is not None else f"{primary.get('name')} is {primary.get('status')}"
        secondary_text=f"{secondary.get('name')}={svalue}% against {secondary.get('operator')} {limit}% ({secondary.get('status')}, pass)" if svalue is not None and secondary.get("meets_limit") is True else f"{secondary.get('name')} is {secondary.get('status')}"
        relevant=[]
        for ref in plan.evidence_refs_json:
            source=ref.get("source_id",""); detail=ref.get("detail","")
            if (source.startswith("outcome-report_") or source.startswith("secondary-report_")) and ad in detail and scope in detail: relevant.append(source)
        if not relevant: relevant=[r.get("source_id") for r in plan.evidence_refs_json if r.get("source_id")]
        citations=", ".join(f"[{s}]" for s in dict.fromkeys(relevant[:4])) or f"[{req_id}]"
        pieces.append(f"The deterministic baseline funds {ad} in {scope}: {primary_text}; {secondary_text}. Evidence: {citations}.")
    pieces.append(f"Any remaining budget stays unallocated because no additional candidate passed the eligibility, evidence, cap, and secondary-limit checks.{exclusion_text}{pending_text} New settled outcome or secondary evidence that changes one of those checks would change this recommendation [request {req_id}].")
    return " ".join(pieces)

def sanitize_causal_language(plan):
    """Keep claims observational unless a completed comparison passed the causal gate."""
    if any(x.get("causal_claim_allowed") is True for x in plan.comparisons_json): return False
    import re
    rationale=plan.rationale
    replacements=((r"\bcausal effect\b","observed difference"),(r"\bcaused\b","was associated with"),(r"\bcauses\b","is associated with"),(r"\bled to\b","was followed by"),(r"\bresulted in\b","showed"))
    for pattern,replacement in replacements: rationale=re.sub(pattern,replacement,rationale,flags=re.I)
    changed=rationale!=plan.rationale
    plan.rationale=rationale
    return changed

def deterministic_baseline_plan(request, baseline, reason=None):
    allocations=baseline.get("allocations",[])
    metrics=build_decision_metrics(request,allocations)
    plan=__import__("agent.schema",fromlist=["Plan"]).Plan(case_id=request["case_id"],allocations_json=allocations,unallocated_budget_usd=baseline.get("unallocated_budget_usd",float(request["budget_usd"])),decision_metrics_json=metrics,evidence_refs_json=build_evidence_refs(request,metrics),creative_recommendations_json=[],comparisons_json=[],rationale="")
    plan.rationale=build_rationale(request,plan,baseline.get("excluded_candidates",[]))
    if reason: plan.rationale+=f" Deterministic fallback: {reason}."
    return plan

def refresh_rationales(output_path=OUTPUT_PATH):
    """Regenerate the output file through the solution writer using validated plans."""
    with output_path.open(encoding="utf-8",newline="") as f: existing={r["case_id"]:r for r in csv.DictReader(f)}
    reqs=data_access.requests(); plans=[]
    for req in reqs:
        row=existing[req["case_id"]]
        payload={k:json.loads(row[k]) if k.endswith("_json") else (float(row[k]) if k=="unallocated_budget_usd" else row[k]) for k in OUTPUT_COLUMNS}
        plan=__import__("agent.schema",fromlist=["Plan"]).Plan.model_validate(payload)
        trace=TRACE_DIR/f"{req['case_id']}.jsonl"
        if trace.exists():
            items=[json.loads(line) for line in trace.read_text(encoding="utf-8").splitlines() if line.strip()]
            items.extend(record_verified_metrics(plan,req,trace))
            plan=repair_evidence_refs(plan,req,items)
        plan=repair_metric_checks(plan,req)
        plan.rationale=build_rationale(req,plan); plans.append(plan)
    write_csv(plans,output_path)
    return len(plans)

def process(req, trace_dir=None):
    trace=(trace_dir or TRACE_DIR)/f"{req['case_id']}.jsonl"
    trace.parent.mkdir(parents=True,exist_ok=True)
    try:
        scopes=data_access.rows("case_scopes.sqlite","case_scopes",{"case_id":req["case_id"]})
        known={a["ad_id"] for a in data_access.rows("ads.sqlite","ads") if a.get("ad_source")=="campaign" and a.get("campaign_id")==req["campaign_id"]}
        baseline=tools.propose_allocation(req); constraints=None
        brief=tools.get_client_brief(req["campaign_id"],req["case_id"],request=req)
        try:
            from .constraints import extract_constraints
            constraints=extract_constraints(req,brief.get("brief"),trace).model_dump(mode="json")
            baseline=tools.propose_allocation(req,constraints)
            with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"constraints_extracted","constraints":constraints})+"\n")
        except BudgetCapReached as exc:
            with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"constraints_unavailable","reason":str(exc),"fallback":"documented defaults"})+"\n")
        except Exception as exc:
            with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"constraints_unavailable","reason":str(exc),"fallback":"documented defaults"})+"\n")
        with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"baseline_proposal","result":baseline})+"\n")
        feedback=None; plan=None; best_safe=None; usage={}; total_usage={"calls":0,"prompt_tokens":0,"completion_tokens":0,"cached_calls":0,"cached_prompt_tokens":0,"cached_completion_tokens":0,"cost_usd_estimate":0.0,"latency_seconds":0.0}; errors=[]
        for repair_attempt in range(3):
            plan,usage=plan_one(req,trace,feedback,baseline,constraints)
            for key in total_usage: total_usage[key]+=usage.get(key,0)
            trace_items=[json.loads(line) for line in trace.read_text(encoding="utf-8").splitlines() if line.strip()]
            trace_items.extend(record_verified_metrics(plan,req,trace))
            plan.decision_metrics_json=build_decision_metrics(req,plan.allocations_json)
            plan.evidence_refs_json=build_evidence_refs(req,plan.decision_metrics_json)
            record_deterministic_evidence(plan,trace)
            trace_items=[json.loads(line) for line in trace.read_text(encoding="utf-8").splitlines() if line.strip()]
            plan=repair_evidence_refs(plan,req,trace_items)
            plan=repair_metric_checks(plan,req)
            tool_names={i.get("tool") for i in trace_items if i.get("type")=="tool_call"}
            errors=validate(plan,req,scopes,known,trace_source_ids(trace_items),constraints)
            if "get_client_brief" not in tool_names: errors.append("required brief retrieval missing")
            if "query_performance" not in tool_names: errors.append("required performance retrieval missing")
            base_map={(a["ad_variant_id"],a["scope"]["scope_id"]):float(a["allocation_usd"]) for a in baseline.get("allocations",[])}
            proposed_map={(a.get("ad_variant_id"),(a.get("scope") or {}).get("scope_id")):float(a.get("allocation_usd",0)) for a in plan.allocations_json}
            if errors and proposed_map!=base_map:
                with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"deviation_reverted","reason":"candidate deviation failed final validation","violations":errors})+"\n")
                plan.allocations_json=baseline.get("allocations",[]); plan.unallocated_budget_usd=baseline.get("unallocated_budget_usd",req["budget_usd"])
                plan.decision_metrics_json=build_decision_metrics(req,plan.allocations_json); plan.evidence_refs_json=build_evidence_refs(req,plan.decision_metrics_json)
                errors=validate(plan,req,scopes,known,trace_source_ids(trace_items),constraints)
            with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"guardrail","attempt":repair_attempt,"errors":errors})+"\n")
            if errors:
                safe_candidate=keep_supported_allocations(plan.model_copy(deep=True),req,scopes,known,trace_items,constraints)
                original_pairs={(a.get("ad_variant_id"),(a.get("scope") or {}).get("scope_id")) for a in plan.allocations_json}
                safe_pairs={(a.get("ad_variant_id"),(a.get("scope") or {}).get("scope_id")) for a in safe_candidate.allocations_json}
                order=lambda pair:(str(pair[0]),str(pair[1]))
                with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"line_repair","dropped_placements":sorted(original_pairs-safe_pairs,key=order),"kept_placements":sorted(safe_pairs,key=order),"violations":errors})+"\n")
                old_amount=sum(float(a.get("allocation_usd",0)) for a in (best_safe.allocations_json if best_safe else []))
                new_amount=sum(float(a.get("allocation_usd",0)) for a in safe_candidate.allocations_json)
                if best_safe is None or (len(safe_candidate.allocations_json),new_amount)>=(len(best_safe.allocations_json),old_amount): best_safe=safe_candidate
            if not errors: break
            feedback={"previous_plan":plan.model_dump(mode="json"),"guardrail_violations":errors,"repair_attempt":repair_attempt+1,"instruction":"Repair only with evidence available from the tools. If no supported valid plan exists, leave the budget unallocated."}
        if errors:
            plan=best_safe or keep_supported_allocations(plan,req,scopes,known,trace_items,constraints)
            final_errors=validate(plan,req,scopes,known,trace_source_ids(trace_items),constraints)
            with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"guardrail","stage":"fail_closed_filter","errors":final_errors})+"\n")
            if final_errors:
                plan=conservative(req,"guardrail failed after repairs: "+"; ".join(final_errors))
                return plan,total_usage,"; ".join(final_errors)
        base_map={(a["ad_variant_id"],a["scope"]["scope_id"]):float(a["allocation_usd"]) for a in baseline["allocations"]}
        plan_map={(a.get("ad_variant_id"),(a.get("scope") or {}).get("scope_id")):float(a.get("allocation_usd",0)) for a in plan.allocations_json}
        deviated=plan_map!=base_map
        baseline_rows=[{"ad_variant_id":ad,"scope_id":scope,"allocation_usd":amount} for (ad,scope),amount in sorted(base_map.items())]
        proposed_rows=[{"ad_variant_id":ad,"scope_id":scope,"allocation_usd":amount} for (ad,scope),amount in sorted(plan_map.items(),key=lambda item:(str(item[0][0]),str(item[0][1])))]
        with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"baseline_comparison","deviated":deviated,"baseline":baseline_rows,"proposed":proposed_rows,"deviation_reason":plan.deviation_reason})+"\n")
        if deviated:
            dev_errors=validate(plan,req,scopes,known,trace_source_ids(trace_items),constraints)
            if not plan.deviation_reason or dev_errors:
                plan.allocations_json=baseline["allocations"]; plan.unallocated_budget_usd=baseline["unallocated_budget_usd"]
                with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"deviation_reverted","reason":"missing deviation_reason" if not plan.deviation_reason else dev_errors})+"\n")
            else:
                with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"deviation_accepted","reason":plan.deviation_reason})+"\n")
        elif plan.deviation_reason:
            with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"deviation_proposed_not_applied","reason":plan.deviation_reason,"policy":"allocations are owned by propose_allocation"})+"\n")
        trace_items=[json.loads(line) for line in trace.read_text(encoding="utf-8").splitlines() if line.strip()]
        trace_items.extend(record_verified_metrics(plan,req,trace))
        plan.decision_metrics_json=build_decision_metrics(req,plan.allocations_json)
        plan.evidence_refs_json=build_evidence_refs(req,plan.decision_metrics_json)
        record_deterministic_evidence(plan,trace)
        trace_items=[json.loads(line) for line in trace.read_text(encoding="utf-8").splitlines() if line.strip()]
        if sanitize_causal_language(plan):
            with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"causal_language_repair","policy":"observational wording; no completed comparison allowed causal claim"})+"\n")
        numeric=numeric_claim_check(plan.rationale,plan.decision_metrics_json)
        if not numeric["supported"]:
            plan.rationale=build_rationale(req,plan,baseline.get("excluded_candidates",[]))
            with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"rationale_numeric_fallback","unsupported_claims":numeric["unsupported"]})+"\n")
        final_errors=validate(plan,req,scopes,known,trace_source_ids(trace_items),constraints)
        if final_errors:
            plan.allocations_json=baseline["allocations"]; plan.unallocated_budget_usd=baseline["unallocated_budget_usd"]
            plan.decision_metrics_json=build_decision_metrics(req,plan.allocations_json); plan.evidence_refs_json=build_evidence_refs(req,plan.decision_metrics_json)
            with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"baseline_restored","reason":final_errors})+"\n")
            return plan,total_usage,"baseline restored after guardrail rejection"
        return plan,total_usage,"repaired by fail-closed allocation filtering" if errors else None
    except BudgetCapReached as exc:
        if "baseline" in locals():
            plan=deterministic_baseline_plan(req,baseline,str(exc))
            with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"budget_cap_fallback","reason":str(exc),"deterministic":True})+"\n")
            return plan,locals().get("total_usage",{}),f"budget cap reached: {exc}"
        with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"budget_cap_fallback","reason":str(exc),"deterministic":True})+"\n")
        return conservative(req,str(exc)),{},f"budget cap reached: {exc}"
    except Exception as exc:
        with trace.open("a",encoding="utf-8",newline="\n") as f: f.write(compact({"type":"failure","error":str(exc)})+"\n")
        return conservative(req,str(exc)),{},str(exc)

def write_csv(plans,path):
    with path.open("w",encoding="utf-8",newline="") as f:
        writer=csv.DictWriter(f,fieldnames=OUTPUT_COLUMNS,lineterminator="\n"); writer.writeheader()
        for plan in plans:
            d=plan.model_dump(mode="json")
            for k in OUTPUT_COLUMNS:
                if k.endswith("_json"): d[k]=compact(d[k])
                elif k=="unallocated_budget_usd": d[k]=format_budget(d[k])
            writer.writerow({k:d[k] for k in OUTPUT_COLUMNS})

def _plan_from_row(row):
    return __import__("agent.schema",fromlist=["Plan"]).Plan(case_id=row["case_id"],**{k:json.loads(row[k]) if k.endswith("_json") else (float(row[k]) if k=="unallocated_budget_usd" else row[k]) for k in OUTPUT_COLUMNS[1:]})

def _run_budget_exhausted(error):
    message=str(error or "").casefold()
    return "global spend cap" in message or "per-run spend cap" in message

def main():
    from datetime import datetime,timezone
    load_dotenv(Path(__file__).resolve().parents[1]/".env")
    parser=argparse.ArgumentParser(); parser.add_argument("--limit",type=int); parser.add_argument("--case-id",action="append",help="Process specified scored case IDs; combine with --resume to preserve the full output"); parser.add_argument("--requests",type=Path,default=REQUESTS_PATH); parser.add_argument("--output",type=Path,default=OUTPUT_PATH); parser.add_argument("--resume",action="store_true"); parser.add_argument("--checkpoint-every",type=int,default=25,help="Persist resumable output every N completed rows"); parser.add_argument("--refresh-rationales",action="store_true",help="Regenerate concise rationales from validated output metrics and rewrite CSV via the solution writer"); args=parser.parse_args()
    if args.checkpoint_every<1: parser.error("--checkpoint-every must be at least 1")
    if args.refresh_rationales:
        print(f"Regenerated rationales for {refresh_rationales(args.output)} plans via the solution writer.")
        return
    requests=data_access.requests(args.requests); requests=requests[:args.limit] if args.limit else requests
    targets=[r for r in requests if not args.case_id or r["case_id"] in set(args.case_id)]
    missing=set(args.case_id or [])-{r["case_id"] for r in requests}
    if missing: raise SystemExit(f"Unknown case IDs: {', '.join(sorted(missing))}")
    completed={}
    if args.resume and args.output.exists():
        with args.output.open(encoding="utf-8",newline="") as f:
            completed={r["case_id"]:r for r in csv.DictReader(f)}
    elif not args.resume:
        # Clear any previous output immediately so an interruption cannot make v1 look like the new run.
        write_csv([],args.output)
    todo=[r for r in targets if args.case_id or r["case_id"] not in completed]
    results={}; errors={}; budget_exhausted=False
    run_id=datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")+"-scored"
    run_trace_dir=TRACE_DIR/run_id; run_trace_dir.mkdir(parents=True,exist_ok=True)
    def checkpoint():
        checkpoint_plans=[]
        for original in requests:
            if original["case_id"] in results: checkpoint_plans.append(results[original["case_id"]])
            elif original["case_id"] in completed: checkpoint_plans.append(_plan_from_row(completed[original["case_id"]]))
        write_csv(checkpoint_plans,args.output)
    for index,req in enumerate(todo,1):
        if budget_exhausted:
            baseline=tools.propose_allocation(req); plan=deterministic_baseline_plan(req,baseline,"global or per-run budget cap already reached")
            trace=run_trace_dir/f"{req['case_id']}.jsonl"
            with trace.open("a",encoding="utf-8",newline="\n") as f:
                f.write(compact({"type":"baseline_proposal","result":baseline})+"\n")
                f.write(compact({"type":"budget_cap_fallback","reason":"global or per-run budget cap already reached","deterministic":True})+"\n")
            record_verified_metrics(plan,req,trace); record_deterministic_evidence(plan,trace)
            error="budget cap reached; remaining row completed deterministically"
        else:
            plan,_,error=process(req,run_trace_dir)
            if _run_budget_exhausted(error): budget_exhausted=True
        results[req["case_id"]]=plan
        if error: errors[req["case_id"]]=error
        print(f"{req['case_id']}: {'FAILED '+error if error else 'complete'}",flush=True)
        if index%args.checkpoint_every==0 or index==len(todo): checkpoint()
        if index%50==0:
            ledger=ledger_snapshot(); run_cost=ledger.get("runs",{}).get(run_id,{}).get("spent_usd",0.0)
            print(f"Progress {index}/{len(todo)} rows; run cost=${run_cost:.6f}; new-spend ledger=${ledger['total_usd']:.6f}/${ledger['global_cap_usd']:.2f}.",flush=True)
    allplans=[]
    for req in requests:
        if req["case_id"] in results: allplans.append(results[req["case_id"]])
        elif req["case_id"] in completed: allplans.append(_plan_from_row(completed[req["case_id"]]))
    write_csv(allplans,args.output)
    from scripts.run_tuning import summarize_trace_run
    summary=summarize_trace_run(run_trace_dir,[results[cid] for cid in results],errors,run_id,"scored")
    print(f"Wrote {len(allplans)} plans to {args.output}. Failures/fallbacks: {len(errors)}; deterministic cap completions: {summary['deterministic_completion_events']}; API calls: {summary['api_calls']}; cache hits: {summary['cache_hits']}; cost: ${summary['cost_usd_estimate']:.6f}; ledger total: ${ledger_snapshot()['total_usd']:.6f}; latency: {summary['latency_seconds']:.1f}s.")

if __name__=="__main__": main()

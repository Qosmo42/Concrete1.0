"""Bounded, resumable shadow planner run; never writes the scored output.csv."""
import argparse,csv,json
from collections import Counter
from datetime import datetime,timezone
from pathlib import Path
from agent import data_access,tools
from agent.config import CODE_DIR,TRACE_DIR,MAX_RUN_COST_USD,GLOBAL_COST_CAP_USD
from agent.guardrails import validate
from agent.llm import ledger_snapshot
from agent.run import process,write_csv,deterministic_baseline_plan,trace_source_ids
from agent.schema import OUTPUT_COLUMNS,Plan
from agent.output_builders import build_decision_metrics,build_evidence_refs

OUT=CODE_DIR/"evaluation"/"shadow_output.csv"

def _load_output(path):
    if not path.exists(): return {},[]
    with path.open(encoding="utf-8-sig",newline="") as f:
        reader=csv.DictReader(f); return {r["case_id"]:r for r in reader},reader.fieldnames or []

def _plan(row):
    return Plan(case_id=row["case_id"],**{k:json.loads(row[k]) if k.endswith("_json") else (float(row[k]) if k=="unallocated_budget_usd" else row[k]) for k in OUTPUT_COLUMNS[1:]})

def _historical_projection(ledger,case_count):
    scored=[run for name,run in ledger.get("runs",{}).items() if "scored" in name and run.get("cases")]
    if not scored: per_case=0.001
    else:
        run=max(scored,key=lambda x:x.get("spent_usd",0)); per_case=float(run.get("spent_usd",0))/max(1,len(run.get("cases",{})))
    # Allow 7x the prior one-call cost per case for extraction, tool steps, and prompt-size variance.
    return per_case*7*case_count

def _stops_remaining_cases(error):
    """Only exhausted run/global dollars stop future cases; a per-case cap is local."""
    message=str(error or "").casefold()
    return "global spend cap" in message or "per-run spend cap" in message

def _sources(trace_path):
    if not trace_path.exists(): return [],[]
    items=[json.loads(line) for line in trace_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    return items,trace_source_ids(items)

def main():
    parser=argparse.ArgumentParser(); parser.add_argument("--limit",type=int,default=100); parser.add_argument("--resume",action="store_true"); parser.add_argument("--preflight-only",action="store_true"); args=parser.parse_args()
    if args.limit<1 or args.limit>100: raise SystemExit("Shadow mode is limited to 100 cases.")
    requests=data_access.requests()[:args.limit]; ledger=ledger_snapshot(); projection=_historical_projection(ledger,len(requests)); available=GLOBAL_COST_CAP_USD-ledger["total_usd"]-ledger.get("reserved_usd",0)
    print(f"Preflight: cases={len(requests)}; projected=${projection:.4f}; per-run cap=${MAX_RUN_COST_USD:.2f}; global available=${available:.4f}; ledger=${ledger['total_usd']:.6f}/${GLOBAL_COST_CAP_USD:.2f}.",flush=True)
    if args.preflight_only: return
    if projection>1.00:
        raise SystemExit("Shadow projection exceeds $1.00; stopped before API calls pending confirmation.")
    if projection>MAX_RUN_COST_USD or projection>available:
        raise SystemExit("Shadow projection exceeds a configured ledger cap; stopped before API calls.")
    run_id=datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")+"-shadow"; trace_dir=TRACE_DIR/run_id; trace_dir.mkdir(parents=True,exist_ok=True)
    completed,header=_load_output(OUT) if args.resume else ({},[])
    if header and header!=OUTPUT_COLUMNS: raise SystemExit("Existing shadow output header mismatch; refusing resume.")
    plans={cid:_plan(row) for cid,row in completed.items()}; errors={}; error_counts=Counter(); disagreements=[]; violations=Counter(); baseline_violations=Counter(); mismatch_count=0; deterministic_count=0; cache_hits=0; lats=[]; api_calls_per_case=[]; successful_calls_per_case=[]; tool_calls_per_case=[]; interactive_tools_per_case=[]; verification_tools_per_case=[]; capped_tool_requests=0; budget_exhausted=False
    for index,req in enumerate(requests,1):
        if req["case_id"] in plans: continue
        trace=trace_dir/f"{req['case_id']}.jsonl"
        baseline=tools.propose_allocation(req)
        plan,error_msg=None,None; row_fallback=False
        if budget_exhausted:
            error_msg="budget cap reached; deterministic shadow completion"
            plan=deterministic_baseline_plan(req,baseline,error_msg)
            trace.write_text(json.dumps({"type":"baseline_proposal","result":baseline},separators=(",",":"))+"\n"+json.dumps({"type":"budget_cap_fallback","reason":error_msg,"deterministic":True},separators=(",",":"))+"\n",encoding="utf-8",newline="\n")
            deterministic_count+=1; row_fallback=True
        else:
            try:
                plan,usage,error_msg=process(req,trace_dir)
            except Exception as exc:
                error_msg=str(exc)
        items,sources=_sources(trace)
        extraction=next((x.get("constraints") for x in items if x.get("type")=="constraints_extracted"),None)
        if extraction is not None: baseline=tools.propose_allocation(req,extraction)
        baseline_refs=build_evidence_refs(req,build_decision_metrics(req,baseline.get("allocations",[])))
        if not any(x.get("type")=="tool_call" and x.get("tool")=="rank_candidates" for x in items):
            with trace.open("a",encoding="utf-8",newline="\n") as f:
                f.write(json.dumps({"type":"baseline_proposal","result":{"allocations":baseline.get("allocations",[]),"unallocated_budget_usd":baseline.get("unallocated_budget_usd"),"evidence_refs":baseline_refs},"deterministic":True},separators=(",",":"))+"\n")
            items,sources=_sources(trace)
        if plan is None:
            plan=deterministic_baseline_plan(req,baseline,error_msg or "planner error")
            deterministic_count+=1; row_fallback=True
        if error_msg:
            errors[req["case_id"]]=error_msg
            error_counts[error_msg.split(":",1)[0]]+=1
            if "budget cap reached" in error_msg.casefold() and not row_fallback:
                deterministic_count+=1; row_fallback=True
            if _stops_remaining_cases(error_msg):
                budget_exhausted=True
                if not row_fallback: deterministic_count+=1; row_fallback=True
        scopes=data_access.rows("case_scopes.sqlite","case_scopes",{"case_id":req["case_id"]})
        ads={a["ad_id"] for a in data_access.rows("ads.sqlite","ads") if a.get("campaign_id")==req["campaign_id"] and a.get("ad_source")=="campaign"}
        base_plan=deterministic_baseline_plan(req,baseline,"offline shadow ablation")
        baseline_sources=sources|{str(x.get("source_id")) for x in baseline_refs if x.get("source_id")}
        validation_sources=sources|{str(x.get("source_id")) for x in baseline_refs if x.get("source_id")}
        plan_errors=validate(plan,req,scopes,ads,validation_sources,extraction)
        if plan_errors: violations.update(plan_errors)
        base_errors=validate(base_plan,req,scopes,ads,baseline_sources,extraction)
        if base_errors: baseline_violations.update(base_errors)
        base_map={(a["ad_variant_id"],a["scope"]["scope_id"]):float(a["allocation_usd"]) for a in baseline.get("allocations",[])}
        actual_map={(a["ad_variant_id"],a["scope"]["scope_id"]):float(a["allocation_usd"]) for a in plan.allocations_json}
        if actual_map!=base_map:
            mismatch_count+=1
            severity=sum(abs(actual_map.get(p,0)-base_map.get(p,0)) for p in set(actual_map)|set(base_map))
            evidence=[x for x in items if x.get("type")=="tool_call" and x.get("tool") in {"query_performance","compare","inspect_creative","rank_candidates"}]
            disagreements.append({"case_id":req["case_id"],"severity_usd":severity,"baseline":baseline,"plan":plan.model_dump(mode="json"),"evidence":evidence[:6]})
        if trace.exists():
            api_calls_per_case.append(sum(x.get("type") in {"llm_call","llm_retry"} for x in items)); successful_calls_per_case.append(sum(x.get("type")=="llm_call" for x in items)); tool_calls_per_case.append(sum(x.get("type")=="tool_call" and not x.get("dispatch_capped") and not x.get("verification") for x in items)); interactive_tools_per_case.append(sum(x.get("type")=="tool_call" and not x.get("dispatch_capped") and not x.get("verification") and not str(x.get("result_id","")).endswith(":deterministic") for x in items)); verification_tools_per_case.append(sum(x.get("type")=="tool_call" and bool(x.get("verification")) for x in items)); capped_tool_requests+=sum(x.get("type")=="tool_call" and bool(x.get("dispatch_capped")) for x in items); cache_hits+=sum(x.get("type")=="cache_hit" for x in items)
            lats.extend(float(x.get("response",{}).get("latency_seconds",0)) for x in items if x.get("type")=="llm_call")
        plans[req["case_id"]]=plan
        if index%10==0 or index==len(requests):
            write_csv([plans[r["case_id"]] for r in requests if r["case_id"] in plans],OUT)
            ledger=ledger_snapshot(); run_cost=ledger.get("runs",{}).get(run_id,{}).get("spent_usd",0)
            print(f"Shadow progress {index}/{len(requests)}; run=${run_cost:.6f}; ledger=${ledger['total_usd']:.6f}; disagreements={mismatch_count}; violations={sum(violations.values())}.",flush=True)
    ordered=[plans[r["case_id"]] for r in requests if r["case_id"] in plans]
    write_csv(ordered,OUT)
    from scripts.run_tuning import summarize_trace_run
    summary=summarize_trace_run(trace_dir,ordered,errors,run_id,"shadow")
    ledger=ledger_snapshot(); run=ledger.get("runs",{}).get(run_id,{})
    disagreements.sort(key=lambda x:x["severity_usd"],reverse=True)
    report=["# Bounded shadow run", "",f"Run ID: `{run_id}`",f"Cases requested: {len(requests)}; output rows: {len(ordered)}; fresh trace directory: `{trace_dir}`",f"Model: pinned `{__import__('agent.config',fromlist=['PLANNER_MODEL']).PLANNER_MODEL}`; prompt version: `{__import__('agent.config',fromlist=['PROMPT_VERSION']).PROMPT_VERSION}`",f"Cost: ${run.get('spent_usd',0):.6f}; cost/case: ${run.get('spent_usd',0)/max(1,len(ordered)):.6f}; API attempts: {sum(api_calls_per_case)}; successful responses: {summary.get('api_calls',0)}; cache hits: {cache_hits}; tokens: {summary.get('tokens',{}).get('prompt',0)} prompt + {summary.get('tokens',{}).get('completion',0)} completion (+ {summary.get('tokens',{}).get('cached_prompt',0)} cached prompt, {summary.get('tokens',{}).get('cached_completion',0)} cached completion); latency: {summary.get('latency_seconds',0):.1f}s.",f"LLM/baseline allocation disagreements: {mismatch_count}/{len(ordered)}; guardrail violations: {sum(violations.values())}; baseline-only violations: {sum(baseline_violations.values())}; deterministic completion/fallback rows: {deterministic_count}.",f"Per case: {sum(api_calls_per_case)/max(1,len(api_calls_per_case)):.2f} API attempts; {sum(successful_calls_per_case)/max(1,len(successful_calls_per_case)):.2f} successful model responses; {sum(interactive_tools_per_case)/max(1,len(interactive_tools_per_case)):.2f} model-dispatched tools; {sum(tool_calls_per_case)/max(1,len(tool_calls_per_case)):.2f} model + deterministic bootstrap tool calls; {sum(verification_tools_per_case)/max(1,len(verification_tools_per_case)):.2f} post-plan verification queries. Explicitly rejected over-cap tool requests: {capped_tool_requests}.","", "## Errors", "",json.dumps(dict(error_counts),ensure_ascii=False,separators=(",",":")) if error_counts else "None.","", "## Ablation", "",f"Deterministic rule-only plan validation failures: {sum(baseline_violations.values())}; agent plus guardrail failures: {sum(violations.values())}. Baseline citation IDs from its deterministic evidence builder are counted as returned tool evidence.","", "## Largest allocation disagreements",""]
    for row in disagreements[:20]: report.append(f"### {row['case_id']} (allocation delta ${row['severity_usd']:.2f})\n\nBaseline: `{json.dumps(row['baseline'].get('allocations',[]),ensure_ascii=False,separators=(',',':'))}`; unallocated `{row['baseline'].get('unallocated_budget_usd')}`.\n\nAgent: `{json.dumps(row['plan'].get('allocations_json',[]),ensure_ascii=False,separators=(',',':'))}`; unallocated `{row['plan'].get('unallocated_budget_usd')}`.\n\nEvidence: `{json.dumps(row['evidence'],ensure_ascii=False,separators=(',',':'))}`\n")
    out=CODE_DIR/"evaluation"/"shadow_report.md"; out.write_text("\n".join(report)+"\n",encoding="utf-8",newline="\n")
    print(f"Completed {len(ordered)}/{len(requests)} shadow cases; output={OUT}; report={out}; run cost=${run.get('spent_usd',0):.6f}; ledger total=${ledger['total_usd']:.6f}.",flush=True)

if __name__=="__main__": main()

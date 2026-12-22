"""Run only the deterministic 27-row tuning partition and compare to worked plans."""
import csv, json
from datetime import datetime, timezone
from pathlib import Path
from agent.config import CODE_DIR, DATA_DIR, TRACE_DIR
from agent.run import process,write_csv
from agent.guardrails import conservative
from agent.llm import ledger_snapshot

RATES={"gpt-4o-mini-2024-07-18":(0.15,0.60)}

def trace_case_cost(path):
    cost=0.0
    if not path.exists(): return cost
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip(): continue
        row=json.loads(line)
        if row.get("type")=="llm_call":
            usage=row.get("response",{}).get("usage",{}); model=row.get("response",{}).get("model")
            rates=RATES.get(model)
            if rates: cost+=(usage.get("prompt_tokens",0)*rates[0]+usage.get("completion_tokens",0)*rates[1])/1_000_000
    return cost

def summarize_trace_run(trace_dir, plans, errors, run_id, partition):
    """Write one fresh machine-readable usage and repair summary per eval run."""
    summary={"run_id":run_id,"partition":partition,"cases":len(plans),"tokens":{"prompt":0,"completion":0,"cached_prompt":0,"cached_completion":0},"api_calls":0,"cache_hits":0,"cost_usd_estimate":0.0,"latency_seconds":0.0,"guardrail_violation_events":0,"repair_events":0,"fallback_events":0,"deterministic_completion_events":0,"deviation_events":0,"deviation_proposals":0,"accepted_deviations":0,"reverted_deviations":0,"case_costs_usd":{},"errors":errors}
    for path in trace_dir.glob("*.jsonl"):
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip(): continue
            row=json.loads(line); kind=row.get("type")
            if kind=="llm_call":
                resp=row.get("response",{}); usage=resp.get("usage",{}); model=resp.get("model")
                summary["api_calls"]+=1
                summary["tokens"]["prompt"]+=usage.get("prompt_tokens",0); summary["tokens"]["completion"]+=usage.get("completion_tokens",0)
                summary["latency_seconds"]+=resp.get("latency_seconds",0.0)
                if model in RATES: summary["cost_usd_estimate"]+=(usage.get("prompt_tokens",0)*RATES[model][0]+usage.get("completion_tokens",0)*RATES[model][1])/1_000_000
            elif kind=="cache_hit":
                summary["cache_hits"]+=1; usage=row.get("usage",{})
                summary["tokens"]["cached_prompt"]+=usage.get("prompt_tokens",0); summary["tokens"]["cached_completion"]+=usage.get("completion_tokens",0)
            elif kind=="guardrail":
                summary["guardrail_violation_events"]+=len(row.get("errors",[]))
            elif kind=="line_repair": summary["repair_events"]+=1
            elif kind in {"baseline_restored","forced_final_failure","budget_cap_fallback"}:
                summary["fallback_events"]+=1
                if kind=="budget_cap_fallback": summary["deterministic_completion_events"]+=1
            elif kind=="deviation_accepted": summary["accepted_deviations"]+=1
            elif kind=="deviation_reverted": summary["reverted_deviations"]+=1; summary["fallback_events"]+=1
            elif kind=="baseline_comparison" and row.get("deviated"): summary["deviation_events"]+=1
            elif kind=="deviation_proposed_not_applied": summary["deviation_proposals"]+=1
    for path in trace_dir.glob("case_*.jsonl"): summary["case_costs_usd"][path.stem]=round(trace_case_cost(path),8)
    summary["ledger_total_usd"]=ledger_snapshot()["total_usd"]
    out=trace_dir/"run_summary.json"; out.write_text(json.dumps(summary,indent=2)+"\n",encoding="utf-8",newline="\n")
    return summary

def main():
    import argparse
    parser=argparse.ArgumentParser(); parser.add_argument("--heldout",action="store_true"); parser.add_argument("--limit",type=int,help="Run only the first N cases of the selected partition"); args=parser.parse_args()
    sample=list(csv.DictReader((DATA_DIR/"sample_marketing_requests.csv").open(encoding="utf-8-sig",newline="")))
    expected={r["case_id"]:r for r in csv.DictReader((DATA_DIR/"sample_output.csv").open(encoding="utf-8-sig",newline=""))}
    ordered=sorted(sample,key=lambda r:r["case_id"]); tuning=ordered[27:] if args.heldout else ordered[:27]
    if args.limit: tuning=tuning[:args.limit]
    plans=[]
    run_id=datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")+("-heldout" if args.heldout else "-tuning")
    run_trace_dir=TRACE_DIR/run_id; run_trace_dir.mkdir(parents=True,exist_ok=True)
    errors={}
    for req in tuning:
        try: plan,_,error=process(req,run_trace_dir)
        except Exception as exc: error=str(exc); plan=conservative(req,f"sample run failed: {exc}")
        if error: errors[req["case_id"]]=error
        plans.append(plan)
        print(f"{req['case_id']}: allocations={len(plan.allocations_json)}; status={error or 'complete'}",flush=True)
        if error and "cap" in str(error).lower(): break
    out=CODE_DIR/"evaluation"/("heldout_predictions.csv" if args.heldout else "tuning_predictions_v3.csv"); write_csv(plans,out)
    actual={r["case_id"]:r for r in csv.DictReader(out.open(encoding="utf-8",newline=""))}
    allocation_matches=amount_matches=unallocated_matches=zeros=0
    processed={p.case_id for p in plans}; tuning=[r for r in tuning if r["case_id"] in processed]
    for req in tuning:
        cid=req["case_id"]; exp=json.loads(expected[cid]["allocations_json"]); got=json.loads(actual[cid]["allocations_json"])
        ep={(x["ad_variant_id"],x["scope"]["scope_id"]) for x in exp}; gp={(x["ad_variant_id"],x["scope"]["scope_id"]) for x in got}
        allocation_matches+=ep==gp
        amounts={(x["ad_variant_id"],x["scope"]["scope_id"]):float(x["allocation_usd"]) for x in exp}; gamounts={(x["ad_variant_id"],x["scope"]["scope_id"]):float(x["allocation_usd"]) for x in got}
        amount_matches+=ep==gp and all(abs(amounts[p]-gamounts[p])<=0.01 for p in ep)
        unallocated_matches+=abs(float(expected[cid]["unallocated_budget_usd"])-float(actual[cid]["unallocated_budget_usd"]))<=0.01
        zeros+=not bool(got)
    summary=summarize_trace_run(run_trace_dir,plans,errors,run_id,"heldout" if args.heldout else "tuning")
    print(f"{'Held-out' if args.heldout else 'Tuning'} n={len(tuning)}; zero allocations={zeros}/{len(tuning)} ({zeros/len(tuning):.1%}); allocation-set match={allocation_matches}/{len(tuning)}; amount match={amount_matches}/{len(tuning)}; unallocated match={unallocated_matches}/{len(tuning)}; deviations={summary['deviation_events']}; guardrail violations={summary['guardrail_violation_events']}; cost=${summary['cost_usd_estimate']:.6f}; ledger=${summary['ledger_total_usd']:.6f}; trace_run_id={run_id}; summary={run_trace_dir/'run_summary.json'}")
    for case_id,cost in summary["case_costs_usd"].items(): print(f"case cost {case_id}: ${cost:.6f}")
    if args.limit and args.limit<=5 and not args.heldout and tuning:
        projection=summary["cost_usd_estimate"]*500/len(tuning)
        print(f"pilot projection: ${projection:.6f} for 500 scored cases from {len(tuning)} cases; exceeds $2: {projection>2.00}")

if __name__=="__main__": main()

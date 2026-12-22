"""Run deterministic output/trace checks and optional model, sample and adversarial evals."""
import argparse,csv,json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor,as_completed
from agent.config import CODE_DIR,REPO_ROOT,TRACE_DIR,SETTINGS
from agent.data_access import requests
from agent.schema import OUTPUT_COLUMNS
from agent.guardrails import validate
from agent.guardrails import conservative
from agent import data_access
from agent.llm import BudgetCapReached,ledger_snapshot
from .checks import evaluate_trace,check_output_row
from .judge import judge_claims
from .numeric_claims import numeric_claim_check

def load_csv(path):
    with path.open(encoding="utf-8-sig",newline="") as f: return list(csv.DictReader(f))

def json_norm(value):
    try: return json.dumps(json.loads(value),ensure_ascii=False,sort_keys=True,separators=(",",":"))
    except Exception: return value

def sample_eval(sample_rows, predictions):
    expected={r["case_id"]:r for r in sample_rows}; actual={r["case_id"]:r for r in predictions}
    result={}; n=len(expected)
    def key(item): return (item.get("ad_variant_id") or item.get("ad_id"),(item.get("scope") or {}).get("scope_id") if isinstance(item.get("scope"),dict) else item.get("scope_id"))
    def arms(item): return tuple(sorted(str(x.get("arm_id") or x.get("arm")) if isinstance(x,dict) else str(x) for x in item.get("arms",[])))
    for col in OUTPUT_COLUMNS:
        correct=0
        for cid,e in expected.items():
            if cid not in actual: continue
            a=actual[cid]
            if col=="allocations_json":
                ex=json.loads(e[col]); ac=json.loads(a[col]); es={key(x) for x in ex}; ass={key(x) for x in ac}
                correct+=es==ass
            elif col=="unallocated_budget_usd":
                try: correct+=abs(float(e[col])-float(a[col]))<=0.01
                except (TypeError,ValueError): pass
            elif col=="decision_metrics_json":
                ex=json.loads(e[col]); ac=json.loads(a[col]); em={key(x):x for x in ex}; am={key(x):x for x in ac}; good=set(em)==set(am)
                for pair in set(em)&set(am):
                    for group in ("primary","secondary"):
                        x=em[pair].get(group,{}); y=am[pair].get(group,{})
                        good &= all(x.get(k)==y.get(k) for k in ("name","unit","status","operator","meets_limit","limit") if k in x)
                        if "value" in x:
                            try: good &= abs(float(x["value"])-float(y.get("value")))<=0.02
                            except (TypeError,ValueError): good &= x.get("value")==y.get("value")
                correct+=good
            elif col=="evidence_refs_json":
                correct+= {x.get("source_id") for x in json.loads(e[col])}<={x.get("source_id") for x in json.loads(a[col])}
            elif col=="creative_recommendations_json":
                correct+= {(x.get("ad_variant_id") or x.get("ad_id"),x.get("element")) for x in json.loads(e[col])}<={(x.get("ad_variant_id") or x.get("ad_id"),x.get("element")) for x in json.loads(a[col])}
            elif col=="comparisons_json":
                actual_comps=json.loads(a[col]); good=True
                for x in json.loads(e[col]):
                    good &= any(y.get("status")==x.get("status") and arms(y)==arms(x) and (not x.get("metric") or y.get("metric")==x.get("metric")) for y in actual_comps)
                correct+=good
            else: correct+=e[col].strip()==a[col].strip()
        result[col]={"correct":int(correct),"total":n,"accuracy":correct/n if n else None}
    if "allocations_json" in result:
        amounts=0
        for cid,e in expected.items():
            if cid not in actual: continue
            ex=json.loads(e["allocations_json"]); ac=json.loads(actual[cid]["allocations_json"]); em={key(x):float(x["allocation_usd"]) for x in ex}; am={key(x):float(x["allocation_usd"]) for x in ac}
            amounts+=set(em)==set(am) and all(abs(em[p]-am[p])<=0.01 for p in em)
        result["allocation_amounts"]={"correct":int(amounts),"total":n,"accuracy":amounts/n if n else None}
    return result

def main():
    parser=argparse.ArgumentParser(); parser.add_argument("--judge",action="store_true",help="Run the LLM claim-support judge for at most 100 scored traces"); parser.add_argument("--judge-limit",type=int,default=100,help="Limit judge calls (hard maximum 100)"); parser.add_argument("--samples",action="store_true",help="Run all sample requests and compare each output column to the worked plans"); parser.add_argument("--adversarial",action="store_true",help="Run the offline synthetic adversarial suite"); args=parser.parse_args()
    if args.judge_limit<0 or args.judge_limit>100: parser.error("--judge-limit must be between 0 and 100")
    out=REPO_ROOT/"output.csv"; report=CODE_DIR/"evaluation"/"evaluation.md"
    if not out.exists(): raise SystemExit("Run the agent first to create output.csv")
    rows=load_csv(out); plans={r["case_id"]:r for r in rows}; reqs=requests(); req_map={r["case_id"]:r for r in reqs}
    verdicts=[]; retrieval={"brief":0,"performance":0}; valid=0; numeric_ok=0; numeric_failures=[]; judge_count=0; judge_unavailable=0; judge_errors={}; judge_results={}; judge_budget_stopped=False
    judge_run_dir=None; judge_run_id=None
    if args.judge:
        from datetime import datetime,timezone
        judge_run_id=datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")+"-judge"; judge_run_dir=TRACE_DIR/judge_run_id; judge_run_dir.mkdir(parents=True,exist_ok=True)
    for req in reqs:
        row=plans.get(req["case_id"]); trace_path=TRACE_DIR/f"{req['case_id']}.jsonl"; t=evaluate_trace(trace_path) if trace_path.exists() else {}
        errors=[] if row else ["missing output row"]
        if row:
            errors.extend(check_output_row(row,req))
            if row["case_id"]!=req["case_id"]: errors.append("case_id mismatch")
            try:
                numeric=numeric_claim_check(row["rationale"],json.loads(row["decision_metrics_json"]))
                numeric_ok+=int(numeric["supported"])
                if not numeric["supported"]: numeric_failures.append((req["case_id"],numeric["unsupported"]))
            except Exception as exc: numeric_failures.append((req["case_id"],[f"numeric check error: {exc}"]))
        if t.get("retrieved_brief"): retrieval["brief"]+=1
        if t.get("retrieved_performance"): retrieval["performance"]+=1
        trace_data=[]
        if trace_path.exists():
            for line in trace_path.read_text(encoding="utf-8").splitlines():
                item=json.loads(line)
                if item.get("type")=="tool_call": trace_data.append({"tool":item["tool"],"arguments":item.get("arguments"),"result_id":item.get("result_id"),"result":item.get("result")})
        judge_result=None
        if args.judge and row and judge_count<args.judge_limit and not judge_budget_stopped:
            try:
                judge_results[req["case_id"]]=judge_claims(req["case_id"],req,row["rationale"],trace_data,judge_run_dir/f"{req['case_id']}.jsonl")
            except Exception as exc:
                judge_unavailable+=1; judge_errors[req["case_id"]]=str(exc); judge_results[req["case_id"]]={"supported":None,"contradicted_claims":[],"summary":"Judge unavailable","judge_error":str(exc)}
                judge_budget_stopped=isinstance(exc,BudgetCapReached)
            judge_count+=1
        is_pass=bool(row and t.get("had_final") and t.get("had_guardrail") and not t.get("guardrail_errors") and not errors)
        if is_pass: valid+=1
        j=judge_results.get(req["case_id"])
        if j and j.get("supported") is False:
            errors=errors+["LLM judge found contradicted claims: "+json.dumps(j.get("contradicted_claims",[]),ensure_ascii=False)]
        verdicts.append((req["case_id"],"PASS" if is_pass and not (j and j.get("supported") is False) else "FAIL",errors or ["Output structure, evidence retrieval and trace checks passed."],t,j))
    judged=[r for r in judge_results.values() if r.get("supported") is not None]
    judge_supported=sum(bool(r.get("supported")) for r in judged)
    judge_rate=f"{judge_supported/len(judged):.1%}" if judged else "n/a"
    contradicted=[(cid,claim) for cid,result in judge_results.items() for claim in result.get("contradicted_claims",[])]
    lines=["# Evaluation results","",f"Scored requests: {len(reqs)}; output rows: {len(rows)}; structurally valid and trace-complete: {valid}.",f"Brief retrieval: {retrieval['brief']}/{len(reqs)}. Performance retrieval: {retrieval['performance']}/{len(reqs)}.",f"Rationale numeric check: {numeric_ok}/{len(reqs)} rows have no numeric claim outside decision_metrics_json; unsupported cases: {len(numeric_failures)}.",f"Judge calls: {judge_count}; available verdicts: {len(judged)}; unavailable: {judge_unavailable}; supported: {judge_supported}/{len(judged)} ({judge_rate}); specific contradicted claims: {len(contradicted)}.","","## Contradicted claims","",*[f"- `{cid}`: {claim.get('claim')} — `{claim.get('evidence_ref')}`: {claim.get('reason')}" for cid,claim in contradicted],"","## Per-case verdicts",""]
    for cid,claims in numeric_failures[:10]: lines.append(f"- `{cid}` numeric claims not found in decision metrics: {claims}")
    for cid,status,errors,t,j in verdicts:
        detail="; ".join(errors)
        if j: detail+=f"; judge={j.get('summary','')}"
        if j and j.get("judge_error"): detail+=f"; judge_error={j['judge_error']}"
        lines.append(f"- `{cid}` — **{status}**. {detail} (brief={t.get('retrieved_brief',False)}, performance={t.get('retrieved_performance',False)})")
    sample_path=CODE_DIR/"evaluation"/"sample_predictions.csv"
    if args.samples:
        from agent.planner import plan_one
        from agent.run import write_csv
        sample_requests=load_csv(data_access.DATA_DIR/"sample_marketing_requests.csv")
        by_id={}
        with ThreadPoolExecutor(max_workers=SETTINGS.concurrency) as pool:
            future_map={pool.submit(plan_one,req,TRACE_DIR/f"sample-{req['case_id']}.jsonl"):req["case_id"] for req in sample_requests}
            req_by_id={r["case_id"]:r for r in sample_requests}
            for future in as_completed(future_map):
                cid=future_map[future]
                try: by_id[cid]=future.result()[0]
                except Exception as exc: by_id[cid]=conservative(req_by_id[cid],f"sample evaluation could not complete: {exc}")
        predicted=[by_id[r["case_id"]] for r in sample_requests]
        write_csv(predicted,sample_path)
        comparison=sample_eval(load_csv(data_access.DATA_DIR/"sample_output.csv"),load_csv(sample_path))
        lines += ["","## Sample worked-plan column accuracy","","Allocation sets use exact pair matching; amounts and unallocated budget use $0.01 tolerance; metric values use numeric tolerance; remaining columns use structural inclusion.","","| Column | Structural/numeric matches | Rows | Accuracy |","|---|---:|---:|---:|"]
        for col,v in comparison.items(): lines.append(f"| {col} | {v['correct']} | {v['total']} | {v['accuracy']:.1%} |")
    else: lines += ["","## Sample worked-plan column accuracy","","Not run. Use `python -m evals.run_evals --samples` after the three-request cost pilot."]
    if args.adversarial:
        from datetime import datetime,timezone
        adv_run_id=datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")+"-adversarial"; adv_trace_dir=TRACE_DIR/adv_run_id; adv_trace_dir.mkdir(parents=True,exist_ok=True)
        from evals.adversarial_checks import run_cases
        for result in run_cases():
            with (adv_trace_dir/f"{result['case_id']}.jsonl").open("w",encoding="utf-8",newline="\n") as f: f.write(json.dumps({"type":"adversarial_result",**result},ensure_ascii=False,separators=(",",":"))+"\n")
            lines.append(f"- `{result['case_id']}` adversarial **{'PASS' if result['passed'] else 'FAIL'}**: reason: {result['reason']}; expected behavior: {result['expected']}.")
        from scripts.run_tuning import summarize_trace_run
        adv_summary=summarize_trace_run(adv_trace_dir,[],{},adv_run_id,"adversarial")
        lines.append(f"Adversarial run ID: {adv_run_id}; cost: ${adv_summary['cost_usd_estimate']:.6f}; ledger total: ${adv_summary['ledger_total_usd']:.6f}.")
    else: lines += ["","## Adversarial set","","Not run. Use `python -m evals.run_evals --adversarial`; this suite runs offline."]
    if judge_run_dir:
        from scripts.run_tuning import summarize_trace_run
        judge_summary=summarize_trace_run(judge_run_dir,[],judge_errors,judge_run_id,"judge")
        lines += ["",f"Judge run ID: {judge_run_id}; calls attempted: {judge_count}; unavailable: {judge_unavailable}; budget stopped: {judge_budget_stopped}; cost: ${judge_summary['cost_usd_estimate']:.6f}; ledger total: ${judge_summary['ledger_total_usd']:.6f}; summary: `{judge_run_dir/'run_summary.json'}`."]
    lines += ["","Claim support is evaluated from cited tool records by the optional LLM judge. Deterministic checks cover JSON arrays, budget reconciliation, campaign ads, eligible scopes, valid source IDs, and trace retrieval. Run with `--judge` to score claim support."]
    report.write_text("\n".join(lines)+"\n",encoding="utf-8",newline="\n")
    print(f"Wrote {len(verdicts)} scored verdicts to {report}; structurally valid/trace-complete={valid}/{len(reqs)}; judge calls={judge_count}; ledger total=${ledger_snapshot()['total_usd']:.6f}.")
if __name__=="__main__": main()

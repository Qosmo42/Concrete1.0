"""Offline candidate-reason and scored-output invariant audit; never used at runtime."""
import argparse, csv, json, re
from collections import Counter, defaultdict
from pathlib import Path
from agent import data_access
from agent.allocator import propose_allocation
from agent.config import CODE_DIR, OUTPUT_PATH, TRACE_DIR
from agent.guardrails import validate
from agent.run import trace_source_ids
from agent.schema import OUTPUT_COLUMNS, Plan
from .numeric_claims import numeric_claim_check
from .checks import check_output_row

def _load(path):
    with path.open(encoding="utf-8-sig",newline="") as f:
        reader=csv.DictReader(f); return reader.fieldnames or [],list(reader)

def _pairs(allocations):
    return {(a.get("ad_variant_id"),(a.get("scope") or {}).get("scope_id")):float(a.get("allocation_usd",0)) for a in allocations}

def main():
    parser=argparse.ArgumentParser(); parser.add_argument("--output",type=Path,default=OUTPUT_PATH); parser.add_argument("--report",type=Path); parser.add_argument("--max-cases",type=int); args=parser.parse_args()
    requests=data_access.requests(); requests=requests[:args.max_cases] if args.max_cases else requests
    expected_path=data_access.DATA_DIR/"sample_output.csv"; _,samples=_load(expected_path); sample_by={r["case_id"]:r for r in samples}
    tuning_requests=sorted(data_access.requests(data_access.DATA_DIR/"sample_marketing_requests.csv"),key=lambda x:x["case_id"])[:27]
    header,rows=_load(args.output); outputs={r["case_id"]:r for r in rows}; row_ids=[r.get("case_id") for r in rows]
    duplicate_ids=sorted(cid for cid,n in Counter(row_ids).items() if cid and n>1)
    reason_all=Counter(); reason_sample=Counter(); mismatch_types=Counter(); overfunding_reasons=Counter(); overfunding_examples=[]; zero_baseline_objectives=Counter(); zero_output_objectives=Counter(); overfunding_by_objective=Counter(); sample_zero=Counter(); sample_total=Counter(); numbers=[]; violations=[]
    trace_dirs=[p for p in TRACE_DIR.glob("*scored") if p.is_dir()]
    trace_dir=max(trace_dirs,key=lambda p:p.stat().st_mtime_ns) if trace_dirs else None
    for request in requests:
        row=outputs.get(request["case_id"])
        if not row:
            violations.append(f"{request['case_id']}: missing output row"); continue
        try:
            plan=Plan(case_id=row["case_id"],**{k:json.loads(row[k]) if k.endswith("_json") else (float(row[k]) if k=="unallocated_budget_usd" else row[k]) for k in OUTPUT_COLUMNS[1:]})
            errors=check_output_row(row,request)
            trace_path=(trace_dir/f"{request['case_id']}.jsonl") if trace_dir else None
            sources=set(); items=[]
            if trace_path and trace_path.exists():
                items=[json.loads(line) for line in trace_path.read_text(encoding="utf-8").splitlines() if line.strip()]
                sources=trace_source_ids(items)
            constraints=next((x.get("constraints") for x in items if x.get("type")=="constraints_extracted"),None)
            baseline=propose_allocation(request,constraints)
            reason_all.update(x.get("reason","unspecified") for x in baseline.get("excluded_candidates",[]))
            scopes=data_access.rows("case_scopes.sqlite","case_scopes",{"case_id":request["case_id"]})
            ads={a["ad_id"] for a in data_access.rows("ads.sqlite","ads") if a.get("campaign_id")==request["campaign_id"] and a.get("ad_source")=="campaign"}
            errors.extend(validate(plan,request,scopes,ads,sources,constraints))
            if not trace_path or not trace_path.exists(): errors.append("scored trace missing; citation provenance unavailable")
            numeric=numeric_claim_check(plan.rationale,plan.decision_metrics_json)
            if not numeric["supported"]: numbers.append((request["case_id"],numeric["unsupported"],plan.rationale,plan.decision_metrics_json))
            if not baseline.get("allocations"): zero_baseline_objectives[request.get("objective","unknown")]+=1
            if not plan.allocations_json: zero_output_objectives[request.get("objective","unknown")]+=1
            expected_pairs=_pairs(baseline.get("allocations",[])); actual_pairs=_pairs(plan.allocations_json)
            if set(actual_pairs)-set(expected_pairs):
                extras=set(actual_pairs)-set(expected_pairs); mismatch_types["output_overfunded_candidate_vs_baseline"]+=len(extras)
                excluded={(x.get("ad_id"),x.get("scope_id")):x.get("reason","unclassified") for x in baseline.get("excluded_candidates",[])}
                ranked={(x.get("ad_id"),x.get("scope_id")) for x in baseline.get("ranked_candidates",[])}
                for pair in extras:
                    reason=excluded.get(pair,"eligible_but_not_selected_by_baseline" if pair in ranked else "not_in_baseline_candidate_set")
                    overfunding_reasons[reason]+=1
                    overfunding_by_objective[request.get("objective","unknown")]+=1
                    if len(overfunding_examples)<5: overfunding_examples.append((request["case_id"],pair,actual_pairs[pair],reason))
            if set(expected_pairs)-set(actual_pairs): mismatch_types["output_underfunded_candidate_vs_baseline"]+=len(set(expected_pairs)-set(actual_pairs))
            for pair in set(expected_pairs)&set(actual_pairs):
                if actual_pairs[pair]>expected_pairs[pair]+0.01:
                    mismatch_types["amount_above_deterministic_cap"]+=1
                    if len(overfunding_examples)<5: overfunding_examples.append((request["case_id"],pair,actual_pairs[pair],f"above baseline ${expected_pairs[pair]:g}"))
                elif actual_pairs[pair]<expected_pairs[pair]-0.01: mismatch_types["amount_below_baseline"]+=1
            causal_words=re.search(r"\b(?:caused|causes|causal effect|led to|resulted in)\b",plan.rationale,re.I)
            if causal_words and not any(x.get("causal_claim_allowed") is True for x in plan.comparisons_json): errors.append("causal rationale wording has no allowed comparison")
            if any(x.get("causal_claim_allowed") is True for x in plan.comparisons_json):
                traced=any(i.get("type")=="tool_call" and i.get("tool")=="compare" and isinstance(i.get("result"),dict) and i["result"].get("causal_claim_allowed") is True for i in items)
                if not traced: errors.append("causal comparison has no supporting compare result in the trace")
            violations.extend(f"{request['case_id']}: {e}" for e in errors)
        except Exception as exc:
            violations.append(f"{request['case_id']}: audit error: {exc}")
    request_ids={r["case_id"] for r in requests}
    violations.extend(f"duplicate output case ID: {cid}" for cid in duplicate_ids)
    violations.extend(f"unexpected output case ID: {cid}" for cid in sorted(set(outputs)-request_ids))
    zero=sum(not json.loads(r["allocations_json"]) for r in rows)
    sample_expected_zero=sum(not json.loads(r["allocations_json"]) for r in samples)
    for request in tuning_requests:
        expected_row=sample_by.get(request["case_id"])
        if not expected_row: continue
        baseline=propose_allocation(request)
        reason_sample.update(x.get("reason","unspecified") for x in baseline.get("excluded_candidates",[]))
        expected=json.loads(expected_row["allocations_json"]); sample_total["cases"]+=1
        if not expected: sample_zero["expected_zero"]+=1; sample_zero[request.get("objective","unknown")]+=1
        if not baseline.get("allocations"): sample_zero["baseline_zero"]+=1
        e_pairs=_pairs(expected); b_pairs=_pairs(baseline.get("allocations",[]))
        for pair in sorted(set(e_pairs)-set(b_pairs)): mismatch_types["tuning_expected_candidate_excluded"]+=1
    lines=["# Offline external-review audit", "", f"Cases audited: {len(requests)}; CSV rows: {len(rows)}; exact header: {header==OUTPUT_COLUMNS}; exact case ID set: {set(outputs)==request_ids}; duplicate IDs: {len(duplicate_ids)}; zero allocations: {zero}/{len(rows)} ({zero/max(1,len(rows)):.1%})", f"Worked-plan zero rate: {sample_expected_zero}/{len(samples)} ({sample_expected_zero/max(1,len(samples)):.1%}); scored output zero rate: {zero}/{len(rows)} ({zero/max(1,len(rows)):.1%}).", "Tuning-only sample baseline check; held-out validation data was inspected more than once previously and was intentionally not reevaluated or used to tune this branch.", f"Candidate exclusion reasons (scored cases): `{dict(reason_all)}`", f"Candidate exclusion reasons (27 tuning requests): `{dict(reason_sample)}`", f"Tuning zero-allocation cases: expected={sample_zero['expected_zero']}/{sample_total['cases']}; baseline={sample_zero['baseline_zero']}/{sample_total['cases']}; expected-zero objectives={dict(sample_zero)}`", f"Sample-vs-baseline/output mismatch categories: `{dict(mismatch_types)}`", f"Output overfunding explanations: `{dict(overfunding_reasons)}`", f"Overfunding by request objective: `{dict(overfunding_by_objective)}`", f"Baseline zero allocations by objective: `{dict(zero_baseline_objectives)}`", f"Preserved v3 output zero allocations by objective: `{dict(zero_output_objectives)}`", f"Output rows with validation violations: {len(violations)}", f"Unsupported rationale numeric claims: {len(numbers)}", ""]
    if overfunding_examples:
        lines.extend(["## First overfunding examples", ""])
        lines.extend(f"- {case}: {pair[0]}/{pair[1]} output=${amount:g}; {reason}" for case,pair,amount,reason in overfunding_examples)
    lines.extend("- "+x for x in violations[:50])
    if numbers:
        lines.extend(["", "## Numeric claim examples", ""])
        for case,unsupported,rationale,metrics in numbers[:3]: lines.append(f"- {case}: unsupported {unsupported}; rationale={rationale}; metrics={json.dumps(metrics,ensure_ascii=False)}")
    out=args.report or (CODE_DIR/"evaluation"/"review_audit.md"); out.write_text("\n".join(lines)+"\n",encoding="utf-8",newline="\n")
    print(f"Wrote {out}; audited={len(requests)}; reasons={dict(reason_all)}; mismatches={dict(mismatch_types)}; guardrail/schema errors={len(violations)}; numeric unsupported={len(numbers)}; zero={zero}/{len(rows)}")
    if violations: print("First violations:",*violations[:10],sep="\n- ")
    if numbers:
        print("Unsupported numeric examples:")
        for row in numbers[:3]: print(row[0],row[1],row[2])

if __name__=="__main__": main()

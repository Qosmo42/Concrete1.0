"""Fast, local, deterministic allocation baseline for sample diagnostics."""
import csv, json
from pathlib import Path
from agent import data_access, tools

ROOT=Path(__file__).resolve().parents[2]
SAMPLE_REQ=ROOT/"dataset"/"sample_marketing_requests.csv"
SAMPLE_OUT=ROOT/"dataset"/"sample_output.csv"
OUT=Path(__file__).resolve().parents[1]/"evaluation"/"tuning_diff.md"

def allocation_set(items):
    """Normalize contract-compatible variants without depending on key nesting."""
    pairs={}
    for x in items:
        ad=x.get("ad_variant_id") or x.get("ad_id")
        scope=x.get("scope")
        sid=(scope.get("scope_id") if isinstance(scope,dict) else None) or x.get("scope_id") or x.get("scope.scope_id")
        if ad and sid:
            pairs[(str(ad),str(sid))]=float(x.get("allocation_usd",0) or 0)
    return pairs

def tuning_requests():
    return sample_requests()[:27]

def sample_requests():
    rows=list(csv.DictReader(SAMPLE_REQ.open(encoding="utf-8-sig",newline="")))
    return sorted(rows,key=lambda x:x["case_id"])

def settled_candidates(req):
    cid=req["case_id"]; as_of=req["as_of"]
    scopes=data_access.rows("case_scopes.sqlite","case_scopes",{"case_id":cid})
    campaign_ads=[a for a in data_access.rows("ads.sqlite","ads") if a.get("campaign_id")==req["campaign_id"] and a.get("ad_source")=="campaign"]
    limits=data_access.rows("ad_limits.sqlite","ad_limits")
    performance=tools.query_performance(cid,as_of,{"eligible_only":False})
    group_map={(g.get("group",{}).get("ad_id"),g.get("group",{}).get("scope_id")):g for g in performance.get("groups",[])}
    results=[]
    for scope in scopes:
        for ad in campaign_ads:
            g=group_map.get((ad["ad_id"],scope["scope_id"]))
            eligible=scope.get("eligible")==1
            if not eligible and not g: continue
            n=(g or {}).get("outcomes",{}).get(req["success_event"],0)
            spend=(g or {}).get("spend_usd",0)
            sec=(g or {}).get("secondary_metrics",{}).get(req["secondary_metric"])
            pending_out=req["success_event"] in (g or {}).get("pending_outcome_events",[])
            pending_sec=req["secondary_metric"] in (g or {}).get("pending_secondary_metrics",[])
            op=req["secondary_operator"]; threshold=float(req["secondary_limit_pct"])
            rate=sec.get("rate_pct") if sec else None
            meets=(rate<=threshold if op=="<=" else rate>=threshold if rate is not None else False) if rate is not None else None
            active=[x for x in limits if x.get("ad_id")==ad["ad_id"] and x.get("scope_id")==scope["scope_id"] and x.get("effective_on") and x["effective_on"]<=as_of and x.get("reported_on") and x["reported_on"]<=as_of]
            approval=max(active,key=lambda x:(x["reported_on"],x["effective_on"])) if active else None
            objective=req["objective"]
            value=(spend/n if n else None) if objective=="cost_per_outcome" else ((float(req.get("outcome_value_usd") or 0)-float(req.get("incentive_cost_usd") or 0))*n-spend) if objective=="net_value" else n
            results.append({"ad_id":ad["ad_id"],"scope_id":scope["scope_id"],"eligible":eligible,"spend":round(spend,2),"outcomes":n,"objective_value":value,"secondary_rate":round(rate,2) if rate is not None else None,"secondary_status":"pending" if pending_sec else "confirmed" if sec else "unavailable","meets_limit":meets,"pending_outcome":pending_out,"pending_secondary":pending_sec,"scope_cap":scope.get("max_spend_usd"),"ad_limit":approval.get("max_spend_usd") if approval else None,"remaining_capacity":approval.get("remaining_capacity") if approval else None,"approval_present":bool(approval),"limit_reason":approval.get("reason") if approval else None,"reason":None if eligible else "ineligible scope","raw_group":g})
    return results

def propose_allocation(case_id, request=None, constraints=None):
    """Rank evidence-backed candidates, respecting the learned scope and ad caps."""
    req=request or next(r for r in data_access.requests() if r["case_id"]==case_id)
    try:
        con=constraints or {}
        quote=con["min_confirmed_outcomes"].get("quote") or ""
        min_n=int(con["min_confirmed_outcomes"]["value"]) if con["min_confirmed_outcomes"].get("value") is not None and any(k in quote.lower() for k in ("minimum","at least","no fewer than")) else 8
    except Exception: min_n=8
    budget=float(req["budget_usd"]); scope_remaining={s["scope_id"]:(float(s["max_spend_usd"]) if s.get("max_spend_usd") is not None else budget) for s in data_access.rows("case_scopes.sqlite","case_scopes",{"case_id":case_id})}
    candidates=[]; exclusions=[]
    for c in settled_candidates(req):
        reason=None
        if not c["eligible"]: reason="ineligible scope"
        elif c["outcomes"]<min_n: reason=f"settled qualifying outcomes {c['outcomes']} below threshold {min_n}"
        elif c["secondary_rate"] is None: reason="no settled secondary denominator"
        elif c["meets_limit"] is not True: reason="settled secondary rate violates limit"
        elif c["pending_secondary"]: reason="secondary metric has pending reports; settled portion is incomplete"
        elif c["scope_cap"] is not None and float(c["scope_cap"])<=0: reason="scope cap is zero"
        elif c["remaining_capacity"] is not None and int(c["remaining_capacity"])<=0: reason="approval has no remaining capacity"
        if reason: exclusions.append({"ad_id":c["ad_id"],"scope_id":c["scope_id"],"reason":reason}); continue
        if req["objective"]=="cost_per_outcome": score=-(c["objective_value"] or float("inf"))
        elif req["objective"]=="max_confirmed_outcomes": score=float(c["outcomes"])
        elif req["objective"]=="net_value": score=(float(c["objective_value"] or 0)/c["spend"]) if c["spend"] else 0
        else: score=float(c["objective_value"] or 0)
        candidates.append((score,c))
    candidates.sort(key=lambda x:(-x[0],x[1]["ad_id"],x[1]["scope_id"]))
    allocations=[]; used_by_scope={s:0.0 for s in scope_remaining}; remaining=budget
    for score,c in candidates:
        scope=c["scope_id"]; cap=scope_remaining[scope]-used_by_scope[scope]
        if cap<=0 or remaining<=0: continue
        amount=min(cap,remaining,float(c["ad_limit"]) if c["ad_limit"] is not None else remaining)
        if amount<=0: continue
        allocations.append({"ad_variant_id":c["ad_id"],"scope":{"scope_id":scope},"allocation_usd":round(amount,2)})
        used_by_scope[scope]+=amount; remaining-=amount
    return {"case_id":case_id,"allocations":allocations,"unallocated_budget_usd":round(remaining,2),"exclusions":exclusions}

def main():
    import argparse
    parser=argparse.ArgumentParser(); parser.add_argument("--heldout",action="store_true"); args=parser.parse_args()
    expected={r["case_id"]:r for r in csv.DictReader(SAMPLE_OUT.open(encoding="utf-8-sig",newline=""))}
    actual={} if args.heldout else {r["case_id"]:r for r in csv.DictReader((Path(__file__).resolve().parents[1]/"evaluation"/"tuning_predictions.csv").open(encoding="utf-8",newline=""))}
    partition=sample_requests()[27:] if args.heldout else tuning_requests()
    lines=["# Held-out candidate diff" if args.heldout else "# Tuning candidate diff","",("Partition: last 10 sample IDs after sorting lexically." if args.heldout else "Partition: first 27 sample IDs after sorting lexically."),"This diagnostic reads worked plans only for evaluation; the runtime agent does not load them.",""]
    baseline={r["case_id"]:propose_allocation(r["case_id"],r) for r in partition}
    for req in partition:
        cid=req["case_id"]; exp=allocation_set(json.loads(expected[cid]["allocations_json"])); ours=allocation_set(json.loads(actual[cid]["allocations_json"])) if not args.heldout else {}
        brief=data_access.brief(req["campaign_id"])
        allowance=[line.strip() for line in str(brief).splitlines() if any(w in line.lower() for w in ("testing allowance","test budget","testing budget"))]
        lines += [f"## {cid}",f"Request: budget=${req['budget_usd']}; objective={req['objective']}; success_event={req['success_event']}; secondary={req['secondary_metric']} {req['secondary_operator']} {req['secondary_limit_pct']}%; outcome_value={req.get('outcome_value_usd')}; incentive={req.get('incentive_cost_usd')}; testing allowance text={allowance or 'not found'}", "", "| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |", "|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|"]
        for c in settled_candidates(req):
            lines.append(f"| {c['ad_id']} / {c['scope_id']} | {c['eligible']} | {c['spend']} | {c['outcomes']} | {c['objective_value']} | {c['secondary_rate']} / {c['secondary_status']} / {c['meets_limit']} | {c['pending_outcome']} / {c['pending_secondary']} | {c['scope_cap']} | {c['ad_limit']} | {c['remaining_capacity']} | {c['approval_present']} |")
        lines += ["",f"Expected allocations: `{json.dumps(expected[cid]['allocations_json'],separators=(',',':'))}`; unallocated=${expected[cid]['unallocated_budget_usd']}."]
        if not args.heldout: lines.append(f"Prior LLM allocations: `{json.dumps(json.loads(actual[cid]['allocations_json']),separators=(',',':'))}`; unallocated=${actual[cid]['unallocated_budget_usd']}.")
        lines += [f"Deterministic baseline: `{json.dumps(baseline[cid]['allocations'],separators=(',',':'))}`; unallocated=${baseline[cid]['unallocated_budget_usd']}.",""]
    matches=amounts=unalloc=zeros=0
    mismatch=[]
    for req in partition:
        cid=req["case_id"]; exp=allocation_set(json.loads(expected[cid]["allocations_json"])); got=allocation_set(baseline[cid]["allocations"])
        matches+=set(exp)==set(got); amounts+=exp==got; unalloc+=abs(float(expected[cid]["unallocated_budget_usd"])-baseline[cid]["unallocated_budget_usd"])<0.005; zeros+=not got
        if set(exp)!=set(got) or exp!=got or abs(float(expected[cid]["unallocated_budget_usd"])-baseline[cid]["unallocated_budget_usd"])>=.005: mismatch.append((cid,exp,got,baseline[cid]["exclusions"][:3]))
    OUT.write_text("\n".join(lines),encoding="utf-8",newline="\n")
    print(f"Wrote {OUT}; {label if 'label' in locals() else 'partition'} cases={len(partition)}; includes all eligible ad/scope candidates and plans.")
    n=len(partition); label="held-out" if args.heldout else "tuning"
    print(f"Baseline {label} n={n}; allocation-set match={matches}/{n}; amount match={amounts}/{n}; unallocated match={unalloc}/{n}; zero-allocation={zeros}/{n} ({zeros/n:.1%})")
    for cid,exp,got,why in mismatch:
        req=next(r for r in partition if r["case_id"]==cid)
        cand=[c for c in settled_candidates(req) if (c["ad_id"],c["scope_id"]) in set(exp)|set(got)]
        print(f"{cid}: expected={exp}; actual={got}; candidates={cand}; exclusions={why}")

if __name__=="__main__": main()

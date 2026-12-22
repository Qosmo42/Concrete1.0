"""Leave-one-out stability diagnostic over all 37 worked plans; never runtime-loaded."""
import csv,json
from collections import Counter
from .allocation_baseline import sample_requests,settled_candidates,allocation_set,SAMPLE_OUT

def _simulate(req,candidates,min_outcomes):
    rows=[]; scope_caps={};
    for c in candidates:
        if not c["eligible"] or c["outcomes"]<min_outcomes or c["pending_secondary"] or c["meets_limit"] is not True: continue
        if c["scope_cap"] is not None and float(c["scope_cap"])<=0: continue
        if c["remaining_capacity"] is not None and int(c["remaining_capacity"])<=0: continue
        if req["objective"]=="net_value" and (c["objective_value"] or 0)<=0: continue
        if req["objective"]=="cost_per_outcome": score=-(c["objective_value"] or float("inf"))
        elif req["objective"]=="max_confirmed_outcomes": score=c["outcomes"]
        else: score=(c["objective_value"] or 0)/(c["spend"] or 1)
        rows.append((score,c))
    rows.sort(key=lambda x:(-x[0],x[1]["ad_id"],x[1]["scope_id"]))
    remaining=float(req["budget_usd"]); used_scope=Counter(); used_ad=Counter(); selected=[]
    for _,c in rows:
        sid=c["scope_id"]; ad=c["ad_id"]
        scope_cap=float(c["scope_cap"]) if c["scope_cap"] is not None else float(req["budget_usd"])
        ad_cap=float(c["ad_limit"]) if c["ad_limit"] is not None else float(req["budget_usd"])
        amount=min(remaining,scope_cap-used_scope[sid],ad_cap-used_ad[(ad,sid)])
        if amount<=0: continue
        selected.append((ad,sid)); used_scope[sid]+=amount; used_ad[(ad,sid)]+=amount; remaining-=amount
    return set(selected)

def main():
    reqs=sample_requests(); expected={r["case_id"]:r for r in csv.DictReader(SAMPLE_OUT.open(encoding="utf-8-sig",newline=""))}
    rows=[]
    for req in reqs:
        candidates=settled_candidates(req); exp=set(allocation_set(json.loads(expected[req["case_id"]]["allocations_json"])))
        rows.append({"request":req,"candidates":candidates,"expected":exp})
    chosen=Counter(); failures=[]; train_consistent=[]
    for holdout in rows:
        training=[x for x in rows if x is not holdout]
        scores=[]
        for threshold in range(0,21):
            consistent=sum(_simulate(x["request"],x["candidates"],threshold)==x["expected"] for x in training)
            scores.append((consistent,-abs(threshold-8),-threshold,threshold))
        best=max(scores)[-1]; chosen[best]+=1
        train_n=sum(_simulate(x["request"],x["candidates"],best)==x["expected"] for x in training)
        matches=_simulate(holdout["request"],holdout["candidates"],best)==holdout["expected"]
        train_consistent.append(train_n)
        if not matches: failures.append((holdout["request"]["case_id"],best,holdout["expected"],_simulate(holdout["request"],holdout["candidates"],best)))
    print(f"Leave-one-out folds: {len(rows)}; validation set previously inspected more than once; no rule updates made from it.")
    print("Inferred min-confirmed-outcomes threshold per fold:",dict(sorted(chosen.items())))
    print(f"Training consistency at each fold's selected threshold: {sum(train_consistent)}/{len(rows)*36} fold-case checks")
    print(f"Held-out fold predictions matching expected allocation sets: {len(rows)-len(failures)}/{len(rows)}")
    for cid,threshold,expected_pairs,actual_pairs in failures:
        print(f"Fold miss: {cid}; threshold={threshold}; expected={sorted(expected_pairs)}; simulated={sorted(actual_pairs)}")
    if chosen!={8:len(rows)}: print("Rule stability note: at least one fold selected a threshold other than the documented default of 8.")
    else: print("Rule stability note: all folds selected the documented default threshold of 8.")

if __name__=="__main__": main()

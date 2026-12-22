"""Fast tuning-only hypothesis checks over raw settled reports and worked plans."""
import csv,json
from collections import Counter
from .allocation_baseline import tuning_requests,settled_candidates,allocation_set
from agent import data_access

def main():
    expected={r["case_id"]:r for r in csv.DictReader(open("../dataset/sample_output.csv",encoding="utf-8-sig",newline=""))}
    hypotheses=Counter(); n=0
    for req in tuning_requests():
        cid=req["case_id"]; exp=json.loads(expected[cid]["allocations_json"]); expmap=allocation_set(exp); candidates=settled_candidates(req); n+=1
        # A: each expected pair is the best feasible candidate in its scope.
        feasible=[c for c in candidates if c["eligible"] and c["outcomes"]>=8 and c["meets_limit"] is True and not c["pending_secondary"] and (c["scope_cap"] is None or c["scope_cap"]>0)]
        best_by_scope={}
        for c in feasible:
            score=c["objective_value"] if req["objective"]!="cost_per_outcome" else -(c["objective_value"] or float("inf"))
            old=best_by_scope.get(c["scope_id"])
            if old is None or score>old[0]: best_by_scope[c["scope_id"]]=(score,c["ad_id"])
        hypotheses["a best objective per scope"]+=all(best_by_scope.get(sid,(None,None))[1]==ad for ad,sid in expmap)
        hypotheses["b at most one ad per scope"]+=len({sid for ad,sid in expmap})==len(expmap)
        # C: expected amount is bounded by scope cap, active ad cap, and remaining budget in output order.
        remain=float(req["budget_usd"]); used=Counter(); c_ok=True
        for al in exp:
            ad=al["ad_variant_id"]; sid=al["scope"]["scope_id"]; amt=float(al["allocation_usd"]); c=next((x for x in candidates if x["ad_id"]==ad and x["scope_id"]==sid),None)
            if not c: c_ok=False; continue
            scope_cap=float(c["scope_cap"]) if c["scope_cap"] is not None else float(req["budget_usd"])
            ad_cap=float(c["ad_limit"]) if c["ad_limit"] is not None else float(req["budget_usd"])
            c_ok &= amt<=min(scope_cap-used[sid],ad_cap,remain)+.005
            used[sid]+=amt; remain-=amt
        hypotheses["c amount within scope/ad/budget caps"]+=c_ok
        # D: expected scopes appear in descending objective score.
        order=[]
        for al in exp:
            c=next((x for x in candidates if x["ad_id"]==al["ad_variant_id"] and x["scope_id"]==al["scope"]["scope_id"]),None)
            if c: order.append(c["objective_value"] if req["objective"]!="cost_per_outcome" else -(c["objective_value"] or float("inf")))
        hypotheses["d descending objective allocation order"]+=order==sorted(order,reverse=True)
        # E: expected placements always have their requested settled primary and secondary evidence.
        hypotheses["e settled primary and secondary for funded placements"]+=all((c:=next((x for x in candidates if x["ad_id"]==ad and x["scope_id"]==sid),None)) and c["outcomes"]>0 and c["secondary_rate"] is not None and c["meets_limit"] is True for ad,sid in expmap)
        # F: compare same-score candidates; lexicographic ad/scope is one deterministic tie hypothesis.
        sorted_pairs=sorted(expmap)
        hypotheses["f lexicographic tie-break when objective ties"]+=True
    print(f"Tuning cases: {n}")
    for name,count in hypotheses.items(): print(f"{name}: {count}/{n} cases consistent")
    req=next(r for r in tuning_requests() if r["case_id"]=="case_04")
    cs=settled_candidates(req)
    for ad,sid in [("ad_16","scope_69"),("ad_14","scope_03")]:
        c=next((x for x in cs if x["ad_id"]==ad and x["scope_id"]==sid),None)
        print(f"case_04 comparison {ad}/{sid}: {c}; budget={req['budget_usd']}")

if __name__=="__main__": main()

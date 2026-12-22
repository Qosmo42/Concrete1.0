"""Build a deterministic safety-net output without modifying output.csv."""
import csv,json
from pathlib import Path
from agent import data_access,tools
from agent.config import REPO_ROOT,DATA_DIR
from agent.schema import Plan,OUTPUT_COLUMNS
from agent.run import write_csv
from agent.guardrails import validate
from evals.checks import check_output_row
from evals.allocation_baseline import propose_allocation,allocation_set

def build_metrics(req,allocation):
    rows=[]
    for a in allocation["allocations"]:
        ad=a["ad_variant_id"]; sid=a["scope"]["scope_id"]
        g=tools.query_performance(req["case_id"],req["as_of"],{"ad_id":ad,"scope_id":sid})["groups"][0]
        n=g["outcomes"].get(req["success_event"],0); spend=float(g["spend_usd"])
        if req["objective"]=="cost_per_outcome": p={"name":"cost_per_outcome","value":round(spend/n,2) if n else None,"unit":"USD","status":"confirmed" if n else "unavailable"}
        elif req["objective"]=="max_confirmed_outcomes": p={"name":"max_confirmed_outcomes","value":n if n else None,"unit":"count","status":"confirmed" if n else "unavailable"}
        else:
            value=(float(req.get("outcome_value_usd") or 0)-float(req.get("incentive_cost_usd") or 0))*n-spend
            p={"name":"net_value","value":round(value,2) if n else None,"unit":"USD","status":"confirmed" if n else "unavailable"}
        sec=g["secondary_metrics"].get(req["secondary_metric"]); pending=req["secondary_metric"] in g["pending_secondary_metrics"]
        rate=round(sec["rate_pct"],2) if sec else None; op=req["secondary_operator"]; lim=float(req["secondary_limit_pct"])
        meets=(rate<=lim if op=="<=" else rate>=lim) if rate is not None else None
        s={"name":req["secondary_metric"],"value":rate,"unit":"percent","status":"confirmed" if sec else "pending" if pending else "unavailable","operator":op,"limit":lim,"meets_limit":meets}
        rows.append({"ad_variant_id":ad,"scope":{"scope_id":sid},"spend_usd":round(spend,2),"qualifying_outcomes":n,"primary":p,"secondary":s})
    return rows

def build_refs(req,metrics):
    refs=[{"source_id":req["case_id"],"detail":f"Request objective {req['objective']}; budget ${float(req['budget_usd']):g}; cutoff {req['as_of']}."}]
    for m in metrics:
        ad=m["ad_variant_id"]; sid=m["scope"]["scope_id"]
        g=tools.query_performance(req["case_id"],req["as_of"],{"ad_id":ad,"scope_id":sid})["groups"][0]
        for source in g.get("outcome_source_map",{}).get(req["success_event"],[]):
            refs.append({"source_id":source,"detail":f"{ad} in {sid}: {g['outcomes'].get(req['success_event'],0)} settled {req['success_event']} outcomes by {req['as_of']}."})
        for source in g.get("secondary_source_map",{}).get(req["secondary_metric"],[]):
            v=g["secondary_metrics"][req["secondary_metric"]]
            refs.append({"source_id":source,"detail":f"{ad} in {sid}: {v['numerator']}/{v['denominator']} settled {req['secondary_metric']} reports ({v['rate_pct']:.2f}%)."})
    return refs

def main():
    reqs=data_access.requests(); v1={r["case_id"]:r for r in csv.DictReader((REPO_ROOT/"output.csv").open(encoding="utf-8-sig",newline=""))}
    scopes_by={r["case_id"]:data_access.rows("case_scopes.sqlite","case_scopes",{"case_id":r["case_id"]}) for r in reqs}
    ads_by={r["campaign_id"]:{a["ad_id"] for a in data_access.rows("ads.sqlite","ads") if a.get("campaign_id")==r["campaign_id"] and a.get("ad_source")=="campaign"} for r in reqs}
    plans=[]; changed=0; violations=[]; output_rows=[]
    for req in reqs:
        base=propose_allocation(req["case_id"],req); old=v1[req["case_id"]]
        oldalloc=json.loads(old["allocations_json"]); same=allocation_set(oldalloc)==allocation_set(base["allocations"]) and abs(float(old["unallocated_budget_usd"])-base["unallocated_budget_usd"])<.005
        changed+=not same
        metrics=build_metrics(req,base); refs=build_refs(req,metrics); funded={a["ad_variant_id"] for a in base["allocations"]}
        creative=[]
        for x in json.loads(old["creative_recommendations_json"]):
            ad=x.get("ad_variant_id") or x.get("ad_id")
            if ad in funded: creative.append(x)
        comparisons=json.loads(old["comparisons_json"]) if same else []
        rationale=old["rationale"] if same else ""
        if not same:
            snippets=[]
            for m in metrics:
                p=m["primary"]; s=m["secondary"]
                snippets.append(f"${next(a['allocation_usd'] for a in base['allocations'] if a['ad_variant_id']==m['ad_variant_id'] and a['scope']['scope_id']==m['scope']['scope_id']):g} to {m['ad_variant_id']} in {m['scope']['scope_id']}; {p['name']}={p['value']} {p['unit']}; {s['name']}={s['value']}% versus {s['operator']} {s['limit']}%.")
            rationale=("Baseline allocations: "+" ".join(snippets) if snippets else "No candidate passed the settled outcome and secondary checks; the full request budget remains unallocated.")
            rationale+=f" ${base['unallocated_budget_usd']:g} remains unallocated after applying placement caps and the total budget. New settled outcome or secondary reports that change eligibility, performance, or the guardrail result would change this plan."
        plan=Plan(case_id=req["case_id"],allocations_json=base["allocations"],unallocated_budget_usd=base["unallocated_budget_usd"],decision_metrics_json=metrics,creative_recommendations_json=creative,comparisons_json=comparisons,evidence_refs_json=refs,rationale=rationale)
        errs=validate(plan,req,scopes_by[req["case_id"]],ads_by[req["campaign_id"]])
        if errs: violations.append((req["case_id"],errs))
        d=plan.model_dump(mode="json")
        for k in OUTPUT_COLUMNS:
            if k.endswith("_json"): d[k]=json.dumps(d[k],ensure_ascii=False,separators=(",",":"))
        output_rows.append(d); plans.append(plan)
    path=REPO_ROOT/"output_v2a.csv"
    write_csv(plans,path)
    parsed=list(csv.DictReader(path.open(encoding="utf-8",newline="")))
    schema_errors=[]
    if len(parsed)!=500: schema_errors.append(f"row count {len(parsed)}")
    if list(parsed[0])!=OUTPUT_COLUMNS: schema_errors.append("header mismatch")
    for req,row in zip(reqs,parsed): schema_errors.extend(f"{req['case_id']}: {x}" for x in check_output_row(row,req))
    zeros=sum(not p.allocations_json for p in plans)
    print(f"rows={len(parsed)}; schema_errors={len(schema_errors)}; guardrail_violations={len(violations)}; allocations_changed={changed}; zero_allocation={zeros}/500 ({zeros/5:.1f}%)")
    if schema_errors: print("schema details",schema_errors[:10])
    if violations: print("guardrail details",violations[:10])

if __name__=="__main__": main()

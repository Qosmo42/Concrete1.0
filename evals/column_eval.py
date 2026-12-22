"""Tuning-only structure/content comparison for non-allocation output columns."""
import csv,json,argparse
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]; EVAL=Path(__file__).resolve().parents[1]/"evaluation"
def close(a,b,tol=0.02):
    try: return abs(float(a)-float(b))<=tol
    except (TypeError,ValueError): return a==b
def load(path): return {r["case_id"]:r for r in csv.DictReader(path.open(encoding="utf-8-sig",newline=""))}
def key(x): return (x.get("ad_variant_id") or x.get("ad_id"), (x.get("scope") or {}).get("scope_id") if isinstance(x.get("scope"),dict) else x.get("scope_id"))
def main():
    parser=argparse.ArgumentParser(); parser.add_argument("--heldout",action="store_true"); args=parser.parse_args()
    exp=load(ROOT/"dataset"/"sample_output.csv"); ids=sorted(exp)[27:] if args.heldout else sorted(exp)[:27]
    ours=load(EVAL/("heldout_predictions.csv" if args.heldout else "tuning_predictions_v3.csv"))
    fields=("decision_metrics_json","evidence_refs_json","creative_recommendations_json","comparisons_json")
    for col in fields:
        cases=[]; diffs=[]
        for cid in ids:
            e=json.loads(exp[cid][col]); a=json.loads(ours[cid][col])
            if col=="decision_metrics_json":
                em={key(x):x for x in e}; am={key(x):x for x in a}; ok=set(em)==set(am)
                for k in set(em)&set(am):
                    x,y=em[k],am[k]; xp,yp=x.get("primary",{}),y.get("primary",{}); xs,ys=x.get("secondary",{}),y.get("secondary",{})
                    ok &= all(x.get(f)==y.get(f) for f in ("spend_usd","qualifying_outcomes") if f in x)
                    ok &= all(xp.get(f)==yp.get(f) for f in ("name","unit","status") if f in xp) and ("value" not in xp or close(xp.get("value"),yp.get("value")))
                    ok &= all(xs.get(f)==ys.get(f) for f in ("name","unit","status","operator","meets_limit") if f in xs) and ("value" not in xs or close(xs.get("value"),ys.get("value"))) and ("limit" not in xs or close(xs.get("limit"),ys.get("limit")))
            elif col=="evidence_refs_json":
                es={x.get("source_id") for x in e}; ass={x.get("source_id") for x in a}; ok=es<=ass
            elif col=="creative_recommendations_json":
                es={(x.get("ad_variant_id") or x.get("ad_id"),x.get("element")) for x in e}; ass={(x.get("ad_variant_id") or x.get("ad_id"),x.get("element")) for x in a}; ok=es<=ass
            else:
                def arms_of(x):
                    arms=x.get("arms",[])
                    if isinstance(arms,dict): return sorted(str(v.get("arm_id") or k) for k,v in arms.items())
                    return sorted(str(v.get("arm") or v.get("arm_id")) if isinstance(v,dict) else str(v) for v in arms)
                ok=True
                for expected in e:
                    candidates=[actual for actual in a if actual.get("status")==expected.get("status") and arms_of(actual)==arms_of(expected)]
                    metric=expected.get("metric") or expected.get("metric_name")
                    if metric is not None: candidates=[x for x in candidates if (x.get("metric") or x.get("metric_name"))==metric]
                    comparison_id=expected.get("comparison_id")
                    if comparison_id is not None: candidates=[x for x in candidates if x.get("comparison_id")==comparison_id]
                    ok &= bool(candidates)
            cases.append(ok)
            if not ok and len(diffs)<3: diffs.append({"case_id":cid,"expected":e,"ours":a})
        print(f"{col}: structural/content match={sum(cases)}/{len(ids)}")
        for d in diffs: print(" DIFF",json.dumps(d,ensure_ascii=False,separators=(",",":"))[:1500])
if __name__=="__main__": main()

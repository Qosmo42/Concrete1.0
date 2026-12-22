"""Compare deterministic evidence references to worked plans (evaluation only)."""
import argparse,csv,json
from pathlib import Path
from agent import data_access
from agent.output_builders import build_evidence_refs

ROOT=Path(__file__).resolve().parents[2]
SAMPLE_REQUESTS=ROOT/"dataset"/"sample_marketing_requests.csv"
SAMPLE_OUTPUT=ROOT/"dataset"/"sample_output.csv"
REPORT_DIR=Path(__file__).resolve().parents[1]/"evaluation"

def load(path):
    with path.open(encoding="utf-8-sig",newline="") as f: return list(csv.DictReader(f))

def source_pairs():
    deliveries=data_access.rows("delivery_report.sqlite","delivery_report")
    delivery_pair={d["delivery_id"]:(d.get("ad_id"),d.get("scope_id")) for d in deliveries}
    pairs={}
    def put(source,pair):
        if source: pairs.setdefault(str(source),set()).add(pair)
    for d in deliveries: put(d.get("delivery_id"),(d.get("ad_id"),d.get("scope_id")))
    for db,table,id_key in (("outcome_reports.sqlite","outcome_reports","report_id"),("secondary_reports.sqlite","secondary_reports","report_id")):
        for r in data_access.rows(db,table): put(r.get(id_key),delivery_pair.get(r.get("delivery_id"),(None,None)))
    for r in data_access.rows("ad_limits.sqlite","ad_limits"): put(r.get("limit_id"),(r.get("ad_id"),r.get("scope_id")))
    for r in data_access.rows("ab_tests.sqlite","ab_tests"): put(r.get("comparison_id"),delivery_pair.get(r.get("delivery_id"),(None,None)))
    for r in data_access.rows("video_segment_metrics.sqlite","video_segment_metrics"): put(r.get("segment_report_id"),delivery_pair.get(r.get("delivery_id"),(None,None)))
    return pairs

def evaluate(heldout=False):
    report=REPORT_DIR/("evidence_refs_diff_heldout.md" if heldout else "evidence_refs_diff_tuning.md")
    reqs=sorted(load(SAMPLE_REQUESTS),key=lambda r:r["case_id"]); expected={r["case_id"]:r for r in load(SAMPLE_OUTPUT)}
    selected=reqs[27:] if heldout else reqs[:27]; mappings=source_pairs(); all_details=[]; matches=0
    for req in selected:
        cid=req["case_id"]; exp=json.loads(expected[cid]["evidence_refs_json"]); ours=build_evidence_refs(req,[])
        exp_map={x.get("source_id"):x.get("detail","") for x in exp}; ours_map={x.get("source_id"):x.get("detail","") for x in ours}
        matches+=set(exp_map)<=set(ours_map)
        funded={(x["ad_variant_id"],x["scope"]["scope_id"]) for x in json.loads(expected[cid]["allocations_json"])}
        funded_rows=[]; excluded_rows=[]; detail_diffs=[]
        for source,detail in exp_map.items():
            related=mappings.get(str(source),set())
            group=funded_rows if related & funded else excluded_rows
            if source==cid: group=funded_rows
            group.append((source,detail))
            if source in ours_map and detail!=ours_map[source]: detail_diffs.append((source,detail,ours_map[source]))
        lines=[f"## {cid}","",f"Expected evidence IDs: {len(exp_map)}; deterministic builder IDs: {len(ours_map)}; expected-ID inclusion: {set(exp_map)<=set(ours_map)}.","","### Expected IDs and wording for funded placements / request","",*[f"- `{sid}` — {detail}" for sid,detail in funded_rows],"","### Expected IDs and wording for excluded or non-funded candidates","",*[f"- `{sid}` — {detail}" for sid,detail in excluded_rows],"","### Detail wording differences for shared source IDs","",*[f"- `{sid}` expected: {expected_detail} / ours: {ours_detail}" for sid,expected_detail,ours_detail in detail_diffs],"","### Missing expected IDs","",*( ["- None"] if set(exp_map)<=set(ours_map) else [f"- `{sid}` — {exp_map[sid]}" for sid in sorted(set(exp_map)-set(ours_map))] ),""]
        all_details.extend(lines)
    label="held-out" if heldout else "tuning"; report.write_text("\n".join([f"# Evidence reference diff — {label}","","Expected references are classified using the ad/scope pair behind each source record. The request row is grouped with funded; source records without a funded pair are grouped with excluded/non-funded. This report reads worked plans for evaluation only; runtime uses source tables and never loads samples.","",f"Source-ID inclusion match: {matches}/{len(selected)} cases.","",*all_details]),encoding="utf-8",newline="\n")
    return matches,len(selected)

def main():
    parser=argparse.ArgumentParser(); parser.add_argument("--heldout",action="store_true"); args=parser.parse_args()
    m,n=evaluate(args.heldout); report=REPORT_DIR/("evidence_refs_diff_heldout.md" if args.heldout else "evidence_refs_diff_tuning.md"); print(f"Evidence reference source-ID inclusion ({'held-out' if args.heldout else 'tuning'}): {m}/{n}; report={report}")
if __name__=="__main__": main()

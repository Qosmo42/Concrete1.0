"""Validate the existing scored CSV without rewriting it or making API calls."""
import csv
from pathlib import Path
from agent.config import OUTPUT_PATH
from agent.schema import OUTPUT_COLUMNS
from agent.data_access import requests
from evals.checks import check_output_row

def main():
    with OUTPUT_PATH.open(encoding="utf-8-sig",newline="") as f:
        reader=csv.DictReader(f); header=reader.fieldnames or []; rows=list(reader)
    reqs=requests(); req_by_id={r["case_id"]:r for r in reqs}; ids=[r.get("case_id") for r in rows]
    violations=[]
    if header!=OUTPUT_COLUMNS: violations.append(f"header mismatch: expected {OUTPUT_COLUMNS}, got {header}")
    if len(rows)!=500: violations.append(f"row count is {len(rows)}, expected 500")
    if len(ids)!=len(set(ids)): violations.append("duplicate case IDs")
    if set(ids)!=set(req_by_id): violations.append(f"case ID coverage mismatch: missing={sorted(set(req_by_id)-set(ids))}, extra={sorted(set(ids)-set(req_by_id))}")
    for row in rows:
        req=req_by_id.get(row.get("case_id"))
        if req:
            for error in check_output_row(row,req): violations.append(f"{row['case_id']}: {error}")
    print(f"output.csv rows={len(rows)}; expected=500; exact header={header==OUTPUT_COLUMNS}; exact case ID coverage={set(ids)==set(req_by_id)}; guardrail/schema violations={len(violations)}")
    for error in violations[:30]: print("ERROR",error)
    if violations: raise SystemExit(1)

if __name__=="__main__": main()

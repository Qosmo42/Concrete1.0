import csv,json,re,sys
from decimal import Decimal
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from agent.run import write_csv,format_budget,compact
from agent.schema import Plan,OUTPUT_COLUMNS

ROOT=Path(__file__).resolve().parents[2]

def test_output_columns_and_sample_json_serialization_are_exact():
    with (ROOT/"dataset"/"sample_output.csv").open(encoding="utf-8-sig",newline="") as f: rows=list(csv.DictReader(f))
    assert list(rows[0])==OUTPUT_COLUMNS
    for row in rows:
        for column in OUTPUT_COLUMNS:
            if column.endswith("_json"):
                value=json.loads(row[column])
                assert isinstance(value,list) and all(isinstance(x,dict) for x in value)
                assert compact(value)==row[column]
        assert format_budget(Decimal(row["unallocated_budget_usd"]))==row["unallocated_budget_usd"]

def test_csv_writer_uses_utf8_lf_compact_json_and_integer_budget(tmp_path):
    path=tmp_path/"output.csv"
    plan=Plan(case_id="synthetic",allocations_json=[{"ad_variant_id":"a","scope":{"scope_id":"s"},"allocation_usd":12.0}],unallocated_budget_usd=8.0,decision_metrics_json=[{"spend_usd":12.0}],rationale='Claim, with "quoted" text.')
    write_csv([plan],path)
    raw=path.read_bytes()
    assert not raw.startswith(b"\xef\xbb\xbf") and b"\r\n" not in raw and raw.endswith(b"\n")
    with path.open(encoding="utf-8",newline="") as f:
        reader=csv.DictReader(f); rows=list(reader)
    assert reader.fieldnames==OUTPUT_COLUMNS and len(rows)==1
    assert rows[0]["unallocated_budget_usd"]=="8"
    assert rows[0]["allocations_json"]=='[{"ad_variant_id":"a","scope":{"scope_id":"s"},"allocation_usd":12}]'
    assert rows[0]["decision_metrics_json"]=='[{"spend_usd":12.0}]'
    assert rows[0]["rationale"]=='Claim, with "quoted" text.'

def test_decimal_budget_keeps_decimal_format():
    assert format_budget(Decimal("10.250"))=="10.25"
    assert format_budget(Decimal("0.50"))=="0.5"

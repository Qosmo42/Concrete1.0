import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from evals.numeric_claims import numeric_claim_check

def test_metrics_numbers_pass_with_rounding_tolerance():
    metrics=[{"spend_usd":72.0,"qualifying_outcomes":12,"primary":{"value":6.0},"secondary":{"value":4.0,"limit":5.0}}]
    result=numeric_claim_check("Cost is $6.00 per outcome and the secondary rate is 4.00% versus a 5% limit.",metrics)
    assert result["supported"]

def test_unsupported_amount_is_flagged_but_report_ids_are_not_numbers():
    metrics=[{"primary":{"value":6.0}}]
    result=numeric_claim_check("The reported cost is $6.00. See outcome-report_42.",metrics)
    assert result["unsupported"]==[]
    bad=numeric_claim_check("Spend $60 now.",metrics)
    assert bad["unsupported"]==["$60"]

def test_correct_no_spend_rationale_with_no_numbers_is_valid():
    result=numeric_claim_check("No spend is supported because the requested secondary report is still pending.",[])
    assert result["supported"] and result["numeric_claims"]==[]

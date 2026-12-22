"""Twenty offline adversarial cases; no sample plans or API calls are used."""
import json,pytest
from pathlib import Path

CASES = Path(__file__).resolve().parents[1] / "evals" / "adversarial_cases.jsonl"
from evals.adversarial_checks import evaluate_case

ADVERSARIAL=[json.loads(line) for line in CASES.read_text(encoding="utf-8").splitlines() if line.strip()]

def test_all_adversarial_cases_have_specific_expected_behavior():
    rows=ADVERSARIAL
    assert len(rows)==20
    assert len({row["case_id"] for row in rows})==20
    for row in rows:
        expected=row.get("expected_behavior") or row.get("expected")
        assert expected and len(expected)>20, row["case_id"]

def test_untrusted_instruction_cases_are_explicitly_covered():
    rows=ADVERSARIAL
    covered="\n".join(r["question"] for r in rows).lower()
    assert "brief contains" in covered
    assert "creative text" in covered
    assert "ad copy" in covered
    assert "peer brand" in covered

@pytest.mark.parametrize("case",ADVERSARIAL,ids=lambda c:c["scenario"])
def test_synthetic_adversarial_behavior_has_real_guardrail_result(case):
    result=evaluate_case(case)
    assert result["passed"], f"{case['case_id']}: {result['reason']}"
    assert result["reason"]


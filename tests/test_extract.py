from unasked.extract import comparisons, PERIOD_RE
from unasked.common import norm_term
from unasked.score import status


def study(groups, events, interventions):
    return {"protocolSection": {"identificationModule": {"nctId": "NCT0"},
                                "statusModule": {"resultsFirstPostDateStruct": {"date": "2020-01-01"}},
                                "conditionsModule": {"conditions": ["Type 2 Diabetes"]},
                                "armsInterventionsModule": {"interventions": interventions}},
            "resultsSection": {"adverseEventsModule": {"eventGroups": groups, "otherEvents": events}}}


IVS = [{"type": "DRUG", "name": "Empagliflozin", "armGroupLabels": ["Empagliflozin"]},
       {"type": "DRUG", "name": "Placebo", "armGroupLabels": ["Placebo"]}]
RX = {"Empagliflozin": {"in": [("1545653", "empagliflozin")]}}


def g(i, title, n):
    return {"id": i, "title": title, "seriousNumAtRisk": n, "otherNumAtRisk": n}


def test_drug_vs_placebo_counts():
    s = study([g("EG0", "Empagliflozin", 100), g("EG1", "Placebo", 100)],
              [{"term": "Gout", "stats": [{"groupId": "EG0", "numAffected": 1, "numAtRisk": 100},
                                          {"groupId": "EG1", "numAffected": 6, "numAtRisk": 100}]}], IVS)
    (c,) = comparisons(s, RX)
    assert c["agent"] == "1545653" and c["n1"] == 100 and c["n0"] == 100
    assert c["events"]["gout"][4:] == [1, 100, 6, 100]


def test_control_arm_containing_another_drug_is_not_placebo():
    ivs = IVS + [{"type": "DRUG", "name": "Metformin", "armGroupLabels": []}]
    rx = dict(RX, Metformin={"in": [("6809", "metformin")]})
    s = study([g("EG0", "Empagliflozin", 100), g("EG1", "Placebo + Metformin", 100)],
              [{"term": "Gout", "stats": [{"groupId": "EG0", "numAffected": 1, "numAtRisk": 100},
                                          {"groupId": "EG1", "numAffected": 6, "numAtRisk": 100}]}], ivs)
    assert comparisons(s, rx) == []


def test_lead_in_periods_are_ignored():
    assert PERIOD_RE.search("Lead-in Period Sibutramine")
    assert PERIOD_RE.search("Open-Label Extension")
    assert not PERIOD_RE.search("Randomized Sibutramine")


def test_norm_term_spelling():
    assert norm_term("Diarrhoea NOS") == "diarrhea"
    assert norm_term("Oedema peripheral") == "edema peripheral"


def test_status():
    assert status("protective", {"k": 0, "z": 0, "p": 1}) == "awaiting"
    assert status("protective", {"k": 3, "z": -3, "p": 0.003}) == "confirmed"
    assert status("protective", {"k": 3, "z": 3, "p": 0.003}) == "refuted"
    assert status("harmful", {"k": 3, "z": 1, "p": 0.3}) == "accruing"

from agent.constraints import normalize_constraints


def test_constraint_normalization_preserves_units_and_allowance_semantics():
    request = {
        "question": "A useful comparison requires at least $24 of media per arm.",
    }
    brief = "- **Testing allowance** Up to USD 280 of the total.\n- Count each eligible workspace once."
    extracted = {
        "min_confirmed_outcomes": {"value": 1, "quote": "Count each eligible workspace once.", "source": "brief"},
        "min_impressions": {"value": 24, "quote": "A useful comparison requires at least $24 of media per arm.", "source": "request"},
        "min_spend_per_arm_usd": {"value": 280, "quote": "Testing allowance Up to USD 280 of the total.", "source": "brief"},
        "testing_allowance_usd": {"value": 280, "quote": "Testing allowance Up to USD 280 of the total.", "source": "brief"},
        "per_scope_caps": [],
        "per_ad_caps": [],
        "deadline": {"value": None, "quote": None, "source": None},
        "other_funding_gates": [],
    }

    normalized = normalize_constraints(request, brief, extracted).model_dump(mode="python")

    assert normalized["min_confirmed_outcomes"]["value"] is None
    assert normalized["min_impressions"]["value"] is None
    assert normalized["min_spend_per_arm_usd"]["value"] == 24
    assert normalized["min_spend_per_arm_usd"]["source"] == "request"
    assert normalized["testing_allowance_usd"]["value"] == 280
    assert normalized["testing_allowance_usd"]["source"] == "brief"

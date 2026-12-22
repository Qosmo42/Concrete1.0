from agent.run import _run_budget_exhausted


def test_per_case_call_ceiling_only_falls_back_for_that_case():
    assert not _run_budget_exhausted("budget cap reached: per-case maximum of 6 API calls reached")
    assert _run_budget_exhausted("global spend cap reached")
    assert _run_budget_exhausted("per-run spend cap reached")

import sys,pytest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from agent import llm

def test_ledger_seeds_prior_spend_and_persists_actual_cost(tmp_path,monkeypatch):
    monkeypatch.setattr(llm,"CACHE_DIR",tmp_path)
    assert llm.ledger_snapshot()["total_usd"]==0.0
    reserved=llm._reserve("run-a","case-a",0.5)
    llm._settle("run-a","case-a",reserved,0.012,"gpt-4o-mini",{"prompt_tokens":1000,"completion_tokens":500})
    ledger=llm.ledger_snapshot()
    assert ledger["total_usd"]==pytest.approx(0.012)
    assert ledger["runs"]["run-a"]["spent_usd"]==pytest.approx(0.012)

def test_per_run_cap_refuses_before_api_call(tmp_path,monkeypatch):
    monkeypatch.setattr(llm,"CACHE_DIR",tmp_path)
    first=llm._reserve("run-b","case-b",1.4)
    with pytest.raises(llm.BudgetCapReached,match="per-run spend cap"):
        llm._reserve("run-b","case-b",0.2)
    llm._settle("run-b","case-b",first,0.0,"gpt-4o-mini",{})

def test_global_cap_refuses_before_api_call(tmp_path,monkeypatch):
    monkeypatch.setattr(llm,"CACHE_DIR",tmp_path)
    monkeypatch.setattr(llm,"MAX_RUN_COST_USD",10.0)
    first=llm._reserve("run-c","case-c",2.9)
    with pytest.raises(llm.BudgetCapReached,match="global spend cap"):
        llm._reserve("run-c","case-c",0.2)
    llm._settle("run-c","case-c",first,0.0,"gpt-4o-mini",{})

def test_maximum_six_paid_calls_per_case(tmp_path,monkeypatch):
    monkeypatch.setattr(llm,"CACHE_DIR",tmp_path)
    for _ in range(6):
        amount=llm._reserve("run-d","case-d",0.0001)
        llm._settle("run-d","case-d",amount,0.0,"gpt-4o-mini",{})
    with pytest.raises(llm.BudgetCapReached,match="per-case maximum"):
        llm._reserve("run-d","case-d",0.0001)

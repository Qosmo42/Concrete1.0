import json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from evals import judge

def test_judge_returns_structured_specific_contradictions_without_api(tmp_path,monkeypatch):
    class FakeLLM:
        def __init__(self,path): pass
        def complete(self,messages,tools,model,response_format):
            schema=response_format["json_schema"]["schema"]
            assert schema["required"]==["supported","contradicted_claims"]
            assert schema["properties"]["contradicted_claims"]["items"]["required"]==["claim","evidence_ref","reason"]
            return {"content":json.dumps({"supported":False,"contradicted_claims":[{"claim":"rate was 7%","evidence_ref":"secondary-1","reason":"tool result reports 4%"}]})}
    monkeypatch.setattr(judge,"LLM",FakeLLM)
    result=judge.judge_claims("case","request","rationale",[],tmp_path/"case.jsonl")
    assert result["supported"] is False and len(result["contradicted_claims"])==1

def test_judge_accepts_no_spend_with_no_contradicted_claims(tmp_path,monkeypatch):
    class FakeLLM:
        def __init__(self,path): pass
        def complete(self,*args,**kwargs): return {"content":"{\"supported\":true,\"contradicted_claims\":[]}"}
    monkeypatch.setattr(judge,"LLM",FakeLLM)
    result=judge.judge_claims("case","request","No spend because the requested secondary data is pending.",[],tmp_path/"case.jsonl")
    assert result["supported"] is True and result["contradicted_claims"]==[]

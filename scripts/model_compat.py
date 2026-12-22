"""Optional feature smoke probe for the single budget-approved model only."""
import base64
from datetime import datetime,timezone
from pathlib import Path
from agent.config import TRACE_DIR,PLANNER_MODEL
from agent.llm import LLM,ledger_snapshot

def main():
    trace_dir=TRACE_DIR/(datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")+"-model-compat"); trace_dir.mkdir(parents=True,exist_ok=True)
    llm=LLM(trace_dir/"compat.jsonl")
    tool=[{"type":"function","function":{"name":"ping","description":"Call ping to complete the request.","parameters":{"type":"object","properties":{"ok":{"type":"boolean"}},"required":["ok"],"additionalProperties":False}}}]
    schema={"type":"json_schema","json_schema":{"name":"compat","strict":True,"schema":{"type":"object","properties":{"ok":{"type":"boolean"}},"required":["ok"],"additionalProperties":False}}}
    print(f"Model fixed by spending policy: {PLANNER_MODEL}")
    print("function_calling",llm.complete([{"role":"user","content":"Call ping with ok true."}],tool,model=PLANNER_MODEL,max_tokens=100))
    print("structured_output",llm.complete([{"role":"user","content":"Return ok true."}],[],model=PLANNER_MODEL,response_format=schema,max_tokens=100))
    image=next((Path(__file__).resolve().parents[2]/"dataset"/"media").rglob("*.jpg"),None)
    if image:
        data=base64.b64encode(image.read_bytes()).decode("ascii")
        content=[{"type":"text","text":"Describe the visible image."},{"type":"image_url","image_url":{"url":"data:image/jpeg;base64,"+data,"detail":"low"}}]
        print("vision",llm.complete([{"role":"user","content":content}],[],model=PLANNER_MODEL,max_tokens=100))
    print(f"Ledger total: ${ledger_snapshot()['total_usd']:.6f}")
if __name__=="__main__": main()

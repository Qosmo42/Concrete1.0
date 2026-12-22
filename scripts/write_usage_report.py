"""Aggregate the request traces into the challenge's required usage report."""
import json
from collections import defaultdict
from pathlib import Path
from agent.config import CODE_DIR,TRACE_DIR
from agent.data_access import requests
from agent.llm import ledger_snapshot

RATES={"gpt-4o-mini-2024-07-18":(0.15,0.60)}  # USD per 1M input/output tokens; pinned snapshot rate.
def main():
    by=defaultdict(lambda:{"calls":0,"prompt":0,"completion":0,"cached_prompt":0,"cached_completion":0,"latency":0.0,"cache_hits":0})
    request_ids={r["case_id"] for r in requests()}; case_count=0
    for path in TRACE_DIR.rglob("*.jsonl"):
        if path.stem not in request_ids: continue
        case_count+=1
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip(): continue
            row=json.loads(line)
            if row.get("type")=="llm_call":
                name=row.get("response",{}).get("model","unknown"); u=row.get("response",{}).get("usage",{}); b=by[name]
                b["calls"]+=1; b["prompt"]+=u.get("prompt_tokens",0); b["completion"]+=u.get("completion_tokens",0); b["latency"]+=row.get("response",{}).get("latency_seconds",0.0)
            elif row.get("type")=="cache_hit":
                b=by[row.get("model","unknown")]; b["cache_hits"]+=1; b["cached_prompt"]+=row.get("usage",{}).get("prompt_tokens",0); b["cached_completion"]+=row.get("usage",{}).get("completion_tokens",0)
    total_tokens=total_cost=total_calls=0; parts=[]
    for name,b in sorted(by.items()):
        tokens=b["prompt"]+b["completion"]+b["cached_prompt"]+b["cached_completion"]; total_tokens+=tokens; total_calls+=b["calls"]
        rates=RATES.get(name); cost=(b["prompt"]*rates[0]+b["completion"]*rates[1])/1_000_000 if rates else None
        if cost is not None: total_cost+=cost
        parts.append(f"| {name} | OpenAI | {b['calls']} | {b['prompt']} | {b['completion']} | {b['cached_prompt']} | {b['cached_completion']} | {tokens} | {'$%.6f'%cost if cost is not None else 'unavailable'} | {b['cache_hits']} | {b['latency']:.1f} |")
    ledger=ledger_snapshot()
    text=["# Token usage and cost report","",f"Fresh run request traces found: {case_count}. Actual API calls: {total_calls}. Cached tokens are counted in total inference usage and separately listed; cache hits incurred no repeat API charge.","","| Model | Provider | API calls | API input tokens | API output tokens | Cached input tokens | Cached output tokens | Total tokens | Estimated API cost | Cache hits | API latency (s) |","|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",*parts,"",f"Total tokens: {total_tokens}. Average tokens per request: {total_tokens/case_count:.1f}.",f"Cost in discovered traces: ${total_cost:.6f}. Current persistent ledger: ${ledger['total_usd']:.6f} of ${ledger['global_cap_usd']:.2f} global cap.","","Only gpt-4o-mini is enabled. API cost uses the configured published per-token rate and actual response usage; image token accounting is taken from provider usage.","Source: [OpenAI GPT-4o mini model pricing](https://developers.openai.com/api/docs/models/gpt-4o-mini).","" ]
    out=CODE_DIR/"evaluation"/"usage_report.md"; out.write_text("\n".join(text),encoding="utf-8",newline="\n"); print(out.read_text(encoding="utf-8"))
if __name__=="__main__": main()

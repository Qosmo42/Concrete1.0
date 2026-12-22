import json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from scripts.run_tuning import summarize_trace_run

def test_fresh_run_summary_counts_usage_and_repairs(tmp_path):
    trace=tmp_path/"sample.jsonl"
    rows=[
        {"type":"llm_call","response":{"model":"gpt-4o-mini","usage":{"prompt_tokens":100,"completion_tokens":20},"latency_seconds":1.5}},
        {"type":"cache_hit","model":"gpt-4o-mini","usage":{"prompt_tokens":50,"completion_tokens":10}},
        {"type":"guardrail","errors":["bad allocation"]},
        {"type":"line_repair","dropped_placements":[["a","s"]]},
        {"type":"baseline_comparison","deviated":True},
        {"type":"deviation_accepted","reason":"specific reason"},
    ]
    trace.write_text("\n".join(json.dumps(r) for r in rows)+"\n",encoding="utf-8")
    summary=summarize_trace_run(tmp_path,[object()],{},"test-run","tuning")
    assert summary["api_calls"]==1 and summary["cache_hits"]==1
    assert summary["tokens"]=={"prompt":100,"completion":20,"cached_prompt":50,"cached_completion":10}
    assert summary["latency_seconds"]==1.5 and summary["guardrail_violation_events"]==1
    assert summary["repair_events"]==1 and summary["deviation_events"]==1 and summary["accepted_deviations"]==1
    assert (tmp_path/"run_summary.json").exists()

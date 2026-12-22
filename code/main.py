"""CLI entrypoint to run the campaign budget agent and write output.csv."""

from __future__ import annotations

import argparse
import csv
import json
import logging
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from openai import OpenAI

# Allow running via `python code/main.py` from repo root or `python main.py` from code/
CODE_DIR = Path(__file__).resolve().parent
if str(CODE_DIR) not in sys.path:
    sys.path.insert(0, str(CODE_DIR))

from agent import CampaignAgent  # noqa: E402
from config import (  # noqa: E402
    AGENT_MAX_TURNS,
    AGENT_MODEL,
    DEFAULT_INPUT_CSV,
    DEFAULT_OUTPUT_CSV,
    MAX_WORKERS,
    REPO_ROOT,
    SAMPLE_INPUT_CSV,
    TRACES_DIR,
    USAGE_LOG_PATH,
    USAGE_REPORT_PATH,
)
from tools import DatasetToolbox  # noqa: E402
from usage_tracker import UsageTracker  # noqa: E402

OUTPUT_COLUMNS = [
    "case_id",
    "allocations_json",
    "unallocated_budget_usd",
    "decision_metrics_json",
    "creative_recommendations_json",
    "comparisons_json",
    "evidence_refs_json",
    "rationale",
]


def _compact_json(obj: object) -> str:
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False)


def _format_csv_row(result: dict) -> dict[str, str]:
    return {
        "case_id": str(result["case_id"]),
        "allocations_json": _compact_json(result["allocations_json"]),
        "unallocated_budget_usd": str(result["unallocated_budget_usd"]),
        "decision_metrics_json": _compact_json(result["decision_metrics_json"]),
        "creative_recommendations_json": _compact_json(result["creative_recommendations_json"]),
        "comparisons_json": _compact_json(result["comparisons_json"]),
        "evidence_refs_json": _compact_json(result["evidence_refs_json"]),
        "rationale": str(result["rationale"]).replace("\r", " ").replace("\n", " ").strip(),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run HackerRank Orchestrate campaign budget agent.")
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT_CSV, help="Input marketing requests CSV.")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_CSV, help="Output CSV path.")
    parser.add_argument("--sample", action="store_true", help="Run on sample_marketing_requests.csv.")
    parser.add_argument("--limit", type=int, default=0, help="Optional max number of requests to run.")
    parser.add_argument("--workers", type=int, default=MAX_WORKERS, help="Concurrent worker threads.")
    parser.add_argument("--model", type=str, default=AGENT_MODEL, help="OpenAI model for agent reasoning.")
    parser.add_argument("--backend", type=str, default="auto", choices=["auto", "openai", "ollama"], help="LLM backend.")
    parser.add_argument("--resume", action="store_true", help="Reuse existing saved traces in evaluation/traces/.")
    args = parser.parse_args()

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(message)s",
    )

    input_csv = SAMPLE_INPUT_CSV if args.sample else args.input
    output_csv = (REPO_ROOT / "sample_run_output.csv") if (args.sample and args.output == DEFAULT_OUTPUT_CSV) else args.output

    with input_csv.open("r", encoding="utf-8", newline="") as f:
        requests = list(csv.DictReader(f))
    if args.limit > 0:
        requests = requests[: args.limit]

    logging.info("Loaded %d requests from %s", len(requests), input_csv)

    usage_tracker = UsageTracker(log_path=USAGE_LOG_PATH)
    if not args.resume:
        usage_tracker.reset()
    else:
        usage_tracker.load_from_log(USAGE_LOG_PATH)

    client = OpenAI()
    toolbox = DatasetToolbox(usage_tracker=usage_tracker, openai_client=client)
    agent = CampaignAgent(
        toolbox=toolbox,
        usage_tracker=usage_tracker,
        client=client,
        model=args.model,
        max_turns=AGENT_MAX_TURNS,
        save_traces=True,
        backend=args.backend,
    )
    workers = 1 if agent.backend == "ollama" else max(1, args.workers)
    logging.info("Active backend=%s, workers=%d", agent.backend, workers)

    results_by_id: dict[str, dict] = {}
    pending_reqs: list[dict] = []

    if args.resume:
        for req in requests:
            trace_file = TRACES_DIR / f"{req['case_id']}.json"
            if trace_file.exists():
                try:
                    data = json.loads(trace_file.read_text(encoding="utf-8"))
                    if "final_output" in data:
                        results_by_id[req["case_id"]] = data["final_output"]
                        continue
                except Exception:
                    pass
            pending_reqs.append(req)
        logging.info("Resuming: %d cached traces, %d remaining.", len(results_by_id), len(pending_reqs))
    else:
        pending_reqs = requests

    if pending_reqs:
        completed = 0
        with ThreadPoolExecutor(max_workers=workers) as pool:
            fut_map = {pool.submit(agent.solve_case, req): req for req in pending_reqs}
            for fut in as_completed(fut_map):
                req = fut_map[fut]
                cid = req["case_id"]
                try:
                    res = fut.result()
                except Exception as exc:
                    logging.exception("Failed on %s: %s", cid, exc)
                    res = agent._fallback_empty_plan(req, f"Runtime error: {exc}")
                results_by_id[cid] = res
                completed += 1
                if completed % 10 == 0 or completed == len(pending_reqs):
                    logging.info("Completed %d / %d pending requests", completed, len(pending_reqs))

    ordered_rows = [_format_csv_row(results_by_id[req["case_id"]]) for req in requests]
    output_csv.parent.mkdir(parents=True, exist_ok=True)
    with output_csv.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=OUTPUT_COLUMNS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(ordered_rows)

    logging.info("Wrote %d rows to %s", len(ordered_rows), output_csv)

    if not args.sample and args.limit == 0:
        report_md = usage_tracker.build_markdown_report(
            num_requests=len(requests),
            run_label=f"Full Scored Dataset Run (`{input_csv.relative_to(REPO_ROOT).as_posix()}`)",
            phases=("agent", "vision"),
        )
        USAGE_REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
        USAGE_REPORT_PATH.write_text(report_md, encoding="utf-8", newline="\n")
        logging.info("Wrote usage report to %s", USAGE_REPORT_PATH)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())

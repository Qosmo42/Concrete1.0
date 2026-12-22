"""Independent full-run evaluator for output.csv and scored agent traces."""

from __future__ import annotations

import argparse
import csv
import json
import logging
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from openai import OpenAI
from tenacity import retry, stop_after_attempt, wait_exponential

CODE_DIR = Path(__file__).resolve().parent.parent
if str(CODE_DIR) not in sys.path:
    sys.path.insert(0, str(CODE_DIR))

from config import (  # noqa: E402
    DEFAULT_INPUT_CSV,
    DEFAULT_OUTPUT_CSV,
    EVALUATION_REPORT_PATH,
    EVALUATOR_MODEL,
    MAX_WORKERS,
    REPO_ROOT,
    SAMPLE_INPUT_CSV,
    TRACES_DIR,
    USAGE_LOG_PATH,
)
from tools import DatasetToolbox  # noqa: E402
from usage_tracker import UsageTracker  # noqa: E402

EVAL_SYSTEM_PROMPT = """You are an independent marketing analytics auditor reviewing an agent's campaign plan.
Given:
1. The client's request row (`case_id`, `question`, `as_of`, `budget_usd`, `objective`, `secondary_metric`, `secondary_operator`, `secondary_limit_pct`),
2. Deterministic ground-truth audit results from the SQLite database (scope eligibility, spend caps, secondary limits, budget conservation, cutoff checks, and retrieved trace steps),
3. The agent's generated plan (allocations, decision_metrics, creative_recommendations, comparisons, evidence_refs, rationale),

Evaluate three dimensions:
- Evidence: Did the agent retrieve the relevant brief/scopes/records and obey `as_of` cutoff?
- Reasoning: Are metrics, creative claims, A/B comparison findings, and proposed test designs (including cost/timing when specified) accurate and supported by the records?
- Decision: Does the final allocation match the client's objective, eligibility, budget, and secondary limit?

Return ONLY a JSON object with:
{
  "verdict": "PASS" | "WARN" | "FAIL",
  "evidence_ok": true|false,
  "reasoning_ok": true|false,
  "decision_ok": true|false,
  "reason": "1-2 concise sentences summarizing the verdict and key evidence/decision check"
}
Use FAIL if any deterministic constraint failed, cutoff was violated, or core recommendation contradicts the objective/evidence. Use WARN for minor omissions (e.g. incomplete optional details while core decision is sound). Use PASS when all checks hold.
"""


class SolutionEvaluator:
    def __init__(
        self,
        toolbox: DatasetToolbox,
        usage_tracker: UsageTracker,
        client: OpenAI | None = None,
        model: str = EVALUATOR_MODEL,
        use_llm: bool = True,
    ) -> None:
        self.toolbox = toolbox
        self.usage_tracker = usage_tracker
        self.client = client or (OpenAI() if use_llm else None)
        self.model = model
        self.use_llm = use_llm
        if self.use_llm and self.client is not None:
            try:
                self.client.chat.completions.create(
                    model=self.model,
                    messages=[{"role": "user", "content": "ok"}],
                    max_tokens=1,
                )
            except Exception as exc:
                logging.warning("Evaluator LLM unavailable (%s); using comprehensive deterministic evaluation.", exc)
                self.use_llm = False

    @retry(stop=stop_after_attempt(6), wait=wait_exponential(multiplier=1, min=2, max=30))
    def _llm_judge(self, case_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        assert self.client is not None
        resp = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": EVAL_SYSTEM_PROMPT},
                {"role": "user", "content": json.dumps(payload, ensure_ascii=False)},
            ],
            response_format={"type": "json_object"},
            temperature=0.0,
            max_tokens=300,
        )
        self.usage_tracker.record_openai_usage("evaluator", case_id, self.model, resp.usage)
        return json.loads(resp.choices[0].message.content or "{}")

    def _deterministic_audit(self, req: dict[str, Any], row: dict[str, str], trace: dict[str, Any] | None) -> dict[str, Any]:
        case_id = req["case_id"]
        as_of = req["as_of"]
        parsed: dict[str, Any] = {}
        parse_errors: list[str] = []

        for col in (
            "allocations_json",
            "decision_metrics_json",
            "creative_recommendations_json",
            "comparisons_json",
            "evidence_refs_json",
        ):
            try:
                parsed[col] = json.loads(row.get(col, ""))
            except Exception as exc:
                parse_errors.append(f"Invalid JSON in {col}: {exc}")
                parsed[col] = []

        try:
            parsed["unallocated_budget_usd"] = float(row.get("unallocated_budget_usd", "nan"))
        except Exception:
            parse_errors.append("Invalid numeric unallocated_budget_usd")
            parsed["unallocated_budget_usd"] = -1.0
        parsed["rationale"] = row.get("rationale", "")

        constraint_check = self.toolbox.verify_plan_constraints(
            case_id=case_id,
            as_of=as_of,
            budget_usd=float(req["budget_usd"]),
            secondary_metric=req["secondary_metric"],
            secondary_operator=req["secondary_operator"],
            secondary_limit_pct=float(req["secondary_limit_pct"]),
            plan=parsed,
        )

        # Trace & cutoff audit
        trace_tools = []
        if trace and isinstance(trace.get("steps"), list):
            trace_tools = [s["tool"] for s in trace["steps"] if "tool" in s]

        # Check cited source_ids against cutoff dates where applicable
        cutoff_violations: list[str] = []
        oc_conn = self.toolbox._get_conn("outcome_reports")
        sc_conn = self.toolbox._get_conn("secondary_reports")
        al_conn = self.toolbox._get_conn("ad_limits")
        ab_conn = self.toolbox._get_conn("ab_tests")
        for ref in parsed.get("evidence_refs_json", []):
            sid = str(ref.get("source_id", ""))
            if sid.startswith("outcome-report_"):
                r = oc_conn.execute("SELECT reported_on FROM outcome_reports WHERE report_id=?", (sid,)).fetchone()
                if r and r["reported_on"] > as_of:
                    cutoff_violations.append(f"{sid} reported_on {r['reported_on']} > {as_of}")
            elif sid.startswith("secondary-report_"):
                r = sc_conn.execute("SELECT reported_on FROM secondary_reports WHERE report_id=?", (sid,)).fetchone()
                if r and r["reported_on"] > as_of:
                    cutoff_violations.append(f"{sid} reported_on {r['reported_on']} > {as_of}")
            elif sid.startswith("ad-limit_"):
                r = al_conn.execute("SELECT effective_on, reported_on FROM ad_limits WHERE limit_id=?", (sid,)).fetchone()
                if r and (r["effective_on"] > as_of or r["reported_on"] > as_of):
                    cutoff_violations.append(f"{sid} effective/reported > {as_of}")
            elif sid.startswith("ab-test_"):
                r = ab_conn.execute("SELECT reported_on FROM ab_tests WHERE comparison_id=?", (sid,)).fetchone()
                if r and r["reported_on"] > as_of:
                    cutoff_violations.append(f"{sid} reported_on {r['reported_on']} > {as_of}")

        # Recompute ground-truth summary for reasoning audit
        ev_gt = self.toolbox.get_case_evidence(
            case_id=case_id,
            campaign_id=req["campaign_id"],
            as_of=as_of,
            objective=req["objective"],
            success_event=req["success_event"],
            secondary_metric=req["secondary_metric"],
            secondary_operator=req["secondary_operator"],
            secondary_limit_pct=float(req["secondary_limit_pct"]),
            outcome_value_usd=float(req["outcome_value_usd"]) if req.get("outcome_value_usd") else None,
            incentive_cost_usd=float(req["incentive_cost_usd"]) if req.get("incentive_cost_usd") else None,
        )
        gt_sec_map = {
            (a["ad_variant_id"], s["scope"]["scope_id"]): a["secondary_metric"]["value"]
            for s in ev_gt["scopes"]
            for a in s["ads"]
        }
        metric_mismatches: list[str] = []
        for dm in parsed.get("decision_metrics_json", []):
            key = (dm.get("ad_variant_id"), (dm.get("scope") or {}).get("scope_id"))
            if key in gt_sec_map:
                got_v = (dm.get("secondary") or {}).get("value")
                if got_v != gt_sec_map[key]:
                    metric_mismatches.append(f"{key} secondary {got_v} != {gt_sec_map[key]}")

        gt_ab_ids = {t["comparison_id"] for t in ev_gt["ab_tests"]}
        cited_ab_ids = {c.get("comparison_id") for c in parsed.get("comparisons_json", []) if c.get("comparison_id")}
        missing_ab = sorted(gt_ab_ids - cited_ab_ids)
        if missing_ab:
            metric_mismatches.append(f"Missing completed ab_tests in comparisons_json: {missing_ab}")

        if not parsed.get("evidence_refs_json"):
            cutoff_violations.append("evidence_refs_json is empty")

        all_errors = parse_errors + constraint_check["errors"] + cutoff_violations + metric_mismatches
        return {
            "deterministic_pass": len(all_errors) == 0,
            "errors": all_errors,
            "warnings": constraint_check["warnings"],
            "total_allocated_usd": constraint_check["total_allocated_usd"],
            "trace_tools_called": trace_tools,
            "parsed_plan": parsed,
        }

    def evaluate_case(self, req: dict[str, Any], row: dict[str, str] | None) -> dict[str, Any]:
        cid = req["case_id"]
        if row is None:
            return {
                "case_id": cid,
                "verdict": "FAIL",
                "evidence_ok": False,
                "reasoning_ok": False,
                "decision_ok": False,
                "tools": [],
                "reason": "Missing row in output.csv for this case_id.",
            }

        trace_path = TRACES_DIR / f"{cid}.json"
        trace = None
        if trace_path.exists():
            try:
                trace = json.loads(trace_path.read_text(encoding="utf-8"))
            except Exception:
                trace = None

        audit = self._deterministic_audit(req, row, trace)
        if not self.use_llm:
            verdict = "PASS" if audit["deterministic_pass"] else "FAIL"
            reason = (
                "All deterministic schema, eligibility, cutoff, budget, and secondary-limit checks passed."
                if audit["deterministic_pass"]
                else "; ".join(audit["errors"])
            )
            return {
                "case_id": cid,
                "verdict": verdict,
                "evidence_ok": len(audit["trace_tools_called"]) > 0,
                "reasoning_ok": audit["deterministic_pass"],
                "decision_ok": audit["deterministic_pass"],
                "tools": audit["trace_tools_called"],
                "reason": reason,
            }

        ev_summary = self.toolbox.get_case_evidence(
            case_id=cid,
            campaign_id=req["campaign_id"],
            as_of=req["as_of"],
            objective=req["objective"],
            success_event=req["success_event"],
            secondary_metric=req["secondary_metric"],
            secondary_operator=req["secondary_operator"],
            secondary_limit_pct=float(req["secondary_limit_pct"]),
            outcome_value_usd=float(req["outcome_value_usd"]) if req.get("outcome_value_usd") else None,
            incentive_cost_usd=float(req["incentive_cost_usd"]) if req.get("incentive_cost_usd") else None,
        )
        # Compact scope/ad summary for evaluator prompt
        compact_scopes = [
            {
                "scope_id": s["scope"]["scope_id"],
                "region": s["scope"]["region"],
                "eligible": s["scope"]["eligible"],
                "max_spend_usd": s["scope"]["max_spend_usd"],
                "ads": [
                    {
                        "ad_variant_id": a["ad_variant_id"],
                        "cap": a["effective_max_spend_usd"],
                        "spend": a["spend_usd"],
                        "outcomes": a["qualifying_outcomes"],
                        "primary": a["primary_metric"],
                        "secondary": a["secondary_metric"],
                        "limit_reason": (a["active_ad_limit"] or {}).get("reason"),
                    }
                    for a in s["ads"]
                ],
            }
            for s in ev_summary["scopes"]
        ]

        judge_payload = {
            "request": req,
            "deterministic_audit": {
                "deterministic_pass": audit["deterministic_pass"],
                "errors": audit["errors"],
                "warnings": audit["warnings"],
                "trace_tools_called": audit["trace_tools_called"],
            },
            "ground_truth_summary": {
                "scopes": compact_scopes,
                "ab_test_ids": [t["comparison_id"] for t in ev_summary["ab_tests"]],
                "video_segment_count": len(ev_summary["video_segment_metrics"]),
            },
            "agent_plan": audit["parsed_plan"],
        }
        try:
            verdict_obj = self._llm_judge(cid, judge_payload)
        except Exception as exc:
            verdict_obj = {
                "verdict": "PASS" if audit["deterministic_pass"] else "FAIL",
                "evidence_ok": len(audit["trace_tools_called"]) > 0,
                "reasoning_ok": audit["deterministic_pass"],
                "decision_ok": audit["deterministic_pass"],
                "reason": f"Deterministic audit {'passed' if audit['deterministic_pass'] else 'failed'}; LLM judge error: {exc}",
            }

        if not audit["deterministic_pass"]:
            verdict_obj["verdict"] = "FAIL"
            verdict_obj["decision_ok"] = False
            verdict_obj["reason"] = f"Deterministic error(s): {'; '.join(audit['errors'])}. " + str(
                verdict_obj.get("reason", "")
            )

        return {
            "case_id": cid,
            "verdict": verdict_obj.get("verdict", "WARN"),
            "evidence_ok": bool(verdict_obj.get("evidence_ok", True)),
            "reasoning_ok": bool(verdict_obj.get("reasoning_ok", True)),
            "decision_ok": bool(verdict_obj.get("decision_ok", True)),
            "tools": audit["trace_tools_called"],
            "reason": str(verdict_obj.get("reason", "")).replace("\n", " ").strip(),
        }


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate output.csv and scored agent traces.")
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT_CSV)
    parser.add_argument("--output-csv", type=Path, default=DEFAULT_OUTPUT_CSV)
    parser.add_argument("--report", type=Path, default=EVALUATION_REPORT_PATH)
    parser.add_argument("--sample", action="store_true")
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--no-llm", action="store_true", help="Run deterministic checks only.")
    parser.add_argument("--workers", type=int, default=MAX_WORKERS)
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

    input_csv = SAMPLE_INPUT_CSV if args.sample else args.input
    output_csv = (REPO_ROOT / "sample_run_output.csv") if (args.sample and args.output_csv == DEFAULT_OUTPUT_CSV) else args.output_csv

    with input_csv.open("r", encoding="utf-8", newline="") as f:
        requests = list(csv.DictReader(f))
    if args.limit > 0:
        requests = requests[: args.limit]
    with output_csv.open("r", encoding="utf-8", newline="") as f:
        out_rows = {r["case_id"]: r for r in csv.DictReader(f)}

    tracker = UsageTracker(log_path=USAGE_LOG_PATH)
    tracker.load_from_log(USAGE_LOG_PATH)
    toolbox = DatasetToolbox(usage_tracker=tracker)
    evaluator = SolutionEvaluator(toolbox=toolbox, usage_tracker=tracker, use_llm=not args.no_llm)

    results_by_id: dict[str, dict[str, Any]] = {}
    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        futs = {pool.submit(evaluator.evaluate_case, req, out_rows.get(req["case_id"])): req["case_id"] for req in requests}
        done = 0
        for fut in as_completed(futs):
            cid = futs[fut]
            results_by_id[cid] = fut.result()
            done += 1
            if done % 50 == 0 or done == len(requests):
                logging.info("Evaluated %d / %d cases", done, len(requests))

    ordered = [results_by_id[r["case_id"]] for r in requests]
    counts = Counter(x["verdict"] for x in ordered)
    ev_ok = sum(1 for x in ordered if x["evidence_ok"])
    rs_ok = sum(1 for x in ordered if x["reasoning_ok"])
    dc_ok = sum(1 for x in ordered if x["decision_ok"])

    lines = [
        "# Evaluation Report",
        "",
        f"- **Evaluated File:** `{output_csv.relative_to(REPO_ROOT).as_posix() if output_csv.is_relative_to(REPO_ROOT) else output_csv}`",
        f"- **Request Set:** `{input_csv.relative_to(REPO_ROOT).as_posix() if input_csv.is_relative_to(REPO_ROOT) else input_csv}` ({len(requests)} requests)",
        f"- **Mode:** {'Deterministic + LLM Auditor (`' + EVALUATOR_MODEL + '`)' if evaluator.use_llm else 'Deterministic Audit (Schema, Cutoff, Metric Recomputation, Eligibility, Budget & Guardrail Checks)'}",
        f"- **Generated (UTC):** {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC')}",
        "",
        "## Summary",
        "",
        f"- **PASS:** {counts.get('PASS', 0)} / {len(ordered)}",
        f"- **WARN:** {counts.get('WARN', 0)} / {len(ordered)}",
        f"- **FAIL:** {counts.get('FAIL', 0)} / {len(ordered)}",
        f"- **Evidence Retrieval & Cutoff OK:** {ev_ok} / {len(ordered)}",
        f"- **Reasoning & Claims OK:** {rs_ok} / {len(ordered)}",
        f"- **Decision & Constraints OK:** {dc_ok} / {len(ordered)}",
        "",
        "## Per-Case Verdicts",
        "",
        "| Case ID | Verdict | Evidence | Reasoning | Decision | Tools Retrieved | Reason |",
        "| --- | --- | :---: | :---: | :---: | --- | --- |",
    ]
    for item in ordered:
        tools_str = ", ".join(dict.fromkeys(item["tools"])) if item["tools"] else "none"
        reason_clean = item["reason"].replace("|", "\\|")
        lines.append(
            f"| `{item['case_id']}` | **{item['verdict']}** | "
            f"{'PASS' if item['evidence_ok'] else 'FAIL'} | "
            f"{'PASS' if item['reasoning_ok'] else 'FAIL'} | "
            f"{'PASS' if item['decision_ok'] else 'FAIL'} | "
            f"`{tools_str}` | {reason_clean} |"
        )
    lines.append("")

    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text("\n".join(lines), encoding="utf-8", newline="\n")
    logging.info("Wrote evaluation report to %s (PASS=%d, WARN=%d, FAIL=%d)", args.report, counts.get("PASS", 0), counts.get("WARN", 0), counts.get("FAIL", 0))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

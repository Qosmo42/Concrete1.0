"""Tool-calling marketing budget allocation agent with automatic Ollama hybrid fallback."""

from __future__ import annotations

import json
import logging
import re
import threading
from typing import Any

import httpx
from openai import AuthenticationError, OpenAI, RateLimitError
from tenacity import retry, stop_after_attempt, wait_exponential

from config import (
    AGENT_MAX_TURNS,
    AGENT_MODEL,
    LLM_BACKEND,
    OLLAMA_BASE_URL,
    OLLAMA_MODEL,
    TRACES_DIR,
)
from evidence_solver import build_deterministic_plan
from tools import DatasetToolbox
from usage_tracker import UsageTracker

SYSTEM_PROMPT = """You are an expert marketing agency analytics & budget-allocation agent.
For each client request, you MUST gather evidence with your tools and return a single strictly valid JSON object (no markdown fences) with these exact 7 keys:
- "allocations_json": array of {"ad_variant_id": str, "scope": {"scope_id": str}, "allocation_usd": number}
- "unallocated_budget_usd": number (equal to budget_usd minus sum of allocation_usd in allocations_json; NEVER subtract proposed test costs)
- "decision_metrics_json": array of objects for each relevant ad & scope:
  {
    "ad_variant_id": str,
    "scope": {"scope_id": str},
    "spend_usd": number,
    "qualifying_outcomes": int|null,
    "primary": {"name": str, "value": number|null, "unit": "USD"|"count", "status": "confirmed"|"pending"|"unavailable"|"partial_window"|"projected"},
    "secondary": {"name": str, "value": number|null, "unit": "percent", "numerator": int|null, "denominator": int|null, "status": "confirmed"|"pending"|"unavailable"|"partial_window"|"projected", "operator": str, "limit": number, "meets_limit": true|false|null}
  }
- "creative_recommendations_json": array of objects when creative changes/ideas are warranted (or []):
  {"ad_variant_id": str|null, "element": str, "proposed_change": str, "reference": str, "reason": str, "source_id": str}
- "comparisons_json": array of objects for completed ("analyzed") and/or future ("proposed") A/B tests (or []):
  - Analyzed: {"status": "analyzed", "comparison_id": str, "arms": [str], "varied": [str], "held_fixed": [str], "finding": str}
  - Proposed: {"status": "proposed", "comparison_id": null, "arms": [str], "varied": [str], "held_fixed": [str], "decision_rule": str}
- "evidence_refs_json": array of {"source_id": str, "detail": str}
- "rationale": concise 1-4 sentence explanation directly answering the client's question.

CRITICAL RULES:
1. Always call `get_case_evidence` and `get_campaign_brief` first.
2. Call `get_delivery_details` or `search_peer_deliveries` whenever the question mentions a specific delivery_id or peer brand/benchmark.
3. Call `inspect_creative_media` whenever visual details, timestamps, opening scenes, on-screen text, or creative edits are relevant.
4. Strictly enforce `as_of` cutoff. Use `0` for confirmed zero counts and `null` for pending/unavailable counts.
5. Respect scope eligibility, scope max_spend_usd, active ad_limits, budget_usd, and secondary metric limits.
6. Always call `verify_plan_constraints` on your draft JSON before giving your final response.
"""


TOOL_SCHEMAS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "get_case_evidence",
            "description": "Retrieve all scopes, deliveries, ad limits, precomputed metrics, A/B tests, video segments, and ads for a case up to as_of.",
            "parameters": {
                "type": "object",
                "properties": {"case_id": {"type": "string"}},
                "required": ["case_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_campaign_brief",
            "description": "Retrieve the markdown campaign brief for a campaign_id.",
            "parameters": {
                "type": "object",
                "properties": {"campaign_id": {"type": "string"}},
                "required": ["campaign_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_delivery_details",
            "description": "Inspect any delivery_id directly (including peer deliveries) up to as_of.",
            "parameters": {
                "type": "object",
                "properties": {"delivery_id": {"type": "string"}},
                "required": ["delivery_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_peer_deliveries",
            "description": "Find peer/competitor ads and their deliveries for a campaign or brand name up to as_of.",
            "parameters": {
                "type": "object",
                "properties": {"brand_query": {"type": "string"}},
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "inspect_creative_media",
            "description": "Inspect the image (.jpg) or video (.mp4) frames of an ad_id.",
            "parameters": {
                "type": "object",
                "properties": {
                    "ad_id": {"type": "string"},
                    "timestamp_range_ms": {"type": "array", "items": {"type": "integer"}},
                    "focus_question": {"type": "string"},
                },
                "required": ["ad_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "verify_plan_constraints",
            "description": "Validate draft plan JSON against schema, budget math, scope eligibility, spend caps, and secondary metric limits.",
            "parameters": {
                "type": "object",
                "properties": {"plan": {"type": "object"}},
                "required": ["plan"],
            },
        },
    },
]


def _extract_json_object(text: str) -> dict[str, Any]:
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", text, flags=re.DOTALL)
        if m:
            return json.loads(m.group(0))
        raise


class CampaignAgent:
    """Runs an evidence-grounded agent (OpenAI primary, Ollama hybrid fallback)."""

    def __init__(
        self,
        toolbox: DatasetToolbox,
        usage_tracker: UsageTracker,
        client: OpenAI | None = None,
        model: str = AGENT_MODEL,
        max_turns: int = AGENT_MAX_TURNS,
        save_traces: bool = True,
        backend: str = LLM_BACKEND,
    ) -> None:
        self.toolbox = toolbox
        self.usage_tracker = usage_tracker
        self.client = client or OpenAI()
        self.model = model
        self.max_turns = max_turns
        self.save_traces = save_traces
        self._ollama_lock = threading.Lock()
        self.backend = self._resolve_backend(backend)

    def _resolve_backend(self, requested: str) -> str:
        if requested == "ollama":
            self.toolbox._vision_disabled = True
            return "ollama"
        if requested == "openai":
            return "openai"
        # Probe OpenAI once cleanly
        try:
            self.client.chat.completions.create(
                model=self.model,
                messages=[{"role": "user", "content": "ok"}],
                max_tokens=1,
            )
            return "openai"
        except (RateLimitError, AuthenticationError) as exc:
            logging.warning("OpenAI unavailable (%s). Checking local Ollama fallback...", exc)
            self.toolbox._vision_disabled = True
        except Exception as exc:
            logging.warning("OpenAI probe failed (%s). Checking local Ollama fallback...", exc)

        # Check Ollama
        try:
            r = httpx.get(f"{OLLAMA_BASE_URL}/api/tags", timeout=3.0)
            if r.status_code == 200:
                logging.info("Using local Ollama hybrid backend (%s).", OLLAMA_MODEL)
                return "ollama"
        except Exception as exc:
            logging.warning("Local Ollama unreachable (%s); falling back to deterministic evidence solver.", exc)
        return "deterministic"

    @retry(stop=stop_after_attempt(4), wait=wait_exponential(multiplier=1, min=1, max=12))
    def _chat_step_openai(self, case_id: str, messages: list[dict[str, Any]], require_json: bool = False) -> Any:
        kwargs: dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "tools": TOOL_SCHEMAS,
            "temperature": 0.0,
        }
        if require_json:
            kwargs["response_format"] = {"type": "json_object"}
            kwargs.pop("tools", None)
        resp = self.client.chat.completions.create(**kwargs)
        self.usage_tracker.record_openai_usage("agent", case_id, self.model, resp.usage)
        return resp

    def _dispatch_tool(self, req: dict[str, Any], name: str, args: dict[str, Any]) -> dict[str, Any]:
        ov = float(req["outcome_value_usd"]) if req.get("outcome_value_usd") not in (None, "") else None
        ic = float(req["incentive_cost_usd"]) if req.get("incentive_cost_usd") not in (None, "") else None
        sec_lim = float(req["secondary_limit_pct"])

        if name == "get_case_evidence":
            return self.toolbox.get_case_evidence(
                case_id=args.get("case_id", req["case_id"]),
                campaign_id=req["campaign_id"],
                as_of=req["as_of"],
                objective=req["objective"],
                success_event=req["success_event"],
                secondary_metric=req["secondary_metric"],
                secondary_operator=req["secondary_operator"],
                secondary_limit_pct=sec_lim,
                outcome_value_usd=ov,
                incentive_cost_usd=ic,
            )
        if name == "get_campaign_brief":
            return self.toolbox.get_campaign_brief(args.get("campaign_id", req["campaign_id"]))
        if name == "get_delivery_details":
            return self.toolbox.get_delivery_details(
                delivery_id=args["delivery_id"],
                as_of=req["as_of"],
                success_event=req["success_event"],
                secondary_metric=req["secondary_metric"],
                secondary_operator=req["secondary_operator"],
                secondary_limit_pct=sec_lim,
            )
        if name == "search_peer_deliveries":
            return self.toolbox.search_peer_deliveries(
                campaign_id=req["campaign_id"],
                as_of=req["as_of"],
                brand_query=args.get("brand_query"),
            )
        if name == "inspect_creative_media":
            return self.toolbox.inspect_creative_media(
                ad_id=args["ad_id"],
                case_id=req["case_id"],
                timestamp_range_ms=args.get("timestamp_range_ms"),
                focus_question=args.get("focus_question"),
            )
        if name == "verify_plan_constraints":
            return self.toolbox.verify_plan_constraints(
                case_id=req["case_id"],
                as_of=req["as_of"],
                budget_usd=float(req["budget_usd"]),
                secondary_metric=req["secondary_metric"],
                secondary_operator=req["secondary_operator"],
                secondary_limit_pct=sec_lim,
                plan=args.get("plan", {}),
            )
        return {"error": f"Unknown tool: {name}"}

    def _solve_with_openai(self, req: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        case_id = req["case_id"]
        user_msg = (
            "Solve this marketing budget-allocation request using your tools and return the final 7-key JSON object:\n"
            + json.dumps(req, indent=2, ensure_ascii=False)
        )
        messages: list[dict[str, Any]] = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_msg},
        ]
        trace_steps: list[dict[str, Any]] = []
        plan: dict[str, Any] | None = None

        for turn in range(self.max_turns):
            force_json = turn == self.max_turns - 1
            resp = self._chat_step_openai(case_id, messages, require_json=force_json)
            msg = resp.choices[0].message

            if msg.tool_calls and not force_json:
                messages.append(
                    {
                        "role": "assistant",
                        "content": msg.content or "",
                        "tool_calls": [
                            {
                                "id": tc.id,
                                "type": "function",
                                "function": {"name": tc.function.name, "arguments": tc.function.arguments},
                            }
                            for tc in msg.tool_calls
                        ],
                    }
                )
                for tc in msg.tool_calls:
                    fn_name = tc.function.name
                    try:
                        fn_args = json.loads(tc.function.arguments or "{}")
                    except json.JSONDecodeError:
                        fn_args = {}
                    result = self._dispatch_tool(req, fn_name, fn_args)
                    result_str = json.dumps(result, ensure_ascii=False)
                    trace_steps.append(
                        {"turn": turn, "tool": fn_name, "args": fn_args, "result_preview": result_str[:2000]}
                    )
                    messages.append({"role": "tool", "tool_call_id": tc.id, "content": result_str})
                continue

            raw_text = msg.content or "{}"
            try:
                candidate = _extract_json_object(raw_text)
            except Exception as exc:
                messages.append({"role": "assistant", "content": raw_text})
                messages.append(
                    {"role": "user", "content": f"Invalid JSON ({exc}). Return ONLY a valid 7-key JSON object."}
                )
                continue

            check = self.toolbox.verify_plan_constraints(
                case_id=case_id,
                as_of=req["as_of"],
                budget_usd=float(req["budget_usd"]),
                secondary_metric=req["secondary_metric"],
                secondary_operator=req["secondary_operator"],
                secondary_limit_pct=float(req["secondary_limit_pct"]),
                plan=candidate,
            )
            trace_steps.append({"turn": turn, "validation": check})
            if check["valid"] or turn >= self.max_turns - 1:
                plan = candidate
                break

            messages.append({"role": "assistant", "content": raw_text})
            messages.append(
                {
                    "role": "user",
                    "content": "Validation errors:\n"
                    + json.dumps(check["errors"], ensure_ascii=False)
                    + "\nFix all errors and return ONLY the corrected 7-key JSON object.",
                }
            )

        if plan is None:
            plan, fallback_steps = build_deterministic_plan(req, self.toolbox)
            trace_steps.extend(fallback_steps)
        return plan, trace_steps

    def _is_rationale_grounded(self, text: str, plan: dict[str, Any], req: dict[str, Any]) -> bool:
        if not text or len(text) < 15:
            return False
        if text[-1] not in ".!?\"'":
            return False
        known_ids = {d["ad_variant_id"] for d in plan["decision_metrics_json"]} | {
            d["scope"]["scope_id"] for d in plan["decision_metrics_json"]
        } | {a["ad_variant_id"] for a in plan["allocations_json"]} | {
            a["scope"]["scope_id"] for a in plan["allocations_json"]
        }
        mentioned = set(re.findall(r"\b(?:ad_\d+|scope_\d+)\b", text))
        if known_ids and not mentioned.issubset(known_ids):
            return False
        # Every dollar/percent figure in LLM note must appear in verified source text
        source_blob = plan["rationale"] + " " + req["question"] + " " + json.dumps(plan["comparisons_json"])
        source_nums = set(re.findall(r"\d+(?:\.\d+)?", source_blob))
        for num in re.findall(r"(?:\$|%)?(\d+(?:\.\d+)?)(?:%|(?=\s*(?:USD|dollars|percent)))?", text):
            pass
        for m in re.finditer(r"\$(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)%", text):
            val = m.group(1) or m.group(2)
            if val not in source_nums and val.rstrip("0").rstrip(".") not in source_nums:
                return False
        return True

    def _call_ollama_rationale(self, req: dict[str, Any], plan: dict[str, Any]) -> str:
        prompt = (
            f"Question: {req['question'][:240]}\n"
            f"Verified decision: {plan['rationale']}\n"
            "Write ONE short sentence (<=20 words) summarizing the key takeaway for the client without changing any numbers."
        )
        with self._ollama_lock:
            resp = httpx.post(
                f"{OLLAMA_BASE_URL}/api/chat",
                json={
                    "model": OLLAMA_MODEL,
                    "stream": False,
                    "format": "json",
                    "keep_alive": "60m",
                    "options": {"num_ctx": 1024, "num_predict": 48, "temperature": 0.0},
                    "messages": [
                        {
                            "role": "system",
                            "content": 'Return JSON {"note":"..."} with one short complete sentence.',
                        },
                        {"role": "user", "content": prompt},
                    ],
                },
                timeout=30.0,
            )
        resp.raise_for_status()
        data = resp.json()
        self.usage_tracker.record_ollama_usage(
            "agent",
            req["case_id"],
            OLLAMA_MODEL,
            int(data.get("prompt_eval_count", 0) or 0),
            int(data.get("eval_count", 0) or 0),
        )
        content = data.get("message", {}).get("content", "")
        parsed = _extract_json_object(content)
        note = str(parsed.get("note") or "").strip()
        if self._is_rationale_grounded(note, plan, req):
            return f"{plan['rationale']} {note}"
        return plan["rationale"]

    def _solve_ollama_hybrid(self, req: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        plan, trace_steps = build_deterministic_plan(req, self.toolbox)
        check = self.toolbox.verify_plan_constraints(
            case_id=req["case_id"],
            as_of=req["as_of"],
            budget_usd=float(req["budget_usd"]),
            secondary_metric=req["secondary_metric"],
            secondary_operator=req["secondary_operator"],
            secondary_limit_pct=float(req["secondary_limit_pct"]),
            plan=plan,
        )
        trace_steps.append({"turn": 2, "tool": "verify_plan_constraints", "result_preview": json.dumps(check)})
        if self.backend == "ollama":
            try:
                new_rationale = self._call_ollama_rationale(req, plan)
                plan["rationale"] = new_rationale
                trace_steps.append({"turn": 3, "llm_model": OLLAMA_MODEL, "rationale": new_rationale})
            except Exception as exc:
                trace_steps.append({"turn": 3, "llm_error": str(exc)})
        return plan, trace_steps

    def solve_case(self, req: dict[str, Any]) -> dict[str, Any]:
        case_id = req["case_id"]
        if self.backend == "openai":
            plan, trace_steps = self._solve_with_openai(req)
        else:
            plan, trace_steps = self._solve_ollama_hybrid(req)

        normalized = self._normalize_plan(req, plan)
        if self.save_traces:
            TRACES_DIR.mkdir(parents=True, exist_ok=True)
            trace_obj = {
                "case_id": case_id,
                "backend": self.backend,
                "request": req,
                "steps": trace_steps,
                "final_output": normalized,
            }
            (TRACES_DIR / f"{case_id}.json").write_text(
                json.dumps(trace_obj, indent=2, ensure_ascii=False),
                encoding="utf-8",
            )
        return normalized

    @staticmethod
    def _fallback_empty_plan(req: dict[str, Any], reason: str) -> dict[str, Any]:
        return {
            "case_id": req["case_id"],
            "allocations_json": [],
            "unallocated_budget_usd": float(req["budget_usd"]),
            "decision_metrics_json": [],
            "creative_recommendations_json": [],
            "comparisons_json": [],
            "evidence_refs_json": [{"source_id": req["case_id"], "detail": reason}],
            "rationale": reason,
        }

    @staticmethod
    def _normalize_plan(req: dict[str, Any], plan: dict[str, Any]) -> dict[str, Any]:
        def ensure_list(v: Any) -> list[dict[str, Any]]:
            if isinstance(v, list):
                return [x for x in v if isinstance(x, dict)]
            return []

        allocs = ensure_list(plan.get("allocations_json"))
        allocs = [a for a in allocs if float(a.get("allocation_usd", 0) or 0) > 0]
        total_alloc = sum(float(a["allocation_usd"]) for a in allocs)
        budget = float(req["budget_usd"])
        unalloc = plan.get("unallocated_budget_usd")
        if not isinstance(unalloc, (int, float)) or abs((total_alloc + float(unalloc)) - budget) > 0.01:
            unalloc = round(budget - total_alloc, 2)
        if float(unalloc).is_integer():
            unalloc = int(unalloc)
        else:
            unalloc = round(float(unalloc), 2)

        return {
            "case_id": req["case_id"],
            "allocations_json": allocs,
            "unallocated_budget_usd": unalloc,
            "decision_metrics_json": ensure_list(plan.get("decision_metrics_json")),
            "creative_recommendations_json": ensure_list(plan.get("creative_recommendations_json")),
            "comparisons_json": ensure_list(plan.get("comparisons_json")),
            "evidence_refs_json": ensure_list(plan.get("evidence_refs_json")),
            "rationale": str(plan.get("rationale") or "").strip(),
        }

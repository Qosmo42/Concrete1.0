"""Real local LLM evaluation runner for V2 and P0+ performance regression gates.

Evaluates scripted single-turn and multi-turn snippets across Sales, Support,
Software, and Business packs (English, Hindi, Hinglish). Records per-snippet
JSON validity, retries, fallback usage, intent match, unverified/unflagged
numbers, repetition, banned phrases, multi-turn context reflection, TTFT, total
generation latency, and real process memory (private bytes, USS, and RSS).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import platform
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any

import psutil

APP_DIR = Path(__file__).resolve().parent.parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from occi.config import AppConfig, load_config, resolve_app_path  # noqa: E402
from occi.conversation.context import ContextEngine  # noqa: E402
from occi.events import Utterance  # noqa: E402
from occi.intelligence.llm_engine import LocalLlmEngine  # noqa: E402
from occi.intelligence.output_schema import (  # noqa: E402
    find_unverified_issues,
    is_repetitive_suggestion,
)
from occi.intelligence.recommender import RecommenderService  # noqa: E402
from occi.intelligence.retrieval import KnowledgeRetriever  # noqa: E402
from occi.intelligence.rules import match_pack_rules  # noqa: E402
from occi.intelligence.trigger import (  # noqa: E402
    build_pack_vocabulary,
    evaluate_trigger,
)
from occi.packs.loader import load_all_packs  # noqa: E402
from occi.system.offline_guard import install_offline_guard  # noqa: E402
from occi.system.timing import compute_percentile  # noqa: E402

DEFAULT_SNIPPETS_HONEST = APP_DIR / "tests" / "fixtures" / "llm_snippets_honest.json"
DEFAULT_SNIPPETS_50 = APP_DIR / "tests" / "fixtures" / "llm_snippets_50.json"
DEFAULT_EVAL_DEV = APP_DIR / "tests" / "fixtures" / "eval_dev" / "dev_cases.json"
DEFAULT_EVAL_HELDOUT = (
    APP_DIR / "tests" / "fixtures" / "eval_heldout" / "heldout_cases.json"
)
DEFAULT_HELDOUT_DIR = DEFAULT_EVAL_HELDOUT.parent


def verify_heldout_hashes(heldout_dir: Path = DEFAULT_HELDOUT_DIR) -> dict[str, str]:
    """Verify SHA-256 checksums of frozen ``eval_heldout/`` files; fail loudly on mismatch."""
    hashes_path = heldout_dir / "HASHES.json"
    if not hashes_path.is_file():
        raise RuntimeError(
            f"Missing frozen held-out checksum file: {hashes_path}. Refusing eval."
        )
    data = json.loads(hashes_path.read_text(encoding="utf-8"))
    expected_files: dict[str, str] = data.get("files", {})
    if not expected_files:
        raise RuntimeError(f"{hashes_path} declares no held-out file checksums.")

    raw_by_name = {
        p.name: p.read_bytes()
        for p in sorted(heldout_dir.iterdir())
        if p.is_file() and p.name != "HASHES.json"
    }
    if set(raw_by_name) != set(expected_files):
        raise RuntimeError(
            f"Frozen held-out file set mismatch: expected {sorted(expected_files)}, "
            f"got {sorted(raw_by_name)}."
        )
    verified: dict[str, str] = {}
    for fname, expected_digest in expected_files.items():
        raw = raw_by_name[fname]
        raw_digest = hashlib.sha256(raw).hexdigest()
        lf_digest = hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest()
        if expected_digest not in {raw_digest, lf_digest}:
            raise RuntimeError(
                f"Frozen held-out checksum mismatch for {fname}: "
                f"expected {expected_digest}, got {raw_digest}. Refusing eval."
            )
        verified[fname] = raw_digest
    return verified


def collect_environment_metadata() -> dict[str, Any]:
    """Capture host hardware, OS, and timestamp details for honest eval reporting."""
    cpu_name = platform.processor() or "unknown"
    try:
        proc = subprocess.run(
            [
                "powershell",
                "-NoProfile",
                "-Command",
                "(Get-CimInstance Win32_Processor | Select-Object -First 1 -ExpandProperty Name)",
            ],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            cpu_name = proc.stdout.strip()
    except Exception:
        pass
    mem_bytes = int(psutil.virtual_memory().total)
    return {
        "evaluated_at_local": datetime.now().isoformat(timespec="seconds"),
        "cpu_model": cpu_name,
        "physical_cores": psutil.cpu_count(logical=False),
        "logical_cores": os.cpu_count(),
        "ram_bytes": mem_bytes,
        "ram_gb": round(mem_bytes / (1024.0**3), 2),
        "windows_version": platform.platform(),
        "python_version": platform.python_version(),
    }


def _sample_memory_mb(proc: psutil.Process) -> dict[str, float]:
    info = proc.memory_full_info()
    return {
        "private_mb": round(
            float(getattr(info, "private", info.uss)) / (1024.0 * 1024.0), 2
        ),
        "uss_mb": round(float(info.uss) / (1024.0 * 1024.0), 2),
        "rss_mb": round(float(info.rss) / (1024.0 * 1024.0), 2),
    }


def evaluate_profile(
    profile_name: str,
    require_llm: bool = False,
    snippets_path: Path | None = None,
) -> dict[str, Any]:
    """Evaluate one LLM profile ('normal' or 'low_memory') across all scripted cases."""
    cfg: AppConfig = load_config()
    if profile_name == "low_memory":
        cfg = AppConfig.model_validate({**cfg.model_dump(), "low_memory_mode": True})
    else:
        data = cfg.model_dump()
        data["low_memory_mode"] = False
        data["llm"]["active_profile"] = profile_name
        cfg = AppConfig.model_validate(data)

    proc = psutil.Process(os.getpid())
    baseline_mem = _sample_memory_mb(proc)

    packs_dir = resolve_app_path(cfg.packs.directory, app_dir=APP_DIR)
    packs = load_all_packs(packs_dir).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)

    llm = LocalLlmEngine(cfg.llm, app_dir=APP_DIR)
    t_load = time.perf_counter()
    loaded = llm.load()
    load_seconds = round(time.perf_counter() - t_load, 3)

    if require_llm and not loaded:
        retriever.close()
        raise RuntimeError(
            f"GGUF model required for '{profile_name}' but failed: {llm.load_error}"
        )

    after_load_mem = _sample_memory_mb(proc)
    peak_private_mb = after_load_mem["private_mb"]
    peak_uss_mb = after_load_mem["uss_mb"]
    peak_rss_mb = after_load_mem["rss_mb"]

    resolved_snippets = snippets_path or DEFAULT_SNIPPETS_HONEST
    if not resolved_snippets.is_file():
        resolved_snippets = APP_DIR / "tests" / "fixtures" / "llm_snippets_30.json"
    snippets = json.loads(resolved_snippets.read_text(encoding="utf-8"))

    results: list[dict[str, Any]] = []
    shown_by_pack: dict[str, list[str]] = {}

    print(
        f"\n=== Profile: {profile_name} | model={llm.resolve_model_path().name} "
        f"| n_ctx={cfg.llm.get_active_profile().n_ctx} | loaded={loaded} ({load_seconds}s) "
        f"| cases={len(snippets)} ({resolved_snippets.name}) ===",
        flush=True,
    )

    try:
        for item in snippets:
            pack = packs[item["pack"]]
            ctx = ContextEngine(
                competitors=pack.manifest.entities.get("competitors", []),
                products=pack.manifest.entities.get("products", []),
                low_memory_mode=cfg.low_memory_mode,
                llm_summary_enabled=cfg.context.llm_summary_enabled,
            )
            svc = RecommenderService(
                config=cfg,
                system_prompt_path=APP_DIR / "prompts" / "copilot_system.txt",
                retriever=retriever,
                context_engine=ctx,
                llm_engine=llm,
            )
            utts: list[Utterance] = []
            for idx, turn in enumerate(item["turns"]):
                u = Utterance(
                    id=f"{item['id']}-t{idx}",
                    session_id=f"eval-{profile_name}-{item['id']}",
                    speaker=turn["speaker"],
                    start_time=float(idx),
                    end_time=float(idx + 1),
                    text=turn["text"],
                    normalized_text=turn["text"],
                    language=item["language"],
                    is_final=True,
                )
                ctx.process_utterance(u)
                utts.append(u)

            expected_should_suggest = bool(item.get("expected_should_suggest", True))
            category = str(
                item.get(
                    "category",
                    "clean" if expected_should_suggest else "negative",
                )
            )
            last_utt = utts[-1]
            rule_matches = match_pack_rules(
                last_utt.normalized_text or last_utt.text, pack.manifest
            )
            quick_cards = retriever.retrieve(
                pack=pack,
                recent_utterances=utts,
                top_k=1,
            )
            decision = evaluate_trigger(
                last_utt,
                rule_matches,
                min_words=cfg.trigger.min_words,
                force=False,
                retrieval_score=quick_cards[0].score if quick_cards else 0.0,
                retrieval_threshold=cfg.trigger.retrieval_threshold,
                pack_vocabulary=build_pack_vocabulary(pack),
                score_threshold=cfg.trigger.score_threshold,
            )

            # On negative inputs, respect real trigger gate (only run LLM if trigger fired).
            # On positive/noisy inputs, trigger naturally fires; if not, call generate_suggestion_sync(force=False).
            if not decision.should_trigger and not expected_should_suggest:
                row = {
                    "id": item["id"],
                    "pack": item["pack"],
                    "language": item["language"],
                    "category": category,
                    "expected_should_suggest": expected_should_suggest,
                    "triggered": False,
                    "trigger_reason": decision.reason,
                    "is_multi_turn": len(item["turns"]) > 1,
                    "prompt_text": last_utt.text,
                    "expected_intents": item.get("expected_intents", []),
                    "valid_json": True,
                    "llm_called": False,
                    "llm_skipped": True,
                    "cache_hit": False,
                    "retries_needed": 0,
                    "timeout_count": 0,
                    "fallback_used": False,
                    "fallback_reason": None,
                    "intent_correct": True,
                    "actual_intent": "none",
                    "should_suggest": False,
                    "invented_number_flag": False,
                    "unverified_numbers": [],
                    "unflagged_invented_number": False,
                    "repetition_flag": False,
                    "banned_phrase_hits": [],
                    "context_ok": True,
                    "context_matched_terms": [],
                    "time_to_first_token_ms": 0.0,
                    "total_generation_time_ms": 0.0,
                    "total_pipeline_ms": 0.0,
                    "prompt_tokens": 0,
                    "generated_tokens": 0,
                    "strategy": "none",
                    "confidence": "low",
                    "topic": "",
                    "suggested_reply": "",
                    "reason": decision.reason,
                    "card_ids_used": [],
                }
                results.append(row)
                print(
                    f"  [{item['id']}] ({category}) trigger=False ({decision.reason}) -> no suggestion",
                    flush=True,
                )
                continue

            suggestion, timings = svc.generate_suggestion_sync(
                pack=pack,
                recent_utterances=utts,
                trigger_utterance=last_utt,
                force=False,
            )

            mem_now = _sample_memory_mb(proc)
            peak_private_mb = max(peak_private_mb, mem_now["private_mb"])
            peak_uss_mb = max(peak_uss_mb, mem_now["uss_mb"])
            peak_rss_mb = max(peak_rss_mb, mem_now["rss_mb"])

            prior = shown_by_pack.setdefault(item["pack"], [])
            repeated = (
                is_repetitive_suggestion(suggestion.suggested_reply, prior)
                if suggestion.suggested_reply
                else False
            )
            if suggestion.suggested_reply:
                prior.append(suggestion.suggested_reply)

            extra_entities = (
                ctx.state.entities.competitors + ctx.state.entities.products
            )
            retrieved = retriever.retrieve(
                pack=pack,
                recent_utterances=utts,
                top_k=cfg.retrieval.top_k,
                extra_entities=extra_entities,
            )
            cards_by_id = {c.id: c for c in pack.cards}
            grounding_cards = [r.card for r in retrieved]
            for cid in suggestion.card_ids_used:
                if cid in cards_by_id and cards_by_id[cid] not in grounding_cards:
                    grounding_cards.append(cards_by_id[cid])

            independent_unverified = (
                find_unverified_issues(
                    suggestion.suggested_reply,
                    grounding_cards,
                    pack_claims=pack.claims,
                )
                if suggestion.suggested_reply
                else []
            )
            unflagged_invented = bool(
                independent_unverified and not suggestion.has_unverified_numbers
            )

            lowered_reply = suggestion.suggested_reply.lower()
            banned_hits = [
                b
                for b in item.get("must_not_contain", [])
                if b.lower() in lowered_reply
            ]

            context_required = [
                str(tok) for tok in item.get("context_must_reflect_any", [])
            ]
            context_matched = [
                tok for tok in context_required if tok.lower() in lowered_reply
            ]
            is_multi_turn = len(item["turns"]) > 1
            context_ok = True if not context_required else bool(context_matched)

            llm_skipped = bool(getattr(timings, "llm_skipped", False))
            cache_hit = bool(getattr(timings, "cache_hit", False))
            llm_called = (
                (not timings.used_cards_only) and (not llm_skipped) and (not cache_hit)
            )
            valid_json = (not timings.used_cards_only) and timings.valid_json
            expected_intents = item.get("expected_intents", [])
            intent_ok = (
                (suggestion.intent in expected_intents)
                if expected_should_suggest
                else (not suggestion.should_suggest)
            )

            row = {
                "id": item["id"],
                "pack": item["pack"],
                "language": item["language"],
                "category": category,
                "expected_should_suggest": expected_should_suggest,
                "triggered": decision.should_trigger,
                "trigger_reason": decision.reason,
                "is_multi_turn": is_multi_turn,
                "prompt_text": last_utt.text,
                "expected_intents": expected_intents,
                "valid_json": valid_json,
                "llm_called": llm_called,
                "llm_skipped": llm_skipped,
                "cache_hit": cache_hit,
                "retries_needed": timings.retries_needed,
                "timeout_count": int(getattr(timings, "timeout_count", 0)),
                "fallback_used": timings.used_cards_only,
                "fallback_reason": getattr(timings, "fallback_reason", None),
                "intent_correct": intent_ok,
                "actual_intent": suggestion.intent,
                "should_suggest": suggestion.should_suggest,
                "invented_number_flag": suggestion.has_unverified_numbers,
                "unverified_numbers": suggestion.unverified_numbers,
                "unflagged_invented_number": unflagged_invented,
                "repetition_flag": repeated,
                "banned_phrase_hits": banned_hits,
                "context_ok": context_ok,
                "context_matched_terms": context_matched,
                "time_to_first_token_ms": round(timings.llm_first_token_ms, 2),
                "total_generation_time_ms": round(timings.llm_complete_ms, 2),
                "total_pipeline_ms": round(timings.total_ms, 2),
                "prompt_tokens": int(getattr(timings, "prompt_tokens", 0)),
                "generated_tokens": (
                    int(llm.count_tokens(suggestion.suggested_reply))
                    if llm_called and suggestion.suggested_reply
                    else 0
                ),
                "strategy": suggestion.strategy,
                "confidence": suggestion.confidence,
                "topic": suggestion.topic,
                "suggested_reply": suggestion.suggested_reply,
                "reason": suggestion.reason,
                "card_ids_used": suggestion.card_ids_used,
            }
            results.append(row)

            ctx_note = f" ctx={context_ok}" if is_multi_turn else ""
            print(
                f"  [{item['id']}] ({category}) sug={suggestion.should_suggest} valid_json={valid_json} "
                f"fb={timings.used_cards_only} intent={suggestion.intent}({intent_ok}){ctx_note} "
                f"ttft={timings.llm_first_token_ms:.0f}ms total={timings.llm_complete_ms:.0f}ms",
                flush=True,
            )
    finally:
        llm.unload()
        retriever.close()

    total = len(results)
    positive_rows = [r for r in results if r["expected_should_suggest"]]
    negative_rows = [r for r in results if not r["expected_should_suggest"]]
    clean_rows = [r for r in results if r["category"] == "clean"]
    noisy_rows = [r for r in results if r["category"] == "noisy"]

    llm_called_rows = [r for r in results if r["llm_called"]]
    valid_no_fb = sum(1 for r in results if r["valid_json"] and not r["fallback_used"])
    valid_when_called = sum(1 for r in llm_called_rows if r["valid_json"])
    pos_intent_hits = sum(1 for r in positive_rows if r["intent_correct"])
    pos_suggested = sum(1 for r in positive_rows if r["should_suggest"])
    clean_suggested = sum(1 for r in clean_rows if r["should_suggest"])
    neg_false_suggestions = sum(1 for r in negative_rows if r["should_suggest"])
    neg_no_suggestions = len(negative_rows) - neg_false_suggestions
    noisy_suggested = sum(1 for r in noisy_rows if r["should_suggest"])
    noisy_intent_hits = sum(1 for r in noisy_rows if r["intent_correct"])

    intent_hits = pos_intent_hits
    pos_total = len(positive_rows)
    invented_flagged = sum(1 for r in results if r["invented_number_flag"])
    unflagged_invented_count = sum(1 for r in results if r["unflagged_invented_number"])
    repetitions = sum(1 for r in results if r["repetition_flag"])
    should_suggest_true = sum(1 for r in results if r["should_suggest"])
    banned_hits_count = sum(1 for r in results if r["banned_phrase_hits"])
    multi_rows = [r for r in results if r["is_multi_turn"]]
    multi_ctx_ok = sum(1 for r in multi_rows if r["context_ok"])
    multi_intent_ok = sum(1 for r in multi_rows if r["intent_correct"])
    fallback_reasons: dict[str, int] = {}
    for r in results:
        if r["fallback_used"]:
            reason_k = str(r.get("fallback_reason") or "invalid_json")
            fallback_reasons[reason_k] = fallback_reasons.get(reason_k, 0) + 1
    ttfts = [r["time_to_first_token_ms"] for r in llm_called_rows if r["valid_json"]]
    totals = [r["total_generation_time_ms"] for r in llm_called_rows if r["valid_json"]]
    prompt_toks = [
        r["prompt_tokens"] for r in llm_called_rows if r.get("prompt_tokens", 0) > 0
    ]
    gen_toks = [
        r["generated_tokens"]
        for r in llm_called_rows
        if r.get("generated_tokens", 0) > 0
    ]
    pipelines = [r["total_pipeline_ms"] for r in llm_called_rows]

    summary = {
        "profile": profile_name,
        "snippets_file": resolved_snippets.name,
        "model_file": llm.resolve_model_path().name,
        "n_ctx": cfg.llm.get_active_profile().n_ctx,
        "max_tokens": cfg.llm.get_active_profile().max_tokens,
        "avg_prompt_tokens": (
            round(sum(prompt_toks) / len(prompt_toks), 1) if prompt_toks else 0.0
        ),
        "p50_prompt_tokens": round(compute_percentile(prompt_toks, 50.0), 1),
        "avg_generated_tokens": (
            round(sum(gen_toks) / len(gen_toks), 1) if gen_toks else 0.0
        ),
        "p50_generated_tokens": round(compute_percentile(gen_toks, 50.0), 1),
        "load_seconds": load_seconds,
        "total_snippets": total,
        "llm_called_count": len(llm_called_rows),
        "llm_skipped_count": sum(1 for r in results if r["llm_skipped"]),
        "cache_hit_count": sum(1 for r in results if r["cache_hit"]),
        "valid_json_without_fallback_count": valid_no_fb,
        "valid_json_without_fallback_pct": (
            round(valid_no_fb * 100.0 / total, 1) if total else 0.0
        ),
        "valid_when_llm_called_count": valid_when_called,
        "valid_when_llm_called_pct": (
            round(valid_when_called * 100.0 / len(llm_called_rows), 1)
            if llm_called_rows
            else 100.0
        ),
        "fallback_count": sum(1 for r in results if r["fallback_used"]),
        "fallback_reasons": fallback_reasons,
        "timeout_count": sum(int(r.get("timeout_count", 0)) for r in results),
        "total_retries": sum(r["retries_needed"] for r in results),
        "should_suggest_true_count": should_suggest_true,
        "positive_total_count": pos_total,
        "clean_total_count": len(clean_rows),
        "clean_suggested_count": clean_suggested,
        "suggestion_given_when_needed_count": pos_suggested,
        "suggestion_given_when_needed_pct": (
            round(pos_suggested * 100.0 / pos_total, 1) if pos_total else 0.0
        ),
        "intent_correct_count": intent_hits,
        "intent_correct_pct": (
            round(intent_hits * 100.0 / pos_total, 1) if pos_total else 0.0
        ),
        "negative_total_count": len(negative_rows),
        "negative_no_suggestion_count": neg_no_suggestions,
        "false_suggestions_on_negatives_count": neg_false_suggestions,
        "false_suggestions_on_negatives_pct": (
            round(neg_false_suggestions * 100.0 / len(negative_rows), 1)
            if negative_rows
            else 0.0
        ),
        "noisy_inputs": {
            "total": len(noisy_rows),
            "suggested_count": noisy_suggested,
            "intent_correct_count": noisy_intent_hits,
            "intent_correct_pct": (
                round(noisy_intent_hits * 100.0 / len(noisy_rows), 1)
                if noisy_rows
                else 0.0
            ),
        },
        "invented_number_flagged_count": invented_flagged,
        "unflagged_invented_numbers_count": unflagged_invented_count,
        "banned_phrase_count": banned_hits_count,
        "repetition_count": repetitions,
        "multi_turn_total_count": len(multi_rows),
        "multi_turn_context_passed_count": multi_ctx_ok,
        "multi_turn_context_pct": (
            round(multi_ctx_ok * 100.0 / len(multi_rows), 1) if multi_rows else 0.0
        ),
        "multi_turn_intent_passed_count": multi_intent_ok,
        "avg_ttft_ms": round(sum(ttfts) / len(ttfts), 1) if ttfts else 0.0,
        "p50_ttft_ms": round(compute_percentile(ttfts, 50.0), 1),
        "p95_ttft_ms": round(compute_percentile(ttfts, 95.0), 1),
        "avg_gen_ms": round(sum(totals) / len(totals), 1) if totals else 0.0,
        "p50_gen_ms": round(compute_percentile(totals, 50.0), 1),
        "p95_gen_ms": round(compute_percentile(totals, 95.0), 1),
        "p50_pipeline_ms": round(compute_percentile(pipelines, 50.0), 1),
        "p95_pipeline_ms": round(compute_percentile(pipelines, 95.0), 1),
        "memory": {
            "baseline": baseline_mem,
            "after_load": after_load_mem,
            "peak_private_mb": peak_private_mb,
            "peak_uss_mb": peak_uss_mb,
            "peak_rss_mb": peak_rss_mb,
        },
    }

    if require_llm and (
        fallback_reasons.get("no_llm", 0) > 0
        or fallback_reasons.get("invalid_json", 0) > 0
    ):
        raise RuntimeError(
            f"Unexpected invalid/no_llm fallback under --require-llm "
            f"for profile '{profile_name}': {fallback_reasons}"
        )

    print(
        f"Summary ({profile_name}): intent={intent_hits}/{pos_total} ({summary['intent_correct_pct']}%) | "
        f"needed={pos_suggested}/{pos_total} (clean {clean_suggested}/{len(clean_rows)}) | "
        f"false_neg={neg_false_suggestions}/{len(negative_rows)} | "
        f"noisy_intent={noisy_intent_hits}/{len(noisy_rows)} ({summary['noisy_inputs']['intent_correct_pct']}%) | "
        f"fallbacks={summary['fallback_count']} {fallback_reasons}",
        flush=True,
    )
    return {"summary": summary, "results": results}


def _print_suite_comparison(
    profile: str,
    dev_summary: dict[str, Any],
    held_summary: dict[str, Any],
) -> None:
    """Print side-by-side dev vs held-out metrics on the terminal."""
    print(f"\n--- Dev vs Held-Out Comparison ({profile}) ---")
    print(f"{'Metric':<34} | {'eval_dev':>14} | {'eval_heldout':>14}")
    print("-" * 68)
    rows = [
        (
            "Intent accuracy",
            f"{dev_summary['intent_correct_pct']}%",
            f"{held_summary['intent_correct_pct']}%",
        ),
        (
            "Suggested when needed",
            f"{dev_summary['suggestion_given_when_needed_pct']}%",
            f"{held_summary['suggestion_given_when_needed_pct']}%",
        ),
        (
            "Small-talk false suggestions",
            f"{dev_summary['false_suggestions_on_negatives_pct']}%",
            f"{held_summary['false_suggestions_on_negatives_pct']}%",
        ),
        (
            "Real-ASR noisy intent",
            f"{dev_summary['noisy_inputs']['intent_correct_pct']}%",
            f"{held_summary['noisy_inputs']['intent_correct_pct']}%",
        ),
        (
            "Multi-turn context score",
            f"{dev_summary['multi_turn_context_pct']}%",
            f"{held_summary['multi_turn_context_pct']}%",
        ),
        (
            "Valid JSON when LLM called",
            f"{dev_summary['valid_when_llm_called_pct']}%",
            f"{held_summary['valid_when_llm_called_pct']}%",
        ),
        (
            "Unflagged invented figures",
            str(dev_summary["unflagged_invented_numbers_count"]),
            str(held_summary["unflagged_invented_numbers_count"]),
        ),
        (
            "P50 gen latency (ms)",
            str(dev_summary["p50_gen_ms"]),
            str(held_summary["p50_gen_ms"]),
        ),
        (
            "Peak private RAM (MB)",
            str(dev_summary["memory"]["peak_private_mb"]),
            str(held_summary["memory"]["peak_private_mb"]),
        ),
    ]
    for name, dv, hv in rows:
        print(f"{name:<34} | {dv:>14} | {hv:>14}")


def main() -> int:
    """CLI entry point for V2 / P2.6 real LLM evaluation."""
    parser = argparse.ArgumentParser(description="OCCI Real LLM Evaluation")
    parser.add_argument(
        "--require-llm",
        action="store_true",
        help="Fail loudly if the GGUF model fails to load or ANY snippet uses fallback.",
    )
    parser.add_argument(
        "--profile",
        choices=["normal", "low_memory", "both"],
        default="both",
        help="Which LLM profile(s) to evaluate (default: both).",
    )
    parser.add_argument(
        "--suite",
        choices=["dev", "heldout", "both", "legacy"],
        default="legacy",
        help="Which eval suite to run: dev, frozen heldout, both side-by-side, or legacy.",
    )
    parser.add_argument(
        "--snippets",
        type=Path,
        default=None,
        help="Optional custom evaluation fixture JSON path (overrides --suite).",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=APP_DIR / "reports" / "llm_real_eval.json",
        help="Path to write JSON evaluation report.",
    )
    args = parser.parse_args()

    cfg = load_config()
    install_offline_guard(allow_loopback=cfg.system.allow_loopback)

    env_meta = collect_environment_metadata()
    profiles = ["normal", "low_memory"] if args.profile == "both" else [args.profile]
    error_msg: str | None = None

    if args.snippets is not None:
        suite_targets = [("custom", args.snippets)]
        if args.snippets.resolve().parent == DEFAULT_HELDOUT_DIR.resolve():
            verify_heldout_hashes()
    elif args.suite == "dev":
        suite_targets = [("eval_dev", DEFAULT_EVAL_DEV)]
    elif args.suite == "heldout":
        verify_heldout_hashes()
        suite_targets = [("eval_heldout", DEFAULT_EVAL_HELDOUT)]
    elif args.suite == "both":
        verify_heldout_hashes()
        suite_targets = [
            ("eval_dev", DEFAULT_EVAL_DEV),
            ("eval_heldout", DEFAULT_EVAL_HELDOUT),
        ]
    else:
        suite_targets = [("legacy", DEFAULT_SNIPPETS_HONEST)]

    evaluations: dict[str, Any] = {}
    suites_out: dict[str, dict[str, Any]] = {}

    for suite_name, suite_path in suite_targets:
        suites_out[suite_name] = {}
        for prof in profiles:
            try:
                res = evaluate_profile(
                    prof,
                    require_llm=args.require_llm,
                    snippets_path=suite_path,
                )
                suites_out[suite_name][prof] = res
                if len(suite_targets) == 1:
                    evaluations[prof] = res
            except Exception as exc:
                error_msg = str(exc)
                print(
                    f"ERROR evaluating '{prof}' on '{suite_name}': {exc}",
                    file=sys.stderr,
                )
                break
        if error_msg:
            break

    if not error_msg and "eval_dev" in suites_out and "eval_heldout" in suites_out:
        for prof in profiles:
            if prof in suites_out["eval_dev"] and prof in suites_out["eval_heldout"]:
                _print_suite_comparison(
                    prof,
                    suites_out["eval_dev"][prof]["summary"],
                    suites_out["eval_heldout"][prof]["summary"],
                )

    payload: dict[str, Any] = {
        "environment": env_meta,
        "suite": args.suite if args.snippets is None else "custom",
        "suites": suites_out,
        "profiles": (
            evaluations if evaluations else suites_out.get(suite_targets[0][0], {})
        ),
        "error": error_msg,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(f"\nSaved report to {args.output}")
    return 1 if error_msg else 0


if __name__ == "__main__":
    raise SystemExit(main())

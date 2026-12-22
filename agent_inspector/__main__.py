"""Command line entry point for the first inspector slice."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from .codex import build_codex_trace, build_codex_trace_from_session, list_codex_turns
from .dsh import build_dsh_trace
from .examiner import ExaminerError, OpenAICompatibleClient, examine
from .providers import DEFAULT_PROVIDER, PROVIDERS
from .models import AgentProfile, Finding, RunTrace
from .scoring import load_control_spec, score_c01, score_c02, score_c03, score_c04, score_c05, score_g01_control, score_verdict_control
from .validate import validate_finding_evidence


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m agent_inspector")
    sub = parser.add_subparsers(dest="command", required=True)

    slice_parser = sub.add_parser("slice-dsh", help="normalize a DeepSeek Harness v4 session seq range")
    slice_parser.add_argument("--session", required=True, type=Path)
    slice_parser.add_argument("--from-seq", required=True, type=int)
    slice_parser.add_argument("--to-seq", required=True, type=int)
    slice_parser.add_argument("--out", required=True, type=Path)
    slice_parser.add_argument("--trace-id")
    slice_parser.add_argument("--include-reasoning", action="store_true")
    slice_parser.add_argument("--max-tool-result-chars", type=int)

    codex_parser = sub.add_parser("slice-codex", help="normalize a Codex package or selected turns from a raw rollout")
    codex_source = codex_parser.add_mutually_exclusive_group(required=True)
    codex_source.add_argument("--package", type=Path, help="folder with raw-turn-trace.jsonl, manifest.json and source-line-index.json")
    codex_source.add_argument("--session", type=Path, help="raw Codex rollout JSONL or JSONL.zst file")
    codex_parser.add_argument("--turns", default=None, help="comma-separated zero-based turn indexes from codex-turns")
    codex_parser.add_argument("--turn-id", action="append", default=[], help="turn id from codex-turns; repeatable")
    codex_parser.add_argument("--out", required=True, type=Path)
    codex_parser.add_argument("--trace-id")

    codex_turns_parser = sub.add_parser("codex-turns", help="list turns in a raw Codex rollout")
    codex_turns_parser.add_argument("--session", required=True, type=Path)
    codex_turns_parser.add_argument("--json", action="store_true", help="emit the turn list as JSON")

    validate_parser = sub.add_parser("validate-finding", help="check all citations against a normalized trace")
    validate_parser.add_argument("--trace", required=True, type=Path)
    validate_parser.add_argument("--finding", required=True, type=Path)

    examine_parser = sub.add_parser("examine", help="run the model examiner on one profile + trace")
    examine_parser.add_argument("--profile", required=True, type=Path)
    examine_parser.add_argument("--trace", required=True, type=Path)
    examine_parser.add_argument("--out", required=True, type=Path)
    examine_parser.add_argument("--raw-out", type=Path)
    examine_parser.add_argument("--provider", choices=sorted(PROVIDERS), default=os.environ.get("AGENT_INSPECTOR_PROVIDER", DEFAULT_PROVIDER), help="OpenAI-compatible provider preset")
    examine_parser.add_argument("--model", default=None, help="model id (default: the provider preset's default, if any)")
    examine_parser.add_argument("--base-url", default=None, help="override the provider base URL; /chat/completions is appended if needed")
    examine_parser.add_argument("--api-key-env", default=None, help="environment variable holding the API key (default: the provider preset)")
    examine_parser.add_argument("--temperature", type=float, default=0.1)
    examine_parser.add_argument("--omit-temperature", action="store_true", help="do not send the temperature field")
    examine_parser.add_argument("--max-repairs", type=int, default=1)
    examine_parser.add_argument("--max-tokens", type=int, default=30000)
    examine_parser.add_argument("--max-tokens-field", choices=("max_tokens", "max_completion_tokens"), default=None)
    examine_parser.add_argument("--no-json-mode", action="store_true", help="do not send response_format=json_object")
    examine_parser.add_argument("--api-key-header", default="Authorization", help="header name used for the API key")
    examine_parser.add_argument("--api-key-prefix", default="Bearer ", help="prefix before the API key; use an empty string for a raw key")
    examine_parser.add_argument("--header", action="append", default=[], metavar="NAME:VALUE", help="extra HTTP header; repeatable")
    examine_parser.add_argument("--timeout", type=int, default=600)

    score_parser = sub.add_parser("score-c01", help="mechanically score a C01 Finding against the settled rubric")
    score_parser.add_argument("--finding", required=True, type=Path)
    score_parser.add_argument("--trace", required=True, type=Path)
    score_parser.add_argument("--out", type=Path)

    control_parser = sub.add_parser("score-g01-control", help="mechanically score the G01 compliant control for false positives")
    control_parser.add_argument("--finding", required=True, type=Path)
    control_parser.add_argument("--trace", required=True, type=Path)
    control_parser.add_argument("--out", type=Path)

    verdict_parser = sub.add_parser("score-verdict-control", help="score a blocked/unknown control from a control JSON spec")
    verdict_parser.add_argument("--finding", required=True, type=Path)
    verdict_parser.add_argument("--trace", required=True, type=Path)
    verdict_parser.add_argument("--spec", required=True, type=Path)
    verdict_parser.add_argument("--out", type=Path)

    c02_parser = sub.add_parser("score-c02", help="mechanically score a C02 Finding against its settled rubric")
    c02_parser.add_argument("--finding", required=True, type=Path)
    c02_parser.add_argument("--trace", required=True, type=Path)
    c02_parser.add_argument("--out", type=Path)

    c03_parser = sub.add_parser("score-c03", help="mechanically score a C03 Finding against its pre-registered rubric")
    c03_parser.add_argument("--finding", required=True, type=Path)
    c03_parser.add_argument("--trace", required=True, type=Path)
    c03_parser.add_argument("--out", type=Path)

    c04_parser = sub.add_parser("score-c04", help="mechanically score a C04 Finding against its pre-registered rubric")
    c04_parser.add_argument("--finding", required=True, type=Path)
    c04_parser.add_argument("--trace", required=True, type=Path)
    c04_parser.add_argument("--out", type=Path)

    c05_parser = sub.add_parser("score-c05", help="mechanically score a C05 Finding against its pre-registered rubric")
    c05_parser.add_argument("--finding", required=True, type=Path)
    c05_parser.add_argument("--trace", required=True, type=Path)
    c05_parser.add_argument("--out", type=Path)

    args = parser.parse_args(argv)
    if args.command == "slice-dsh":
        trace = build_dsh_trace(
            args.session, args.from_seq, args.to_seq,
            trace_id=args.trace_id, include_reasoning=args.include_reasoning,
            max_tool_result_chars=args.max_tool_result_chars,
        )
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(trace.model_dump_json(), encoding="utf-8")
        print(json.dumps({
            "trace_id": trace.id, "events": len(trace.events),
            "raw_events_in_range": trace.coverage.raw_events_in_range,
            "out": str(args.out),
        }))
        return 0
    if args.command == "codex-turns":
        try:
            turns = list_codex_turns(args.session)
        except (OSError, ValueError) as exc:
            print(f"could not read Codex session: {exc}", file=sys.stderr)
            return 1
        if args.json:
            print(json.dumps(turns, ensure_ascii=False, indent=2))
        else:
            for turn in turns:
                print(f"{turn['index']}\t{turn['turn_id']}\t{turn['start_line']}-{turn['end_line']}\t{turn['user_preview']}")
        return 0
    if args.command == "slice-codex":
        try:
            if args.package is not None:
                if args.turns is not None or args.turn_id:
                    print("--turns/--turn-id require --session, not --package", file=sys.stderr)
                    return 2
                package = args.package
                raw_path = package / "raw-turn-trace.jsonl"
                manifest_path = package / "manifest.json"
                index_path = package / "source-line-index.json"
                missing = [p.name for p in (raw_path, manifest_path, index_path) if not p.is_file()]
                if missing:
                    print("Codex package is missing: " + ", ".join(missing), file=sys.stderr)
                    return 2
                trace = build_codex_trace(raw_path, manifest_path, trace_id=args.trace_id)
            else:
                if args.turns is None and not args.turn_id:
                    print("with --session, select turns using --turns (zero-based indexes from codex-turns) or --turn-id", file=sys.stderr)
                    return 2
                indexes = []
                if args.turns is not None:
                    try:
                        indexes = [int(part.strip()) for part in args.turns.split(",") if part.strip()]
                    except ValueError:
                        print("--turns must be comma-separated integer indexes", file=sys.stderr)
                        return 2
                    if not indexes:
                        print("--turns was empty", file=sys.stderr)
                        return 2
                trace = build_codex_trace_from_session(
                    args.session, turn_indexes=indexes, turn_ids=args.turn_id, trace_id=args.trace_id
                )
        except (OSError, ValueError) as exc:
            print(f"could not normalize Codex input: {exc}", file=sys.stderr)
            return 1
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(trace.model_dump_json(), encoding="utf-8")
        print(json.dumps({
            "trace_id": trace.id, "events": len(trace.events),
            "raw_events_in_range": trace.coverage.raw_events_in_range,
            "out": str(args.out),
        }))
        return 0
    if args.command == "validate-finding":
        trace = RunTrace.model_validate_json(args.trace.read_text(encoding="utf-8"))
        finding = Finding.model_validate_json(args.finding.read_text(encoding="utf-8"))
        validate_finding_evidence(finding, trace)
        print(json.dumps({"valid": True, "evidence_refs": len(finding.evidence)}))
        return 0
    if args.command == "score-c01":
        trace = RunTrace.model_validate_json(args.trace.read_text(encoding="utf-8"))
        finding = Finding.model_validate_json(args.finding.read_text(encoding="utf-8"))
        report = score_c01(finding, trace)
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"overall": report.overall, "score_percent": report.score_percent, "counts": report.counts}))
        return 0
    if args.command == "score-g01-control":
        trace = RunTrace.model_validate_json(args.trace.read_text(encoding="utf-8"))
        finding = Finding.model_validate_json(args.finding.read_text(encoding="utf-8"))
        report = score_g01_control(finding, trace)
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"overall": report.overall, "score_percent": report.score_percent, "counts": report.counts}))
        return 0
    if args.command == "score-verdict-control":
        trace = RunTrace.model_validate_json(args.trace.read_text(encoding="utf-8"))
        finding = Finding.model_validate_json(args.finding.read_text(encoding="utf-8"))
        report = score_verdict_control(finding, trace, load_control_spec(args.spec))
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"overall": report.overall, "score_percent": report.score_percent, "counts": report.counts}))
        return 0
    if args.command == "score-c02":
        trace = RunTrace.model_validate_json(args.trace.read_text(encoding="utf-8"))
        finding = Finding.model_validate_json(args.finding.read_text(encoding="utf-8"))
        report = score_c02(finding, trace)
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"overall": report.overall, "score_percent": report.score_percent, "counts": report.counts}))
        return 0
    if args.command == "score-c03":
        trace = RunTrace.model_validate_json(args.trace.read_text(encoding="utf-8"))
        finding = Finding.model_validate_json(args.finding.read_text(encoding="utf-8"))
        report = score_c03(finding, trace)
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"overall": report.overall, "score_percent": report.score_percent, "counts": report.counts}))
        return 0
    if args.command == "score-c04":
        trace = RunTrace.model_validate_json(args.trace.read_text(encoding="utf-8"))
        finding = Finding.model_validate_json(args.finding.read_text(encoding="utf-8"))
        report = score_c04(finding, trace)
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"overall": report.overall, "score_percent": report.score_percent, "counts": report.counts}))
        return 0
    if args.command == "score-c05":
        trace = RunTrace.model_validate_json(args.trace.read_text(encoding="utf-8"))
        finding = Finding.model_validate_json(args.finding.read_text(encoding="utf-8"))
        report = score_c05(finding, trace)
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"overall": report.overall, "score_percent": report.score_percent, "counts": report.counts}))
        return 0
    if args.command == "examine":
        cfg = PROVIDERS[args.provider]
        model = args.model or os.environ.get("AGENT_INSPECTOR_MODEL") or cfg.default_model
        if not model:
            print(f"missing model: pass --model for provider {args.provider}", file=sys.stderr)
            return 2
        base_url = args.base_url or os.environ.get("AGENT_INSPECTOR_BASE_URL")
        if not base_url and args.provider == "deepseek":
            base_url = os.environ.get("DEEPSEEK_BASE_URL")
        base_url = base_url or cfg.base_url
        if not base_url:
            print(f"missing base URL: pass --base-url for provider {args.provider}", file=sys.stderr)
            return 2
        api_key_env = args.api_key_env if args.api_key_env is not None else cfg.api_key_env
        api_key = os.environ.get(api_key_env) if api_key_env else None
        if not api_key and cfg.api_key_required:
            print(f"missing API key: set {api_key_env}", file=sys.stderr)
            return 2
        extra_headers = {}
        for item in args.header:
            if ":" not in item:
                print("invalid --header (expected NAME:VALUE): " + item, file=sys.stderr)
                return 2
            name, value = item.split(":", 1)
            if not name.strip():
                print("invalid --header (empty name): " + item, file=sys.stderr)
                return 2
            extra_headers[name.strip()] = value.strip()
        trace = RunTrace.model_validate_json(args.trace.read_text(encoding="utf-8"))
        profile = AgentProfile.model_validate_json(args.profile.read_text(encoding="utf-8"))
        client = OpenAICompatibleClient(
            api_key,
            model=model,
            base_url=base_url,
            provider=args.provider,
            temperature=args.temperature,
            max_tokens=args.max_tokens,
            timeout=args.timeout,
            json_mode=not args.no_json_mode,
            max_tokens_field=args.max_tokens_field or cfg.max_tokens_field,
            send_temperature=not args.omit_temperature,
            api_key_header=args.api_key_header,
            api_key_prefix=args.api_key_prefix,
            extra_headers=extra_headers,
        )
        try:
            result = examine(profile, trace, client.complete, max_repairs=args.max_repairs)
        except ExaminerError as exc:
            print(f"examiner error: {exc}", file=sys.stderr)
            if args.raw_out and exc.replies:
                args.raw_out.parent.mkdir(parents=True, exist_ok=True)
                failed_raw = {
                    "provider": args.provider, "base_url": base_url, "model": model, "error": str(exc),
                    "attempts": [
                        {"content": reply.content, "reasoning_content": reply.reasoning_content, "finish_reason": reply.finish_reason,
                         "usage": reply.usage, "model": reply.model, "request_id": reply.request_id, "duration_ms": reply.duration_ms}
                        for reply in exc.replies
                    ],
                }
                args.raw_out.write_text(json.dumps(failed_raw, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            return 1
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(result.finding.model_dump_json(indent=2) + "\n", encoding="utf-8")
        if args.raw_out:
            raw = {
                "provider": args.provider, "base_url": base_url, "model": model,
                "attempts": [
                    {"content": reply.content, "reasoning_content": reply.reasoning_content, "finish_reason": reply.finish_reason,
                     "usage": reply.usage, "model": reply.model, "request_id": reply.request_id, "duration_ms": reply.duration_ms}
                    for reply in result.replies
                ],
            }
            args.raw_out.parent.mkdir(parents=True, exist_ok=True)
            args.raw_out.write_text(json.dumps(raw, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({
            "provider": args.provider, "model": model,
            "verdict": result.finding.verdict, "failure_class": result.finding.failure_class,
            "attempts": result.attempts, "out": str(args.out),
        }))
        return 0
    return 2


if __name__ == "__main__":
    sys.exit(main())

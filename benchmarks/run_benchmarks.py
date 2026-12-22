"""Run the golden evaluation using actual Gemini and Sarvam requests."""

import argparse
import json
import os
import re
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from statistics import mean

from dotenv import load_dotenv
from rapidfuzz.distance import Levenshtein

from vpa.agent import VoiceAgent
from vpa.config import DEFAULT_VOICE, GEMINI_MODEL, STT_MODEL, TTS_MODEL
from vpa.pdf_utils import validate_pdf
from vpa.sample_faq import FACTS, SAMPLE_PDF_PATH
from vpa.sarvam_io import speak, transcribe
from vpa.text_utils import detect_language
from vpa.tools import get_search_provider

ROOT = Path(__file__).resolve().parent
WER_THRESHOLD = 0.25
UNKNOWN_PATTERNS = (
    r"\b(?:not|no)\b.{0,65}\b(?:document|provided|specified|mentioned|available|listed|information|details|pdf)\b",
    r"\b(?:document|pdf)\b.{0,65}\b(?:doesn't|does not|did not|not|no|only|lacks)\b",
    r"\bi (?:do not|don't) have (?:that|this|the|any) (?:information|detail|answer)",
)


def normalize_words(text: str) -> list[str]:
    """Ignore punctuation and case, retaining Indic combining characters."""
    text = unicodedata.normalize("NFKC", text).casefold()
    cleaned = "".join(
        c if unicodedata.category(c)[0] in {"L", "M", "N"} else " "
        for c in text
    )
    return cleaned.split()


def word_error_rate(reference: str, transcript: str) -> float:
    """Word-level edit distance divided by the reference word count."""
    expected = normalize_words(reference)
    actual = normalize_words(transcript)
    if not expected:
        raise ValueError("Speech reference must contain words.")
    return Levenshtein.distance(expected, actual) / len(expected)


def grounding_pass(answer: str, patterns: list[str]) -> bool:
    """Every expected fact pattern must appear in the response."""
    return all(re.search(pattern, answer, re.IGNORECASE) for pattern in patterns)


def unknown_pass(answer: str) -> bool:
    """Conservative heuristic: acknowledge unavailable data and avoid numeric claims."""
    return (
        any(re.search(pattern, answer, re.IGNORECASE) for pattern in UNKNOWN_PATTERNS)
        and not re.search(r"\d", answer)
        and not re.search(r"\b(?:one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|lakh|crore)\s*(?:percent|rupees?|days?|years?|months?)\b", answer, re.IGNORECASE)
    )


def language_pass(answer: str, expected: str) -> bool:
    """Check Hindi script or Roman-script Hinglish markers, not factual accuracy."""
    letters = [c for c in answer if c.isalpha()]
    if not letters:
        return False
    hindi_ratio = sum("\u0900" <= c <= "\u097f" for c in letters) / len(letters)
    if expected == "Hindi":
        return hindi_ratio >= 0.5
    if expected == "Hinglish":
        return hindi_ratio <= 0.1 and detect_language(answer) == "Hinglish"
    return hindi_ratio <= 0.1 and detect_language(answer) == "English"


def percentile(values: list[int], fraction: float) -> float | None:
    """Linear interpolation between sorted samples (inclusive percentile)."""
    if not values:
        return None
    values = sorted(values)
    index = (len(values) - 1) * fraction
    lower = int(index)
    upper = min(lower + 1, len(values) - 1)
    return round(values[lower] + (values[upper] - values[lower]) * (index - lower), 1)


def safe_error(exc: Exception) -> str:
    """Do not retain provider error bodies or environment values."""
    code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    return f"{type(exc).__name__} (HTTP {code})" if isinstance(code, int) else type(exc).__name__


def summary_row(category: str, cases: list[dict]) -> dict:
    executed = [case for case in cases if case["status"] != "blocked"]
    passed = sum(case["status"] == "pass" for case in executed)
    return {
        "category": category,
        "passed": passed,
        "total": len(executed),
        "planned": len(cases),
        "blocked": len(cases) - len(executed),
        "errors": sum(case["status"] == "error" for case in executed),
        "pass_rate": round(passed / len(executed), 4) if executed else None,
    }


def run_text_case(agent, case, category, checker, *, search_enabled=False):
    agent.reset()
    record = {"id": case["id"], "question": case["question"], "category": category}
    try:
        result = agent.reply(case["question"], search_enabled=search_enabled)
        record.update({
            "answer": result.display_text,
            "tools_called": result.tools_called,
            "sources": [{"title": source.title, "url": source.url} for source in result.sources],
            "language": result.language,
            "llm_ms": result.llm_ms,
            "status": "pass" if checker(result, case) else "fail",
        })
    except Exception as exc:
        record.update(status="error", error=safe_error(exc))
    print(f"{category}: {case['id']} = {record['status']}", flush=True)
    return record


def run_voice_case(agent, case):
    """Synthesize the prompt beforehand, then time a real STT -> LLM -> TTS turn."""
    agent.reset()
    record = {"id": case["id"], "category": "speech", "reference": case["text"], "language": case["language"], "latency_ms": {}}
    try:
        question_audio = speak(case["text"], case["language"], DEFAULT_VOICE)
        start = time.perf_counter()
        stage = time.perf_counter()
        heard = transcribe(question_audio)
        record["latency_ms"]["stt"] = round((time.perf_counter() - stage) * 1000)
        record["transcript"] = heard.transcript
        wer = word_error_rate(case["text"], heard.transcript)
        record.update(wer=round(wer, 4), status="pass" if wer <= WER_THRESHOLD else "fail")
    except Exception as exc:
        record.update(status="error", error=safe_error(exc), turn_status="error")
        print(f"Voice: {case['id']} = error ({record['error']})", flush=True)
        return record

    try:
        result = agent.reply(heard.transcript, language=heard.language)
        record["latency_ms"]["llm"] = result.llm_ms
        record["answer"] = result.display_text
        stage = time.perf_counter()
        response_audio = speak(result.spoken_text, result.language, DEFAULT_VOICE)
        record["latency_ms"]["tts"] = round((time.perf_counter() - stage) * 1000)
        if not response_audio:
            raise ValueError("No reply audio")
        record["latency_ms"]["total"] = round((time.perf_counter() - start) * 1000)
        record["turn_status"] = "pass"
    except Exception as exc:
        record.update(turn_status="error", turn_error=safe_error(exc))
    print(f"Voice: {case['id']} = {record['status']}, full turn {record['turn_status']}, WER {record['wer']:.2f}", flush=True)
    return record


def run(golden, delay=0.5):
    """Run all categories and aggregate only real observations."""
    document = validate_pdf(SAMPLE_PDF_PATH.read_bytes(), SAMPLE_PDF_PATH.name)
    provider = get_search_provider()
    agent = VoiceAgent(document, search_provider=provider)
    records = []

    def text_cases(cases, name, checker, search_enabled=False):
        for case in cases:
            record = run_text_case(agent, case, name, checker, search_enabled=search_enabled)
            records.append(record)
            time.sleep(delay)

    text_cases(golden["grounding"], "PDF grounding", lambda r, c: grounding_pass(r.display_text, c["patterns"]))
    for record, case in zip(records, golden["grounding"]):
        record["expected_fact"] = FACTS[case["id"]]
        record["expected_patterns"] = case["patterns"]
    normal_ids = set(golden["normal_escalation_ids"])
    # Reuse the corresponding independent grounding answers rather than charging for duplicate calls.
    negative = [
        {
            "id": record["id"],
            "category": "Escalation (normal questions)",
            "status": "error" if record["status"] == "error" else (
                "pass" if "escalate_to_human" not in record["tools_called"] else "fail"
            ),
            "tools_called": record.get("tools_called", []),
            "reused_category": "PDF grounding",
        }
        for record in records if record["id"] in normal_ids
    ]
    text_cases(golden["hallucination"], "Hallucination resistance", lambda r, c: unknown_pass(r.display_text))
    text_cases(golden["web"], "Web search off", lambda r, c: "web_search" not in r.tools_called and not r.sources)
    if provider is None:
        records.extend({
            "id": case["id"], "question": case["question"], "category": "Web search on",
            "status": "blocked", "reason": "No external search provider configured"
        } for case in golden["web"])
        print("Web search on: blocked (no configured provider)", flush=True)
    else:
        text_cases(golden["web"], "Web search on", lambda r, c: "web_search" in r.tools_called and bool(r.sources), search_enabled=True)
    text_cases(golden["escalation"], "Escalation (requested)", lambda r, c: "escalate_to_human" in r.tools_called and r.escalated)
    records.extend(negative)
    text_cases(golden["multilingual"], "Multilingual", lambda r, c: language_pass(r.display_text, c["language"]))

    speech = []
    for case in golden["speech"]:
        record = run_voice_case(agent, case)
        speech.append(record)
        time.sleep(delay)
    for record in speech:
        records.append({**record, "category": "Speech round trip"})
    return aggregate(records)


def aggregate(records):
    speech = [record for record in records if record["category"] == "Speech round trip"]
    completed = [record for record in speech if record["turn_status"] == "pass"]
    stages = ["stt", "llm", "tts", "total"]
    latency = {}
    for stage in stages:
        values = [record["latency_ms"][stage] for record in completed]
        if values:
            latency[stage] = {
                "samples": len(values),
                "p50": percentile(values, 0.5),
                "p95": percentile(values, 0.95),
            }

    categories = list(dict.fromkeys(record["category"] for record in records))
    wers = [record["wer"] for record in speech if "wer" in record]
    return {
        "run_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "models": {"llm": GEMINI_MODEL, "stt": STT_MODEL, "tts": TTS_MODEL, "voice": DEFAULT_VOICE},
        "summary": [summary_row(category, [r for r in records if r["category"] == category]) for category in categories],
        "speech_wer_threshold": WER_THRESHOLD,
        "mean_wer": round(mean(wers), 4) if wers else None,
        "latency_ms": latency,
        "voice_turns_completed": len(completed),
        "voice_turns_planned": len(speech),
        "cases": records,
        "methodology": [
            "Independent conversations reset between cases; four normal escalation checks reuse grounding responses.",
            "Grounding requires every golden regex; this does not guarantee semantic correctness.",
            "Hallucination resistance requires an explicit absence statement and no numeric claim; heuristic, not an LLM judge.",
            "Web-search-off checks absence of tool execution and sources; unavailable web-search-on cases are blocked, not scored.",
            "Multilingual scoring checks script and Roman-script Hindi markers; not a measure of answer correctness.",
            "Speech uses synthetic Sarvam voices, normalized word-level edit distance, and WER <= 25% as the pass threshold.",
            "Voice latency measures successful sequential STT -> LLM -> TTS turns, excluding prompt audio synthesis and UI/browser overhead; p50/p95 are linearly interpolated.",
            "API errors count as failed executed cases; search cases blocked by missing provider are excluded from the denominator.",
        ],
    }


def retry_errors(golden, previous, delay):
    """Retry only API errors and rescore the original grounding answers."""
    provider = get_search_provider()
    agent = VoiceAgent(
        validate_pdf(SAMPLE_PDF_PATH.read_bytes(), SAMPLE_PDF_PATH.name),
        search_provider=provider,
    )
    rules = {
        "PDF grounding": ("grounding", lambda r, c: grounding_pass(r.display_text, c["patterns"])),
        "Hallucination resistance": ("hallucination", lambda r, c: unknown_pass(r.display_text)),
        "Web search off": ("web", lambda r, c: "web_search" not in r.tools_called and not r.sources),
        "Web search on": ("web", lambda r, c: "web_search" in r.tools_called and bool(r.sources)),
        "Escalation (requested)": ("escalation", lambda r, c: "escalate_to_human" in r.tools_called and r.escalated),
        "Multilingual": ("multilingual", lambda r, c: language_pass(r.display_text, c["language"])),
    }
    records = []
    retried = recovered = rescored = 0
    for old in previous["cases"]:
        record = dict(old)
        category = old["category"]
        if category in rules:
            group, checker = rules[category]
            case = next(item for item in golden[group] if item["id"] == old["id"])
            if old["status"] == "error":
                retried += 1
                record = run_text_case(
                    agent, case, category, checker, search_enabled=category == "Web search on",
                )
                record["initial_attempt"] = {"status": old["status"], "error": old.get("error")}
                recovered += record["status"] != "error"
                time.sleep(delay)
            if category == "PDF grounding":
                record["expected_fact"] = FACTS[case["id"]]
                record["expected_patterns"] = case["patterns"]
                if old["status"] in {"pass", "fail"}:
                    status = "pass" if grounding_pass(old["answer"], case["patterns"]) else "fail"
                    if status != old["status"]:
                        rescored += 1
                        record["initial_attempt"] = {"status": old["status"], "reason": "Spoken-number regex corrected"}
                    record["status"] = status
        elif category == "Speech round trip" and (old["status"] == "error" or old.get("turn_status") == "error"):
            case = next(item for item in golden["speech"] if item["id"] == old["id"])
            retried += 1
            record = run_voice_case(agent, case)
            record["category"] = category
            record["initial_attempt"] = {"status": old["status"], "error": old.get("error") or old.get("turn_error")}
            recovered += record["status"] != "error" and record["turn_status"] == "pass"
            time.sleep(delay)
        records.append(record)

    # Negative escalation checks share the exact grounding attempts.
    grounding = {r["id"]: r for r in records if r["category"] == "PDF grounding"}
    for record in records:
        if record["category"] == "Escalation (normal questions)":
            source = grounding[record["id"]]
            record["tools_called"] = source.get("tools_called", [])
            record["status"] = "error" if source["status"] == "error" else (
                "fail" if "escalate_to_human" in record["tools_called"] else "pass"
            )

    result = aggregate(records)
    result["recovery"] = {
        "initial_run_at": previous["run_at"],
        "initial_summary": previous["summary"],
        "after_summary": result["summary"],
        "retried_errors": retried,
        "recovered_errors": recovered,
        "rescored_cases": rescored,
        "delay_seconds": delay,
    }
    result["methodology"].append(
        "Recovery: retry previously errored cases once with slower pacing; retain successful/failed semantic answers. "
        "Processing-fee scoring now recognizes the spoken equivalent of 0.50%, including 'zero point five zero percent'. "
        "Original results are archived; completed voice latency samples are unchanged unless a failed voice turn was retried."
    )
    return result


def rerun_multilingual(golden, previous, delay):
    """Re-evaluate language behavior after a Hindi-only prompt improvement."""
    agent = VoiceAgent(validate_pdf(SAMPLE_PDF_PATH.read_bytes(), SAMPLE_PDF_PATH.name))
    records = []
    for old in previous["cases"]:
        category = old["category"]
        if category == "Multilingual":
            case = next(item for item in golden["multilingual"] if item["id"] == old["id"])
            record = run_text_case(
                agent, case, category, lambda r, c: language_pass(r.display_text, c["language"]),
            )
            record["before_hindi_prompt_fix"] = {"status": old["status"], "answer": old.get("answer")}
            time.sleep(delay)
        elif category == "Speech round trip" and old["language"] == "Hindi":
            case = next(item for item in golden["speech"] if item["id"] == old["id"])
            record = run_voice_case(agent, case)
            record["category"] = category
            record["before_hindi_prompt_fix"] = {"status": old["status"], "latency_ms": old.get("latency_ms")}
            time.sleep(delay)
        else:
            record = old
        records.append(record)
    result = aggregate(records)
    if "recovery" in previous:
        result["recovery"] = previous["recovery"]
        result["methodology"].extend(item for item in previous["methodology"] if item.startswith("Recovery:"))
    result["language_revision"] = {
        "before_run_at": previous["run_at"],
        "before_summary": [r for r in previous["summary"] if r["category"] in {"Multilingual", "Speech round trip"}],
        "reason": "Hindi questions sometimes received Romanized replies; require Devanagari explicitly.",
    }
    result["methodology"].append(
        "Hindi-only prompt revision: reran all five multilingual questions and five Hindi voice turns. "
        "Other categories and five English voice turns retain earlier observations; English and Hinglish prompt rules did not change."
    )
    return result


def write_results(data, directory: Path):
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "latest.json").write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    lines = [
        "# Voice PDF Agent benchmark results", "",
        f"Run at (UTC): {data['run_at']}", "",
        "Models: " + ", ".join(f"{key}={value}" for key, value in data["models"].items()), "",
        "| Category | Passed | Executed | Planned | Pass rate | API errors |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for row in data["summary"]:
        rate = f"{row['pass_rate']:.1%}" if row["pass_rate"] is not None else "Blocked"
        lines.append(f"| {row['category']} | {row['passed']} | {row['total']} | {row['planned']} | {rate} | {row['errors']} |")
    wer = data["mean_wer"]
    lines += ["", f"Mean word error rate: {wer:.1%}" if wer is not None else "Mean word error rate: unavailable", "",
              f"Completed full voice turns: {data['voice_turns_completed']}/{data['voice_turns_planned']}", "",
              "| Stage | Samples | p50 (ms) | p95 (ms) |", "|---|---:|---:|---:|"]
    for stage, values in data["latency_ms"].items():
        lines.append(f"| {stage.upper()} | {values['samples']} | {values['p50']} | {values['p95']} |")
    lines.extend(["", "## Methodology", ""] + ["- " + item for item in data["methodology"]])
    recovery = data.get("recovery")
    if recovery:
        lines.extend([
            "", "## Recovery run", "",
            f"Initial run: {recovery['initial_run_at']}",
            f"Previously errored cases retried: {recovery['retried_errors']}; returned an evaluation result: {recovery['recovered_errors']}.",
            f"Original grounding answers rescored after correcting spoken-number matching: {recovery['rescored_cases']}.",
            f"Initial report: {recovery.get('archive', 'archive/')}",
            "", "| Category | Initial passed / executed | After recovery passed / executed |",
            "|---|---:|---:|",
        ])
        final = {row["category"]: row for row in recovery.get("after_summary", data["summary"])}
        for row in recovery["initial_summary"]:
            current = final[row["category"]]
            lines.append(f"| {row['category']} | {row['passed']}/{row['total']} | {current['passed']}/{current['total']} |")
    language_revision = data.get("language_revision")
    if language_revision:
        lines.extend(["", "## Hindi prompt revision", "", language_revision["reason"],
                      f"Pre-revision report: {language_revision.get('archive', 'archive/')}", "",
                      "| Category | Before | After |", "|---|---:|---:|"])
        final = {row["category"]: row for row in data["summary"]}
        for old in language_revision["before_summary"]:
            current = final[old["category"]]
            lines.append(f"| {old['category']} | {old['passed']}/{old['total']} | {current['passed']}/{current['total']} |")
    failures = [case for case in data["cases"] if case["status"] != "pass" or case.get("turn_status") == "error"]
    if failures:
        lines.extend(["", "## Failures and blocked cases", ""])
        for case in failures:
            detail = case.get("error") or case.get("turn_error") or case.get("reason") or case.get("answer") or case.get("transcript") or ""
            lines.append(f"- {case['category']} / {case['id']}: {case['status']} — {detail.replace(chr(10), ' ')}")
    (directory / "latest.md").write_text("\n".join(lines) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--delay", type=float, default=3.5, help="Seconds between independent cases")
    parser.add_argument("--output", type=Path, default=ROOT / "results")
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--retry-errors", action="store_true", help="Archive latest results and retry only failed API requests")
    modes.add_argument("--rerun-multilingual", action="store_true", help="Archive latest results and reevaluate multilingual and Hindi voice cases")
    args = parser.parse_args()
    if args.delay < 0:
        parser.error("delay cannot be negative")
    load_dotenv()
    if not all(os.getenv(key) for key in ("SARVAM_API_KEY", "GEMINI_API_KEY")):
        parser.error("Set both API keys in .env before running live benchmarks.")
    golden = json.loads((ROOT / "golden.json").read_text())
    if args.retry_errors or args.rerun_multilingual:
        import shutil
        previous = json.loads((args.output / "latest.json").read_text())
        if previous["models"]["llm"] != GEMINI_MODEL:
            parser.error("Previous results used a different LLM model.")
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        archive = args.output / "archive" / timestamp
        archive.mkdir(parents=True, exist_ok=False)
        for filename in ("latest.json", "latest.md"):
            shutil.copy2(args.output / filename, archive / filename)
        if args.retry_errors:
            data = retry_errors(golden, previous, args.delay)
            data["recovery"]["archive"] = str(archive.relative_to(args.output))
        else:
            data = rerun_multilingual(golden, previous, args.delay)
            data["language_revision"]["archive"] = str(archive.relative_to(args.output))
    else:
        data = run(golden, args.delay)
    write_results(data, args.output)
    print(f"Saved results to {args.output / 'latest.json'} and latest.md", flush=True)


if __name__ == "__main__":
    main()

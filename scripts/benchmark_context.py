#!/usr/bin/env python3
"""Benchmark Splash inference latency, decode speed, and long-context recall."""

from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass
import json
from pathlib import Path
import time
import urllib.request


@dataclass(frozen=True)
class RunResult:
    context_label: str
    effort: str
    cache_mode: str
    prompt_tokens: int
    completion_tokens: int
    reasoning_chars: int
    answer_chars: int
    ttft_seconds: float
    effective_prefill_tps: float
    decode_tps: float
    total_seconds: float
    needle_hits: int
    needle_total: int
    peak_memory_gb: float
    memory_pressure: str
    thermal_state: str
    answer_preview: str


def _http_json(url: str, payload: dict | None = None, timeout: float = 1800.0) -> dict:
    data = json.dumps(payload).encode() if payload is not None else None
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _build_table(num_rows: int) -> tuple[str, list[str]]:
    # Place three verifiable target markers across the document (15%, 50%, 85%).
    targets = {
        max(1, int(num_rows * 0.15)): ("S-ALPHA", "GENE_TARGET_1", "4.82"),
        max(2, int(num_rows * 0.50)): ("S-BETA", "GENE_TARGET_2", "5.14"),
        max(3, int(num_rows * 0.85)): ("S-GAMMA", "GENE_TARGET_3", "6.07"),
    }
    rows: list[str] = []
    for idx in range(1, num_rows + 1):
        if idx in targets:
            sample_id, gene, lfc = targets[idx]
            rows.append(
                f"Entry {idx:05d} | sample={sample_id} | gene={gene} | log2FC={lfc} | "
                f"padj=1.2e-12 | locus=chr7:{100000 + idx * 50}-{100500 + idx * 50} | "
                f"cell_type=fibroblast | status=VERIFIED_NEEDLE"
            )
        else:
            chrom = (idx % 22) + 1
            lfc = ((idx * 13) % 17 - 8) / 4.0
            cell = "fibroblast" if idx % 2 == 0 else "macrophage"
            cond = "senescent" if idx % 3 == 0 else "control"
            rows.append(
                f"Entry {idx:05d} | sample=S{idx:05d} | gene=GENE_{(idx * 7) % 997:03d} | "
                f"log2FC={lfc:.2f} | padj={1e-4 * ((idx % 9) + 1):.1e} | "
                f"locus=chr{chrom}:{10000 + idx * 37}-{10400 + idx * 37} | "
                f"cell_type={cell} | status={cond}"
            )
    return "\n".join(rows), ["S-ALPHA", "S-BETA", "S-GAMMA"]


def _stream_chat(
    base_url: str,
    model: str,
    messages: list[dict[str, str]],
    effort: str,
    max_tokens: int,
) -> tuple[int, int, str, str, float, float, float]:
    payload = {
        "model": model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": 0.0,
        "reasoning_effort": effort,
        "stream": True,
        "stream_options": {"include_usage": True},
    }
    req = urllib.request.Request(
        f"{base_url}/v1/chat/completions",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
    )
    t0 = time.perf_counter()
    t_first: float | None = None
    reasoning_parts: list[str] = []
    answer_parts: list[str] = []
    usage: dict = {}

    with urllib.request.urlopen(req, timeout=2400) as resp:
        for raw in resp:
            line = raw.decode("utf-8", errors="replace").strip()
            if not line.startswith("data: "):
                continue
            body = line[6:]
            if body == "[DONE]":
                break
            chunk = json.loads(body)
            if chunk.get("usage"):
                usage = chunk["usage"]
            choices = chunk.get("choices") or []
            if choices:
                delta = choices[0].get("delta") or {}
                rc = delta.get("reasoning_content")
                content = delta.get("content")
                if (rc or content) and t_first is None:
                    t_first = time.perf_counter()
                if rc:
                    reasoning_parts.append(rc)
                if content:
                    answer_parts.append(content)

    t_end = time.perf_counter()
    ttft = (t_first - t0) if t_first is not None else (t_end - t0)
    gen_seconds = (t_end - t_first) if (t_first is not None and t_end > t_first) else (t_end - t0)
    total_seconds = t_end - t0
    return (
        int(usage.get("prompt_tokens", 0)),
        int(usage.get("completion_tokens", 0)),
        "".join(reasoning_parts),
        "".join(answer_parts),
        ttft,
        gen_seconds,
        total_seconds,
    )


def _calibrate_rows(base_url: str, model: str, target_tokens: int) -> int:
    sample_doc, _ = _build_table(100)
    prompt_tokens, *_ = _stream_chat(
        base_url=base_url,
        model=model,
        messages=[
            {"role": "system", "content": f"Reference dataset:\n{sample_doc}"},
            {"role": "user", "content": "Reply with OK."},
        ],
        effort="none",
        max_tokens=8,
    )
    tokens_per_row = max(1.0, (prompt_tokens - 30) / 100.0)
    return max(10, int((target_tokens - 120) / tokens_per_row))


def run_benchmark(
    base_url: str,
    model: str,
    target_contexts: list[int],
    efforts: list[str],
    max_tokens: int,
) -> dict:
    status_before = _http_json(f"{base_url}/status")
    results: list[RunResult] = []

    for target_tokens in target_contexts:
        context_label = f"{round(target_tokens / 1000)}K"
        num_rows = _calibrate_rows(base_url, model, target_tokens)
        doc, expected_needles = _build_table(num_rows)
        system_msg = (
            "You are a concise scientific assistant. Answer strictly from the dataset below.\n\n"
            f"{doc}"
        )
        question = (
            "List every sample ID marked status=VERIFIED_NEEDLE along with its gene name and "
            "log2FC value. Then briefly summarize the pattern across those three entries."
        )

        for idx, effort in enumerate(efforts):
            cache_mode = "cold" if idx == 0 else "prefix_cached"
            prompt_tokens, completion_tokens, reasoning, answer, ttft, gen_s, total_s = _stream_chat(
                base_url=base_url,
                model=model,
                messages=[
                    {"role": "system", "content": system_msg},
                    {"role": "user", "content": question},
                ],
                effort=effort,
                max_tokens=max_tokens,
            )
            status_now = _http_json(f"{base_url}/status")
            combined_text = answer if answer.strip() else reasoning
            hits = sum(1 for needle in expected_needles if needle in combined_text)
            result = RunResult(
                context_label=context_label,
                effort=effort,
                cache_mode=cache_mode,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                reasoning_chars=len(reasoning),
                answer_chars=len(answer),
                ttft_seconds=round(ttft, 3),
                effective_prefill_tps=round(prompt_tokens / ttft, 2) if ttft > 0 else 0.0,
                decode_tps=round(completion_tokens / gen_s, 2) if gen_s > 0 else 0.0,
                total_seconds=round(total_s, 3),
                needle_hits=hits,
                needle_total=len(expected_needles),
                peak_memory_gb=round(status_now["memory_actual"]["peak_bytes"] / 1e9, 2),
                memory_pressure=str(status_now.get("memory_pressure", "unknown")),
                thermal_state=str(status_now.get("thermal_state", "unknown")),
                answer_preview=answer.strip()[:240],
            )
            results.append(result)
            print(
                f"[{context_label} | {effort:<6} | {cache_mode:<13}] "
                f"prompt={result.prompt_tokens} out={result.completion_tokens} "
                f"TTFT={result.ttft_seconds:.2f}s ({result.effective_prefill_tps:.1f} tok/s) "
                f"decode={result.decode_tps:.1f} tok/s total={result.total_seconds:.2f}s "
                f"needles={result.needle_hits}/{result.needle_total} "
                f"RAM={result.peak_memory_gb:.2f}GB thermal={result.thermal_state}",
                flush=True,
            )

    status_after = _http_json(f"{base_url}/status")
    return {
        "model": model,
        "device": status_before["memory_plan"]["device"],
        "max_context_tokens": status_before["maximum_context_tokens"],
        "kv_capacity_tokens": status_before["memory_plan"]["budget"]["kv_capacity_tokens"],
        "vision_enabled": status_before.get("vision", False),
        "metrics_final": status_after.get("metrics", {}),
        "runs": [asdict(r) for r in results],
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run short and long-context Splash benchmarks across reasoning efforts."
    )
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--model", default="imprintlabs/Swift-Qwen4-35B-A3B-MLX-Imprint")
    parser.add_argument(
        "--contexts",
        default="4000,250000",
        help="Comma-separated target prompt token counts (e.g. 4000,250000).",
    )
    parser.add_argument(
        "--efforts",
        default="low,medium,high",
        help="Comma-separated reasoning_effort levels.",
    )
    parser.add_argument("--max-tokens", type=int, default=1200)
    parser.add_argument("--output-json", required=True)
    args = parser.parse_args()

    contexts = [int(x.strip()) for x in args.contexts.split(",") if x.strip()]
    efforts = [x.strip() for x in args.efforts.split(",") if x.strip()]
    report = run_benchmark(
        base_url=args.base_url,
        model=args.model,
        target_contexts=contexts,
        efforts=efforts,
        max_tokens=args.max_tokens,
    )
    out_path = Path(args.output_json)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

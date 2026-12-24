"""Reproducible end-to-end local inference profiling on synthetic references."""
import argparse
import hashlib
import json
import statistics
import subprocess
import threading
import time
from collections import defaultdict
from pathlib import Path

from .demo import labeled_examples
from .agents import MarketAnalysisAgent
from .evaluation import metrics
from .ingestion import prepare
from .ollama_client import BASE_URL, DEFAULT_MODEL, OllamaClient
from .pipeline import analyze

# Fixed, balanced selection exercises loyalty, specific needs, complaints,
# multi-topic evidence, and two batches at the original batch size of twelve.
BENCHMARK_ROWS = (1, 2, 9, 11, 15, 24, 41, 44, 46, 53, 55, 57, 71, 72, 74, 84, 90, 100)


class GpuSampler:
    """Sample actual NVIDIA GPU utilization during both benchmark runs."""

    def __init__(self):
        self.samples = []
        self.stop = threading.Event()
        self.thread = threading.Thread(target=self._sample, daemon=True)

    def _sample(self):
        command = ["nvidia-smi", "--query-gpu=utilization.gpu,memory.used,memory.total",
                   "--format=csv,noheader,nounits"]
        while not self.stop.is_set():
            try:
                result = subprocess.run(command, capture_output=True, text=True, timeout=5,
                                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), check=True)
                values = result.stdout.strip().splitlines()[0].split(",")
                self.samples.append(tuple(float(value.strip()) for value in values))
            except (OSError, subprocess.SubprocessError, ValueError, IndexError):
                return
            self.stop.wait(2)

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *args):
        self.stop.set()
        self.thread.join()

    def summary(self):
        if not self.samples:
            return {"samples": 0}
        utilization, memory, total = zip(*self.samples)
        return {"samples": len(self.samples),
                "average_utilization_pct": round(statistics.mean(utilization), 2),
                "peak_utilization_pct": max(utilization),
                "peak_vram_mib": max(memory), "total_vram_mib": total[0]}


def request_stage(payload: dict) -> str:
    schema = payload.get("format", {}).get("title", "")
    user = json.loads(payload["messages"][-1]["content"])
    if schema in ("Redactions", "PrivacyReview"):
        return "data_preparation"
    if schema == "Classifications":
        return "market_analysis"
    if schema in ("Strategies", "StrategyDrafts"):
        return "marketing_strategy"
    if "strategies" in user:
        return "verification_strategy"
    return "verification_classification"


def profile_client(client: OllamaClient) -> list[dict]:
    """Observe the actual API requests without changing the inference payload."""
    records = []
    original = client.session.post

    def post(url, **kwargs):
        payload = kwargs.get("json", {})
        if not url.endswith("/api/chat"):
            return original(url, **kwargs)
        stage = request_stage(payload)
        start = time.perf_counter()
        response = original(url, **kwargs)
        elapsed = time.perf_counter() - start
        body = response.json()
        record = {"stage": stage, "wall_s": round(elapsed, 3),
                  "context": payload.get("options", {}).get("num_ctx"),
                  "options": payload.get("options", {}),
                  "prompt_tokens": body.get("prompt_eval_count", 0),
                  "output_tokens": body.get("eval_count", 0),
                  "thinking_characters": len(body.get("message", {}).get("thinking", "") or ""),
                  "done_reason": body.get("done_reason"),
                  "load_s": body.get("load_duration", 0) / 1e9,
                  "prefill_s": body.get("prompt_eval_duration", 0) / 1e9,
                  "decode_s": body.get("eval_duration", 0) / 1e9}
        try:
            model = next((row for row in client.session.get(f"{BASE_URL}/api/ps", timeout=3).json()
                          .get("models", []) if row.get("name") == client.model), {})
            record["model_bytes"] = model.get("size")
            record["vram_bytes"] = model.get("size_vram")
        except (ValueError, OSError):
            pass
        records.append(record)
        print(f"  {stage}: {elapsed:.1f}s, {record['prompt_tokens']} in / "
              f"{record['output_tokens']} out, load {record['load_s']:.2f}s", flush=True)
        return response

    client.session.post = post
    return records


def aggregate_requests(records: list[dict]) -> dict:
    grouped = defaultdict(list)
    for row in records:
        grouped[row["stage"]].append(row)
    return {stage: {"requests": len(items), **{
        field: round(sum(item[field] for item in items), 3)
        for field in ("wall_s", "load_s", "prefill_s", "decode_s", "prompt_tokens", "output_tokens")
    }} for stage, items in grouped.items()}


def topic_metrics(examples: list[dict], result) -> dict:
    expected = {(f"C{i:04d}", topic) for i, row in enumerate(examples, 1)
                for topic in row["topics"].split("|") if topic}
    predicted = {(row.id, topic) for row in result.verified for topic in row.topics}
    tp = len(expected & predicted)
    return {"true_positives": tp, "expected_pairs": len(expected), "predicted_pairs": len(predicted),
            "precision": tp / len(predicted) if predicted else 0.0,
            "recall": tp / len(expected) if expected else 0.0,
            "f1": 2 * tp / (len(expected) + len(predicted)) if expected or predicted else 1.0}


def check_grounding(report: dict) -> bool:
    """Audit each recommendation against all accepted classification IDs."""
    accepted = [row for row in report["classifications"]
                if row["id"] not in report["review"] and row["sentiment"] != "ambiguous"]
    for recommendation in report["recommendations"]:
        topic = recommendation["topic_id"]
        expected = sorted({row["id"] for row in accepted if topic in row["topics"]})
        if (not expected or recommendation["evidence_ids"] != expected
                or recommendation["verified_count"] != len(expected) or topic in report["suspended"]):
            return False
    return True


def compare_runs(baseline_path: Path, optimized_path: Path, output: Path) -> dict:
    before = json.loads(baseline_path.read_text(encoding="utf-8"))
    after = json.loads(optimized_path.read_text(encoding="utf-8"))
    if (before["input_sha256"], before["model"], before["cold_start"]) != (
        after["input_sha256"], after["model"], after["cold_start"]
    ):
        raise ValueError("Comparison requires the same input, model and warm/cold start.")

    def compare(old, new):
        return {"baseline": old, "optimized": new,
                "reduction_percent": round((old - new) / old * 100, 2) if old else None}

    def agent_value(report, name, field):
        stages = ("verification_classification", "verification_strategy") if name == "verification" else (name,)
        return round(sum(report["agents"].get(stage, {}).get(field, 0) for stage in stages), 3)

    agents = {}
    for agent in ("data_preparation", "market_analysis", "marketing_strategy", "verification"):
        agents[agent] = {field: compare(agent_value(before, agent, field), agent_value(after, agent, field))
                         for field in ("wall_s", "requests", "output_tokens", "prompt_tokens")}
    data = {
        "same_input": True, "model": before["model"], "reference_rows": before["reference_rows"],
        "input_sha256": before["input_sha256"], "cold_start": before["cold_start"],
        "elapsed_s": compare(before["elapsed_s"], after["elapsed_s"]),
        "speedup_factor": round(before["elapsed_s"] / after["elapsed_s"], 3),
        "requests": compare(before["requests"], after["requests"]),
        "output_tokens": compare(sum(r["output_tokens"] for r in before["calls"]),
                                 sum(r["output_tokens"] for r in after["calls"])),
        "prompt_tokens": compare(sum(r["prompt_tokens"] for r in before["calls"]),
                                 sum(r["prompt_tokens"] for r in after["calls"])),
        "agents": agents,
        "quality": {metric: {"baseline": before["sentiment"][metric], "optimized": after["sentiment"][metric]}
                    for metric in ("accuracy", "macro_f1", "coverage")},
        "topic_f1": {"baseline": before["topic_metrics"]["f1"], "optimized": after["topic_metrics"]["f1"]},
        "grounding": {"baseline": check_grounding(before), "optimized": check_grounding(after)},
        "recommendations": {"baseline": len(before["recommendations"]), "optimized": len(after["recommendations"])},
        "retry_rounds": {"baseline": before["retry_rounds"], "optimized": after["retry_rounds"]},
        "gpu": {"baseline": before["gpu"], "optimized": after["gpu"]},
        "slow_calls_over_180_s": {
            key: [{"stage": row["stage"], "wall_s": row["wall_s"],
                   "prefill_s": row["prefill_s"], "decode_s": row["decode_s"]}
                  for row in report["calls"] if row["wall_s"] > 180]
            for key, report in (("baseline", before), ("optimized", after))
        },
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return data


def benchmark(model: str, label: str, output: Path, *, cold: bool = True) -> dict:
    reference = labeled_examples()
    examples = [reference[index - 1] for index in BENCHMARK_ROWS]
    values = [row["comment"] for row in examples]
    client = OllamaClient(model)
    client.ensure_available()
    if cold:
        response = client.session.post(f"{BASE_URL}/api/generate",
                                       json={"model": model, "keep_alive": 0},
                                       timeout=30, allow_redirects=False)
        response.raise_for_status()
    records = profile_client(client)
    start = time.perf_counter()
    with GpuSampler() as gpu:
        result = analyze(values, client, synthetic=True,
                         progress=lambda message: print(f"{time.perf_counter() - start:.1f}s {message}", flush=True))
    elapsed = time.perf_counter() - start
    expected = {f"C{i:04d}": row["sentiment"] for i, row in enumerate(examples, 1)}
    predicted = {row.id: row.sentiment for row in result.verified}
    predicted.update({key: "ambiguous" for key in result.review})
    topics = {stat.topic_id: stat for stat in result.topics}
    recommendations = [
        {**row.model_dump(), "evidence_ids": list(topics[row.topic_id].evidence_ids),
         "verified_count": topics[row.topic_id].count}
        for row in result.recommendations
    ]
    report = {
        "label": label, "model": model, "cold_start": cold,
        "reference_rows": list(BENCHMARK_ROWS),
        "input_sha256": hashlib.sha256(json.dumps(values, ensure_ascii=False).encode("utf-8")).hexdigest(),
        "elapsed_s": round(elapsed, 3), "requests": len(records), "agents": aggregate_requests(records),
        "gpu": gpu.summary(), "retry_rounds": result.retries,
        "sentiment": metrics(expected, predicted), "topic_metrics": topic_metrics(examples, result),
        "classifications": [row.model_dump() for row in result.classifications],
        "review": result.review, "suspended": result.suspended,
        "recommendations": recommendations, "calls": records,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Completed {label}: {elapsed:.1f}s; accuracy {report['sentiment']['accuracy']:.2%}; "
          f"topic F1 {report['topic_metrics']['f1']:.2%}; {len(records)} requests.", flush=True)
    return report


def inference_probe(model: str, output: Path) -> dict:
    """Measure request-level context, GPU offload and CPU thread candidates."""
    examples = [labeled_examples()[index - 1] for index in (1, 41, 44, 71)]
    comments, _ = prepare(row["comment"] for row in examples)
    candidates = [
        ("6144-auto", 6144, None, None),
        ("4096-auto", 4096, None, None),
        ("4096-gpu20", 4096, 20, None),
        ("4096-gpu20-thread10", 4096, 20, 10),
    ]
    tests = []
    for label, context, layers, threads in candidates:
        print(f"Testing {label}", flush=True)
        client = OllamaClient(model, context=context, gpu_layers=layers, threads=threads)
        client.ensure_available()
        client.session.post(f"{BASE_URL}/api/generate", json={"model": model, "keep_alive": 0},
                            timeout=30, allow_redirects=False).raise_for_status()
        calls = profile_client(client)
        try:
            with GpuSampler() as gpu:
                rows = MarketAnalysisAgent(client).run(comments, {})
            record = calls[-1]
            correct = sum(rows[comment.id].sentiment == example["sentiment"]
                          for comment, example in zip(comments, examples))
            tests.append({"label": label, "context": context, "gpu_layers": layers, "threads": threads,
                          "correct": correct, "total": len(comments),
                          "predictions": {key: row.model_dump() for key, row in rows.items()},
                          "decode_tokens_per_s": record["output_tokens"] / max(record["decode_s"], 0.001),
                          "inference_s": record["prefill_s"] + record["decode_s"],
                          "gpu": gpu.summary(), "call": record})
        except Exception as exc:
            tests.append({"label": label, "error": type(exc).__name__, "message": str(exc)})
            print(f"Probe failed: {exc}", flush=True)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps({"model": model, "reference_rows": [1, 41, 44, 71],
                                      "candidates": tests}, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"model": model, "candidates": tests}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--label", default="benchmark")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--warm", action="store_true")
    parser.add_argument("--probe", action="store_true",
                        help="measure context size, GPU offload and thread settings on four comments")
    parser.add_argument("--compare", nargs=2, type=Path, metavar=("BASELINE", "OPTIMIZED"))
    args = parser.parse_args()
    if args.compare:
        print(json.dumps(compare_runs(*args.compare, args.output), indent=2))
    elif args.probe:
        inference_probe(args.model, args.output)
    else:
        benchmark(args.model, args.label, args.output, cold=not args.warm)


if __name__ == "__main__":
    main()

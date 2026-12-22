"""Profile both Can FP16 engines with the real inputs from a validated DDIM chunk."""

import argparse
from collections import Counter
import csv
import hashlib
import json
from pathlib import Path
import shlex
import subprocess
from tempfile import TemporaryDirectory

import h5py
import numpy as np

from validate_can import inputs_at

ROOT = Path(__file__).resolve().parents[1]


def digest(path):
    hasher = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            hasher.update(block)
    return hasher.hexdigest()


def measure(raw, engine_dir, engine, label, inputs, iterations, warmup):
    with TemporaryDirectory(dir=raw) as directory:
        bins = {}
        for key, tensor in inputs.items():
            path = Path(directory) / (key + ".bin")
            np.ascontiguousarray(tensor).tofile(path)
            bins[key] = path
        command = [
            "trtexec",
            f"--loadEngine={engine_dir / (engine + '.engine')}",
            "--loadInputs=" + ",".join(f"{key}:{path}" for key, path in bins.items()),
            "--infStreams=1",
            "--noDataTransfers",
            "--duration=0",
            f"--iterations={iterations}",
            f"--warmUp={warmup}",
            "--separateProfileRun",
            "--dumpProfile",
            f"--exportProfile={label}.profile.json",
            f"--exportTimes={label}.times.json",
        ]
        with (raw / (label + ".log")).open("w") as log:
            print(shlex.join(command), file=log, flush=True)
            subprocess.run(command, cwd=raw, stdout=log, stderr=subprocess.STDOUT, check=True)

    return read_measurement(raw, engine, label, iterations)


def read_measurement(raw, engine, label, iterations):
    records = json.loads((raw / (label + ".profile.json")).read_text())
    trace = json.loads((raw / (label + ".times.json")).read_text())
    times = np.asarray([record["computeMs"] for record in trace])
    layer_ms = {r["name"]: float(r["averageMs"]) for r in records[1:]}
    if (
        records[0]["count"] < iterations
        or len(trace) < iterations
        or len(layer_ms) != len(records) - 1
        or not np.isfinite(times).all()
        or np.any(times <= 0)
        or any(not np.isfinite(v) or v < 0 for v in layer_ms.values())
        or sum(layer_ms.values()) <= 0
    ):
        raise ValueError(f"Invalid trtexec measurements for {label}")
    return layer_ms, dict(
        engine=engine,
        label=label,
        profiled_iterations=records[0]["count"],
        uninstrumented_queries=len(times),
        gpu_compute_mean_ms=float(times.mean()),
        gpu_compute_p95_ms=float(np.percentile(times, 95)),
        layer_sum_ms=sum(layer_ms.values()),
    )


def write_reports(stage, engine_dir, summary, measurements):
    rows, engine_stats = [], {}
    for engine, runs in measurements.items():
        info = json.loads((engine_dir / (engine + ".layers.json")).read_text())["Layers"]
        names = [layer["Name"] for layer in info]
        types = {layer["Name"]: layer["LayerType"] for layer in info}
        measured_names = list(runs[0][0])
        if any(list(layer_ms) != measured_names for layer_ms, _ in runs):
            raise ValueError(f"Changing profiling layout in {engine}")
        for index, name in enumerate(names + [n for n in measured_names if n not in types]):
            measured = name in runs[0][0]
            contribution = sum(data[name] for data, _ in runs) if measured else None
            rows.append(
                dict(
                    engine=engine,
                    engine_layer_index=index if index < len(info) else None,
                    layer_type=types.get(name, "unmapped"),
                    layer_name=name,
                    timing_status="reported" if measured else "no_separate_timing",
                    calls_per_chunk=len(runs),
                    mean_ms_per_call=contribution / len(runs) if measured else None,
                    contribution_ms_per_chunk=contribution,
                )
            )
            for t in summary["timesteps"]:
                rows[-1][f"t{t:02d}_ms"] = None
            if engine == "noise_pred_net" and measured:
                for t, (data, _) in zip(summary["timesteps"], runs):
                    rows[-1][f"t{t:02d}_ms"] = data[name]
        engine_stats[engine] = {
            "inspector_layers": len(names),
            "profiled_layers": len(measured_names),
            "calls_per_chunk": len(runs),
            "layer_sum_per_chunk_ms": sum(r["layer_sum_ms"] for _, r in runs),
            "mean_gpu_compute_per_chunk_ms": sum(r["gpu_compute_mean_ms"] for _, r in runs),
            "calls": [r for _, r in runs],
        }

    layer_total = sum(r["layer_sum_per_chunk_ms"] for r in engine_stats.values())
    by_type = Counter()
    for row in rows:
        ms = row["contribution_ms_per_chunk"]
        engine_total = engine_stats[row["engine"]]["layer_sum_per_chunk_ms"]
        row["share_of_engine_pct"] = 100 * ms / engine_total if ms is not None else None
        row["share_of_chunk_layers_pct"] = 100 * ms / layer_total if ms is not None else None
        if ms is not None:
            by_type[row["layer_type"]] += ms

    with (stage / "layers.csv").open("w", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    summary.update(
        engines=engine_stats,
        layer_sum_per_chunk_ms=layer_total,
        mean_gpu_compute_per_chunk_ms=sum(r["mean_gpu_compute_per_chunk_ms"] for r in engine_stats.values()),
        layer_type_contribution_ms=dict(by_type.most_common()),
        top_layers=sorted(
            (r for r in rows if r["timing_status"] == "reported"),
            key=lambda r: r["contribution_ms_per_chunk"],
            reverse=True,
        )[:10],
    )
    (stage / "summary.json").write_text(json.dumps(summary, indent=2, allow_nan=False) + "\n")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--engine-dir", type=Path, default=ROOT / "artifacts/can-onnx/trt-fp16")
    cli.add_argument("--output", type=Path, default=ROOT / "results/can-onnx/fp16-profile")
    cli.add_argument("--golden", type=Path, default=ROOT / "calibration/can-ddim10/golden.h5")
    cli.add_argument("--candidate", type=Path, default=ROOT / "results/can-onnx/trt-fp16.npz")
    cli.add_argument("--row", type=int, default=43)
    cli.add_argument("--iterations", type=int, default=100)
    cli.add_argument("--warmup-ms", type=int, default=300)
    args = cli.parse_args()
    if args.output.exists() or args.iterations < 1 or args.warmup_ms < 0:
        cli.error("Choose a fresh output directory, positive iterations, and nonnegative warmup")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    engine_dir = args.engine_dir.resolve()
    measurements = {"vision_encoder": [], "noise_pred_net": []}
    with h5py.File(args.golden, "r") as h5, np.load(args.candidate) as candidate:
        (ids,) = np.where(candidate["sample_ids"] == args.row)
        if len(ids) != 1 or not 0 <= args.row < len(h5["inputs/x_T"]):
            raise ValueError(f"Missing or duplicate profile row {args.row}")
        row = args.row
        obs = inputs_at(h5, row)
        ts = h5["scheduler/timesteps"][:]
        if ts.tolist() != list(range(90, -1, -10)):
            raise ValueError(f"Unexpected DDIM-10 timesteps {ts}")
        samples = np.concatenate((h5["inputs/x_T"][row][None], candidate["prev_sample"][ids[0], :-1]), axis=0)
        cond = candidate["global_cond"][ids[0]][None]
        summary = dict(
            golden_row=row,
            seed=int(h5["index/seed"][row]),
            step=int(h5["index/step"][row]),
            phase=json.loads(h5.attrs["manifest"])["phases"][h5["index/phase"][row]],
            timesteps=ts.tolist(),
            batch_size=1,
            warmup_ms=args.warmup_ms,
            requested_iterations=args.iterations,
            engines_sha256={e: digest(engine_dir / (e + ".engine")) for e in measurements},
            candidate_sha256=digest(args.candidate),
            method="trtexec --separateProfileRun; GPU computeMs from an uninstrumented first pass; "
            "per-layer averageMs from its instrumented second pass. Single stream and no timed H2D/D2H. "
            "Repeated fixed inputs per call: real observation and x_T, then this FP16 candidate's "
            "condition and recurrent states. Per-chunk values sum the 11 standalone call means. "
            "Excludes DDIM arithmetic, action conversion, and host orchestration.",
        )
    calls = [("vision_encoder", "vision", obs)]
    calls.extend(
        (
            "noise_pred_net",
            f"unet-t{t:02d}",
            dict(sample=x[None], timestep=np.array([t], np.int64), global_cond=cond),
        )
        for t, x in zip(ts, samples)
    )
    with TemporaryDirectory(dir=args.output.parent) as temp:
        stage = Path(temp).resolve() / "profile"
        raw = stage / "raw"
        raw.mkdir(parents=True)
        for engine, label, inputs in calls:
            print(f"Profiling {label}", flush=True)
            measurements[engine].append(
                measure(raw, engine_dir, engine, label, inputs, args.iterations, args.warmup_ms)
            )
        write_reports(stage, engine_dir, summary, measurements)
        stage.rename(args.output)
    print(f"Saved {args.output / 'layers.csv'} and {args.output / 'summary.json'}")


if __name__ == "__main__":
    main()

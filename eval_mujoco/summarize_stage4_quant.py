"""Verify the frozen stage-4 comparisons and publish offline/closed-loop ablation tables."""

import argparse
import csv
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "artifacts/can-stage4"
RESULTS = ROOT / "results/can-stage4-quant"


def read(path):
    return json.loads(path.read_text())


def digest(path):
    h = sha256()
    with path.open("rb") as f:
        for part in iter(lambda: f.read(4 << 20), b""):
            h.update(part)
    return h.hexdigest()


def csv_save(path, rows):
    with path.open("w", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def plot_results(path, entries):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    names = [row["variant"] for row in entries]
    y = np.arange(len(names))
    fig, axes = plt.subplots(1, 3, figsize=(12, 0.48 * len(names) + 1.9), sharey=True, layout="constrained")
    for i, row in enumerate(entries):
        color = "#168173" if row["gripper_flips_400"] == 0 else "#bb6a3b"
        axes[0].plot([row["mean_ms"], row["p99_ms"]], [i, i], color=color, lw=2)
        axes[0].scatter(row["mean_ms"], i, color=color, zorder=3)
        axes[0].scatter(row["p99_ms"], i, edgecolors=color, facecolors="white", zorder=3)
        axes[1].barh(i, row["peak_mib"], color=color, height=0.43)
        axes[1].text(row["peak_mib"] + 9, i, f"{row['peak_mib']:.0f}", va="center", fontsize=8)
        axes[2].scatter(2 * row["success"], i, color=color)
        axes[2].text(2 * row["success"] + 0.5, i, f"{row['success']}/50", va="center", fontsize=8)
    axes[0].axvline(16.2, color="#888888", ls=":", lw=1)
    axes[0].set_title("Latency (ms)")
    axes[0].set_xlabel("Filled: mean   Open: P99")
    axes[1].set_title("Peak process VRAM (MiB)")
    axes[1].set_xlim(0, max(x["peak_mib"] for x in entries) * 1.14)
    axes[2].set_title("Closed-loop success (%)")
    axes[2].set_xlim(min(80, min(2 * x["success"] for x in entries) - 2), 105)
    for ax in axes:
        ax.grid(axis="x", alpha=0.2)
        ax.set_axisbelow(True)
    axes[0].set_yticks(y, names)
    axes[0].invert_yaxis()
    fig.suptitle("Can DDIM-10 · CUDA Graph ON · 50 paired seeds", fontsize=15)
    fig.text(
        0.5,
        -0.035,
        "Teal: zero gripper sign flips on all 400 offline histories. Orange: one or more flips.",
        ha="center",
        fontsize=9,
    )
    fig.savefig(path, dpi=160, bbox_inches="tight")
    plt.close(fig)


def summarize(variants):
    frozen = read(DATA / "protocol.json")
    selection = read(DATA / "selection_freeze.json")
    frozen_engines = {r["variant"]: r["engine_sha256"] for r in selection["training_candidates"]}
    if not variants:
        variants = selection["formal_variants"]
    if set(variants) - set(selection["formal_variants"]):
        raise ValueError("All requested variants must belong to the local frozen selection")
    split_path = DATA / "calibration/split.json"
    split_sha = digest(split_path)
    if selection.get("split_sha256", split_sha) != split_sha:
        raise ValueError("Calibration split changed after candidate selection")
    for entry in frozen["stage3"].values():
        if digest(ROOT / entry["file"]) != entry["sha256"]:
            raise ValueError(f"Stage 3 artifact changed: {entry['file']}")
    for name, expected in frozen["source_code_sha256"].items():
        if digest(ROOT / name) != expected:
            raise ValueError(f"Stage 3 source changed: {name}")
    entries, metrics = [], []
    for name in variants:
        root = RESULTS / name
        fp16 = name == "fp16"
        engine = (
            ROOT / frozen["stage3"]["unet_sha256"]["file"] if fp16 else DATA / name / "noise_pred_net.engine"
        )
        sha = digest(engine)
        engine_bytes = engine.stat().st_size
        audit = {} if fp16 else read(engine.parent / "engine_audit.json")
        if audit and (audit["engine_sha256"] != sha or frozen_engines[name] != sha):
            raise ValueError(f"Engine audit mismatch: {name}")
        evaluation = read(root / "offline.json")
        if (
            evaluation["input_sha256"][str(engine.relative_to(ROOT))] != sha
            or evaluation["input_sha256"][str(split_path.relative_to(ROOT))] != split_sha
            or evaluation["runtime_sha256"] != frozen["stage3"]["runtime_sha256"]["sha256"]
            or evaluation["sample_ids"] != list(range(400))
            or evaluation["failed_rows"]
        ):
            raise ValueError(f"Invalid full inference results: {name}")
        for split in ("calibration_320", "holdout_80", "all_400"):
            s = evaluation["scores"][split]
            metrics.append(
                dict(
                    variant=name,
                    split=split,
                    rows=s["rows"],
                    commands=s["commands"],
                    gripper_flips=s["gripper_sign_flips"],
                    max_action_abs=s["fields"]["env_action"]["max_abs"],
                    p99_action_abs=s["fields"]["env_action"]["p99_abs"],
                    mean_cos=s["mean_command_cosine"],
                    min_cos=s["min_command_cosine"],
                    p99_position_mm=s["position_p99_mm"],
                    p99_angle_degrees=s["p99_rotation_deg"],
                    max_eps_abs=s["fields"]["eps"]["max_abs"],
                )
            )
        sweeps = root / "closedloop"
        run = read(sweeps / "summary.json")
        mem = read(sweeps / "vram.json")
        if not (
            run["unet_sha256"] == sha
            and run["runtime_sha256"] == evaluation["runtime_sha256"]
            and run["vision_sha256"] == frozen["stage3"]["vision_sha256"]["sha256"]
            and run["cuda_graph"]
            and run["meta_sha256"] == frozen["stage3"]["meta_sha256"]["sha256"]
            and run["split_sha256"] == split_sha
            and run["episodes"] == 50
            and run["warmup_excluded"] == 3
            and mem["complete"]
        ):
            raise ValueError(f"Closed-loop artifacts differ: {name}")
        samples = []
        for seed in range(4300000, 4300050):
            with np.load(sweeps / f"seed-{seed}/actions.npz", allow_pickle=False) as npz:
                samples.append(npz["policy_ms"])
        if np.shape(samples) != (50, 50):
            raise ValueError(f"Incomplete timings for {name}")
        ms = np.concatenate(samples)
        lat = run["policy_latency"]
        np.testing.assert_allclose(
            [ms.mean(), *np.percentile(ms, [95, 99])],
            [lat["mean_ms"], lat["p95_ms"], lat["p99_ms"]],
            atol=1e-9,
            rtol=0,
        )
        strata = run["seen_vs_unseen"]
        if (strata["seen"]["episodes"], strata["unseen"]["episodes"]) != (8, 42):
            raise ValueError("Wrong seen/unseen denominator")
        all_scores = evaluation["scores"]["all_400"]
        meets_targets = (
            not fp16
            and all_scores["gripper_sign_flips"] == 0
            and run["success_count"] >= 45
            and lat["mean_ms"] <= 14
            and lat["p99_ms"] < 15.5
            and mem["peak_process_mib"] <= 700
            and 260e6 <= engine_bytes <= 310e6
        )
        entries.append(
            dict(
                variant=name,
                engine_MB=engine_bytes / 1e6,
                qdq_layers=audit.get("qdq_weight_ops", 0),
                confirmed_8bit_layers=audit.get("weighted_layers_with_native_evidence", 0),
                confirmed_hot8=audit.get("top_8_weighted_nodes_native", 0),
                mean_ms=lat["mean_ms"],
                p95_ms=lat["p95_ms"],
                p99_ms=lat["p99_ms"],
                peak_mib=mem["peak_process_mib"],
                success=run["success_count"],
                final_success=run["final_success_count"],
                seen_of_8=strata["seen"]["success_count"],
                unseen_of_42=strata["unseen"]["success_count"],
                gripper_flips_400=all_scores["gripper_sign_flips"],
                failed_seeds=" ".join(map(str, run["failed_seeds"])),
                meets_numeric_targets=meets_targets,
            )
        )
    with TemporaryDirectory(dir=RESULTS) as tmp:
        stage = Path(tmp)
        csv_save(stage / "ablation.csv", entries)
        csv_save(stage / "offline-splits.csv", metrics)
        plot_results(stage / "ablation.png", entries)
        for n in ("ablation.csv", "offline-splits.csv", "ablation.png"):
            (stage / n).replace(RESULTS / n)
    print(json.dumps(entries, indent=2))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("variants", nargs="*", help="Defaults to the formal variants in the frozen selection")
    summarize(cli.parse_args().variants)

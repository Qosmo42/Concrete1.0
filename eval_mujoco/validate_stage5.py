"""Validate Stage 5 with archived observations and identical fixed DDIM-10 noise."""

import argparse
import ctypes
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from time import perf_counter
from typing import Any, cast

import h5py
import numpy as np

from validate_graph_can import bit_metrics, collect
from validate_native_can import FIELDS, ROOT, check_imports, hash_file
from validate_stage4_quant import scores, split_rows


def split_scores(data, reference, subsets, h5, ts) -> dict[str, dict[str, Any]]:
    return {
        label: scores(
            {name: values[rows] for name, values in data.items()},
            {name: values[rows] for name, values in reference.items()},
            rows,
            h5,
            ts,
        )
        for label, rows in subsets.items()
    }


def project_plugin_mappings():
    return sorted(
        {
            line.split(maxsplit=5)[-1]
            for line in Path("/proc/self/maps").read_text().splitlines()
            if "libcan_plugins.so" in line
        }
    )


def run(arm, plugin, *, output_dir=None):
    start = perf_counter()
    build = ROOT / "build/stage3"
    sys.path.insert(0, str(build))
    import can_native

    check_imports()
    if not can_native.__file__:
        raise RuntimeError("Missing native runtime module path")
    binary = Path(can_native.__file__).resolve()
    vision = ROOT / "artifacts/can-stage2/vision_rgb.engine"
    metadata = ROOT / "artifacts/can-stage2/runtime_meta.json"
    golden = ROOT / "calibration/can-ddim10/golden.h5"
    split = ROOT / "artifacts/can-stage4/calibration/split.json"
    candidate = ROOT / "artifacts/can-stage5" / arm / "noise_pred_net.engine"
    arm0_engine = ROOT / "artifacts/can-stage4/fp8-edges-plus/noise_pred_net.engine"
    arm0_archive = ROOT / "results/can-stage4-quant/fp8-edges-plus/offline.npz"
    arm0_report = arm0_archive.with_suffix(".json")
    frozen = json.loads(arm0_report.read_text())
    stage3 = json.loads((ROOT / "results/can-graph-ab/precision/summary.json").read_text())
    binary_hash = hash_file(binary)
    if (
        binary.parent != build.resolve()
        or binary_hash != stage3["binary_sha256"]
        or binary_hash != frozen["runtime_sha256"]
        or not frozen["passed"]
    ):
        raise RuntimeError("Frozen Stage3 runtime or Stage4 baseline provenance does not match")
    paths = [vision, metadata, golden, split, arm0_engine, arm0_archive, arm0_report, candidate]
    hashes = {str(p.relative_to(ROOT)): hash_file(p) for p in paths}
    for key, value in frozen["input_sha256"].items():
        if hashes[key] != value:
            raise ValueError(f"Fingerprint differs from frozen Stage4 validation for {key}")

    # Keep the library loaded across both runtimes and load it before any engine deserialization.
    plugin_path = plugin.resolve(strict=True) if plugin else None
    plugin_hash = hash_file(plugin_path) if plugin_path else None
    plugin_lib = ctypes.CDLL(str(plugin_path), mode=ctypes.RTLD_GLOBAL) if plugin_path else None
    plugin_mappings = {}
    ids = np.arange(400)
    order_seed = 4300000
    order = np.random.default_rng(order_seed).permutation(ids)
    with h5py.File(golden) as h5, np.load(arm0_archive, allow_pickle=False) as archive:
        seeds, cal, hold = split_rows(h5)
        ts = cast(h5py.Dataset, h5["scheduler/timesteps"])[:]
        np.testing.assert_array_equal(ts, np.arange(90, -1, -10))
        recorded_split = json.loads(split.read_text())
        for name, values in (
            ("calibration_rows", cal),
            ("holdout_rows", hold),
            ("calibration_seeds", seeds[:8]),
            ("holdout_seeds", seeds[8:]),
            ("timesteps", ts),
        ):
            np.testing.assert_array_equal(recorded_split[name], values)
        np.testing.assert_array_equal(archive["sample_ids"], ids)
        subsets = {"calibration_320": cal, "holdout_80": hold, "all_400": ids}
        reference = {name: cast(h5py.Dataset, h5["outputs/" + name])[ids] for name in FIELDS}
        arm0 = {name: archive[name] for name in FIELDS}
        data, production = {}, {}
        for graph in (False, True):
            mode = "graph_on" if graph else "graph_off"
            if arm == "arm3":
                plugin_mappings[f"{mode}_before_engine_load"] = project_plugin_mappings()
            runtime = can_native.Runtime(
                str(vision), str(candidate), str(metadata), external_proprio=True, cuda_graph=graph
            )
            if arm == "arm3":
                plugin_mappings[f"{mode}_after_engine_load"] = project_plugin_mappings()
            data[graph], production[graph] = collect(runtime, h5, reference, order)
            if arm == "arm3":
                plugin_mappings[f"{mode}_after_inference"] = project_plugin_mappings()
            del runtime

        parity = {name: bit_metrics(data[True][name], data[False][name]) for name in FIELDS}
        parity["production_on_vs_off"] = bit_metrics(production[True], production[False])
        for graph in (False, True):
            mode = "on" if graph else "off"
            parity[f"production_vs_debug_{mode}"] = bit_metrics(production[graph], data[graph]["env_action"])

        against_golden = split_scores(data[True], reference, subsets, h5, ts)
        against_arm0 = split_scores(data[True], arm0, subsets, h5, ts)
        baseline = split_scores(arm0, reference, subsets, h5, ts)
        metrics = (
            "position_max_mm",
            "position_p99_mm",
            "max_rotation_deg",
            "p99_rotation_deg",
            "gripper_sign_flips",
            "mean_command_cosine",
            "min_command_cosine",
        )
        delta = {
            label: {key: against_golden[label][key] - baseline[label][key] for key in metrics}
            for label in subsets
        }

    check_imports()
    if hash_file(binary) != binary_hash or hash_file(candidate) != hashes[str(candidate.relative_to(ROOT))]:
        raise RuntimeError("Runtime or engine changed during the experiment")
    del plugin_lib
    full = against_golden["all_400"]
    position, rotation, cosine = (7.0, 2.3, 0.9988) if arm == "arm3" else (7.5, 2.5, 0.9985)
    gates = dict(
        bitwise_graph_parity=all(item["equal"] for item in parity.values()),
        gripper_sign_flips=all(item["gripper_sign_flips"] == 0 for item in against_golden.values()),
        position_p99_mm=full["position_p99_mm"] <= position,
        rotation_p99_deg=full["p99_rotation_deg"] <= rotation,
        mean_command_cosine=full["mean_command_cosine"] >= cosine,
    )
    if arm == "arm3":
        gates["no_project_plugin_mapped"] = not any(plugin_mappings.values())
    passed = all(gates.values())
    report = dict(
        arm=arm,
        passed=passed,
        sample_ids=ids.tolist(),
        timesteps=ts.tolist(),
        scored_steps=4000,
        production_calls_per_mode=400,
        row_permutation_seed=order_seed,
        input_sha256=hashes,
        runtime_sha256=binary_hash,
        plugin_path=str(plugin_path) if plugin_path else None,
        plugin_sha256=plugin_hash,
        calibration_seeds=seeds[:8].tolist(),
        holdout_seeds=seeds[8:].tolist(),
        gates=gates,
        acceptance_thresholds=dict(
            position_p99_mm=position,
            rotation_p99_deg=rotation,
            mean_command_cosine=cosine,
            gripper_sign_flips=0,
        ),
        acceptance_rule="Finite outputs, bitwise graph parity, and all_400 Golden accuracy thresholds.",
        graph_parity=parity,
        scores=against_golden,
        scores_vs_arm0=against_arm0,
        arm0_scores_vs_golden=baseline,
        delta_vs_arm0_on_golden=delta,
        wall_seconds=perf_counter() - start,
    )
    if arm == "arm3":
        report["proc_self_maps_project_plugin_paths"] = plugin_mappings
    out = output_dir if output_dir is not None else ROOT / "results/can-stage5" / arm
    out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=out) as tmp:
        stage = Path(tmp)
        np.savez_compressed(stage / "offline.npz", sample_ids=ids, **data[True])
        (stage / "offline.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
        (stage / "offline.npz").replace(out / "offline.npz")
        (stage / "offline.json").replace(out / "offline.json")
    print(f"{arm} passed={passed} report={out / 'offline.json'}")
    for label, measured in against_golden.items():
        print(
            label,
            "flips",
            measured["gripper_sign_flips"],
            "P99 position mm / rotation deg",
            measured["position_p99_mm"],
            measured["p99_rotation_deg"],
        )
    return report


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("arm", choices=("arm1", "arm2", "arm3"))
    cli.add_argument("--plugin", type=Path)
    args = cli.parse_args()
    if args.arm == "arm3" and args.plugin:
        cli.error("Arm3 must run without --plugin")
    if args.arm != "arm3" and not args.plugin:
        cli.error("--plugin is required for Arm1 and Arm2")
    if not run(args.arm, args.plugin)["passed"]:
        raise SystemExit(1)

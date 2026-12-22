"""Pin locally built engines and the calibration-only candidate list before holdout testing."""

import argparse
import json
import re

from summarize_stage4_quant import DATA, RESULTS, ROOT, digest, read


def freeze(variants):
    if (
        not variants
        or len(set(variants)) != len(variants)
        or any(not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]*", name) for name in variants)
    ):
        raise ValueError("Provide distinct variant names")

    graph = ROOT / "results/can-graph-ab"
    baseline = read(graph / "closedloop/run.json")
    precision = read(graph / "precision/summary.json")
    split_path = DATA / "calibration/split.json"
    split = read(split_path)
    if not precision["passed"] or len(split["calibration_rows"]) != 320:
        raise ValueError("Expected a validated Stage 3 runtime and a 320-frame calibration split")
    (runtime,) = (ROOT / "build/stage3").glob("can_native.*.so")
    artifacts = {
        "runtime_sha256": runtime,
        "vision_sha256": ROOT / "artifacts/can-stage2/vision_rgb.engine",
        "meta_sha256": ROOT / "artifacts/can-stage2/runtime_meta.json",
        "unet_sha256": ROOT / "artifacts/can-onnx/trt-fp16/noise_pred_net.engine",
    }
    stage3 = {}
    for key, path in artifacts.items():
        relative = str(path.relative_to(ROOT))
        sha = digest(path)
        validated = precision["binary_sha256"] if path == runtime else precision["files_sha256"][relative]
        if sha != baseline[key] or sha != validated:
            raise ValueError(f"Stage 3 artifact changed: {relative}")
        stage3[key] = dict(file=relative, sha256=sha)

    sources = [
        "CMakeLists.txt",
        "csrc/runtime.cpp",
        "csrc/runtime.hpp",
        "csrc/kernels.cu",
        "csrc/kernels.hpp",
        "csrc/bindings.cpp",
        "eval_mujoco/benchmark_native_can.py",
        "eval_mujoco/benchmark_graph_can.py",
        "eval_mujoco/validate_graph_can.py",
    ]
    protocol = dict(stage3=stage3, source_code_sha256={p: digest(ROOT / p) for p in sources})
    candidates = []
    for name in variants:
        if name == "fp16":
            continue  # The FP16 control is already pinned by the Stage 3 protocol.
        engine = DATA / name / "noise_pred_net.engine"
        audit = read(engine.parent / "engine_audit.json")
        report = read(RESULTS / name / "offline_selection.json")
        sha = digest(engine)
        if audit["engine_sha256"] != sha or audit["bytes"] != engine.stat().st_size:
            raise ValueError(f"Engine differs from its audit: {name}")
        inputs = {stage3[k]["file"]: baseline[k] for k in ("vision_sha256", "meta_sha256")}
        inputs[str(engine.relative_to(ROOT))] = sha
        inputs[str(split_path.relative_to(ROOT))] = digest(split_path)
        inputs["calibration/can-ddim10/golden.h5"] = split["golden_sha256"]
        if (
            report["variant"] != name
            or report["mode"] != "selection"
            or report["failed_rows"]
            or report["runtime_sha256"] != baseline["runtime_sha256"]
            or report["input_sha256"] != inputs
            or report["sample_ids"] != split["calibration_rows"]
        ):
            raise ValueError(f"Expected a matching calibration-only report for {name}")
        candidates.append(
            dict(
                variant=name,
                engine_sha256=sha,
                flips=report["scores"]["calibration_320"]["gripper_sign_flips"],
            )
        )

    selection = dict(
        formal_variants=variants, training_candidates=candidates, split_sha256=digest(split_path)
    )
    for filename, contents in (("protocol.json", protocol), ("selection_freeze.json", selection)):
        path = DATA / filename
        if path.exists():
            if read(path) != contents:
                raise ValueError(f"Refusing to replace a different experimental record: {path}")
        else:
            with path.open("x") as stream:
                json.dump(contents, stream, indent=2, allow_nan=False)
                stream.write("\n")
        print(path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("variants", nargs="+", help="Names of audited variants, optionally including fp16")
    freeze(parser.parse_args().variants)

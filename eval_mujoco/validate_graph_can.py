"""Check graph replay against eager native execution on the same 400 fixed histories."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile

import h5py
import numpy as np

from validate_native_can import ROOT, FIELDS, check_imports, hash_file, inputs_at


def bit_metrics(actual, expected):
    if actual.dtype != np.float32 or actual.dtype != expected.dtype or actual.shape != expected.shape:
        raise ValueError("Output dtype/shape mismatch")
    if not (np.isfinite(actual).all() and np.isfinite(expected).all()):
        raise ValueError("Nonfinite output")
    differing = actual.view(np.uint32) != expected.view(np.uint32)
    bad_rows = np.flatnonzero(differing.reshape(len(differing), -1).any(axis=1))
    return dict(
        equal=not bool(bad_rows.size),
        differing_floats=int(differing.sum()),
        differing_rows=bad_rows.tolist(),
        max_abs=float(np.max(np.abs(actual - expected))),
        sha256=sha256(actual.tobytes()).hexdigest(),
        reference_sha256=sha256(expected.tobytes()).hexdigest(),
    )


def collect(runtime, h5, reference, order):
    # Alternate diagnostic and production calls on different rows to exercise
    # changing conditioning and x_T on the same captured replay addresses.
    data = {k: np.full_like(reference[k], np.nan) for k in FIELDS}
    production = np.full_like(reference["env_action"], np.nan)
    for i, row in enumerate(order):
        obs = inputs_at(h5, row)
        outputs = [
            data[k][row] for k in ("env_action", "global_cond", "eps", "prev_sample", "action_pred", "action")
        ]
        runtime.debug_into(*obs.values(), *outputs, h5["inputs/x_T"][row][None])
        other = order[-1 - i]
        obs = inputs_at(h5, other)
        runtime.predict_into(*obs.values(), production[other], h5["inputs/x_T"][other][None])
    return data, production


def random_probes(runtime, h5, quick):
    # Interleave real inputs, draw multiple chunks after each reset and reproduce
    # the sequence again. The second, different seed checks for frozen noise.
    results = []
    for seed in (4300000, 4300001, 4300000):
        runtime.reseed(seed)
        outputs = np.empty((len(quick), 8, 7), dtype=np.float32)
        for i, row in enumerate(quick):
            runtime.predict_into(*inputs_at(h5, row).values(), outputs[i])
        results.append(outputs)
    if not bit_metrics(results[0], results[2])["equal"] or bit_metrics(results[0], results[1])["equal"]:
        raise ValueError("Unexpected cuRAND replay or reseed behavior")
    for row in quick:
        obs = inputs_at(h5, row)
        runtime.reseed(int(h5["index/noise_seed"][row]))
        generated = np.empty((1, 8, 7), np.float32)
        fixed = np.empty_like(generated)
        runtime.predict_into(*obs.values(), generated[0])
        runtime.predict_into(*obs.values(), fixed[0], h5["inputs/x_T"][row][None])
        if not bit_metrics(generated, fixed)["equal"]:
            raise ValueError(f"Seeded cuRAND and fixed Golden x_T differ at row {row}")
    return np.stack(results)


def run(args):
    sys.path.insert(0, str(args.build.resolve()))
    import can_native

    check_imports()
    binary = Path(can_native.__file__).resolve()
    if binary.parent != args.build.resolve():
        raise RuntimeError(f"Loaded unexpected extension: {binary}")
    paths = [
        ROOT / name
        for name in (
            "artifacts/can-stage2/vision_rgb.engine",
            "artifacts/can-onnx/trt-fp16/noise_pred_net.engine",
            "artifacts/can-stage2/runtime_meta.json",
        )
    ]
    golden = ROOT / "calibration/can-ddim10/golden.h5"
    stage2 = ROOT / "results/can-native-offline/external.npz"
    provenance = json.loads(stage2.with_suffix(".json").read_text())
    file_hashes = {str(p.relative_to(ROOT)): hash_file(p) for p in paths + [golden, stage2]}
    for path in paths + [golden]:
        key = str(path.relative_to(ROOT))
        if file_hashes[key] != provenance["sha256"][key]:
            raise ValueError(f"Archive inputs differ for {key}")
    binary_hash = hash_file(binary)
    with h5py.File(golden) as h5, np.load(stage2, allow_pickle=False) as archive:
        ids = archive["sample_ids"]
        np.testing.assert_array_equal(ids, np.arange(400))
        quick = json.loads(h5.attrs["manifest"])["quick_sample_ids"]
        reference = {k: archive[k] for k in FIELDS}
        order = np.random.default_rng(4300000).permutation(ids)
        data, normal, generated = {}, {}, {}
        for flag in (False, True):
            rt = can_native.Runtime(*(str(p) for p in paths), external_proprio=True, cuda_graph=flag)
            data[flag], normal[flag] = collect(rt, h5, reference, order)
            generated[flag] = random_probes(rt, h5, quick)
            del rt

    comparisons = {
        "debug_on_vs_off": {k: bit_metrics(data[True][k], data[False][k]) for k in FIELDS},
        "off_vs_stage2_archive": {k: bit_metrics(data[False][k], reference[k]) for k in FIELDS},
        "predict_into": {
            "on_vs_off": bit_metrics(normal[True], normal[False]),
            "off_vs_off_debug": bit_metrics(normal[False], data[False]["env_action"]),
            "on_vs_on_debug": bit_metrics(normal[True], data[True]["env_action"]),
        },
        "cuRAND": {"paired_multicall_and_reseed": bit_metrics(generated[True], generated[False])},
    }
    check_imports()
    if hash_file(binary) != binary_hash:
        raise RuntimeError("Runtime changed during the experiment")
    report = dict(
        passed=all(item["equal"] for group in comparisons.values() for item in group.values()),
        samples=len(ids),
        debug_denoising_steps_per_mode=len(ids) * 10,
        production_calls_per_mode=len(ids),
        row_permutation_seed=4300000,
        random_probe_rows=quick,
        random_probe_seeds=[4300000, 4300001, 4300000],
        comparison="Exact FP32 bit patterns (uint32 view); every scalar must be finite",
        binary_sha256=binary_hash,
        files_sha256=file_hashes,
        results=comparisons,
    )
    args.out.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", dir=args.out, delete=False) as f:
        json.dump(report, f, indent=2, allow_nan=False)
        f.write("\n")
    target = args.out / "summary.json"
    Path(f.name).replace(target)
    print(f"Passed={report['passed']}, {len(ids)} rows, report at {target}")
    if not report["passed"]:
        raise SystemExit(1)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--build", type=Path, default=ROOT / "build/stage3")
    cli.add_argument("--out", type=Path, default=ROOT / "results/can-graph-ab/precision")
    run(cli.parse_args())

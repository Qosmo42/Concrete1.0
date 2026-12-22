"""Validate exported Can models in a fresh process using four CPU or 400 GPU rows."""

import argparse
from contextlib import nullcontext
import hashlib
import json
from pathlib import Path
import resource
import sys
from time import perf_counter

import h5py
import numpy as np
from scipy.spatial.transform import Rotation

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "eval_mujoco"))
from can_actions import absolute_commands

CAMERAS = ("agentview_image", "robot0_eye_in_hand_image")
STATE = ("robot0_eef_pos", "robot0_eef_quat", "robot0_gripper_qpos")
FIELDS = ("global_cond", "eps", "prev_sample", "action_pred", "action", "env_action")
GOLDEN_ATOL = GOLDEN_RTOL = 1e-5
PROJECT_MAX_ABS = 1e-3


class OrtBackend:
    def __init__(self, model_dir):
        import onnxruntime as ort

        options = ort.SessionOptions()
        options.intra_op_num_threads = 4
        options.inter_op_num_threads = 1
        options.enable_cpu_mem_arena = False
        options.enable_mem_pattern = False
        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
        options.add_session_config_entry("session.disable_prepacking", "1")

        def session(name):
            return ort.InferenceSession(
                str(model_dir / f"{name}.onnx"), options, providers=["CPUExecutionProvider"]
            )

        self.encoder = session("vision_encoder")
        self.denoiser = session("noise_pred_net")
        if len(self.encoder.get_inputs()) != 5 or len(self.denoiser.get_inputs()) != 3:
            raise ValueError("Expected five vision inputs and three U-Net inputs")

    def vision(self, inputs):
        return self.encoder.run(["global_cond"], inputs)[0]

    def unet(self, sample, timestep, global_cond):
        return self.denoiser.run(["eps"], dict(sample=sample, timestep=timestep, global_cond=global_cond))[0]


def inputs_at(h5, row):
    obs = {}
    for key in CAMERAS + STATE:
        raw = h5[f"inputs/{key}"][row]
        if key in CAMERAS:
            raw = raw.transpose(0, 3, 1, 2).astype(np.float32) / np.float32(255)
        obs[key] = np.ascontiguousarray(raw[None], dtype=np.float32)
    return obs


class DdimRuntime:
    """Apply the exported eta-zero epsilon schedule and inverse action normalization."""

    def __init__(self, meta, h5):
        manifest = json.loads(h5.attrs["manifest"])
        if (
            meta["checkpoint_sha256"] != manifest["model_file_sha256"]
            or meta["source_checkpoint_sha256"] != manifest["official_ckpt_sha256"]
            or meta["scheduler"] != manifest["scheduler"]
            or meta["format_version"] != 1
        ):
            raise ValueError("Runtime metadata and Golden data have different provenance or formats")
        self.timesteps = np.asarray(meta["timesteps"], dtype=np.int64)
        alphas = np.asarray(meta["alphas_cumprod"], dtype=np.float32)
        final = np.float32(meta["final_alpha_cumprod"])
        current = np.asarray(meta["alpha_t"], dtype=np.float32)
        previous = np.asarray(meta["alpha_prev"], dtype=np.float32)
        np.testing.assert_array_equal(self.timesteps, h5["scheduler/timesteps"][...])
        np.testing.assert_array_equal(alphas, h5["scheduler/alphas_cumprod"][...])
        np.testing.assert_array_equal(final, h5["scheduler/final_alpha_cumprod"][()])
        np.testing.assert_array_equal(current, alphas[self.timesteps])
        np.testing.assert_array_equal(previous, np.r_[current[1:], final])
        if (
            meta["eta"] != 0
            or meta["prediction_type"] != "epsilon"
            or not meta["clip_sample"]
            or meta["clip_range"] != 1.0
            or len(self.timesteps) != 10
            or meta["horizon"] != 16
        ):
            raise ValueError("Unexpected scheduler or horizon for Can DDIM-10")
        self.signal = np.sqrt(current)
        self.noise = np.sqrt(1 - current)
        self.prev_signal = np.sqrt(previous)
        self.prev_noise = np.sqrt(1 - previous)
        self.scale = np.asarray(meta["action_scale"], dtype=np.float32)
        self.offset = np.asarray(meta["action_offset"], dtype=np.float32)
        if (
            self.scale.shape != (10,)
            or self.offset.shape != (10,)
            or not np.isfinite(self.scale).all()
            or not np.isfinite(self.offset).all()
            or np.any(self.scale == 0)
        ):
            raise ValueError("Invalid action normalizer")
        if (meta["action_start"], meta["action_count"]) != (1, 8):
            raise ValueError("Unexpected action slice")
        self.action_slice = slice(meta["action_start"], meta["action_start"] + meta["action_count"])

    def update(self, sample, eps, i):
        x0 = (sample - self.noise[i] * eps) / self.signal[i]
        return self.prev_signal[i] * np.clip(x0, -1, 1) + self.prev_noise[i] * eps

    def trajectory(self, normalized):
        return (normalized - self.offset) / self.scale


def predict(backend, runtime, obs, x_t):
    cond = backend.vision(obs)
    sample = x_t[None]
    if cond.shape != (1, 274):
        raise ValueError(f"Invalid global_cond shape: {cond.shape}")
    predictions, updates = [], []
    for i, t in enumerate(runtime.timesteps):
        eps = backend.unet(sample, np.array([t], dtype=np.int64), cond)
        if eps.shape != (1, 16, 10):
            raise ValueError(f"Invalid eps shape: {eps.shape}")
        sample = runtime.update(sample, eps, i)
        predictions.append(eps[0].copy())
        updates.append(sample[0].copy())
    trajectory = runtime.trajectory(sample[0])
    actions = trajectory[runtime.action_slice]
    return dict(
        global_cond=cond[0].copy(),
        eps=np.stack(predictions),
        prev_sample=np.stack(updates),
        action_pred=trajectory,
        action=actions,
        env_action=absolute_commands(actions).astype(np.float32),
    )


def stats(actual, reference, ids, timesteps=None):
    if actual.shape != reference.shape or not np.issubdtype(actual.dtype, np.floating):
        raise ValueError(f"Actual {actual.shape}/{actual.dtype}, expected {reference.shape}/float")
    diff = np.abs(actual.astype(np.float64) - reference)
    if not np.isfinite(diff).all():
        raise ValueError("Encountered NaN or Inf in numerical validation")
    indices = np.unravel_index(np.argmax(diff), diff.shape)
    worst = {"sample_id": int(ids[indices[0]]), "index_in_sample": [int(x) for x in indices[1:]]}
    if timesteps is not None:
        worst["timestep"] = int(timesteps[indices[1]])
    limit = GOLDEN_ATOL + GOLDEN_RTOL * np.abs(reference.astype(np.float64))
    result = dict(
        max_abs=float(diff.max()),
        p99_abs=float(np.percentile(diff, 99)),
        mean_abs=float(diff.mean()),
        worst=worst,
        golden_allclose=bool(np.all(diff <= limit)),
        project_pass=bool(diff.max() < PROJECT_MAX_ABS),
    )
    if timesteps is not None:
        result["max_abs_by_timestep"] = dict(zip(map(str, timesteps), diff.max(axis=(0, 2, 3)).tolist()))
    return result


def rotation_error(actual, reference):
    relative = Rotation.from_rotvec(reference[..., 3:6].reshape(-1, 3)).inv() * Rotation.from_rotvec(
        actual[..., 3:6].reshape(-1, 3)
    )
    return float(np.rad2deg(relative.magnitude()).max())


def evaluate(backend, runtime, h5, ids, isolated_ids):
    start = perf_counter()
    candidates = {key: [] for key in FIELDS}
    independent_eps = []
    scheduler_checks = []
    norm_checks = []
    for row in ids:
        obs = inputs_at(h5, row)
        x_t = h5["inputs/x_T"][row]
        result = predict(backend, runtime, obs, x_t)
        for key in FIELDS:
            candidates[key].append(result[key])
        # Isolate scheduler arithmetic by feeding the PyTorch epsilon and input at every step.
        ref_prev = h5["outputs/prev_sample"][row]
        ref_inputs = np.concatenate((x_t[None], ref_prev[:-1]), axis=0)
        ref_eps = h5["outputs/eps"][row]
        scheduler_checks.append(
            np.stack([runtime.update(x, e, i) for i, (x, e) in enumerate(zip(ref_inputs, ref_eps))])
        )
        norm_checks.append(runtime.trajectory(ref_prev[-1]))
        if row in isolated_ids:
            ref_cond = h5["outputs/global_cond"][row][None]
            independent_eps.append(
                np.stack(
                    [
                        backend.unet(x[None], np.array([t], dtype=np.int64), ref_cond)[0].copy()
                        for x, t in zip(ref_inputs, runtime.timesteps)
                    ]
                )
            )
    inference_elapsed = perf_counter() - start
    candidates = {k: np.stack(v) for k, v in candidates.items()}
    ref = {k: h5[f"outputs/{k}"][ids] for k in FIELDS}
    fields = {
        k: stats(v, ref[k], ids, runtime.timesteps if k in ("eps", "prev_sample") else None)
        for k, v in candidates.items()
    }
    isolated = {
        "scheduler_updates_on_golden_inputs": stats(
            np.stack(scheduler_checks), ref["prev_sample"], ids, runtime.timesteps
        ),
        "denormalize_golden_final": stats(np.stack(norm_checks), ref["action_pred"], ids),
    }
    if independent_eps:
        sorted_ids = sorted(isolated_ids)
        isolated["unet_on_golden_inputs"] = stats(
            np.stack(independent_eps), h5["outputs/eps"][sorted_ids], sorted_ids, runtime.timesteps
        )
    report = {
        "rows": len(ids),
        "sample_ids": ids.tolist(),
        "unet_loop_calls": len(ids) * 10,
        "isolated_unet_calls": len(independent_eps) * 10,
        "isolated_unet_rows": sorted(map(int, isolated_ids)),
        "comparison": {
            "golden_atol": GOLDEN_ATOL,
            "golden_rtol": GOLDEN_RTOL,
            "project_max_abs_strictly_less_than": PROJECT_MAX_ABS,
        },
        "fields": fields,
        "isolated_checks": isolated,
        "max_rotation_error_deg": rotation_error(candidates["env_action"], ref["env_action"]),
        "evaluation_seconds": inference_elapsed,
        "project_pass": all(f["project_pass"] for f in [*fields.values(), *isolated.values()]),
        "golden_allclose": all(f["golden_allclose"] for f in [*fields.values(), *isolated.values()]),
    }
    return report, candidates


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backend", choices=("ort-cpu", "trt-fp32", "trt-fp16"), required=True)
    parser.add_argument(
        "--report-only",
        action="store_true",
        help="Keep numerical gate failures in the report without aborting later comparisons",
    )
    parser.add_argument("--models", type=Path, default=ROOT / "artifacts/can-onnx")
    parser.add_argument("--golden", type=Path, default=ROOT / "calibration/can-ddim10/golden.h5")
    parser.add_argument("--output", type=Path, default=ROOT / "results/can-onnx")
    parser.add_argument("--engine-dir", type=Path, help="Override the default TensorRT plans directory")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    cpu = args.backend == "ort-cpu"
    if cpu and args.engine_dir:
        parser.error("--engine-dir only applies to TensorRT")
    started = perf_counter()
    meta_file = args.models / "runtime_meta.json"
    meta = json.loads(meta_file.read_text())
    with h5py.File(args.golden, "r") as h5:
        manifest = json.loads(h5.attrs["manifest"])
        if manifest["total_samples"] != 400 or len(manifest["quick_sample_ids"]) != 4:
            raise ValueError("Expected the project's four-row quick suite and 400-row full suite")
        runtime = DdimRuntime(meta, h5)
        quick_ids = np.asarray(manifest["quick_sample_ids"], dtype=int)
        ids = quick_ids if cpu else np.arange(manifest["total_samples"])
        engine_dir = args.engine_dir or args.models / args.backend
        if cpu:
            sessions = nullcontext(OrtBackend(args.models))
        else:
            from trt_backend import TrtBackend

            sessions = TrtBackend(engine_dir)
        with sessions as backend:
            report, candidates = evaluate(backend, runtime, h5, ids, set() if cpu else set(quick_ids))
        report.update(
            backend=args.backend,
            meta_sha256=hashlib.sha256(meta_file.read_bytes()).hexdigest(),
            wall_seconds=perf_counter() - started,
            peak_rss_mib=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024,
        )
        if not cpu:
            report["engine_directory"] = str(engine_dir.resolve())
        np.savez_compressed(args.output / f"{args.backend}.npz", sample_ids=ids, **candidates)
        out = args.output / f"{args.backend}.json"
        out.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
        print(
            f"{args.backend}: samples={len(ids)}, project_pass={report['project_pass']}, "
            f"golden_allclose={report['golden_allclose']}, details={out}",
            flush=True,
        )
        if not report["project_pass"] and not args.report_only:
            raise SystemExit(1)


if __name__ == "__main__":
    main()

"""Fixed-noise DDIM-10 port regression, independent of PyTorch and Polygraphy."""

import argparse
from contextlib import ExitStack
import ctypes as ct
from hashlib import sha256
import json
from pathlib import Path
import sys
from time import perf_counter

import h5py
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "python_export"))
sys.path.insert(0, str(ROOT / "build/stage3"))
from scipy.spatial.transform import Rotation
from validate_can import DdimRuntime, FIELDS, inputs_at, stats
from can_actions import absolute_commands


def hash_file(path):
    digest = sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(4 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def check_imports():
    forbidden = sorted({k.split(".")[0] for k in sys.modules} & {"torch", "polygraphy"})
    if forbidden:
        raise RuntimeError(f"Unexpected runtime dependencies: {forbidden}")


class ReferenceEngine:
    """Synchronous, host-buffer TensorRT oracle for the new two-camera graph.

    Only used for validation. DDIM and action postprocessing are independently
    executed with the existing NumPy implementation, outside the native runtime.
    """

    def __init__(self, path, stack):
        import tensorrt as trt

        self.log = trt.Logger(trt.Logger.ERROR)
        self.runtime = trt.Runtime(self.log)
        self.engine = self.runtime.deserialize_cuda_engine(path.read_bytes())
        self.context = self.engine.create_execution_context()
        self.cuda = ct.CDLL("libcudart.so.12")
        self.stream = ct.c_void_p()
        self.checked(self.cuda.cudaStreamCreate(ct.byref(self.stream)))
        stack.callback(self.cuda.cudaStreamDestroy, self.stream)
        self.buffers = {}
        self.inputs = {}
        outputs = []
        for i in range(self.engine.num_io_tensors):
            name = self.engine.get_tensor_name(i)
            host = np.empty(
                tuple(self.engine.get_tensor_shape(name)), trt.nptype(self.engine.get_tensor_dtype(name))
            )
            device = ct.c_void_p()
            self.checked(self.cuda.cudaMalloc(ct.byref(device), ct.c_size_t(host.nbytes)))
            stack.callback(self.cuda.cudaFree, device)
            if not self.context.set_tensor_address(name, device.value):
                raise RuntimeError(f"Could not bind {name}")
            self.buffers[name] = device, host
            if self.engine.get_tensor_mode(name) == trt.TensorIOMode.INPUT:
                self.inputs[name] = host
            else:
                outputs.append(name)
        (self.output,) = outputs

    @staticmethod
    def checked(code):
        if code:
            raise RuntimeError(f"CUDA oracle error {code}")

    def __call__(self, **values):
        if values.keys() != self.inputs.keys():
            raise ValueError(f"Inputs {values.keys()} differ from {self.inputs.keys()}")
        for key, value in values.items():
            device, host = self.buffers[key]
            if value.shape != host.shape or value.dtype != host.dtype:
                raise ValueError(f"Invalid oracle input {key}: {value.shape} {value.dtype}")
            np.copyto(host, value)
            self.checked(
                self.cuda.cudaMemcpyAsync(
                    device, ct.c_void_p(host.ctypes.data), ct.c_size_t(host.nbytes), 1, self.stream
                )
            )
        if not self.context.execute_async_v3(self.stream.value):
            raise RuntimeError("Oracle enqueue failed")
        device, host = self.buffers[self.output]
        self.checked(
            self.cuda.cudaMemcpyAsync(
                ct.c_void_p(host.ctypes.data), device, ct.c_size_t(host.nbytes), 2, self.stream
            )
        )
        self.checked(self.cuda.cudaStreamSynchronize(self.stream))
        return host.copy()


def external_reference(vision, unet, obs, noise, scheduler, meta):
    rgb = vision(
        agentview_image=obs["agentview_image"], robot0_eye_in_hand_image=obs["robot0_eye_in_hand_image"]
    )
    raw = np.concatenate(
        [obs[k] for k in ("robot0_eef_pos", "robot0_eef_quat", "robot0_gripper_qpos")], axis=-1
    )
    state = raw * np.array(meta["proprio_scale"], np.float32) + np.array(meta["proprio_offset"], np.float32)
    cond = np.concatenate([rgb.reshape(1, 2, 128), state], axis=-1).reshape(1, 274)
    x = noise.copy()
    predictions, updates = [], []
    for index, t in enumerate(scheduler.timesteps):
        eps = unet(sample=x, timestep=np.array([t], np.int64), global_cond=cond)
        x = scheduler.update(x, eps, index)
        predictions.append(eps[0])
        updates.append(x[0])
    trajectory = scheduler.trajectory(x[0])
    actions = trajectory[scheduler.action_slice]
    return dict(
        global_cond=cond[0],
        eps=np.stack(predictions),
        prev_sample=np.stack(updates),
        action_pred=trajectory,
        action=actions,
        env_action=absolute_commands(actions).astype(np.float32),
    )


def compare(actual, reference, ids, ts):
    errors = {
        key: stats(actual[key], reference[key], ids, ts if key in ("eps", "prev_sample") else None)
        for key in FIELDS
    }
    cmds, ref = actual["env_action"], reference["env_action"]
    pos = 1000 * np.linalg.norm(cmds[..., :3] - ref[..., :3], axis=-1)
    flips = np.argwhere((cmds[..., 6] > 0) != (ref[..., 6] > 0))
    rotations = Rotation.from_rotvec(ref[..., 3:6].reshape(-1, 3)).inv() * Rotation.from_rotvec(
        cmds[..., 3:6].reshape(-1, 3)
    )
    angles = np.rad2deg(rotations.magnitude())
    p, q = cmds.astype(np.float64), ref.astype(np.float64)
    cos = np.sum(p * q, axis=-1) / (np.linalg.norm(p, axis=-1) * np.linalg.norm(q, axis=-1))
    return dict(
        fields=errors,
        max_rotation_deg=float(angles.max()),
        p99_rotation_deg=float(np.percentile(angles, 99)),
        mean_command_cosine=float(cos.mean()),
        min_command_cosine=float(cos.min()),
        gripper_sign_flips=len(flips),
        flipped_sample_and_chunk_indices=[[int(ids[r]), int(i)] for r, i in flips],
        position_max_mm=float(pos.max()),
        position_p99_mm=float(np.percentile(pos, 99)),
        max_abs_below_1e_3=all(v["project_pass"] for v in errors.values()),
        allclose_atol_rtol_1e_5=all(v["golden_allclose"] for v in errors.values()),
    )


def collect(rt, h5, ids, stage1):
    data = {key: np.empty_like(stage1[key]) for key in FIELDS}
    for i, row in enumerate(ids):
        obs = inputs_at(h5, row)
        noise = h5["inputs/x_T"][row][None]
        output = [
            data[key][i]
            for key in ("env_action", "global_cond", "eps", "prev_sample", "action_pred", "action")
        ]
        rt.debug_into(*obs.values(), *output, noise)
    return data


def probes(rt, h5, row, expected):
    obs = inputs_at(h5, row)
    args = list(obs.values())
    noise = h5["inputs/x_T"][row][None]
    cmd = np.empty((8, 7), np.float32)
    rt.predict_into(*args, cmd, noise)
    np.testing.assert_array_equal(cmd, expected)

    def generated(seed=None):
        if seed is not None:
            rt.reseed(seed)
        rt.predict_into(*args, cmd)
        if not np.isfinite(cmd).all():
            raise ValueError("cuRAND produced nonfinite commands")
        return cmd.copy()

    gold_seed = int(h5["index/noise_seed"][row])
    # The archived x_T was generated on this GPU by randn([1,16,10]).
    golden_seed_difference = float(np.max(np.abs(generated(gold_seed) - expected)))
    first, second = generated(123), generated()
    np.testing.assert_array_equal(first, generated(123))
    np.testing.assert_array_equal(second, generated())
    if np.array_equal(first, second) or np.array_equal(first, generated(124)):
        raise ValueError("cuRAND did not change actions across calls or seeds")
    for invalid in (args[0].astype(np.float64), args[0][..., ::-1], args[0].reshape(-1)):
        try:
            rt.predict_into(invalid, *args[1:], cmd, noise)
        except (ValueError, TypeError, RuntimeError):
            continue
        raise ValueError("Binding accepted invalid image layout, dtype or shape")
    return dict(
        fixed_noise_matches_debug=True,
        reseed_replays=True,
        sequential_draws_differ=True,
        generated_vs_fixed_gold_seed_env_action_max_abs=golden_seed_difference,
        different_seeds_differ=True,
        rejected_invalid_dtype_stride_shape=True,
    )


def run(args):
    import can_native

    check_imports()
    binary = Path(can_native.__file__).resolve()
    loaded_binary_hash = hash_file(binary)
    root = ROOT / "artifacts/can-onnx"
    engines = root / "trt-fp16"
    external = args.mode == "external"
    stage2 = ROOT / "artifacts/can-stage2"
    paths = [
        stage2 / "vision_rgb.engine" if external else engines / "vision_encoder.engine",
        engines / "noise_pred_net.engine",
        (stage2 if external else root) / "runtime_meta.json",
    ]
    meta = json.loads(paths[2].read_text())
    stage1_npz = ROOT / "results/can-onnx/trt-fp16.npz"
    golden = ROOT / "calibration/can-ddim10/golden.h5"
    timer = perf_counter()
    with h5py.File(golden, "r") as h5, np.load(stage1_npz) as ref:
        manifest = json.loads(h5.attrs["manifest"])
        ids = np.asarray(manifest["quick_sample_ids"] if args.quick else np.arange(400))
        np.testing.assert_array_equal(ref["sample_ids"], np.arange(400))
        scheduler = DdimRuntime(meta, h5)
        stage1 = {key: ref[key][ids] for key in FIELDS}
        torch_gold = {key: h5["outputs/" + key][ids] for key in FIELDS}

        rt = can_native.Runtime(*(str(p) for p in paths), external_proprio=external)
        data = collect(rt, h5, ids, stage1)
        probe_result = probes(rt, h5, ids[0], data["env_action"][0])
        del rt
        comparisons = dict(
            vs_original_trt=compare(data, stage1, ids, scheduler.timesteps),
            vs_pytorch=compare(data, torch_gold, ids, scheduler.timesteps),
        )
        gate_name = "vs_original_trt"
        if external:
            # New RGB engine and external FP32 normalization can change the policy.
            # Isolate its implementation with the same engines and a host-side scheduler.
            oracle = {key: np.empty_like(a) for key, a in data.items()}
            with ExitStack() as stack:
                vision, unet = (ReferenceEngine(path, stack) for path in paths[:2])
                for i, row in enumerate(ids):
                    row_result = external_reference(
                        vision, unet, inputs_at(h5, row), h5["inputs/x_T"][row][None], scheduler, meta
                    )
                    for key in FIELDS:
                        oracle[key][i] = row_result[key]
                del vision, unet
            gate_name = "vs_same_engines_host_ddim"
            comparisons[gate_name] = compare(data, oracle, ids, scheduler.timesteps)
        gate = comparisons[gate_name]
        check_imports()
        if hash_file(binary) != loaded_binary_hash:
            raise RuntimeError("Runtime binary changed during validation; rerun in an isolated process")
        passed = gate["max_abs_below_1e_3"] and gate["gripper_sign_flips"] == 0
        passed = passed and probe_result["generated_vs_fixed_gold_seed_env_action_max_abs"] == 0
        report = dict(
            mode=args.mode,
            passed=passed,
            gate_reference=gate_name,
            rows=len(ids),
            steps=len(ids) * 10,
            sample_ids=ids.tolist(),
            comparisons=comparisons,
            probes=probe_result,
            graph_capture=False,
            imports_checked=["torch", "polygraphy"],
            seconds=perf_counter() - timer,
            sha256={str(p.relative_to(ROOT)): hash_file(p) for p in paths + [stage1_npz, golden, binary]},
        )
    name = args.mode + ("-quick" if args.quick else "")
    args.out.mkdir(exist_ok=True, parents=True)
    np.savez_compressed(args.out / (name + ".npz"), sample_ids=ids, **data)
    (args.out / (name + ".json")).write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    for label, item in comparisons.items():
        print(
            label,
            {key: round(v["max_abs"], 8) for key, v in item["fields"].items()},
            "gripper_flips",
            item["gripper_sign_flips"],
            flush=True,
        )
    if not passed:
        raise SystemExit("Failed matched-reference accuracy or seeded noise checks; see the report")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--mode", choices=["legacy", "external"], required=True)
    cli.add_argument("--quick", action="store_true")
    cli.add_argument("--out", default=ROOT / "results/can-native-offline", type=Path)
    run(cli.parse_args())

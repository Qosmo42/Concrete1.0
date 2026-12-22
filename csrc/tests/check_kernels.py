"""Audit the actual CMake kernel objects against archived Can CUDA draws and SciPy outputs.

Activate the project Conda environment, source toolchain/activate.sh, build stage3, then
run python csrc/tests/check_kernels.py. This test uses NumPy, h5py and SciPy only.
"""

import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

import h5py
import numpy as np
from scipy.spatial.transform import Rotation

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "eval_mujoco"))
from can_actions import absolute_commands


def sha(path):
    digest = hashlib.sha256()
    with path.open("rb") as src:
        for block in iter(lambda: src.read(4 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def bind(archive, directory):
    toolkit = Path(os.environ["CUDA_HOME"])
    libpath = Path(directory) / "libkernel_probe.so"
    subprocess.run(
        [
            "g++",
            "-std=c++17",
            "-fPIC",
            "-shared",
            "-I",
            str(HERE.parent),
            "-I",
            str(toolkit / "include"),
            str(HERE / "kernel_probe.cpp"),
            str(archive),
            "-L",
            str(toolkit / "lib64"),
            "-lcudart",
            "-o",
            str(libpath),
        ],
        check=True,
    )
    lib = ctypes.CDLL(str(libpath))
    ptr = ctypes.c_void_p
    array = np.ctypeslib.ndpointer(dtype=np.float32, flags=["C_CONTIGUOUS"])

    def checked(status, function, arguments):
        if status:
            raise RuntimeError(f"{function.__name__}: CUDA error {status}")

    for name, args in {
        "probe_create": [ctypes.POINTER(ptr)],
        "probe_free": [ptr],
        "probe_noise": [ptr, ctypes.c_uint64, ctypes.c_uint64, array],
        "probe_post": [ptr, array, array, array, array],
        "probe_ddim": [ptr, array, array, array, array],
    }.items():
        fn = getattr(lib, name)
        fn.argtypes = args
        fn.restype = ctypes.c_int
        fn.errcheck = checked
    return lib


def noise_audit(lib, buf, golden):
    sample = np.empty((16, 10), np.float32)
    rows = []
    for seed in range(4300000, 4300050):
        digest = hashlib.sha256()
        for call in range(50):
            lib.probe_noise(buf, seed, call, sample)
            digest.update(sample.tobytes())
        old = ROOT / "results/can-trt-fp16-ddim10" / f"seed-{seed}" / "result.json"
        ref = json.loads(old.read_text())["noise_sequence_sha256"]
        rows.append(
            dict(
                seed=seed,
                native_sha256=digest.hexdigest(),
                baseline_sha256=ref,
                match=digest.hexdigest() == ref,
            )
        )
    exact, worst = 0, 0.0
    for i, seed in enumerate(golden["index/noise_seed"][:]):
        lib.probe_noise(buf, int(seed), 0, sample)
        ref = golden["inputs/x_T"][i]
        exact += int(np.array_equal(sample, ref))
        worst = max(worst, float(np.max(np.abs(sample - ref))))
    return dict(
        matching_seed_hashes=sum(r["match"] for r in rows),
        total_seeds=len(rows),
        calls_per_seed=50,
        floats_per_draw=sample.size,
        matching_golden_rows=exact,
        total_golden_rows=len(golden["inputs/x_T"]),
        golden_noise_max_abs=worst,
        seeds=rows,
    )


def numerical_audit(lib, buf, golden):
    meta = json.loads((ROOT / "artifacts/can-onnx/runtime_meta.json").read_text())
    scale, offset = (np.array(meta[k], np.float32) for k in ("action_scale", "action_offset"))
    current, prev = (np.array(meta[k], np.float32) for k in ("alpha_t", "alpha_prev"))
    coeff = np.stack((np.sqrt(current), np.sqrt(1 - current), np.sqrt(prev), np.sqrt(1 - prev)), axis=-1)
    commands = np.empty((8, 7), dtype=np.float32)
    updated = np.empty((16, 10), dtype=np.float32)
    prev_states = golden["outputs/prev_sample"][:]
    noise_pred = golden["outputs/eps"][:]
    initial = golden["inputs/x_T"][:]
    ref_commands = golden["outputs/env_action"][:]
    worst_command, worst_np, worst_golden = 0.0, 0.0, 0.0
    for i, states in enumerate(prev_states):
        lib.probe_post(buf, states[-1], scale, offset, commands)
        worst_command = max(worst_command, float(np.max(np.abs(commands - ref_commands[i]))))
        x = initial[i]
        for k, c in enumerate(coeff):
            e = noise_pred[i, k]
            lib.probe_ddim(buf, x, e, c, updated)
            ref = c[2] * np.clip((x - c[1] * e) / c[0], -1, 1) + c[3] * e
            worst_np = max(worst_np, float(np.abs(updated - ref).max()))
            worst_golden = max(worst_golden, float(np.abs(updated - states[k]).max()))
            x = states[k]

    # Direct component error can approach 2*pi at the two equivalent signs of
    # a half turn; test the physical rotation as well as the raw representation.
    angles = np.array([0, 1e-12, 1e-5, np.pi - 1e-6, np.pi - 1e-8, np.pi, np.pi + 1e-6, np.pi + 1e-8])
    axis = np.array([0.8, 0.2, 0.4])
    rotations = Rotation.from_rotvec(angles[:, None] * (axis / np.linalg.norm(axis)))
    x = np.zeros((16, 10), dtype=np.float32)
    x[1:9, 3:9] = rotations.as_matrix()[:, :2].reshape(-1, 6)
    lib.probe_post(buf, x, np.ones_like(scale), np.zeros_like(offset), commands)
    target = absolute_commands(x[1:9])
    raw = np.max(np.abs(target[:, 3:6] - commands[:, 3:6]), axis=-1)
    rotation_error = (
        Rotation.from_rotvec(target[:, 3:6]).inv() * Rotation.from_rotvec(commands[:, 3:6])
    ).magnitude()
    x.fill(0)
    lib.probe_post(buf, x, np.ones_like(scale), np.zeros_like(offset), commands)
    return dict(
        samples=len(prev_states),
        commands=len(prev_states) * 8,
        ddim_updates=len(prev_states) * 10,
        golden_commands_max_abs=worst_command,
        ddim_vs_numpy_max_abs=worst_np,
        ddim_vs_golden_isolated_max_abs=worst_golden,
        degenerate_axes_rejected=bool(np.isnan(commands[:, 3:6]).all()),
        edge_angles_rad=angles.tolist(),
        edge_rotvec_max_abs_per_angle=raw.tolist(),
        edge_rotation_error_rad=rotation_error.tolist(),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build", type=Path, default=ROOT / "build/stage3")
    parser.add_argument("--out", type=Path, default=ROOT / "results/can-native-offline/kernel_check.json")
    args = parser.parse_args()
    archive = args.build.resolve() / "libcan_runtime.a"
    with TemporaryDirectory() as directory, h5py.File(ROOT / "calibration/can-ddim10/golden.h5") as golden:
        lib = bind(archive, directory)
        buf = ctypes.c_void_p()
        lib.probe_create(ctypes.byref(buf))
        try:
            rng = noise_audit(lib, buf, golden)
            numeric = numerical_audit(lib, buf, golden)
        finally:
            lib.probe_free(buf)
    passed = (
        rng["matching_seed_hashes"] == 50
        and rng["matching_golden_rows"] == 400
        and numeric["golden_commands_max_abs"] <= 1e-5
        and numeric["ddim_vs_numpy_max_abs"] == 0
        and numeric["ddim_vs_golden_isolated_max_abs"] <= 1e-5
        and numeric["degenerate_axes_rejected"]
        and max(numeric["edge_rotation_error_rad"]) <= 1e-6
    )
    report = dict(passed=passed, archive_sha256=sha(archive), rng=rng, numerical=numeric)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print(
        f"pass={passed}: {rng['matching_seed_hashes']}/50 seed hashes, "
        f"{rng['matching_golden_rows']}/400 fixed draws; {numeric['ddim_updates']} updates, "
        f"{numeric['commands']} commands; details in {args.out}"
    )
    if not passed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

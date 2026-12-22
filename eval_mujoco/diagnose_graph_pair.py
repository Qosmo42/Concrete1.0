"""Inspect independent-rollout divergences by replaying identical commands and observations."""

import argparse
from collections import deque
import json
from pathlib import Path
import random
import sys

import numpy as np

from benchmark_native_can import (
    CAMERAS,
    CHUNK,
    ROOT,
    STATE,
    check_modules,
    file_hash,
    hashes,
    make_env,
    pack_into,
)

MODES = ("off", "on")


def environment_replay(seed, actions):
    """Return the observations at all 50 planning boundaries under one fixed control trace."""
    random.seed(seed)
    np.random.seed(seed)
    env = make_env()
    try:
        random.seed(seed)
        np.random.seed(seed)
        obs = env.reset()
        history = deque([obs, obs], maxlen=2)
        images = [np.empty((1, 2, 3, 84, 84), np.float32) for _ in CAMERAS]
        states = [np.empty((1, 2, n), np.float32) for n in STATE.values()]
        sequence = []
        initial = hashes(env, obs)
        for i, action in enumerate(actions):
            if i % CHUNK == 0:
                pack_into(history, images, states)
                sequence.append(
                    (env.sim.get_state().flatten().copy(), [arr.copy() for arr in images + states])
                )
            obs = env.step(action)[0]
            history.append(obs)
        return initial, sequence
    finally:
        env.close()


def identical(a, b):
    return a.shape == b.shape and a.dtype == b.dtype and a.tobytes() == b.tobytes()


def run(out, build_dir):
    from hashlib import sha256

    sys.path.insert(0, str(build_dir.resolve()))
    import can_native

    manifest = json.loads((out / "run.json").read_text())
    assert file_hash(Path(can_native.__file__)) == manifest["runtime_sha256"]
    artifacts = ROOT / "artifacts"
    paths = [
        artifacts / "can-stage2/vision_rgb.engine",
        artifacts / "can-onnx/trt-fp16/noise_pred_net.engine",
        artifacts / "can-stage2/runtime_meta.json",
    ]
    for p, key in zip(paths, ("vision_sha256", "unet_sha256", "meta_sha256")):
        assert file_hash(p) == manifest[key]
    modes = [
        can_native.Runtime(*(str(p) for p in paths), external_proprio=True, cuda_graph=flag)
        for flag in (False, True)
    ]
    report = {
        "method": "Replay measured OFF commands twice using new seeded MuJoCo environments. "
        "Evaluate OFF and ON on the exact same prepacked samples from the first replay, "
        "with matched cuRAND sequences. Independent replay is retrospective. "
        "Original per-call observations were not persisted.",
        "runtime_sha256": manifest["runtime_sha256"],
        "seeds": [],
    }
    for d in sorted(out.glob("seed-*")):
        seed = int(d.name.split("-")[-1])
        prior = []
        for mode in MODES:
            with np.load(d / mode / "actions.npz") as f:
                prior.append(f["env_actions"])
        if identical(*prior):
            continue
        first_control = int(
            np.flatnonzero((prior[0].view(np.uint32) != prior[1].view(np.uint32)).any(axis=1))[0]
        )
        first_chunk = first_control // CHUNK
        init_a, seq_a = environment_replay(seed, prior[0])
        init_b, seq_b = environment_replay(seed, prior[0])
        for idx, mode in enumerate(MODES):
            old = json.loads((d / mode / "result.json").read_text())
            if init_a != init_b or init_a != (old["initial_state_sha256"], old["initial_observation_sha256"]):
                raise ValueError("Initial data do not correspond to the recorded episode")
            modes[idx].reseed(seed)
        outputs = [np.empty((8, 7), np.float32) for _ in MODES]
        physics_diffs, input_diffs, fixed_diffs = [], [], []
        max_abs = 0.0
        archived_match = []
        for i, ((pa, oa), (pb, ob)) in enumerate(zip(seq_a, seq_b)):
            if not identical(pa, pb):
                physics_diffs.append(i)
            names = [key for key, a, b in zip([*CAMERAS, *STATE], oa, ob) if not identical(a, b)]
            if names:
                input_diffs.append({"chunk": i, "keys": names})
            for runtime, output in zip(modes, outputs):
                runtime.predict_into(*oa, output)
            diff = float(np.max(np.abs(outputs[0] - outputs[1])))
            max_abs = max(max_abs, diff)
            if not identical(*outputs):
                fixed_diffs.append({"chunk": i, "max_abs": diff})
            if i == first_chunk:
                for j in range(2):
                    archived_match.append(identical(outputs[j], prior[j][8 * i : 8 * (i + 1)]))
                inp_hash = sha256(b"".join(v.tobytes() for v in oa)).hexdigest()
        report["seeds"].append(
            dict(
                seed=seed,
                original_first_different_control_zero_based=first_control,
                original_first_different_chunk_zero_based=first_chunk,
                common_input_at_original_divergence_sha256=inp_hash,
                shared_input_vs_original_mode_bitwise_at_first_divergence=dict(zip(MODES, archived_match)),
                retrospective_physical_state_different_chunks=physics_diffs,
                retrospective_packed_obs_different_chunks=input_diffs,
                same_input_graph_different_chunks=fixed_diffs,
                same_input_predictions=len(seq_a),
                same_input_graph_max_abs=max_abs,
            )
        )
        print(
            seed,
            first_chunk,
            "same-input diff",
            fixed_diffs,
            "repeat obs differences",
            len(input_diffs),
            flush=True,
        )
    check_modules()
    (out / "trajectory_diagnostics.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output-dir", type=Path, default=ROOT / "results/can-graph-ab/closedloop")
    p.add_argument("--build-dir", type=Path, default=ROOT / "build/stage3")
    args = p.parse_args()
    run(args.output_dir, args.build_dir)

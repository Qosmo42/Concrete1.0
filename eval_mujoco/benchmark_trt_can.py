"""Run either unmodified TensorRT engine pair in the Can DDIM-10 50-seed benchmark."""

import argparse
import fcntl
from hashlib import sha256
import json
import os
from pathlib import Path
import random
import sys
from tempfile import TemporaryDirectory

from run_can import ROOT, make_env, rollout
from benchmark_can import CHECKPOINT_SHA256, FIRST_SEED, WARMUP, finished

import h5py
import numpy as np
from omegaconf import OmegaConf
import torch

sys.path.insert(0, str(ROOT / "python_export"))
from trt_backend import TrtBackend
from validate_can import DdimRuntime


class TrtCanPolicy:
    """GPU boundary like the Torch baseline, with host DDIM updates as in the exported-model checks."""

    device = torch.device("cuda:0")
    num_inference_steps = 10
    scheduler_name = "DDIMScheduler"
    kwargs = {"eta": 0.0}

    def __init__(self, engines, runtime):
        self.engines = engines
        self.noise_scheduler = runtime
        self.reset()

    def reset(self):
        self.noise_draws = []

    def predict_action(self, inputs):
        # Polygraphy binds GPU tensors by pointer; the engine expects packed NCHW.
        # Camera observations can be channel-last-strided even with NCHW shape.
        packed = {key: value.contiguous() for key, value in inputs.items()}
        torch.cuda.current_stream(self.device).synchronize()
        cond = self.engines.vision(packed)
        # Use the same CUDA generator, dtype and shape as conditional_sample.
        x = torch.randn((1, 16, 10), device=self.device, dtype=torch.float32).cpu().numpy()
        self.noise_draws.append(x)  # runtime.update returns a new array; hash after timing.
        for index, t in enumerate(self.noise_scheduler.timesteps):
            eps = self.engines.unet(x, np.array([t], dtype=np.int64), cond)
            x = self.noise_scheduler.update(x, eps, index)
        pred = self.noise_scheduler.trajectory(x)
        return {"action": torch.from_numpy(pred[:, self.noise_scheduler.action_slice]).to(self.device)}


def run(out, precision):
    models = ROOT / "artifacts/can-onnx"
    engine_dir = models / f"trt-{precision}"
    engine_hashes = {}
    for name in ("vision_encoder", "noise_pred_net"):
        digest = sha256()
        with (engine_dir / f"{name}.engine").open("rb") as f:
            for chunk in iter(lambda: f.read(8 * 1024**2), b""):
                digest.update(chunk)
        engine_hashes[name] = digest.hexdigest()
    cfg = OmegaConf.load(ROOT / "data/can/config.yaml")
    meta = json.loads((models / "runtime_meta.json").read_text())
    with h5py.File(ROOT / "calibration/can-ddim10/golden.h5", "r") as h5:
        runtime = DdimRuntime(meta, h5)
    torch.backends.cudnn.allow_tf32 = False
    torch.backends.cuda.matmul.allow_tf32 = False
    torch.use_deterministic_algorithms(True)
    warmup = WARMUP
    with TrtBackend(engine_dir) as engines:
        policy = TrtCanPolicy(engines, runtime)
        for seed in range(FIRST_SEED, FIRST_SEED + 50):
            path = out / f"seed-{seed}"
            if finished(path, seed, policy.scheduler_name, policy.num_inference_steps):
                record = json.loads((path / "result.json").read_text())
                if (
                    record.get("engine_sha256") != engine_hashes
                    or record.get("backend") != f"trt-{precision}"
                ):
                    raise ValueError(f"Existing episode uses different engines: {path}")
                continue
            random.seed(seed)
            np.random.seed(seed)
            torch.manual_seed(seed)
            print(f"Starting {precision} seed {seed}", flush=True)
            with TemporaryDirectory(dir=out, prefix=".episode-") as temporary:
                stage = Path(temporary) / "result"
                stage.mkdir()
                env = make_env(cfg.shape_meta.obs)
                try:
                    result = rollout(env, policy, cfg, seed, stage, measure=True, warmup=warmup)
                finally:
                    env.env.close()
                if len(policy.noise_draws) != result["chunks"] or result["chunks"] != 50:
                    raise ValueError("Noise trace does not cover the 50 measured calls")
                noise_digest = sha256()
                for noise in policy.noise_draws:
                    noise_digest.update(noise.tobytes("C"))
                result.update(
                    backend=f"trt-{precision}",
                    engine_sha256=engine_hashes,
                    noise_draws=len(policy.noise_draws),
                    noise_sequence_sha256=noise_digest.hexdigest(),
                    warmup_predictions=warmup,
                    checkpoint_sha256=CHECKPOINT_SHA256,
                    policy_dtype="torch.float32",
                    latency_unit="ms",
                    latency_scope="synchronized predict_action, GPU inputs and outputs, batch=1",
                )
                (stage / "result.json").write_text(json.dumps(result, indent=2) + "\n")
                stage.rename(path)
            print(
                f"Finished {precision} seed {seed}, success={result['success']}, "
                f"first_success={result['first_success_step']}, final_success={result['final_success']}",
                flush=True,
            )
            warmup = 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--precision", choices=("fp32", "fp16"), required=True)
    parser.add_argument("--output-dir", type=Path)
    args = parser.parse_args()
    out = args.output_dir or ROOT / "results" / f"can-trt-{args.precision}-ddim10"
    out.mkdir(parents=True, exist_ok=True)
    lock = os.open(out, os.O_RDONLY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run(out, args.precision)
    finally:
        os.close(lock)


if __name__ == "__main__":
    main()

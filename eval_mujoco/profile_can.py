"""Capture one warmed-up, annotated B=1 FP32 DDIM-10 policy call with Nsight Systems."""

from contextlib import ExitStack
from functools import wraps
from unittest.mock import patch

from run_can import ROOT, make_env, observation_batch, prepare_policy
import numpy as np
import torch


def annotate(stack, obj, method, label):
    original = getattr(obj, method)

    @wraps(original)
    def measured(*args, **kwargs):
        with torch.cuda.nvtx.range(label):
            return original(*args, **kwargs)

    stack.enter_context(patch.object(obj, method, measured))


def main():
    seed = 4300000
    path = ROOT / "data/can/ema_model.pt"
    policy, cfg = prepare_policy(path, seed, scheduler="ddim", steps=10)
    env = make_env(cfg.shape_meta.obs)
    try:
        np.random.seed(seed)
        obs = env.reset()
        inputs = observation_batch([obs] * cfg.n_obs_steps, cfg.shape_meta.obs, policy.device)
    finally:
        env.env.close()

    with torch.inference_mode():
        for _ in range(3):
            policy.predict_action(inputs)
        torch.cuda.synchronize()
        torch.manual_seed(seed)
        with ExitStack() as stack:
            annotate(stack, policy.obs_encoder, "forward", "vision_encoder")
            annotate(stack, policy, "conditional_sample", "ddim_sampling")
            annotate(stack, policy.model, "forward", "noise_unet")
            annotate(stack, policy.noise_scheduler, "step", "ddim_update")
            with torch.cuda.profiler.profile(), torch.cuda.nvtx.range("predict_action"):
                action = policy.predict_action(inputs)["action"]
                torch.cuda.synchronize()
        if tuple(action.shape) != (1, 8, 10) or not torch.isfinite(action).all().item():
            raise ValueError("Invalid action from profiled DDIM call")
    reference = ROOT / f"results/can-ddim10/seed-{seed}/actions.npz"
    with np.load(reference) as trace:
        np.testing.assert_allclose(action[0].cpu().numpy(), trace["policy_chunks"][0], atol=1e-5, rtol=1e-5)
    print("Captured one FP32 DDIM-10 predict_action matching the first baseline chunk.")


if __name__ == "__main__":
    main()

"""Select activation ranges on the prepacked calibration rows by L2 reconstruction error."""

from contextlib import ExitStack
import hashlib
import json
from pathlib import Path
import sys
import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "eval_mujoco"))
from can_policy import load_policy


def main():
    base = ROOT / "artifacts/can-stage4/calibration"
    ranges = json.loads((base / "ranges.json").read_text())
    candidates = ("max_abs", "p99999_abs", "p9999_abs")
    data = np.load(base / "unet_inputs.npz")
    assert set(data["seed"]) == set(ranges["split"]["calibration_seeds"])
    assert set(data["timestep"]) == set(range(0, 100, 10)) and len(data["seed"]) == 3200
    torch.set_num_threads(2)
    torch.backends.cudnn.allow_tf32 = False
    torch.backends.cuda.matmul.allow_tf32 = False
    policy, _ = load_policy(ROOT / "data/can/ema_model.pt", device="cuda")
    model = policy.model.eval()
    totals, counts = {}, {}
    with torch.inference_mode(), ExitStack() as stack:
        for name, item in ranges["layers"].items():
            module = model.get_submodule(item["module"])
            scales = [np.float16(max(item[k] / 127, np.finfo(np.float16).tiny)).item() for k in candidates]
            totals[name] = torch.zeros(len(scales), dtype=torch.float64, device="cuda")
            counts[name] = 0

            def hook(layer, inputs, name=name, scales=scales):
                value = inputs[0].detach().half().float()
                counts[name] += value.numel()
                for i, scale in enumerate(scales):
                    q = torch.round(value / scale).clamp(-128, 127)
                    error = (q * scale).half().float() - value
                    totals[name][i] += error.square().sum(dtype=torch.float64)

            stack.enter_context(module.register_forward_pre_hook(hook))
        arrays = [torch.from_numpy(data[k]).cuda() for k in ("sample", "timestep", "global_cond")]
        for x, t, c in zip(*(torch.split(a, 16) for a in arrays)):
            model(x, t, global_cond=c)
    chosen = {}
    for name, item in ranges["layers"].items():
        mse = (totals[name] / counts[name]).cpu().numpy()
        assert np.isfinite(mse).all() and counts[name] == item["scalar_count"]
        choice = candidates[int(np.argmin(mse))]
        chosen[name] = dict(
            scalar_count=counts[name],
            mse=dict(zip(candidates, mse.tolist())),
            choice=choice,
            selected_abs=item[choice],
        )
    result = dict(
        criterion="Mean squared error of Q/DQ(round-to-even, INT8 symmetric) on FP16-cast real activations, independent per layer. Minimum across max/p99.999/p99.99, ties favor less clipping.",
        ranges_sha256=hashlib.sha256((base / "ranges.json").read_bytes()).hexdigest(),
        input_sha256=hashlib.sha256((base / "unet_inputs.npz").read_bytes()).hexdigest(),
        layer_ranges=chosen,
        calibration_seeds=ranges["split"]["calibration_seeds"],
        examples=len(data["seed"]),
    )
    (base / "activation_mse.json").write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()

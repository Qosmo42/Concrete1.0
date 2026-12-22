"""Expand only the shared mixed-precision vision shard for vLLM's BF16 encoder."""

import hashlib
import sys
from pathlib import Path

import torch
from safetensors.torch import safe_open, save_file

if not __debug__:
    raise RuntimeError("Vision conversion requires enabled integrity checks")
root = Path("/output")
name = "model-00005-of-00005.safetensors"
file = Path("/model") / name


with file.open("rb") as stream:
    assert hashlib.file_digest(stream, "sha256").hexdigest() == sys.argv[1]
torch.set_num_threads(8)
lut = torch.tensor([0, 0.5, 1, 1.5, 2, 3, 4, 6, -0.0, -0.5, -1, -1.5, -2, -3, -4, -6])
byte = torch.arange(256)
pair = torch.stack((lut[byte & 15], lut[byte >> 4]), dim=1)
expanded = {}
with safe_open(file, framework="pt", device="cpu") as f:
    for k in sorted(f.keys()):
        assert k.startswith("model.vision")
        if "weight_scale" in k:
            continue
        w = f.get_tensor(k)
        if w.dtype == torch.uint8:
            scales = (
                f.get_tensor(k + "_scale").float()
                * f.get_tensor(k + "_scale_2").float()
            )
            w = (pair[w.long()].reshape(*scales.shape, 16) * scales[..., None]).flatten(
                1
            )
        elif w.dtype == torch.float8_e4m3fn:
            exp = f.get_tensor(k + "_scale_inv").int()
            assert exp.max() < 255
            w = (
                w.float().reshape(*exp.shape, 32)
                * torch.exp2((exp - 127).float())[..., None]
            ).flatten(1)
        else:
            assert w.dtype == torch.bfloat16
        assert torch.isfinite(w).all(), k
        expanded[k] = w.bfloat16()
assert len(expanded) == 809
dest = root / name
save_file(expanded, str(dest) + ".part", metadata={"format": "pt"})
Path(str(dest) + ".part").replace(dest)
print(len(expanded), dest.stat().st_size)

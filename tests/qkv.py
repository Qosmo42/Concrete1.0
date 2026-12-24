# SPDX-License-Identifier: AGPL-3.0-only
"""Verify pointer generation on SM120 without loading a checkpoint."""

from pathlib import Path
from types import SimpleNamespace
import sys
import torch

root = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(root / ".work/src"), str(root / "scripts")]
from exllamav3.modules.multilinear import SlicedMultiLinear
import glimmer_qkv

if torch.cuda.device_count() != 1 or torch.cuda.get_device_capability() != (12, 0):
    raise SystemExit("This test requires one visible SM120 GPU.")
original = SlicedMultiLinear.c_ptrs
glimmer_qkv.enable()
assert original is not SlicedMultiLinear.c_ptrs
for n in (3, 4):
    for length in (3, 17, 255, 256):
        targets = [k % n for k in range(length)]
        offsets = [(k * 13) % 128 for k in range(length)]
        test = SimpleNamespace(
            num_src=n,
            num_slices=length,
            ptrs_trellis=torch.empty(length, dtype=torch.long, device="cuda"),
            slice_targets=targets,
            slice_offsets=offsets,
            device="cuda",
            linears=[SimpleNamespace(out_features=128) for _ in range(n)],
        )
        with torch.cuda.stream(torch.cuda.Stream()):
            for _ in range(10):
                outputs = [
                    torch.empty((2, 128), dtype=torch.float16, device="cuda") for _ in range(n)
                ]
                result = SlicedMultiLinear.c_ptrs(test, outputs)
                assert hasattr(test, "_glimmer_qkv")
                assert torch.equal(result, original(test, outputs))
print("PASS 80 CUDA pointer table comparisons, including the maximum slice count")

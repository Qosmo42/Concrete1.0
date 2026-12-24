# SPDX-License-Identifier: AGPL-3.0-only
"""Single-GPU half-precision Q/K/V projection for Muse Glimmer. In-process, no installed package edits."""

import ctypes as C
import hashlib
import os
from pathlib import Path


def enable():
    import torch
    import exllamav3.modules.multilinear as ml

    lib = (
        Path(__file__).resolve().parents[1]
        / "native"
        / ("glimmer_qkv.dll" if os.name == "nt" else "glimmer_qkv.so")
    )

    def sha(path):
        return hashlib.sha256(path.read_bytes()).hexdigest()

    if (
        torch.cuda.device_count() != 1
        or torch.cuda.get_device_capability() != (12, 0)
        or hashlib.sha256(Path(ml.__file__).read_bytes().replace(b"\r\n", b"\n")).hexdigest()
        != "d26dd4ee24684909147b077dd7560cf3d7a1e23c0acea2a86954371e109905bf"
        or not lib.is_file()
        or not lib.with_suffix(".sha256").is_file()
        or sha(lib) != lib.with_suffix(".sha256").read_text("ascii").strip()
    ):
        print("Glimmer GPU or build changed, using original ExLlama pointer tables.", flush=True)
        return
    make = C.CDLL(str(lib)).qkv
    make.argtypes = [C.c_uint64, C.c_void_p, C.c_void_p, C.c_int] + [C.c_uint64] * 4
    make.restype = C.c_int
    original = ml.SlicedMultiLinear.c_ptrs
    checked = 0

    def build(self, outputs):
        nonlocal checked
        if (
            self.num_src != len(outputs)
            or self.num_src not in (3, 4)
            or not 0 < self.num_slices <= 256
            or self.ptrs_trellis.numel() != self.num_slices
            or self.ptrs_trellis.dtype != torch.int64
        ):
            return original(self, outputs)
        dev = self.ptrs_trellis.device
        if dev.type != "cuda" or any(
            t.dtype != torch.float16
            or t.device != dev
            or not t.is_contiguous()
            or t.shape[-1] != linear.out_features
            for t, linear in zip(outputs, self.linears)
        ):
            return original(self, outputs)
        stream = torch.cuda.current_stream(dev).cuda_stream
        state = getattr(self, "_glimmer_qkv", None)
        if state is None:
            targets = tuple(self.slice_targets)
            offsets = tuple(2 * v for v in self.slice_offsets)
            if (
                len(targets) != self.num_slices
                or len(offsets) != len(targets)
                or any(
                    t < 0 or t >= len(outputs) or off < 0 or off >= 2 * self.linears[t].out_features
                    for t, off in zip(targets, offsets)
                )
            ):
                return original(self, outputs)
            meta = torch.tensor([targets, offsets], device=dev, dtype=torch.int32)
            self._glimmer_qkv = state = (stream, meta)
        active, meta = state
        if stream != active:
            return original(self, outputs)
        # Fresh table each call. Both the producer and the original GEMM run on the same stream.
        bases = tuple(t.data_ptr() for t in outputs) + (0,) * (4 - len(outputs))
        result = torch.empty_like(self.ptrs_trellis)
        status = make(stream, result.data_ptr(), meta.data_ptr(), self.num_slices, *bases)
        if status:
            raise RuntimeError("Glimmer CUDA pointer launch status " + str(status))
        if checked < 64:
            if not torch.equal(original(self, outputs), result):
                raise RuntimeError("Glimmer pointer check failed")
            checked += 1
            if checked == 64:
                print("Glimmer CUDA QKV tables verified against ExLlama.", flush=True)
        return result

    ml.SlicedMultiLinear.c_ptrs = build
    print("Glimmer native QKV enabled on SM 120.", flush=True)

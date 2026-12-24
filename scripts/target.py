# SPDX-License-Identifier: AGPL-3.0-only
"""Muse native target, single-device inference. No installed modules modified."""

import pathlib
import sys
import os
import torch
from exllamav3.architecture.muse_glimmer import MuseGlimmerTextModel
from exllamav3.modules.linear import runtime_lora_epoch
from exllamav3.modules.transformer import TransformerBlock
from exllamav3.modules.sliding_attn import SlidingAttention
from exllamav3.modules.attn import Attention
from exllamav3.util.tensor import get_for_device
from exllamav3.ext import exllamav3_ext as ext

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "native"))
import glimmer_loop as native


class Unsupported(Exception):
    pass


def require(ok, why):
    if not ok:
        raise Unsupported(why)


def plan_for(m, p, n, mode):
    group = p["recurrent_states"]
    rs = group[0]
    device = torch.device("cuda:0")
    desc = []
    first = None
    for idx, (block, instance, _) in enumerate(m.fwd_modules[2:-2]):
        require(
            type(block) is TransformerBlock
            and not instance
            and block.layer_idx == idx
            and block.device == device,
            "unexpected block layout",
        )
        a = block.attn
        mlp = block.mlp
        require(
            type(a) in (Attention, SlidingAttention)
            and not a.tp_reduce
            and not mlp.tp_reduce
            and not any("forward" in z.__dict__ for z in (block, a, mlp)),
            "custom forward or sharding",
        )
        require(
            not any(
                z is not None
                for z in (
                    block.attn_hc,
                    block.mlp_hc,
                    block.layer_scalar_f,
                    block.mlp_resid_scalar,
                    block.attn_resid_scalar,
                    block.alt_mlp_hc,
                    block.alt_mlp_norm,
                )
            ),
            "unsupported residual",
        )
        require(
            mlp.num_slices == 1
            and mlp.bc is not None
            and mlp.interm_div == 1
            and mlp._lora_bc
            and a._lora_bc
            and a.out_dtype == mlp.out_dtype == torch.float32,
            "missing fast MLP",
        )
        norms = (block.attn_norm, block.attn_post_norm, block.mlp_norm, block.mlp_post_norm)
        require(
            all(
                z.constant_bias == z.constant_scale == 1
                and z.groups == 1
                and not z.span_heads
                and not z.skip_mm_embeddings
                and z.weight.dtype == torch.bfloat16
                and z.weight.numel() == 6656
                for z in norms
            ),
            "unexpected norm format",
        )
        swa = type(a) is SlidingAttention
        if swa:
            rsl = rs.cache.get_recurrent_layer((idx, 0))
            bc = a.bc_attn.get(id(rsl))
            require(
                bc
                and bc.o_dtype == torch.float32
                and bc.slot_widths.get((1, n, 0)) == (None, True)
                and not bc.qsa
                and not bc.kv_conv
                and bc.hot is None,
                "unknown SWA graph " + str(getattr(bc, "o_dtype", None)),
            )
            if first is None:
                first = (a, rsl)
            require(
                a.kv_state_size == first[0].kv_state_size
                and a.sliding_window == first[0].sliding_window,
                "unequal rings",
            )
            fn = bc.bc.run
        else:
            fn = a.forward
        taps = p["export_state_layers"]
        desc.append((fn, mlp.bc.run_bszN, swa, idx in taps or (idx, 0) in taps, *norms))
    require(first and len(desc) == 52, "not Glimmer 30B")
    tmp = torch.empty((1, n, 6656), dtype=torch.half, device=device)
    scratch = torch.empty_like(tmp, dtype=torch.float)
    plan = native.Plan(desc, tmp, scratch, ext.rms_norm, mode != "reference")
    if mode != "reference":
        # Deterministic isolated fixture with its own RNG; never advance a user's sampling state.
        rng = torch.Generator(device=device).manual_seed(35891)
        mismatch = False
        for power in (0.0001, 0.01, 0.25, 1.0, 10.0, 90.0):
            scratch.normal_(generator=rng).mul_(power)
            carry = torch.randn(scratch.shape, device=device, generator=rng)
            expected = carry.clone()
            desc[0][5].forward(scratch, {}, residual=expected)
            ref = desc[0][6].forward(expected, {}, out_dtype=torch.half)
            plan.fixture(carry)
            if not torch.equal(expected, carry) or not torch.equal(ref, tmp):
                print(
                    "NATIVE norm mismatch",
                    power,
                    (expected != carry).sum().item(),
                    (ref != tmp).sum().item(),
                    flush=True,
                )
                mismatch = True
                break
        if mismatch:
            if mode == "fused":
                raise RuntimeError("Fused kernel mismatch")
            plan = native.Plan(desc, tmp, scratch, ext.rms_norm, False)
            mode = "reference"
        else:
            mode = "fused"
    print(
        "NATIVE plan",
        mode,
        n,
        "rows",
        sum(z[2] for z in desc),
        "SWA",
        sum(z[3] for z in desc),
        "taps",
        flush=True,
    )
    return plan, first


def install(args):
    cls = MuseGlimmerTextModel
    original = cls.run_section
    mode = getattr(args, "norm", os.environ.get("GLIM_NORM", "auto"))
    require(
        torch.cuda.device_count() == 1 and torch.cuda.get_device_capability() == (12, 0),
        "This build targets one SM120 GPU",
    )
    print("NATIVE", native.__file__, "target enabled", mode, flush=True)

    def run(self, x, p, a, b, prefill):
        if (
            prefill
            or a != 0
            or b != 56
            or b != len(self.fwd_modules)
            or x.shape != (1, args.draft + 1)
            or not p.get("export_state_layers")
            or p.get("export_state_norm_keys")
            or p.get("attn_mode") != "flash_attn"
            or p.get("non_causal_spans") is not None
            or not p.get("causal", True)
            or p.get("inv_freq") is not None
            or p.get("backend") is not None
            or p.get("capture") is not None
            or p.get("capture_sens") is not None
            or p.get("q_mlp_slice") is not None
            or p.get("resid_pending") is not None
            or not p.get("recurrent_states")
        ):
            return original(self, x, p, a, b, prefill)
        rs = p["recurrent_states"][0]
        if rs.exported or len(p["recurrent_states"]) != 1 or rs.position < rs.window_beg:
            return original(self, x, p, a, b, prefill)
        n = x.shape[1]
        key = (
            id(self.fwd_modules),
            id(p.get("cache")),
            id(rs.cache),
            n,
            runtime_lora_epoch(),
            p.get("use_lora", True),
            frozenset(p["export_state_layers"]),
            torch.cuda.current_stream().cuda_stream,
        )
        if key != getattr(self, "_native_key", None):
            # Configure graphs on the wheel's normal path, then bind this cache and stream.
            y = original(self, x, p, a, b, prefill)
            try:
                self._native_plan = plan_for(self, p, n, mode)
            except Unsupported as exc:
                print("NATIVE fallback", exc, flush=True)
                self._native_plan = None
            self._native_key = key
            return y
        pair = self._native_plan
        if pair is None:
            return original(self, x, p, a, b, prefill)
        plan, (swa, rsl) = pair
        if rs.position - rs.window_beg + n > swa.kv_state_size:
            # The upstream shift copies each individual ring before updating its base.
            return original(self, x, p, a, b, prefill)
        residual = original(self, x, p, 0, 2, False)
        bt, lens = swa._decode_state_prep([rs], *rsl.get_state_tensors(), n, p)
        positions = get_for_device(p, "positions", swa.device, None)
        ids = get_for_device(p, "position_ids", swa.device, None)
        p["residual"] = residual
        p["layer_instance"] = 0
        exports = p.setdefault("export_states", [])
        plan.run(
            residual,
            p,
            lens,
            bt,
            p.get("position", 0),
            positions,
            ids,
            None,
            p.get("use_lora", True),
            exports,
        )
        count = plan.count()
        if count in (1, 32, 256) or count % 1024 == 0:
            print("NATIVE target rounds", count, flush=True)
        return original(self, residual, p, b - 2, b, False)

    cls.run_section = run
    old_unload = cls.unload

    def unload(self):
        self._native_plan = None
        self._native_key = None
        return old_unload(self)

    cls.unload = unload

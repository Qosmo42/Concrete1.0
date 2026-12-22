#!/usr/bin/env python3
"""Unit tests for AllINT4 Kit v2.2 modules:
  - zero_magic_slicing.py (Theorem 1 tau*(K), H_128, Slice-Major INT4, FP64 0-bit phase transition)
  - orthfisher_e8m0_adamw.py (0-float-bit E8M0 states + 2-step Newton-Schulz orthogonalization)
  - ucmc_omega_v2.py (strictly causal zero-RMSNorm/RoPE/SwiGLU pure-INT4 architecture)
"""

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "allint4" / "core"))

import torch

from orthfisher_e8m0_adamw import OrthFisherE8M0SRAdamW, newton_schulz_orthogonalize
from ucmc_omega_v2 import UCMCOmegaV2LM, verify_strict_causal_prefix_invariance
from zero_magic_slicing import (
    SliceMajorINT4Tensor,
    ZeroMagicDynamicINT4Linear,
    exact_multislice_int64_matmul,
    tau_star,
)


class TestV22Breakthroughs(unittest.TestCase):
    def test_zero_magic_tau_star_and_slicing(self):
        self.assertAlmostEqual(tau_star(640), 0.01634, delta=2e-4)
        self.assertAlmostEqual(tau_star(2560), 0.01801, delta=2e-4)
        torch.manual_seed(0)
        w = torch.randn(128, 256)
        w[:, 0] *= 15.0
        plain = SliceMajorINT4Tensor.encode(w, max_slices=1, use_h128=False)
        rot = SliceMajorINT4Tensor.encode(w, max_slices=1, use_h128=True)
        self.assertLess(rot.residual_rel_l2, plain.residual_rel_l2 * 0.75)

        auto = SliceMajorINT4Tensor.encode(w, tau=None, max_slices=4, use_h128=True)
        self.assertEqual(auto.num_slices, 2)
        self.assertLessEqual(auto.residual_rel_l2, auto.tau_used)
        self.assertEqual(auto.drop_top_slice_inplace(), 1)

    def test_exact_phase_transition_zero_fp64_bit_errors(self):
        torch.manual_seed(1)
        x = (torch.randint(-48, 48, (32, 128), dtype=torch.float32) / 16.0).to(torch.bfloat16)
        w = (torch.randint(-48, 48, (32, 128), dtype=torch.float32) / 16.0).to(torch.bfloat16)
        out, bit_errs = exact_multislice_int64_matmul(x, w)
        self.assertEqual(bit_errs, 0)
        self.assertEqual((out - torch.matmul(x.double(), w.double().t())).abs().max().item(), 0.0)

    def test_orthfisher_e8m0_zero_float_state_and_norm_preservation(self):
        torch.manual_seed(2)
        m2d = torch.randn(32, 64)
        o2d = newton_schulz_orthogonalize(m2d, steps=2)
        self.assertAlmostEqual(
            torch.linalg.norm(o2d).item() / torch.linalg.norm(m2d).item(), 1.0, delta=1e-5
        )
        lin = ZeroMagicDynamicINT4Linear(128, 64, use_h128=True)
        opt = OrthFisherE8M0SRAdamW(lin.parameters(), lr=1e-3, use_orth=True)
        x = torch.randn(8, 128)
        y = lin(x).pow(2).mean()
        y.backward()
        opt.step()
        self.assertEqual(opt.count_float_state_tensors(), 0)
        self.assertEqual(lin.last_num_slices, 2)

    def test_ucmc_omega_v2_causal_and_extrapolation(self):
        torch.manual_seed(3)
        model = UCMCOmegaV2LM(vocab_size=128, d_model=128, n_heads=4, d_ff=256, num_layers=2, use_int4=True)
        self.assertEqual(verify_strict_causal_prefix_invariance(model, seqlen=32, prefix_len=16), 0.0)
        opt = OrthFisherE8M0SRAdamW(model.parameters(), lr=3e-3)
        toks = torch.randint(0, 128, (2, 24))
        _, l0 = model(toks, labels=toks)
        l0.backward()
        opt.step()
        opt.zero_grad()
        _, l1 = model(toks, labels=toks)
        self.assertTrue(torch.isfinite(l1).item())
        self.assertLess(l1.item(), l0.item())
        with torch.no_grad():
            _, l_long = model(torch.randint(0, 128, (1, 96)), labels=torch.randint(0, 128, (1, 96)))
        self.assertTrue(torch.isfinite(l_long).item())


if __name__ == "__main__":
    unittest.main()

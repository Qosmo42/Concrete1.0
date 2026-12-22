#!/usr/bin/env python3
"""Unit tests and adversarial regression suite for the standalone allint4_hpc module."""
from __future__ import annotations
import sys, pathlib
_HPC_DIR = str(pathlib.Path(__file__).resolve().parents[1] / "allint4" / "hpc")
if _HPC_DIR not in sys.path: sys.path.insert(0, _HPC_DIR)

import math
import sys
import unittest
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
if (ROOT.parent / "modules").is_dir():
    sys.path.insert(0, str(ROOT.parent / "modules"))

import allint4_hpc as hpc

try:
    import numpy as np
except ImportError:
    np = None  # type: ignore


class TestAllInt4HPC(unittest.TestCase):
    def test_01_builtin_self_test(self):
        res = hpc.self_test()
        self.assertEqual(res["status"], "PASS", f"self_test failed: {res}")

    def test_02_hardware_probe_and_overflow_domain(self):
        prof = hpc.probe_hardware("numpy" if np is not None else "python")
        self.assertTrue(prof.native_fp64_is_real)
        self.assertFalse(prof.silent_fp32_downcast)
        self.assertEqual(hpc.max_safe_k_int32(4), (2 ** 31 - 1) // 64)
        self.assertEqual(hpc.max_safe_k_int32(6), (2 ** 31 - 1) // 1024)
        self.assertEqual(hpc.max_safe_k_int32(7), (2 ** 31 - 1) // 4096)
        # Worked example: K=4096, S=16, b=4 -> M_diag=2^22, w=23, G=10
        self.assertEqual(hpc.max_diags_per_int64_limb(4096, 16, 4), 10)
        # Domain precondition w <= 61 must reject b=7, S=1, K=2^51 (M_diag=2^63, w=64)
        with self.assertRaises(OverflowError):
            hpc.max_diags_per_int64_limb(1 << 51, 1, 7)

    @unittest.skipIf(np is None, "NumPy not installed")
    def test_03_double_double_int64_lossless_roundtrip(self):
        vals = np.array([0, 1, -1, (1 << 62) - 123456789, -(1 << 62) + 987654321, (1 << 53) + 17], dtype=np.int64)
        dd = hpc.DoubleDouble.from_int64(vals)
        for v, hi, lo in zip(vals.tolist(), dd.hi.tolist(), dd.lo.tolist()):
            self.assertEqual(Fraction(hi) + Fraction(lo), Fraction(v))

    @unittest.skipIf(np is None, "NumPy not installed")
    def test_04_adversarial_midpoint_counterexample_and_certification(self):
        """
        Regression test for the exact triangular rounding-midpoint counterexample:
        M=N=16, K=512, b=7, S=12, A_ik = 1 + 2^-42, B_jk = 1 + 2^-11 + 2^-42.
        Uncertified triangular S=12 drops slice pair (6,6) -> 100% 1-ULP error.
        Certified midpoint-guard + rational fallback achieves 0/256 errors!
        """
        eng = hpc.AllInt4Engine(device="numpy")
        A = np.full((16, 512), 1.0 + 2.0 ** -42, dtype=np.float64)
        B = np.full((16, 512), 1.0 + 2.0 ** -11 + 2.0 ** -42, dtype=np.float64)
        exact_val = float(
            Fraction(512)
            * (1 + Fraction(1, 2 ** 42))
            * (1 + Fraction(1, 2 ** 11) + Fraction(1, 2 ** 42))
        )
        self.assertEqual(exact_val.hex(), "0x1.0020000000801p+9")

        C_uncert = eng.matmul(A, B, n_slices=12, bits=7, rule="lt", certified_exact=False)
        self.assertEqual(C_uncert[0, 0].hex(), "0x1.0020000000800p+9")
        self.assertEqual(hpc.ieee754_bit_mismatches(C_uncert, np.full((16, 16), exact_val)), 256)

        C_cert, st = eng.matmul(A, B, n_slices=12, bits=7, rule="lt", certified_exact=True, return_stats=True)
        self.assertEqual(st["ambiguous_fallback_count"], 256)
        self.assertEqual(hpc.ieee754_bit_mismatches(C_cert, np.full((16, 16), exact_val)), 0)
        self.assertEqual(C_cert[0, 0].hex(), "0x1.0020000000801p+9")

    @unittest.skipIf(np is None, "NumPy not installed")
    def test_05_encoder_zero_rows_subnormals_extreme_spread_and_53bit_dot(self):
        X = np.array([
            [0.0, 0.0, 0.0],
            [2.0 ** 1023, 2.0 ** -1022, -1.0],
            [2.0 ** -1050, -2.0 ** -1055, 0.0],
            [1.0, 1.0 + 2.0 ** -52, -1.0 - 2.0 ** -51],
        ], dtype=np.float64)
        for b, S in [(4, 18), (6, 12), (7, 12)]:
            sl, sc, re, ex = hpc.encode_ieee754_i64_np(X, n_slices=S, bits=b)
            self.assertTrue(bool(ex[0]))
            self.assertFalse(bool(ex[1]))  # 2^1023 and 2^-1022 span >2000 bits -> truncated!
            self.assertTrue(bool(ex[3]))   # Normal O(1) row -> 0 quantization error!
            self.assertTrue(all(np.all(s[0] == 0) for s in sl))

        # Exact 53-bit significand separation in exact_int64_dot
        self.assertEqual(hpc.exact_int64_dot(np.array([1.0]), np.array([1.0])), 1.0)
        self.assertEqual(hpc.exact_int64_dot(np.array([1.0]), np.array([1.0 + 2.0 ** -52])), 1.0 + 2.0 ** -52)
        # Rational accuracy check on cancelling vector
        v1 = np.array([1.0, 2.0 ** -52, -1.0], dtype=np.float64)
        v2 = np.array([1.0, 1.0, 1.0], dtype=np.float64)
        self.assertEqual(hpc.exact_int64_dot(v1, v2), 2.0 ** -52)

    @unittest.skipIf(np is None, "NumPy not installed")
    def test_06_linear_ir_near_singular_balanced_matrix_and_dd106(self):
        """
        Verify balanced near-singular A = [[1, 1], [1, 1 + 2^-38]] (kappa ~ 1.1e12):
        FP32 inner LU cannot solve it (singular in FP32), whereas higher guard-precision
        inner LU + AllINT4 DD106 residual refinement solves it cleanly!
        """
        eng = hpc.AllInt4Engine(device="numpy")
        A = np.array([[1.0, 1.0], [1.0, 1.0 + 2.0 ** -38]], dtype=np.float64)
        x_true = np.array([1.25, -0.75], dtype=np.float64)
        b = A @ x_true
        res_fp32_lu = hpc.solve_linear_ir(A, b, engine=eng, equilibrate=True, use_fp32_inner_lu=True, s_out=15, bits=7)
        self.assertFalse(res_fp32_lu["converged"])

        res_guard_dd = hpc.solve_linear_ir(
            A, b, engine=eng, equilibrate=True, use_fp32_inner_lu=False,
            s_out=15, bits=7, residual_precision="dd106", tol=1e-24
        )
        self.assertTrue(res_guard_dd["converged"])
        self.assertLess(res_guard_dd["final_eq_rel_residual"], 1e-24)

    @unittest.skipIf(np is None, "NumPy not installed")
    def test_07_poisson_2d_flux_control_and_dd106(self):
        rng = np.random.default_rng(99)
        kf = np.ones((24, 24), dtype=np.float64)
        kf[8:16, 8:16] = 1e8
        rhs = rng.standard_normal((24, 24))
        res_fp32 = hpc.solve_poisson_2d_pcg(rhs, kappa_field=kf, tol=1e-14, max_iters=400, simulate_fp32_downcast=True)
        res_exp64 = hpc.solve_poisson_2d_pcg(rhs, kappa_field=kf, tol=1e-14, max_iters=400, precision="fp64", stencil_form="expanded")
        res_flux64 = hpc.solve_poisson_2d_pcg(rhs, kappa_field=kf, tol=1e-14, max_iters=400, precision="fp64", stencil_form="flux")
        res_dd106 = hpc.solve_poisson_2d_pcg(rhs, kappa_field=kf, tol=1e-14, max_iters=400, precision="dd106")
        self.assertFalse(res_fp32["converged"])
        self.assertLess(res_exp64["backward_error"], 1e-14)
        self.assertLess(res_flux64["backward_error"], 1e-14)
        self.assertTrue(res_dd106["converged"])
        self.assertLess(res_dd106["true_dd_rel_residual"], 1e-14)

    @unittest.skipIf(np is None, "NumPy not installed")
    def test_08_eigensolver_and_nbody_determinism(self):
        rng = np.random.default_rng(77)
        eng = hpc.AllInt4Engine(device="numpy")
        M = rng.standard_normal((24, 24))
        M = 0.5 * (M + M.T)
        res_e = hpc.eigsh_subspace(M, k=3, p_oversample=4, engine=eng, n_slices=11, bits=7, max_iters=100, tol=1e-13)
        self.assertTrue(res_e["converged"])
        self.assertLess(res_e["rel_residual"], 1e-12)
        self.assertLess(res_e["orthogonality_error"], 1e-14)

        pos = rng.standard_normal((16, 3))
        vel = 0.05 * rng.standard_normal((16, 3))
        mass = rng.uniform(0.5, 2.0, size=16)
        r1 = hpc.nbody_symplectic_integrate(pos, vel, mass, dt=1e-3, n_steps=15, integrator="yoshida4")
        perm = rng.permutation(16)
        inv_perm = np.argsort(perm)
        r2 = hpc.nbody_symplectic_integrate(pos[perm], vel[perm], mass[perm], dt=1e-3, n_steps=15, integrator="yoshida4")
        self.assertEqual(hpc.ieee754_bit_mismatches(r1["pos"], r2["pos"][inv_perm]), 0)
        self.assertEqual(hpc.ieee754_bit_mismatches(r1["vel"], r2["vel"][inv_perm]), 0)


if __name__ == "__main__":
    unittest.main()

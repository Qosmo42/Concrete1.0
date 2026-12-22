"""Unit tests for the 5 core open-source modules in allint4_kit v2.1."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
for _sub in ("allint4/systems", "allint4/hpc", "allint4/core", "hardware/rtl_int4_datapath"):
    sys.path.insert(0, str(ROOT / _sub))
sys.path.insert(0, str(ROOT))

import bitplane_pet_comm
import kv_carry_evict
import q32_deterministic
import super_fp64_ir
import testbench_fraction_diff


class TestCore5Tracks(unittest.TestCase):
    def test_01_kv_carry_evict(self):
        res = kv_carry_evict.self_test()
        self.assertEqual(res["status"], "PASS")
        self.assertEqual(res["bijection"]["bit_diffs"], 0)
        self.assertEqual(res["bijection"]["total_checks"], 458760)

    def test_02_bitplane_pet_comm(self):
        res = bitplane_pet_comm.self_test()
        self.assertEqual(res["status"], "PASS")
        self.assertEqual(res["gf256_mds_bit_errors"], 0)
        self.assertTrue(res["tail_floor_guard_pass"])
        self.assertEqual(res["dualq_surge"]["q0_switch_drops"], 0.0)

    def test_03_super_fp64_ir(self):
        res = super_fp64_ir.self_test()
        self.assertEqual(res["status"], "PASS")
        self.assertLess(res["gemm_s14_rel_err"], 1e-15)
        self.assertEqual(res["ir_solve"]["converged"], 1.0)
        self.assertLess(res["two_band_lo_rel_err"], 1e-14)

    def test_04_rtl_int4_datapath(self):
        res = testbench_fraction_diff.self_test()
        self.assertEqual(res["status"], "PASS")
        self.assertEqual(res["rtl_files"]["verilog_modules_verified"], 4)
        self.assertEqual(res["defcorr_65536_errs"], 0)
        self.assertEqual(res["composable_pe_2000_errs"], 0)
        self.assertEqual(res["q32_sh7_fraction_diff"]["mismatches"], 0)

    def test_05_q32_deterministic(self):
        res = q32_deterministic.self_test()
        self.assertEqual(res["status"], "PASS")
        self.assertEqual(res["radix16_codes"]["errors"], 0)
        self.assertEqual(res["zero_drift_audit"]["batch_ieee754_bit_diffs"], 0.0)
        self.assertEqual(res["zero_drift_audit"]["cache_ieee754_bit_diffs"], 0.0)


if __name__ == "__main__":
    unittest.main()

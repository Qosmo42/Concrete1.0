"""Comprehensive unit & live Apple Silicon hardware tests for ClobrLM v1.1.0 2T NVMe-Native Architecture."""
from __future__ import annotations

import hashlib
import os
from pathlib import Path
import platform
import tempfile
import unittest

import numpy as np

from clobr import (
    Clobr2TCartridgeBackbone,
    Clobr2THierarchySpec,
    ClobrLatentRecurrenceStem,
    ClobrProductKeyFactBank,
    ClobrReflexEngine,
    ClobrStickyPodBank,
    MAGIC_V5,
    MetalIORingEngine,
    PAGE_ALIGN,
    __maker__,
    __project__,
    __version__,
    benchmark_v11_2t_nvme_architecture,
    compute_sqnr_db,
    load_clbw_v5_via_dma,
    write_clbw_v5_raw_shard,
)


class TestClobrLMV110(unittest.TestCase):
    def test_v110_identity_and_2t_hierarchy_budget(self) -> None:
        self.assertEqual(__project__, "ClobrLM")
        self.assertEqual(__maker__, "Clobr")
        self.assertEqual(__version__, "1.2.0")

        spec = Clobr2THierarchySpec()
        self.assertGreaterEqual(spec.total_parameters, 2_000_000_000_000)
        plan_64 = spec.plan_for_host(64)
        plan_128 = spec.plan_for_host(128)
        self.assertEqual(plan_64["recommended_nvme_tb"], 2)
        self.assertLess(plan_64["total_nvme_footprint_gib"], 1000.0)
        self.assertLess(plan_64["pinned_reflex_plus_stem_gib"], 10.0)
        self.assertGreater(plan_128["resident_pod_equivalents"], plan_64["resident_pod_equivalents"])

    def test_mtlio_command_queue_ring_and_clbw_v5_roundtrip(self) -> None:
        rng = np.random.default_rng(20261220)
        w = rng.normal(0.0, 0.05, (256, 256)).astype(np.float32)
        seed = hashlib.sha256(b"clobrlm-v1.1-v5-test").digest()

        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "shard_v5.clbw"
            meta = write_clbw_v5_raw_shard(p, w, seed, lattice_gain=2.45, max_int_k=7)
            self.assertEqual(p.read_bytes()[:8], MAGIC_V5)
            self.assertEqual(meta["nvme_aligned_bytes"] % PAGE_ALIGN, 0)

            ring = MetalIORingEngine(slot_bytes=meta["nvme_aligned_bytes"], num_slots=4, try_mlock=True)
            try:
                if platform.system() == "Darwin" and ring.device_name not in ("posix-pread", "posix-pread-fallback"):
                    self.assertTrue(ring.hardware_mtlio)
                pg, _ = load_clbw_v5_via_dma(ring, p, verify_merkle=True)
                self.assertGreater(compute_sqnr_db(w, pg.reconstruct_full_weights_np()), 17.5)

                # Verify tamper detection on Merkle seal
                corrupted = bytearray(p.read_bytes())
                corrupted[128] ^= 0xFF
                bad_p = Path(td) / "bad_v5.clbw"
                bad_p.write_bytes(bytes(corrupted))
                with self.assertRaises(ValueError):
                    load_clbw_v5_via_dma(ring, bad_p, verify_merkle=True)
            finally:
                ring.close()

            # Also verify clean POSIX pread fallback path
            old_env = os.environ.get("CLOBR_FORCE_POSIX_IO")
            os.environ["CLOBR_FORCE_POSIX_IO"] = "1"
            try:
                fb_ring = MetalIORingEngine(slot_bytes=meta["nvme_aligned_bytes"], num_slots=2, try_mlock=False)
                try:
                    self.assertFalse(fb_ring.hardware_mtlio)
                    pg_fb, _ = load_clbw_v5_via_dma(fb_ring, p, verify_merkle=True)
                    np.testing.assert_allclose(pg_fb.reconstruct_full_weights_np(), pg.reconstruct_full_weights_np(), atol=1e-5)
                finally:
                    fb_ring.close()
            finally:
                if old_env is None:
                    os.environ.pop("CLOBR_FORCE_POSIX_IO", None)
                else:
                    os.environ["CLOBR_FORCE_POSIX_IO"] = old_env

    def test_sticky_pod_cache_hit_rate_and_surgical_cow_self_heal(self) -> None:
        rng = np.random.default_rng(42)
        with tempfile.TemporaryDirectory() as td:
            bank = ClobrStickyPodBank(
                Path(td) / "pods",
                d_model=64,
                d_expert=64,
                n_pods=6,
                experts_per_pod=3,
                active_pods_per_step=2,
                top_k_micro_experts=2,
                max_resident_pods=3,
                stickiness_bonus=1.5,
            )
            try:
                topic_vec = rng.normal(0.0, 1.0, (1, 64)).astype(np.float32)
                for _ in range(30):
                    x_turn = topic_vec + rng.normal(0.0, 0.06, (4, 64)).astype(np.float32)
                    y_turn = bank.forward(x_turn)
                    self.assertEqual(y_turn.shape, (4, 64))
                self.assertGreaterEqual(bank.pod_cache_hit_rate(), 0.90)

                # Verify surgical Copy-on-Write self-heal mutates target pod/expert without touching sibling pods
                untouched_pod = 5 if 5 not in bank._active_pod_set else 0
                untouched_path = bank.pod_dir / f"pod_{untouched_pod:03d}" / "E000_down.clbw"
                untouched_bytes_before = untouched_path.read_bytes()

                target_pod = 1 if untouched_pod != 1 else 2
                xv = rng.normal(0.0, 0.5, (4, 64)).astype(np.float32)
                dy = rng.normal(0.0, 0.25, (4, 64)).astype(np.float32)
                heal_rep = bank.surgical_cow_self_heal(target_pod, 0, xv, dy, rank=4)
                self.assertTrue(heal_rep["ok"])
                self.assertNotEqual(heal_rep["old_merkle"], heal_rep["new_merkle"])
                self.assertEqual(untouched_path.read_bytes(), untouched_bytes_before)
            finally:
                bank.close()

    def test_product_key_fact_bank_sublinear_dma_retrieval(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            pkm = ClobrProductKeyFactBank(Path(td) / "facts.slab", d_model=64, grid_size=32, top_k_facts=4)
            try:
                planted = np.linspace(1.0, 4.0, 64, dtype=np.float32)
                target_slot = pkm.write_fact_slot(7, 19, planted)
                # Build query aligned strongly with sub-keys (7, 19)
                q = np.concatenate([pkm.keys_c1[7] * 40.0, pkm.keys_c2[19] * 40.0])[None, :]
                out, top_slots = pkm.query(q, sub_beam=6)
                self.assertEqual(top_slots[0], target_slot)
                np.testing.assert_allclose(out[0], planted, atol=5e-2, rtol=5e-2)
                self.assertLessEqual(pkm.stats["nvme_pages_fetched"], 4)
            finally:
                pkm.close()

    def test_reflex_lossless_speculative_burst_and_latent_recurrence(self) -> None:
        stem = ClobrLatentRecurrenceStem(d_model=64, max_recurrence_loops=4, halt_threshold=0.99)
        y_rec, loops = stem.forward(np.ones((2, 64), dtype=np.float32))
        self.assertEqual(y_rec.shape, (2, 64))
        self.assertEqual(loops, 4)

        with tempfile.TemporaryDirectory() as td:
            rep = benchmark_v11_2t_nvme_architecture(Path(td))
            self.assertTrue(rep["ok"])
            self.assertTrue(rep["reflex_speculative"]["lossless_parity_with_baseline"])
            self.assertGreater(rep["reflex_speculative"]["tokens_per_nvme_sweep"], 2.0)
            self.assertGreaterEqual(rep["sticky_pod_cache_hit_rate"], 0.90)


if __name__ == "__main__":
    unittest.main()

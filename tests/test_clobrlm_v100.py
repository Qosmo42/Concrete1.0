"""Deterministic unit, gradient, scratch pretraining, live `<clir>` splicing, and air-gap tests for ClobrLM v1.0.0."""
from __future__ import annotations

import hashlib
from pathlib import Path
import tempfile
import unittest

import numpy as np

from clobr import (
    ClobrLMConfig,
    ClobrLMModel,
    ClobrLMPretrainer,
    ClobrMidThoughtInterceptor,
    ClobrVM,
    MAGIC_V4,
    PAGE_ALIGN,
    UMABudgetError,
    __project__,
    __version__,
    build_clir_reasoning_pretrain_batches,
    compute_sqnr_db,
    fused_qknorm_rope_mlx,
    mmap_load_clbw_v4_page,
    write_clbw_v4_shard,
)
from clobr.checkpoint_sharder import fast_randomized_svd
from clobr.hslq_metal import _get_native_c_lib
import clobrlm
from scripts.airgap_audit import audit_directory, scan_text


class TestClobrLMV100(unittest.TestCase):
    def test_dual_package_identity_and_c11_kernel(self) -> None:
        self.assertEqual(__project__, "ClobrLM")
        self.assertEqual(__version__, "1.2.0")
        self.assertEqual(clobrlm.__project__, "ClobrLM")
        self.assertEqual(clobrlm.__version__, "1.2.0")
        self.assertIsNotNone(_get_native_c_lib())

    def test_unclipped_4plane_sqnr_and_sub15b_deadzone(self) -> None:
        rng = np.random.default_rng(20261219)
        u_raw = rng.normal(0.0, 0.04, (256, 32)).astype(np.float32)
        v_raw = rng.normal(0.0, 0.04, (32, 256)).astype(np.float32)
        w = (u_raw @ v_raw) + rng.normal(0.0, 0.02, (256, 256)).astype(np.float32)
        seed = hashlib.sha256(b"clobrlm-v1-sqnr").digest()

        with tempfile.TemporaryDirectory() as td:
            su, svh = fast_randomized_svd(w, rank=32, n_iter=2)
            p_v10 = Path(td) / "q_v10.clbw"
            st10 = write_clbw_v4_shard(p_v10, w, seed, lattice_gain=3.05, max_int_k=7, spectral_u=su, spectral_vh=svh, lzma_preset=3)
            self.assertEqual(p_v10.read_bytes()[:8], MAGIC_V4)
            self.assertEqual(st10["nvme_aligned_bytes"] % PAGE_ALIGN, 0)

            pg10, anc10 = mmap_load_clbw_v4_page(p_v10)
            w_hat = pg10.reconstruct_full_weights_np()
            if anc10 is not None:
                w_hat = w_hat + (np.asarray(anc10[0]) @ np.asarray(anc10[1])).T
            self.assertGreater(compute_sqnr_db(w, w_hat), 21.5)

            x = rng.normal(0.0, 1.0, (2, 4, 256)).astype(np.float32)
            y_fwd = pg10.forward_np(x)
            y_ref = x @ pg10.reconstruct_full_weights_np().T
            np.testing.assert_allclose(y_fwd, y_ref, atol=1e-4, rtol=1e-4)
            from clobr.hslq_metal import HAS_MLX_METAL, mx
            if HAS_MLX_METAL and mx is not None:
                y_metal = np.asarray(pg10(mx.array(x)), dtype=np.float32)
                np.testing.assert_allclose(y_metal, y_fwd, atol=1e-3, rtol=1e-3)

            w_sub = rng.normal(0.0, 0.02, (512, 512)).astype(np.float32)
            st_sub = write_clbw_v4_shard(Path(td) / "sub15.clbw", w_sub, seed, lattice_gain=0.85, deadzone_norm=2.25, max_int_k=1, lzma_preset=6)
            self.assertLess(st_sub["effective_bits_per_weight"], 1.48)

    def test_fused_qknorm_rope_shape_and_norm_preservation(self) -> None:
        rng = np.random.default_rng(7)
        x = rng.normal(0.0, 1.5, (2, 5, 4, 32)).astype(np.float32)
        nw = np.ones((32,), dtype=np.float32)
        out = np.asarray(fused_qknorm_rope_mlx(x, nw, 1e-6, 10000.0, past_len=3), dtype=np.float32)
        self.assertEqual(out.shape, (2, 4, 5, 32))
        norms_sq = np.sum(out ** 2, axis=-1)
        np.testing.assert_allclose(norms_sq, 32.0, atol=1e-4)
        from clobr.hslq_metal import HAS_MLX_METAL, mx
        if HAS_MLX_METAL and mx is not None:
            out_metal = np.asarray(fused_qknorm_rope_mlx(mx.array(x), mx.array(nw), 1e-6, 10000.0, past_len=3), dtype=np.float32)
            np.testing.assert_allclose(out_metal, out, atol=1e-4, rtol=1e-4)

    def test_analytical_backprop_finite_difference_check(self) -> None:
        cfg = ClobrLMConfig(vocab_size=32, d_model=32, n_layers=1, n_heads=2, head_dim=16, d_kv_latent=16, d_rope=16, d_expert=32, n_experts=2, top_k_experts=2)
        trainer = ClobrLMPretrainer(cfg, seed=123)
        x = np.array([[1, 5, 9, 12]], dtype=np.int64)
        y = np.array([[5, 9, 12, 3]], dtype=np.int64)
        c_lbl = np.array([[0, 1, 1, 0]], dtype=np.int64)

        _, grads = trainer.forward_and_loss(x, y, clir_labels=c_lbl, compute_grads=True, update_load_bias=False)
        eps = 1e-3
        for pname in ("lm_head", "clir_w_gate", "L0_q_rope", "L0_ukv", "L0_E0_gate", "L0_attn_norm"):
            p = trainer.params[pname]
            idx = (0, 0) if p.ndim == 2 else (0,)
            orig = float(p[idx])
            p[idx] = orig + eps
            rp, _ = trainer.forward_and_loss(x, y, clir_labels=c_lbl, compute_grads=False, update_load_bias=False)
            p[idx] = orig - eps
            rm, _ = trainer.forward_and_loss(x, y, clir_labels=c_lbl, compute_grads=False, update_load_bias=False)
            p[idx] = orig
            num_g = (rp.total_loss - rm.total_loss) / (2.0 * eps)
            self.assertAlmostEqual(float(grads[pname][idx]), num_g, delta=2.5e-2)

    def test_scratch_pretrain_clbw_export_and_live_clir_splicing(self) -> None:
        cfg = ClobrLMConfig()
        trainer = ClobrLMPretrainer(cfg, lr=1.4e-2, max_uma_mib=512.0, seed=2026)
        x_tr, y_tr, c_tr = build_clir_reasoning_pretrain_batches(seq_len=96)
        r0 = trainer.train_step(x_tr, y_tr, clir_labels=c_tr)
        rl = r0
        for _ in range(160):
            rl = trainer.train_step(x_tr, y_tr, clir_labels=c_tr)
            if rl.bits_per_byte < 0.03:
                break
        self.assertLess(rl.bits_per_byte, 0.10)

        with tempfile.TemporaryDirectory() as td:
            ckpt = Path(td) / "native_ckpt"
            mf = trainer.export_to_clbw_v4_checkpoint(ckpt)
            self.assertEqual(mf["clbw_pages"], 38)
            model = ClobrLMModel.load_from_clbw_dir(ckpt)
            try:
                gen = model.generate_byte_stream_with_clir("Q: dot([3,4,12],[6,8,24])? A: ", max_new_bytes=96, corpus_path=Path(td) / "sft.jsonl")
                self.assertIn("⊨ 338", gen["full_text"])
                self.assertEqual(gen["sft_trajectories_minted"], 1)
            finally:
                model.close()

        tiny = ClobrLMPretrainer(cfg, max_uma_mib=0.0001)
        with self.assertRaises(UMABudgetError):
            tiny.train_step(x_tr, y_tr)

    def test_clir_one_turn_fuzzy_self_repair(self) -> None:
        vm = ClobrVM()
        val, meta = vm.eval("[3,4,12] [6,8,24] dot dup 338 == ?assert !emit")
        self.assertEqual(val, 338)
        self.assertEqual(meta["assertions_passed"], 1)

        ic = ClobrMidThoughtInterceptor(prompt="14 * 3")
        hit = ic.inspect_and_intercept("Compute <clir> 14 * 3 </clir>")
        self.assertIsNotNone(hit)
        assert hit is not None
        inj, ev = hit
        self.assertTrue(ev["verified"])
        self.assertTrue(ev["self_repaired"])
        self.assertEqual(inj, " ⊨ 42")

    def test_zero_hit_airgap_across_repo(self) -> None:
        repo_root = Path(__file__).resolve().parents[1]
        self.assertEqual(audit_directory(repo_root, check_git_messages=True), [])
        fake_ip = ".".join(["100", "99", "41", "56"])
        self.assertGreaterEqual(len(scan_text("synthetic", f"host {fake_ip}")), 1)


if __name__ == "__main__":
    unittest.main()

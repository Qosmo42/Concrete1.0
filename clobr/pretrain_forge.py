"""Ground-Up ClobrLM v1.0.0 Bounded-UMA Scratch Pretraining, Teacher Distillation & `.clbw` v4 Sharder."""
from __future__ import annotations

from dataclasses import asdict, dataclass
import hashlib
import json
import math
from pathlib import Path
import time
import tracemalloc
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from .checkpoint_sharder import fast_randomized_svd
from .hslq_metal import write_clbw_v4_shard
from .native_lm import ClobrLMConfig, softmax_np


class UMABudgetError(RuntimeError):
    """Raised when active training allocations exceed `max_uma_mib`."""


@dataclass(frozen=True)
class PretrainStepReport:
    step: int
    total_loss: float
    ce_loss: float
    bits_per_byte: float
    kl_distill_loss: float
    clir_gate_loss: float
    peak_uma_bytes: int


def _rms_fwd(x: np.ndarray, g: np.ndarray, eps: float) -> Tuple[np.ndarray, Tuple[np.ndarray, np.ndarray, np.ndarray]]:
    r = np.sqrt(np.mean(x ** 2, axis=-1, keepdims=True) + eps)
    x_hat = x / r
    return x_hat * g, (x_hat, r, g)


def _rms_bwd(dy: np.ndarray, cache: Tuple[np.ndarray, np.ndarray, np.ndarray]) -> Tuple[np.ndarray, np.ndarray]:
    x_hat, r, g = cache
    reduce_axes = tuple(range(dy.ndim - 1))
    dg = np.sum(dy * x_hat, axis=reduce_axes)
    dx_hat = dy * g
    dx = (dx_hat - x_hat * np.mean(dx_hat * x_hat, axis=-1, keepdims=True)) / r
    return dx, dg


def _rope_fwd(u: np.ndarray, theta: float) -> Tuple[np.ndarray, Tuple[np.ndarray, np.ndarray]]:
    _, seq_len, _, d = u.shape
    half = d // 2
    pos = np.arange(seq_len, dtype=np.float32)[None, :, None, None]
    freqs = (1.0 / (theta ** (np.arange(0, d, 2, dtype=np.float32) / float(d))))[None, None, None, :]
    ang = pos * freqs
    c, s = np.cos(ang), np.sin(ang)
    u0, u1 = u[..., :half], u[..., half:]
    return np.concatenate([u0 * c - u1 * s, u1 * c + u0 * s], axis=-1), (c, s)


def _rope_bwd(dy: np.ndarray, cache: Tuple[np.ndarray, np.ndarray]) -> np.ndarray:
    c, s = cache
    half = dy.shape[-1] // 2
    dy0, dy1 = dy[..., :half], dy[..., half:]
    return np.concatenate([dy0 * c + dy1 * s, dy1 * c - dy0 * s], axis=-1)


def _silu_fwd(z: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
    sig = 1.0 / (1.0 + np.exp(-np.clip(z, -40.0, 40.0)))
    return z * sig, sig


def _silu_bwd(dy: np.ndarray, z: np.ndarray, sig: np.ndarray) -> np.ndarray:
    return dy * (sig * (1.0 + z * (1.0 - sig)))


class _AdamWState:
    def __init__(self, params: Dict[str, np.ndarray], lr: float = 4e-3, weight_decay: float = 1e-2) -> None:
        self.lr = lr
        self.wd = weight_decay
        self.b1 = 0.9
        self.b2 = 0.98
        self.eps = 1e-8
        self.t = 0
        self.m = {k: np.zeros_like(v, dtype=np.float32) for k, v in params.items()}
        self.v = {k: np.zeros_like(v, dtype=np.float32) for k, v in params.items()}

    def step(self, params: Dict[str, np.ndarray], grads: Dict[str, np.ndarray], max_grad_norm: float = 1.0) -> None:
        self.t += 1
        tot_sq = sum(float(np.sum(g ** 2)) for g in grads.values())
        gnorm = math.sqrt(tot_sq) + 1e-12
        clip = min(1.0, max_grad_norm / gnorm)
        bc1 = 1.0 - (self.b1 ** self.t)
        bc2 = 1.0 - (self.b2 ** self.t)

        for k, p in params.items():
            g = grads[k] * clip
            self.m[k] = self.b1 * self.m[k] + (1.0 - self.b1) * g
            self.v[k] = self.b2 * self.v[k] + (1.0 - self.b2) * (g * g)
            m_hat = self.m[k] / bc1
            v_hat = self.v[k] / bc2
            decay = self.wd * p if p.ndim >= 2 else 0.0
            p -= self.lr * (m_hat / (np.sqrt(v_hat) + self.eps) + decay)


class ClobrLMPretrainer:
    """Full scratch pretrainer & teacher distiller exporting directly to 16 KiB `CLBWv04\\x00` shards."""

    def __init__(
        self,
        cfg: ClobrLMConfig,
        lr: float = 1.2e-2,
        max_uma_mib: float = 2048.0,
        kl_temperature: float = 2.0,
        alpha_kl: float = 0.4,
        seed: int = 2026,
    ) -> None:
        self.cfg = cfg
        self.max_uma_bytes = int(max_uma_mib * 1024 * 1024)
        self.kl_temperature = kl_temperature
        self.alpha_kl = alpha_kl
        self.step_idx = 0
        rng = np.random.default_rng(seed)

        sc = 1.0 / math.sqrt(cfg.d_model)
        q_dim = cfg.n_heads * cfg.head_dim
        qr_dim = cfg.n_heads * cfg.d_rope
        ukv_dim = cfg.n_heads * (2 * cfg.head_dim)

        self.params: Dict[str, np.ndarray] = {
            "embed": rng.normal(0.0, 0.04, (cfg.vocab_size, cfg.d_model)).astype(np.float32),
            "lm_head": rng.normal(0.0, sc, (cfg.vocab_size, cfg.d_model)).astype(np.float32),
            "final_norm": np.ones((cfg.d_model,), dtype=np.float32),
            "clir_w_gate": rng.normal(0.0, sc, (2, cfg.d_model)).astype(np.float32),
        }
        self.load_biases: Dict[int, np.ndarray] = {}

        for i in range(cfg.n_layers):
            self.params[f"L{i}_attn_norm"] = np.ones((cfg.d_model,), dtype=np.float32)
            self.params[f"L{i}_moe_norm"] = np.ones((cfg.d_model,), dtype=np.float32)
            self.params[f"L{i}_q_norm"] = np.ones((cfg.head_dim,), dtype=np.float32)
            self.params[f"L{i}_qr_norm"] = np.ones((cfg.d_rope,), dtype=np.float32)
            self.params[f"L{i}_kr_norm"] = np.ones((cfg.d_rope,), dtype=np.float32)
            self.params[f"L{i}_kv_norm"] = np.ones((cfg.d_kv_latent,), dtype=np.float32)

            self.params[f"L{i}_q_nope"] = rng.normal(0.0, sc, (q_dim, cfg.d_model)).astype(np.float32)
            self.params[f"L{i}_q_rope"] = rng.normal(0.0, sc, (qr_dim, cfg.d_model)).astype(np.float32)
            self.params[f"L{i}_dkv"] = rng.normal(0.0, sc, (cfg.d_kv_latent, cfg.d_model)).astype(np.float32)
            self.params[f"L{i}_k_rope"] = rng.normal(0.0, sc, (cfg.d_rope, cfg.d_model)).astype(np.float32)
            self.params[f"L{i}_ukv"] = rng.normal(0.0, 1.0 / math.sqrt(cfg.d_kv_latent), (ukv_dim, cfg.d_kv_latent)).astype(np.float32)
            self.params[f"L{i}_o_proj"] = rng.normal(0.0, sc / math.sqrt(2 * cfg.n_layers), (cfg.d_model, q_dim)).astype(np.float32)
            self.params[f"L{i}_router_w"] = rng.normal(0.0, sc, (cfg.n_experts, cfg.d_model)).astype(np.float32)
            self.load_biases[i] = np.zeros((cfg.n_experts,), dtype=np.float32)

            for e in range(cfg.n_experts):
                self.params[f"L{i}_E{e}_gate"] = rng.normal(0.0, sc, (cfg.d_expert, cfg.d_model)).astype(np.float32)
                self.params[f"L{i}_E{e}_up"] = rng.normal(0.0, sc, (cfg.d_expert, cfg.d_model)).astype(np.float32)
                self.params[f"L{i}_E{e}_down"] = rng.normal(0.0, (1.0 / math.sqrt(cfg.d_expert)) / math.sqrt(2 * cfg.n_layers), (cfg.d_model, cfg.d_expert)).astype(np.float32)

        self.opt = _AdamWState(self.params, lr=lr)

    def forward_and_loss(
        self,
        input_ids: np.ndarray,
        target_ids: np.ndarray,
        teacher_logits: Optional[np.ndarray] = None,
        clir_labels: Optional[np.ndarray] = None,
        compute_grads: bool = True,
        update_load_bias: bool = True,
    ) -> Tuple[PretrainStepReport, Dict[str, np.ndarray]]:
        cfg = self.cfg
        P = self.params
        bsz, seq_len = input_ids.shape
        n_tok = bsz * seq_len

        h = P["embed"][input_ids]
        layer_caches: List[Dict[str, Any]] = []

        q_pos = np.arange(seq_len)[:, None]
        k_pos = np.arange(seq_len)[None, :]
        causal_mask = (k_pos > q_pos)[None, None, :, :]
        inv_scale = 1.0 / math.sqrt(float(cfg.head_dim + cfg.d_rope))

        for i in range(cfg.n_layers):
            xn1, c_anorm = _rms_fwd(h, P[f"L{i}_attn_norm"], cfg.rms_norm_eps)
            xn1_2d = xn1.reshape(n_tok, cfg.d_model)

            qn_raw = (xn1_2d @ P[f"L{i}_q_nope"].T).reshape(bsz, seq_len, cfg.n_heads, cfg.head_dim)
            qn, c_qn = _rms_fwd(qn_raw, P[f"L{i}_q_norm"], cfg.rms_norm_eps)

            qr_raw = (xn1_2d @ P[f"L{i}_q_rope"].T).reshape(bsz, seq_len, cfg.n_heads, cfg.d_rope)
            qr_normed, c_qrn = _rms_fwd(qr_raw, P[f"L{i}_qr_norm"], cfg.rms_norm_eps)
            qr, c_qr_rope = _rope_fwd(qr_normed, cfg.rope_theta)

            dkv_raw = (xn1_2d @ P[f"L{i}_dkv"].T).reshape(bsz, seq_len, cfg.d_kv_latent)
            c_kv, c_kvn = _rms_fwd(dkv_raw, P[f"L{i}_kv_norm"], cfg.rms_norm_eps)

            kr_raw = (xn1_2d @ P[f"L{i}_k_rope"].T).reshape(bsz, seq_len, 1, cfg.d_rope)
            kr_normed, c_krn = _rms_fwd(kr_raw, P[f"L{i}_kr_norm"], cfg.rms_norm_eps)
            kr, c_kr_rope = _rope_fwd(kr_normed, cfg.rope_theta)

            kv_up = (c_kv.reshape(n_tok, cfg.d_kv_latent) @ P[f"L{i}_ukv"].T).reshape(bsz, seq_len, cfg.n_heads, 2 * cfg.head_dim)
            kn = kv_up[..., : cfg.head_dim]
            vv = kv_up[..., cfg.head_dim :]

            kr_bcast = np.broadcast_to(kr, (bsz, seq_len, cfg.n_heads, cfg.d_rope))
            scores = (np.einsum("bthd,bshd->bhts", qn, kn) + np.einsum("bthd,bshd->bhts", qr, kr_bcast)) * inv_scale
            scores_masked = np.where(causal_mask, -1e9, scores)
            attn_p = softmax_np(scores_masked, axis=-1)

            ctx_heads = np.einsum("bhts,bshd->bthd", attn_p, vv)
            ctx_2d = ctx_heads.reshape(n_tok, cfg.n_heads * cfg.head_dim)
            attn_out = (ctx_2d @ P[f"L{i}_o_proj"].T).reshape(bsz, seq_len, cfg.d_model)
            h_mid = h + attn_out

            xn2, c_mnorm = _rms_fwd(h_mid, P[f"L{i}_moe_norm"], cfg.rms_norm_eps)
            xf = xn2.reshape(n_tok, cfg.d_model)
            r_probs = softmax_np(xf @ P[f"L{i}_router_w"].T, axis=-1)

            top_k = min(cfg.top_k_experts, cfg.n_experts)
            top_idx = np.argpartition(-(r_probs + self.load_biases[i][None, :]), kth=top_k - 1, axis=-1)[:, :top_k]
            chosen_p = np.take_along_axis(r_probs, top_idx, axis=-1)
            p_sum = np.sum(chosen_p, axis=-1, keepdims=True) + 1e-8
            gates = chosen_p / p_sum

            moe_out = np.zeros_like(xf, dtype=np.float32)
            expert_stash: Dict[int, Any] = {}
            for e in range(cfg.n_experts):
                rows_t, cols_s = np.nonzero(top_idx == e)
                if len(rows_t) == 0:
                    continue
                xe = xf[rows_t]
                z_gate = xe @ P[f"L{i}_E{e}_gate"].T
                act_gate, sig_gate = _silu_fwd(z_gate)
                z_up = xe @ P[f"L{i}_E{e}_up"].T
                hid = act_gate * z_up
                ye = hid @ P[f"L{i}_E{e}_down"].T
                ge = gates[rows_t, cols_s][:, None]
                np.add.at(moe_out, rows_t, ye * ge)
                expert_stash[e] = (rows_t, cols_s, xe, z_gate, act_gate, sig_gate, z_up, hid, ye, ge)

            if update_load_bias and n_tok > 0:
                cnt = np.bincount(top_idx.reshape(-1), minlength=cfg.n_experts).astype(np.float32)
                tgt = float(n_tok * top_k) / float(cfg.n_experts)
                self.load_biases[i] += 1e-3 * np.sign(tgt - cnt)

            h = h_mid + moe_out.reshape(bsz, seq_len, cfg.d_model)
            layer_caches.append(
                {
                    "c_anorm": c_anorm, "xn1_2d": xn1_2d, "c_qn": c_qn, "qn": qn,
                    "c_qrn": c_qrn, "c_qr_rope": c_qr_rope, "qr": qr,
                    "c_kvn": c_kvn, "c_kv": c_kv, "c_krn": c_krn, "c_kr_rope": c_kr_rope, "kr": kr,
                    "kn": kn, "vv": vv, "attn_p": attn_p, "ctx_2d": ctx_2d,
                    "c_mnorm": c_mnorm, "xf": xf, "r_probs": r_probs,
                    "top_idx": top_idx, "p_sum": p_sum, "gates": gates, "expert_stash": expert_stash,
                }
            )

        hf, c_fnorm = _rms_fwd(h, P["final_norm"], cfg.rms_norm_eps)
        hf_2d = hf.reshape(n_tok, cfg.d_model)
        logits = hf_2d @ P["lm_head"].T
        probs = softmax_np(logits, axis=-1)

        targets_flat = target_ids.reshape(-1)
        p_true = np.clip(probs[np.arange(n_tok), targets_flat], 1e-9, 1.0)
        ce_loss = float(-np.mean(np.log(p_true)))
        bpb = float(ce_loss / math.log(2.0))

        dlogits = probs.copy()
        dlogits[np.arange(n_tok), targets_flat] -= 1.0
        dlogits /= float(n_tok)

        kl_loss = 0.0
        if teacher_logits is not None:
            tt = self.kl_temperature
            ps = softmax_np(logits / tt, axis=-1)
            pt = softmax_np(teacher_logits.reshape(n_tok, cfg.vocab_size) / tt, axis=-1)
            kl_loss = float(np.mean(np.sum(pt * (np.log(np.clip(pt, 1e-9, 1.0)) - np.log(np.clip(ps, 1e-9, 1.0))), axis=-1)) * (tt ** 2))
            dkl = ((ps - pt) * tt) / float(n_tok)
            dlogits = (1.0 - self.alpha_kl) * dlogits + self.alpha_kl * dkl

        clir_logits = hf_2d @ P["clir_w_gate"].T
        clir_probs = softmax_np(clir_logits, axis=-1)
        clir_loss = 0.0
        dclir_logits = np.zeros_like(clir_logits)
        if clir_labels is not None:
            yc = clir_labels.reshape(-1).astype(np.int64)
            pc_true = np.clip(clir_probs[np.arange(n_tok), yc], 1e-8, 1.0)
            clir_loss = float(-np.mean(np.log(pc_true)))
            dclir_logits = clir_probs.copy()
            dclir_logits[np.arange(n_tok), yc] -= 1.0
            dclir_logits *= 0.25 / float(n_tok)

        total_loss = ((1.0 - self.alpha_kl) * ce_loss + self.alpha_kl * kl_loss if teacher_logits is not None else ce_loss) + 0.25 * clir_loss
        if not compute_grads:
            return PretrainStepReport(self.step_idx, total_loss, ce_loss, bpb, kl_loss, clir_loss, 0), {}

        grads: Dict[str, np.ndarray] = {k: np.zeros_like(v, dtype=np.float32) for k, v in P.items()}
        grads["lm_head"] = dlogits.T @ hf_2d
        grads["clir_w_gate"] = dclir_logits.T @ hf_2d

        dhf_2d = (dlogits @ P["lm_head"]) + (dclir_logits @ P["clir_w_gate"])
        dh, grads["final_norm"] = _rms_bwd(dhf_2d.reshape(bsz, seq_len, cfg.d_model), c_fnorm)

        for i in reversed(range(cfg.n_layers)):
            lc = layer_caches[i]
            dmoe_2d = dh.reshape(n_tok, cfg.d_model)
            dxf = np.zeros_like(lc["xf"], dtype=np.float32)
            dgates = np.zeros_like(lc["gates"], dtype=np.float32)

            for e, st_e in lc["expert_stash"].items():
                rows_t, cols_s, xe, z_gate, act_gate, sig_gate, z_up, hid, ye, ge = st_e
                dout_e = dmoe_2d[rows_t]
                dye = dout_e * ge
                dgates[rows_t, cols_s] += np.sum(dout_e * ye, axis=-1)

                grads[f"L{i}_E{e}_down"] += dye.T @ hid
                dhid = dye @ P[f"L{i}_E{e}_down"]
                dz_up = dhid * act_gate
                dact_gate = dhid * z_up
                dz_gate = _silu_bwd(dact_gate, z_gate, sig_gate)

                grads[f"L{i}_E{e}_up"] += dz_up.T @ xe
                grads[f"L{i}_E{e}_gate"] += dz_gate.T @ xe
                dxe = (dz_up @ P[f"L{i}_E{e}_up"]) + (dz_gate @ P[f"L{i}_E{e}_gate"])
                np.add.at(dxf, rows_t, dxe)

            dchosen_p = (dgates - np.sum(dgates * lc["gates"], axis=-1, keepdims=True)) / lc["p_sum"]
            dr_probs = np.zeros_like(lc["r_probs"], dtype=np.float32)
            np.put_along_axis(dr_probs, lc["top_idx"], dchosen_p, axis=-1)
            dr_logits = lc["r_probs"] * (dr_probs - np.sum(dr_probs * lc["r_probs"], axis=-1, keepdims=True))
            grads[f"L{i}_router_w"] = dr_logits.T @ lc["xf"]
            dxf += dr_logits @ P[f"L{i}_router_w"]

            dh_from_moe, grads[f"L{i}_moe_norm"] = _rms_bwd(dxf.reshape(bsz, seq_len, cfg.d_model), lc["c_mnorm"])
            dh_mid = dh + dh_from_moe

            dattn_2d = dh_mid.reshape(n_tok, cfg.d_model)
            grads[f"L{i}_o_proj"] = dattn_2d.T @ lc["ctx_2d"]
            dctx_heads = (dattn_2d @ P[f"L{i}_o_proj"]).reshape(bsz, seq_len, cfg.n_heads, cfg.head_dim)

            dattn_p = np.einsum("bthd,bshd->bhts", dctx_heads, lc["vv"])
            dvv = np.einsum("bhts,bthd->bshd", lc["attn_p"], dctx_heads)

            dscores = lc["attn_p"] * (dattn_p - np.sum(dattn_p * lc["attn_p"], axis=-1, keepdims=True))
            dscores = np.where(causal_mask, 0.0, dscores) * inv_scale

            dqn = np.einsum("bhts,bshd->bthd", dscores, lc["kn"])
            dkn = np.einsum("bhts,bthd->bshd", dscores, lc["qn"])

            kr_bcast = np.broadcast_to(lc["kr"], (bsz, seq_len, cfg.n_heads, cfg.d_rope))
            dqr = np.einsum("bhts,bshd->bthd", dscores, kr_bcast)
            dkr_bcast = np.einsum("bhts,bthd->bshd", dscores, lc["qr"])
            dkr = np.sum(dkr_bcast, axis=2, keepdims=True)

            dkv_up_2d = np.concatenate([dkn, dvv], axis=-1).reshape(n_tok, cfg.n_heads * 2 * cfg.head_dim)
            c_kv_2d = lc["c_kv"].reshape(n_tok, cfg.d_kv_latent)
            grads[f"L{i}_ukv"] = dkv_up_2d.T @ c_kv_2d
            dc_kv = (dkv_up_2d @ P[f"L{i}_ukv"]).reshape(bsz, seq_len, cfg.d_kv_latent)

            ddkv_raw, grads[f"L{i}_kv_norm"] = _rms_bwd(dc_kv, lc["c_kvn"])
            dqn_raw, grads[f"L{i}_q_norm"] = _rms_bwd(dqn, lc["c_qn"])

            dqr_normed = _rope_bwd(dqr, lc["c_qr_rope"])
            dqr_raw, grads[f"L{i}_qr_norm"] = _rms_bwd(dqr_normed, lc["c_qrn"])

            dkr_normed = _rope_bwd(dkr, lc["c_kr_rope"])
            dkr_raw, grads[f"L{i}_kr_norm"] = _rms_bwd(dkr_normed, lc["c_krn"])

            dqn_2d = dqn_raw.reshape(n_tok, cfg.n_heads * cfg.head_dim)
            dqr_2d = dqr_raw.reshape(n_tok, cfg.n_heads * cfg.d_rope)
            ddkv_2d = ddkv_raw.reshape(n_tok, cfg.d_kv_latent)
            dkr_2d = dkr_raw.reshape(n_tok, cfg.d_rope)

            grads[f"L{i}_q_nope"] = dqn_2d.T @ lc["xn1_2d"]
            grads[f"L{i}_q_rope"] = dqr_2d.T @ lc["xn1_2d"]
            grads[f"L{i}_dkv"] = ddkv_2d.T @ lc["xn1_2d"]
            grads[f"L{i}_k_rope"] = dkr_2d.T @ lc["xn1_2d"]

            dxn1_2d = (
                (dqn_2d @ P[f"L{i}_q_nope"])
                + (dqr_2d @ P[f"L{i}_q_rope"])
                + (ddkv_2d @ P[f"L{i}_dkv"])
                + (dkr_2d @ P[f"L{i}_k_rope"])
            )
            dh_from_attn, grads[f"L{i}_attn_norm"] = _rms_bwd(dxn1_2d.reshape(bsz, seq_len, cfg.d_model), lc["c_anorm"])
            dh = dh_mid + dh_from_attn

        np.add.at(grads["embed"], input_ids.reshape(-1), dh.reshape(n_tok, cfg.d_model))
        return PretrainStepReport(self.step_idx, total_loss, ce_loss, bpb, kl_loss, clir_loss, 0), grads

    def train_step(
        self,
        input_ids: np.ndarray,
        target_ids: np.ndarray,
        teacher_logits: Optional[np.ndarray] = None,
        clir_labels: Optional[np.ndarray] = None,
    ) -> PretrainStepReport:
        was_tracing = tracemalloc.is_tracing()
        if not was_tracing:
            tracemalloc.start()
        try:
            rep, grads = self.forward_and_loss(
                input_ids,
                target_ids,
                teacher_logits=teacher_logits,
                clir_labels=clir_labels,
                compute_grads=True,
            )
            _, peak_b = tracemalloc.get_traced_memory()
            if peak_b > self.max_uma_bytes:
                raise UMABudgetError(f"Training peak memory {peak_b} B exceeded UMA ceiling {self.max_uma_bytes} B")
            self.opt.step(self.params, grads)
            self.step_idx += 1
            return PretrainStepReport(
                step=self.step_idx,
                total_loss=rep.total_loss,
                ce_loss=rep.ce_loss,
                bits_per_byte=rep.bits_per_byte,
                kl_distill_loss=rep.kl_distill_loss,
                clir_gate_loss=rep.clir_gate_loss,
                peak_uma_bytes=int(peak_b),
            )
        finally:
            if not was_tracing:
                tracemalloc.stop()

    def export_to_clbw_v4_checkpoint(self, out_dir: Path) -> Dict[str, Any]:
        t0 = time.perf_counter()
        out_dir = Path(out_dir)
        out_dir.mkdir(parents=True, exist_ok=True)
        cfg = self.cfg
        P = self.params

        matrix_keys = ["embed", "lm_head"]
        for i in range(cfg.n_layers):
            matrix_keys.extend([f"L{i}_q_nope", f"L{i}_q_rope", f"L{i}_dkv", f"L{i}_k_rope", f"L{i}_ukv", f"L{i}_o_proj"])
            for e in range(cfg.n_experts):
                matrix_keys.extend([f"L{i}_E{e}_gate", f"L{i}_E{e}_up", f"L{i}_E{e}_down"])

        tot_params, tot_fp16, tot_comp, tot_aligned = 0, 0, 0, 0
        merkles: List[str] = []
        for mk in matrix_keys:
            w = P[mk]
            seed = hashlib.sha256(f"clobrlm-v1.0.0:{mk}".encode("utf-8")).digest()
            eff_r = min(cfg.spectral_rank, w.shape[0] // 4, w.shape[1] // 4)
            su, svh = fast_randomized_svd(w, rank=eff_r, n_iter=2) if eff_r > 0 else (None, None)
            st = write_clbw_v4_shard(
                out_dir / f"{mk}.clbw",
                w,
                seed,
                lattice_gain=cfg.lattice_gain,
                max_int_k=cfg.max_int_k,
                spectral_u=su,
                spectral_vh=svh,
                lzma_preset=3,
            )
            tot_params += st["params"]
            tot_fp16 += st["fp16_bytes"]
            tot_comp += st["compressed_bytes"]
            tot_aligned += st["nvme_aligned_bytes"]
            merkles.append(st["merkle"])

        norms_dict: Dict[str, np.ndarray] = {"final_norm": P["final_norm"], "clir_w_gate": P["clir_w_gate"]}
        for i in range(cfg.n_layers):
            for nk in ("attn_norm", "moe_norm", "q_norm", "qr_norm", "kr_norm", "kv_norm", "router_w"):
                norms_dict[f"L{i}_{nk}"] = P[f"L{i}_{nk}"]
            norms_dict[f"L{i}_load_bias"] = self.load_biases[i]

        np.savez(str(out_dir / "norms.npz"), **norms_dict)
        merkle_root = hashlib.blake2b("|".join(merkles).encode("utf-8"), digest_size=32).hexdigest()
        manifest = {
            "project": "ClobrLM",
            "version": "1.0.0",
            "format": "clobrlm-native-clbw-v4",
            "config": asdict(cfg),
            "clbw_pages": len(matrix_keys),
            "quantized_matrix_params": tot_params,
            "fp16_bytes": tot_fp16,
            "compressed_bytes": tot_comp,
            "nvme_aligned_bytes": tot_aligned,
            "effective_bits_per_weight": round((tot_comp * 8.0) / max(1, tot_params), 3),
            "checkpoint_merkle_root": merkle_root,
            "export_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        }
        (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        return manifest


def build_clir_reasoning_pretrain_batches(seq_len: int = 96) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    samples = [
        "Q: dot([3,4,12],[6,8,24])? A: <clir> [3,4,12] [6,8,24] dot dup 338 == ?assert !emit </clir>\n",
        "Q: sqrt(144)+25? A: <clir> 144 sqrt 25 + dup 37 == ?assert !emit </clir>\n",
        "Q: norm2([8,15,144])? A: <clir> [8,15,144] norm2 dup 145 == ?assert !emit </clir>\n",
        "Q: 19*7+11? A: <clir> 19 7 * 11 + dup 144 == ?assert !emit </clir>\n",
    ]
    xs, ys, cs = [], [], []
    for s in samples:
        b = s.encode("utf-8")
        if len(b) < seq_len + 1:
            b = b + (b" " * (seq_len + 1 - len(b)))
        b = b[: seq_len + 1]
        arr = np.frombuffer(b, dtype=np.uint8).astype(np.int64)
        c_lbl = np.zeros((seq_len,), dtype=np.int64)
        clir_pos = s.find("<clir>")
        if 0 < clir_pos < seq_len:
            c_lbl[max(0, clir_pos - 2) : min(seq_len, clir_pos + 6)] = 1
        xs.append(arr[:-1])
        ys.append(arr[1:])
        cs.append(c_lbl)
    return np.stack(xs, axis=0), np.stack(ys, axis=0), np.stack(cs, axis=0)

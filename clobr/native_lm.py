"""Ground-Up Native ClobrLM v1.0.0 Model Architecture (.clbw v4 Latent-KV + Striped Sparse MoE + `<clir>` Reasoning Head)."""
from __future__ import annotations

from collections import OrderedDict
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, field
import hashlib
import json
import math
from pathlib import Path
import tempfile
import threading
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from .checkpoint_sharder import fast_randomized_svd
from .clir_interceptor import ClobrMidThoughtInterceptor
from .hslq_metal import (
    ClobrBitplanePageV4,
    fused_qknorm_rope_mlx,
    mmap_load_clbw_v4_page,
    write_clbw_v4_shard,
)


@dataclass
class ClobrLMConfig:
    vocab_size: int = 256
    d_model: int = 128
    n_layers: int = 2
    n_heads: int = 4
    head_dim: int = 32
    d_kv_latent: int = 32
    d_rope: int = 32
    d_expert: int = 128
    n_experts: int = 4
    top_k_experts: int = 2
    max_cached_expert_pages: int = 6
    spectral_rank: int = 32
    lattice_gain: float = 3.05
    max_int_k: int = 7
    rms_norm_eps: float = 1e-6
    rope_theta: float = 10000.0


def rms_norm_np(x: np.ndarray, w: np.ndarray, eps: float = 1e-6) -> np.ndarray:
    ms = np.mean(x.astype(np.float32) ** 2, axis=-1, keepdims=True)
    return (x / np.sqrt(ms + eps)) * w


def silu_np(x: np.ndarray) -> np.ndarray:
    return x / (1.0 + np.exp(-np.clip(x, -40.0, 40.0)))


def softmax_np(x: np.ndarray, axis: int = -1) -> np.ndarray:
    z = x - np.max(x, axis=axis, keepdims=True)
    ez = np.exp(z)
    return ez / np.sum(ez, axis=axis, keepdims=True)


def _apply_v4_pair_np(pair: Tuple[ClobrBitplanePageV4, Optional[Tuple[Any, Any]]], x: np.ndarray) -> np.ndarray:
    pg, anc = pair
    y = pg.forward_np(x)
    if anc is not None:
        la = np.asarray(anc[0], dtype=np.float32)
        lb = np.asarray(anc[1], dtype=np.float32)
        x2 = x.reshape(-1, pg.cols)
        y = y + ((x2 @ la) @ lb).reshape(*x.shape[:-1], pg.rows)
    return y


def _write_and_load_v4(shard_dir: Path, name: str, w: np.ndarray, cfg: ClobrLMConfig) -> Tuple[ClobrBitplanePageV4, Optional[Tuple[Any, Any]]]:
    seed = hashlib.sha256(f"clobrlm-v1.0.0:{name}".encode("utf-8")).digest()
    p = shard_dir / f"{name}.clbw"
    eff_r = min(cfg.spectral_rank, w.shape[0] // 4, w.shape[1] // 4)
    su, svh = fast_randomized_svd(w, rank=eff_r, n_iter=2) if eff_r > 0 else (None, None)
    write_clbw_v4_shard(p, w, seed, lattice_gain=cfg.lattice_gain, max_int_k=cfg.max_int_k, spectral_u=su, spectral_vh=svh, lzma_preset=3)
    return mmap_load_clbw_v4_page(p)


@dataclass(frozen=True)
class ClobrLMSeal:
    step: int
    clir_code: str
    emitted_value: str
    prev_seal: str
    seal: str

    @classmethod
    def mint(cls, step: int, clir_code: str, emitted_value: str, prev_seal: str = "0" * 64) -> "ClobrLMSeal":
        msg = f"clobrlm-v1|{step}|{clir_code}|{emitted_value}|{prev_seal}".encode("utf-8")
        return cls(step=step, clir_code=clir_code, emitted_value=emitted_value, prev_seal=prev_seal, seal=hashlib.blake2b(msg, digest_size=32).hexdigest())


@dataclass
class LatentKVCache:
    c_kv: Optional[np.ndarray] = None
    k_rope: Optional[np.ndarray] = None  # [B, 1, T, d_rope]

    def append(self, c_new: np.ndarray, kr_new: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
        if self.c_kv is None:
            self.c_kv, self.k_rope = c_new, kr_new
        else:
            self.c_kv = np.concatenate([self.c_kv, c_new], axis=1)
            self.k_rope = np.concatenate([self.k_rope, kr_new], axis=2)
        return self.c_kv, self.k_rope

    @property
    def seq_len(self) -> int:
        return 0 if self.c_kv is None else int(self.c_kv.shape[1])

    @property
    def nbytes(self) -> int:
        return 0 if (self.c_kv is None or self.k_rope is None) else int(self.c_kv.nbytes + self.k_rope.nbytes)


class ClobrLMExpertPager:
    """Bounded-LRU `.clbw` v4 expert pager with async DMA lookahead prefetching."""

    def __init__(self, shard_dir: Path, max_cached: int = 6) -> None:
        self.shard_dir = Path(shard_dir)
        self.max_cached = max(1, int(max_cached))
        self._cache: "OrderedDict[str, Tuple[ClobrBitplanePageV4, Optional[Tuple[Any, Any]]]]" = OrderedDict()
        self._inflight: Dict[str, Future] = {}
        self._lock = threading.Lock()
        self._pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="clobrlm-moe-dma")
        self.stats = {"cache_hits": 0, "nvme_loads": 0, "prefetch_hits": 0, "evictions": 0}

    def prefetch_async(self, keys: List[str]) -> None:
        with self._lock:
            for k in keys:
                if k in self._cache or k in self._inflight:
                    continue
                p = self.shard_dir / f"{k}.clbw"
                if p.is_file():
                    self._inflight[k] = self._pool.submit(mmap_load_clbw_v4_page, p)

    def get_pair(self, key: str) -> Tuple[ClobrBitplanePageV4, Optional[Tuple[Any, Any]]]:
        fut: Optional[Future] = None
        with self._lock:
            if key in self._cache:
                self._cache.move_to_end(key)
                self.stats["cache_hits"] += 1
                return self._cache[key]
            fut = self._inflight.pop(key, None)

        if fut is not None:
            pair = fut.result()
            with self._lock:
                self.stats["prefetch_hits"] += 1
                self.stats["nvme_loads"] += 1
                self._insert_locked(key, pair)
            return pair

        pair = mmap_load_clbw_v4_page(self.shard_dir / f"{key}.clbw")
        with self._lock:
            self.stats["nvme_loads"] += 1
            self._insert_locked(key, pair)
        return pair

    def _insert_locked(self, key: str, pair: Tuple[ClobrBitplanePageV4, Optional[Tuple[Any, Any]]]) -> None:
        self._cache[key] = pair
        self._cache.move_to_end(key)
        while len(self._cache) > self.max_cached:
            self._cache.popitem(last=False)
            self.stats["evictions"] += 1

    def close(self) -> None:
        self._pool.shutdown(wait=True)


class ClobrLMLatentAttention:
    """Multi-Head Latent-KV Attention (4x-8x KV cache compression) backed by `.clbw` v4 bitplane shards."""

    def __init__(
        self,
        cfg: ClobrLMConfig,
        layer_idx: int,
        shard_dir: Path,
        rng: Optional[np.random.Generator] = None,
        from_existing: bool = False,
        norms: Optional[Dict[str, np.ndarray]] = None,
    ) -> None:
        self.cfg = cfg
        sc = 1.0 / math.sqrt(cfg.d_model)
        q_dim = cfg.n_heads * cfg.head_dim
        qr_dim = cfg.n_heads * cfg.d_rope
        ukv_dim = cfg.n_heads * (2 * cfg.head_dim)

        if from_existing:
            self.q_nope = mmap_load_clbw_v4_page(shard_dir / f"L{layer_idx}_q_nope.clbw")
            self.q_rope = mmap_load_clbw_v4_page(shard_dir / f"L{layer_idx}_q_rope.clbw")
            self.dkv = mmap_load_clbw_v4_page(shard_dir / f"L{layer_idx}_dkv.clbw")
            self.k_rope = mmap_load_clbw_v4_page(shard_dir / f"L{layer_idx}_k_rope.clbw")
            self.ukv = mmap_load_clbw_v4_page(shard_dir / f"L{layer_idx}_ukv.clbw")
            self.o_proj = mmap_load_clbw_v4_page(shard_dir / f"L{layer_idx}_o_proj.clbw")
        else:
            assert rng is not None
            self.q_nope = _write_and_load_v4(shard_dir, f"L{layer_idx}_q_nope", rng.normal(0.0, sc, (q_dim, cfg.d_model)).astype(np.float32), cfg)
            self.q_rope = _write_and_load_v4(shard_dir, f"L{layer_idx}_q_rope", rng.normal(0.0, sc, (qr_dim, cfg.d_model)).astype(np.float32), cfg)
            self.dkv = _write_and_load_v4(shard_dir, f"L{layer_idx}_dkv", rng.normal(0.0, sc, (cfg.d_kv_latent, cfg.d_model)).astype(np.float32), cfg)
            self.k_rope = _write_and_load_v4(shard_dir, f"L{layer_idx}_k_rope", rng.normal(0.0, sc, (cfg.d_rope, cfg.d_model)).astype(np.float32), cfg)
            self.ukv = _write_and_load_v4(shard_dir, f"L{layer_idx}_ukv", rng.normal(0.0, 1.0 / math.sqrt(cfg.d_kv_latent), (ukv_dim, cfg.d_kv_latent)).astype(np.float32), cfg)
            self.o_proj = _write_and_load_v4(shard_dir, f"L{layer_idx}_o_proj", rng.normal(0.0, sc, (cfg.d_model, q_dim)).astype(np.float32), cfg)

        self.q_norm_w = norms[f"L{layer_idx}_q_norm"] if norms and f"L{layer_idx}_q_norm" in norms else np.ones((cfg.head_dim,), dtype=np.float32)
        self.qr_norm_w = norms[f"L{layer_idx}_qr_norm"] if norms and f"L{layer_idx}_qr_norm" in norms else np.ones((cfg.d_rope,), dtype=np.float32)
        self.kr_norm_w = norms[f"L{layer_idx}_kr_norm"] if norms and f"L{layer_idx}_kr_norm" in norms else np.ones((cfg.d_rope,), dtype=np.float32)
        self.kv_norm_w = norms[f"L{layer_idx}_kv_norm"] if norms and f"L{layer_idx}_kv_norm" in norms else np.ones((cfg.d_kv_latent,), dtype=np.float32)

    def forward(self, x: np.ndarray, kv_cache: Optional[LatentKVCache] = None) -> np.ndarray:
        bsz, seq_len, _ = x.shape
        pos_off = 0 if kv_cache is None else kv_cache.seq_len

        qn = rms_norm_np(
            _apply_v4_pair_np(self.q_nope, x).reshape(bsz, seq_len, self.cfg.n_heads, self.cfg.head_dim),
            self.q_norm_w,
            self.cfg.rms_norm_eps,
        ).transpose(0, 2, 1, 3)  # [B, H, T, D]

        qr_raw = _apply_v4_pair_np(self.q_rope, x).reshape(bsz, seq_len, self.cfg.n_heads, self.cfg.d_rope)
        qr = np.asarray(
            fused_qknorm_rope_mlx(qr_raw, self.qr_norm_w, self.cfg.rms_norm_eps, self.cfg.rope_theta, pos_off),
            dtype=np.float32,
        )  # [B, H, T, d_rope]

        c_new = rms_norm_np(_apply_v4_pair_np(self.dkv, x), self.kv_norm_w, self.cfg.rms_norm_eps)
        kr_raw = _apply_v4_pair_np(self.k_rope, x).reshape(bsz, seq_len, 1, self.cfg.d_rope)
        kr_new = np.asarray(
            fused_qknorm_rope_mlx(kr_raw, self.kr_norm_w, self.cfg.rms_norm_eps, self.cfg.rope_theta, pos_off),
            dtype=np.float32,
        )  # [B, 1, T, d_rope]

        c_all, kr_all = kv_cache.append(c_new, kr_new) if kv_cache is not None else (c_new, kr_new)
        tot_len = c_all.shape[1]

        kv_full = _apply_v4_pair_np(self.ukv, c_all).reshape(bsz, tot_len, self.cfg.n_heads, 2 * self.cfg.head_dim)
        kn = kv_full[..., : self.cfg.head_dim].transpose(0, 2, 1, 3)  # [B, H, S, D]
        vv = kv_full[..., self.cfg.head_dim :].transpose(0, 2, 1, 3)  # [B, H, S, D]

        kr_bcast = np.broadcast_to(kr_all, (bsz, self.cfg.n_heads, tot_len, self.cfg.d_rope))
        scores = (
            np.einsum("bhtd,bhsd->bhts", qn, kn) + np.einsum("bhtd,bhsd->bhts", qr, kr_bcast)
        ) / math.sqrt(float(self.cfg.head_dim + self.cfg.d_rope))

        if seq_len > 1:
            q_pos = np.arange(pos_off, pos_off + seq_len)[:, None]
            k_pos = np.arange(tot_len)[None, :]
            scores = np.where((k_pos > q_pos)[None, None, :, :], -1e9, scores)

        probs = softmax_np(scores, axis=-1)
        ctx = np.einsum("bhts,bhsd->bhtd", probs, vv).transpose(0, 2, 1, 3).reshape(bsz, seq_len, self.cfg.n_heads * self.cfg.head_dim)
        return _apply_v4_pair_np(self.o_proj, ctx)


class ClobrLMStripedMoE:
    """Striped NVMe Sparse MoE with auxiliary-loss-free load-bias balancing."""

    def __init__(
        self,
        cfg: ClobrLMConfig,
        layer_idx: int,
        pager: ClobrLMExpertPager,
        rng: Optional[np.random.Generator] = None,
        from_existing: bool = False,
        router_w: Optional[np.ndarray] = None,
        load_bias: Optional[np.ndarray] = None,
    ) -> None:
        self.cfg = cfg
        self.layer_idx = layer_idx
        self.pager = pager
        sc = 1.0 / math.sqrt(cfg.d_model)

        if from_existing:
            assert router_w is not None
            self.router_w = router_w.astype(np.float32)
            self.load_bias = load_bias.astype(np.float32) if load_bias is not None else np.zeros((cfg.n_experts,), dtype=np.float32)
        else:
            assert rng is not None
            self.router_w = rng.normal(0.0, sc, (cfg.n_experts, cfg.d_model)).astype(np.float32)
            self.load_bias = np.zeros((cfg.n_experts,), dtype=np.float32)
            for e in range(cfg.n_experts):
                for proj, shape, std in (
                    ("gate", (cfg.d_expert, cfg.d_model), sc),
                    ("up", (cfg.d_expert, cfg.d_model), sc),
                    ("down", (cfg.d_model, cfg.d_expert), 1.0 / math.sqrt(cfg.d_expert)),
                ):
                    key = f"L{layer_idx}_E{e}_{proj}"
                    _write_and_load_v4(pager.shard_dir, key, rng.normal(0.0, std, shape).astype(np.float32), cfg)

    def forward(self, x: np.ndarray, update_bias: bool = True) -> np.ndarray:
        orig = x.shape
        xf = x.reshape(-1, self.cfg.d_model)
        scores = softmax_np(xf @ self.router_w.T, axis=-1)
        top_k = min(self.cfg.top_k_experts, self.cfg.n_experts)
        top_idx = np.argpartition(-(scores + self.load_bias[None, :]), kth=top_k - 1, axis=-1)[:, :top_k]
        gates = np.take_along_axis(scores, top_idx, axis=-1)
        gates /= np.sum(gates, axis=-1, keepdims=True) + 1e-8

        out = np.zeros_like(xf, dtype=np.float32)
        active = sorted(int(e) for e in np.unique(top_idx))
        for i, e in enumerate(active):
            nxt = active[(i + 1) % len(active)]
            if nxt != e:
                self.pager.prefetch_async([f"L{self.layer_idx}_E{nxt}_gate", f"L{self.layer_idx}_E{nxt}_up"])
            rows_t, cols_s = np.nonzero(top_idx == e)
            if len(rows_t) == 0:
                continue
            xe = xf[rows_t]
            gp = self.pager.get_pair(f"L{self.layer_idx}_E{e}_gate")
            up = self.pager.get_pair(f"L{self.layer_idx}_E{e}_up")
            dp = self.pager.get_pair(f"L{self.layer_idx}_E{e}_down")
            ye = _apply_v4_pair_np(dp, silu_np(_apply_v4_pair_np(gp, xe)) * _apply_v4_pair_np(up, xe))
            np.add.at(out, rows_t, ye * gates[rows_t, cols_s][:, None])

        if update_bias and xf.shape[0] > 0:
            cnt = np.bincount(top_idx.reshape(-1), minlength=self.cfg.n_experts).astype(np.float32)
            tgt = float(xf.shape[0] * top_k) / float(self.cfg.n_experts)
            self.load_bias += 1e-3 * np.sign(tgt - cnt)
        return out.reshape(orig)


@dataclass
class ClobrLMReasoningHead:
    """Native `<clir>` symbolic trigger head & BLAKE2b ClobrLMSeal chain."""

    w_gate: np.ndarray
    seals: List[ClobrLMSeal] = field(default_factory=list)

    @classmethod
    def create(cls, cfg: ClobrLMConfig, rng: np.random.Generator) -> "ClobrLMReasoningHead":
        return cls(w_gate=rng.normal(0.0, 1.0 / math.sqrt(cfg.d_model), (2, cfg.d_model)).astype(np.float32))

    def gate_probabilities(self, h: np.ndarray) -> np.ndarray:
        return softmax_np(h @ self.w_gate.T, axis=-1)[..., 1]

    def record_verified_clir(self, clir_code: str, value_str: str) -> ClobrLMSeal:
        prev = self.seals[-1].seal if self.seals else ("0" * 64)
        seal = ClobrLMSeal.mint(len(self.seals), clir_code, value_str, prev_seal=prev)
        self.seals.append(seal)
        return seal


class ClobrLMModel:
    """Complete Ground-Up Native ClobrLM v1.0.0 `.clbw` v4 NVMe-Backed Model."""

    def __init__(
        self,
        cfg: ClobrLMConfig,
        shard_dir: Optional[Path] = None,
        seed: int = 2026,
        from_checkpoint: bool = False,
    ) -> None:
        self.cfg = cfg
        self._tmp_dir = tempfile.TemporaryDirectory(prefix="clobrlm_nvme_") if shard_dir is None else None
        self.shard_dir = Path(self._tmp_dir.name) if self._tmp_dir is not None else Path(shard_dir)
        self.shard_dir.mkdir(parents=True, exist_ok=True)
        self.expert_pager = ClobrLMExpertPager(self.shard_dir, max_cached=cfg.max_cached_expert_pages)

        if from_checkpoint:
            norms_z = np.load(str(self.shard_dir / "norms.npz"))
            norms_dict = {k: norms_z[k].astype(np.float32) for k in norms_z.files}
            self.embed_pair = mmap_load_clbw_v4_page(self.shard_dir / "embed.clbw")
            self.layers = [
                (
                    norms_dict[f"L{i}_attn_norm"],
                    ClobrLMLatentAttention(cfg, i, self.shard_dir, from_existing=True, norms=norms_dict),
                    norms_dict[f"L{i}_moe_norm"],
                    ClobrLMStripedMoE(
                        cfg,
                        i,
                        self.expert_pager,
                        from_existing=True,
                        router_w=norms_dict[f"L{i}_router_w"],
                        load_bias=norms_dict.get(f"L{i}_load_bias"),
                    ),
                )
                for i in range(cfg.n_layers)
            ]
            self.final_norm = norms_dict["final_norm"]
            self.lm_head_pair = mmap_load_clbw_v4_page(self.shard_dir / "lm_head.clbw")
            self.reasoning_head = ClobrLMReasoningHead(w_gate=norms_dict["clir_w_gate"])
        else:
            rng = np.random.default_rng(seed)
            emb_raw = rng.normal(0.0, 0.02, (cfg.vocab_size, cfg.d_model)).astype(np.float32)
            self.embed_pair = _write_and_load_v4(self.shard_dir, "embed", emb_raw, cfg)
            self.layers = [
                (
                    np.ones((cfg.d_model,), dtype=np.float32),
                    ClobrLMLatentAttention(cfg, i, self.shard_dir, rng=rng),
                    np.ones((cfg.d_model,), dtype=np.float32),
                    ClobrLMStripedMoE(cfg, i, self.expert_pager, rng=rng),
                )
                for i in range(cfg.n_layers)
            ]
            self.final_norm = np.ones((cfg.d_model,), dtype=np.float32)
            self.lm_head_pair = _write_and_load_v4(self.shard_dir, "lm_head", emb_raw, cfg)
            self.reasoning_head = ClobrLMReasoningHead.create(cfg, rng)

    @classmethod
    def load_from_clbw_dir(cls, shard_dir: Path) -> "ClobrLMModel":
        manifest = json.loads((Path(shard_dir) / "manifest.json").read_text(encoding="utf-8"))
        cfg = ClobrLMConfig(**manifest["config"])
        return cls(cfg, shard_dir=Path(shard_dir), from_checkpoint=True)

    def init_kv_caches(self) -> List[LatentKVCache]:
        return [LatentKVCache() for _ in range(self.cfg.n_layers)]

    def _lookup_embeddings(self, input_ids: np.ndarray) -> np.ndarray:
        pg, anc = self.embed_pair
        anc_np = None if anc is None else (np.asarray(anc[0], dtype=np.float32), np.asarray(anc[1], dtype=np.float32))
        vecs = pg.decode_rows_np(input_ids.reshape(-1).tolist(), anchor_np=anc_np)
        return vecs.reshape(*input_ids.shape, self.cfg.d_model)

    def forward(
        self,
        input_ids: np.ndarray,
        kv_caches: Optional[List[LatentKVCache]] = None,
        update_moe_bias: bool = True,
    ) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
        h = self._lookup_embeddings(input_ids)
        for idx, (n1, attn, n2, moe) in enumerate(self.layers):
            c_i = None if kv_caches is None else kv_caches[idx]
            h = h + attn.forward(rms_norm_np(h, n1, self.cfg.rms_norm_eps), kv_cache=c_i)
            h = h + moe.forward(rms_norm_np(h, n2, self.cfg.rms_norm_eps), update_bias=update_moe_bias)
        hf = rms_norm_np(h, self.final_norm, self.cfg.rms_norm_eps)
        logits = _apply_v4_pair_np(self.lm_head_pair, hf)
        clir_p = self.reasoning_head.gate_probabilities(hf)
        return logits, clir_p, hf

    def generate_byte_stream_with_clir(
        self,
        prompt: str,
        max_new_bytes: int = 96,
        stop_on_newline: bool = True,
        corpus_path: Optional[Path] = None,
    ) -> Dict[str, Any]:
        if self.cfg.vocab_size != 256:
            raise ValueError("Byte-stream generation requires vocab_size == 256")
        prompt_bytes = list(prompt.encode("utf-8"))
        kv_caches = self.init_kv_caches()
        interceptor = ClobrMidThoughtInterceptor(prompt=prompt, corpus_path=corpus_path)

        logits, clir_p, _ = self.forward(np.array([prompt_bytes], dtype=np.int64), kv_caches=kv_caches, update_moe_bias=False)
        next_tok = int(np.argmax(logits[0, -1]))
        generated: List[int] = []
        peak_clir_gate = float(np.max(clir_p))

        steps = 0
        while steps < max_new_bytes:
            generated.append(next_tok)
            steps += 1
            if stop_on_newline and next_tok == ord("\n"):
                break

            decoded_gen = bytes(generated).decode("utf-8", errors="ignore")
            hit = interceptor.inspect_and_intercept(decoded_gen)
            if hit is not None:
                inj_str, ev = hit
                if ev.get("verified"):
                    splice_bytes = list(inj_str.encode("utf-8"))
                    feed_seq = [next_tok] + splice_bytes
                    generated.extend(splice_bytes)
                    logits, clir_step, _ = self.forward(np.array([feed_seq], dtype=np.int64), kv_caches=kv_caches, update_moe_bias=False)
                    peak_clir_gate = max(peak_clir_gate, float(np.max(clir_step)))
                    self.reasoning_head.record_verified_clir(ev["clir"], inj_str.strip())
                    next_tok = int(np.argmax(logits[0, -1]))
                    continue

            logits, clir_step, _ = self.forward(np.array([[next_tok]], dtype=np.int64), kv_caches=kv_caches, update_moe_bias=False)
            peak_clir_gate = max(peak_clir_gate, float(np.max(clir_step)))
            next_tok = int(np.argmax(logits[0, -1]))

        out_text = bytes(generated).decode("utf-8", errors="replace")
        minted = interceptor.finalize_sft_trajectories(out_text)
        return {
            "ok": True,
            "model": "clobrlm-v1.0-native",
            "prompt": prompt,
            "output_text": out_text.strip(),
            "full_text": (prompt + out_text).strip(),
            "generated_tokens": len(generated),
            "kv_cache_bytes": sum(c.nbytes for c in kv_caches),
            "kv_compression_factor": self.kv_compression_factor(),
            "peak_clir_gate_prob": round(peak_clir_gate, 4),
            "clir_interceptions": interceptor.events,
            "sft_trajectories_minted": minted,
            "head_seal": interceptor.head_seal,
            "expert_pager_stats": dict(self.expert_pager.stats),
        }

    def kv_compression_factor(self) -> float:
        return float(2 * self.cfg.n_heads * self.cfg.head_dim) / float(self.cfg.d_kv_latent + self.cfg.d_rope)

    def close(self) -> None:
        self.expert_pager.close()
        if self._tmp_dir is not None:
            self._tmp_dir.cleanup()
            self._tmp_dir = None

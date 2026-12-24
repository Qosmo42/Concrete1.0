"""Clobr v0.8 Full Causal LLM Checkpoint Sharder & Bounded-LRU NVMe Autoregressive Runner with Mid-Thought <clir> Interception."""
from __future__ import annotations
from collections import OrderedDict
from concurrent.futures import Future, ThreadPoolExecutor
import glob, hashlib, json, math, shutil, time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple
import numpy as np
from .hslq_metal import HAS_MLX_METAL, mx, nn

from .checkpoint_sharder import _pad_to_64, fast_randomized_svd
from .clir_interceptor import ClobrMidThoughtInterceptor
from .hslq_metal import compute_sqnr_db, fused_qknorm_rope_mlx, mmap_load_clbw_v4_page, write_clbw_v4_shard

LAYER_PROJS = ("q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj")
CAUSAL_ARCHS = {
    "Qwen3ForCausalLM",
    "Qwen2ForCausalLM",
    "LlamaForCausalLM",
    "MistralForCausalLM",
    "Gemma2ForCausalLM",
}
TOKENIZER_FILES = (
    "tokenizer.json",
    "tokenizer_config.json",
    "special_tokens_map.json",
    "vocab.json",
    "merges.txt",
    "added_tokens.json",
    "chat_template.jinja",
)


def discover_causal_checkpoint(model_search_dir: str) -> Optional[Path]:
    """Locate a real dense Causal Transformer checkpoint (e.g. Qwen3-1.7B, Llama, Qwen2.5) on local disk."""
    if not model_search_dir:
        return None
    root = Path(model_search_dir)
    if not root.exists():
        return None
    candidates: List[Tuple[int, int, Path]] = []
    cfg_paths = [root / "config.json"] if (root / "config.json").is_file() else [Path(p) for p in glob.glob(f"{root}/**/config.json", recursive=True)]
    for cp in cfg_paths:
        mdir = cp.parent
        try:
            cfg = json.loads(cp.read_text(encoding="utf-8"))
        except Exception:
            continue
        archs = set(cfg.get("architectures") or [])
        mtype = str(cfg.get("model_type") or "").lower()
        if not (archs & CAUSAL_ARCHS) and mtype not in ("qwen3", "qwen2", "llama", "mistral"):
            continue
        # Skip massive MoE checkpoints unless explicitly pointed directly at that folder
        if (cfg.get("num_experts") or cfg.get("num_local_experts")) and mdir != root:
            continue
        if not list(mdir.glob("*.safetensors")):
            continue
        n_layers = int(cfg.get("num_hidden_layers") or 999)
        h_size = int(cfg.get("hidden_size") or 9999)
        # Prefer compact 0.5B-4B real causal models for fast local NVMe sharding & interactive streaming
        prio = 0 if (h_size <= 2560 and n_layers <= 36) else 1
        candidates.append((prio, h_size * n_layers, mdir))
    if not candidates:
        return None
    candidates.sort(key=lambda x: (x[0], x[1]))
    return candidates[0][2]


class _SafetensorsReader:
    """Lazy multi-shard safetensors reader with transparent MLX affine dequantization (`mx.dequantize`)."""

    def __init__(self, model_dir: Path, cfg: Dict[str, Any]) -> None:
        self.model_dir = Path(model_dir)
        self.cfg = cfg
        q_cfg = cfg.get("quantization") or cfg.get("quantization_config") or {}
        self.q_group_size = int(q_cfg.get("group_size") or 64)
        self.q_bits = int(q_cfg.get("bits") or 4)
        idx_file = self.model_dir / "model.safetensors.index.json"
        if idx_file.is_file():
            idx_data = json.loads(idx_file.read_text(encoding="utf-8"))
            self.weight_map: Dict[str, str] = dict(idx_data.get("weight_map") or {})
        else:
            sf_files = sorted(p.name for p in self.model_dir.glob("*.safetensors"))
            self.weight_map = {}
            self._single_file = sf_files[0] if sf_files else ""
        self._loaded_files: "OrderedDict[str, Dict[str, mx.array]]" = OrderedDict()

    def _get_file_tensors(self, fname: str) -> Dict[str, mx.array]:
        if fname in self._loaded_files:
            self._loaded_files.move_to_end(fname)
            return self._loaded_files[fname]
        tensors = mx.load(str(self.model_dir / fname))
        self._loaded_files[fname] = tensors
        while len(self._loaded_files) > 2:
            self._loaded_files.popitem(last=False)
        return tensors

    def has_key(self, key: str) -> bool:
        if self.weight_map:
            return key in self.weight_map
        if not getattr(self, "_single_file", ""):
            return False
        return key in self._get_file_tensors(self._single_file)

    def get_raw(self, key: str) -> mx.array:
        fname = self.weight_map[key] if self.weight_map else self._single_file
        return self._get_file_tensors(fname)[key]

    def get_1d_f32(self, key: str) -> np.ndarray:
        arr = self.get_raw(key).astype(mx.float32)
        mx.eval(arr)
        return np.array(arr, dtype=np.float32)

    def get_matrix_f32(self, prefix: str, row_slice: Optional[Tuple[int, int]] = None) -> np.ndarray:
        w_key = f"{prefix}.weight"
        sc_key = f"{prefix}.scales"
        bi_key = f"{prefix}.biases"
        w = self.get_raw(w_key)
        if self.has_key(sc_key):
            sc = self.get_raw(sc_key)
            bi = self.get_raw(bi_key) if self.has_key(bi_key) else None
            if row_slice is not None:
                r0, r1 = row_slice
                w = w[r0:r1]
                sc = sc[r0:r1]
                if bi is not None:
                    bi = bi[r0:r1]
            mat = mx.dequantize(w, sc, bi, group_size=self.q_group_size, bits=self.q_bits).astype(mx.float32)
        else:
            if row_slice is not None:
                w = w[row_slice[0] : row_slice[1]]
            mat = w.astype(mx.float32)
        mx.eval(mat)
        return np.array(mat, dtype=np.float32)


def _shard_one_matrix_job(args: Tuple[Path, np.ndarray, bytes, int, float, int, int]) -> Dict[str, Any]:
    out_path, mat, seed_32b, rank, lattice_gain, max_int_k, lzma_preset = args
    padded, orig_r, orig_c = _pad_to_64(mat)
    eff_rank = min(rank, padded.shape[0] // 4, padded.shape[1] // 4)
    su, svh = (fast_randomized_svd(padded, rank=eff_rank, n_iter=1) if eff_rank > 0 else (None, None))
    st = write_clbw_v4_shard(
        out_path,
        padded,
        seed_32b,
        lattice_gain=lattice_gain,
        max_int_k=max_int_k,
        spectral_u=su,
        spectral_vh=svh,
        lzma_preset=lzma_preset,
    )
    st["orig_rows"] = orig_r
    st["orig_cols"] = orig_c
    st["orig_params"] = orig_r * orig_c
    st["orig_fp16_bytes"] = orig_r * orig_c * 2
    return st


def shard_causal_llm_checkpoint(
    source_model_dir: Path,
    target_clbw_dir: Path,
    proj_rank: int = 32,
    embed_rank: int = 32,
    lattice_gain: float = 3.05,
    max_int_k: int = 7,
    embed_chunk_rows: int = 16384,
    lzma_preset: int = 1,
    max_workers: int = 6,
    force: bool = False,
) -> Dict[str, Any]:
    """Convert an entire Causal Transformer checkpoint into 16 KiB .clbw v4 E8 NVMe pages."""
    target_clbw_dir = Path(target_clbw_dir)
    manifest_p = target_clbw_dir / "manifest.json"
    if manifest_p.is_file() and not force:
        try:
            existing = json.loads(manifest_p.read_text(encoding="utf-8"))
            if (
                existing.get("format") == "clobr-causal-clbw-v0.8"
                and int(existing.get("schema_rev") or 0) >= 3
                and (target_clbw_dir / "norms.npz").is_file()
            ):
                l_last = int(existing["num_hidden_layers"]) - 1
                if (target_clbw_dir / f"layer_{l_last:02d}" / "down_proj.clbw").is_file():
                    return existing
        except Exception:
            pass

    t0 = time.perf_counter()
    source_model_dir = Path(source_model_dir)
    cfg = json.loads((source_model_dir / "config.json").read_text(encoding="utf-8"))
    reader = _SafetensorsReader(source_model_dir, cfg)

    n_layers = int(cfg["num_hidden_layers"])
    hidden_size = int(cfg["hidden_size"])
    intermediate_size = int(cfg["intermediate_size"])
    n_heads = int(cfg["num_attention_heads"])
    n_kv_heads = int(cfg.get("num_key_value_heads") or n_heads)
    head_dim = int(cfg.get("head_dim") or (hidden_size // n_heads))
    rms_eps = float(cfg.get("rms_norm_eps") or 1e-6)
    rope_theta = float(cfg.get("rope_theta") or 10000.0)
    vocab_size = int(cfg["vocab_size"])
    tie_emb = bool(cfg.get("tie_word_embeddings", False)) or (not reader.has_key("lm_head.weight"))

    target_clbw_dir.mkdir(parents=True, exist_ok=True)
    (target_clbw_dir / "embed").mkdir(parents=True, exist_ok=True)
    if not tie_emb:
        (target_clbw_dir / "lm_head").mkdir(parents=True, exist_ok=True)

    for tf in TOKENIZER_FILES:
        src_tf = source_model_dir / tf
        if src_tf.is_file():
            shutil.copy2(src_tf, target_clbw_dir / tf)

    tot_params = 0
    tot_fp16_bytes = 0
    tot_clbw_bytes = 0
    tot_nvme_aligned = 0
    shard_merkles: List[str] = []
    total_clbw_files = 0

    # 1. Shard token embeddings (striped into 16,384-row .clbw v4 E8 NVMe pages)
    embed_blocks: List[Dict[str, Any]] = []
    emb_jobs = []
    for r0 in range(0, vocab_size, embed_chunk_rows):
        r1 = min(vocab_size, r0 + embed_chunk_rows)
        bi = len(emb_jobs)
        mat = reader.get_matrix_f32("model.embed_tokens", row_slice=(r0, r1))
        seed = hashlib.sha256(f"clobr-v08-embed-{bi}-{r0}-{r1}".encode("utf-8")).digest()
        emb_jobs.append((bi, r0, r1, (target_clbw_dir / "embed" / f"embed_{bi:02d}.clbw", mat, seed, embed_rank, lattice_gain, max_int_k, lzma_preset)))

    with ThreadPoolExecutor(max_workers=min(max_workers, max(1, len(emb_jobs)))) as pool:
        futs = [(bi, r0, r1, pool.submit(_shard_one_matrix_job, job)) for bi, r0, r1, job in emb_jobs]
        for bi, r0, r1, fut in futs:
            st = fut.result()
            embed_blocks.append({"block": bi, "row_start": r0, "row_end": r1, "valid_rows": r1 - r0, "merkle": st["merkle"]})
            tot_params += st["orig_params"]
            tot_fp16_bytes += st["orig_fp16_bytes"]
            tot_clbw_bytes += st["compressed_bytes"]
            tot_nvme_aligned += st["nvme_aligned_bytes"]
            shard_merkles.append(st["merkle"])
            total_clbw_files += 1
    del emb_jobs

    # 2. Optional untied lm_head shards
    head_blocks: List[Dict[str, Any]] = []
    if not tie_emb:
        hd_jobs = []
        for r0 in range(0, vocab_size, embed_chunk_rows):
            r1 = min(vocab_size, r0 + embed_chunk_rows)
            bi = len(hd_jobs)
            mat = reader.get_matrix_f32("lm_head", row_slice=(r0, r1))
            seed = hashlib.sha256(f"clobr-v08-lmhead-{bi}-{r0}-{r1}".encode("utf-8")).digest()
            hd_jobs.append((bi, r0, r1, (target_clbw_dir / "lm_head" / f"head_{bi:02d}.clbw", mat, seed, embed_rank, lattice_gain, max_int_k, lzma_preset)))
        with ThreadPoolExecutor(max_workers=min(max_workers, max(1, len(hd_jobs)))) as pool:
            futs = [(bi, r0, r1, pool.submit(_shard_one_matrix_job, job)) for bi, r0, r1, job in hd_jobs]
            for bi, r0, r1, fut in futs:
                st = fut.result()
                head_blocks.append({"block": bi, "row_start": r0, "row_end": r1, "valid_rows": r1 - r0, "merkle": st["merkle"]})
                tot_params += st["orig_params"]
                tot_fp16_bytes += st["orig_fp16_bytes"]
                tot_clbw_bytes += st["compressed_bytes"]
                tot_nvme_aligned += st["nvme_aligned_bytes"]
                shard_merkles.append(st["merkle"])
                total_clbw_files += 1
        del hd_jobs

    # 3. Shard all L Transformer layers (7 projections/layer -> L*7 .clbw v4 16 KiB NVMe pages) + collect norms/biases
    norms_dict: Dict[str, np.ndarray] = {}
    norms_dict["final_norm"] = reader.get_1d_f32("model.norm.weight")
    tot_params += norms_dict["final_norm"].size
    tot_fp16_bytes += norms_dict["final_norm"].size * 2

    sample_sqnr_db = 0.0
    layer_shapes: Dict[str, List[int]] = {}

    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        for l_idx in range(n_layers):
            ldir = target_clbw_dir / f"layer_{l_idx:02d}"
            ldir.mkdir(parents=True, exist_ok=True)
            l_pref = f"model.layers.{l_idx}"

            in_n = reader.get_1d_f32(f"{l_pref}.input_layernorm.weight")
            post_n = reader.get_1d_f32(f"{l_pref}.post_attention_layernorm.weight")
            norms_dict[f"L{l_idx}.in_norm"] = in_n
            norms_dict[f"L{l_idx}.post_norm"] = post_n
            tot_params += in_n.size + post_n.size
            tot_fp16_bytes += (in_n.size + post_n.size) * 2

            for qk_nm in ("q_norm", "k_norm"):
                qk_key = f"{l_pref}.self_attn.{qk_nm}.weight"
                if reader.has_key(qk_key):
                    arr_qk = reader.get_1d_f32(qk_key)
                    norms_dict[f"L{l_idx}.{qk_nm}"] = arr_qk
                    tot_params += arr_qk.size
                    tot_fp16_bytes += arr_qk.size * 2

            proj_map = {
                "q_proj": f"{l_pref}.self_attn.q_proj",
                "k_proj": f"{l_pref}.self_attn.k_proj",
                "v_proj": f"{l_pref}.self_attn.v_proj",
                "o_proj": f"{l_pref}.self_attn.o_proj",
                "gate_proj": f"{l_pref}.mlp.gate_proj",
                "up_proj": f"{l_pref}.mlp.up_proj",
                "down_proj": f"{l_pref}.mlp.down_proj",
            }
            layer_futs = []
            l0_q_ref: Optional[np.ndarray] = None
            for pn in LAYER_PROJS:
                full_pref = proj_map[pn]
                mat = reader.get_matrix_f32(full_pref)
                if l_idx == 0:
                    layer_shapes[pn] = [int(mat.shape[0]), int(mat.shape[1])]
                    if pn == "q_proj":
                        l0_q_ref = mat
                bias_key = f"{full_pref}.bias"
                if reader.has_key(bias_key):
                    b_arr = reader.get_1d_f32(bias_key)
                    norms_dict[f"L{l_idx}.{pn}_bias"] = b_arr
                    tot_params += b_arr.size
                    tot_fp16_bytes += b_arr.size * 2
                p_seed = hashlib.sha256(f"clobr-v08-L{l_idx}-{pn}".encode("utf-8")).digest()
                out_p = ldir / f"{pn}.clbw"
                layer_futs.append((pn, out_p, pool.submit(_shard_one_matrix_job, (out_p, mat, p_seed, proj_rank, lattice_gain, max_int_k, lzma_preset))))

            for pn, out_p, fut in layer_futs:
                st = fut.result()
                tot_params += st["orig_params"]
                tot_fp16_bytes += st["orig_fp16_bytes"]
                tot_clbw_bytes += st["compressed_bytes"]
                tot_nvme_aligned += st["nvme_aligned_bytes"]
                shard_merkles.append(st["merkle"])
                total_clbw_files += 1
                if l_idx == 0 and pn == "q_proj" and l0_q_ref is not None:
                    pg, anc = mmap_load_clbw_v4_page(out_p)
                    w_hat = pg.reconstruct_full_weights_np()
                    if anc is not None:
                        w_hat = w_hat + np.array((anc[0] @ anc[1]).T, dtype=np.float32)
                    sample_sqnr_db = compute_sqnr_db(l0_q_ref, w_hat[: l0_q_ref.shape[0], : l0_q_ref.shape[1]])

    norms_path = target_clbw_dir / "norms.npz"
    np.savez(str(norms_path), **norms_dict)
    norms_bytes = norms_path.stat().st_size
    tot_clbw_bytes += norms_bytes

    eos_raw = cfg.get("eos_token_id", 151645)
    eos_ids = [int(x) for x in eos_raw] if isinstance(eos_raw, list) else [int(eos_raw)]
    if 151645 not in eos_ids and str(cfg.get("model_type", "")).lower().startswith("qwen"):
        eos_ids.extend([151645, 151643])

    checkpoint_merkle = hashlib.blake2b("|".join(shard_merkles).encode("utf-8"), digest_size=32).hexdigest()
    manifest = {
        "format": "clobr-causal-clbw-v0.8",
        "schema_rev": 3,
        "source_model_name": source_model_dir.name,
        "model_type": str(cfg.get("model_type") or "causal_lm"),
        "architectures": cfg.get("architectures") or ["CausalLM"],
        "num_hidden_layers": n_layers,
        "hidden_size": hidden_size,
        "intermediate_size": intermediate_size,
        "num_attention_heads": n_heads,
        "num_key_value_heads": n_kv_heads,
        "head_dim": head_dim,
        "rms_norm_eps": rms_eps,
        "rope_theta": rope_theta,
        "vocab_size": vocab_size,
        "tie_word_embeddings": tie_emb,
        "eos_token_ids": sorted(set(eos_ids)),
        "embed_chunk_rows": embed_chunk_rows,
        "embed_blocks": embed_blocks,
        "head_blocks": head_blocks if not tie_emb else embed_blocks,
        "layer_proj_shapes": layer_shapes,
        "clbw_pages_total": total_clbw_files,
        "proj_rank_anchor": proj_rank,
        "lattice_gain": lattice_gain,
        "max_int_k": max_int_k,
        "total_params": tot_params,
        "fp16_mib": round(tot_fp16_bytes / 1048576.0, 2),
        "clbw_total_mib": round(tot_clbw_bytes / 1048576.0, 2),
        "nvme_aligned_mib": round(tot_nvme_aligned / 1048576.0, 2),
        "avg_bits_per_weight": round((tot_clbw_bytes * 8.0) / max(1, tot_params), 3),
        "compression_vs_fp16": round(tot_fp16_bytes / max(1, tot_clbw_bytes), 2),
        "layer0_q_proj_sqnr_db": sample_sqnr_db,
        "checkpoint_merkle_root": checkpoint_merkle,
        "shard_elapsed_sec": round(time.perf_counter() - t0, 2),
    }
    manifest_p.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


class ClobrCausalLayerLRU:
    """Bounded Unified-Memory LRU window streaming 7-projection Transformer layers off NVMe with cyclic lookahead DMA."""

    def __init__(self, checkpoint_dir: Path, num_layers: int, max_resident_layers: int = 6) -> None:
        self.checkpoint_dir = Path(checkpoint_dir)
        self.num_layers = num_layers
        self.max_resident = max(1, min(max_resident_layers, num_layers))
        self._resident: "OrderedDict[int, Dict[str, Tuple[Any, Any]]]" = OrderedDict()
        self._inflight: Dict[int, Future] = {}
        self._dma_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="clobr-causal-lru")
        self._proj_pool = ThreadPoolExecutor(max_workers=7, thread_name_prefix="clobr-proj-mmap")
        self.nvme_layer_loads = 0
        self.lru_evictions = 0
        self.prefetch_hits = 0
        self.cache_hits = 0

    def _mmap_layer(self, layer_idx: int) -> Dict[str, Tuple[Any, Any]]:
        ldir = self.checkpoint_dir / f"layer_{layer_idx:02d}"
        futs = {pn: self._proj_pool.submit(mmap_load_clbw_v4_page, ldir / f"{pn}.clbw") for pn in LAYER_PROJS}
        return {pn: f.result() for pn, f in futs.items()}

    def prefetch_layer(self, layer_idx: int) -> None:
        if self.max_resident >= self.num_layers and len(self._resident) == self.num_layers:
            return
        if layer_idx not in self._resident and layer_idx not in self._inflight:
            self._inflight[layer_idx] = self._dma_pool.submit(self._mmap_layer, layer_idx)

    def get_layer(self, layer_idx: int) -> Dict[str, Tuple[Any, Any]]:
        if layer_idx in self._resident:
            self._resident.move_to_end(layer_idx)
            self.cache_hits += 1
            return self._resident[layer_idx]
        fut = self._inflight.pop(layer_idx, None)
        if fut is not None:
            projs = fut.result()
            self.prefetch_hits += 1
        else:
            projs = self._mmap_layer(layer_idx)
        self.nvme_layer_loads += 1
        self._resident[layer_idx] = projs
        self._resident.move_to_end(layer_idx)
        while len(self._resident) > self.max_resident:
            self._resident.popitem(last=False)
            self.lru_evictions += 1
        return projs

    def active_resident_ram_mib(self) -> float:
        total_b = 0
        for projs in self._resident.values():
            for pg, anc in projs.values():
                total_b += int(getattr(pg, 'resident_bytes', 0))
                if anc is not None:
                    total_b += int(anc[0].nbytes + anc[1].nbytes)
        return round(total_b / 1048576.0, 2)


def _apply_clbw_linear(pair: Tuple[Any, Any], x: mx.array, out_dim: int, bias: Optional[mx.array] = None) -> mx.array:
    page, anchor = pair
    y = page(x)
    if anchor is not None:
        y = y + (x @ anchor[0]) @ anchor[1]
    if y.shape[-1] != out_dim:
        y = y[..., :out_dim]
    if bias is not None:
        y = y + bias
    return y


def _rms_norm_w(x: mx.array, weight: mx.array, eps: float) -> mx.array:
    xf = x.astype(mx.float32)
    normed = xf * mx.rsqrt(mx.mean(xf * xf, axis=-1, keepdims=True) + eps)
    return normed * weight


class _FallbackByteTokenizer:
    """Zero-dependency UTF-8 fallback tokenizer used only when `transformers` or `tokenizer.json` is absent."""

    def __init__(self, vocab_size: int = 512) -> None:
        self.vocab_size = vocab_size
        self.eos_token_id = 2

    def encode(self, text: str, add_special_tokens: bool = False) -> List[int]:
        return [int(b) for b in text.encode("utf-8")]

    def decode(self, ids: List[int], skip_special_tokens: bool = True) -> str:
        raw = bytes(int(i) & 0xFF for i in ids if 0 <= int(i) < 256)
        return raw.decode("utf-8", errors="replace")


class ClobrCausalLLMRunner:
    """Autoregressive Causal LLM Runner streaming .clbw v4 E8 NVMe pages through a bounded Unified-Memory Layer LRU."""

    def __init__(self, clbw_dir: Path, max_resident_layers: int = 6) -> None:
        self.clbw_dir = Path(clbw_dir)
        self.manifest = json.loads((self.clbw_dir / "manifest.json").read_text(encoding="utf-8"))
        self.n_layers = int(self.manifest["num_hidden_layers"])
        self.hidden_size = int(self.manifest["hidden_size"])
        self.intermediate_size = int(self.manifest["intermediate_size"])
        self.n_heads = int(self.manifest["num_attention_heads"])
        self.n_kv_heads = int(self.manifest["num_key_value_heads"])
        self.head_dim = int(self.manifest["head_dim"])
        self.rms_eps = float(self.manifest["rms_norm_eps"])
        self.rope_theta = float(self.manifest["rope_theta"])
        self.vocab_size = int(self.manifest["vocab_size"])
        self.tie_emb = bool(self.manifest["tie_word_embeddings"])
        self.eos_ids = set(int(x) for x in (self.manifest.get("eos_token_ids") or []))
        self.chunk_rows = int(self.manifest["embed_chunk_rows"])

        self.rope = nn.RoPE(self.head_dim, base=self.rope_theta)
        self.layer_lru = ClobrCausalLayerLRU(self.clbw_dir, num_layers=self.n_layers, max_resident_layers=max_resident_layers)

        # Load compact 1D RMSNorm & optional QK-Norm / bias vectors
        npz = np.load(str(self.clbw_dir / "norms.npz"))
        self.norms: Dict[str, mx.array] = {k: mx.array(npz[k], dtype=mx.float32) for k in npz.files}
        mx.eval(*self.norms.values())

        # Load striped .clbw v4 E8 token embedding pages (packed uint32 E8 vectors — zero FP16 embedding table!)
        self.embed_blocks_meta = list(self.manifest["embed_blocks"])
        with ThreadPoolExecutor(max_workers=min(8, max(1, len(self.embed_blocks_meta)))) as pool:
            efuts = [pool.submit(mmap_load_clbw_v4_page, self.clbw_dir / "embed" / f"embed_{b['block']:02d}.clbw") for b in self.embed_blocks_meta]
            self.embed_shards: List[Tuple[Any, Any]] = [f.result() for f in efuts]

        if self.tie_emb:
            self.head_blocks_meta = self.embed_blocks_meta
            self.head_shards = self.embed_shards
        else:
            self.head_blocks_meta = list(self.manifest["head_blocks"])
            with ThreadPoolExecutor(max_workers=min(8, max(1, len(self.head_blocks_meta)))) as pool:
                hfuts = [pool.submit(mmap_load_clbw_v4_page, self.clbw_dir / "lm_head" / f"head_{b['block']:02d}.clbw") for b in self.head_blocks_meta]
                self.head_shards = [f.result() for f in hfuts]

        self.tokenizer = self._load_tokenizer()

    def _load_tokenizer(self) -> Any:
        if (self.clbw_dir / "tokenizer_config.json").is_file() or (self.clbw_dir / "tokenizer.json").is_file():
            try:
                from transformers import AutoTokenizer
                return AutoTokenizer.from_pretrained(str(self.clbw_dir), local_files_only=True)
            except Exception:
                pass
        return _FallbackByteTokenizer(self.vocab_size)

    def embed_tokens(self, token_ids: List[int]) -> mx.array:
        """Decode token embeddings on the fly from 128-row Hadamard+E8 .clbw v4 blocks without an FP16 table."""
        unique_vecs: Dict[int, mx.array] = {}
        by_block: Dict[int, List[Tuple[int, int]]] = {}
        for tid in set(token_ids):
            clamped = max(0, min(self.vocab_size - 1, int(tid)))
            bi = clamped // self.chunk_rows
            local_r = clamped - (bi * self.chunk_rows)
            by_block.setdefault(bi, []).append((tid, local_r))

        for bi, pairs in by_block.items():
            pg, anc = self.embed_shards[bi]
            decoded = pg.decode_rows_mlx([lr for _, lr in pairs], anchor=anc)
            for idx, (orig_tid, _) in enumerate(pairs):
                unique_vecs[orig_tid] = decoded[idx, : self.hidden_size]

        rows = [unique_vecs[tid] for tid in token_ids]
        return mx.stack(rows, axis=0)[None, :, :]  # (1, T, hidden_size)

    def _compute_lm_head_logits(self, h_last_2d: mx.array) -> mx.array:
        """Stream hidden state (1, D) across striped .clbw v4 E8 LM head shards via 32-lane SIMD Metal E8 GEMV."""
        pieces = []
        for meta, pair in zip(self.head_blocks_meta, self.head_shards):
            valid_r = int(meta["valid_rows"])
            pieces.append(_apply_clbw_linear(pair, h_last_2d, valid_r))
        return mx.concatenate(pieces, axis=-1)  # (1, vocab_size)

    def forward_step(
        self,
        token_ids: List[int],
        kv_cache: List[Optional[Tuple[mx.array, mx.array]]],
        past_len: int,
    ) -> mx.array:
        """Advance all L Transformer layers off NVMe through bounded Layer LRU, update KV cache, and return last-token logits."""
        T = len(token_ids)
        h = self.embed_tokens(token_ids)  # (1, T, D)

        has_fast_sdpa = hasattr(mx, "fast") and hasattr(mx.fast, "scaled_dot_product_attention")
        sdpa_mask: Any = None
        fallback_mask: Optional[mx.array] = None
        if T > 1:
            if has_fast_sdpa and past_len == 0:
                sdpa_mask = "causal"
            else:
                total_k = past_len + T
                q_pos = mx.arange(past_len, past_len + T)[:, None]
                k_pos = mx.arange(0, total_k)[None, :]
                sdpa_mask = (q_pos >= k_pos)
                fallback_mask = mx.where(k_pos <= q_pos, 0.0, -1e9).astype(mx.float32)

        q_out_dim = self.n_heads * self.head_dim
        kv_out_dim = self.n_kv_heads * self.head_dim
        scale = self.head_dim ** -0.5

        self.layer_lru.prefetch_layer(0)
        for l_idx in range(self.n_layers):
            self.layer_lru.prefetch_layer((l_idx + 1) % self.n_layers)
            projs = self.layer_lru.get_layer(l_idx)

            hn = _rms_norm_w(h, self.norms[f"L{l_idx}.in_norm"], self.rms_eps)
            qb = self.norms.get(f"L{l_idx}.q_proj_bias")
            kb = self.norms.get(f"L{l_idx}.k_proj_bias")
            vb = self.norms.get(f"L{l_idx}.v_proj_bias")

            q = _apply_clbw_linear(projs["q_proj"], hn, q_out_dim, qb).reshape(1, T, self.n_heads, self.head_dim)
            k = _apply_clbw_linear(projs["k_proj"], hn, kv_out_dim, kb).reshape(1, T, self.n_kv_heads, self.head_dim)
            v = _apply_clbw_linear(projs["v_proj"], hn, kv_out_dim, vb).reshape(1, T, self.n_kv_heads, self.head_dim)

            q_norm_w = self.norms.get(f"L{l_idx}.q_norm")
            k_norm_w = self.norms.get(f"L{l_idx}.k_norm")
            q = fused_qknorm_rope_mlx(q, q_norm_w, self.rms_eps, self.rope_theta, past_len)
            k = fused_qknorm_rope_mlx(k, k_norm_w, self.rms_eps, self.rope_theta, past_len)
            v = v.transpose(0, 2, 1, 3)

            if kv_cache[l_idx] is not None:
                kp, vp = kv_cache[l_idx]
                k = mx.concatenate([kp, k], axis=2)
                v = mx.concatenate([vp, v], axis=2)
            kv_cache[l_idx] = (k, v)

            if has_fast_sdpa:
                attn = mx.fast.scaled_dot_product_attention(q, k, v, scale=scale, mask=sdpa_mask)
            else:
                if self.n_kv_heads != self.n_heads:
                    rep = self.n_heads // self.n_kv_heads
                    k_exp = mx.repeat(k, rep, axis=1)
                    v_exp = mx.repeat(v, rep, axis=1)
                else:
                    k_exp, v_exp = k, v
                scores = (q @ k_exp.transpose(0, 1, 3, 2)) * scale
                if fallback_mask is not None:
                    scores = scores + fallback_mask
                attn = mx.softmax(scores, axis=-1) @ v_exp

            attn_flat = attn.transpose(0, 2, 1, 3).reshape(1, T, q_out_dim)
            h = h + _apply_clbw_linear(projs["o_proj"], attn_flat, self.hidden_size)

            hm = _rms_norm_w(h, self.norms[f"L{l_idx}.post_norm"], self.rms_eps)
            gate = nn.silu(_apply_clbw_linear(projs["gate_proj"], hm, self.intermediate_size))
            up = _apply_clbw_linear(projs["up_proj"], hm, self.intermediate_size)
            h = h + _apply_clbw_linear(projs["down_proj"], gate * up, self.hidden_size)
            # Materialize per-layer residual & KV slice so evicted LRU layer buffers free cleanly
            mx.eval(h, kv_cache[l_idx][0], kv_cache[l_idx][1])

        h_last = _rms_norm_w(h[:, -1, :], self.norms["final_norm"], self.rms_eps)
        logits = self._compute_lm_head_logits(h_last)
        mx.eval(logits)
        return logits[0]

    @staticmethod
    def _sample_token(
        logits_1d: mx.array,
        temperature: float = 0.0,
        top_p: float = 0.9,
        recent_ids: Optional[List[int]] = None,
        repetition_penalty: float = 1.08,
    ) -> int:
        if recent_ids and repetition_penalty > 1.001:
            arr = np.array(logits_1d, dtype=np.float32)
            for rid in set(recent_ids[-32:]):
                if 0 <= rid < arr.size:
                    arr[rid] = (arr[rid] / repetition_penalty) if arr[rid] > 0 else (arr[rid] * repetition_penalty)
            logits_1d = mx.array(arr, dtype=mx.float32)
        if temperature <= 1e-5:
            return int(mx.argmax(logits_1d).item())
        scaled = logits_1d / float(temperature)
        probs = np.array(mx.softmax(scaled), dtype=np.float64)
        order = np.argsort(probs)[::-1]
        sorted_p = probs[order]
        csum = np.cumsum(sorted_p)
        cutoff = int(np.searchsorted(csum, top_p)) + 1
        top_idx = order[: max(1, min(cutoff, 64))]
        top_p_vals = probs[top_idx]
        top_p_vals = top_p_vals / np.sum(top_p_vals)
        return int(np.random.choice(top_idx, p=top_p_vals))

    def format_prompt(self, prompt: str, enable_clir_system: bool = True, assistant_prefix: str = "") -> str:
        sys_msg = (
            "You are ClobrLM, an open-source reasoning LLM running on .clbw E8 NVMe shards with an inline ClobrLang (CLIR) VM. "
            "Whenever a prompt involves math, vectors, or exact verification, emit ONE postfix <clir> ... !emit </clir> block first "
            "(valid ops: numbers, [a,b,c], ->var, $var, +, -, *, /, ^, sqrt, ln, exp, sum, mean, dot, norm2, cos_sim, dup, swap, ==, <, >, ?assert, !emit); "
            "the runtime automatically injects ` ⊨ value` right after </clir>, and then you state the final answer concisely.\n"
            "Examples:\n"
            "User: Compute dot([3,4,12], [6,8,24]).\n"
            "Assistant: <clir> [3,4,12] [6,8,24] dot dup 338 == ?assert !emit </clir> ⊨ 338\nThe dot product is 338.\n"
            "User: What is sqrt(144) + 25?\n"
            "Assistant: <clir> 144 sqrt 25 + !emit </clir> ⊨ 37\nThe result is 37."
        )
        if hasattr(self.tokenizer, "apply_chat_template"):
            msgs = []
            if enable_clir_system:
                msgs.append({"role": "system", "content": sys_msg})
            msgs.append({"role": "user", "content": prompt})
            try:
                rendered = self.tokenizer.apply_chat_template(
                    msgs, tokenize=False, add_generation_prompt=True, enable_thinking=False
                )
                return rendered + assistant_prefix
            except TypeError:
                try:
                    rendered = self.tokenizer.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)
                    return rendered + assistant_prefix
                except Exception:
                    pass
        return (f"{sys_msg}\nUser: {prompt}\nAssistant: " if enable_clir_system else prompt) + assistant_prefix

    def generate(
        self,
        prompt: str,
        max_new_tokens: int = 72,
        temperature: float = 0.0,
        enable_clir_interceptor: bool = True,
        enable_clir_system: bool = True,
        assistant_prefix: str = "",
        corpus_path: Optional[Path] = None,
        parent_seal: str = "0" * 32,
        repair_fn: Optional[Callable[[str, str], Optional[str]]] = None,
    ) -> Dict[str, Any]:
        """Run live NVMe-streamed autoregressive generation with inline Mid-Thought `<clir>` interception & KV injection."""
        t0 = time.perf_counter()
        loads_before = self.layer_lru.nvme_layer_loads
        evict_before = self.layer_lru.lru_evictions
        pf_before = self.layer_lru.prefetch_hits

        formatted = self.format_prompt(prompt, enable_clir_system=enable_clir_system, assistant_prefix=assistant_prefix)
        prompt_ids = list(self.tokenizer.encode(formatted, add_special_tokens=False))
        if not prompt_ids:
            prompt_ids = [1]

        kv_cache: List[Optional[Tuple[mx.array, mx.array]]] = [None] * self.n_layers
        past_len = 0

        # Prefill prompt through bounded NVMe Layer LRU
        t_pf = time.perf_counter()
        logits = self.forward_step(prompt_ids, kv_cache, past_len=0)
        past_len += len(prompt_ids)
        prefill_ms = round((time.perf_counter() - t_pf) * 1000.0, 2)

        generated_ids: List[int] = []
        decoded_text = assistant_prefix
        interceptor = (
            ClobrMidThoughtInterceptor(
                prompt=prompt,
                corpus_path=corpus_path,
                parent_seal=parent_seal,
                repair_fn=repair_fn,
            )
            if enable_clir_interceptor
            else None
        )

        # Check if assistant_prefix itself already closed a <clir>...</clir> span
        if interceptor is not None:
            hit0 = interceptor.inspect_and_intercept(decoded_text)
            if hit0 is not None:
                inj_str, _ = hit0
                inj_ids = list(self.tokenizer.encode(inj_str, add_special_tokens=False))
                if inj_ids:
                    logits = self.forward_step(inj_ids, kv_cache, past_len=past_len)
                    past_len += len(inj_ids)
                    generated_ids.extend(inj_ids)
                    decoded_text += inj_str

        t_dec = time.perf_counter()
        sampled_steps = 0
        for _ in range(max_new_tokens):
            next_id = self._sample_token(logits, temperature=temperature, recent_ids=generated_ids)
            if next_id in self.eos_ids:
                break
            prev_text = decoded_text
            generated_ids.append(next_id)
            sampled_steps += 1
            decoded_text = assistant_prefix + self.tokenizer.decode(generated_ids, skip_special_tokens=True)

            # Mid-Thought <clir> Token Interceptor: splice ` ⊨ value` directly after `</clir>` in the live KV stream!
            if interceptor is not None:
                hit = interceptor.inspect_and_intercept(decoded_text)
                if hit is not None:
                    inj_str, _ev = hit
                    new_piece = decoded_text[len(prev_text) :]
                    close_pos = decoded_text.rfind("</clir>")
                    if close_pos >= len(prev_text):
                        rel_end = (close_pos + len("</clir>")) - len(prev_text)
                        spliced_piece = new_piece[:rel_end] + inj_str + new_piece[rel_end:]
                        splice_ids = list(self.tokenizer.encode(spliced_piece, add_special_tokens=False))
                    else:
                        splice_ids = [next_id] + list(self.tokenizer.encode(inj_str, add_special_tokens=False))
                    generated_ids.pop()
                    generated_ids.extend(splice_ids)
                    logits = self.forward_step(splice_ids, kv_cache, past_len=past_len)
                    past_len += len(splice_ids)
                    decoded_text = assistant_prefix + self.tokenizer.decode(generated_ids, skip_special_tokens=True)
                    interceptor.cursor = len(decoded_text)
                    continue

            if sampled_steps >= max_new_tokens:
                break
            logits = self.forward_step([next_id], kv_cache, past_len=past_len)
            past_len += 1

        decode_ms = round((time.perf_counter() - t_dec) * 1000.0, 2)
        total_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        minted_sft = interceptor.finalize_sft_trajectories(decoded_text) if interceptor is not None else 0

        return {
            "ok": True,
            "model": self.manifest["source_model_name"],
            "layers_total": self.n_layers,
            "max_resident_layers_lru": self.layer_lru.max_resident,
            "active_layer_lru_ram_mib": self.layer_lru.active_resident_ram_mib(),
            "prompt_tokens": len(prompt_ids),
            "generated_tokens": len(generated_ids),
            "prefill_ms": prefill_ms,
            "decode_ms": decode_ms,
            "total_ms": total_ms,
            "tokens_per_sec": round((max(1, len(generated_ids)) * 1000.0) / max(1.0, decode_ms), 2),
            "nvme_layer_page_ins": self.layer_lru.nvme_layer_loads - loads_before,
            "lru_layer_evictions": self.layer_lru.lru_evictions - evict_before,
            "lookahead_prefetch_hits": self.layer_lru.prefetch_hits - pf_before,
            "output_text": decoded_text.strip(),
            "clir_interceptions": interceptor.events if interceptor is not None else [],
            "sft_trajectories_minted": minted_sft,
            "head_clir_seal": interceptor.head_seal if interceptor is not None else parent_seal,
        }


def _build_synthetic_micro_causal_checkpoint(out_dir: Path) -> Path:
    """Create a tiny valid safetensors causal checkpoint if no real local HF model directory is provided."""
    ckpt = out_dir / "_synthetic_causal_ckpt"
    if (ckpt / "config.json").is_file() and (ckpt / "model.safetensors").is_file():
        return ckpt
    ckpt.mkdir(parents=True, exist_ok=True)
    cfg = {
        "architectures": ["Qwen3ForCausalLM"],
        "model_type": "qwen3",
        "num_hidden_layers": 4,
        "hidden_size": 256,
        "intermediate_size": 512,
        "num_attention_heads": 4,
        "num_key_value_heads": 2,
        "head_dim": 64,
        "rms_norm_eps": 1e-6,
        "rope_theta": 10000.0,
        "vocab_size": 256,
        "tie_word_embeddings": True,
        "eos_token_id": 2,
    }
    (ckpt / "config.json").write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    rng = np.random.default_rng(202608)
    tensors: Dict[str, mx.array] = {
        "model.embed_tokens.weight": mx.array((rng.standard_normal((256, 256)) * 0.04).astype(np.float16)),
        "model.norm.weight": mx.ones((256,), dtype=mx.float16),
    }
    for l_idx in range(4):
        lp = f"model.layers.{l_idx}"
        tensors[f"{lp}.input_layernorm.weight"] = mx.ones((256,), dtype=mx.float16)
        tensors[f"{lp}.post_attention_layernorm.weight"] = mx.ones((256,), dtype=mx.float16)
        tensors[f"{lp}.self_attn.q_norm.weight"] = mx.ones((64,), dtype=mx.float16)
        tensors[f"{lp}.self_attn.k_norm.weight"] = mx.ones((64,), dtype=mx.float16)
        tensors[f"{lp}.self_attn.q_proj.weight"] = mx.array((rng.standard_normal((256, 256)) * 0.03).astype(np.float16))
        tensors[f"{lp}.self_attn.k_proj.weight"] = mx.array((rng.standard_normal((128, 256)) * 0.03).astype(np.float16))
        tensors[f"{lp}.self_attn.v_proj.weight"] = mx.array((rng.standard_normal((128, 256)) * 0.03).astype(np.float16))
        tensors[f"{lp}.self_attn.o_proj.weight"] = mx.array((rng.standard_normal((256, 256)) * 0.03).astype(np.float16))
        tensors[f"{lp}.mlp.gate_proj.weight"] = mx.array((rng.standard_normal((512, 256)) * 0.03).astype(np.float16))
        tensors[f"{lp}.mlp.up_proj.weight"] = mx.array((rng.standard_normal((512, 256)) * 0.03).astype(np.float16))
        tensors[f"{lp}.mlp.down_proj.weight"] = mx.array((rng.standard_normal((256, 512)) * 0.03).astype(np.float16))
    mx.save_safetensors(str(ckpt / "model.safetensors"), tensors)
    return ckpt

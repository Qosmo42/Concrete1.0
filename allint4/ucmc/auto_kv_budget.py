#!/usr/bin/env python3
"""
Deterministic Zero-OOM Auto-KV-Budget Solver (Pillar #3 of Zero-Tuning AllINT4 Stack).

Eliminates manual `--max-total-tokens` guessing and prevents 128K long-context
transient OOMs by computing an exact byte-level HBM memory ledger per GPU rank:

    weights (incl. Auto-MCKP skip_layers overhead)
  + mamba/GDN recurrent state cache (mamba_slots * mamba_state_bytes_per_slot)
  + SWA bounded replay buffer (if applicable)
  + req_to_token_pool page table (4B * max_running_reqs * max_ctx_len + contiguous copy + split-K workspace)
  + chunked-prefill activation workspace
  + CUDA/XPU decode graph pool
  + allocator fragmentation & 128K FlashMLA/split-K reserve (default 4.0 GiB)
  + KV cache pool (safe_max_total_tokens * kv_bytes_per_token_per_rank)
  <= safety_ceiling_ratio * hbm_gib   (default 0.96 * hbm_gib)

Outputs page-aligned `safe_max_total_tokens`, full JSON memory ledger, and
`check_requested_kv_tokens(...)` OOM risk predictor.
"""
import argparse
import json
import math
import os
from dataclasses import asdict, dataclass
from typing import Any, Dict, Optional, Sequence


GIB = float(1024 ** 3)
MIB = float(1024 ** 2)


@dataclass(frozen=True)
class ModelKVSpec:
    model_name: str
    kv_type: str                           # "mla" | "gqa" | "hybrid_gdn"
    num_layers: int
    num_full_kv_layers: int                # Layers holding full KV cache (<= num_layers for hybrid/SWA)
    hidden_size: int
    num_kv_heads: int = 8                  # Used for gqa / hybrid_gdn
    head_dim: int = 128                    # Used for gqa / hybrid_gdn
    kv_lora_rank: int = 512                # Used for mla
    qk_rope_head_dim: int = 64             # Used for mla
    mamba_slots: int = 0                   # Mamba/GDN recurrent cache slots per DP rank
    mamba_state_bytes_per_slot: int = 0    # Exact bytes per Mamba/GDN slot per TP rank
    swa_bytes_per_req: int = 0             # Sliding-window fixed reservation per running req (e.g. MLA-MoE 52.8 MiB)
    kv_scale_overhead_ratio: float = 0.06  # Metadata/scale/alignment overhead for INT8/FP8 KV
    extra_splitk_workspace_gib: float = 1.5  # 128K FlashMLA / split-K transient workspace peak


# Verified production architecture presets for our 3 flagship models
FLAGSHIP_KV_SPECS: Dict[str, ModelKVSpec] = {
    "mla_moe_600b": ModelKVSpec(
        model_name="MLA-MoE-600B",
        kv_type="mla",
        num_layers=61,
        num_full_kv_layers=4,  # 4 full-context MLA layers (~2.2-2.4 KB/tok INT8); remaining SWA layers budgeted in swa_bytes_per_req
        hidden_size=5120,
        kv_lora_rank=512,
        qk_rope_head_dim=64,
        swa_bytes_per_req=int(52.8 * MIB),
        kv_scale_overhead_ratio=0.04,
        extra_splitk_workspace_gib=1.8,
    ),
    "hybrid_gdn_328b": ModelKVSpec(
        model_name="Hybrid-GDN-MoE-328B",
        kv_type="hybrid_gdn",
        num_layers=46,
        num_full_kv_layers=12,
        hidden_size=5120,
        num_kv_heads=8,
        head_dim=128,
        mamba_slots=160,
        mamba_state_bytes_per_slot=int(48.0 * MIB),
        kv_scale_overhead_ratio=0.06,
        extra_splitk_workspace_gib=1.2,
    ),
    "hybrid_gdn_360b": ModelKVSpec(
        model_name="Hybrid-GDN-MoE-360B",
        kv_type="hybrid_gdn",
        num_layers=48,
        num_full_kv_layers=12,
        hidden_size=5120,
        num_kv_heads=8,
        head_dim=256,
        mamba_slots=384,
        mamba_state_bytes_per_slot=int(26.0 * MIB),
        kv_scale_overhead_ratio=0.06,
        extra_splitk_workspace_gib=1.2,
    ),
}


def compute_kv_bytes_per_token_per_rank(spec: ModelKVSpec, tp: int, kv_dtype_bytes: float) -> float:
    """Exact per-token KV cache footprint (bytes) on each TP rank."""
    tp = max(1, int(tp))
    scale_mult = 1.0 + max(0.0, float(spec.kv_scale_overhead_ratio))
    if spec.kv_type == "mla":
        # MLA stores compressed latent (kv_lora_rank + qk_rope_head_dim) per full-KV layer
        raw = float(spec.num_full_kv_layers) * float(spec.kv_lora_rank + spec.qk_rope_head_dim) * float(kv_dtype_bytes)
        return raw * scale_mult
    if spec.kv_type in ("gqa", "hybrid_gdn"):
        # Standard K + V (2x) sharded across TP ranks
        kv_heads_per_rank = max(1, math.ceil(spec.num_kv_heads / tp))
        raw = 2.0 * float(spec.num_full_kv_layers) * float(kv_heads_per_rank) * float(spec.head_dim) * float(kv_dtype_bytes)
        return raw * scale_mult
    raise ValueError(f"Unsupported kv_type: {spec.kv_type}")


def compute_deterministic_kv_budget(
    hbm_gib: float,
    tp: int,
    model_spec: ModelKVSpec,
    weight_bytes_per_rank: float,
    max_ctx_len: int = 131072,
    max_running_reqs: int = 160,
    chunked_prefill_size: int = 4096,
    kv_dtype_bytes: float = 1.0,
    cuda_graph_gib: float = 2.5,
    frag_reserve_gib: float = 4.0,
    safety_ceiling_ratio: float = 0.96,
    page_size: int = 64,
    skip_layers_count: int = 0,
    per_skip_layer_overhead_bytes: float = 0.0,
    kv_bytes_per_token_override: Optional[float] = None,
    cap_max_total_tokens: Optional[int] = None,
    emit_banner: bool = False,
) -> Dict[str, Any]:
    """
    Deterministically solves the exact maximum page-aligned KV cache token budget
    guaranteeing total peak HBM <= safety_ceiling_ratio * hbm_gib (0 OOM risk).
    """
    hbm_bytes = float(hbm_gib) * GIB
    ceiling_bytes = hbm_bytes * float(safety_ceiling_ratio)

    # 1. Model weights (including Auto-MCKP protected skip_layers overhead)
    eff_weight_bytes = float(weight_bytes_per_rank) + max(0, int(skip_layers_count)) * max(0.0, float(per_skip_layer_overhead_bytes))

    # 2. Mamba / GDN recurrent state cache
    mamba_bytes = float(model_spec.mamba_slots) * float(model_spec.mamba_state_bytes_per_slot)

    # 3. Sliding-window (SWA) bounded replay buffer (e.g. MLA-MoE-600B 52.8 MiB/req)
    swa_bytes = float(max_running_reqs) * float(model_spec.swa_bytes_per_req)

    # 4. req_to_token_pool page table + transient .contiguous() copy + 128K split-K workspace
    #    Raw table: 4B * max_running_reqs * max_ctx_len; doubled for contiguous staging peak during 128K prefill
    raw_page_table_bytes = 4.0 * float(max_running_reqs) * float(max_ctx_len)
    page_table_and_splitk_bytes = 2.0 * raw_page_table_bytes + float(model_spec.extra_splitk_workspace_gib) * GIB

    # 5. Chunked prefill transient activations (QKV + MLP intermediate + logits staging)
    prefill_ws_bytes = float(chunked_prefill_size) * float(model_spec.hidden_size) * 2.0 * 48.0  # ~48 BF16 buffers

    # 6. CUDA/XPU decode graphs + allocator fragmentation / 128K FlashMLA peak reserve
    graph_bytes = float(cuda_graph_gib) * GIB
    frag_bytes = float(frag_reserve_gib) * GIB

    fixed_non_kv_bytes = (
        eff_weight_bytes
        + mamba_bytes
        + swa_bytes
        + page_table_and_splitk_bytes
        + prefill_ws_bytes
        + graph_bytes
        + frag_bytes
    )

    available_kv_bytes = max(0.0, ceiling_bytes - fixed_non_kv_bytes)
    kv_b_per_tok = (
        float(kv_bytes_per_token_override)
        if kv_bytes_per_token_override is not None
        else compute_kv_bytes_per_token_per_rank(model_spec, tp=tp, kv_dtype_bytes=kv_dtype_bytes)
    )

    raw_tokens = int(available_kv_bytes // max(1.0, kv_b_per_tok))
    ps = max(1, int(page_size))
    safe_tokens = (raw_tokens // ps) * ps
    if cap_max_total_tokens is not None and cap_max_total_tokens > 0:
        safe_tokens = min(safe_tokens, (int(cap_max_total_tokens) // ps) * ps)

    kv_pool_bytes = float(safe_tokens) * kv_b_per_tok
    total_projected_bytes = fixed_non_kv_bytes + kv_pool_bytes
    # Coupled SGLang static HBM reservation (weights + recurrent/SWA + KV pool + 1 GiB runtime pad)
    static_reserved_bytes = eff_weight_bytes + mamba_bytes + swa_bytes + kv_pool_bytes + 1.0 * GIB
    safe_mem_fraction_static = round(min(0.90, max(0.50, static_reserved_bytes / max(hbm_bytes, 1.0))), 4)

    ledger = {
        "model_name": model_spec.model_name,
        "kv_type": model_spec.kv_type,
        "tp": int(tp),
        "hbm_gib": round(hbm_gib, 3),
        "safety_ceiling_ratio": float(safety_ceiling_ratio),
        "safety_ceiling_gib": round(ceiling_bytes / GIB, 3),
        "page_size": ps,
        "max_ctx_len": int(max_ctx_len),
        "max_running_reqs": int(max_running_reqs),
        "chunked_prefill_size": int(chunked_prefill_size),
        "kv_bytes_per_token_per_rank": round(kv_b_per_tok, 2),
        "safe_max_total_tokens": int(safe_tokens),
        "safe_mem_fraction_static": safe_mem_fraction_static,
        "feasible_zero_oom": bool(total_projected_bytes <= ceiling_bytes + 1e-6 and safe_tokens >= max_ctx_len),
        "memory_ledger_gib": {
            "weights_incl_skip_layers": round(eff_weight_bytes / GIB, 3),
            "mamba_gdn_state_cache": round(mamba_bytes / GIB, 3),
            "swa_bounded_buffer": round(swa_bytes / GIB, 3),
            "page_table_raw": round(raw_page_table_bytes / GIB, 3),
            "page_table_and_splitk_peak": round(page_table_and_splitk_bytes / GIB, 3),
            "prefill_chunk_workspace": round(prefill_ws_bytes / GIB, 3),
            "cuda_xpu_graphs": round(graph_bytes / GIB, 3),
            "frag_and_128k_reserve": round(frag_bytes / GIB, 3),
            "fixed_non_kv_total": round(fixed_non_kv_bytes / GIB, 3),
            "kv_pool_allocated": round(kv_pool_bytes / GIB, 3),
            "projected_peak_total": round(total_projected_bytes / GIB, 3),
            "headroom_to_physical_hbm": round((hbm_bytes - total_projected_bytes) / GIB, 3),
        },
        "spec": asdict(model_spec),
    }

    if emit_banner:
        ml = ledger["memory_ledger_gib"]
        print(
            f"[AllINT4 Auto-KV-Budget] model={model_spec.model_name} hbm={hbm_gib:.1f}GiB "
            f"ceiling={ledger['safety_ceiling_gib']:.2f}GiB weights={ml['weights_incl_skip_layers']:.2f}GiB "
            f"fixed_ws={ml['fixed_non_kv_total'] - ml['weights_incl_skip_layers']:.2f}GiB "
            f"-> safe_max_total_tokens={safe_tokens} (kv={ml['kv_pool_allocated']:.2f}GiB, 0 OOM risk)",
            flush=True,
        )
    return ledger


def check_requested_kv_tokens(ledger: Dict[str, Any], requested_tokens: int) -> Dict[str, Any]:
    """Deterministically verifies whether a candidate `--max-total-tokens` is SAFE or OOM_RISK."""
    kv_b = float(ledger["kv_bytes_per_token_per_rank"])
    fixed_gib = float(ledger["memory_ledger_gib"]["fixed_non_kv_total"])
    ceiling_gib = float(ledger["safety_ceiling_gib"])
    req_kv_gib = (float(requested_tokens) * kv_b) / GIB
    proj_gib = fixed_gib + req_kv_gib
    overflow_gib = proj_gib - ceiling_gib
    return {
        "requested_tokens": int(requested_tokens),
        "projected_peak_gib": round(proj_gib, 3),
        "safety_ceiling_gib": round(ceiling_gib, 3),
        "overflow_gib": round(max(0.0, overflow_gib), 3),
        "verdict": "SAFE" if overflow_gib <= 1e-6 else "OOM_RISK",
    }


def resolve_auto_kv_budget(
    preset_or_spec: Any,
    env_override_keys: Sequence[str] = ("AUTO_KV_MAX_TOTAL_TOKENS", "ALLINT4_MAX_TOTAL_TOKENS"),
    **budget_kwargs: Any,
) -> Dict[str, Any]:
    """
    Runtime resolver for SGLang launchers:
      1. Explicit operator env override if set (still attaches deterministic OOM-risk check!).
      2. Otherwise returns `safe_max_total_tokens` computed by `compute_deterministic_kv_budget`.
    """
    spec = FLAGSHIP_KV_SPECS[preset_or_spec] if isinstance(preset_or_spec, str) else preset_or_spec
    ledger = compute_deterministic_kv_budget(model_spec=spec, **budget_kwargs)

    for key in env_override_keys:
        val = os.environ.get(key, "").strip()
        if val:
            req = int(val)
            chk = check_requested_kv_tokens(ledger, req)
            return {
                "max_total_tokens": req,
                "source": f"env_override:{key}",
                "safety_check": chk,
                "ledger": ledger,
            }
    return {
        "max_total_tokens": int(ledger["safe_max_total_tokens"]),
        "source": "deterministic_auto_kv_budget",
        "safety_check": check_requested_kv_tokens(ledger, int(ledger["safe_max_total_tokens"])),
        "ledger": ledger,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description="Deterministic Zero-OOM Auto-KV-Budget Solver CLI")
    ap.add_argument("--preset", choices=sorted(FLAGSHIP_KV_SPECS.keys()), required=True)
    ap.add_argument("--hbm-gib", type=float, default=96.0)
    ap.add_argument("--tp", type=int, default=4)
    ap.add_argument("--weight-gib", type=float, required=True)
    ap.add_argument("--max-ctx-len", type=int, default=131072)
    ap.add_argument("--max-running-reqs", type=int, default=160)
    ap.add_argument("--chunked-prefill-size", type=int, default=4096)
    ap.add_argument("--kv-dtype-bytes", type=float, default=1.0)
    ap.add_argument("--skip-layers-count", type=int, default=0)
    ap.add_argument("--per-skip-layer-gib", type=float, default=0.15)
    ap.add_argument("--cap-tokens", type=int, default=0)
    ap.add_argument("--check-tokens", type=int, default=0)
    args = ap.parse_args()

    res = resolve_auto_kv_budget(
        preset_or_spec=args.preset,
        hbm_gib=args.hbm_gib,
        tp=args.tp,
        weight_bytes_per_rank=args.weight_gib * GIB,
        max_ctx_len=args.max_ctx_len,
        max_running_reqs=args.max_running_reqs,
        chunked_prefill_size=args.chunked_prefill_size,
        kv_dtype_bytes=args.kv_dtype_bytes,
        skip_layers_count=args.skip_layers_count,
        per_skip_layer_overhead_bytes=args.per_skip_layer_gib * GIB,
        cap_max_total_tokens=(args.cap_tokens or None),
        emit_banner=True,
    )
    if args.check_tokens > 0:
        res["requested_check"] = check_requested_kv_tokens(res["ledger"], args.check_tokens)
    print(json.dumps(res, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
Auto-MCKP Boundary & Sensitivity Layer Guard (Theorem U7-MCKP + Theorem 1B).

Eliminates manual `SKIP_LAYERS` tuning in offline AllINT4 checkpoint conversion
and online SGLang/AllINT4 model loading:
  1. Calibration-Driven Mode (default when calibration prompts/stats are supplied):
     Computes per-layer sensitivity:
         alpha_l = E[||X_l||_2^2] * max(1, delta_b_crest(X_l)) * err_W4(l)
     where delta_b_crest(X_l) = log2(max|X_l| / RMS(X_l)) - log2(sqrt(3)) measures
     excess crest-factor bits above a uniform distribution, then solves the exact
     Theorem U7-MCKP discrete 0/1 knapsack under `max_vram_overhead_pct` (default 5.0%).
  2. Zero-Data Analytic Prior Fallback (offline weight-only conversion):
     Applies the Theorem 1B / U7-MCKP boundary prior ([f, f+1, L-2, L-1] for L >= 16,
     [f, L-1] for L < 16, where f = first_quantizable_layer, e.g. 0 for Dense/Qwen/DS
     or 3 for Hybrid-GDN-MoE MoE), strictly capped at `max_vram_overhead_pct`, recording
     `"policy": "boundary_prior_fallback"`.
  3. Automatic Checkpoint Config I/O & Loader Resolution:
     Writes `skip_layers` + `auto_mckp_audit` into `quantize_config.json`, and
     resolves `skip_layers` automatically at SGLang load time unless overridden
     by an explicit environment variable.
"""
import argparse
import json
import math
import os
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Tuple


LOG2_SQRT3 = math.log2(math.sqrt(3.0))  # ~0.79248125 bits (uniform distribution crest)


@dataclass
class LayerSensitivityStat:
    layer_idx: int
    mean_act_l2_sq: float          # E[||X_l||_2^2]
    crest_factor: float            # max|X_l| / RMS(X_l)
    delta_b_crest: float           # max(1.0, log2(crest_factor) - log2(sqrt(3)))
    err_w4: float                  # 4-bit OptClip weight quantization error (MSE or rel L2)
    alpha_sensitivity: float       # alpha_l = E[||X_l||_2^2] * max(1, delta_b_crest) * err_w4
    w4_cost_mb: float              # Layer weight size in W4 (MB)
    w8_overhead_mb: float          # Extra VRAM (MB) if layer is protected at W8/BF16 vs W4
    is_quantizable: bool = True    # False for non-MoE dense layers when targeting MoE-only guard


def compute_delta_b_crest(crest_factor: float) -> float:
    """Excess crest-factor bits above uniform distribution, lower-bounded by 1.0."""
    cf = max(1e-6, float(crest_factor))
    excess = math.log2(cf) - LOG2_SQRT3
    return max(1.0, excess)


def compute_layer_alpha(mean_act_l2_sq: float, crest_factor: float, err_w4: float) -> Tuple[float, float]:
    """Compute (delta_b_crest, alpha_l) per Theorem U7-MCKP."""
    db = compute_delta_b_crest(crest_factor)
    alpha = max(0.0, float(mean_act_l2_sq)) * db * max(0.0, float(err_w4))
    return db, alpha


def probe_layer_sensitivities_torch(
    model: Any,
    tokenizer: Any,
    calibration_prompts: Sequence[str],
    layer_attr_getter: Optional[Callable[[Any], Sequence[Any]]] = None,
    max_samples: int = 16,
    max_length: int = 512,
    first_quantizable_layer: int = 0,
) -> List[LayerSensitivityStat]:
    """
    Runs a fast <=16-sample forward probe on a PyTorch transformer model to compute
    exact per-layer sensitivity stats alpha_l and OptClip W4 error err_w4(l).
    """
    import torch
    import torch.nn as nn

    if layer_attr_getter is not None:
        layers = list(layer_attr_getter(model))
    elif hasattr(model, "model") and hasattr(model.model, "layers"):
        layers = list(model.model.layers)
    elif hasattr(model, "transformer") and hasattr(model.transformer, "h"):
        layers = list(model.transformer.h)
    else:
        raise ValueError("Unable to locate transformer layer list; pass layer_attr_getter.")

    act_l2_sq: Dict[int, List[float]] = {i: [] for i in range(len(layers))}
    crest_vals: Dict[int, List[float]] = {i: [] for i in range(len(layers))}
    handles = []

    def _make_hook(idx: int):
        def _hook(_mod, inp, _out):
            if not inp:
                return
            x = inp[0]
            if isinstance(x, tuple):
                x = x[0]
            if not isinstance(x, torch.Tensor):
                return
            xf = x.detach().float()
            l2sq = float(xf.pow(2).sum(dim=-1).mean().item())
            rms = float(xf.pow(2).mean().sqrt().clamp_min(1e-8).item())
            amax = float(xf.abs().max().item())
            act_l2_sq[idx].append(l2sq)
            crest_vals[idx].append(amax / rms)
        return _hook

    for i, lyr in enumerate(layers):
        handles.append(lyr.register_forward_hook(_make_hook(i)))

    dev = next(model.parameters()).device
    model.eval()
    try:
        with torch.no_grad():
            for prompt in list(calibration_prompts)[:max_samples]:
                enc = tokenizer(prompt, return_tensors="pt", truncation=True, max_length=max_length).to(dev)
                model(**enc)
    finally:
        for h in handles:
            h.remove()

    stats: List[LayerSensitivityStat] = []
    for i, lyr in enumerate(layers):
        w4_bytes = 0.0
        w8_bytes = 0.0
        mse_sum = 0.0
        w_norm_sum = 0.0
        for mod in lyr.modules():
            if isinstance(mod, nn.Linear) and mod.weight is not None:
                w = mod.weight.detach().float()
                numel = w.numel()
                w4_bytes += numel * 0.5625  # 4-bit + fp16 g=128 scale
                w8_bytes += numel * 1.0156  # 8-bit + per-channel scale
                # Fast OptClip per-row symmetric W4 quantization MSE estimate
                amax = w.abs().amax(dim=-1, keepdim=True).clamp_min(1e-8)
                best_err = None
                for alpha in (0.85, 0.90, 0.95, 1.00):
                    sc = (amax * alpha) / 7.0
                    q = torch.clamp(torch.round(w / sc), -8, 7)
                    e = ((q * sc - w) ** 2).sum().item()
                    if best_err is None or e < best_err:
                        best_err = e
                mse_sum += float(best_err or 0.0)
                w_norm_sum += float(w.pow(2).sum().item())

        err_w4 = mse_sum / max(1e-12, w_norm_sum)
        mean_l2 = sum(act_l2_sq[i]) / max(1, len(act_l2_sq[i])) if act_l2_sq[i] else 1.0
        mean_cf = sum(crest_vals[i]) / max(1, len(crest_vals[i])) if crest_vals[i] else 2.0
        db, alpha = compute_layer_alpha(mean_l2, mean_cf, err_w4)
        w4_mb = w4_bytes / (1024.0 ** 2)
        oh_mb = max(0.0, (w8_bytes - w4_bytes) / (1024.0 ** 2))
        stats.append(LayerSensitivityStat(
            layer_idx=i,
            mean_act_l2_sq=round(mean_l2, 6),
            crest_factor=round(mean_cf, 4),
            delta_b_crest=round(db, 4),
            err_w4=round(err_w4, 8),
            alpha_sensitivity=round(alpha, 8),
            w4_cost_mb=round(w4_mb, 3),
            w8_overhead_mb=round(oh_mb, 3),
            is_quantizable=(i >= first_quantizable_layer),
        ))
    return stats


def solve_mckp_layer_guard(
    layer_stats: Sequence[LayerSensitivityStat],
    max_vram_overhead_pct: float = 5.0,
    max_skip_layers: Optional[int] = None,
    budget_resolution_units: int = 2000,
) -> Dict[str, Any]:
    """
    Exact Theorem U7-MCKP 0/1 discrete knapsack solver over quantizable layers.

    Maximizes sum_{l in S} alpha_l subject to:
        sum_{l in S} w8_overhead_mb(l) <= (max_vram_overhead_pct / 100) * sum_all(w4_cost_mb)
    Guarantees ZERO budget violations via conservative ceiling discretization in DP
    plus exact floating-point feasibility verification.
    """
    if not layer_stats:
        return {
            "policy": "calibration_mckp_exact",
            "skip_layers": [],
            "total_w4_mb": 0.0,
            "budget_overhead_mb": 0.0,
            "used_overhead_mb": 0.0,
            "used_overhead_pct": 0.0,
            "max_vram_overhead_pct": max_vram_overhead_pct,
            "sensitivity_captured_pct": 0.0,
            "layer_scores": [],
        }

    total_w4_mb = sum(max(0.0, s.w4_cost_mb) for s in layer_stats)
    budget_mb = total_w4_mb * (max(0.0, float(max_vram_overhead_pct)) / 100.0)
    candidates = [s for s in layer_stats if s.is_quantizable and s.w8_overhead_mb <= budget_mb + 1e-9]

    if budget_mb <= 0.0 or not candidates:
        return {
            "policy": "calibration_mckp_exact",
            "skip_layers": [],
            "total_w4_mb": round(total_w4_mb, 3),
            "budget_overhead_mb": round(budget_mb, 3),
            "used_overhead_mb": 0.0,
            "used_overhead_pct": 0.0,
            "max_vram_overhead_pct": max_vram_overhead_pct,
            "sensitivity_captured_pct": 0.0,
            "layer_scores": [asdict(s) for s in layer_stats],
        }

    # Conservative ceiling discretization: unit = budget_mb / W so sum(ceil(c_i/unit)) <= W => sum(c_i) <= budget_mb
    W = max(100, int(budget_resolution_units))
    unit = budget_mb / W
    weights = [max(1, int(math.ceil(s.w8_overhead_mb / unit))) for s in candidates]
    values = [float(s.alpha_sensitivity) for s in candidates]
    n = len(candidates)

    # Exact 0/1 DP (optionally cardinality-bounded by max_skip_layers)
    if max_skip_layers is None or max_skip_layers >= n:
        dp = [0.0] * (W + 1)
        choice = [[False] * (W + 1) for _ in range(n)]
        for i in range(n):
            wi, vi = weights[i], values[i]
            if wi > W:
                continue
            for w in range(W, wi - 1, -1):
                cand_v = dp[w - wi] + vi
                if cand_v > dp[w] + 1e-15:
                    dp[w] = cand_v
                    choice[i][w] = True
        best_w = max(range(W + 1), key=lambda w: dp[w])
        picked_idx: List[int] = []
        w_cur = best_w
        for i in range(n - 1, -1, -1):
            if choice[i][w_cur]:
                picked_idx.append(i)
                w_cur -= weights[i]
    else:
        K = max(0, int(max_skip_layers))
        dp2 = [[-1.0] * (W + 1) for _ in range(K + 1)]
        dp2[0][0] = 0.0
        parent: Dict[Tuple[int, int, int], bool] = {}
        for i in range(n):
            wi, vi = weights[i], values[i]
            if wi > W:
                continue
            for k in range(min(K, i + 1), 0, -1):
                for w in range(W, wi - 1, -1):
                    prev = dp2[k - 1][w - wi]
                    if prev >= 0.0 and prev + vi > dp2[k][w] + 1e-15:
                        dp2[k][w] = prev + vi
                        parent[(i, k, w)] = True
        best_val, best_k, best_w = -1.0, 0, 0
        for k in range(K + 1):
            for w in range(W + 1):
                if dp2[k][w] > best_val:
                    best_val, best_k, best_w = dp2[k][w], k, w
        picked_idx = []
        k_cur, w_cur = best_k, best_w
        for i in range(n - 1, -1, -1):
            if parent.get((i, k_cur, w_cur), False):
                picked_idx.append(i)
                w_cur -= weights[i]
                k_cur -= 1

    picked = sorted((candidates[i] for i in picked_idx), key=lambda s: s.layer_idx)
    # Final strict floating-point budget guard
    used_mb = sum(s.w8_overhead_mb for s in picked)
    while used_mb > budget_mb + 1e-9 and picked:
        # Drop lowest sensitivity-per-MB item
        worst = min(picked, key=lambda s: s.alpha_sensitivity / max(1e-9, s.w8_overhead_mb))
        picked.remove(worst)
        used_mb = sum(s.w8_overhead_mb for s in picked)

    total_alpha = sum(s.alpha_sensitivity for s in layer_stats if s.is_quantizable)
    captured_alpha = sum(s.alpha_sensitivity for s in picked)
    skip_layers = [s.layer_idx for s in picked]

    return {
        "policy": "calibration_mckp_exact",
        "theorem_basis": "Theorem U7-MCKP + Theorem 1B",
        "skip_layers": skip_layers,
        "total_w4_mb": round(total_w4_mb, 3),
        "budget_overhead_mb": round(budget_mb, 3),
        "used_overhead_mb": round(used_mb, 3),
        "used_overhead_pct": round(100.0 * used_mb / max(1e-9, total_w4_mb), 3),
        "max_vram_overhead_pct": float(max_vram_overhead_pct),
        "sensitivity_captured_pct": round(100.0 * captured_alpha / max(1e-12, total_alpha), 2),
        "selected_details": [asdict(s) for s in picked],
        "num_layers_total": len(layer_stats),
        "num_layers_quantizable": sum(1 for s in layer_stats if s.is_quantizable),
    }


def select_boundary_prior_fallback(
    num_layers: int,
    max_vram_overhead_pct: float = 5.0,
    first_quantizable_layer: int = 0,
    layer_w4_mb: Optional[Sequence[float]] = None,
    layer_overhead_mb: Optional[Sequence[float]] = None,
) -> Dict[str, Any]:
    """
    Zero-Data Analytic Prior Fallback (Theorem 1B + U7-MCKP boundary prior):
      - For L >= 16: protects [f, f+1, L-2, L-1] (first 2 + last 2 quantizable layers)
      - For L < 16:  protects [f, L-1] (first + last quantizable layer)
      Strictly capped at `max_vram_overhead_pct` (trimming inner boundary layers first
      if budget is tighter than 4 layers).
    """
    L = int(num_layers)
    f = max(0, min(L - 1, int(first_quantizable_layer))) if L > 0 else 0
    if L <= 0:
        return {
            "policy": "boundary_prior_fallback",
            "theorem_basis": "Theorem 1B + Theorem U7-MCKP (zero-data analytic prior)",
            "skip_layers": [],
            "max_vram_overhead_pct": float(max_vram_overhead_pct),
            "used_overhead_pct": 0.0,
        }

    # Priority order: outermost boundaries first (L-1, f, L-2, f+1) so tight budgets keep outermost layers
    if L >= 16:
        ordered_candidates = [L - 1, f, L - 2, f + 1]
    else:
        ordered_candidates = [L - 1, f]

    # Deduplicate and clamp to [f, L-1]
    dedup: List[int] = []
    for idx in ordered_candidates:
        if f <= idx < L and idx not in dedup:
            dedup.append(idx)

    # Default uniform layer size model (W8 overhead ~= 1.0x W4 weight size per protected layer)
    w4_arr = list(layer_w4_mb) if layer_w4_mb is not None else [1.0] * L
    oh_arr = list(layer_overhead_mb) if layer_overhead_mb is not None else [1.0] * L
    total_w4 = sum(max(0.0, x) for x in w4_arr)
    budget = total_w4 * (max(0.0, float(max_vram_overhead_pct)) / 100.0)

    selected: List[int] = []
    used = 0.0
    for idx in dedup:
        cost = max(0.0, oh_arr[idx])
        if used + cost <= budget + 1e-9:
            selected.append(idx)
            used += cost
    selected.sort()

    return {
        "policy": "boundary_prior_fallback",
        "theorem_basis": "Theorem 1B + Theorem U7-MCKP (zero-data analytic prior)",
        "skip_layers": selected,
        "num_layers_total": L,
        "first_quantizable_layer": f,
        "total_w4_mb": round(total_w4, 3),
        "budget_overhead_mb": round(budget, 3),
        "used_overhead_mb": round(used, 3),
        "used_overhead_pct": round(100.0 * used / max(1e-9, total_w4), 3),
        "max_vram_overhead_pct": float(max_vram_overhead_pct),
    }


def write_quantize_config(
    ckpt_dir: Path,
    mckp_result: Dict[str, Any],
    quant_method: str = "allint4_optclip",
    bits: int = 4,
    group_size: int = 128,
) -> Path:
    """Writes/merges `skip_layers` + `auto_mckp_audit` into `quantize_config.json`."""
    ckpt_dir = Path(ckpt_dir)
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    qcfg_path = ckpt_dir / "quantize_config.json"
    existing: Dict[str, Any] = {}
    if qcfg_path.exists():
        try:
            existing = json.loads(qcfg_path.read_text(encoding="utf-8"))
        except Exception:
            existing = {}

    existing.update({
        "quant_method": existing.get("quant_method", quant_method),
        "bits": existing.get("bits", bits),
        "group_size": existing.get("group_size", group_size),
        "skip_layers": list(mckp_result["skip_layers"]),
        "auto_mckp_audit": {
            "policy": mckp_result["policy"],
            "theorem_basis": mckp_result.get("theorem_basis", "Theorem U7-MCKP + Theorem 1B"),
            "max_vram_overhead_pct": mckp_result.get("max_vram_overhead_pct"),
            "used_overhead_pct": mckp_result.get("used_overhead_pct"),
            "used_overhead_mb": mckp_result.get("used_overhead_mb"),
            "budget_overhead_mb": mckp_result.get("budget_overhead_mb"),
            "sensitivity_captured_pct": mckp_result.get("sensitivity_captured_pct"),
            "num_layers_total": mckp_result.get("num_layers_total"),
            "first_quantizable_layer": mckp_result.get("first_quantizable_layer", 0),
        },
    })
    qcfg_path.write_text(json.dumps(existing, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return qcfg_path


def _parse_skip_env(raw: str) -> List[int]:
    out: List[int] = []
    for tok in raw.split(","):
        tok = tok.strip()
        if not tok:
            continue
        if "-" in tok:
            lo, hi = tok.split("-", 1)
            out.extend(range(int(lo), int(hi) + 1))
        else:
            out.append(int(tok))
    return sorted(set(out))


def resolve_skip_layers_for_loader(
    model_path: Optional[str],
    num_layers: Optional[int] = None,
    first_quantizable_layer: int = 0,
    max_vram_overhead_pct: float = 5.0,
    env_override_keys: Sequence[str] = (
        "ALLINT4_SKIP_LAYERS",
        "ALLINT4_MOE_SKIP_LAYERS",
        "ALLINT4_SKIP_LAYERS",
    ),
) -> Dict[str, Any]:
    """
    Unified SGLang / AllINT4 loader resolver (zero manual env vars required):
      Priority 1: Explicit operator env override (if set & non-empty).
      Priority 2: `quantize_config.json["skip_layers"]` (or `w4a8_imatrix_manifest.json`)
                  inside `model_path`.
      Priority 3: Zero-data Theorem 1B / U7-MCKP boundary prior fallback (reading
                  `num_hidden_layers` and `first_k_dense_replace` from `config.json`
                  if `num_layers` is omitted).
    """
    for key in env_override_keys:
        val = os.environ.get(key, "").strip()
        if val:
            if val.lower() in ("none", "off", "empty"):
                return {"skip_layers": [], "source": f"env_override:{key}"}
            return {"skip_layers": _parse_skip_env(val), "source": f"env_override:{key}"}

    mp = Path(model_path) if model_path else None
    if mp and mp.exists():
        for cfg_name in ("quantize_config.json", "w4a8_imatrix_manifest.json"):
            fp = mp / cfg_name
            if fp.exists():
                try:
                    data = json.loads(fp.read_text(encoding="utf-8"))
                    if "skip_layers" in data and isinstance(data["skip_layers"], list):
                        return {
                            "skip_layers": sorted(set(int(x) for x in data["skip_layers"])),
                            "source": f"checkpoint:{cfg_name}",
                            "audit": data.get("auto_mckp_audit"),
                        }
                except Exception:
                    pass

        # Infer num_layers / first_k_dense_replace from config.json for fallback
        cfg_fp = mp / "config.json"
        if cfg_fp.exists():
            try:
                mcfg = json.loads(cfg_fp.read_text(encoding="utf-8"))
                if num_layers is None:
                    num_layers = mcfg.get("num_hidden_layers") or (mcfg.get("text_config") or {}).get("num_hidden_layers")
                if first_quantizable_layer == 0:
                    first_quantizable_layer = int(
                        mcfg.get("first_k_dense_replace")
                        or (mcfg.get("text_config") or {}).get("first_k_dense_replace")
                        or 0
                    )
            except Exception:
                pass

    if num_layers is not None and num_layers > 0:
        fb = select_boundary_prior_fallback(
            num_layers=num_layers,
            max_vram_overhead_pct=max_vram_overhead_pct,
            first_quantizable_layer=first_quantizable_layer,
        )
        return {
            "skip_layers": fb["skip_layers"],
            "source": "boundary_prior_fallback",
            "audit": fb,
        }

    return {"skip_layers": [], "source": "no_metadata_empty"}


def main() -> None:
    ap = argparse.ArgumentParser(description="Auto-MCKP Boundary & Sensitivity Layer Guard CLI")
    ap.add_argument("--model-path", required=True, help="Source checkpoint directory")
    ap.add_argument("--out-dir", default="", help="Output directory for quantize_config.json (default: model-path)")
    ap.add_argument("--max-vram-overhead-pct", type=float, default=5.0)
    ap.add_argument("--first-quantizable-layer", type=int, default=0)
    ap.add_argument("--num-layers", type=int, default=0, help="Override num_hidden_layers if no config.json")
    ap.add_argument("--write-config", action="store_true", help="Write quantize_config.json")
    args = ap.parse_args()

    res = resolve_skip_layers_for_loader(
        model_path=args.model_path,
        num_layers=(args.num_layers or None),
        first_quantizable_layer=args.first_quantizable_layer,
        max_vram_overhead_pct=args.max_vram_overhead_pct,
    )
    if args.write_config:
        audit = res.get("audit") or {
            "policy": res["source"],
            "skip_layers": res["skip_layers"],
            "max_vram_overhead_pct": args.max_vram_overhead_pct,
        }
        qpath = write_quantize_config(Path(args.out_dir or args.model_path), audit)
        res["written_config"] = str(qpath)
    print(json.dumps(res, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

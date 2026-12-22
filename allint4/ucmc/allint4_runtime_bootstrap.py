#!/usr/bin/env python3
"""
Unified SGLang / AllINT4 Runtime Bootstrap Hook (Auto-MCKP + Auto-Roofline).

Drop-in integration layer for SGLang serving hooks (`mla_moe_hook`, `hybrid_gdn_328b`,
`hybrid_w4a8_hook`) and offline converters:
  1. Automatically resolves `skip_layers` from checkpoint `quantize_config.json`
     (or Theorem 1B/U7-MCKP boundary prior fallback) with ZERO manual env vars.
  2. Automatically calibrates `SMALL_M_THRESHOLD` (`M*`) via Theorem S2 Roofline
     warmup benchmark/cache with ZERO hardcoded `0`.
  3. Populates the active runtime configuration object AND exports normalized
     environment variables so downstream SGLang / XPU/CUDA C++ kernels honor both
     decisions seamlessly.
"""
import os
import sys
from pathlib import Path
from typing import Any, Callable, Dict, Optional, Tuple

_UCMC_DIR = Path(__file__).resolve().parent
if str(_UCMC_DIR) not in sys.path:
    sys.path.insert(0, str(_UCMC_DIR))

from auto_kv_budget import FLAGSHIP_KV_SPECS, ModelKVSpec, resolve_auto_kv_budget
from auto_mckp_layer_guard import resolve_skip_layers_for_loader
from auto_roofline_calibrate import AnalyticalHardwareProfile, resolve_small_m_threshold


def initialize_allint4_runtime(
    model_path: Optional[str],
    representative_shape_nk: Tuple[int, int] = (5120, 5120),
    num_layers: Optional[int] = None,
    first_quantizable_layer: int = 0,
    max_vram_overhead_pct: float = 5.0,
    w4a4_runner: Optional[Callable[[int, int, int], float]] = None,
    w4a8_runner: Optional[Callable[[int, int, int], float]] = None,
    analytical_profile: Optional[AnalyticalHardwareProfile] = None,
    device_name: Optional[str] = None,
    cache_path: Optional[Path] = None,
    use_cache: bool = True,
    kv_budget_preset: Optional[Any] = None,
    kv_budget_kwargs: Optional[Dict[str, Any]] = None,
    export_to_env: bool = True,
    emit_banner: bool = True,
) -> Dict[str, Any]:
    """
    One-call startup initializer invoked at SGLang model load / warmup.
    Resolves all 3 Zero-Tuning pillars:
      1. Auto-MCKP `skip_layers` (Theorem U7-MCKP + 1B)
      2. Auto-Roofline `small_m_threshold` (Theorem S2)
      3. Deterministic Zero-OOM `AUTO_KV_MAX_TOTAL_TOKENS` (Byte-Level Memory Ledger)
    """
    mckp = resolve_skip_layers_for_loader(
        model_path=model_path,
        num_layers=num_layers,
        first_quantizable_layer=first_quantizable_layer,
        max_vram_overhead_pct=max_vram_overhead_pct,
    )
    roof = resolve_small_m_threshold(
        shape_nk=representative_shape_nk,
        w4a4_runner=w4a4_runner,
        w4a8_runner=w4a8_runner,
        analytical_profile=analytical_profile,
        device_name=device_name,
        cache_path=cache_path,
        use_cache=use_cache,
        emit_banner=emit_banner,
    )

    skip_layers = list(mckp["skip_layers"])
    m_star = int(roof["small_m_threshold"])

    kv_res: Optional[Dict[str, Any]] = None
    if kv_budget_preset is not None:
        kw = dict(kv_budget_kwargs or {})
        kw.setdefault("skip_layers_count", len(skip_layers))
        kw.setdefault("emit_banner", emit_banner)
        kv_res = resolve_auto_kv_budget(kv_budget_preset, **kw)

    if export_to_env:
        skip_csv = ",".join(str(x) for x in skip_layers)
        if skip_csv and not os.environ.get("ALLINT4_MOE_SKIP_LAYERS"):
            os.environ["ALLINT4_MOE_SKIP_LAYERS"] = skip_csv
        if skip_csv and not os.environ.get("ALLINT4_SKIP_LAYERS"):
            os.environ["ALLINT4_SKIP_LAYERS"] = skip_csv
        if not os.environ.get("ALLINT4_SMALL_M_THRESHOLD_ALT"):
            os.environ["ALLINT4_SMALL_M_THRESHOLD_ALT"] = str(m_star)
        if not os.environ.get("ALLINT4_SMALL_M_THRESHOLD"):
            os.environ["ALLINT4_SMALL_M_THRESHOLD"] = str(m_star)
        if kv_res is not None and not os.environ.get("AUTO_KV_MAX_TOTAL_TOKENS"):
            os.environ["AUTO_KV_MAX_TOTAL_TOKENS"] = str(kv_res["max_total_tokens"])

    if emit_banner:
        print(
            f"[AllINT4 Auto-MCKP] model={model_path or 'unspecified'} -> "
            f"skip_layers={skip_layers} (source={mckp['source']})",
            flush=True,
        )

    out: Dict[str, Any] = {
        "skip_layers": skip_layers,
        "skip_layers_source": mckp["source"],
        "skip_layers_audit": mckp.get("audit"),
        "small_m_threshold": m_star,
        "small_m_source": roof["source"],
        "roofline_audit": roof,
    }
    if kv_res is not None:
        out["auto_kv_max_total_tokens"] = kv_res["max_total_tokens"]
        out["auto_kv_source"] = kv_res["source"]
        out["auto_kv_ledger"] = kv_res["ledger"]
    return out

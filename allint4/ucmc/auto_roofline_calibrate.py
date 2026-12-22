#!/usr/bin/env python3
"""
Auto-Roofline Small-M Self-Calibrator (Theorem S2).

Automatically eliminates hardcoded `SMALL_M_THRESHOLD` tuning in SGLang `klx_i4` /
AllINT4 runtimes:
  - Benchmarks representative model `(N, K)` GEMM shapes across `M in [1, 2, 4, 8, 16, 32]`
    comparing native `W4A4` vs `W4A8` execution latency (< 1s at engine warmup).
  - Computes the exact empirical Theorem S2 crossover:
        M* = max { M in m_grid : T_W4A8(M) <= T_W4A4(M) }  (or 0 if W4A4 wins at M=1).
  - Caches calibrated `M*` per `(device_name, dtype, N, K)` on disk for instant reuse.
  - Provides graceful analytical Roofline fallback profiles (P800 `klx_i4`, H20, zero-overhead
    ASIC) for CPU unit tests or offline planning.
  - Emits a clean one-line startup audit banner:
        [AllINT4 Auto-Roofline] device=<dev> (N,K)=(<N>,<K>) -> calibrated SMALL_M_THRESHOLD=<M*>
"""
import argparse
import json
import os
import statistics
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple


DEFAULT_M_GRID: Tuple[int, ...] = (1, 2, 4, 8, 16, 32)
DEFAULT_CACHE_PATH = Path.home() / ".cache" / "allint4" / "roofline_mstar_cache.json"


@dataclass(frozen=True)
class AnalyticalHardwareProfile:
    """
    Analytical Theorem S2 Roofline latency model (microseconds):
      T_W4A4(M) = launch_w4a4_us + quant_act_i4_fixed_us + per_tok_w4a4_us * M
                  + max(0.5 * N * K / hbm_gbps_w4a4, 2 * M * N * K / tops_w4a4)
      T_W4A8(M) = launch_w4a8_us + quant_act_i8_fixed_us + per_tok_w4a8_us * M
                  + max(0.5 * N * K / hbm_gbps_w4a8, 2 * M * N * K / tops_w4a8)
    Because W4A4 incurs extra fixed dynamic INT4 activation quantization/repack overhead at
    tiny M (`quant_act_i4_fixed_us > quant_act_i8_fixed_us`) while achieving lower per-token
    compute/dequant slope (`per_tok_w4a4_us < per_tok_w4a8_us`, `tops_w4a4 > tops_w4a8`),
    W4A8 wins for `M <= M*` while W4A4 wins for `M > M*`.
    """
    device_name: str
    launch_w4a4_us: float
    launch_w4a8_us: float
    quant_act_i4_fixed_us: float
    quant_act_i8_fixed_us: float
    per_tok_w4a4_us: float
    per_tok_w4a8_us: float
    hbm_gbps_w4a4: float
    hbm_gbps_w4a8: float
    tops_w4a4: float
    tops_w4a8: float

    def predict_us(self, m: int, n: int, k: int) -> Tuple[float, float]:
        flops = 2.0 * m * n * k
        w_bytes = 0.5 * n * k  # packed 4-bit weights
        scale_k = k / 5120.0
        # Convert bytes / (GB/s) -> us: bytes / (gbps * 1e3); flops / (TOPS) -> us: flops / (tops * 1e6)
        t_w4a4 = (
            self.launch_w4a4_us
            + self.quant_act_i4_fixed_us
            + self.per_tok_w4a4_us * m * scale_k
            + max(w_bytes / (self.hbm_gbps_w4a4 * 1e3), flops / (self.tops_w4a4 * 1e6))
        )
        t_w4a8 = (
            self.launch_w4a8_us
            + self.quant_act_i8_fixed_us
            + self.per_tok_w4a8_us * m * scale_k
            + max(w_bytes / (self.hbm_gbps_w4a8 * 1e3), flops / (self.tops_w4a8 * 1e6))
        )
        return round(t_w4a4, 4), round(t_w4a8, 4)


BUILTIN_PROFILES: Dict[str, AnalyticalHardwareProfile] = {
    # Kunlunxin P800 klx_i4 (fitted to worker-2 silicon): W4A8 wins for M<=2, W4A4 wins for M>=4 -> exact M*=2
    "p800_klx_i4": AnalyticalHardwareProfile(
        device_name="Kunlunxin-P800-OAM",
        launch_w4a4_us=11.0,
        launch_w4a8_us=8.0,
        quant_act_i4_fixed_us=6.5,
        quant_act_i8_fixed_us=2.5,
        per_tok_w4a4_us=0.55,
        per_tok_w4a8_us=2.25,
        hbm_gbps_w4a4=1025.0,
        hbm_gbps_w4a8=895.0,
        tops_w4a4=720.0,
        tops_w4a8=380.0,
    ),
    # NVIDIA H20: W4A8/FP8 wins at tiny M<=4, native INT4 tensor-core wins at M>=8 -> exact M*=4
    "h20_tc": AnalyticalHardwareProfile(
        device_name="NVIDIA-H20-96GB",
        launch_w4a4_us=13.0,
        launch_w4a8_us=7.0,
        quant_act_i4_fixed_us=9.0,
        quant_act_i8_fixed_us=3.0,
        per_tok_w4a4_us=0.45,
        per_tok_w4a8_us=2.40,
        hbm_gbps_w4a4=2800.0,
        hbm_gbps_w4a8=2400.0,
        tops_w4a4=296.0,
        tops_w4a8=148.0,
    ),
    # Zero-overhead native INT4 ASIC (fused hardware quant): W4A4 wins even at M=1 -> exact M*=0!
    "asic_native_i4": AnalyticalHardwareProfile(
        device_name="AllINT4-Native-ASIC",
        launch_w4a4_us=1.0,
        launch_w4a8_us=1.5,
        quant_act_i4_fixed_us=0.0,
        quant_act_i8_fixed_us=0.5,
        per_tok_w4a4_us=0.10,
        per_tok_w4a8_us=0.40,
        hbm_gbps_w4a4=3200.0,
        hbm_gbps_w4a8=2600.0,
        tops_w4a4=2000.0,
        tops_w4a8=1000.0,
    ),
}


def detect_device_name() -> str:
    try:
        import torch
        if torch.cuda.is_available():
            return str(torch.cuda.get_device_name(0)).replace(" ", "-")
    except Exception:
        pass
    return os.environ.get("ALLINT4_DEVICE_NAME", "CPU-Analytical-Fallback")


def _time_kernel_us(fn: Callable[[], Any], warmup: int = 3, iters: int = 10, sync_fn: Optional[Callable[[], None]] = None) -> float:
    for _ in range(warmup):
        fn()
    if sync_fn:
        sync_fn()
    samples: List[float] = []
    for _ in range(iters):
        t0 = time.perf_counter()
        fn()
        if sync_fn:
            sync_fn()
        samples.append((time.perf_counter() - t0) * 1e6)
    return round(float(statistics.median(samples)), 4)


def compute_m_star_from_curve(timings: Sequence[Dict[str, Any]]) -> int:
    """
    Theorem S2 crossover M*:
    Largest M where T_W4A8(M) <= T_W4A4(M). Returns 0 if W4A4 is strictly faster
    at every M (including M=1).
    """
    m_star = 0
    for row in sorted(timings, key=lambda r: int(r["M"])):
        if float(row["t_w4a8_us"]) <= float(row["t_w4a4_us"]):
            m_star = int(row["M"])
    return m_star


def _cache_key(device_name: str, dtype: str, n: int, k: int) -> str:
    return f"{device_name}|{dtype}|{n}x{k}"


def _load_cache(cache_path: Path) -> Dict[str, Any]:
    if cache_path.exists():
        try:
            return json.loads(cache_path.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def _save_cache(cache_path: Path, data: Dict[str, Any]) -> None:
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def calibrate_small_m_threshold(
    shape_nk: Tuple[int, int] = (5120, 5120),
    m_grid: Sequence[int] = DEFAULT_M_GRID,
    w4a4_runner: Optional[Callable[[int, int, int], float]] = None,
    w4a8_runner: Optional[Callable[[int, int, int], float]] = None,
    w4a4_callable_factory: Optional[Callable[[int, int, int], Callable[[], Any]]] = None,
    w4a8_callable_factory: Optional[Callable[[int, int, int], Callable[[], Any]]] = None,
    sync_fn: Optional[Callable[[], None]] = None,
    device_name: Optional[str] = None,
    dtype: str = "int4",
    cache_path: Optional[Path] = DEFAULT_CACHE_PATH,
    use_cache: bool = True,
    analytical_profile: Optional[AnalyticalHardwareProfile] = None,
    emit_banner: bool = True,
) -> Dict[str, Any]:
    """
    Benchmarks (or analytically evaluates) W4A4 vs W4A8 latency across `m_grid` for
    representative GEMM shape `(N, K)`, computes exact Theorem S2 crossover `M*`,
    caches it per `(device_name, dtype, N, K)`, and prints a one-line audit banner.
    """
    n, k = int(shape_nk[0]), int(shape_nk[1])
    dev = device_name or (analytical_profile.device_name if analytical_profile else detect_device_name())
    ckey = _cache_key(dev, dtype, n, k)

    if use_cache and cache_path is not None:
        cache = _load_cache(Path(cache_path))
        if ckey in cache:
            rec = dict(cache[ckey])
            rec["source"] = "cache"
            if emit_banner:
                print(
                    f"[AllINT4 Auto-Roofline] device={dev} (N,K)=({n},{k}) -> calibrated SMALL_M_THRESHOLD={rec['m_star']} (source=cache)",
                    flush=True,
                )
            return rec

    timings: List[Dict[str, Any]] = []
    source = "benchmark"
    for m in sorted(int(x) for x in m_grid):
        if w4a4_runner is not None and w4a8_runner is not None:
            t4 = float(w4a4_runner(m, n, k))
            t8 = float(w4a8_runner(m, n, k))
        elif w4a4_callable_factory is not None and w4a8_callable_factory is not None:
            t4 = _time_kernel_us(w4a4_callable_factory(m, n, k), sync_fn=sync_fn)
            t8 = _time_kernel_us(w4a8_callable_factory(m, n, k), sync_fn=sync_fn)
        else:
            source = "analytical"
            prof = analytical_profile or BUILTIN_PROFILES["p800_klx_i4"]
            t4, t8 = prof.predict_us(m, n, k)
        timings.append({
            "M": m,
            "t_w4a4_us": round(t4, 4),
            "t_w4a8_us": round(t8, 4),
            "winner": "W4A8" if t8 <= t4 else "W4A4",
        })

    m_star = compute_m_star_from_curve(timings)
    result = {
        "theorem_basis": "Theorem S2 (Small-M Roofline Crossover)",
        "device_name": dev,
        "dtype": dtype,
        "shape_nk": [n, k],
        "m_star": m_star,
        "small_m_threshold": m_star,
        "source": source,
        "timings": timings,
    }

    if use_cache and cache_path is not None:
        cache = _load_cache(Path(cache_path))
        cache[ckey] = result
        _save_cache(Path(cache_path), cache)

    if emit_banner:
        print(
            f"[AllINT4 Auto-Roofline] device={dev} (N,K)=({n},{k}) -> calibrated SMALL_M_THRESHOLD={m_star} (source={source})",
            flush=True,
        )
    return result


def resolve_small_m_threshold(
    shape_nk: Tuple[int, int] = (5120, 5120),
    env_override_keys: Sequence[str] = ("ALLINT4_SMALL_M_THRESHOLD", "ALLINT4_SMALL_M_THRESHOLD_ALT"),
    **calibrate_kwargs: Any,
) -> Dict[str, Any]:
    """
    Runtime resolver for SGLang `klx_i4` / AllINT4 warmup:
      1. Explicit operator env override if set (e.g. `ALLINT4_SMALL_M_THRESHOLD=4`).
      2. Otherwise calls `calibrate_small_m_threshold(...)` automatically (replacing hardcoded 0!).
    """
    for key in env_override_keys:
        val = os.environ.get(key, "").strip()
        if val:
            m_star = int(val)
            if calibrate_kwargs.get("emit_banner", True):
                print(
                    f"[AllINT4 Auto-Roofline] device={calibrate_kwargs.get('device_name') or detect_device_name()} "
                    f"(N,K)=({shape_nk[0]},{shape_nk[1]}) -> calibrated SMALL_M_THRESHOLD={m_star} (source=env_override:{key})",
                    flush=True,
                )
            return {
                "m_star": m_star,
                "small_m_threshold": m_star,
                "source": f"env_override:{key}",
                "shape_nk": list(shape_nk),
            }
    return calibrate_small_m_threshold(shape_nk=shape_nk, **calibrate_kwargs)


def main() -> None:
    ap = argparse.ArgumentParser(description="Auto-Roofline Small-M Self-Calibrator CLI (Theorem S2)")
    ap.add_argument("--shape-n", type=int, default=5120)
    ap.add_argument("--shape-k", type=int, default=5120)
    ap.add_argument("--profile", choices=sorted(BUILTIN_PROFILES.keys()), default="p800_klx_i4")
    ap.add_argument("--no-cache", action="store_true")
    ap.add_argument("--cache-path", default=str(DEFAULT_CACHE_PATH))
    args = ap.parse_args()

    res = resolve_small_m_threshold(
        shape_nk=(args.shape_n, args.shape_k),
        analytical_profile=BUILTIN_PROFILES[args.profile],
        cache_path=(None if args.no_cache else Path(args.cache_path)),
        use_cache=not args.no_cache,
    )
    print(json.dumps(res, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

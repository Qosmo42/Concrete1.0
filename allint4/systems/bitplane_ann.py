"""
BitPlane-ANN: Certified Zero-False-Drop Slotted Bit-Plane Columnar Indexing
for High-Dimensional Vector Search.

Clean, standalone, public-ready Python interface over the hardened C++17 SIMD core
(ARM64 NEON SDOT / x86-64 AVX2 / portable scalar fallback) with binary64 outward-rounded
IEEE-754 bounds, energy-weighted adaptive rotation gate, exact ordered top-K finalizer,
and direct nibble-extraction tiering baseline.
"""

import ctypes
import math
import os
import platform
import subprocess
import time
from typing import Dict, Optional, Tuple

import numpy as np


class QueryStatsC(ctypes.Structure):
    _fields_ = [
        ("stage1_scanned", ctypes.c_uint64),
        ("stage1_fast_pruned", ctypes.c_uint64),
        ("stage1_orth_pruned", ctypes.c_uint64),
        ("stage2_refined", ctypes.c_uint64),
        ("stage3_refined", ctypes.c_uint64),
        ("fp32_fallbacks", ctypes.c_uint64),
        ("bytes_plane0", ctypes.c_uint64),
        ("bytes_dir_hot", ctypes.c_uint64),
        ("bytes_plane1", ctypes.c_uint64),
        ("bytes_plane2", ctypes.c_uint64),
        ("bytes_dir_cold", ctypes.c_uint64),
        ("bytes_fp32_fb", ctypes.c_uint64),
        ("elapsed_us", ctypes.c_double),
    ]


def _build_or_load_lib() -> ctypes.CDLL:
    here = os.path.dirname(os.path.abspath(__file__))
    src = os.path.join(here, "bitplane_ann_core.cpp")
    sys_name = platform.system()
    ext = "dylib" if sys_name == "Darwin" else "so"
    lib_path = os.path.join(here, f"libbitplane_ann.{ext}")

    need_build = (not os.path.exists(lib_path)) or (os.path.getmtime(src) > os.path.getmtime(lib_path))
    if need_build:
        cxx = "clang++" if sys_name == "Darwin" else "g++"
        cmd = [cxx, "-O3", "-std=c++17", "-ffp-contract=off", "-shared", "-fPIC", "-pthread"]
        mach = platform.machine().lower()
        if sys_name == "Darwin":
            cmd.append("-mcpu=native")
        elif mach in ("x86_64", "amd64"):
            cmd.extend(["-march=native", "-mavx2", "-mfma"])
        else:
            cmd.append("-march=native")
        cmd.extend([src, "-o", lib_path])
        subprocess.run(cmd, check=True)

    lib = ctypes.CDLL(lib_path)

    c_fp = ctypes.POINTER(ctypes.c_float)
    c_i32p = ctypes.POINTER(ctypes.c_int32)
    c_i64p = ctypes.POINTER(ctypes.c_int64)
    c_dp = ctypes.POINTER(ctypes.c_double)
    c_sp = ctypes.POINTER(QueryStatsC)

    lib.bp_create_flat.argtypes = [
        c_fp, ctypes.c_int64, ctypes.c_int, ctypes.c_int,
        ctypes.c_int, ctypes.c_int, c_fp, ctypes.c_int, ctypes.c_int,
    ]
    lib.bp_create_flat.restype = ctypes.c_void_p

    lib.bp_create_ivf.argtypes = [
        c_fp, ctypes.c_int64, ctypes.c_int, ctypes.c_int,
        ctypes.c_int, ctypes.c_int, c_fp, c_i32p, c_fp, ctypes.c_int,
    ]
    lib.bp_create_ivf.restype = ctypes.c_void_p

    lib.bp_destroy_index.argtypes = [ctypes.c_void_p]
    lib.bp_destroy_index.restype = None

    lib.bp_search_flat_batch.argtypes = [
        ctypes.c_void_p, c_fp, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
        c_i64p, c_fp, c_sp,
    ]
    lib.bp_search_flat_batch.restype = None

    lib.bp_search_flat_ablation_batch.argtypes = [
        ctypes.c_void_p, c_fp, ctypes.c_int, ctypes.c_int, ctypes.c_int,
        ctypes.c_int, ctypes.c_int, c_i64p, c_fp, c_dp, c_sp,
    ]
    lib.bp_search_flat_ablation_batch.restype = None

    lib.bp_search_ivf_batch.argtypes = [
        ctypes.c_void_p, c_fp, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
        c_i64p, c_fp, c_sp,
    ]
    lib.bp_search_ivf_batch.restype = None

    lib.bp_search_ivf_exact_ref_batch.argtypes = [
        ctypes.c_void_p, c_fp, ctypes.c_int, ctypes.c_int, ctypes.c_int, c_i64p, c_fp,
    ]
    lib.bp_search_ivf_exact_ref_batch.restype = None

    lib.bp_downgrade_zero_copy.argtypes = [ctypes.c_void_p, ctypes.c_int64, ctypes.c_int64, ctypes.c_int]
    lib.bp_downgrade_zero_copy.restype = ctypes.c_double

    lib.bp_benchmark_monolithic_reencode.argtypes = [c_fp, ctypes.c_int64, ctypes.c_int]
    lib.bp_benchmark_monolithic_reencode.restype = ctypes.c_double

    lib.bp_benchmark_monolithic_nibble_extract.argtypes = [ctypes.c_int64, ctypes.c_int]
    lib.bp_benchmark_monolithic_nibble_extract.restype = ctypes.c_double

    lib.bp_fp32_flat_batch.argtypes = [
        c_fp, ctypes.c_int64, ctypes.c_int, c_fp, ctypes.c_int,
        c_fp, ctypes.c_int, ctypes.c_int, ctypes.c_int, c_i64p, c_fp, c_dp,
    ]
    lib.bp_fp32_flat_batch.restype = None

    lib.bp_fp64_flat_batch.argtypes = [
        c_fp, ctypes.c_int64, ctypes.c_int, ctypes.c_int,
        c_fp, ctypes.c_int, ctypes.c_int, ctypes.c_int, c_i64p, c_fp, c_dp, c_dp,
    ]
    lib.bp_fp64_flat_batch.restype = None

    lib.bp_create_pdx_bond.argtypes = [c_fp, ctypes.c_int64, ctypes.c_int, ctypes.c_int]
    lib.bp_create_pdx_bond.restype = ctypes.c_void_p

    lib.bp_destroy_pdx_bond.argtypes = [ctypes.c_void_p]
    lib.bp_destroy_pdx_bond.restype = None

    c_u64p = ctypes.POINTER(ctypes.c_uint64)
    lib.bp_search_pdx_bond_batch.argtypes = [
        ctypes.c_void_p, c_fp, ctypes.c_int, ctypes.c_int, ctypes.c_int,
        c_i64p, c_fp, c_u64p, c_dp,
    ]
    lib.bp_search_pdx_bond_batch.restype = None

    lib.bp_get_arch_id.argtypes = []
    lib.bp_get_arch_id.restype = ctypes.c_int
    return lib


_LIB = _build_or_load_lib()


def get_simd_backend() -> str:
    aid = _LIB.bp_get_arch_id()
    return {1: "ARM64_NEON_SDOT", 2: "X86_64_AVX2", 0: "PORTABLE_SCALAR"}.get(aid, "UNKNOWN")


def adaptive_rotation_gate(X: np.ndarray, seed: int = 2027, sample_size: int = 1024) -> Tuple[bool, float, float]:
    """
    Theorem 3 Energy-Weighted Adaptive Crest-Factor Rotation Gate:
    Computes the energy-weighted block crest factor
        rho_E(x) = sqrt( (B / ||x||_2^2) * sum_g ||x^(g)||_inf^2 )
    before and after H_128 D_s rotation on up to `sample_size` vectors.
    Weighting by block energy matches Theorem 3(1)'s exact envelope and eliminates
    tail-block zero-padding bias on non-multiple-of-128 dimensions (e.g., D=784).
    """
    N, D = X.shape
    Dp = ((D + 127) // 128) * 128
    G = Dp // 128
    rng = np.random.default_rng(seed)
    idx = rng.choice(N, size=min(N, sample_size), replace=False)
    Xs = np.zeros((len(idx), Dp), dtype=np.float64)
    Xs[:, :D] = X[idx].astype(np.float64)

    H = np.array([[1.0]], dtype=np.float64)
    for _ in range(7):
        H = np.block([[H, H], [H, -H]])
    H /= math.sqrt(128.0)
    signs = rng.choice(np.array([-1.0, 1.0], dtype=np.float64), size=128)
    Q = H * signs[None, :]

    def energy_weighted_crest(A: np.ndarray) -> float:
        Ar = A.reshape(A.shape[0], G, 128)
        blk_max_sq = np.max(np.abs(Ar), axis=2) ** 2  # (n, G)
        sum_max_sq = np.sum(blk_max_sq, axis=1)        # (n,)
        norm_sq = np.sum(A * A, axis=1)                # (n,)
        valid = norm_sq > 0.0
        if not np.any(valid):
            return 0.0
        rho_e = np.sqrt((128.0 * sum_max_sq[valid]) / norm_sq[valid])
        return float(np.mean(rho_e))

    rho_raw = energy_weighted_crest(Xs)
    X_rot = np.einsum("ngb,cb->ngc", Xs.reshape(len(idx), G, 128), Q).reshape(len(idx), Dp)
    rho_rot = energy_weighted_crest(X_rot)
    # Require a tiny margin (0.5%) to prefer rotation so near-ties skip query FWHT overhead
    return (rho_rot < rho_raw * 0.995), rho_raw, rho_rot


def _summarize_stats(stats_arr, wall_sec: float, n_queries: int) -> Dict[str, float]:
    s1 = np.array([s.stage1_scanned for s in stats_arr], dtype=np.float64)
    fp = np.array([s.stage1_fast_pruned for s in stats_arr], dtype=np.float64)
    op = np.array([s.stage1_orth_pruned for s in stats_arr], dtype=np.float64)
    s2 = np.array([s.stage2_refined for s in stats_arr], dtype=np.float64)
    s3 = np.array([s.stage3_refined for s in stats_arr], dtype=np.float64)
    fb = np.array([s.fp32_fallbacks for s in stats_arr], dtype=np.float64)
    bp0 = np.array([s.bytes_plane0 for s in stats_arr], dtype=np.float64)
    bdh = np.array([s.bytes_dir_hot for s in stats_arr], dtype=np.float64)
    bp1 = np.array([s.bytes_plane1 for s in stats_arr], dtype=np.float64)
    bp2 = np.array([s.bytes_plane2 for s in stats_arr], dtype=np.float64)
    bdc = np.array([s.bytes_dir_cold for s in stats_arr], dtype=np.float64)
    bfb = np.array([s.bytes_fp32_fb for s in stats_arr], dtype=np.float64)
    lat = np.array([s.elapsed_us for s in stats_arr], dtype=np.float64)

    total_bytes = bp0 + bdh + bp1 + bp2 + bdc + bfb
    mean_s1 = float(np.mean(s1))
    mean_s2 = float(np.mean(s2))
    mean_s3 = float(np.mean(s3))
    return {
        "qps": float(n_queries / max(wall_sec, 1e-9)),
        "p50_ms": float(np.percentile(lat, 50) / 1000.0),
        "p99_ms": float(np.percentile(lat, 99) / 1000.0),
        "mean_ms": float(np.mean(lat) / 1000.0),
        "mean_stage1_scanned": mean_s1,
        "stage1_fast_prune_pct": float(100.0 * np.mean(fp) / max(mean_s1, 1.0)),
        "stage1_total_prune_pct": float(100.0 * (np.mean(fp) + np.mean(op)) / max(mean_s1, 1.0)),
        "stage2_surv_pct": float(100.0 * mean_s2 / max(mean_s1, 1.0)),
        "stage3_surv_pct": float(100.0 * mean_s3 / max(mean_s1, 1.0)),
        "mean_fp32_fallbacks": float(np.mean(fb)),
        "mean_bytes_total": float(np.mean(total_bytes)),
        "mean_bytes_plane0": float(np.mean(bp0)),
        "mean_bytes_dir_hot": float(np.mean(bdh)),
        "mean_bytes_plane12": float(np.mean(bp1 + bp2 + bdc)),
        "mean_bytes_fp32_fb": float(np.mean(bfb)),
    }


class BitPlaneIndex:
    """
    Certified Zero-False-Drop Slotted Bit-Plane Columnar Index (Flat or IVF-Residual).
    """

    def __init__(
        self,
        metric: str = "l2",
        use_rotation: Optional[bool] = None,
        partition_size: int = 4096,
        seed: int = 2027,
        keep_raw_fp32: bool = True,
        center_l2: bool = True,
    ):
        assert metric in ("l2", "ip", "cosine")
        self.metric_name = metric
        self.metric_code = 1 if metric == "l2" else 0
        self.use_rotation_req = use_rotation
        self.use_rotation = True
        self.partition_size = partition_size
        self.seed = seed
        self.keep_raw_fp32 = keep_raw_fp32
        self.center_l2 = center_l2
        self._handle = None
        self.N = 0
        self.D = 0
        self.Dp = 0
        self.is_ivf = False
        self.nlist = 0
        self.mean_shift: Optional[np.ndarray] = None
        self.rho_raw = 0.0
        self.rho_rot = 0.0
        rng = np.random.default_rng(seed)
        self.signs = np.ascontiguousarray(rng.choice(np.array([-1.0, 1.0], dtype=np.float32), size=128))

    def _preprocess(self, X: np.ndarray, is_build: bool) -> np.ndarray:
        X = np.ascontiguousarray(X, dtype=np.float32)
        if self.metric_name == "cosine":
            norms = np.linalg.norm(X.astype(np.float64), axis=1, keepdims=True)
            X = np.where(norms > 0.0, X.astype(np.float64) / np.where(norms > 0.0, norms, 1.0), 0.0).astype(np.float32)
        return np.ascontiguousarray(X, dtype=np.float32)

    def build_flat(self, X: np.ndarray) -> float:
        t0 = time.perf_counter()
        Xp = self._preprocess(X, is_build=True)
        self.N, self.D = Xp.shape
        self.Dp = ((self.D + 127) // 128) * 128
        self.is_ivf = False

        # Evaluate energy-weighted rotation gate on the actual centered distribution for L2!
        if self.metric_name == "l2" and self.center_l2 and self.N > 0:
            sample_idx = np.random.default_rng(self.seed).choice(self.N, size=min(self.N, 1024), replace=False)
            mu = np.mean(Xp.astype(np.float64), axis=0, keepdims=True)
            X_gate = (Xp[sample_idx].astype(np.float64) - mu).astype(np.float32)
        else:
            X_gate = Xp
        gate_on, self.rho_raw, self.rho_rot = adaptive_rotation_gate(X_gate, seed=self.seed)
        self.use_rotation = gate_on if self.use_rotation_req is None else bool(self.use_rotation_req)

        if self._handle is not None:
            _LIB.bp_destroy_index(self._handle)
        self._handle = _LIB.bp_create_flat(
            Xp.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            self.N, self.D, self.metric_code,
            1 if self.use_rotation else 0,
            self.partition_size,
            self.signs.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            1 if self.keep_raw_fp32 else 0,
            1 if self.center_l2 else 0,
        )
        return time.perf_counter() - t0

    def build_ivf(self, X: np.ndarray, centroids: np.ndarray, assignments: np.ndarray) -> float:
        t0 = time.perf_counter()
        Xp = self._preprocess(X, is_build=True)
        Cp = np.ascontiguousarray(centroids, dtype=np.float32)
        assign = np.ascontiguousarray(assignments, dtype=np.int32)
        self.N, self.D = Xp.shape
        self.Dp = ((self.D + 127) // 128) * 128
        self.is_ivf = True
        self.nlist = Cp.shape[0]

        sample_idx = np.random.default_rng(self.seed).choice(self.N, size=min(self.N, 1024), replace=False)
        res_sample = Xp[sample_idx] - Cp[assign[sample_idx]]
        gate_on, self.rho_raw, self.rho_rot = adaptive_rotation_gate(res_sample, seed=self.seed)
        self.use_rotation = gate_on if self.use_rotation_req is None else bool(self.use_rotation_req)

        if self._handle is not None:
            _LIB.bp_destroy_index(self._handle)
        self._handle = _LIB.bp_create_ivf(
            Xp.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            self.N, self.D, self.metric_code,
            1 if self.use_rotation else 0,
            self.nlist,
            Cp.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            assign.ctypes.data_as(ctypes.POINTER(ctypes.c_int32)),
            self.signs.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            1 if self.keep_raw_fp32 else 0,
        )
        return time.perf_counter() - t0

    def search(
        self,
        Q: np.ndarray,
        k: int = 10,
        exact: bool = True,
        exact_ordered: bool = True,
        nprobe: int = 32,
        n_threads: int = 1,
    ) -> Tuple[np.ndarray, np.ndarray, Dict[str, float]]:
        Qp = self._preprocess(Q, is_build=False)
        nq = Qp.shape[0]
        ids = np.empty((nq, k), dtype=np.int64)
        scores = np.empty((nq, k), dtype=np.float32)
        stats_arr = (QueryStatsC * nq)()
        # mode: 0 = Certified Exact Ordered + Exact Scores; 1 = Plane-0 Approx; 2 = Certified Exact Membership
        mode = (0 if exact_ordered else 2) if exact else 1

        t0 = time.perf_counter()
        if self.is_ivf:
            _LIB.bp_search_ivf_batch(
                self._handle,
                Qp.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
                nq, k, nprobe, mode, n_threads,
                ids.ctypes.data_as(ctypes.POINTER(ctypes.c_int64)),
                scores.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
                stats_arr,
            )
        else:
            _LIB.bp_search_flat_batch(
                self._handle,
                Qp.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
                nq, k, mode, n_threads,
                ids.ctypes.data_as(ctypes.POINTER(ctypes.c_int64)),
                scores.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
                stats_arr,
            )
        wall = time.perf_counter() - t0
        return ids, scores, _summarize_stats(stats_arr, wall, nq)

    def search_ablation(
        self,
        Q: np.ndarray,
        k: int = 10,
        exact: bool = True,
        exact_ordered: bool = True,
        ablation_flags: int = 0,
        n_threads: int = 1,
        approx_on_demoted: bool = False,
    ) -> Tuple[np.ndarray, np.ndarray, np.ndarray, Dict[str, float]]:
        """Flat search returning exact binary64 scores + component ablation flags."""
        assert not self.is_ivf
        Qp = self._preprocess(Q, is_build=False)
        nq = Qp.shape[0]
        ids = np.empty((nq, k), dtype=np.int64)
        scores = np.empty((nq, k), dtype=np.float32)
        scores_f64 = np.empty((nq, k), dtype=np.float64)
        stats_arr = (QueryStatsC * nq)()
        if approx_on_demoted:
            mode = 3
        else:
            mode = (0 if exact_ordered else 2) if exact else 1
        t0 = time.perf_counter()
        _LIB.bp_search_flat_ablation_batch(
            self._handle,
            Qp.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            nq, k, mode, ablation_flags, n_threads,
            ids.ctypes.data_as(ctypes.POINTER(ctypes.c_int64)),
            scores.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            scores_f64.ctypes.data_as(ctypes.POINTER(ctypes.c_double)),
            stats_arr,
        )
        wall = time.perf_counter() - t0
        return ids, scores, scores_f64, _summarize_stats(stats_arr, wall, nq)

    def search_ivf_exact_ref(self, Q: np.ndarray, k: int = 10, nprobe: int = 32) -> Tuple[np.ndarray, np.ndarray]:
        """Exhaustive binary64 ground-truth over the IDENTICAL probed IVF clusters."""
        assert self.is_ivf and self.keep_raw_fp32
        Qp = self._preprocess(Q, is_build=False)
        nq = Qp.shape[0]
        ids = np.empty((nq, k), dtype=np.int64)
        scores = np.empty((nq, k), dtype=np.float32)
        _LIB.bp_search_ivf_exact_ref_batch(
            self._handle,
            Qp.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            nq, k, nprobe,
            ids.ctypes.data_as(ctypes.POINTER(ctypes.c_int64)),
            scores.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
        )
        return ids, scores

    def downgrade_zero_copy(self, part_start: int, part_end: int, target_tier: int = 1) -> float:
        return float(_LIB.bp_downgrade_zero_copy(self._handle, part_start, part_end, target_tier))

    def memory_footprint_bytes(self, active_planes: int = 3) -> Dict[str, int]:
        """
        Unified exact payload byte accounting (identical across all metrics and tables!):
          - plane_bytes      = N * (Dp / 2)
          - hot_dir_bytes    = N * (G * 4 + 16 + (8 if L2 else 0))
                               [alpha + 16B HotMeta1(beta1,e_perp1,x_norm,xhat_norm1) + optional 8B binary64 h_i]
          - cold_dir_bytes   = N * (24 if active_planes >= 2 else 0)  [per-partition ColdMeta23, freed at Tier 1]
          - ivf_meta_bytes   = (nlist * D * 4 + N * 8) if is_ivf else 0
          - raw_fp32_bytes   = N * D * 4
          - total_exact_ram  = full_active_bytes + raw_fp32_bytes
        """
        G = self.Dp // 128
        plane_bytes = self.N * (self.Dp // 2)
        h_bytes = 8 if self.metric_code == 1 else 0
        hot_dir = self.N * (G * 4 + 16 + h_bytes)
        cold_dir = self.N * (24 if active_planes >= 2 else 0)
        ivf_meta = (self.nlist * self.D * 4 + self.N * 8) if self.is_ivf else 0
        full_encoded = active_planes * plane_bytes + hot_dir + cold_dir
        raw_fp32 = self.N * self.D * 4
        return {
            "plane0_bytes": plane_bytes,
            "hot_dir_bytes": hot_dir,
            "plane0_plus_hot_dir_bytes": plane_bytes + hot_dir,
            "cold_dir_bytes": cold_dir,
            "ivf_meta_bytes": ivf_meta,
            "full_active_bytes": full_encoded,
            "full_with_ivf_meta_bytes": full_encoded + ivf_meta,
            "raw_fp32_bytes": raw_fp32,
            "total_with_ram_fp32_bytes": full_encoded + ivf_meta + raw_fp32,
        }

    def close(self):
        if self._handle is not None:
            _LIB.bp_destroy_index(self._handle)
            self._handle = None

    def __del__(self):
        self.close()


def benchmark_monolithic_reencode_us(X: np.ndarray) -> float:
    Xc = np.ascontiguousarray(X, dtype=np.float32)
    return float(_LIB.bp_benchmark_monolithic_reencode(
        Xc.ctypes.data_as(ctypes.POINTER(ctypes.c_float)), Xc.shape[0], Xc.shape[1]
    ))


def benchmark_monolithic_nibble_extract_us(n_vecs: int, dim: int) -> float:
    return float(_LIB.bp_benchmark_monolithic_nibble_extract(n_vecs, dim))


def fp32_flat_search_cpp(
    X: np.ndarray, Q: np.ndarray, k: int = 10, metric: str = "l2", n_threads: int = 1
) -> Tuple[np.ndarray, np.ndarray, Dict[str, float]]:
    Xc = np.ascontiguousarray(X, dtype=np.float32)
    Qc = np.ascontiguousarray(Q, dtype=np.float32)
    if metric == "cosine":
        nx = np.linalg.norm(Xc.astype(np.float64), axis=1, keepdims=True)
        nq_n = np.linalg.norm(Qc.astype(np.float64), axis=1, keepdims=True)
        Xc = np.ascontiguousarray(np.where(nx > 0, Xc.astype(np.float64) / np.where(nx > 0, nx, 1.0), 0.0), dtype=np.float32)
        Qc = np.ascontiguousarray(np.where(nq_n > 0, Qc.astype(np.float64) / np.where(nq_n > 0, nq_n, 1.0), 0.0), dtype=np.float32)
    mcode = 1 if metric == "l2" else 0
    hsq = np.ascontiguousarray(0.5 * np.sum(Xc.astype(np.float64) ** 2, axis=1), dtype=np.float32) if mcode == 1 else np.zeros(Xc.shape[0], dtype=np.float32)
    nq = Qc.shape[0]
    ids = np.empty((nq, k), dtype=np.int64)
    scores = np.empty((nq, k), dtype=np.float32)
    lat_us = np.empty(nq, dtype=np.float64)
    t0 = time.perf_counter()
    _LIB.bp_fp32_flat_batch(
        Xc.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
        Xc.shape[0], Xc.shape[1],
        hsq.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
        mcode,
        Qc.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
        nq, k, n_threads,
        ids.ctypes.data_as(ctypes.POINTER(ctypes.c_int64)),
        scores.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
        lat_us.ctypes.data_as(ctypes.POINTER(ctypes.c_double)),
    )
    wall = time.perf_counter() - t0
    return ids, scores, {
        "qps": float(nq / max(wall, 1e-9)),
        "p50_ms": float(np.percentile(lat_us, 50) / 1000.0),
        "p99_ms": float(np.percentile(lat_us, 99) / 1000.0),
        "mean_ms": float(np.mean(lat_us) / 1000.0),
        "mean_bytes_total": float(Xc.shape[0] * Xc.shape[1] * 4),
    }


def fp64_flat_search_cpp(
    X: np.ndarray, Q: np.ndarray, k: int = 10, metric: str = "l2", n_threads: int = 1
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, Dict[str, float]]:
    """Canonical executable binary64 exact oracle full-scan baseline."""
    Xc = np.ascontiguousarray(X, dtype=np.float32)
    Qc = np.ascontiguousarray(Q, dtype=np.float32)
    if metric == "cosine":
        nx = np.linalg.norm(Xc.astype(np.float64), axis=1, keepdims=True)
        nq_n = np.linalg.norm(Qc.astype(np.float64), axis=1, keepdims=True)
        Xc = np.ascontiguousarray(np.where(nx > 0, Xc.astype(np.float64) / np.where(nx > 0, nx, 1.0), 0.0), dtype=np.float32)
        Qc = np.ascontiguousarray(np.where(nq_n > 0, Qc.astype(np.float64) / np.where(nq_n > 0, nq_n, 1.0), 0.0), dtype=np.float32)
    mcode = 1 if metric == "l2" else 0
    nq = Qc.shape[0]
    ids = np.empty((nq, k), dtype=np.int64)
    scores = np.empty((nq, k), dtype=np.float32)
    scores_f64 = np.empty((nq, k), dtype=np.float64)
    lat_us = np.empty(nq, dtype=np.float64)
    t0 = time.perf_counter()
    _LIB.bp_fp64_flat_batch(
        Xc.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
        Xc.shape[0], Xc.shape[1], mcode,
        Qc.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
        nq, k, n_threads,
        ids.ctypes.data_as(ctypes.POINTER(ctypes.c_int64)),
        scores.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
        scores_f64.ctypes.data_as(ctypes.POINTER(ctypes.c_double)),
        lat_us.ctypes.data_as(ctypes.POINTER(ctypes.c_double)),
    )
    wall = time.perf_counter() - t0
    return ids, scores, scores_f64, {
        "qps": float(nq / max(wall, 1e-9)),
        "p50_ms": float(np.percentile(lat_us, 50) / 1000.0),
        "p99_ms": float(np.percentile(lat_us, 99) / 1000.0),
        "mean_ms": float(np.mean(lat_us) / 1000.0),
        "mean_bytes_total": float(Xc.shape[0] * Xc.shape[1] * 4),
    }


class PDXBondExactIndex:
    """Matched C++ PDX-BOND-style dimension-major vertical exact pruning baseline."""

    def __init__(self, metric: str = "l2"):
        self.metric_name = metric
        self.metric_code = 1 if metric == "l2" else 0
        self._handle = None
        self.N = 0
        self.D = 0

    def _prep(self, X: np.ndarray) -> np.ndarray:
        Xc = np.ascontiguousarray(X, dtype=np.float32)
        if self.metric_name == "cosine":
            nx = np.linalg.norm(Xc.astype(np.float64), axis=1, keepdims=True)
            Xc = np.ascontiguousarray(np.where(nx > 0, Xc.astype(np.float64) / np.where(nx > 0, nx, 1.0), 0.0), dtype=np.float32)
        return Xc

    def build(self, X: np.ndarray) -> float:
        t0 = time.perf_counter()
        Xc = self._prep(X)
        self.N, self.D = Xc.shape
        if self._handle is not None:
            _LIB.bp_destroy_pdx_bond(self._handle)
        self._handle = _LIB.bp_create_pdx_bond(
            Xc.ctypes.data_as(ctypes.POINTER(ctypes.c_float)), self.N, self.D, self.metric_code
        )
        return time.perf_counter() - t0

    def search(self, Q: np.ndarray, k: int = 10, n_threads: int = 1) -> Tuple[np.ndarray, np.ndarray, Dict[str, float]]:
        Qc = self._prep(Q)
        nq = Qc.shape[0]
        ids = np.empty((nq, k), dtype=np.int64)
        scores = np.empty((nq, k), dtype=np.float32)
        bytes_arr = np.empty(nq, dtype=np.uint64)
        lat_us = np.empty(nq, dtype=np.float64)
        t0 = time.perf_counter()
        _LIB.bp_search_pdx_bond_batch(
            self._handle,
            Qc.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            nq, k, n_threads,
            ids.ctypes.data_as(ctypes.POINTER(ctypes.c_int64)),
            scores.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            bytes_arr.ctypes.data_as(ctypes.POINTER(ctypes.c_uint64)),
            lat_us.ctypes.data_as(ctypes.POINTER(ctypes.c_double)),
        )
        wall = time.perf_counter() - t0
        return ids, scores, {
            "qps": float(nq / max(wall, 1e-9)),
            "p50_ms": float(np.percentile(lat_us, 50) / 1000.0),
            "p99_ms": float(np.percentile(lat_us, 99) / 1000.0),
            "mean_bytes_total": float(np.mean(bytes_arr)),
        }

    def close(self):
        if self._handle is not None:
            _LIB.bp_destroy_pdx_bond(self._handle)
            self._handle = None

    def __del__(self):
        self.close()

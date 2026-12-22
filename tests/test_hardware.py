from __future__ import annotations

from app.config import Settings
from app.hardware import (
    MODEL_BASE,
    MODEL_LARGE_TURBO,
    MODEL_SMALL,
    GpuInfo,
    HardwareSnapshot,
    select_runtime_profile,
)


def _snap(
    *,
    gpu: GpuInfo | None = None,
    gpus: tuple[GpuInfo, ...] | None = None,
    ct2_cuda: int = 1,
    cpu_cores: int = 8,
) -> HardwareSnapshot:
    all_gpus = gpus if gpus is not None else ((gpu,) if gpu else ())
    return HardwareSnapshot(
        cpu_cores=cpu_cores,
        ct2_cuda_device_count=ct2_cuda if all_gpus else 0,
        gpus=all_gpus,
        selected_gpu=gpu,
    )


def test_rtx_3050_4gb_selects_small_int8_float16():
    # Laptop RTX 3050 4 GB with ~3.1 GB free after Windows/browser
    gpu = GpuInfo(
        index=0,
        name="NVIDIA GeForce RTX 3050 Laptop GPU",
        total_vram_mb=4096,
        free_vram_mb=3100,
        used_vram_mb=996,
        compute_capability=(8, 6),
    )
    profile = select_runtime_profile(_snap(gpu=gpu), Settings())
    assert profile.device == "cuda"
    assert profile.compute_type == "int8_float16"
    assert profile.model_id == MODEL_SMALL
    assert profile.tier == "gpu-compact-4gb"
    assert profile.usable_vram_mb == 2076


def test_rtx_4050_6gb_selects_large_v3_turbo_quantized():
    # Laptop RTX 4050 6 GB with ~5.0 GB free
    gpu = GpuInfo(
        index=0,
        name="NVIDIA GeForce RTX 4050 Laptop GPU",
        total_vram_mb=6144,
        free_vram_mb=5000,
        used_vram_mb=1144,
        compute_capability=(8, 9),
    )
    profile = select_runtime_profile(_snap(gpu=gpu), Settings())
    assert profile.device == "cuda"
    assert profile.compute_type == "int8_float16"
    assert profile.model_id == MODEL_LARGE_TURBO
    assert profile.tier == "gpu-mid-6gb"


def test_high_vram_gpu_selects_float16_large_v3_turbo():
    gpu = GpuInfo(
        index=0,
        name="NVIDIA GeForce RTX 4060 Laptop GPU",
        total_vram_mb=8192,
        free_vram_mb=7200,
        used_vram_mb=992,
        compute_capability=(8, 9),
    )
    profile = select_runtime_profile(_snap(gpu=gpu), Settings())
    assert profile.device == "cuda"
    assert profile.compute_type == "float16"
    assert profile.model_id == MODEL_LARGE_TURBO
    assert profile.tier == "gpu-high"


def test_tight_vram_falls_back_to_base_then_cpu():
    # 1.8 GB free -> 776 MB usable after 1024 MB headroom -> base on CUDA
    tight = GpuInfo(
        index=0,
        name="NVIDIA GeForce RTX 3050 Laptop GPU",
        total_vram_mb=4096,
        free_vram_mb=1800,
        used_vram_mb=2296,
        compute_capability=(8, 6),
    )
    profile_tight = select_runtime_profile(_snap(gpu=tight), Settings())
    assert profile_tight.device == "cuda"
    assert profile_tight.model_id == MODEL_BASE
    assert profile_tight.tier == "gpu-tight"

    # 1.2 GB free -> 176 MB usable -> CPU fallback to prevent CUDA OOM
    oom_risk = GpuInfo(
        index=0,
        name="NVIDIA GeForce RTX 3050 Laptop GPU",
        total_vram_mb=4096,
        free_vram_mb=1200,
        used_vram_mb=2896,
        compute_capability=(8, 6),
    )
    profile_oom = select_runtime_profile(_snap(gpu=oom_risk), Settings())
    assert profile_oom.device == "cpu"
    assert profile_oom.compute_type == "int8"
    assert profile_oom.tier == "cpu-low-vram-fallback"


def test_pascal_gpu_uses_int8_instead_of_float16():
    # GTX 1060 6 GB (Pascal CC 6.1, no Tensor Cores)
    gpu = GpuInfo(
        index=0,
        name="NVIDIA GeForce GTX 1060 6GB",
        total_vram_mb=6144,
        free_vram_mb=5200,
        used_vram_mb=944,
        compute_capability=(6, 1),
    )
    profile = select_runtime_profile(_snap(gpu=gpu), Settings())
    assert profile.device == "cuda"
    assert profile.compute_type == "int8"


def test_cpu_fallback_when_no_gpu_or_ct2_has_no_cuda():
    # No GPU at all
    p1 = select_runtime_profile(_snap(gpu=None, cpu_cores=4), Settings())
    assert p1.device == "cpu"
    assert p1.compute_type == "int8"
    assert p1.model_id == MODEL_BASE

    # NVML sees GPU, but container lacks CUDA runtime (ct2_cuda=0)
    gpu = GpuInfo(0, "RTX 4050", 6144, 5200, 944, (8, 9))
    p2 = select_runtime_profile(_snap(gpu=gpu, ct2_cuda=0, cpu_cores=8), Settings())
    assert p2.device == "cpu"
    assert p2.model_id == MODEL_SMALL


def test_explicit_env_overrides_win():
    gpu = GpuInfo(0, "RTX 4050", 6144, 5200, 944, (8, 9))
    settings = Settings(
        whisper_device="cpu",
        whisper_model="tiny",
        whisper_compute_type="int8",
    )
    profile = select_runtime_profile(_snap(gpu=gpu), settings)
    assert profile.device == "cpu"
    assert profile.model_id == "tiny"
    assert profile.compute_type == "int8"
    assert profile.tier == "custom-override"

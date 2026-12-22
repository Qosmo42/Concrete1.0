from __future__ import annotations

import logging
import os
from dataclasses import asdict, dataclass

from app.config import Settings

logger = logging.getLogger(__name__)

# Default model IDs per VRAM tier (multilingual French + English friendly)
MODEL_LARGE_TURBO = "deepdml/faster-whisper-large-v3-turbo-ct2"
MODEL_MEDIUM = "medium"
MODEL_SMALL = "small"
MODEL_BASE = "base"


@dataclass(frozen=True)
class GpuInfo:
    index: int
    name: str
    total_vram_mb: int
    free_vram_mb: int
    used_vram_mb: int
    compute_capability: tuple[int, int]
    driver_version: str | None = None


@dataclass(frozen=True)
class HardwareSnapshot:
    cpu_cores: int
    ct2_cuda_device_count: int
    gpus: tuple[GpuInfo, ...]
    selected_gpu: GpuInfo | None
    probe_warnings: tuple[str, ...] = ()

    def to_dict(self) -> dict:
        data = asdict(self)
        if self.selected_gpu is not None:
            cc = self.selected_gpu.compute_capability
            data["selected_gpu"]["compute_capability"] = f"{cc[0]}.{cc[1]}"
        for gpu in data["gpus"]:
            cc = gpu["compute_capability"]
            gpu["compute_capability"] = f"{cc[0]}.{cc[1]}"
        return data


@dataclass(frozen=True)
class RuntimeProfile:
    device: str  # "cuda" | "cpu"
    device_index: int
    compute_type: str  # "float16" | "int8_float16" | "int8" | "float32"
    model_id: str
    usable_vram_mb: int
    tier: str
    selection_reason: str
    cpu_threads: int

    def to_dict(self) -> dict:
        return asdict(self)


def _probe_ctranslate2_cuda_count() -> tuple[int, str | None]:
    try:
        import ctranslate2

        return int(ctranslate2.get_cuda_device_count()), None
    except Exception as exc:  # pragma: no cover - depends on local install
        return 0, f"ctranslate2 CUDA probe failed: {exc}"


def _probe_nvml_gpus() -> tuple[list[GpuInfo], str | None]:
    try:
        import pynvml
    except Exception as exc:  # pragma: no cover - depends on local install
        return [], f"NVML unavailable (pynvml import failed: {exc})"

    initialized = False
    try:
        pynvml.nvmlInit()
        initialized = True
        raw_driver = pynvml.nvmlSystemGetDriverVersion()
        driver_version = (
            raw_driver.decode("utf-8", errors="ignore")
            if isinstance(raw_driver, bytes)
            else str(raw_driver)
        )
        count = int(pynvml.nvmlDeviceGetCount())
        gpus: list[GpuInfo] = []
        for idx in range(count):
            handle = pynvml.nvmlDeviceGetHandleByIndex(idx)
            raw_name = pynvml.nvmlDeviceGetName(handle)
            name = (
                raw_name.decode("utf-8", errors="ignore")
                if isinstance(raw_name, bytes)
                else str(raw_name)
            )
            mem = pynvml.nvmlDeviceGetMemoryInfo(handle)
            major, minor = pynvml.nvmlDeviceGetCudaComputeCapability(handle)
            gpus.append(
                GpuInfo(
                    index=idx,
                    name=name,
                    total_vram_mb=int(mem.total // (1024 * 1024)),
                    free_vram_mb=int(mem.free // (1024 * 1024)),
                    used_vram_mb=int(mem.used // (1024 * 1024)),
                    compute_capability=(int(major), int(minor)),
                    driver_version=driver_version,
                )
            )
        return gpus, None
    except Exception as exc:
        return [], f"No NVIDIA GPU detected via NVML ({exc})"
    finally:
        if initialized:
            try:
                pynvml.nvmlShutdown()
            except Exception:
                pass


def detect_hardware() -> HardwareSnapshot:
    """Inspect attached NVIDIA GPUs, free/total VRAM, CUDA support, and CPU cores."""
    cpu_cores = os.cpu_count() or 2
    warnings: list[str] = []

    ct2_count, ct2_warn = _probe_ctranslate2_cuda_count()
    if ct2_warn:
        warnings.append(ct2_warn)

    gpus, nvml_warn = _probe_nvml_gpus()
    if nvml_warn:
        warnings.append(nvml_warn)

    if gpus and ct2_count == 0:
        warnings.append(
            "NVML found an NVIDIA GPU, but CTranslate2 reports 0 CUDA devices. "
            "Check CUDA/cuDNN libraries or container GPU passthrough (--gpus all)."
        )

    selected_gpu = max(gpus, key=lambda g: g.free_vram_mb) if gpus else None
    return HardwareSnapshot(
        cpu_cores=cpu_cores,
        ct2_cuda_device_count=ct2_count,
        gpus=tuple(gpus),
        selected_gpu=selected_gpu,
        probe_warnings=tuple(warnings),
    )


def _pick_auto_profile(hw: HardwareSnapshot, headroom_mb: int) -> tuple[str, int, str, str, int, str, str]:
    """Return (device, device_index, compute_type, model_id, usable_vram_mb, tier, reason)."""
    gpu = hw.selected_gpu
    cuda_usable = gpu is not None and hw.ct2_cuda_device_count > 0

    if not cuda_usable or gpu is None:
        cpu_model = MODEL_SMALL if hw.cpu_cores >= 6 else MODEL_BASE
        return (
            "cpu",
            0,
            "int8",
            cpu_model,
            0,
            "cpu-fallback",
            f"No usable CUDA GPU detected; falling back to CPU int8 with '{cpu_model}' ({hw.cpu_cores} cores).",
        )

    major, minor = gpu.compute_capability
    if (major, minor) < (6, 0):
        cpu_model = MODEL_SMALL if hw.cpu_cores >= 6 else MODEL_BASE
        return (
            "cpu",
            0,
            "int8",
            cpu_model,
            0,
            "cpu-legacy-gpu",
            f"GPU '{gpu.name}' has compute capability {major}.{minor} (< 6.0); using CPU int8.",
        )

    usable_vram_mb = max(0, gpu.free_vram_mb - headroom_mb)
    tensor_cores = (major, minor) >= (7, 0)

    # Tier 3: >= 5.0 GB usable VRAM (typical 8 GB+ GPUs)
    if usable_vram_mb >= 5000:
        compute = "float16" if tensor_cores else "int8"
        return (
            "cuda",
            gpu.index,
            compute,
            MODEL_LARGE_TURBO,
            usable_vram_mb,
            "gpu-high",
            f"{gpu.name} ({gpu.free_vram_mb} MB free / {gpu.total_vram_mb} MB total, "
            f"{usable_vram_mb} MB usable) -> large-v3-turbo ({compute}).",
        )

    # Tier 2: 2.6 - 5.0 GB usable VRAM (typical 6 GB laptop GPUs: RTX 3050 6GB, 3060, 4050)
    if usable_vram_mb >= 2600:
        compute = "int8_float16" if tensor_cores else "int8"
        return (
            "cuda",
            gpu.index,
            compute,
            MODEL_LARGE_TURBO,
            usable_vram_mb,
            "gpu-mid-6gb",
            f"{gpu.name} ({gpu.free_vram_mb} MB free / {gpu.total_vram_mb} MB total, "
            f"{usable_vram_mb} MB usable) -> large-v3-turbo quantized ({compute}).",
        )

    # Tier 1: 1.2 - 2.6 GB usable VRAM (typical 4 GB laptop GPUs: RTX 3050 4GB under Windows/desktop load)
    if usable_vram_mb >= 1200:
        compute = "int8_float16" if tensor_cores else "int8"
        return (
            "cuda",
            gpu.index,
            compute,
            MODEL_SMALL,
            usable_vram_mb,
            "gpu-compact-4gb",
            f"{gpu.name} ({gpu.free_vram_mb} MB free / {gpu.total_vram_mb} MB total, "
            f"{usable_vram_mb} MB usable) -> small ({compute}) to stay safely under VRAM limit.",
        )

    # Tier 0.5: 650 - 1200 MB usable VRAM (tight VRAM on 4 GB GPU sharing display/browser/local LLM)
    if usable_vram_mb >= 650:
        compute = "int8_float16" if tensor_cores else "int8"
        return (
            "cuda",
            gpu.index,
            compute,
            MODEL_BASE,
            usable_vram_mb,
            "gpu-tight",
            f"{gpu.name} has tight free VRAM ({gpu.free_vram_mb} MB free, {usable_vram_mb} MB usable) "
            f"-> base ({compute}).",
        )

    # Not enough free VRAM for safe GPU execution -> fallback to CPU
    cpu_model = MODEL_SMALL if hw.cpu_cores >= 6 else MODEL_BASE
    return (
        "cpu",
        0,
        "int8",
        cpu_model,
        usable_vram_mb,
        "cpu-low-vram-fallback",
        f"{gpu.name} only has {gpu.free_vram_mb} MB free VRAM ({usable_vram_mb} MB after {headroom_mb} MB headroom); "
        f"falling back to CPU int8 ({cpu_model}) to avoid CUDA OOM.",
    )


def select_runtime_profile(hw: HardwareSnapshot, settings: Settings) -> RuntimeProfile:
    """Resolve final device, compute_type, and Whisper model from hardware + env overrides."""
    (
        device,
        device_index,
        compute_type,
        model_id,
        usable_vram_mb,
        tier,
        reason,
    ) = _pick_auto_profile(hw, settings.vram_headroom_mb)

    overrides: list[str] = []

    req_device = settings.whisper_device.strip().lower()
    if req_device in ("cpu", "cuda"):
        if req_device == "cuda" and hw.ct2_cuda_device_count == 0:
            logger.warning("WHISPER_DEVICE=cuda requested, but CTranslate2 sees 0 CUDA devices; keeping cpu.")
            overrides.append("requested device=cuda unavailable, kept cpu")
        else:
            device = req_device
            if device == "cpu":
                device_index = 0
                if settings.whisper_compute_type.strip().lower() == "auto":
                    compute_type = "int8"
            overrides.append(f"device={device}")

    req_compute = settings.whisper_compute_type.strip().lower()
    if req_compute not in ("", "auto"):
        compute_type = req_compute
        overrides.append(f"compute_type={compute_type}")

    req_model = settings.whisper_model.strip()
    if req_model.lower() not in ("", "auto"):
        model_id = req_model
        overrides.append(f"model={model_id}")

    if overrides:
        tier = "custom-override"
        reason = f"{reason} [overrides: {', '.join(overrides)}]"

    cpu_threads = settings.whisper_cpu_threads
    if cpu_threads <= 0:
        cpu_threads = max(1, min(hw.cpu_cores, 8))

    return RuntimeProfile(
        device=device,
        device_index=device_index,
        compute_type=compute_type,
        model_id=model_id,
        usable_vram_mb=usable_vram_mb,
        tier=tier,
        selection_reason=reason,
        cpu_threads=cpu_threads,
    )

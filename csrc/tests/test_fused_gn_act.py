"""Exercise the Stage 5 fused GN kernel on the CAN shapes using CUDA, PyTorch, and NumPy.

Source toolchain/activate.sh in the diffusion-sim environment before running.
Pass --library to test the built plugin or omit it to compile the kernel directly.
"""

import argparse
from contextlib import ExitStack
import ctypes as ct
import hashlib
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
import torch
from torch.nn import functional as F

ROOT = Path(__file__).resolve().parents[2]
KERNEL = ROOT / "csrc/plugins/fused_gn_act_kernel.cu"
SHAPES = ((512, 16), (1024, 8), (2048, 4), (1024, 4), (512, 8))
MODES = ("mish", "film", "residual")
EPS = 1e-5
RAW_MAX_LIMIT = 1e-3
RAW_P99_LIMIT = 2e-4


def bind(library, name, *argtypes):
    function = getattr(library, name)
    function.argtypes = argtypes
    function.restype = ct.c_int

    def check(status, function, _arguments):
        if status:
            raise RuntimeError(f"{function.__name__} returned CUDA status {status}")

    function.errcheck = check
    return function


class Kernel:
    def __init__(self, path):
        runtime = ct.CDLL("libcudart.so.12")
        ptr = ct.c_void_p
        self.alloc = bind(runtime, "cudaMalloc", ct.POINTER(ptr), ct.c_size_t)
        self.free = bind(runtime, "cudaFree", ptr)
        self.copy = bind(runtime, "cudaMemcpy", ptr, ptr, ct.c_size_t, ct.c_int)
        self.create = bind(runtime, "cudaStreamCreate", ct.POINTER(ptr))
        self.destroy = bind(runtime, "cudaStreamDestroy", ptr)
        self.wait = bind(runtime, "cudaStreamSynchronize", ptr)
        self.launch = bind(
            ct.CDLL(str(path)), "can_fused_gn", *([ptr] * 6), *([ct.c_int] * 4), ct.c_float, ptr
        )

    def __call__(self, data, mode, layout, eps):
        x, gamma, beta, scale, bias, residual = data
        hwc = layout == "HWC"
        if hwc:
            x = np.ascontiguousarray(x.T)
            residual = np.ascontiguousarray(residual.T)
        output = np.empty_like(x)
        inputs = (x, gamma, beta, (None, scale, residual)[mode], bias if mode == 1 else None)
        with ExitStack() as stack:
            stream = ct.c_void_p()
            self.create(ct.byref(stream))
            stack.callback(self.destroy, stream)
            pointers = []
            for array in (*inputs, output):
                pointer = ct.c_void_p()
                if array is not None:
                    self.alloc(ct.byref(pointer), array.nbytes)
                    stack.callback(self.free, pointer)
                    if array is not output:
                        self.copy(pointer, array.ctypes.data, array.nbytes, 1)
                pointers.append(pointer)
            channels, length = x.T.shape if hwc else x.shape
            self.launch(*pointers, channels, length, mode, hwc, eps, stream)
            self.wait(stream)
            self.copy(output.ctypes.data, pointers[-1], output.nbytes, 2)
        return np.ascontiguousarray(output.T) if hwc else output


def reference(data, mode, dtype, eps):
    x, gamma, beta, scale, bias, residual = (array.astype(dtype) for array in data)
    group = x.reshape(8, -1)
    anchored = group - group[:, :1]
    centered = anchored - anchored.mean(axis=1, keepdims=True)
    variance = (centered**2).mean(axis=1, keepdims=True)
    normalized = (centered / np.sqrt(variance + dtype(eps))).reshape(x.shape)
    value = normalized * gamma[:, None] + beta[:, None]
    value *= np.tanh(np.logaddexp(dtype(0), value))
    if mode == 1:
        return value * scale[:, None] + bias[:, None]
    if mode == 2:
        return value + residual
    return value


def torch_reference(data, mode, eps):
    x, gamma, beta, scale, bias, residual = (
        torch.as_tensor(array, device="cuda", dtype=torch.float32) for array in data
    )
    result = F.mish(F.group_norm(x.unsqueeze(0), 8, gamma, beta, eps=eps)).squeeze(0)
    if mode == 1:
        result = result * scale[:, None] + bias[:, None]
    if mode == 2:
        result = result + residual
    return result.cpu().numpy()


def error_metrics(error):
    return dict(max_abs=float(error.max()), p99_abs=float(np.percentile(error, 99)))


def within_raw_limits(metrics):
    return metrics["max_abs"] < RAW_MAX_LIMIT and metrics["p99_abs"] < RAW_P99_LIMIT


def cases(channels, length, rng):
    shape = (channels, length)
    x = rng.normal(size=shape).astype(np.float16)
    gamma = rng.normal(1, 0.2, channels).astype(np.float16)
    beta = rng.normal(0, 0.5, channels).astype(np.float16)
    scale = rng.normal(1, 0.4, channels).astype(np.float16)
    bias = rng.normal(0, 0.3, channels).astype(np.float16)
    residual = rng.normal(size=shape).astype(np.float16)
    yield "random", (x, gamma, beta, scale, bias, residual)
    dc = (30000 + rng.integers(-2, 3, size=shape) * 16).astype(np.float16)
    dc.reshape(8, -1)[0].fill(30000)
    dc.reshape(8, -1)[0, 0] = 30016
    yield "large_dc", (dc, gamma, beta, scale, bias, residual)
    yield "zero", (np.zeros_like(x), gamma, np.zeros_like(beta), scale, np.zeros_like(bias), np.zeros_like(x))
    extreme = np.resize(np.array([-65504, 65504, -(2**-24), 2**-24, 0], np.float16), shape)
    extreme_beta = np.resize(np.array([-100, -20, 0, 20, 100], np.float16), channels)
    yield "extreme", (extreme, gamma, extreme_beta, scale, bias, residual)


def audit(kernel):
    rng = np.random.default_rng(1769)
    rows = []
    torch_hash = hashlib.sha256()
    oracle_hash = hashlib.sha256()
    for channels, length in SHAPES:
        for name, data in cases(channels, length, rng):
            for mode, mode_name in enumerate(MODES):
                for eps in (EPS, 1e-3):
                    fp32 = torch_reference(data, mode, eps)
                    oracle = reference(data, mode, np.float64, eps)
                    torch_hash.update(fp32.astype("<f4", copy=False).tobytes())
                    oracle_hash.update(oracle.astype("<f8", copy=False).tobytes())
                    rounded = oracle.astype(np.float16)
                    # One output ULP plus a small absolute floor for cancellation near zero.
                    rounded32 = rounded.astype(np.float32)
                    ulp = np.abs(np.spacing(np.abs(rounded))).astype(np.float32)
                    tolerance = np.maximum(ulp, 2e-6)
                    ncl = kernel(data, mode, "NCL", eps)
                    hwc = kernel(data, mode, "HWC", eps)
                    if not np.isfinite(ncl).all() or not np.isfinite(hwc).all():
                        raise AssertionError(f"Nonfinite output at {channels}, {length}, {name}, {mode_name}")
                    bitwise_layout_match = bool(np.array_equal(ncl.view(np.uint16), hwc.view(np.uint16)))
                    actual = ncl.astype(np.float32)
                    rounded_error = np.abs(actual - rounded32)
                    raw_torch_error = error_metrics(np.abs(actual - fp32))
                    torch_oracle_error = error_metrics(np.abs(fp32 - oracle))
                    rows.append(
                        dict(
                            channels=channels,
                            length=length,
                            case=name,
                            mode=mode_name,
                            epsilon=eps,
                            layouts=["NCL", "HWC"],
                            bitwise_layout_match=bitwise_layout_match,
                            exact_rounded_elements=int(
                                np.count_nonzero(ncl.view(np.uint16) == rounded.view(np.uint16))
                            ),
                            elements=ncl.size,
                            rounded_fp16_max_abs=float(rounded_error.max()),
                            raw_torch_fp32=raw_torch_error,
                            raw_torch_fp32_gate_passed=within_raw_limits(raw_torch_error),
                            torch_fp32_vs_numpy_fp64=torch_oracle_error,
                            raw_numpy_fp64=error_metrics(np.abs(actual - oracle)),
                            passed=bitwise_layout_match and bool(np.all(rounded_error <= tolerance)),
                        )
                    )
    return rows, dict(torch_fp32_sha256=torch_hash.hexdigest(), numpy_fp64_sha256=oracle_hash.hexdigest())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--library", type=Path)
    parser.add_argument("--out", type=Path, default=ROOT / "results/can-stage5/kernel-tests.json")
    args = parser.parse_args()
    with TemporaryDirectory() as directory:
        path = args.library.resolve() if args.library else Path(directory) / "libkernel.so"
        if args.library is None:
            nvcc = Path(os.environ["CUDA_HOME"]) / "bin/nvcc"
            subprocess.run(
                [
                    str(nvcc),
                    "-arch=sm_120",
                    "-std=c++17",
                    "-O3",
                    "-shared",
                    "-Xcompiler=-fPIC",
                    "--cudart=shared",
                    str(KERNEL),
                    "-o",
                    str(path),
                ],
                check=True,
            )
        rows, reference_hashes = audit(Kernel(path))
        library_sha256 = hashlib.sha256(path.read_bytes()).hexdigest()
    passed = all(row["passed"] for row in rows)
    report = dict(
        passed=passed,
        kernel_source_sha256=hashlib.sha256(KERNEL.read_bytes()).hexdigest(),
        test_source_sha256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        library_sha256=library_sha256,
        torch_version=torch.__version__,
        numpy_version=np.__version__,
        reference_hashes=reference_hashes,
        logical_cases=len(rows),
        launches=2 * len(rows),
        bitwise_layout_matches=sum(row["bitwise_layout_match"] for row in rows),
        raw_torch_fp32_gate=dict(
            max_abs_lt=RAW_MAX_LIMIT,
            p99_abs_lt=RAW_P99_LIMIT,
            cases_passed=sum(row["raw_torch_fp32_gate_passed"] for row in rows),
        ),
        rounded_gate=dict(
            reference="NumPy float64 rounded to FP16", max_output_ulps=1, near_zero_absolute_floor=2e-6
        ),
        max_abs_rounded_fp16=max(row["rounded_fp16_max_abs"] for row in rows),
        max_abs_raw_torch_fp32=max(row["raw_torch_fp32"]["max_abs"] for row in rows),
        max_p99_abs_raw_torch_fp32=max(row["raw_torch_fp32"]["p99_abs"] for row in rows),
        cases=rows,
    )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print(
        f"pass={passed}, {report['launches']} launches, "
        f"{report['bitwise_layout_matches']}/{len(rows)} bitwise layout matches, {args.out}"
    )
    if not passed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

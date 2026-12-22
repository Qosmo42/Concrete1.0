# 02 · HPC & Post-IEEE-754 Scientific Computing (`AllINT4-HPC` / `Super-FP64`)
### 高性能计算与超 FP64 / FP128 科学计算

[← 全领域总索引 (中文)](README.md) · [English Index](README.en.md) · [中文主目录](../../README.md) · [Full Results](../RESULTS.md)

## 1. The Bottleneck in Scientific Computing
Modern AI accelerators (NPU/TPU/consumer & inference GPUs) strip out hardware `FP64` units to maximize `INT8`/`INT4` Tensor Core area — some chips even **silently downcast PyTorch `.double()` to FP32**! Meanwhile, even full-FP64 supercomputers suffer non-associative rounding drift across GPU vendors, thread schedules, and chaotic integrators, and hit the `1.11e-16` machine-epsilon wall on ill-conditioned PDEs.

## 2. How AllINT4 Changes the Frontier
- **Bit-Exact `INT → INT32 → INT64` Shift-Add Phase Transition**: Decomposes IEEE-754 FP64 or Double-Double FP128 matrices into exact integer limbs, executes on native high-TOPS integer Tensor Cores (`torch._int_mm` / `INT4` TC), and accumulates exact partial sums in associative `int64` (`106`-bit super-accumulator) with on-device super-limb folding (`8.0×` D2H traffic cut).
- **Adaptive `INT4-IR` + Power-of-2 Ruiz Equilibration**: Reaches **`FP128` (`~10^-31`)** accuracy on ill-conditioned linear systems and $10^8$-contrast PDEs using ONLY integer matrix units.

## 3. Verified Dual-Hardware Measurements (NVIDIA H20 + Kunlunxin P800) & Honest Boundaries
- **Zero-FP64 P800 Silicon (`525.54 TOPS` raw `torch._int_mm`)**:
  - Unlocks **`1.753 TFLOPS` true-FP64** (**`2.95×` faster than NVIDIA H20's native hardware FP64!**),
  - **`1.210 TFLOPS` bit-exact FP64** (`0 / 262,144` IEEE-754 bit mismatches, `max_ulp = 0`, `2.04×` H20 native FP64),
  - **`0.415 TFLOPS` FP128** (`2.11e-33` accuracy, `0 / 524,288` Double-Double bit diffs).
- **NVIDIA H20**: Hits **`0.848 TFLOPS`** (`1.43×` its own native FP64 `0.594 TFLOPS` at `72×` lower error!).
- **End-to-End Scientific Workloads**:
  - Dense $N=4096$ HPL-scale IR on P800: **`6.56e-17` residual** (`2.03e8×` better than P800 native `1.33e-8`); FP128-IR hits **`3.91e-31`** ($N=2048$).
  - **100% Cross-Vendor `H20 == P800` `SHA-256` Bit-Identity** across:
    - **`1,048,576`-unknown** 2D Poisson PDE (`9.49e-11` vs P800 native stall `3.94e-2`; FP128 breaks $10^8$-contrast wall by `2.43e6×`),
    - `N=2048` symmetric eigensolver (`6.49e-14` res / `1.97e-15` ortho),
    - Chaotic Yoshida-4 N-Body (`N=512`, 100 steps: **`0 / 1,536` permutation bit diffs**, `L2=0.0`, vs `1,536/1,536` diffs on both native H20 and P800).
- **Honest Boundaries**: Small matrices (`N < 256`) are kernel-launch-bound; ultra-ill-conditioned solves ($\kappa > 10^{14}$) need extra refinement slices (`S=3..5`), scaling compute linearly with slice count.

## 4. Run It Now
```bash
python3 allint4/hpc/super_fp64_ir.py
python3 allint4/hpc/allint4_hpc.py
python3 -m unittest tests/test_allint4_hpc.py -v
```
- Code: [allint4_hpc.py](../../allint4/hpc/allint4_hpc.py) · [super_fp64_ir.py](../../allint4/hpc/super_fp64_ir.py) · [test_allint4_hpc.py](../../tests/test_allint4_hpc.py)

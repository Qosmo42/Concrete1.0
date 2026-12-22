<!-- ALLINT4_UNIFIED_BANNER -->
<div align="center">

# AllINT4 Kit

**Full-Stack Pure-`INT4` LLM Inference, Training, Bitwise-Deterministic Execution, Hardware RTL & Super-FP64 Computing**

[简体中文](../../README.md) | **English** | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md) | [Français](README.fr.md) | [Deutsch](README.de.md)

[![Live Demo](https://img.shields.io/badge/Live_Demo-Online-brightgreen)](https://z2512690268.github.io/allint4-live-demo/)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](../../LICENSE)
[![Python](https://img.shields.io/badge/Python-3.9%2B-blue.svg)](../../requirements.txt)
[![Monograph PDF](https://img.shields.io/badge/Monograph-30_Pages_PDF-red)](../paper/AllINT4_Grand_Unified_Monograph.pdf)

</div>

> **🌐 Interactive Live Demo (Online):** https://z2512690268.github.io/allint4-live-demo/  
> **🧭 Domain Expert Guides (10 CS Fields — 2-Min Briefs):** [docs/domains/README.md](../domains/README.en.md) ([LLM](../domains/01_llm_inference_and_training.md) · [HPC](../domains/02_hpc_super_fp64.md) · [Vector DB](../domains/03_vector_databases.md) · [OS/Storage](../domains/04_os_storage_and_determinism.md) · [Networking](../domains/05_networking_and_collectives.md) · [Hardware RTL](../domains/06_hardware_rtl_and_asic.md) · [3DGS](../domains/07_3d_graphics_3dgs.md) · [VR/XR](../domains/08_virtual_reality_xr.md) · [ZKML/FHE](../domains/09_cryptography_zkml_fhe.md) · [PL/Types](../domains/10_programming_languages_verification.md))  
> **🧠 Core Mechanism Primer (7 Languages — From First Definitions):** [Columnar Radix-16 Bit-Planes + Zero-Magic $\tau^*(K)$ + Exact `int64` Accumulation](../mechanism/README.en.md) ([中文](../mechanism/README.md) · [JA](../mechanism/README.ja.md) · [KO](../mechanism/README.ko.md) · [ES](../mechanism/README.es.md) · [FR](../mechanism/README.fr.md) · [DE](../mechanism/README.de.md))  
> **📄 Full Unified Monograph PDF (30 Pages, 6 Figures):** [AllINT4_Grand_Unified_Monograph.pdf](../paper/AllINT4_Grand_Unified_Monograph.pdf)  
> **📊 Benchmarks & Porting:** [Reported Results](../RESULTS.md) · [Porting Guide](../PORTING_GUIDE.md)  
> **✍️ Authors:** Keyao Zhang\*, Gemini Neon High\* (\*Equal contribution, Co-first authors) · **🙏 Acknowledgments:** We gratefully thank **GPT-6.3-Astra (xhigh)** for rigorous, memory-isolated independent mathematical peer review and adversarial counterexample auditing!

---

## ⚡ 30-Second One-Click Quickstart (`./reproduce.sh`)

```bash
git clone https://github.com/z2512690268/allint4_kit.git
cd allint4_kit

./reproduce.sh list           # Show all reproduction targets
./reproduce.sh all-cpu-tests  # Run ALL zero-dependency CPU suites (68 tests, <10s, no GPU required!)
./reproduce.sh v22-tests      # Run dynamic multi-slice INT4 + E8M0 OrthFisher + UCMC-Omega v2 (PyTorch)
./reproduce.sh cpu-sim        # Zero-dependency CPU Pure-INT4 Space-Time Chip Simulator
./reproduce.sh web-demo       # Launch local 100% offline 3-Tab Interactive Web Demo
```

---

## 📁 Industrial Repository Layout (6 Top-Level Directories, Zero Root Clutter)

```text
allint4_kit/
├── allint4/                       # Unified Python Library (grouped strictly by domain)
│   ├── core/                      # Core Pure-INT4 Algorithms & Architectures
│   │   ├── zero_magic_slicing.py      # Theorem 1 tau*(K) dynamic multi-slice INT4 + H_128 + 0-bit FP64 phase transition
│   │   ├── orthfisher_e8m0_adamw.py   # 0-float-bit E8M0 optimizer (3.94x compression) + 2-step Newton-Schulz
│   │   ├── ucmc_omega_v2.py           # Strictly causal 100%-integer architecture (zero RMSNorm / RoPE / SwiGLU)
│   │   └── q32_deterministic.py       # Bijective Radix-16 Q32 int64 bitwise-deterministic engine (0 bit drift)
│   ├── inference/                 # Full-Stack Pure-INT4 LLM Conversion, Inference & Verification CLIs
│   │   ├── convert.py, run.py, verify.py, sandbox.py
│   │   └── backend_ops.py, kv_cache.py, deltanet_ops.py, multigpu_tp.py, source_adapters.py
│   ├── ucmc/                      # Dual-Mode Codec, O(1) Cold Archive & 3-Pillar Zero-Magic Bootstrap
│   │   ├── ucmc_dual_mode_codec.py, ucmc_converter.py, ucmc_clean_engine.py
│   │   └── auto_mckp_layer_guard.py, auto_roofline_calibrate.py, auto_kv_budget.py, allint4_runtime_bootstrap.py
│   ├── systems/                   # Systems, Databases, 3D Graphics, Networking & Memory-Controller Modules
│   │   ├── kv_carry_evict.py          # Bit-exact carry-propagating KV downgrade + zero-log2 certified pruning
│   │   ├── bitplane_store.py          # 4KiB-aligned O_DIRECT BitPlane-FS + CUDA VMM elastic HBM + Q32 audit runtime
│   │   ├── q32_runtime.py             # Progressive 1/2/3-plane CUDA __dp4a + exact Q32 int64 NCCL_SUM runtime
│   │   ├── bitplane_ann.py            # Zero-false-drop exact/approximate vector DB (C++ SIMD bitplane_ann_core.cpp)
│   │   ├── bitplane_3dgs.py           # 8x progressive Radix-16 3D Gaussian Splatting + O(1) zero-copy LoD
│   │   ├── bitplane_vr.py             # Foveated 120Hz zero-missed-frame VR + GF(256) Wi-Fi PET + Q32 VR physics
│   │   ├── zerofloat_zkml.py          # BN254 R1CS/Plonkish ZKML + FHE depth compiler (0-bit gap, 6.35x fewer R1CS)
│   │   ├── precision_type_checker.py  # Dependent BitPlane-Type compiler & exact Fraction overflow/error verifier
│   │   ├── bitplane_pet_comm.py       # GF(256) bit-plane PET + floor-clamped EWMA + DualQ simulator
│   │   ├── bitplane_comm.py           # Zero-dequant INT8 collectives + progressive checkpoint streamer (3.88x cold-start)
│   │   └── bitplane_dma_sim.py        # Cycle-accurate HBM3e + BitPlane-DMA memory controller simulator (3.27x HBM speedup)
│   ├── hpc/                       # Post-IEEE-754 Super-FP64 / FP128 Scientific Computing
│   │   ├── super_fp64_ir.py           # 106-bit int64 super-accumulator + Ruiz + adaptive INT4-IR solver (2.3e-17 residual)
│   │   └── allint4_hpc.py             # Complete FP64/FP128 linear solver, 2D Poisson/heat PDEs, eigensolver & N-body library
│   └── experimental/              # Experimental Zero-Tokenizer Radix-16 Multimodal Prototype
├── hardware/                      # Synthesizable Verilog-2001 RTL & Fused GPU/CPU Kernels
│   ├── rtl_int4_datapath/         # Composable INT4 PE + pipelined Q32 arbiter RTL (4 modules + Fraction testbench)
│   ├── rtl_bitplane_dma/          # Slotted BitPlane-DMA memory controller RTL (8 modules, ASAP7 7nm / Sky130 130nm)
│   ├── rtl_ucmc_npu/              # Native Zero-FPU UCMC-Omega v2 AI Accelerator RTL (6 modules, 0 FPUs/0 SFUs, 3.09x fewer gates)
│   └── kernels/                   # Fused CUDA / Triton / C++ W4A16, W8A16 & Q32 int64 kernels
├── benchmarks/                    # Full-Stack Pure-INT4 Training, HPC, KKT & Surprise-Driven Benchmarks
├── demo/                          # Offline Interactive Web Demo + Real Silicon Trajectories
├── docs/                          # Documentation, 7-Language i18n READMEs, Reported Results & Monograph PDF
├── tests/                         # Complete Automated Unit Test Suite
├── reproduce.sh                   # One-Click CLI Reproduction Entrypoint
├── requirements.txt               # Python Dependencies
└── LICENSE                        # MIT License
```

---

## 🧩 Complete Module Map & 1-Line Self-Tests

### 1. Core Algorithms & Native Pure-Integer Architectures (`allint4/core/`)
| Module | File Path | What It Does | 1-Line Self-Test |
| :--- | :--- | :--- | :--- |
| **Zero-Magic Dynamic Multi-Slice INT4** | [allint4/core/zero_magic_slicing.py](../../allint4/core/zero_magic_slicing.py) | First-principles activation-noise-floor threshold $\tau^*(K)=\frac{\sqrt{2\ln K}}{127\sqrt{3}}$, blockwise $H_{128}$ outlier collapse, Slice-Major Bit-Plane `INT4` packing with $O(1)$ zero-copy slice drop, and exact `int64` phase-transition matmul (`0` IEEE-754 FP64 bit mismatches). | `python3 allint4/core/zero_magic_slicing.py` |
| **Zero-Float `OrthFisherE8M0SRAdamW`** | [allint4/core/orthfisher_e8m0_adamw.py](../../allint4/core/orthfisher_e8m0_adamw.py) | Drop-in PyTorch optimizer with **0 float bits in persistent state** (`int8` $m$ + `uint8` $\sqrt{v}$ + `int8` `E8M0` power-of-2 shift exponents, `3.94×` compression, zero FP16 underflow) + norm-preserving 2-step Newton-Schulz orthogonalization + unbiased SR. | `python3 allint4/core/orthfisher_e8m0_adamw.py` |
| **Native Pure-Integer `UCMC-Ω v2`** | [allint4/core/ucmc_omega_v2.py](../../allint4/core/ucmc_omega_v2.py) | Strictly causal (`0.000000000000` prefix-invariance verified) language model eliminating `RMSNorm`, `RoPE`, and `SwiGLU` via damped conformal causal mixing, exact spectral gain $\gamma_\ell=1/\sqrt{2L}$, bilinear gating, and $\tau^*(K)$ dynamic `INT4` layers. | `python3 allint4/core/ucmc_omega_v2.py` |
| **Radix-16 `Q32` Deterministic Engine** | [allint4/core/q32_deterministic.py](../../allint4/core/q32_deterministic.py) | Bijective two's-complement Radix-16 `int64` nibble-decomposed linear/attention/RMSNorm blocks guaranteeing **`0` IEEE-754 bit drift** across batch sizes and cached-decode vs. uncached-prefill replay. | `python3 allint4/core/q32_deterministic.py` |

### 2. Systems, Networking, Storage & Memory Controllers (`allint4/systems/` & `hardware/`)
| Module | File Path | What It Does | 1-Line Self-Test |
| :--- | :--- | :--- | :--- |
| **Progressive Carry-Evict KV** | [allint4/systems/kv_carry_evict.py](../../allint4/systems/kv_carry_evict.py) | Bit-exact carry-propagating multi-slice KV downgrade (`458,760` path checks, `0` bit diffs), zero-`log2` outward-rounded pruning with unified fallback guard, and $O(1)$ prefix-slice-free slab pool. | `python3 allint4/systems/kv_carry_evict.py` |
| **Elastic OS & Storage (`BitPlane-Store` + `Q32-Runtime`)** | [bitplane_store.py](../../allint4/systems/bitplane_store.py), [q32_runtime.py](../../allint4/systems/q32_runtime.py) & [cuda_bitplane_q32.cu](../../allint4/systems/cuda_bitplane_q32.cu) | `4 KiB`-aligned `O_DIRECT` progressive model store (`5.91×–7.36×` cold-start TTFT speedup), CUDA VMM zero-copy HBM reclamation (`49.6%–66.3%` freed in `0.78–16.38 ms`, `65×–74×` faster than re-quant), and 4-axis `0`-bit drift `Q32` GPU==CPU regulator audit. | `python3 tests/test_bitplane_and_q32.py` |
| **Bit-Plane Vector Search (`BitPlane-ANN`)** | [allint4/systems/bitplane_ann.py](../../allint4/systems/bitplane_ann.py) & [bitplane_ann_core.cpp](../../allint4/systems/bitplane_ann_core.cpp) | Slice-major progressive bit-plane ANN index with AVX2/AVX-512/NEON C++ core (`0` false drops across `30M` exact checks, `3.49×–7.34×` faster than FP32 Flat on GIST-1M, `O(1)` zero-copy tier downgrade). | `python3 tests/test_bitplane_ann.py` |
| **Progressive 3DGS (`BitPlane-3DGS`)** | [allint4/systems/bitplane_3dgs.py](../../allint4/systems/bitplane_3dgs.py) | Morton-blocked `RHT-128` + Radix-16 2D progressive 3D Gaussian Splatting (`~8×` Plane-0 / `~31×` Stage-0 Base compression, `0`-ULP exact FP16 patch, `O(1)` zero-copy view-dependent LoD, zero deps). | `python3 tests/test_bitplane_3dgs.py` |
| **Virtual Reality (`BitPlane-VR`)** | [allint4/systems/bitplane_vr.py](../../allint4/systems/bitplane_vr.py) | Gaze-tracked stereo foveated bit-planes (`4.59×` BW cut vs FP32), `120 Hz` anytime deadline scheduler (`0%` missed frames under `5×` bursts), `GF(256)` Wi-Fi burst-loss PET (`0%` freeze at `35%` loss), and `10,000`-tick `0`-bit drift `Q32` VR physics. | `python3 -m unittest tests/test_bitplane_vr.py -v` |
| **Zero-Float ZKML & FHE (`ZeroFloat-ZKML`)** | [allint4/systems/zerofloat_zkml.py](../../allint4/systems/zerofloat_zkml.py) | Real BN254 `F_p` R1CS & Plonkish/Lookup circuit compiler for `UCMC-Ω v2 + Q32` (`0`-bit approximation gap, `6.35×` fewer R1CS constraints, `37.3×` smaller LUTs, `9.33×` FHE depth reduction, zero deps). | `python3 -m unittest tests/test_zerofloat_zkml.py -v` |
| **Precision-as-a-Type (`BitPlane-Type`)** | [allint4/systems/precision_type_checker.py](../../allint4/systems/precision_type_checker.py) | Static dependent bit-plane type-checker & minimal-slice DAG synthesizer (`Fraction` + zero-`log2` dual oracle; `0` violations across `105,000` adversarial trials; `1.8×–5.3×` MAC reduction, zero deps). | `python3 -m unittest tests/test_precision_type_checker.py -v` |
| **Bit-Plane PET & DualQ Transport** | [allint4/systems/bitplane_pet_comm.py](../../allint4/systems/bitplane_pet_comm.py) | Systematic `GF(256)` (`0x11D`) Cauchy MDS bit-plane packetizer/decoder (`0` bit errors at 35% erasure), floor-clamped EWMA causal tail-floor timer, and Dual-Queue vs. Single-FIFO discrete-event simulator. | `python3 allint4/systems/bitplane_pet_comm.py` |
| **Zero-Dequant Collectives `BitPlane-Comm`** | [allint4/systems/bitplane_comm.py](../../allint4/systems/bitplane_comm.py) | Zero-dequant `INT8` RDMA/NCCL collective (`INT8×INT8→INT32`), overflow-free `E8M0` integer `ReduceScatter` (`1.97×`/`3.88×` wire reduction), and congestion-aware progressive checkpoint streamer (`3.88×` cold-start speedup, `0`-ULP exact lossless at `0.923×` raw size). | `python3 allint4/systems/bitplane_comm.py` |
| **Slotted `BitPlane-DMA` Controller + RTL** | [allint4/systems/bitplane_dma_sim.py](../../allint4/systems/bitplane_dma_sim.py) & [hardware/rtl_bitplane_dma/](../../hardware/rtl_bitplane_dma/) | 8 synthesizable Verilog-2001 modules (`615 MHz` ASAP7 7nm, `<1.5%` SRAM area) + cycle-accurate HBM3e simulator (`3.27×` HBM speedup, `95.99%` row hits, `0` bank stalls, `0`-byte zero-copy tier switch). | `python3 -m unittest tests/test_bitplane_dma.py -v` |
| **Composable `INT4` PE & `Q32` RTL** | [hardware/rtl_int4_datapath/](../../hardware/rtl_int4_datapath/) | 4 synthesizable Verilog-2001 modules (`pe_tile_int4_comp_i8.v`, `pe_tile_int4_defcorr.v`, `pe_q32_g128_pipe4_23b_arb4_sh7.v`, `cluster4_i4c_pipe4_arb4_sh7.v`) with 7-bit shift `ood_flag` + exact Python `Fraction` differential testbench. | `python3 hardware/rtl_int4_datapath/testbench_fraction_diff.py` |
| **Zero-FPU `UCMC-Ω` NPU RTL** | [hardware/rtl_ucmc_npu/](../../hardware/rtl_ucmc_npu/) & [ucmc_silicon_sim.py](../../allint4/systems/ucmc_silicon_sim.py) | 6 synthesizable Verilog-2001 modules (**`0` FPUs, `0` SFUs**; multiplier-free `H_128` at `2.254 GHz`, $\tau^*(K)$ ctrl at `2.952 GHz`, `3.09×` fewer combinational gates than matched BF16+SFU Transformer core; `8/8` gate-level netlists `0` mismatches). | `python3 -m unittest tests/test_ucmc_silicon.py -v` |

### 3. Super-FP64 / FP128 Scientific Computing (`allint4/hpc/`)
| Module | File Path | What It Does | 1-Line Self-Test |
| :--- | :--- | :--- | :--- |
| **Super-FP64 `INT4-IR` Core** | [allint4/hpc/super_fp64_ir.py](../../allint4/hpc/super_fp64_ir.py) | 2-stage carry-propagating balanced base-16 encoder (`TwoProd`/`TwoSum`), `106`-bit `int64` super-accumulator, power-of-2 Ruiz equilibration, and adaptive `INT4-IR` solver (`2.3e-17` residual — `5×` tighter than FP64 epsilon `1.11e-16`!). | `python3 allint4/hpc/super_fp64_ir.py` |
| **`AllINT4-HPC` Scientific Suite** | [allint4/hpc/allint4_hpc.py](../../allint4/hpc/allint4_hpc.py) | Complete bit-exact FP64/FP128 scientific computing library on pure-integer accelerators: exact multi-slice GEMM (`0` bit mismatches), ill-conditioned `INT4-IR` linear solver, 2D $10^8$-contrast Poisson/heat PDEs, eigensolver & deterministic N-body integrator. | `python3 allint4/hpc/allint4_hpc.py` |

---

## 🖥️ Convert & Run Any Local Hugging Face LLM (`allint4/inference/`)

```bash
MODEL=/path/to/local/hf_model
PACKED=./packed_allint4

# 1. Convert local Hugging Face checkpoint to packed Pure-INT4
PYTHONPATH=allint4/inference python3 allint4/inference/convert.py \
  --model "$MODEL" --out "$PACKED" --b-w 4.50 --b-a 8.0625 --b-kv auto

# 2. Run zero-float-GEMM sandboxed inference (CPU / CUDA / XPU)
PYTHONPATH=allint4/inference python3 allint4/inference/run.py \
  --ckpt "$PACKED" --device cpu --sandbox \
  --prompt "Explain why memory bandwidth matters in LLM decoding." --max-new-tokens 32

# 3. Verify determinism & numerical consistency
PYTHONPATH=allint4/inference python3 allint4/inference/verify.py --ckpt "$PACKED" --device cpu
```

See [docs/RESULTS.md](../RESULTS.md) for all verified hardware measurements and honest scope boundaries, and [docs/PORTING_GUIDE.md](../PORTING_GUIDE.md) for CUDA / AVX-512 / ARM64 / P800 kernel porting.

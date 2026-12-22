# 06 · Computer Architecture, HBM3e Memory Controllers & Zero-FPU AI Silicon (`rtl_ucmc_npu/` + `rtl_bitplane_dma/` + `rtl_int4_datapath/`)
### 计算机体系结构、槽式 HBM3e 内存控制器与原生零浮点 AI 芯片 RTL

[← 全领域总索引 (中文)](README.md) · [English Index](README.en.md) · [中文主目录](../../README.md) · [Full Results](../RESULTS.md)

## 1. The Bottleneck in AI Chip Architecture
1. **SFU & Floating-Point Silicon Tax**: Legacy Transformer chips burn `28%–35%` of core area and critical-path delay on floating-point MACs, `FP32` AdamW units, and transcendental Special Function Units (`rsqrt` for RMSNorm, `sin/cos` for RoPE, `exp/silu` for SwiGLU/Softmax).
2. **HBM Bank-Group Conflicts & Non-Uniform Bit-Width Waste**: Strided Array-of-Structures (AoS) mixed-precision layouts shatter HBM3e row-buffer locality and stall systolic arrays when layers/blocks use heterogeneous bit-widths.

## 2. How AllINT4 Changes the Frontier (18 Synthesizable Verilog-2001 Modules)
- **Zero-FPU `UCMC-Ω` NPU Core (`hardware/rtl_ucmc_npu/`, 6 modules)**: Because `UCMC-Ω v2` eliminates `RMSNorm`, `RoPE`, and `SwiGLU` mathematically, the entire accelerator core has **`0` FPUs and `0` SFUs** — built purely from `dot4` iso-16b composable `INT4` systolic PEs (`4` INT4 MACs/cycle/PE), multiplier-free `±1` `H_128` streaming butterflies (`2.254 GHz`), `12.7 µm²` $\tau^*(K)$ slice controllers (`2.952 GHz`), pure-integer conformal mixers, and `E8M0` shift-only optimizer units!
- **Slotted `BitPlane-DMA` Memory Controller (`hardware/rtl_bitplane_dma/`, 8 modules)**: Hardware SoA bit-plane directory (`<1.5%` SRAM area) + contiguous burst coalescer + 3-bucket systolic wave scheduler eliminating AoS HBM bank-group stalls and enabling sub-microsecond `0`-byte dynamic precision switching.
- **Composable `INT4` PE & Pipelined `Q32` Arbiter (`hardware/rtl_int4_datapath/`, 4 modules)**: Composes `INT4 / INT8 / Q32` on one homogeneous integer tile with 7-bit shift `ood_flag` overflow detection verified against exact Python `Fraction` arithmetic.

## 3. Verified Dual-PDK Synthesis (ASAP7 7nm + Sky130 130nm) & Honest Boundaries
- **Zero-FPU `UCMC-Ω` Core vs Apples-to-Apples `BF16+SFU` Baseline (Yosys 0.72 + ABC `topo;buffer;upsize;dnsize;stime`)**:
  - **ASAP7 7nm (`0.70V`)**: **`100.0%` SFU elimination** (`28.73%` of baseline core deleted), **`-27.84%`** core area (`3,968 vs 5,499 µm²`), **`2.39×`** faster clock (`517.5 vs 216.2 MHz`), **`6.78×`** smaller area/MAC (`26.9 vs 182.6 µm²`), **`4.35×`** smaller optimizer, **`13.27×` raw TOPS/mm²**, **`5.90×` raw TOPS/W**.
  - **Sky130 130nm (`1.80V`)**: **`-32.65%`** core area, **`2.44×`** faster clock, **`14.48×` raw TOPS/mm²**, **`7.51×` raw TOPS/W**.
  - **End-to-End 64×64 Workload PPA** (charging full `~3.7` multi-slice waves + HBM3 energy): **`3.85×–4.28×` iso-area throughput** and **`1.80×–2.07×` total energy reduction** across `309M Train / 1B Train / 7B / 70B`; **`8/8` gate-level netlists verified with `0` bit mismatches** (including literal `0`-bit causal prefix invariance on synthesized gates!).
- **`BitPlane-DMA`**: ASAP7 7nm **`615 MHz`**, `<1.5%` SRAM directory, HBM3e **`3.27×` speedup**, `95.99%` row hits, `0` bank stalls.
- **Honest Boundaries**: All area/frequency/power metrics are **post-synthesis standard-cell reports** (Yosys/ABC/OpenSTA), not post-place-and-route GDSII or taped-out silicon; JEDEC HBM3E `32×32b` PC / `BL8` refinements are actively tracked.

## 4. Run It Now
```bash
python3 -m unittest tests/test_ucmc_silicon.py -v
python3 -m unittest tests/test_bitplane_dma.py -v
python3 hardware/rtl_int4_datapath/testbench_fraction_diff.py
```
- RTL & Sim: [rtl_ucmc_npu/](../../hardware/rtl_ucmc_npu/) · [rtl_bitplane_dma/](../../hardware/rtl_bitplane_dma/) · [rtl_int4_datapath/](../../hardware/rtl_int4_datapath/) · [ucmc_silicon_sim.py](../../allint4/systems/ucmc_silicon_sim.py)

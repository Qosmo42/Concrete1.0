# All-INT4 Training, Post-IEEE-754 Super-FP64 HPC & Surprise-Driven Plasticity Kit

Self-contained reference implementation accompanying **"INT4 Is All You Need"**:
unified signed INT4 multi-slice arithmetic (`[-7, 7]` / `[-8, 7]` + E5M3 shared scales + FWHT-128) covering:

1. **`train/` — End-to-End All-INT4 Training & Zero-Drift Distributed RL**:
   - `t1_grad_crossing_x.py`: Gradient Crossing-X analysis (`dY/dX/dW` SNR flip via Bulk-FWHT128 + Hot-2-Slice)
   - `t2_allint4_train_engine.py`: Zero-sync `QuantLinear`, `SR + EMA`, Ramp/U Curriculum, and `PureIntAdamW` (12b W + 8b m + E5M3 v)
   - `t3_exact_i64_nccl_ddp.py`: Bit-exact multi-GPU DDP via `NCCL_SUM(ncclInt64)` (`0.000e+00` drift across DP=1/2/4)
   - `t4_moe_grad_crossing_x.py` & `t7_moe_30b_e2e_train.py`: 128-Expert MoE gradient audit & end-to-end training
   - `t5_grpo_zero_drift.py`: Batch-invariant Exact-i64 GRPO/RLVR Rollout vs Learner (`0.000%` drift)
   - `t6_train_kernel_bench.py`: INT8 Tensor Core slice throughput & optimizer memory footprint benchmark
   - `t8_scratch_pretrain.py`: From-scratch 125M / 350M pretraining + live `grad_snr` logging

2. **`hpc/` — Post-IEEE-754 Pure-INT4 Super-FP64 Scientific Computing**:
   - `HPC-1..5`: Positional-INT4 `S=14/15/16` DGEMM (1.45x faster than native FP64 on H20; unlocks `6.9e-16` DGEMM & `4.0e-16` HPL on FP64-less accelerators), `INT4-LU-IR`, `Ruiz-CG` Poisson PDE solver, Chaotic N-Body exact reproducibility, and pure-INT4 elementary functions (`div/rsqrt/sqrt/exp/pow`)
   - `hpc6_7_8_quad_fsm_bitplane.py`: `S=29` `116-bit` Quad Precision (`> IEEE FP128`), `L=1,048,576` GPU Blelloch FSM prefix scan (`7.28x` vs `gcc -O3` serial C), and Bit-Plane-First HBM bandwidth verification

3. **`surprise_and_kkt/` — Surprise-Driven Adaptive Precision, Sparse Plasticity & Zero-Magic KKT**:
   - `s1_surprise_fwd_elastic.py`: Forward bifurcation-margin gated in-place `4.56b <-> 8.06b` bit-plane escalation
   - `s2a_surprise_sparse_bwd.py`: Token-level NLL surprise-gated sparse backward plasticity Pareto sweep
   - `s2b_continual_sleep_replay.py`: Continual domain shift + Top-5% Surprise Hippocampal Sleep Consolidation
   - `s3_embodied_int4_world.py`: Pure signed INT4 embodied agent in `B=256` GPU physics worlds with mid-life world shift
   - `g1_zero_magic_kkt.py`: Theorem 6 Zero-Magic Variational KKT bit allocator
   - `g2_auto_snr_curriculum.py`: Theorem T3 Closed-Loop Online Auto-SNR curriculum (zero preset schedule)

## Quick Start
```bash
# Example: Pure-INT4 Embodied Physics World (1 GPU, ~2 min)
python3 surprise_and_kkt/s3_embodied_int4_world.py --out ./outputs/exp_s3.json

# Example: Quad-FP128 S=29 + 1M FSM Scan + Bit-Plane HBM Bandwidth (1 NVIDIA GPU, ~10s)
python3 hpc/hpc6_7_8_quad_fsm_bitplane.py

# Example: All-INT4 Curriculum Training (set --src to your HF model path)
python3 train/t2_allint4_train_engine.py --src ./models/Qwen3-4B-Instruct-2507 --mode allint4_curriculum_sr_ema --steps 400 --out ./outputs/t2.json
```

## Third-Stream `BP-Net`: Anytime Precision Networking (`bpnet/`)

Standalone, self-contained scripts reproducing the four `BP-Net` experiments:

- `bpnet/exp_net1_bpnet_llm.py`: Congestion-resilient LLM inference (`p in {0..50%}` byte-drop) and 100-step lossy-link gradient fine-tuning (`p=10%, 25%`) + 10-permutation out-of-order Abelian `int64` invariance.
- `bpnet/exp_net2_wdm_kkt_uep.py`: Physical 4-bit ENOB / PAM-16 noisy channel → Super-FP64 via Theorem U6 closed-form KKT unequal error protection (UEP) vs Analog / FP64 / Uniform WDM + `N=2048` noisy-channel DGEMM.
- `bpnet/exp_net3_nccl_anytime_bw.py`: Multi-GPU `ncclAllReduce` elastic bit-plane bandwidth sweep (`4.0b` → `8.0b` vs `BF16 16b` across `16M/64M/256M` elements) + 10-permutation out-of-order `ncclInt64` bit-exact invariance.
- `bpnet/exp_net4_pet_bpnet_lossless.py`: `PET-BP-Net` exact $\mathrm{GF}(256)$ Cauchy MDS erasure coding (`0x11d`, $N=100, K_0=50, K_1=90$, `12.444 bits/param`, `-22.22%` vs BF16) on real LLM weights and 14-plane FP64 matrix blocks, verifying zero-retransmission bit-exactness ($p \le 10\%$), graceful exact `Plane 0` fallback ($10\% < p \le 50\%$), and rank-deficit fountain top-up closure.
- `bpnet/exp_u7_zero_state_principle.py`: Theorem U7 (The Zero-State Principle, $S \in \{0, 1, 2, 3\}$) real-LLM verification — activation-weighted channel spectrum $\alpha_i$, sub-4-bit barrier breaking ($\bar{b} \in \{1, 2\}$ bit), and equal-thermal-budget ($\bar{e}/c(1) \in \{0.25, 0.50, 0.75, 1.00\}$) Lagrangian multi-state vs pure `{0,1}` vs optimal-clipped dense low-bit evaluation.
- `bpnet/exp_u7b_fisher_corrected.py`: Theorem U7 Fisher-corrected diagnostic ($\alpha_i^{(F)}$ + per-channel empirical $d_{1,i}$ under triangular Ozaki cost), comparing `Pure_S01_Fisher`, `U7_Euclidean_Old`, `U7_Fisher_Corrected` (per-layer), and `U7_Fisher_Global` across $\bar{e}/c(1)\in\{0.25, 0.50, 0.75, 1.00\}$.
- `bpnet/exp_u8_coupling_bitplane_decoupling.py`: Theorem U8 unified coupling-strength bit-plane decoupling law $S^*(i,j)=\max(0,\lceil(B+\log_2(\|K_{ij}\|/K_{i,\max}))/4\rceil)$ — Part A multi-scale physics (`B=56` FP64 & `B=128` zero-float pure-integer Q160 Super-FP128) and Part B real LLM Attention Value-KV adaptive reading.
- `surprise_and_kkt/exp_intuition_4species.py`: Four-species cognitive-silicon evolution (`S=0` dark silicon + surprise habit stiffness + `S=14` slow thinking + Ep 260 `S=14 -> S=1` sleep distillation + EIG curiosity) under strict $P \le P_{\max}$.
- `surprise_and_kkt/exp_id_p2_p4_dynamics.py`: Intelligence dynamics falsification suite — Prediction P2 static habit Pareto vs dynamic surprise-breaker + 5-domain cognitive aging/synaptic decay, and Prediction P4 4-module cross-boundary sparsity $f_0^{\mathrm{cross}}$ inverted-U test.
- `bpnet/exp_u9_attention_renorm.py`: Theorem U9 variational attention ($\alpha$-Entmax / zero-`exp()` Sparsemax horizon laws up to $T=262,144$ + diffuse multi-target falsification + real `Qwen3-4B` zero-shot & 200-step adaptation with exact analytical Jacobians + continuous bit-plane KV renormalization vs hard-cliff compact & uniform KV at $L=2048$).
- `bpnet/exp_u9b_dynamic_alpha_falsification.py`: Strict falsification of continuous dynamic $\alpha(t)$ vs discrete 2-mode switch vs static heterogeneous per-head $\alpha_h$ (Part 1 zero-oracle mixed-regime stream $T=4096$; Part 2 real `Qwen3-4B` with exact implicit-function `dL/dz` & `dL/dalpha` autograd).
- `bpnet/exp_u10_grand_attention_sweep.py`: Grand 10-family attention mechanism sweep (Softmax, Dyn-Tau Softmax, 1-bit Bang-Bang, Convex Mix, Zero-exp Dyn-Tau Sparsemax, Joint $(\alpha, \tau)$ Entmax, Dark-Silicon Truncated Softmax, Zero-exp $\mathrm{ReLU}^2$, Differential Attention, Partition-free Sigmoid) across both real `Qwen3-4B` (200-step adaptation + NIAH + latency) and $T=4096$ zero-oracle 3-regime stream.
- `surprise_and_kkt/train_sili_int4_companion.py`: Trains "Sili" (小硅), a browser-ready 60FPS pure signed `INT4 [-8,+7]` embodied companion brain (`24->64->48->16`) + bilingual ZH/EN intent micro-encoder (`64->32->8`), verified with pure-integer matmul and online 4-bit World-Flip preference reversal (`3.75 KB` total 4-bit weights).


## Peer-Review P0 Audits, Unified Learning Law & Three-Tier Sili Companion Suite
- `bpnet/exp_u7_clean_2x2x2.py`: Exact Integer-Programming DP vs. Everett KKT (`M=16`) + clean `2x2x2` factorial decoupling of Theorem U7 (`Qwen3-4B` & `Llama-3.1-8B`).
- `bpnet/exp_u8_highprec_audit.py`: 80-digit `Decimal` Q240 exact truth audit of Theorem U8 (`Yukawa N=4096` & `Gravity N=2048`, `0` per-edge exceedances).
- `bpnet/exp_u9_causal_online_kv.py`: Strictly causal online monotone bit-plane KV compression (`Dual-Suffix = 0.000000` zero future leak) vs. `StreamingLLM`, uniform causal `g=32`, and offline oracle across `L=2048` PPL & `N=64` multi-depth NIAH with Clopper-Pearson 95% CIs.
- `surprise_and_kkt/exp_l1_unified_learning_5term.py`: 6-arm incremental causal ablation of the 5-Term Unified Learning Law (pure signed INT4, 3 seeds x 4 phases).
- `surprise_and_kkt/train_sili_pro_int4.py`: **Sili-Pro v2** (~200 KB pure INT4 Base64 JSON) with Dynamic Bit-Width Curriculum (`8.06b -> 4.56b`), 5-term loss, 4-head 16-slot Bang-Bang episodic attention (`Softmax <-> Zero-exp Sparsemax`), and 16-intent bilingual encoder.
- `surprise_and_kkt/train_sili_ultra_4b.py`: **Sili-Ultra 4B** full-parameter All-INT4 embodied companion trainer (`Qwen3-4B-Instruct-2507`, Dynamic Bit-Width Curriculum + `Exp-S2a` 50% zero-surprise gating + physical `uint8` INT4 packing + Exact-i64 audit).
- `sili_ultra_server.py` (also in `surprise_and_kkt/`): One-click local CORS HTTP companion server (`POST /sili`, `POST /sili/tts` with `edge_tts` `zh-CN-XiaoyiNeural` live MP3 stream & graceful browser fallback, `GET /health`) supporting CUDA, Apple Silicon MPS, and CPU.

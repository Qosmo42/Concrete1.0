#!/usr/bin/env bash
set -e
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

cmd="${1:-list}"
case "$cmd" in
  list|-h|--help)
    cat << 'MENU'
========================================================================
  AllINT4 One-Click Reproduction Suite (github.com/z2512690268/allint4_kit)
  Live Demo: https://z2512690268.github.io/allint4-live-demo/
========================================================================
Usage: ./reproduce.sh <target>

[Zero-Dependency CPU — Works Immediately on Any Laptop]
  all-cpu-tests Run ALL zero-dependency CPU suites (68 tests: Core + HPC + Comm + DMA + 3DGS + ZKML + Type + NPU + VR)
  core-5tracks  Run standalone self-tests for all 5 core modules (KV, PET, FP64-IR, RTL, Q32)
  v2-tests      Run 3-pillar bootstrap + 5-track core unit tests + Radix-16 codec
  cpu-sim       Run audited Pure-INT4 Space-Time Chip Simulator (N=17 & 20/20 physics)
  web-demo      Launch local 100% offline 3-Tab Interactive Web Demo (port 8765)

[PyTorch / CUDA / P800 Modules]
  v22-tests     Run dynamic multi-slice INT4 + E8M0 OrthFisher + UCMC-Omega v2 tests (PyTorch)
  infer-verify  Run full-stack pure-INT4 inference verification suite
  v2-exact-test Verify Radix-16 bijective exact codec (all 65,536 BF16 bit patterns, 0 errors)

[CUDA GPU Benchmarks]
  gpu-smoke     30-second CUDA GPU smoke test across Training + HPC + KKT (3/3 PASS)
  demo-a        Reproduce Demo A: Exp-S3 Pure-INT4 Embodied World Flip (98.0% vs 0.7%)
  demo-b        Reproduce Demo B: Exp-S1 Elastic 4.5b<->8.06b + T5 Zero-Drift GRPO
  demo-c        Reproduce Demo C: HPC-4 1024-Body Chaos 1v4 GPU + HPC-6/7/8 FP128/FSM/HBM
  train         Reproduce T2 Full-Stack INT4 Training + G1 Zero-Magic KKT
  hpc           Reproduce HPC-1 Super-FP64 DGEMM + HPC-2 LU-IR + HPC-5 Elementary Math
MENU
    ;;
  all-cpu-tests)
    python3 -m unittest \
      tests/test_auto_bootstrap.py \
      tests/test_core_5tracks.py \
      tests/test_allint4_hpc.py \
      tests/test_bitplane_comm.py \
      tests/test_bitplane_dma.py \
      tests/test_zerofloat_zkml.py \
      tests/test_precision_type_checker.py \
      tests/test_ucmc_silicon.py \
      tests/test_bitplane_vr.py -v
    python3 tests/test_bitplane_3dgs.py
    python3 allint4/experimental/universal_radix16_multimodal_proto.py --mode codec-test
    ;;
  cpu-sim)      python3 demo/spacetime_intel_sim.py ;;
  web-demo)     exec bash demo/launch_demo.sh ;;
  v2-tests)
    python3 -m unittest tests/test_auto_bootstrap.py tests/test_core_5tracks.py -v
    python3 allint4/experimental/universal_radix16_multimodal_proto.py --mode codec-test
    ;;
  core-5tracks)
    python3 -m unittest tests/test_core_5tracks.py -v
    ;;
  v22-tests)
    python3 allint4/core/zero_magic_slicing.py
    python3 allint4/core/orthfisher_e8m0_adamw.py
    python3 allint4/core/ucmc_omega_v2.py
    python3 -m unittest tests/test_v22_training_and_ucmc.py -v
    ;;
  v2-exact-test) python3 allint4/ucmc/ucmc_dual_mode_codec.py --mode self-test ;;
  infer-verify)  PYTHONPATH=allint4/inference python3 allint4/inference/verify.py ;;
  gpu-smoke)     python3 benchmarks/smoke_test.py ;;
  demo-a)        python3 benchmarks/surprise_and_kkt/s3_embodied_int4_world.py ;;
  demo-b)
    python3 benchmarks/surprise_and_kkt/s1_surprise_fwd_elastic.py
    python3 benchmarks/train/t5_grpo_zero_drift.py
    ;;
  demo-c)
    python3 benchmarks/hpc/exp_hpc4_chaos_nbody_repro.py
    python3 benchmarks/hpc/hpc6_7_8_quad_fsm_bitplane.py
    ;;
  train)
    python3 benchmarks/train/t2_allint4_train_engine.py
    python3 benchmarks/surprise_and_kkt/g1_zero_magic_kkt.py
    ;;
  hpc)
    python3 benchmarks/hpc/exp_hpc1_int4_dgemm_superfp64.py
    python3 benchmarks/hpc/exp_hpc2_hpl_int4_lu_ir.py
    python3 benchmarks/hpc/exp_hpc5_universal_func_approx.py
    ;;
  *)
    echo "Unknown target: $cmd. Run './reproduce.sh list' to see options."
    exit 1
    ;;
esac

<div align="center">

# AllINT4 Kit (`v3.0`)

**풀스택 순수 `INT4` LLM 추론·학습·결정론적 실행·하드웨어 RTL·Super-FP64 과학 계산·VR 툴킷**

[简体中文](../../README.md) | [English](README.en.md) | [日本語](README.ja.md) | **한국어** | [Español](README.es.md) | [Français](README.fr.md) | [Deutsch](README.de.md)

[![Live Demo](https://img.shields.io/badge/Live_Demo-Online-brightgreen)](https://z2512690268.github.io/allint4-live-demo/)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](../../LICENSE)
[![Python](https://img.shields.io/badge/Python-3.9%2B-blue.svg)](../../requirements.txt)
[![Monograph PDF](https://img.shields.io/badge/Monograph-30_Pages_PDF-red)](../paper/AllINT4_Grand_Unified_Monograph.pdf)

</div>

> **🌐 온라인 라이브 데모:** https://z2512690268.github.io/allint4-live-demo/  
> **🧭 10대 분야별 전문가 인덱스 (2분 요약):** [전체 10개 분야 허브](../domains/README.ko.md) ([LLM](../domains/01_llm_inference_and_training.md) · [HPC](../domains/02_hpc_super_fp64.md) · [Vector DB](../domains/03_vector_databases.md) · [OS/Storage](../domains/04_os_storage_and_determinism.md) · [Net](../domains/05_networking_and_collectives.md) · [RTL](../domains/06_hardware_rtl_and_asic.md) · [3DGS](../domains/07_3d_graphics_3dgs.md) · [VR](../domains/08_virtual_reality_xr.md) · [ZKML](../domains/09_cryptography_zkml_fhe.md) · [PL/Types](../domains/10_programming_languages_verification.md))  
> **🧠 핵심 메커니즘 해설 (7개 국어 · 기초 정의부터 출발):** [컬럼형 Radix-16 비트플레인 + 무매직 $\tau^*(K)$ + 정확 `int64` 누적](../mechanism/README.ko.md)  
> **📄 통합 모노그래프 PDF (30 페이지):** [docs/paper/AllINT4_Grand_Unified_Monograph.pdf](../paper/AllINT4_Grand_Unified_Monograph.pdf)  
> **📊 13개 영역 실측 결과 및 정직한 한계:** [RESULTS.md](../RESULTS.md) · [하드웨어 포팅 가이드](../PORTING_GUIDE.md)

---

## ⚡ 30초 원클릭 재현 (GPU 없이 일반 노트북에서 즉시 실행)

```bash
git clone https://github.com/z2512690268/allint4_kit.git
cd allint4_kit

./reproduce.sh list           # 모든 재현 타깃 목록 보기
./reproduce.sh all-cpu-tests  # 무의존성 CPU에서 전체 68개 단위 테스트 일괄 실행 (GPU 불필요!)
./reproduce.sh v22-tests      # 동적 멀티슬라이스 INT4 + E8M0 옵티마이저 + UCMC-Ω v2 (PyTorch 필요)
./reproduce.sh cpu-sim        # 무의존성 CPU 순수 INT4 시공간 칩 시뮬레이터
./reproduce.sh web-demo       # 100% 오프라인 대화형 웹 데모 실행
```

---

## 🧩 전체 13개 영역 모듈 맵 (`allint4/` & `hardware/`)

| 영역 | 모듈 | 파일 경로 | 핵심 기능 | 한 줄 자가검증 |
| :--- | :--- | :--- | :--- | :--- |
| **코어** | **동적 멀티슬라이스 INT4** | [allint4/core/zero_magic_slicing.py](../../allint4/core/zero_magic_slicing.py) | 폐형식 임계값 $\tau^*(K)=\frac{\sqrt{2\ln K}}{127\sqrt{3}}$, $H_{128}$ 이상치 수축 및 `0`비트 오차 `int64` 행렬곱. | `python3 allint4/core/zero_magic_slicing.py` |
| **코어** | **제로-플로트 옵티마이저** | [allint4/core/orthfisher_e8m0_adamw.py](../../allint4/core/orthfisher_e8m0_adamw.py) | 부동소수점 비트 `0`의 `E8M0` 옵티마이저(`3.94×` 압축) + 2-스텝 Newton-Schulz 직교 갱신. | `python3 allint4/core/orthfisher_e8m0_adamw.py` |
| **코어** | **순수 정수 `UCMC-Ω v2`** | [allint4/core/ucmc_omega_v2.py](../../allint4/core/ucmc_omega_v2.py) | `RMSNorm`/`RoPE`/`SwiGLU`를 완전 제거한 엄밀 인과 모델 (`309M/1B/7B` 실기 검증). | `python3 allint4/core/ucmc_omega_v2.py` |
| **코어** | **Radix-16 `Q32` 결정론** | [allint4/core/q32_deterministic.py](../../allint4/core/q32_deterministic.py) | 배치 크기·TP·DP를 가로질러 엄밀 `0`-bit 드리프트를 보장하는 `int64` 결정론 엔진. | `python3 allint4/core/q32_deterministic.py` |
| **OS/저장** | **`BitPlane-Store` & `Q32`** | [allint4/systems/bitplane_store.py](../../allint4/systems/bitplane_store.py) | 8스레드 `O_DIRECT` 콜드스타트 `5.91×–7.36×` 가속 + CUDA VMM `49.6%–66.3%` 즉각 회수. | `python3 tests/test_bitplane_and_q32.py` |
| **KV** | **점진적 캐리 강등 KV** | [allint4/systems/kv_carry_evict.py](../../allint4/systems/kv_carry_evict.py) | `458,760` 경로 `0`오차 비트-정확 KV 강등 + 제로-`log2` 가지치기 + `O(1)` 제로카피 해제. | `python3 allint4/systems/kv_carry_evict.py` |
| **DB** | **벡터 검색 `BitPlane-ANN`** | [allint4/systems/bitplane_ann.py](../../allint4/systems/bitplane_ann.py) | C++ SIMD 코어 (`3,000만` 검증 `0` 누락, FP32 Flat 대비 `3.49×–7.34×` 가속, `O(1)` 강등). | `python3 tests/test_bitplane_ann.py` |
| **3D** | **점진적 3DGS `BitPlane-3DGS`** | [allint4/systems/bitplane_3dgs.py](../../allint4/systems/bitplane_3dgs.py) | Crest-Gated `RHT-128` + 2D 점진적 3DGS (H20 210만 가우시안 `7.47×` VRAM 절감, `314.6M G/s`). | `python3 tests/test_bitplane_3dgs.py` |
| **VR** | **포비에이티드 120Hz `BitPlane-VR`** | [allint4/systems/bitplane_vr.py](../../allint4/systems/bitplane_vr.py) | 시선 추적 스테레오 포비에이션(`4.59×` 대역 절감), `120Hz` 0% 드롭, Wi-Fi 35% 손실 복구, `Q32` 물리. | `python3 -m unittest tests/test_bitplane_vr.py -v` |
| **통신** | **`BitPlane-Comm` / `PET`** | [allint4/systems/bitplane_comm.py](../../allint4/systems/bitplane_comm.py) | 무-역양자화 `INT8` 집합 통신(`1.68×`), 점진적 체크포인트(`3.88×`), `GF(256)` 35% 손실 복원. | `python3 allint4/systems/bitplane_comm.py` |
| **보안** | **제로-플로트 `ZeroFloat-ZKML`** | [allint4/systems/zerofloat_zkml.py](../../allint4/systems/zerofloat_zkml.py) | BN254 R1CS/Plonkish & FHE 컴파일러 (`0`비트 근사 오차, R1CS `6.35×–70.8×` 절감, LUT `37.3×`). | `python3 -m unittest tests/test_zerofloat_zkml.py -v` |
| **언어** | **정밀도 타입 `BitPlane-Type`** | [allint4/systems/precision_type_checker.py](../../allint4/systems/precision_type_checker.py) | 의존 비트플레인 타입 체커 (`105,000` 적대적 검증 `0` 위반, MAC 연산 `1.8×–5.3×` 절감). | `python3 -m unittest tests/test_precision_type_checker.py -v` |
| **HPC** | **Super-FP64/128 `AllINT4-HPC`** | [allint4/hpc/allint4_hpc.py](../../allint4/hpc/allint4_hpc.py) | P800/H20 실기 `0`비트 오차 FP64 (`1.753 TFLOPS`)/FP128, H20==P800 `SHA-256` 완전 일치. | `python3 allint4/hpc/allint4_hpc.py` |
| **RTL** | **제로-FPU `UCMC-Ω` & `DMA` RTL** | [hardware/rtl_ucmc_npu/](../../hardware/rtl_ucmc_npu/) & [hardware/rtl_bitplane_dma/](../../hardware/rtl_bitplane_dma/) | 합성 가능 Verilog-2001 18개 모듈 (ASAP7 7nm 제로-FPU 코어 `13.27× TOPS/mm²`, `BitPlane-DMA` `615 MHz`). | `python3 -m unittest tests/test_ucmc_silicon.py -v` |

전체 문서는 [README.en.md (English)](README.en.md), [docs/RESULTS.md](../RESULTS.md), [docs/PORTING_GUIDE.md](../PORTING_GUIDE.md)를 참조하세요.

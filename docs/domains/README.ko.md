# 🧭 AllINT4 10대 컴퓨터과학 분야별 전문가 인덱스

[简体中文](README.md) | [English](README.en.md) | [日本語](README.ja.md) | **한국어** | [Español](README.es.md) | [Français](README.fr.md) | [Deutsch](README.de.md)

[← 한국어 README로 돌아가기](../i18n/README.ko.md) · [13개 영역 실측 결과](../RESULTS.md) · [포팅 가이드](../PORTING_GUIDE.md)

**단 하나의 기초 혁신**(열 우선 Radix-16 `INT4` 비트플레인 + 폐형식 $\tau^*(K)$ + 결합법칙 `Q32 int64` + 제로-FPU 네이티브 아키텍처)이 컴퓨터과학 **10대 핵심 분야**의 병목을 동시에 돌파합니다.

| # | 전문 분야 | 분야별 전문가 가이드 | 핵심 코드 / RTL | 검증된 핵심 임팩트 |
| :-: | :--- | :--- | :--- | :--- |
| **01** | **LLM 추론·순수 정수 학습·`UCMC-Ω v2`** | [01_llm_inference_and_training.md](01_llm_inference_and_training.md) | [allint4/core/](../../allint4/core/) | 25모델 `2.48 TB` 절감; 125B SFT `19/19` 스텝 손실 `-4.9%` 개선 및 가속; `UCMC-Ω v2` `309M/1B/7B` 압승 |
| **02** | **HPC·Super-FP64 / FP128 과학 계산** | [02_hpc_super_fp64.md](02_hpc_super_fp64.md) | [allint4/hpc/](../../allint4/hpc/) | 무-FP64 P800에서 **`1.753 TFLOPS` FP64(H20 네이티브 `2.95×`)**, `0`-ULP, H20==P800 `SHA-256` 완전 일치 |
| **03** | **벡터 데이터베이스 (`BitPlane-ANN`)** | [03_vector_databases.md](03_vector_databases.md) | [bitplane_ann.py](../../allint4/systems/bitplane_ann.py) | `3,000만` 검증 `0` 누락(6/6 반례 방어), FP32 Flat 대비 **`3.49×–7.34×`**, `O(1)` 제로카피 강등 |
| **04** | **OS·점진적 저장·CUDA VMM 감사** | [04_os_storage_and_determinism.md](04_os_storage_and_determinism.md) | [bitplane_store.py](../../allint4/systems/bitplane_store.py) | `O_DIRECT` 콜드스타트 **`5.91×–7.36×`**, CUDA VMM **`49.6%–66.3%`** 즉각 회수, `GPU==CPU` `0`-bit 드리프트 |
| **05** | **네트워크·집합 통신·손실 복구 스트리밍** | [05_networking_and_collectives.md](05_networking_and_collectives.md) | [bitplane_comm.py](../../allint4/systems/bitplane_comm.py) | 무-역양자화 `INT8` All-to-All **`1.68×`**, 점진 체크포인트 **`3.88×`**, `GF(256)` 35% 손실 `0` 오류 |
| **06** | **컴퓨터 구조·제로-FPU AI 칩 RTL** | [06_hardware_rtl_and_asic.md](06_hardware_rtl_and_asic.md) | [rtl_ucmc_npu/](../../hardware/rtl_ucmc_npu/) | 18개 Verilog 모듈: 제로-FPU `UCMC-Ω`(**SFU 100% 제거, `13.27× TOPS/mm²`, 종단간 `3.85×–4.28×`**), `DMA` `615 MHz` |
| **07** | **3D 그래픽스 (`BitPlane-3DGS`)** | [07_3d_graphics_3dgs.md](07_3d_graphics_3dgs.md) | [bitplane_3dgs.py](../../allint4/systems/bitplane_3dgs.py) | H20 GPU 210만 가우시안 **`7.47×` VRAM 절감**, `314.6M G/s` 디코드, `253 µs` `O(1)` LoD, `0`-ULP FP16 |
| **08** | **가상현실 VR (`BitPlane-VR`)** | [08_virtual_reality_xr.md](08_virtual_reality_xr.md) | [bitplane_vr.py](../../allint4/systems/bitplane_vr.py) | 스테레오 포비에이션 **`6.48×` 대역 절감**, 210만 프리미티브 `120 Hz` `0.00%` 드롭, Wi-Fi 30% 손실 무정지, `Q32` 동기 **`69.33×`** 절감 |
| **09** | **암호학·ZKML·동형암호 (`ZeroFloat-ZKML`)** | [09_cryptography_zkml_fhe.md](09_cryptography_zkml_fhe.md) | [zerofloat_zkml.py](../../allint4/systems/zerofloat_zkml.py) | BN254 R1CS/Plonkish: **`0`비트 근사 오차**, R1CS **`6.35×–70.8×`** 절감, LUT **`37.3×–683×`** 축소 |
| **10** | **프로그래밍 언어·정형 검증 (`BitPlane-Type`)** | [10_programming_languages_verification.md](10_programming_languages_verification.md) | [precision_type_checker.py](../../allint4/systems/precision_type_checker.py) | 의존 비트플레인 타입 체커: **`105,000` 적대적 검증 `0` 위반**, MAC **`1.8×–5.3×`** 절감, B&B 최적 `99.0%` |

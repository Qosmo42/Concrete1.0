<div align="center">

# `archlab`: Autonomous AI Architecture & Hardware-Cost Research

**34M · 10분 고정 GPU 예산에서 10배 모델 수준에 도달할 수 있는가? — 8라운드 자율 아키텍처 탐색, 7nm 하드웨어 에너지 실측(`HWSIM`), 그리고 9라운드 구현**

[![Language: Korean](https://img.shields.io/badge/lang-한국어-0F172A?style=flat-square)](README.md)
[![Language: English](https://img.shields.io/badge/lang-English-2563EB?style=flat-square)](README.en.md)
[![Models](https://img.shields.io/badge/models-14%20architectures-0D9488?style=flat-square)](#model-registry)
[![Experiments](https://img.shields.io/badge/logged%20runs-145%20in%20results.tsv-0D9488?style=flat-square)](results.tsv)
[![Total GPU Spend](https://img.shields.io/badge/total%20GPU%20spend-$17.60%20%2F%20$20-D97706?style=flat-square)](#reproducibility--quickstart)
[![License: MIT](https://img.shields.io/badge/license-MIT-64748B?style=flat-square)](LICENSE)

[최종 보고서 (`REPORT.md`)](REPORT.md) · [하드웨어 비용 모델 (`HWSIM.md`)](HWSIM.md) · [9라운드 후보 (`R9_CANDIDATES.md`)](docs/R9_CANDIDATES.md) · [H2 분석](docs/h2-architecture.md) · [실패 부검](docs/failure-postmortem.md) · [전체 실험 기록 (`results.tsv`)](results.tsv)

</div>

---

> [!IMPORTANT]
> **핵심 결론 (정직한 부정 결과 · Honest Negative Result)**
>
> 1. **1–8라운드 아키텍처 탐색 — 목표 미달성:** 같은 GPU 시간(RTX 4090 약 600–620초, 34M)에서 10배 모델 수준(`val bpb ≈ 1.10–1.12`)에 도달하지 못했습니다. 최종 최선은 **약 `1.171`**(같은 Pod 재현 `1.17062`, 3-seed 평균 `1.17151 ± 0.0011`)로 출발선(`1.19888`) 대비 **약 `−0.028 bpb`** 개선했으나 목표까지 **`0.05–0.07 bpb`**가 남았습니다.
> 2. **원칙 4 (새 기법 주장 없음):** 같은 GPU 시간에서 살아남은 개선 5건은 모두 **알려진 기법**이거나 **구현 가속**이었으며, 원칙 4에 따라 새로운 발명으로 주장하지 않고 기준선 강화로 편입했습니다. 자율 에이전트(Claude · Gemini)가 제안한 신규 아키텍처는 모두 같은 GPU 시간에서 기준선에 졌습니다.
> 3. **HWSIM (전용 7nm 하드웨어 + RTX 4090 QAT `k` 실측):** *"하드웨어를 처음부터 재설계하면 10배가 가능할까?"* 역시 **실측 품질 기준 최선은 약 `1.8배`**(`int8` 순전파 + 확률적 반올림 입력 기울기, `k=1.01`)에 그쳤습니다. 3진(`BitNet b1.58`)은 34M에서 `k=2.63`이 실측되어 학습 효율이 **`0.54배`**로 오히려 손해였습니다.
> 4. **9라운드 구현 완료 (GPU 미실행):** 1–8라운드 교훈과 HWSIM 결과를 반영한 신규 후보(온라인 PPMI, 구조적 라벨 스무딩, BPE DAG 로짓 결합, 얕은 관찰 전용 머리 토큰 선택 등)를 [`models/r9.py`](models/r9.py) · [`r9aux.py`](r9aux.py)에 구현하고 CPU 검증(`47/47`)까지 마쳤습니다.

---

## 📊 한눈에 보는 결과 (Executive Scorecard)

| 영역 | 지표 | 결과 | 상세 |
| :--- | :--- | :--- | :--- |
| **아키텍처 탐색 (R1–8)** | 출발 기준선 (RTX 3090, 34M) | `1.19888 ± 0.00270` | 3 seeds ([`baseline_3090.json`](baseline_3090.json)), RTX 3060 `1.19892`와 일치 |
| | 최종 최선 (RTX 4090, ~600–620s) | **`1.17151 ± 0.00110`** | 3 seeds, 같은 Pod 재현 **`1.17062`** (누적 `−0.028 bpb`) |
| | 목표 대비 잔여 격차 | `0.05–0.07 bpb` | 목표 `1.10–1.12`; 같은 시간 60M 모델도 `+0.0013`으로 악화 |
| **하드웨어 모델 (`HWSIM`)** | 실측 최선 (`int8` + SR `dX`) | **`1.78×` 학습 / `1.79–1.86×` 추론** | 34M RTX 4090 실측 `k = 1.01` (`1.17109` vs `bf16` `1.17043`) |
| | 3진 QAT (`BitNet b1.58`) | **`0.54×` 학습 / `1.23×` 추론** | 34M 실측 `k = 2.63` (`1.23036`, `+0.060 bpb`) |
| **코드 · 실험 · 예산** | 공개 아티팩트 | **14개 모델 · 145회 실험** | [`models/`](models/), [`configs/`](configs/), [`results.tsv`](results.tsv), [`hwsim/`](hwsim/) |
| | 전체 누적 GPU 비용 | **`$17.60` / `$20.00`** | R1–8 `$16.29` (유휴 ~$2.50 포함) + HWSIM `k` 실측 `$1.31` |

---

## 📈 1. 기준선 진전과 4가지 핵심 교훈 (Rounds 1–8)

<p align="center">
  <img src="assets/figures/bpb_progression.svg" alt="34M Wall-Clock Baseline Progression vs. 10x Model Target" width="100%" />
</p>

같은 GPU 시간 제약에서 살아남은 5가지 개선(모두 알려진 기법 또는 구현 가속 → 원칙 4 기준선 강화):

| # | 라운드 | 기법 | 코드 | 성격 | 같은 시간 Δbpb |
| :-: | :-: | :--- | :--- | :--- | :---: |
| 1 | R3 | **임베딩 재주입** (+4층 뒤) | [`models/gpt.py`](models/gpt.py) | 알려진 기법 | **`−0.0041`** |
| 2 | R4 | **BPE 병합 트리 합성 임베딩** (`R4-1`) | [`models/mergeemb.py`](models/mergeemb.py) | 선행 연구 후보 (Bass 2026 가능) | **`−0.0052`** |
| 3 | R6 | **묶음 Muon + `torch.compile`** | [`fastmuon.py`](fastmuon.py), [`models/r6.py`](models/r6.py) | 구현 가속 (`1.26–1.40×`) | **`−0.0096`** |
| 4 | R6–8 | **Value Residual (`ResFormer`)** | [`models/r6.py`](models/r6.py) | 알려진 기법 | **`−0.0037`** (3s) |
| 5 | R7 | **PPMI-SVD 창 4 임베딩 초기화** | [`spectral.py`](spectral.py) | BIGSVD 계열 (Rosić 2026) | **`−0.0044`** (3s, `t≈4.5`) |

### 핵심 교훈 4가지
1. **34M · 10분 고정 시간에서는 추가 연산이 곧 학습 토큰 감소다.** 파라미터를 늘리는 기법은 같은 토큰에서 이겨도 같은 시간에서는 진다.
2. **초기화로 얻은 초반 앞섬은 대부분 끝까지 남지 않는다.** 닫힌 형태 bigram warm start는 200스텝 손실 `5.29` 대 `5.40`이었지만 최종 `+0.0005`로 역전됐다. 유일한 예외는 의미 있는 토큰 공출현 통계를 넣은 **PPMI-SVD 초기화**였고, 행 셔플 대조(`+0.0046`)로 그 이득이 크기 분포가 아니라 토큰 통계 자체에서 옴을 입증했다.
3. **`torch.compile` 후 처리량 여지는 작다.** 스텝의 **약 87%가 블록 행렬곱**, **약 13%가 출력 헤드 + CE**다. 시퀀스 길이 워밍업은 재컴파일 비용 때문에 오히려 느려졌다(`+13%` 시간).
4. **이 예산에서 아키텍처 변경만으로 10배 수준(`−0.05+`)에 도달할 근거를 찾지 못했다.** 같은 시간으로 맞춘 60M 모델조차 34M보다 나빴다(`+0.0013`).

---

## 🧪 2. 통제 실험 결과 (6–8라운드 RTX 4090 & 1–5라운드 17M 파일럿)

<p align="center">
  <img src="assets/figures/rounds6_8_ablation.svg" alt="Rounds 6-8 Controlled Experiments on RTX 4090" width="100%" />
</p>

<p align="center">
  <img src="assets/figures/pilot_hypotheses.svg" alt="Rounds 1-5 Autonomous Hypothesis Landscape" width="100%" />
</p>

### 가장 진전된 신규 모델: `H2` (어텐션 없음 + 정확 접미사 일치 회상)

`H2`([`models/pointer.py`](models/pointer.py), [`models/copyfeat.py`](models/copyfeat.py))는 6M급에서는 FLOP 일치로 GPT와 동등(`−0.0014`)했으나, **17M(`+0.0108`), 34M(`+0.0201`)으로 갈수록 격차가 확대되어 기각**되었습니다. 상세 분석은 [`docs/h2-architecture.md`](docs/h2-architecture.md), 전체 실패 가설 부검은 [`docs/failure-postmortem.md`](docs/failure-postmortem.md)에 정리되어 있습니다.

<p align="center">
  <img src="assets/figures/h2_scaling_ablation.svg" alt="H2 FLOP-Matched Scaling and 17M Ablations" width="100%" />
</p>

---

## ⚡ 3. 전용 하드웨어 비용 모델 & QAT 실측 (`HWSIM`)

*"아키텍처로 10배가 안 된다면, 칩을 처음부터 설계하면 가능할까?"*
7nm 공개 에너지 수치(Jouppi et al., TPUv4i ISCA 2021 Table 2)로 구축한 비용 모델([`hwsim/costmodel.py`](hwsim/costmodel.py))에, RTX 4090에서 34M 모델로 직접 측정한 QAT 동품질 크기 배수 `k`([`quant.py`](quant.py))를 결합했습니다.

<p align="center">
  <img src="assets/figures/hwsim_efficiency.svg" alt="HWSIM Empirical QAT Scaling and 7nm Energy Efficiency" width="100%" />
</p>

- **결론:** 실측 품질이 확인된 후보 중 최선(`int8` 순전파 + 확률적 반올림 입력 기울기, `k=1.01`)도 `bf16` 대비 **약 `1.8배`**에 그쳤습니다.
- **3진(`BitNet b1.58`)의 역설:** 34M 규모에서는 `k=2.63`(`+0.060 bpb`)이 필요하고 역전파가 `bf16`으로 남기 때문에, 학습 효율이 **`0.54배`**로 오히려 2배 가까이 손해였습니다.
- **가장 큰 물리적 레버:** 연산 정밀도보다 **온칩 SRAM 배치**가 훨씬 큰 변수이며(`bf16`도 온칩에 두면 배치 1 추론이 **`11.6배`** 개선), 34M 규모에서는 연산기보다 가중치 SRAM 면적이 지배적입니다. (상세: [`HWSIM.md`](HWSIM.md))

---

## 🔬 4. <a id="model-registry"></a>구현된 모델 레지스트리 (`models/`)

본 저장소에는 기준선, 1–8라운드 탐색 가설, 그리고 CPU 검증을 마친 9라운드 구현까지 총 **14개 PyTorch 아키텍처**가 포함되어 있습니다.

| 파일 | 라운드 | 설명 | 결과 / 상태 |
| :--- | :---: | :--- | :--- |
| [`models/gpt.py`](models/gpt.py) | R1–3 | 기준선 GPT + 임베딩 재주입 옵션 | 기준선 (`1.19888` → `1.19477`) |
| [`models/surprisal.py`](models/surprisal.py) | R1 | `H1` 중간층 놀람 되먹임 | 보류 (`+0.0017`, `1.8×`, 신호 ≈ 0) |
| [`models/pointer.py`](models/pointer.py) | R1–2 | `H2` 어텐션 없음 + 정확 접미사 포인터 (Conv / EMA-FFT) | 기각 (6M `−0.0014` → 34M `+0.0201`) |
| [`models/copyfeat.py`](models/copyfeat.py) | R1–2 | `H2` 복사 후보 특징 / GPT 결합형 | 기각 (`+0.0049`) |
| [`models/innov.py`](models/innov.py) | R1 | `G1` 예측 오차 피라미드 | 기각 (`+0.0244`) |
| [`models/hdb.py`](models/hdb.py) | R2 | `G2-5` 주소/내용 이중 버스 | 기각 (`+0.0243`, `1.45×`) |
| [`models/errfb.py`](models/errfb.py) | R3 | `R3-b / G3-5` 임베딩 공간 예측 오차 되먹임 | 기각 (임베딩 재주입 단독이 더 우수) |
| [`models/gpt_temp.py`](models/gpt_temp.py) | R3 | `R3-g` 토큰별 어텐션 온도 | 기각 (`+0.0005`, `1.09×`) |
| [`models/m2a.py`](models/m2a.py) | R3 | `G3-4` 2차 모멘트(분산) 어텐션 | 기각 (`+0.0028`, 값 차원 축소 손해) |
| [`models/mergeemb.py`](models/mergeemb.py) | R4 | `R4-1` BPE 병합 트리 합성 임베딩 | 유효 (`−0.0052`, 선행 연구 후보) |
| [`models/recfore.py`](models/recfore.py) | R4 | `G4-1` 기록·예측 이중 궤적 | 기각 (`+0.042`) |
| [`models/tokmoe.py`](models/tokmoe.py) | R5 | 철자 접두 라우팅 MoE / 토큰-연산자 계열 | 기각 |
| [`models/r6.py`](models/r6.py) | R6–8 | **최종 기준선** (ResFormer + 묶음 Muon + PPMI-SVD + QAT 지원) | **최선 `1.17151 ± 0.0011`** (`1.17062`) |
| [`models/r9.py`](models/r9.py) | R9 | 9라운드 통합 모델 (온라인 PPMI, 구조적 스무딩, BPE DAG 로짓, 얕은 머리 토큰 선택 등) | 구현 & CPU 검증 완료 (`47/47`, GPU 미실행) |

---

## 🚀 <a id="reproducibility--quickstart"></a>빠른 실행 (Quickstart & Reproducibility)

### 1. 의존성 없이 즉시 실행 가능한 검증·시뮬레이션

```bash
# 7nm 전용 하드웨어 에너지 비용 모델 실행 (Python 3 표준 라이브러리 전용)
python3 hwsim/costmodel.py

# data/*.csv로부터 README의 SVG 차트 5종 재생성 (Python 3 표준 라이브러리 전용)
python3 scripts/generate_figures.py
```

### 2. PyTorch CPU 검증 & 모델 학습 (PyTorch 2.9+ 권장)

```bash
# 9라운드 전체 모듈 CPU 단위·인과성 테스트 (47/47)
python3 tools/r9_cpu_check.py

# 데이터 준비 (HuggingFaceFW/fineweb-edu, 상세: docs/DATA.md)
python3 prepare.py

# 최종 34M 기준선 학습 (RTX 4090, ~10분)
ARCHLAB_FROZEN=./frozen python3 train.py configs/q8_w4_X.yaml
```

---

## 📁 저장소 구조

```text
.
├── README.md / README.en.md      # 한국어 / 영문 메인 문서
├── REPORT.md                     # 1–8라운드 및 최종 비용($17.60) 보고서 전문
├── HWSIM.md                      # 7nm 하드웨어 비용 모델 & RTX 4090 QAT k 실측 보고서
├── train.py / prepare.py         # 학습 루프 및 FineWeb-Edu + BPE-16k 데이터 준비
├── fastmuon.py / fastops.py      # 묶음 Muon 옵티마이저 및 가속 연산
├── spectral.py / quant.py        # PPMI-SVD 초기화 및 QAT(int8 / int8_sr / ternary)
├── teacher.py / r9aux.py         # CPU bigram 선생님 & 9라운드 보조 손실/토큰 선택 모듈
├── models/                       # 14개 PyTorch 모델 아키텍처 (gpt, pointer, r6, r9 등)
├── eval/evaluate.py              # 인과성 검사 포함 고정 평가기 (val_bpb, long_bpb)
├── hwsim/costmodel.py            # 무의존성 7nm 토큰당 에너지 시뮬레이터
├── configs/                      # 1–9라운드 및 HWSIM 전체 YAML 실험 설정
├── tools/                        # 모델·커널·프로파일링·CPU/GPU 점검 스크립트
├── results.tsv                   # 전체 145회 실험 결과 요약표
├── baseline*.json                # RTX 3060 / 3090 기준선 요약
├── data/                         # 차트 생성용 정제 CSV 6종
├── scripts/generate_figures.py   # SVG 차트 5종 재생성 스크립트
├── assets/figures/               # 고해상도 벡터 SVG 차트 5종
├── docs/                         # DATA.md, R9_CANDIDATES.md, h2-architecture.md, failure-postmortem.md
├── CITATION.cff                  # GitHub 네이티브 인용 메타데이터
└── LICENSE                       # MIT License
```

> **참고:** 공개 배포 시 클라우드 인스턴스·볼륨 ID, SSH 운영 스크립트, 원본 에이전트 프롬프트 로그, 대용량 스텝별 로그(`runs/`)는 제외·정리했으며, 모든 실험의 최종 지표와 설정은 [`results.tsv`](results.tsv) 및 [`configs/`](configs/)에 온전히 보존되어 있습니다.

---

## 📚 Citation

```bibtex
@misc{song2026archlab,
  title        = {archlab: Autonomous AI Architecture Search, 7nm Hardware Energy Modeling, and Controlled Ablations},
  author       = {Song, Mingyu},
  year         = {2026},
  month        = {dec},
  url          = {https://github.com/haedal0/archlab},
  note         = {8-round autonomous LM architecture study (34M, 10-min GPU budget), empirical QAT k-scaling (HWSIM), and Round 9 implementation}
}
```

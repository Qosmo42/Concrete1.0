# H2 Architecture Deep Dive: Attention-Free + Exact Suffix Recall

> 1–5라운드에서 가장 오래 추적한 신규 아키텍처 가설 **`H2`**의 구조, 의사 코드, 스케일링 추세, 그리고 17M 절제 실험을 정리한 문서입니다.

---

## 1. 핵심 아이디어와 결론

- **가설:** 자기 어텐션(Self-Attention) 없이 국소 합성곱(`causal_dwconv8`) + FFT 기반 채널별 학습 감쇠 EMA(`EMA_fft`)로 문맥을 요약하고, 장거리 회상은 **학습하지 않는 정확한 접미사 일치(exact suffix match) 포인터 슬롯**으로 보완한다.
- **최종 판정:** **기각 (Rejected)**. 6M급에서는 FLOP 일치 기준으로 GPT와 동등(`−0.0014`)했으나, **17M(`+0.0108`) → 34M(`+0.0201`)**으로 모델이 커질수록 GPT와의 격차가 벌어졌다.

---

## 2. 아키텍처 흐름도

```mermaid
flowchart TD
    IN["입력 토큰 시퀀스 x[1..t]"] --> MATCH["접미사 정확 일치 검색<br/>n ∈ {1,2,3,4,6,8,12,16}<br/>(n=1: 4슬롯, n=2: 2슬롯)"]
    IN --> EMB["Emb(tok)"]
    MATCH --> CAND["Σ gate_slot ⊙ CandEmb(tok[pos])<br/>+ FoundEmb(일치 비트)"]
    EMB --> SUM(("합산"))
    CAND --> SUM
    SUM --> L1["각 층 반복:<br/>1) a, g = W_in(norm x)<br/>2) a = causal_dwconv8(a) + EMA_fft(a)<br/>3) x += W_o(a ⊙ silu(g))"]
    L1 --> PTR["포인터 회상:<br/>v = W_v(norm x)[pos]<br/>w = softmax_slot(q·k[pos] + b_slot, 빈 칸 포함)<br/>x += W_po(Σ w·v)"]
    PTR --> FFN["x += SwiGLU(norm x)"]
    FFN --> OUT["logits = Emb^T norm(x)"]
```

---

## 3. 의사 코드

```text
pos[t, slot] = 1 + (가장 최근 j < t 중 x[j-n+1..j] == x[t-n+1..t]인 j)
  # n ∈ {1, 2, 3, 4, 6, 8, 12, 16}, n=1은 4개, n=2는 2개

x = Emb(tok) + Σ_slot gate_slot ⊙ CandEmb(tok[pos]) + FoundEmb(일치 비트)

각 층:
  a, g = W_in(norm x)
  a = causal_dwconv8(a) + EMA_fft(a; 채널별 학습 감쇠)
  x += W_o(a ⊙ silu(g))
  v = W_v(norm x)[pos]; w = softmax_slot(q·k[pos] + b_slot, 빈 칸 포함)
  x += W_po(Σ_slot w·v)
  x += SwiGLU(norm x)

logits = Emb^T norm(x)
```

원본 구현 파일(연구 세션 기준): `models/pointer.py` (`EMA`, `ks` 옵션), `models/copyfeat.py`.

---

## 4. FLOP 일치 스케일링 & 17M 절제 실험

<p align="center">
  <img src="../assets/figures/h2_scaling_ablation.svg" alt="H2 Scaling and Ablation Results" width="100%" />
</p>

### 4-1. FLOP 일치 스케일링 (GPT vs. H2 Pointer)

| 모델 크기 | GPT (`val bpb`) | H2 포인터 (`val bpb`) | 차이 (`H2 − GPT`) | 해석 |
| :--- | :---: | :---: | :---: | :--- |
| **6M급** | `1.40003` | `1.39868` | **`−0.0014`** | 소규모에서는 동등 |
| **17M급** | `1.34347` | `1.35429` | **`+0.0108`** | 격차 발생 시작 |
| **34M급** | `1.31000` | `1.33011` | **`+0.0201`** | 규모 확대에 따라 격차 2배 확대 |

### 4-2. 17M 어텐션 없음 절제 사다리

| 트랙 | 구성 | `val bpb` | 이전 단계 대비 |
| :--- | :--- | :---: | :---: |
| **합성곱 (Conv)** | 합성곱만 | `1.48742` | — |
| | + 복사 후보 (`CandEmb`) | `1.40661` | `−0.08081` |
| | + 포인터 (`W_po`) | `1.38387` | `−0.02274` |
| **EMA-FFT** | EMA만 | `1.46004` | — |
| | + 복사 후보 (`CandEmb`) | `1.38645` | `−0.07359` |
| | + 포인터 (`W_po`) | `1.36874` | `−0.01771` |
| | + 최근 여러 일치 (`n=1` 4개, `n=2` 2개) | `1.36128` | `−0.00746` |
| **기준선** | **GPT (17M, FLOP 일치)** | **`1.34347`** | EMA 최선 대비 `−0.01781` |

---

## 5. 왜 실패했는가?

1. **정확 일치 vs. 흐릿한(fuzzy) 내용 기반 접근:** 정확 접미사 일치 회상은 어텐션이 없는 작은 모델의 치명적 약점을 매우 크게 보완한다(`1.46004 → 1.36128`). 그러나 표현 용량이 커질수록 학습된 어텐션이 수행하는 *의미적·유사적·흐릿한* 내용 기반 검색을 대체하지 못하며, 이 격차는 모델 규모와 함께 커진다.
2. **구현 효율 및 커널 융합 한계:** 1–5라운드는 `torch.compile` 없이 비교해 `1.8×` 시간 비를 기록했으나, 설령 융합 커널로 시간 비를 줄인다 해도 FLOP 일치 스케일링 자체가 불리하므로 기각 결론은 바뀌지 않는다.

<div align="center">

# `archlab`: Autonomous AI Architecture & Hardware-Cost Research

**Can architecture or hardware co-design reach 10×-model quality in 10 minutes on a single GPU? — 8 Autonomous Rounds, 7nm Energy Modeling (`HWSIM`), and Round 9 Implementation**

[![Language: Korean](https://img.shields.io/badge/lang-한국어-64748B?style=flat-square)](README.md)
[![Language: English](https://img.shields.io/badge/lang-English-0F172A?style=flat-square)](README.en.md)
[![Models](https://img.shields.io/badge/models-14%20architectures-0D9488?style=flat-square)](#model-registry)
[![Experiments](https://img.shields.io/badge/logged%20runs-145%20in%20results.tsv-0D9488?style=flat-square)](results.tsv)
[![Total GPU Spend](https://img.shields.io/badge/total%20GPU%20spend-$17.60%20%2F%20$20-D97706?style=flat-square)](#reproducibility--quickstart)
[![License: MIT](https://img.shields.io/badge/license-MIT-64748B?style=flat-square)](LICENSE)

[Full Report (`REPORT.md`, KO)](REPORT.md) · [Hardware Cost Model (`HWSIM.md`, KO)](HWSIM.md) · [Round 9 Candidates](docs/R9_CANDIDATES.md) · [H2 Deep Dive](docs/h2-architecture.md) · [Failure Postmortem](docs/failure-postmortem.md) · [All 145 Runs (`results.tsv`)](results.tsv)

</div>

---

> [!IMPORTANT]
> **Bottom Line (Honest Negative Result)**
>
> 1. **Rounds 1–8 Architecture Search — Goal Not Reached:** Within a fixed 10-minute GPU budget (~600–620s on RTX 4090, 34M parameters), we did not reach the 10×-scale target (`val bpb ≈ 1.10–1.12`). Our best model achieved **`~1.171 val bpb`** (same-Pod reproduction `1.17062`, 3-seed mean `1.17151 ± 0.0011`) — a **`~−0.028 bpb`** gain over the initial RTX 3090 baseline (`1.19888`), leaving **`0.05–0.07 bpb`** to the goal.
> 2. **Principle 4 (No Novelty Overclaiming):** All 5 improvements that survived equal wall-clock time were either known techniques or implementation speedups and were folded into the baseline. Every newly proposed architecture from autonomous agents (Claude & Gemini) lost at matched wall-clock time.
> 3. **HWSIM (7nm Custom Hardware Model + Empirical RTX 4090 QAT `k`):** Even redesigning hardware from scratch fell far short of 10× — the best quality-verified candidate (`int8` forward + stochastically rounded input gradients, `k=1.01`) reached **`~1.8×`** energy efficiency vs `bf16`. Ternary QAT (`BitNet b1.58`) required **`k=2.63`** at 34M, hurting training efficiency to **`0.54×`**.
> 4. **Round 9 Implemented & CPU-Verified (`47/47`):** Next-round candidates (online PPMI, structured label smoothing, BPE DAG logit coupling, shallow observe-only head token selection) are implemented in [`models/r9.py`](models/r9.py) & [`r9aux.py`](r9aux.py), ready for future GPU runs.

---

## 📊 Executive Scorecard

| Area | Metric | Outcome | Details |
| :--- | :--- | :--- | :--- |
| **Architecture Search (R1–8)** | Initial Baseline (RTX 3090, 34M) | `1.19888 ± 0.00270` | 3 seeds ([`baseline_3090.json`](baseline_3090.json)), matches RTX 3060 `1.19892` |
| | Final Best (RTX 4090, ~600–620s) | **`1.17151 ± 0.00110`** | 3 seeds, same-Pod repro **`1.17062`** (`~−0.028 bpb` total) |
| | Remaining Gap to 10× Target | `0.05–0.07 bpb` | Target `1.10–1.12`; scaling to 60M at equal time was worse (`+0.0013`) |
| **Hardware Model (`HWSIM`)** | Best Verified (`int8` + SR `dX`) | **`1.78×` train / `1.79–1.86×` decode** | Measured `k = 1.01` on RTX 4090 (`1.17109` vs `bf16` `1.17043`) |
| | Ternary QAT (`BitNet b1.58`) | **`0.54×` train / `1.23×` decode** | Measured `k = 2.63` at 34M (`1.23036`, `+0.060 bpb`) |
| **Code · Data · Spend** | Released Artifacts | **14 models · 145 runs** | [`models/`](models/), [`configs/`](configs/), [`results.tsv`](results.tsv), [`hwsim/`](hwsim/) |
| | Cumulative Cloud GPU Spend | **`$17.60` / `$20.00`** | R1–8 `$16.29` (incl. ~$2.50 idle queue) + HWSIM `k` `$1.31` |

---

## 📈 1. Baseline Progression & Four Core Lessons (Rounds 1–8)

<p align="center">
  <img src="assets/figures/bpb_progression.svg" alt="34M Wall-Clock Baseline Progression vs. 10x Model Target" width="100%" />
</p>

1. **In the 34M · 10-minute regime, extra compute directly reduces training tokens.** Parameter-heavy ideas may win at matched tokens yet lose at matched wall-clock time.
2. **Early initialization gains rarely survive to convergence.** Closed-form bigram warm start led at step 200 (`5.29` vs `5.40`) yet finished worse (`+0.0005`). Only **PPMI-SVD (`w=4`)** survived (`−0.0044`, 3 seeds, `t≈4.5`), and a row-shuffle ablation (`+0.0046`) proved the gain comes from token co-occurrence statistics rather than norm distribution.
3. **Post-compile throughput headroom is narrow.** After `torch.compile`, **~87%** of step time is block matmuls and **~13%** is the output head + cross-entropy; sequence-length warmup lost wall-clock time (`+13%`) to recompilation.
4. **No evidence that architecture changes alone bridge a 10× gap (`−0.05+ bpb`) under this budget.**

---

## 🧪 2. Controlled Ablations & Autonomous Hypothesis Search

<p align="center">
  <img src="assets/figures/rounds6_8_ablation.svg" alt="Rounds 6-8 Controlled Experiments on RTX 4090" width="100%" />
</p>

<p align="center">
  <img src="assets/figures/pilot_hypotheses.svg" alt="Rounds 1-5 Autonomous Hypothesis Landscape" width="100%" />
</p>

### Deep Dive on `H2` (Attention-Free + Exact Suffix Recall)

<p align="center">
  <img src="assets/figures/h2_scaling_ablation.svg" alt="H2 FLOP-Matched Scaling and 17M Ablations" width="100%" />
</p>

---

## ⚡ 3. Custom 7nm Hardware Energy Model & QAT `k`-Scaling (`HWSIM`)

<p align="center">
  <img src="assets/figures/hwsim_efficiency.svg" alt="HWSIM Empirical QAT Scaling and 7nm Energy Efficiency" width="100%" />
</p>

- Grounded in primary 7nm energy numbers (Jouppi et al., ISCA 2021 TPUv4i Table 2) and empirically calibrated via RTX 4090 QAT runs (`quant.py`, `configs/k1_*.yaml`).
- **Key finding:** No candidate reaches 10×. `int8` forward + stochastically rounded input gradients (`int8_sr`) achieves **`k = 1.01`** and **`~1.78×` training / `1.79–1.86×` batch-1 decode** efficiency. Nearest-rounded input grads (`SwitchBack`) failed (`1.90286 bpb`), full `int8` backward diverged (`2.65365 bpb`), and Ternary (`BitNet b1.58`) required **`k = 2.63`** (`0.54×` training efficiency).

---

## 🔬 4. <a id="model-registry"></a>Model Registry (`models/`)

| File | Round | Architecture | Verdict |
| :--- | :---: | :--- | :--- |
| [`models/gpt.py`](models/gpt.py) | R1–3 | Baseline GPT + Embedding Re-injection | Baseline (`1.19888` → `1.19477`) |
| [`models/surprisal.py`](models/surprisal.py) | R1 | `H1` Mid-layer Surprise Feedback | On hold (`+0.0017`, `1.8×`, signal ≈ 0) |
| [`models/pointer.py`](models/pointer.py) | R1–2 | `H2` Attention-Free + Exact Suffix Pointer (Conv / EMA-FFT) | Rejected (6M `−0.0014` → 34M `+0.0201`) |
| [`models/copyfeat.py`](models/copyfeat.py) | R1–2 | `H2` Copy-Feature Variants | Rejected (`+0.0049`) |
| [`models/innov.py`](models/innov.py) | R1 | `G1` Prediction Error Pyramid | Rejected (`+0.0244`) |
| [`models/hdb.py`](models/hdb.py) | R2 | `G2-5` Address/Content Dual Bus | Rejected (`+0.0243`, `1.45×`) |
| [`models/errfb.py`](models/errfb.py) | R3 | `R3-b / G3-5` Embedding-Space Pred Error Feedback | Rejected (re-injection alone won) |
| [`models/gpt_temp.py`](models/gpt_temp.py) | R3 | `R3-g` Per-Token Temperature | Rejected (`+0.0005`, `1.09×`) |
| [`models/m2a.py`](models/m2a.py) | R3 | `G3-4` Second-Moment (Variance) Attention | Rejected (`+0.0028`) |
| [`models/mergeemb.py`](models/mergeemb.py) | R4 | `R4-1` BPE Merge-Tree Compositional Embedding | Effective (`−0.0052`, prior work candidate) |
| [`models/recfore.py`](models/recfore.py) | R4 | `G4-1` Record/Predict Dual Trajectory | Rejected (`+0.042`) |
| [`models/tokmoe.py`](models/tokmoe.py) | R5 | Prefix-Routed MoE / Token-Operator | Rejected |
| [`models/r6.py`](models/r6.py) | R6–8 | **Final Baseline** (ResFormer + Batched Muon + PPMI-SVD + QAT) | **Best `1.17151 ± 0.0011`** (`1.17062`) |
| [`models/r9.py`](models/r9.py) | R9 | Round 9 Candidates (Online PPMI, Struct. Smoothing, BPE DAG Logits, Shallow-Head Selection) | Implemented & CPU-verified (`47/47`) |

---

## 🚀 <a id="reproducibility--quickstart"></a>Quickstart

```bash
# 1. Run 7nm hardware energy model (zero dependencies)
python3 hwsim/costmodel.py

# 2. Regenerate all 5 SVG figures from data/*.csv (zero dependencies)
python3 scripts/generate_figures.py

# 3. Run Round 9 CPU verification suite (requires PyTorch)
python3 tools/r9_cpu_check.py

# 4. Prepare FineWeb-Edu dataset & train final 34M baseline (RTX 4090, ~10 min)
python3 prepare.py
ARCHLAB_FROZEN=./frozen python3 train.py configs/q8_w4_X.yaml
```

> **Sanitization Note:** Cloud instance/volume IDs, SSH ops scripts, raw agent prompt dumps, and raw per-step `runs/` directories were stripped prior to publication. Every experiment's final metrics and configs are preserved in [`results.tsv`](results.tsv) and [`configs/`](configs/).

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

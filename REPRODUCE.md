# Dual 1.0 · 4K RC and LN estimation

Dual predicts a Dan rating from one native 4K osu!mania chart at its original speed. It routes notes to separate tap and hold calibrations. No chart name, ID, file OD, reference rating or benchmark category is an estimator input.

**Main-benchmark scores include substantial training overlap.** The RC path uses two pretrained ISOR 4 tree ensembles fitted on 1,262 of the 1,295 main RC charts. This component did not train on the other 33 according to its [training disclosure](https://github.com/acarranzao1a-png/Dan-Overlay/blob/20f4616034c58f3abfa86286b8fd9cc9f5972c99/src/08_isor_engine/README.md). ISOR's two kernel regressors are disabled. The model still inherits the fitted RC features and trees.

| Evaluation | Charts | Mixed RMSE | Dual RMSE |
|---|---:|---:|---:|
| Main RC | 1,295 | 0.3140 | 0.1859 |
| Main LN | 102 | 1.5212 | 0.8444 |
| Main combined | 1,397 | 0.5102 | 0.2900 |
| [PR #22](https://github.com/LeoBlackMT/VSRG-DanEstimation-Benchmark/pull/22), all rows | 1,686 | 0.6110 | 0.3507 |
| PR #22, strictly screened against main | 117 RC | 1.2150 | 0.6795 |

The transfer subset has no LN charts. It excludes matches on positive chart ID, normalized filename or artist/title, relative note timing, layout including mirrors, and long shared passages. The remaining 117 charts form 37 linked groups. The paired 95% cluster bootstrap interval for Dual minus Mixed is [−0.8915, −0.2813]. The screen cannot exclude overlap with every outside training source. On those same 117 charts, the two ISOR trees alone scored 0.6085, ahead of Dual. The 23 LN layouts new to PR #22 have remaining links to main and do not provide independent validation.

The overall target of 0.10 RMSE was not reached. See [aggregate results](metrics.json) and the [Chinese guide](README.md).

## Reproduce

Tested on Linux x86-64 with Git, Python 3.12, Node 24, npm and system libarchive. Run these commands from the project root. The six calibration files are already included.

```bash
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r requirements.txt
python3 fetch_sources.py
python3 solution/predict.py /path/to/chart.osu
```

The downloader checks pinned commits and 185 file hashes before use. All prediction runs are local. The dependency code, third-party weights and benchmark materials are excluded from this repository. See [attribution and terms](THIRD_PARTY.md).

Use your own authorized checkout of [the main benchmark at 41eef53](https://github.com/LeoBlackMT/VSRG-DanEstimation-Benchmark/tree/41eef53aa875ea13e8006e83bfa1501ef6e44ff9). Observe its [sample terms](https://github.com/LeoBlackMT/VSRG-DanEstimation-Benchmark/blob/41eef53aa875ea13e8006e83bfa1501ef6e44ff9/samples/Disclaimer.md) including deletion within 24 hours. Chart files are read directly from the local archive. Use a new, empty output path for each run.

```bash
BENCH=/path/to/benchmark-at-41eef53
python3 solution/benchmark.py "$BENCH/samples" Dual.csv --jobs 6
node solution/verify.mjs "$BENCH" Dual.csv
```

The scorer preserves original rows and writes the signed delta as expected minus prediction. The verifier runs the benchmark's own parser, scope filter and statistics and checks the first five columns and both errors. If the checkout already has a registered Dual result, verify a newly named file or use the pinned base.

For the transfer audit, set OTHER to an authorized checkout of [the PR revision](https://github.com/LeoBlackMT/VSRG-DanEstimation-Benchmark/tree/d03159b9f739ba246b2adc6b5a7dc8c94dd6acfa). Recompute Mixed on this manifest before comparing scores. Keep all outputs local and remove them with the temporary checkouts.

```bash
OTHER=/path/to/benchmark-at-d03159b
python3 solution/independence.py "$BENCH/samples" "$OTHER/samples" > groups.json
python3 solution/run.py "$OTHER/samples" Mixed-other.csv --method mixed
python3 solution/benchmark.py "$OTHER/samples" Dual-other.csv --jobs 6
python3 solution/compare.py "$OTHER/samples" Mixed-other.csv Dual-other.csv groups.json --other
```

## Estimation and training

* **RC.** Up to 18% hold heads, combine Mixed and in-range Koishi with a long-chart correction. Blend with the two ISOR 4 monotone gradient-boosted tree heads in their published 10 to 1 ratio. The stability regression determines the mixture with the RC anchor. The chart header's original OD is discarded.
* **LN.** Above 18% hold heads, combine interpolated LN reference stars, a hold/release regression and a projection from the XDC1 scale. Between 18% and 22% holds, blend continuously with the tree estimate when available. Official RC and LN scoring uses the manifest category regardless of automatic routing.
* **New fitting.** Run `python3 refit.py --jobs 4` to regenerate the six numerical datasets from scratch and verify the six small heads. Each mode has 1,280 synthetic families and 5,120 observations split by family into 3,584 training, 768 validation and 768 test records. Objectives are duration normalization, course-to-song agreement and local smoothness on mirrored tempo variants. These are proxy targets from synthetic notes and frozen components. The new regressions do not consume benchmark charts, row labels or errors. Main was used for development comparisons. Model selection was frozen before transfer scoring.

Other dependencies also have exposure. [Azusa](https://github.com/LeoBlackMT/osumania_map_analyser/blob/cd8b1813caf44d69742c322ff52b3a33732c7288/docs/azusa_algorithm.md) and [Roxy](https://github.com/LeoBlackMT/osumania_map_analyser/blob/cd8b1813caf44d69742c322ff52b3a33732c7288/docs/roxy_algorithm.md) document benchmark calibration, and [XDC1](https://github.com/TheBagelOfMan/xdc1/blob/09dc683468f891450ca62b8331bbda4cc3bb835d/README.md) reports benchmark tuning. In a diagnostic only, 493 of 1,293 eligible main charts matched public Koishi support vectors within 1e-6 in its standardized feature space. The corresponding count was 0/115 eligible charts in the screened subset. Nonmatches do not prove independence. Overlap for the 64-example LN regression and Companella is unknown.

<p align="center">
  <a href="https://argus-fraud.vercel.app"><img src="docs/img/banner.png" alt="Argus: real-time payment fraud detection that explains every decision" width="100%"></a>
</p>

<p align="center">
  <a href="https://argus-fraud.vercel.app"><img alt="Live demo" src="https://img.shields.io/badge/live_demo-argus--fraud.vercel.app-f7b83d?style=for-the-badge&labelColor=15191c"></a>
  <a href="https://argus-api-b77i.onrender.com/docs"><img alt="API docs" src="https://img.shields.io/badge/API-OpenAPI_docs-6ebcfc?style=for-the-badge&labelColor=15191c"></a>
  <a href="MODEL_CARD.md"><img alt="Model card" src="https://img.shields.io/badge/model_card-read-61cb7c?style=for-the-badge&labelColor=15191c"></a>
</p>

<p align="center">
  <a href="https://github.com/iamZaheer01/argus/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/iamZaheer01/argus/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Python 3.12" src="https://img.shields.io/badge/python-3.12-3776AB?logo=python&logoColor=white">
  <img alt="LightGBM" src="https://img.shields.io/badge/LightGBM-Optuna--tuned-2b6cb0">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-WebSocket-009688?logo=fastapi&logoColor=white">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-9da2a8"></a>
</p>

<p align="center">
  <b>96.1%</b> of fraud caught &nbsp;·&nbsp; <b>65%</b> alert precision &nbsp;·&nbsp; <b>p99 33 ms</b> per payment &nbsp;·&nbsp; <b>PR-AUC 0.787</b> on 284,807 real card payments
</p>

---

Argus is a live, explainable fraud-detection system. It scores every payment of a simulated UK bank as it happens, decides approve, review or block with **conformal error guarantees**, gives a **plain-language reason** for every score, and watches itself for **drift** when the true labels arrive. The website is the system running: launch an attack and watch it get caught.

<p align="center">
  <a href="https://argus-fraud.vercel.app"><img src="docs/img/demo.gif" alt="A card-testing attack is launched; the risk chart spikes red and the fraud is blocked in real time" width="100%"></a>
  <br><sub>A card-testing attack launched on the live site: the risk chart spikes and the fraud is blocked as it streams in.</sub>
</p>

<details>
<summary><b>Contents</b></summary>

- [Results](#results-11-unseen-test-days-131687-payments-611-fraud)
- [Results on real card payments](#results-on-real-card-payments-ulb--worldline-284807-payments-492-fraud)
- [Speed](#speed)
- [What makes it more than a notebook](#what-makes-it-more-than-a-notebook)
- [Architecture](#architecture)
- [Run locally](#run-locally)
- [Deploy](#deploy)

</details>

## Results (11 unseen test days: 131,687 payments, 611 fraud)

| | Hand-written rules | **Argus** |
|---|---|---|
| Fraud caught | 50.1% | **96.1%** |
| Fraud £ stopped | 75.6% | **97.0%** |
| Alert precision | 18.7% | **65.3%** |
| Total cost (missed fraud + £4 reviews + £25 friction) | £60,178 | **£10,035** |

Approving everything would cost £219,793.

- Model quality: PR-AUC **0.890**, ROC-AUC 0.998, recall 98.0% at 1% FPR and 92.6% at 0.1% FPR.
- Recall by attack type: account takeover 98.4%, APP scam 89.6%, card testing 99.5%.
- Conformal guarantees, both held on test:
  - fraud auto-approved: 3.9%, against a target of ≤ 10%;
  - good customers auto-blocked: 0.078%, against a target of ≤ 0.2%.

## Results on real card payments (ULB / Worldline, 284,807 payments, 492 fraud)

`python -m argus.benchmark_real` runs the same method on the public credit-card fraud dataset:

- splits by time;
- Optuna-tuned LightGBM;
- calibration and conformal thresholds.

It's tested on the last 9.6 hours (73,766 payments, 98 fraud) against logistic regression:

| | Logistic regression | **Argus** |
|---|---|---|
| PR-AUC | 0.747 | **0.787** |
| ROC-AUC | 0.951 | **0.971** |
| Recall at 1% false positives | 84.7% | **85.7%** |
| Recall at 0.1% false positives | 78.6% | **80.6%** |

- **Ranking gain:** in a paired bootstrap, Argus has the higher PR-AUC in 92% of resamples. The 95% interval (−0.009 to +0.098) still touches zero: 98 test frauds can't settle it.
- **Decision layer:** this is where two days of real data run out.
  - The guarantee held: 5.1% of fraud auto-approved, against a 10% limit.
  - But with only 38 fraud cases to calibrate on, keeping it means reviewing a quarter of all payments.
  - The [model card](MODEL_CARD.md) explains this, and discloses the one change made after seeing a test number.

## Speed

- One payment end to end over HTTP takes **p50 13 ms, p99 33 ms**. That covers features, model, calibration and TreeSHAP reasons, measured while the simulation runs.
- CI fails if p99 goes over 50 ms.
- Scoring builds the model input as a NumPy matrix instead of a pandas DataFrame. That cut in-process scoring from about 40 ms to 5.6 ms, with predictions identical to the last digit.

## What makes it more than a notebook

- **One feature engine for training and serving.** The training set is built by replaying history through the same `FeatureEngine` the API uses, so there's no train/serve skew. Every feature only sees the past, and unit tests enforce this.
- **Time-based splits.** Train (days 10–49), then validate (50–57), then calibrate (58–63), then test (64–74). There are no random splits that leak future fraud rings.
- **Realistic, messy data.** The simulator includes legit look-alikes: gamers' micro top-ups, VPN users, shared family tablets, and large first-time transfers to new businesses. It also has stealthy attackers, 6% unreported fraud, and friendly-fraud disputes. The first version scored PR-AUC 0.998 and was rejected as unrealistic.
- **Leakage hunting.** Live drift monitoring showed that `device_age_days` was really a clock: the simulation has no devices before day 0, so it counted days since the simulation began. It was the model's top feature. It's now capped at "is this a brand-new device", and the model is retrained.
- **Decisions with guarantees.** Mondrian (class-conditional) split-conformal prediction on a held-out calibration week sets the review and block thresholds. There's no hand-picked cut-off.
- **Explanations.** Per-payment TreeSHAP (`pred_contrib`) is turned into plain-language reason codes, such as "Payee received money from 3 other customers this week".
- **Drift.** PSI runs on every feature and on the score, plus live coverage of the conformal guarantee. Launch the held-out *crypto cash-out* attack and watch it fire.
- **Honest about what it can't do.** First-party fraud (a customer disputing their own genuine purchase) looks exactly like a normal payment at payment time. These cases stay labelled as fraud, and Argus catches 0% of them, in the open. Banks catch them at dispute time instead; see the [model card](MODEL_CARD.md).
- **Never a blank demo.** A GitHub Actions job pings the free API every 10 minutes so it stays awake. If it is asleep anyway, the site shows a real recording of the live system (`scripts/snapshot.py`) with a banner, and switches to live on its own.
- **Tested in CI.** Every push runs the tests (leakage, train/serve parity, scoring, API and latency budget), then type-check, lint and a production build of the site.

![Model page: evaluation on unseen days and on real card payments](docs/img/model.png)

## Architecture

<p align="center"><img src="docs/img/architecture.png" alt="Architecture: the simulator feeds the FeatureEngine, then LightGBM with calibration, then the conformal policy, which approves, queues for review or blocks. TreeSHAP gives reasons, the drift monitor compares delayed labels, and FastAPI streams everything over a WebSocket to the Next.js dashboard." width="100%"></p>

<sub>Diagram source: <a href="docs/brand/architecture.mmd">docs/brand/architecture.mmd</a> (Mermaid).</sub>

The training set is built by replaying history through the **same** `FeatureEngine` the API serves with, so training and serving can't drift apart.

![Live monitor: the ledger, the risk stream and the attack panel](docs/img/live.png)

## Run locally

```bash
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt   # Windows; use .venv/bin on macOS/Linux
python -m argus.data                 # ~780k simulated payments -> data/transactions.parquet
python -m argus.train --trials 12    # Optuna + LightGBM + calibration + conformal -> artifacts/
python -m pytest tests -s            # leakage, parity, API and latency tests
python -m argus.benchmark_real       # real-data benchmark (download OpenML dataset 1597 to data/real/creditcard.pq)
python scripts/snapshot.py           # re-record the fallback the site shows while the API wakes
uvicorn api.main:app --port 8000
cd web && npm install && npm run dev # http://localhost:3000
```

## Deploy

- **API:** Render free web service from `render.yaml` (Docker), or any container host (`Dockerfile`).
- **Web:** Vercel, with `NEXT_PUBLIC_ARGUS_API` set to the API URL.

The deployed model is trained only on synthetic data. The real-data benchmark uses the public, PCA-anonymised ULB dataset (Dal Pozzolo et al., 2015). No personal data is stored or shown.

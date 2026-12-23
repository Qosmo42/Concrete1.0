# Unasked

Can the side-effect tables of one trial suggest a question worth testing in another? Unasked compares adverse-event counts between drug and placebo arms in randomized trials with results on ClinicalTrials.gov.

It looks for unexpectedly high or low event rates outside the indications studied, records hypotheses in a SHA-256 hash chain, and checks them against later results. These signals are not evidence of treatment benefit. For the companion project on shelved drugs, see [Drug Graveyard](https://github.com/Hkweb3/drug-graveyard).

## Backtest results

These are the reported results of the December 6, 2026 prototype run. The [original dashboard capture](docs/run-2026-12-06.png) shows 13,021 trials, 4,661 agents and 4,785 hypotheses. The 4,785 hypotheses were **awaiting** future evidence, not the sample used to calculate the retrospective lift below.

Backtest: claims are made only from trials posted before the cutoff, and graded only by trials posted after it. *Chance* grades drug/event pairs that showed no signal at discovery in exactly the same way. *Replicated* means the same direction at p<0.05 in the later trials alone.

| Cutoff | Direction | Discovery trials | Later trials | Claims | Testable later | Replicated | Contradicted | Chance | Lift |
|---|---|---|---|---|---|---|---|---|---|
| 2016-01-01 | protective | 3,130 | 8,803 | 165 | 107 | 13 (12.2%) | 3 | 3.2% | 3.81x |
| 2016-01-01 | harmful | 3,130 | 8,803 | 1689 | 1301 | 717 (55.1%) | 7 | 6.3% | 8.69x |
| 2019-01-01 | protective | 5,311 | 6,622 | 231 | 125 | 23 (18.4%) | 6 | 3.0% | 6.2x |
| 2019-01-01 | harmful | 5,311 | 6,622 | 2401 | 1616 | 796 (49.3%) | 13 | 5.3% | 9.28x |
| 2021-01-01 | protective | 7,225 | 4,708 | 263 | 121 | 19 (15.7%) | 6 | 4.0% | 3.93x |
| 2021-01-01 | harmful | 7,225 | 4,708 | 3001 | 1812 | 817 (45.1%) | 15 | 5.1% | 8.88x |

Some protective calls from pre-2019 trials that later trials confirmed:

* SGLT2 inhibitors → hyperuricemia and peripheral edema.
* Aldosterone antagonists → hypokalemia.
* GLP-1 analogues → cellulitis and septic shock.

Some confirmed calls are artifacts rather than biology. NSAIDs → nausea is one: in acute-pain trials, placebo patients take more opioid rescue medication.

**What can be verified:** This release restores the source and tests from saved development history. The original run reported 439 protective and 4,346 harmful hypotheses, but the record-level batch, its chain and the source-data snapshot were not recovered. The screenshot documents the reported totals, not proof of a timestamp or of individual predictions. A fresh run uses current data and starts a new ledger; counts may differ.

## How it works

1. **Read** (`unasked/fetch.py`). Downloads ~48.7k randomized interventional trials with results from the ClinicalTrials.gov API v2, plus their condition MeSH terms.
2. **Extract** (`unasked/extract.py`). Finds placebo/vehicle/sham control groups and single-agent active groups, ignoring lead-in, run-in and open-label periods. A control group that names another drug is rejected. Counts each serious and other adverse event per side.
3. **Normalize** (`unasked/drugs.py`, `unasked/events.py`). Drugs map to RxNorm ingredients (brands and salts included) and ATC level-4 classes. Unmatched investigational codes keep their own identity. Events map to MeSH descriptors.
4. **Filter** (`unasked/analyze.py`). Drops events that overlap the trial's indication (MeSH self, ancestors, shared depth-3 branch, or shared words), and administration-site and procedural events. *Novelty*: drops events that fall inside any indication the drug or class was ever trialed for.
5. **Pool** (`unasked/stats.py`). Mantel-Haenszel risk ratio across trials, Benjamini-Hochberg FDR. A claim needs q<0.05, at least 2 trials, and, for a class, at least 2 different ingredients (`unasked/hypotheses.py`).
6. **Seal** (`unasked/seal.py`, `unasked/ledger.py`). Uses only trials posted before the run date. New claims become one batch file in `ledger/seals/`, each record with its own `sha256`. `ledger/chain.jsonl` links batches with `link = sha256(prev + batch_sha256)`.
7. **Grade** (`unasked/score.py`). Every sealed claim is re-pooled using only trials first posted on or after its seal date and not in its evidence. The status is `confirmed`, `refuted` (opposite direction, p<0.05), `accruing` or `awaiting`.
8. **Publish** (`unasked/site.py`). Writes `docs/` (GitHub Pages) and an Atom feed (`docs/feed.xml`) of new seals and verdicts.

The [workflow examples](workflows/) are inactive. The weekly example writes new batches to Git; the CI example runs tests and checks the internal consistency of the ledger. The chain alone cannot establish when a prediction was made.

## Run it

```bash
pip install -r requirements.txt
python -m pytest -q                   # offline; no trial downloads
python -m unasked.pipeline            # full loop; first run downloads ~1 GB (CT.gov, MeSH, RxNorm)
python -m unasked.validate 2019-01-01 # repeat a backtest using the downloaded data
python -m unasked.ledger              # verify the locally generated records
python -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Data sources are free and public: the ClinicalTrials.gov API v2, NLM MeSH, the RxNorm *current prescribable* release, and RxNav ATC classes (cached in `data/atc_cache.json`).

## Limitations

* **Not medical advice.** These are statistical hypotheses from sponsor-entered summaries.
* Adverse-event tables are often thresholded (for example, only events above 5% are listed). They are sometimes mis-entered: one trial has its arms swapped. The 2-trial rule guards against single-trial errors but not against systematic ones.
* A protective signal can come from mechanism (a drug that lowers blood pressure "protects" against hypertension), from rescue medication, from background therapy that differs between arms, or from how events were coded. The novelty filter removes the drug's own indications, but not its known pharmacology.
* Event-group-to-arm matching is heuristic. Combination products are treated as a single agent.
* Only trials that posted results are seen. Publication bias applies.
* `harmful` claims are mostly known side effects and serve as a sanity check. The interesting part is the `protective` column.

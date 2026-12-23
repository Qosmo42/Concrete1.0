# AI Dataset Governance and Training Readiness

## Purpose

This document defines the evidence required before MITMA LAB DZ may train or
claim performance for a learned detection model. The current detector remains a
transparent, weighted research baseline. The built-in benchmark is synthetic
and must not be represented as field data.

## Dataset admission gate

A dataset may enter a future research pipeline only when all of the following
are documented and reviewed:

- The contributor owns the data or has explicit written authorization to use it
  for this specific research purpose.
- Collection scope, dates, environment, and permitted processing are recorded.
- Each sample has a stable pseudonymous sample identifier and a documented
  label source.
- Labels distinguish confirmed benign, confirmed incident, and uncertain or
  unlabelled observations. Uncertain samples are not silently forced into a
  binary class.
- Features are limited to privacy-preserving metadata summaries. Passwords,
  session tokens, private keys, message contents, and packet payloads are
  prohibited.
- Retention, deletion, access control, and any sharing restrictions are defined.
- A reviewer who did not create the labels checks a sample of the annotations.

A dataset that fails any gate remains excluded from model training.

## Versioned feature contract

The module `backend/app/ai_dataset_contract.py` defines schema version `1.0` for future governed records. It requires pseudonymous sample, environment, and time-window references; a scenario; an evidence-backed label; an authorization-record reference; and an independent-review flag.

The feature allowlist is intentionally narrow:

- normalized deviation score (0 to 1)
- corroborating signal count (0 to 100)
- repeated-observation count (0 to 10,000)
- baseline sample count (0 to 1,000,000)

Unknown fields are rejected. Payloads, credentials, tokens, private keys, and message contents are not part of this contract. The validator checks record shape, bounds, required provenance references, non-empty datasets, and unique sample IDs. It cannot verify permission documents or approve a dataset; those remain human governance responsibilities.

## Leakage-resistant split implementation

The module `backend/app/ai_dataset_split.py` implements a deterministic group split. Records sharing either an environment reference or a time-window reference are joined into the same connected group and cannot cross train, validation, and holdout partitions. It rejects duplicate sample IDs, invalid ratios, and datasets with fewer than three independent groups. This conservative rule can produce uneven partitions when groups are large or linked; the resulting split must be inspected and documented before evaluation. It does not infer statistical independence or replace expert review.

## Minimum dataset card

For every admitted dataset, record:

| Field | Required description |
|---|---|
| Dataset ID and version | Stable identifier and immutable version |
| Owner / authorization | Data owner and evidence of permission |
| Collection context | Authorized environment and collection window |
| Feature schema | Exact feature names, types, bounds, and units |
| Label policy | Label definitions, evidence source, and uncertainty handling |
| Coverage | Counts by class, scenario, environment, and time window |
| Missingness | Missing, malformed, and excluded sample rates |
| Privacy review | Sensitive fields excluded and retention policy |
| Known limitations | Sampling bias, blind spots, and unrepresented cases |
| Reviewer | Independent review and approval record |

## Dataset quality audit

`backend/app/ai_dataset_quality.py` provides read-only quality diagnostics: sample counts by label and scenario, unreviewed and uncertain counts, conflicting labels attached to the same evidence reference, and confirmed-class imbalance. It emits warnings rather than silently deleting or relabelling observations. A report with no warnings means only that these basic checks passed; it is not authorization, scientific validation, or permission to train.

## Leakage-resistant evaluation

- Split by environment, asset group, and time window where applicable; do not
  randomly split near-duplicate observations from the same event across train
  and test.
- Keep a final holdout set untouched until model and threshold decisions are
  frozen.
- Fit preprocessing and feature selection on training data only.
- Tune thresholds on validation data, never on the final holdout.
- Report class counts, confusion matrices, precision, recall, specificity, F1,
  and confidence intervals where sample size supports them.
- Report per-scenario and per-environment performance, not only a single
  aggregate score.
- Compare every candidate model with the current transparent baseline.
- Record false-positive review burden and false-negative analysis.
- Repeat evaluation on a later time window to examine drift.

## Model release gates

A learned model is not eligible for release until it has:

1. An approved dataset card and authorization record.
2. Reproducible preprocessing, training configuration, and versioned artifacts.
3. Leakage-resistant train, validation, and holdout evaluation.
4. Independent review of labels and failure cases.
5. Documented threshold rationale and uncertainty limitations.
6. A safe deployment plan with analyst oversight and rollback.
7. No autonomous disruptive response actions.

## Automated model release evidence gate

The module `backend/app/ai_dataset_release.py` provides a fail-closed checklist
for future learned-model release candidates. It requires a non-synthetic dataset
identifier, verified authorization, a clean dataset-quality audit, non-empty
train/validation/holdout partitions, holdout metrics whose sample count matches
the holdout partition and represents both classes, an independent approval
reference, and a valid SHA-256 artifact digest.

This gate checks evidence completeness only. It does not verify the underlying
authorization documents, independently validate the reviewer, train or load a
model, establish scientific validity, or authorize deployment. A passing result
is not a production release approval; human security and research review remains
mandatory.

## Current status

The repository does not yet contain an authorized real-world labelled dataset,
a trained model artifact, or validated field-performance results. Synthetic
fixtures are used only for software correctness, explainability, and
engineering experiments. The next AI milestone is dataset authorization and
governance, not claiming that synthetic training has produced a production
model.


## Reproducible training-run manifest

The module `backend/app/ai_training_manifest.py` creates a deterministic
metadata-only manifest for a proposed future training run. It fingerprints
the dataset/version identifiers, feature-contract version, algorithm ID,
random seed, canonicalized configuration, and leakage-resistant partition
sample-ID lists. It stores partition counts and SHA-256 fingerprints, not
feature values or raw observations.

The manifest is a reproducibility aid, not a trainer or model registry. It
does not prove that the dataset is authorized, that the algorithm is valid,
or that a model has been trained. The release evidence gate remains a
separate mandatory check, followed by independent human review.


## Metadata-only model registry

The module `backend/app/ai_model_registry.py` records immutable model-version metadata after the separate release-evidence assessment reports eligibility. Each candidate is linked to its dataset/version, feature-contract version, algorithm identifier, training-run fingerprint, artifact SHA-256 digest, assessment reference, and creator reference.

The registry supports a restricted lifecycle:

- `candidate`: registered after the evidence gate passes.
- `approved`: requires a distinct reviewer identity and an approval-evidence reference.
- `deprecated` or `revoked`: permitted only from the approved state and requires a reason reference.

Duplicate model versions and reuse of an artifact digest under another version are rejected. State changes return a new immutable registry value rather than mutating the previous one.

This is an in-process metadata library, not persistent storage or a security boundary. It does not store model binaries, verify external evidence references, authenticate reviewer identities, train/load models, serve inference, or authorize production deployment. A passing release assessment remains a prerequisite, and independent human review remains mandatory.


## First learned-model training baseline

The module `backend/app/ai_ml_training.py` adds a dependency-free logistic-regression research baseline over the four allow-listed numeric metadata features. It fits normalization statistics and model weights from the train partition only. Records labelled `uncertain` are excluded and counted rather than coerced into either class. Both confirmed classes are required in the training partition.

Validation and holdout evaluation use the frozen model and do not refit parameters. The helper reports confusion-matrix metrics and excluded uncertain counts separately. The score is a prioritization signal for analyst review, not an attack probability or an automatic response instruction.

The included tests use small hand-authored fixtures solely to verify algorithm behavior and partition isolation. They are not evidence of field performance, and they must not be described as a trained or validated operational detector. No live traffic, packet payloads, credentials, or real network data are collected by this module. A real research run still requires a documented authorized dataset, independent labels, group-separated partitions, a frozen validation-selected threshold, untouched holdout evaluation, and independent review before any registry approval.


## Offline governed dataset loader

The module `backend/app/ai_dataset_loader.py` imports UTF-8 JSONL or strict CSV
metadata files for explicitly authorized research datasets. JSONL uses one
governed record per line. CSV requires the exact versioned field allowlist and
stores the four approved numeric summaries in a JSON-encoded
`features_json` column.

The loader enforces a 5 MiB source limit, a 10,000-record limit, unique sample
IDs, one dataset version per import, strict schema validation, and rejection
of unknown fields or duplicate JSON keys. It returns validated records and a
SHA-256 fingerprint of the source, but does not retain the original source
text. CSV and JSONL imports are offline only: there is no network ingestion,
packet capture, payload inspection, or credential/token collection. A
successful import is structural validation, not proof of authorization,
label quality, scientific validity, or permission to train. Run the separate
quality audit and human governance process before any model experiment.


## Combined dataset admission report

`build_dataset_admission_report()` in `backend/app/ai_dataset_loader.py`
connects a successfully validated offline import to the read-only quality
audit. Its JSON-compatible report includes the dataset version, source format,
source SHA-256 fingerprint, record count, label/scenario distributions,
unreviewed and uncertain counts, conflicting evidence references, class
imbalance, and warnings.

The `ready_for_human_review` result is true only when the current structural
quality audit has no warnings. It means the dataset can proceed to human
inspection; it is not a training authorization, model-release decision, or
scientific quality guarantee. The report does not alter, delete, or relabel
records and does not include raw source text or feature values.

# SplitLab: When a spam classifier has seen the test set before

An interactive evaluation audit. Compare an ordinary row split with a split that keeps duplicate and near-duplicate SMS messages together. The model stays the same; what changes is which examples it gets to learn from.

## What to look at first

1. Run the built-in **synthetic benchmark**. It deliberately contains related message templates, so it can demonstrate the failure mode. It is not a representative sample of real spam.
2. Compare duplicate groups shared by train and test, then compare the test scores. Inspect examples of the grouped messages to see what crossed the row split.
3. Read the score difference alongside split sizes and label balance. The stricter split tests on different rows, so the difference is not a causal measurement of how much leakage inflated the first score.

## Verified synthetic run (seed 42)

| | Random split | Group-aware split |
|---|---:|---:|
| Training / test rows | 128 / 32 | 128 / 32 |
| Message families shared across train/test | 25 | 0 |
| Test rows with a related training message | 32 / 32 | 0 / 32 |
| Accuracy | 100% | 50% |
| Spam F1 | 1.00 | 0.67 |

Both splits had 16 ham and 16 spam test rows. The grouped model predicted all 32 as spam in this run, which explains why its spam F1 is higher than its accuracy. This constructed benchmark is a counterexample, not a claim about real SMS accuracy.

## Run locally on macOS

From the project directory, with Python installed:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python app.py
```

Open http://127.0.0.1:8000. There's no Node build. To run the tests:

```sh
python -m unittest discover -s tests -v
```

## Try your own public or synthetic data

Upload a CSV with a header and one message per row:

```csv
text,label
"Reminder: the workshop starts at ten",ham
"Win a prize now",spam
```

The snippet shows the format only. Use 20–400 rows, up to 600 characters per message. Use both `ham` and `spam` (case insensitive) and supply enough independent groups of both classes to make a group-disjoint split. The app analyzes uploads in memory and does not intentionally save them to an app database or file. On a hosted instance the CSV is still sent to the server. Do not upload private messages, phone numbers, or any other sensitive content.

## Method

Two evaluations use the same scikit-learn TF-IDF + logistic regression pipeline, fitted separately on each training set. Random stratification attempts to preserve label balance but is free to split related messages. Stratified group-disjoint evaluation attempts to preserve label balance while forcing each duplicate group to stay on one side. Exact and near-duplicate groups are detected before splitting for the split constraint, not used as fitted model features. The report is computed from the data and split, not hard-coded.

[Methodology and limitations](METHODOLOGY.md) · [Interview walkthrough](INTERVIEW.md) · [Optional deployment](DEPLOY.md)
# splitslab

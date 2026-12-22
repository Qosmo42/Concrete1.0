# labor-rule-clock

How often do federal labor-rule comment deadlines move after they are first published, and can a tracker see the move from the structured data? This repo pulls every proposed and final rule from the Labor Department (including OSHA, WHD, EBSA, ETA, MSHA, and OFCCP), the EEOC, and the NLRB from the Federal Register API for 2018-01-01 to 2026-12-19, links each extension or reopening notice back to the proposal it changes, and reports how often the first deadline turned out to be wrong.

## Why this matters for Regbase

[Regbase](https://regbase.com) (YC Spring 2026, New York City) is an AI research platform that helps legal teams track regulatory changes, draft bills, consultations, and compliance requirements across countries and hard-to-find government sources. Employment lawyers are one of the groups it serves ([YC profile](https://www.ycombinator.com/companies/regbase)). A comment deadline is one of the most action-relevant dates in a regulatory feed, so the question here is how much a single stored deadline can be trusted for US labor rules.

## Headline results

- Of 181 original labor-agency proposals with a Regulation Identifier Number (RIN), **55 (30.4%) later had their comment period extended or reopened**. Leaving out 2025, when 28 of the 29 moved proposals came from one July 1, 2025 batch of OSHA, MSHA, and OFCCP deregulatory proposals, the rate is 20.8%.
- The median move added **60 days** to the deadline.
- 19.2% of extension notices came out within 7 days of the deadline in force or after it (7.7% after it), so a weekly check can miss them.
- For 46 of 214 original proposals (21.5%) the API's structured `comments_close_on` field is empty. The free-text DATES paragraph still names the deadline for 20 of them, and `src/deadline.py` recovers it. 17 of the proposals that later moved had an empty structured deadline.
- Final rules had a median of 31 days between publication and the effective date, and 45.5% took effect within 30 days. 9 later notices delayed an effective date.
- As of the data cutoff, 4 labor-agency comment windows are open (`results/open_windows.csv`).

Extension and reopening notices matched back to a proposal by RIN: 78 of 92 (84.8%). Per-year rates are in `results/by_year.csv`.

## What I built

- `src/fetch.py` pulls proposed and final rules per agency and year from the [Federal Register API](https://www.federalregister.gov/developers/documentation/api/v1) (no key) into `data/raw/`.
- `src/fetch_dates.py` caches the free-text DATES paragraph for proposals whose structured deadline is empty.
- `src/deadline.py` pulls a comment deadline out of DATES text and skips withdrawals, hearing notices, and bare dates.
- `src/analyze.py` separates original proposals from follow-up notices, matches each extension or reopening to the latest earlier proposal with the same RIN, tracks the deadline in force, and writes `results/results.json`, `results/followups.csv`, `results/by_year.csv`, and `results/open_windows.csv`.
- `src/render_readme.py` fills this README from `results/results.json`, and `tests/test_readme_numbers.py` fails if they ever differ.

## How to run

```
python3 -m venv .venv && .venv/bin/pip install pytest
.venv/bin/python src/fetch.py          # network, about 30 requests
.venv/bin/python src/fetch_dates.py    # network, about 80 requests
.venv/bin/python src/analyze.py
.venv/bin/python src/render_readme.py
.venv/bin/python -m pytest -q tests
```

The raw pulls are committed, so the last three steps run offline.

## Limits

- Federal rules only. State and city labor rules (for example New York State and New York City) are not covered.
- Matching uses RINs. 92 notices were found by keyword, and the ones without a RIN or with no earlier proposal in the window are left unmatched.
- "Original proposal" is a keyword rule on the action and title text, so a few notices (hearings, corrections, withdrawals) are filtered out by pattern, not by hand.
- 4 follow-up notices carry a structured deadline that is not later than the one before it. They are kept in `followups.csv` and left out of the median.
- 26 original proposals still have no deadline after the text fill, mostly because their DATES paragraph is empty in the API.

Data is from the Federal Register, a US government work. Code is MIT licensed.

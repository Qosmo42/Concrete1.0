# product-funnel-cohorts

**Problem:** a signup number tells you nothing about where users actually fall out of a product. This turns a raw event log into a four-step funnel, a weekly cohort retention matrix and time-to-activation percentiles, from SQL you can read and re-run.

![Funnel and cohort report](docs/report.png)

That is the real output of `python report.py` on the 8,017-event demo log in `data/events.csv`.

## What it does

- Loads any CSV event log with four columns (`user_id`, `event`, `ts`, `channel`) into SQLite.
- Runs five queries from `sql/` and renders one HTML page: funnel with step-to-step conversion, the same funnel split by acquisition channel, a weekly retention heatmap by signup cohort, and activation time as percentiles plus buckets.
- Prints a short text summary and writes `summary.json` so the numbers can be diffed or checked in CI.

```bash
python generate_data.py      # rebuild the demo log (fixed seed, same bytes every time)
python report.py             # writes report.html and summary.json
python -m unittest discover -s tests    # 14 tests, standard library only
```

Python 3.10 or newer. No dependencies: `sqlite3`, `csv` and `html` are in the standard library.

## What the demo data shows

| step | users | of signups | of the step before |
| --- | --- | --- | --- |
| Signed up | 3,000 | 100% | - |
| Created a workspace | 2,068 | 68.9% | 68.9% |
| Ran a first report | 1,102 | 36.7% | 53.3% |
| Subscribed | 333 | 11.1% | 30.2% |

Activation is 36.7%, paid conversion 11.1%, median time to activate 35.6 hours.

The split by channel is where the useful difference sits: referral users activate at 66.2%, organic 39.8%, social 26.1%, paid search 23.6%. Paid search is 31% of signups but 14% of the paying users; referral is 15% of signups and 42% of them. Week-1 retention runs 24% to 37% across cohorts and falls to 11% to 21% by week 4.

## The queries

| file | question it answers |
| --- | --- |
| `sql/funnel.sql` | How many users reach each step, and what share of the previous step survives |
| `sql/funnel_by_channel.sql` | The same funnel per acquisition channel, against that channel's own signups |
| `sql/retention.sql` | For each signup week, the share of that cohort active in week N |
| `sql/activation_time.sql` | Hours from signup to first report, at p50 / p75 / p90 |
| `sql/activation_buckets.sql` | The same elapsed time in buckets, so the shape is visible |

Percentiles are computed by rank rather than with a percentile function, because SQLite has none and the query has to run anywhere: `ROW_NUMBER()` over the elapsed hours, then the row at `round(p * n)`. Each query is a single statement with named parameters where a date is needed, so they drop into a notebook or a warehouse with minor dialect changes.

## Definitions

- **Activation** means the user reached `report_run`, not `signed_up`. The step is the product's first real value moment.
- **Retention** counts any event in a week, including the signup week, which is why every cohort reads 100% in W0. Counting only a specific "active" event would be stricter and is a one-line change in `sql/retention.sql`.
- **Cohort week 0** is the week beginning 2026-10-05, the first Monday in the demo data. `--start-date` moves it.

## What this does not cover

- **The data is synthetic.** `generate_data.py` builds the funnel probabilities and the channel differences on purpose, so the gap between referral and paid search is a property of the generator, not a finding about a real product. The point of the repo is the query and report layer; swap in a real export and the same queries answer the same questions.
- No statistical test on any difference. With cohorts this small, a two-point gap between channels is noise, and nothing here says otherwise.
- Session-level or revenue detail, funnels with branching steps, and warehouse-scale SQL are all out of scope. Five queries over one table is the whole tool.
- Retention is a weekly any-event measure. It cannot tell a user who ran ten reports from one who logged in once.

## Layout

```
generate_data.py   synthetic event log, fixed seed
report.py          loads the CSV into SQLite, runs sql/, renders report.html
sql/               the five queries, commented
data/events.csv    8,017 events for 3,000 users over 8 weeks
tests/             14 tests: query results on a hand-built log, generator determinism, rendering
docs/report.png    the screenshot above
```

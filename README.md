# West Texas Mineral Production Analytics

A SQL Server warehouse, a data-quality pipeline and a Power BI semantic model
and report, built on the Railroad Commission of Texas's public production
records for the 19 West Texas counties where the Permanent
University Fund's lands lie.

> **Scope, stated once and meant everywhere:** this is production *in the
> counties where PUF lands lie*, not production from PUF leases. The RRC data
> covers every lease in a county and does not say which leases sit on
> University Lands.

<!-- This file is generated: edit docs/README.template.md, then run
     scripts/render_readme.py. Every figure comes from output/metrics.json. -->

## Why this subject

The Permanent University Fund is one of the largest university endowments in
the United States and, in University Lands' words, "benefits more than 20
educational and health institutions across The University of Texas System and
Texas A&M University System." Its 2.1 million acres in 19 West Texas counties
earn revenue from oil and gas leases, surface leases, water and renewable
energy.

The oil and gas production in those counties is reported to the Railroad
Commission every month and published for anyone to download. It is a real,
large, slightly untidy public dataset, which makes it a good subject for doing
business intelligence properly: land the data faithfully, prove what is wrong
with it before trusting it, model it so other people can answer their own
questions, and put the data-quality story in the report itself rather than in
a footnote.

## At a glance

| | |
|---|---|
| Source | RRC Production Data Query dump, `PDQ_DSV.zip` (3,734,056,883 bytes), RRC extract of 2026-11-14 |
| Counties | 19, holding 2,104,773 PUF acres per University Lands' county map |
| Period | 1993-01 to 2026-09 (33.75 years) |
| Rows landed | 12,096,600 county-lease-month rows (of 77,440,913 statewide), 12,013,982 of them in the 19 counties; the rest are neighboring-county rows of leases that cross a county line. Plus 12,182,099 lease-month totals |
| Fact rows | 21,256,956, of which 21,094,598 in PUF counties (the model's scope) |
| Leases and operators | 57,576 leases and gas wells, 3,854 operators with PUF-county production |
| Data quality | 9 rules; 11 assertion tests on every build |
| Reconciliation | county-split volumes agree with RRC's lease totals on 12,097,261 of 12,097,266 lease-months |
| Semantic model | 14 tables, 54 measures, Import mode, Power Query (M), stored as TMDL |
| Report | 3 Power BI pages: production overview, operator statement (drill-through), data quality |
| Validation | 9 of 9 model totals match the same totals computed in SQL |
| Build | an empty database to a tested warehouse in 58.6 minutes (run 1, commit `e046bbca63fc3810c3ddf835eee520882dc25df6`) |

## Architecture

```mermaid
flowchart LR
    A["RRC PDQ dump<br/>PDQ_DSV.zip"] -->|"stream and filter<br/>filter_dump.py"| B["data/filtered"]
    B -->|BULK INSERT| C[("raw<br/>text, as published")]
    C --> D[("stg<br/>typed, keyed")]
    D --> E(["dq<br/>data-quality rules"])
    E --> F[("dw<br/>star schema")]
    F -->|"Power Query (M)"| G["Power BI semantic model<br/>TMDL, 54 measures"]
    G --> H["Report: overview,<br/>operator statement,<br/>data quality"]
```

* **raw** mirrors the dump exactly: every column text, plus the line number of
  the source row in the original file, so any warehouse row can be traced back
  to the line it came from.
* **stg** types and keys the rows. Nothing is dropped here.
* **dq** holds the rules, a result row per rule per run, every rejected row
  with its raw payload as JSON, and every flag. Nothing is removed silently.
* **dw** is the star schema: `dim_date` (Texas state fiscal year, September to
  August), `dim_county`, `dim_operator`, `dim_lease`, `dim_product`,
  `fact_production_monthly` and `fact_completeness_monthly`, plus small views
  the model reads for its data-quality page.

## The grain

`dw.fact_production_monthly`: **one row per lease per county per product per
month.** The RRC splits a lease's production across the counties its wells are
in, and county is this project's scope, so county belongs in the grain. A lease
is identified by oil/gas code, district and lease number together; the lease
number alone repeats across districts and between oil leases and gas wells.

## Data quality

| Rule | What it checks | Action | Checked | Failed | % |
|---|---|---|---:|---:|---:|
| DQ01 | Malformed record or key | reject | 12,096,600 | 0 | 0.000 |
| DQ02 | Duplicate lease-county-month | reject | 12,096,600 | 0 | 0.000 |
| DQ03 | Negative volume | reject | 24,193,200 | 0 | 0.000 |
| DQ04 | Operator name variants | canonicalize | 4,339 | 0 | 0.000 |
| DQ05 | Unresolvable county or district | reject | 12,096,600 | 0 | 0.000 |
| DQ06 | Month gap or unfiled report | flag | 12,014,101 | 1,385,641 | 11.533 |
| DQ07 | Implausible spike | flag | 13,644,350 | 58,774 | 0.431 |
| DQ08 | County split does not reconcile | flag | 12,097,266 | 5 | 0.000 |
| DQ09 | Lease not on regulatory register | flag | 61,665 | 0 | 0.000 |

What the rules found:

* **The dump is structurally clean.** DQ01, DQ02, DQ03 and DQ05 checked
  12,096,600 rows and found nothing: no malformed
  lines, unparseable keys, duplicates, negative volumes or unresolvable codes.
  They stay in the build so a future dump that breaks them is caught.
* **Operator names are consistent.** Every operator number carries exactly one
  spelling, identical to the RRC P-5 register (0
  variants to collapse).
* **Not every scheduled report is filed.** Of
  11,900,360 expected lease-months
  in PUF counties, 88.63% have a filed
  report; 1,341,914 are marked not filed and
  11,165 have no row at all. A missing report is
  never filled and never treated as zero.
* **The county split reconciles.** Where a lease-month appears in both RRC
  tables, the county-split volumes equal the lease totals exactly. The
  263,426 lease-months that
  appear in only one table all carry zero volume;
  5 lease-months disagree.
* **Spikes are flagged, not deleted.** 58,774 monthly
  volumes are more than 10 times the median of the series' previous 12 filed
  reports. That count covers every county loaded, including neighbors kept so
  that leases crossing a county line stay whole; the report's data-quality card
  counts only those in the 19 PUF counties.
* **Recent months fill in late.** The newest production month has
  87.7% of a typical month's filed reports,
  so every "last 12 months" figure and the decline scoring stop at the latest
  complete month, 2026-07.

`output/dq-summary.xlsx` has the same results for people who would rather open
Excel than SQL.

## Semantic model

A Power BI Project (`powerbi/MineralProduction.pbip`) whose semantic model is
stored as TMDL text, so it is reviewed and versioned like code. Import mode;
every table loads from the warehouse through a Power Query (M) partition. The
fact table imports PUF counties only. Relationships run one way, from
dimensions to facts; `Date` is marked as the date table.

| Folder | Measure | Definition |
|---|---|---|
| Volumes | BOE | Barrels of oil equivalent: liquids in barrels plus gas at 6 MCF = 1 BOE. |
| Volumes | Casinghead Gas (MCF) | Gas produced with oil from oil leases (casinghead gas), in MCF. |
| Volumes | Condensate (BBL) | Condensate produced from gas wells, in barrels. |
| Volumes | Gas (MCF) | Gas well gas plus casinghead gas, in MCF. |
| Volumes | Gas Well Gas (MCF) | Gas produced from gas wells, in MCF (thousand cubic feet). |
| Volumes | Liquids (BBL) | Oil plus condensate, in barrels. |
| Volumes | Oil (BBL) | Oil produced, in barrels. |
| Trend | BOE (Complete Months) | BOE, blank for months after the latest complete month. For trend charts: the newest months are still filling in as late reports arrive and would otherwise read as a production drop. |
| Trend | BOE Last 12 Months | BOE over the 12 months ending with the latest complete month (see Data Currency). Ignores date filters. |
| Trend | BOE Last 12M vs Prior % | Change from the prior 12 months to the last 12 months, in BOE. |
| Trend | BOE MoM % | Month-over-month change in BOE. Blank when either month has no production. |
| Trend | BOE Prior 12 Months | BOE over the 12 months before the last 12 months. |
| Trend | BOE Prior Month | BOE in the month before the one in context. |
| Trend | BOE Prior Year | BOE in the same period one year earlier. |
| Trend | BOE Rolling 12M | BOE over the 12 months ending with the month in context (or with the newest data month, if the context runs past it). |
| Trend | BOE YoY % | Year-over-year change in BOE for the period in context. |
| Operators | Active Operators | Operators with any production in the current filter context. |
| Operators | Operator HHI | Herfindahl-Hirschman index of operator concentration: the sum of squared BOE shares times 10,000. 10,000 = one operator; under 1,500 is commonly read as unconcentrated. |
| Operators | Operator Rank | Rank of the operator by BOE among all operators, 1 = largest, in the current filter context. |
| Operators | Operator Share (Last 12M) | The operator's share of BOE over the last 12 complete months. |
| Operators | Operator Share of BOE | The operator's share of all BOE in the current filter context (other operators included). |
| Operators | Selected Operator | The operator in context, for page headers: its name and RRC number, or a prompt to drill through when no single operator is selected. |
| Operators | Top 5 Operator Share | Share of BOE produced by the five largest operators in the current filter context. |
| Operators | Top 5 Operator Share (Last 12M) | Share of BOE over the last 12 complete months produced by the five largest operators over that period. |
| Leases | Active Leases | Leases and gas wells with any production in the current filter context. |
| Leases | BOE 3M Avg | Average monthly BOE over the three months ending with the month in context, capped at the latest complete month. |
| Leases | BOE 3M Avg Year Earlier | The same three-month average, twelve months earlier. |
| Leases | Decline % | Decline: the three-month average BOE against the same average a year earlier, minus 1 (negative = declining). Only scored when the year-earlier average is at least 300 BOE a month, about 10 BOE a day; below that a percentage is noise. Same definition as dw.lease_decline. |
| Leases | Decline vs Peers | A producing lease's decline minus its peer median, in percentage points. Negative = declining faster than peers. |
| Leases | Is Producing Scored Lease | TRUE when exactly one scored lease is in context and it is still producing (recent average above zero). Leases that stopped producing are counted separately; a shut-in is not a decline. |
| Leases | Leases Declining Faster Than Peers | Producing scored leases declining faster than the median of their peers. |
| Leases | Leases Scored | Leases scored for decline in the current filter context. |
| Leases | Leases Stopped Producing | Scored leases whose recent average is zero: they stopped producing between the two periods. |
| Leases | Peer Median % | Peer median decline for a single scored lease that is still producing. |
| Leases | Recent Avg Monthly BOE | Average monthly BOE over the latest three complete months, for the scored leases in context. |
| Leases | Scored Decline % | Decline of a single scored lease that is still producing. |
| Data Quality | Expected Lease-Months | Lease-county months expected to report: months between a series' first and last report (DQ06). |
| Data Quality | Filing Progress (Newest Month) | Filed lease reports in the newest production month as a share of the median monthly count over the previous 12 months. Below 100% means late reports are still arriving. Respects county filters. |
| Data Quality | Filing Ratio (Month) | Filed reports in the month as a share of the median of the previous 12 months, PUF counties together. |
| Data Quality | Gap Lease-Months | Expected lease-county months with no source row at all. |
| Data Quality | Lease-Months Differing | Lease-months whose county-split volumes disagree with RRC's lease total. |
| Data Quality | Reconciliation Agreement % | Lease-months whose county-split volumes agree with RRC's lease total, as a share of those checked. |
| Data Quality | Reported Lease-Months | Expected lease-county months with a filed production report. |
| Data Quality | Reporting Completeness % | Share of expected lease-county months that have a filed report. Depends on date and county filters only. |
| Data Quality | Rule Failures | Rows that failed a data-quality rule, across the rules in the current filter context. |
| Data Quality | Spike-Flagged Rows | Production rows flagged by DQ07 as implausible spikes (volumes kept). |
| Data Quality | Unfiled Lease-Months | Expected lease-county months whose production report is marked not filed. |
| Data Quality | Unfiled Rows With Volume | Rows that carry volume although RRC marks the production report as not filed. |
| Value Proxy | Gas Price Value | Selected reference gas price, $3.00 per MCF when nothing is selected. |
| Value Proxy | Gross Value Proxy ($) | Proxy, not royalty revenue: liquids times the reference oil price plus gas times the reference gas price, both chosen with the price parameters. Ignores royalty rates, the share of each lease that is PUF land, NGLs, price differentials and taxes. |
| Value Proxy | Oil Price Value | Selected reference oil price, $65 a barrel when nothing is selected. |
| Data Currency | Data Through | One-line statement of data currency for page footers. |
| Data Currency | Latest Complete Month | Newest month whose filed lease reports reach 99% of the median of the previous 12 months. "Last 12 months" and decline measures stop here so late filings do not read as a drop. |
| Data Currency | Latest Data Month | Newest production month in the RRC data. |

After a refresh, the model's own totals were read back from the running model
and compared with the same totals computed in SQL
(`output/powerbi-validation.json`).

## The report

Three pages, built as a Power BI report definition (PBIR) and validated against
Microsoft's published schemas.

**Production overview.** Where is production going, by county and over time?
Which operators account for it, and is concentration changing? Which leases are
declining faster than their peers? A data-currency line and a filing-progress
card sit on the page itself.

![Production overview](screenshots/overview.png)

**Operator statement.** Right-click any operator and drill through: its
production by county, lease and month, with oil, condensate, gas well gas,
casinghead gas and BOE as columns, a monthly trend, and its share of PUF-county
production.

![Operator statement](screenshots/operator-statement.png)

**Data quality.** What each rule checked and found, the share of expected
reports actually filed by year, how the newest months fill in, and the
reconciliation of the county split against RRC's lease totals by year.

![Data quality](screenshots/data-quality.png)

## Rebuild from zero

Prerequisites: Windows, SQL Server (Developer edition is free), Power BI
Desktop, Python 3.13. `scripts/setup/install-stack.ps1` installs the stack in
one elevated run.

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install pyodbc pandas openpyxl
.venv\Scripts\python.exe scripts\build_warehouse.py --from-zero
```

That one command filters the dump (if `data/filtered/` is missing), creates the
database, loads it, runs the 9 rules, builds the star
schema, runs the 11 tests and writes `output/`. Then open
`powerbi/MineralProduction.pbip` in Power BI Desktop and refresh
(`docs/POWERBI-STEPS.md`).

The dump itself is not in the repository (it is 3.7 GB and RRC replaces it
monthly). `docs/PROVENANCE.md` records the exact file, size and SHA-256.

## Provenance

[`docs/PROVENANCE.md`](docs/PROVENANCE.md): where the county list, the data and
the layout documentation came from, when, and how to check a rebuild used the
same bytes. [`docs/DATA-DICTIONARY.md`](docs/DATA-DICTIONARY.md) describes every
warehouse table and column.

## Limitations

* **County scope, not lease ownership.** See the note at the top. Lease names
  beginning with "University" are often University Lands leases, but names are
  not evidence of ownership and this project does not use them.
* **The county split is RRC's estimate**, by the PDQ manual's own description.
  County figures inherit it.
* **The gross value proxy is not royalty revenue.** It multiplies volumes by a
  reference price you choose and ignores royalty rates, PUF share, NGLs, price
  differentials and taxes.
* **DQ07 runs in pandas, not T-SQL**, because T-SQL has no windowed median.
* **Refreshing the model is a manual step.** Power BI Desktop has no
  command-line refresh; see `docs/POWERBI-STEPS.md`.
* **Data as of the RRC extract of 2026-11-14.**

## Repository layout

```
config/              the county scope (from University Lands)
sql/                 numbered, idempotent build scripts
tests/               assertions that must return zero rows
scripts/             ingest, build runner, DQ07, outputs, model and report tools
powerbi/             the Power BI project: semantic model (TMDL) and report (PBIR)
output/              generated: metrics, DQ summary, validation results
screenshots/         the three report pages
docs/                provenance, data dictionary, Power BI steps
```

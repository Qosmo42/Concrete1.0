# West Texas Mineral Production Analytics

A SQL Server warehouse, a data-quality pipeline and a Power BI semantic model
and report, built on the Railroad Commission of Texas's public production
records for the {{scope.county_count}} West Texas counties where the Permanent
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
| Source | RRC Production Data Query dump, `{{source.file}}` ({{source.bytes|,}} bytes), RRC extract of {{source.rrc_extract_date}} |
| Counties | {{scope.county_count}}, holding {{scope.puf_acres|,}} PUF acres per University Lands' county map |
| Period | {{scope.first_month}} to {{scope.last_month}} ({{scope.span_years}} years) |
| Rows landed | {{rows.county_lease_rows_landed|,}} county-lease-month rows (of {{rows.county_lease_rows_in_dump|,}} statewide), {{rows.county_lease_rows_in_puf_counties|,}} of them in the 19 counties; the rest are neighboring-county rows of leases that cross a county line. Plus {{rows.lease_total_rows_landed|,}} lease-month totals |
| Fact rows | {{rows.fact_rows|,}}, of which {{rows.fact_rows_puf_counties|,}} in PUF counties (the model's scope) |
| Leases and operators | {{entities.leases_with_puf_production|,}} leases and gas wells, {{entities.operators_with_puf_production|,}} operators with PUF-county production |
| Data quality | {{data_quality.rule_count}} rules; {{data_quality.tests}} assertion tests on every build |
| Reconciliation | county-split volumes agree with RRC's lease totals on {{data_quality.reconciliation.volumes_agree|,}} of {{data_quality.reconciliation.lease_months_checked|,}} lease-months |
| Semantic model | {{model.tables}} tables, {{model.measures}} measures, Import mode, Power Query (M), stored as TMDL |
| Report | {{report_pages}} Power BI pages: production overview, operator statement (drill-through), data quality |
| Validation | {{powerbi_validation.checks_matching}} of {{powerbi_validation.measures_checked}} model totals match the same totals computed in SQL |
| Build | an empty database to a tested warehouse in {{build.minutes}} minutes (run {{build.run_id}}, commit `{{build.git_commit}}`) |

## Architecture

```mermaid
flowchart LR
    A["RRC PDQ dump<br/>PDQ_DSV.zip"] -->|"stream and filter<br/>filter_dump.py"| B["data/filtered"]
    B -->|BULK INSERT| C[("raw<br/>text, as published")]
    C --> D[("stg<br/>typed, keyed")]
    D --> E(["dq<br/>data-quality rules"])
    E --> F[("dw<br/>star schema")]
    F -->|"Power Query (M)"| G["Power BI semantic model<br/>TMDL, {{model.measures}} measures"]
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

{{DQ_TABLE}}

What the rules found:

* **The dump is structurally clean.** DQ01, DQ02, DQ03 and DQ05 checked
  {{rows.county_lease_rows_landed|,}} rows and found nothing: no malformed
  lines, unparseable keys, duplicates, negative volumes or unresolvable codes.
  They stay in the build so a future dump that breaks them is caught.
* **Operator names are consistent.** Every operator number carries exactly one
  spelling, identical to the RRC P-5 register ({{entities.operator_variants_collapsed}}
  variants to collapse).
* **Not every scheduled report is filed.** Of
  {{data_quality.completeness_puf.expected_lease_months|,}} expected lease-months
  in PUF counties, {{data_quality.completeness_puf.pct_filed}}% have a filed
  report; {{data_quality.completeness_puf.unfiled|,}} are marked not filed and
  {{data_quality.completeness_puf.gap|,}} have no row at all. A missing report is
  never filled and never treated as zero.
* **The county split reconciles.** Where a lease-month appears in both RRC
  tables, the county-split volumes equal the lease totals exactly. The
  {{data_quality.reconciliation.one_table_only_zero_volume|,}} lease-months that
  appear in only one table all carry zero volume;
  {{data_quality.reconciliation.volumes_differ|,}} lease-months disagree.
* **Spikes are flagged, not deleted.** {{data_quality.spike_flags|,}} monthly
  volumes are more than 10 times the median of the series' previous 12 filed
  reports. That count covers every county loaded, including neighbors kept so
  that leases crossing a county line stay whole; the report's data-quality card
  counts only those in the 19 PUF counties.
* **Recent months fill in late.** The newest production month has
  {{data_quality.newest_month_filing_ratio|.1%}} of a typical month's filed reports,
  so every "last 12 months" figure and the decline scoring stop at the latest
  complete month, {{data_quality.latest_complete_month}}.

`output/dq-summary.xlsx` has the same results for people who would rather open
Excel than SQL.

## Semantic model

A Power BI Project (`powerbi/MineralProduction.pbip`) whose semantic model is
stored as TMDL text, so it is reviewed and versioned like code. Import mode;
every table loads from the warehouse through a Power Query (M) partition. The
fact table imports PUF counties only. Relationships run one way, from
dimensions to facts; `Date` is marked as the date table.

{{MEASURE_TABLE}}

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
database, loads it, runs the {{data_quality.rule_count}} rules, builds the star
schema, runs the {{data_quality.tests}} tests and writes `output/`. Then open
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
* **Data as of the RRC extract of {{source.rrc_extract_date}}.**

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

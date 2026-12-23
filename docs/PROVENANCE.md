# Provenance

Where every input to this project came from, when it was taken, and how to
check that a rebuild used the same bytes. All sources are public.

## 1. Which counties, and on whose authority

**Source of record:** University Lands, "About University Lands",
https://universitylands.utsystem.edu/Home/AboutUs (page title "University
Lands - About Us"), accessed 2026-12-17.

The page states: "The PUF Lands comprise 2.1 million acres in nineteen counties
in West Texas." Its county map (an HTML image map) names the nineteen counties
and, on hover, the PUF acreage in each. Those values were read from the page's
own markup and are stored in `config/puf_counties.csv`:

| County (as on the page) | RRC county name | PUF acres |
|---|---|---:|
| El Paso | EL PASO | 11,745 |
| Hudspeth | HUDSPETH | 493,405 |
| Culberson | CULBERSON | 46,421 |
| Loving | LOVING | 25,881 |
| Ward | WARD | 81,047 |
| Winkler | WINKLER | 49,036 |
| Andrews | ANDREWS | 293,029 |
| Gains | GAINES | 2,805 |
| Dawson | DAWSON | 163 |
| Martin | MARTIN | 16,687 |
| Ector | ECTOR | 6,317 |
| Crane | CRANE | 65,244 |
| Pecos | PECOS | 190,863 |
| Upton | UPTON | 86,429 |
| Reagan | REAGAN | 218,105 |
| Irion | IRION | 25,353 |
| Terrell | TERRELL | 61,885 |
| Crockett | CROCKETT | 368,523 |
| Schleicher | SCHLEICHER | 61,835 |

**Cross-check:** the nineteen acreages sum to 2,104,773 acres, which matches the
page's "2.1 million acres".

**One spelling difference:** the page spells Gaines County as "Gains". The
mapping to the Railroad Commission's name (GAINES) is explicit in
`config/puf_counties.csv`, and the ingest script stops if any of the nineteen
names fails to resolve to an RRC county number.

**What this list does and does not mean:** it identifies the counties in which
PUF lands lie. It does not identify which leases sit on PUF land. Every figure
in this project is production in those counties, not PUF lease production.

## 2. Production data

**Publisher:** Railroad Commission of Texas (RRC), Oil and Gas Division.

**Data set:** Production Data Query (PDQ) Dump, listed on the RRC page "Data Sets
Available for Download",
https://www.rrc.texas.gov/resource-center/research/data-sets-available-for-download/
(accessed 2026-12-17). Listed format: CSV (in fact `}`-delimited text, per the
manual). Listed refresh: last Saturday of each month.

**Download:** the page's "CSV Format" link opens an RRC GoAnywhere file share,
https://mft.rrc.texas.gov/link/1f5ddb8d-329a-4459-b7f8-177b4f5ee60d, which held
one file:

| File | Size (bytes) | Share's "last modified" | Downloaded |
|---|---:|---|---|
| `PDQ_DSV.zip` | 3,734,056,883 | 11/27/26 6:01:24 AM | 2026-12-17 |

The SHA-256 of the zip is recorded by the ingest script in
`output/ingest-manifest.json` (`source_zip_sha256`), together with the size and
internal timestamp of every member file.

**Data currency, from the dump itself** (`GP_DATE_RANGE_CYCLE`): oldest
production month 1993-01, newest production month 2026-09, newest schedule
month 2026-12, oil and gas extract date 14-NOV-26.

**Why the dump and not the web query:** the dump exists for bulk use. Automated
retrieval against the RRC's interactive query pages degrades a public system;
this project made no requests to them.

## 3. Layout documentation

**PDQ Dump User Manual**, https://rrc.texas.gov/media/50ypu2cg/pdq-dump-user-manual.pdf,
downloaded 2026-12-17, 43 pages,
SHA-256 `a24a6b5e5daf9863b82b579924b485de573b94e0d2da439695b72e8b04fbf4d2`.

Facts from the manual that this project depends on:

* Files are delimited with `}`, have a header row, and use no quoting.
* A lease is identified by `OIL_GAS_CODE` + `DISTRICT_NO` + `LEASE_NO`. Lease
  numbers are unique only within a district, and oil and gas leases are
  numbered separately.
* `DISTRICT_NO` is stored as 01 to 14 and maps to the RRC district labels
  (for example 08 = 7B, 09 = 7C, 10 = 08, 11 = 8A).
* Four products are reported: oil (BBL), condensate (BBL), gas well gas (MCF)
  and casinghead gas (MCF).
* `OG_COUNTY_LEASE_CYCLE` splits each lease's production by county. The manual
  describes this split as "an estimate only based on allowables and
  potentials". County-level figures in this project inherit that estimate.
* `PROD_REPORT_FILED_FLAG` "indicates whether the production report was filed
  or not".

## 4. What was filtered, and why

The uncompressed dump is 36.4 GB (36,449,592,808 bytes, the sum of the
members' sizes in the zip directory). Nothing was extracted to disk; the ingest
script (`scripts/ingest/filter_dump.py`) streams each member out of the zip and
writes in-scope lines verbatim to `data/filtered/`:

* `OG_COUNTY_LEASE_CYCLE`: every county row of a lease that reports in at least
  one of the nineteen counties. A lease that crosses a county line keeps its
  rows for the neighboring county too, so its county split can be reconciled
  against the lease total. Those rows are marked out of scope
  (`dw.dim_county.is_puf_county = 0`) and never counted in the PUF-county
  figures.
* `OG_LEASE_CYCLE`: rows for every lease that appears in the rows above, so the
  county split can be reconciled against lease totals.
* Reference tables copied whole: `GP_COUNTY`, `GP_DISTRICT`,
  `GP_DATE_RANGE_CYCLE`, `OG_OPERATOR_DW`, `OG_REGULATORY_LEASE_DW`.

Row counts before and after filtering are in `output/ingest-manifest.json`.

## 5. Software

| Component | Version | Source |
|---|---|---|
| SQL Server 2025 Enterprise Developer | 17.0.1000.7 | Microsoft SQL Server downloads page (the SQL Server 2022 Developer bootstrapper has been retired) |
| Power BI Desktop | 2.161.851.0 (December 2026) | download.microsoft.com, `PBIDesktopSetup_x64.exe` |
| Python | 3.13.7, with pyodbc, pandas, openpyxl | python.org, PyPI |

All Microsoft installers were checked before running: Authenticode signature
valid, signer Microsoft Corporation. `PBIDesktopSetup_x64.exe` SHA-256
`fdbf92ecb4834a43a1359cea5b7da91ab6ebe677d21f002d4ab5627c01938e8a`.

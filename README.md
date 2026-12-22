# Chinook Digital Store Performance Analysis

Where does a digital music and video store actually make its money, and where is it leaving money on the table? This repo answers that with SQL against the Chinook store database, and keeps the queries, the results and the write-up in one place.

## The problem

The store keeps its entire business in one relational database: artists, albums, tracks, playlists, customers, employees, invoices and invoice lines. Nobody can answer the obvious commercial questions from the raw tables:

- Which markets carry the revenue, and how concentrated is it?
- Which parts of the catalogue earn, and how much of it has never sold at all?
- Who are the best customers, and what does a typical customer look like?
- How is the customer base split across the support team?

This analysis answers those four questions from the database itself, so the numbers can be re-run and checked rather than taken on trust.

## The data

`data/chinook.sqlite` is the Chinook sample database: 11 tables, 3,503 tracks across 25 genres, 347 albums by 204 artists, 18 playlists, 59 customers, 8 employees, and 412 invoices from 2009-01-01 to 2013-12-22 totalling $2,328.60.

The schema is a clean relational model with two fact tables at the centre:

- `Invoice` (one row per order: customer, date, billing country/city, total)
- `InvoiceLine` (one row per track sold on an invoice: track, quantity, unit price)

Everything else hangs off them: `Track` → `Album` → `Artist`, plus `Genre` and `MediaType`; `Playlist` ↔ `PlaylistTrack` ↔ `Track`; `Customer` → `Employee` for the support rep who owns the account.

## The method

The analysis is organised into four themes, one SQL file each. Every query is an aggregate or a join that starts from the fact tables and walks back to the dimension it needs, so each result answers a business question rather than dumping rows.

| Theme | File | Questions it answers |
| --- | --- | --- |
| Sales and billing | `sql/01_sales_and_billing.sql` | Revenue by country and state, revenue by month, units and revenue by price point, store totals, invoice value bands |
| Catalogue and content | `sql/02_catalogue_and_content.sql` | Catalogue size, average track length and size, revenue by genre / artist / media type, unsold catalogue, playlist sizes |
| Customers | `sql/03_customers.sql` | Top customers by spend, customer base by country, invoices per customer, spend baselines, customers with no invoices |
| Employees and support | `sql/04_employees_and_support.sql` | Customers per support rep, revenue per rep, the employee directory, headcount |

Each query is commented with the question it answers and why that question matters. `scripts/run_queries.py` runs all of them and writes one CSV per query into `results/`, so every figure below can be reproduced.

## Key results

**Store totals**

| Metric | Value |
| --- | --- |
| Total revenue | $2,328.60 |
| Invoices | 412 |
| Units sold | 2,240 |
| Average units per invoice | ~5 |

**Price points.** The catalogue sells at two prices, and the cheaper one carries the business:

| Price | Units sold | Revenue | Share of revenue |
| --- | --- | --- | --- |
| $0.99 music tracks | 2,129 | $2,107.71 | 90.5% |
| $1.99 TV episodes | 111 | $220.89 | 9.5% |

**Markets.** The USA leads with 22.5% of total revenue:

| Country | Invoices | Total sales |
| --- | --- | --- |
| USA | 91 | $523.06 |
| Canada | 56 | $303.96 |
| France | 35 | $195.10 |
| Brazil | 35 | $190.10 |
| Germany | 28 | $156.48 |

Inside the USA, California alone bills $115.86.

**Genre.** Rock leads by a wide margin: Rock $826.65, Latin $382.14, Metal $261.36, Alternative & Punk $241.56, TV Shows $93.53.

**Artists.** Iron Maiden $138.60, U2 $105.93, Metallica $90.09, Led Zeppelin $86.13, Lost (TV Series) $81.59.

**Catalogue.**

| Metric | Value |
| --- | --- |
| Tracks | 3,503 |
| Albums | 347 |
| Artists with albums | 204 |
| Unique composers | 852 |
| Average track duration | 6.56 minutes |
| Average track size | 31.96 MB |
| Tracks that have never sold | 1,519 (43.4% of the catalogue) |

Playlists 1 and 8 each hold 3,290 tracks.

**Customers.** Helena Holý (Czech Republic) is the highest-spending customer at $49.62 across 7 invoices, an average of $7.09 per invoice. Behind her: Richard Cunningham $47.62 (avg $6.80), Luis Rojas $46.62 (avg $6.66), Ladislav Kovács $45.62 (avg $6.52).

**Team.** 8 employees, three of whom are sales support agents carrying the whole customer base:

| Support rep | Customers | Share |
| --- | --- | --- |
| Jane Peacock | 21 | 35.6% |
| Margaret Park | 20 | 33.9% |
| Steve Johnson | 18 | 30.5% |

**What it adds up to:** revenue is concentrated in a few markets and one genre, most of the catalogue has never sold, the customer base buys repeatedly but in small baskets, and support load is split almost evenly across three agents.

## Repo layout

```
.
├── README.md
├── data/
│   └── chinook.sqlite                          # the database, so anyone can run this
├── sql/
│   ├── 01_sales_and_billing.sql
│   ├── 02_catalogue_and_content.sql
│   ├── 03_customers.sql
│   └── 04_employees_and_support.sql
├── scripts/
│   └── run_queries.py                          # runs every query, writes results/ as CSV
├── results/                                    # generated CSVs, one per query
├── docs/
│   └── analysis.md                             # the full written analysis
└── reports/
    └── chinook-digital-store-performance-analysis.pdf   # the presentation deck
```

`reports/` holds the presentation deck, which is the summary of this work. `docs/analysis.md` is the full written analysis: the schema, the KPI table, the four themes and what each query found.

## How to run it

```bash
python3 scripts/run_queries.py
```

That reads `data/chinook.sqlite`, runs all 25 queries from `sql/` and rewrites `results/` with one CSV per query. Python 3.8 or newer, standard library only (`sqlite3`, `csv`, `pathlib`), so there is nothing to install and no `requirements.txt`.

To run a single query, open the `.sql` file in any SQLite client and run the statement you want, or:

```bash
sqlite3 data/chinook.sqlite < sql/01_sales_and_billing.sql
```

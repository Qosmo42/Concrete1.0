# E-Commerce Data Pipeline

A PostgreSQL warehouse for synthetic Indian e-commerce activity. Follow an order from its source file through validation and loading, then into sales, purchasing and operational metrics.

## From source files to sales reports

**How does a source record reach a report?**

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#0D1117","primaryColor":"#161B22","primaryTextColor":"#E6EDF3","primaryBorderColor":"#58A6FF","lineColor":"#58A6FF","secondaryColor":"#161B22","tertiaryColor":"#0D1117","edgeLabelBackground":"#161B22","signalColor":"#58A6FF","signalTextColor":"#E6EDF3","actorTextColor":"#E6EDF3","labelTextColor":"#E6EDF3"}}}%%
flowchart TD
    G[Seeded Indian e-commerce generator] --> F[CSV and newline-delimited JSON]
    F --> E[Extract in batches of 5,000]
    E --> V[Normalize fields and validate records]
    V -->|Valid rows| S[(Temporary staging table)]
    V -->|Invalid rows| Q[(rejected_records)]
    S -->|Merge by source ID| T[(Business tables)]
    T --> L[sales_lines and order_sales]
    L --> R[Monthly revenue CSV]
    Q --> A[Rejection summary CSV]
    P[(pipeline_logs)] --> H[Run history CSV]
```

The loader separates accepted rows from rejected payloads before merging each table. Reports read the committed warehouse, so a failed load cannot publish partially updated sales.

**What does one row represent in each part of the warehouse?**

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#0D1117","primaryColor":"#161B22","primaryTextColor":"#E6EDF3","primaryBorderColor":"#58A6FF","lineColor":"#58A6FF","secondaryColor":"#161B22","tertiaryColor":"#0D1117","edgeLabelBackground":"#161B22","signalColor":"#58A6FF","signalTextColor":"#E6EDF3","actorTextColor":"#E6EDF3","labelTextColor":"#E6EDF3"}}}%%
erDiagram
    customers ||--o{ orders : places
    orders ||--o{ order_items : contains
    products ||--o{ order_items : identifies
    categories ||--o{ products : classifies
    orders ||--o{ payments : funds
    orders ||--o{ shipments : fulfills
    pipeline_logs ||--o{ rejected_records : records
```

One order can have several lines, payment attempts and shipments. Sales use historical line prices and aggregate to one row per order before customer analysis. [Field definitions](docs/schema.md)

## Validation and quarantine

**Which input errors reject one record, and which abort the run?**

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#0D1117","primaryColor":"#161B22","primaryTextColor":"#E6EDF3","primaryBorderColor":"#58A6FF","lineColor":"#58A6FF","secondaryColor":"#161B22","tertiaryColor":"#0D1117","edgeLabelBackground":"#161B22","signalColor":"#58A6FF","signalTextColor":"#E6EDF3","actorTextColor":"#E6EDF3","labelTextColor":"#E6EDF3"}}}%%
flowchart TD
    A{File present and CSV structure readable?} -->|No| B[Abort load and roll back]
    A -->|Yes| C{Row parses and fields normalize?}
    C -->|No| Q[Quarantine payload and reason]
    C -->|Yes| D{Business rules and parent IDs valid?}
    D -->|No| Q
    D -->|Yes| E{ID already accepted in file?}
    E -->|Yes| Q
    E -->|No| F[Stage for merge]
```

The first valid occurrence of a source ID wins. A rejected row retains its source position and reason when the batch commits.

| Input field | Before | After validation |
|---|---|---|
| Category name | `"  office   supplies  "` | `Office Supplies` |
| Shipment delivery date | JSON `null` | SQL `NULL` for an undelivered shipment |
| Order date | `2025-02-30` | Quarantined with `ordered_on: invalid value` |
| Product price | `-1` | Quarantined with `price: invalid value` |

**How many rows passed validation in the latest successful run?**

<!-- quality:start -->
![Source row outcomes](docs/assets/charts/quality.svg)

The latest successful run accepted 502,701 rows and quarantined 6. Duplicate IDs accounted for 1 of the rejected rows.
<!-- quality:end -->

## Sales and customers

**When did completed orders generate the most merchandise revenue?**

<!-- revenue:start -->
![Completed-order merchandise revenue](docs/assets/charts/revenue.svg)

January 2025 led the synthetic dataset with INR 485,248,093.14 in completed-order sales.
<!-- revenue:end -->

Revenue uses quantity multiplied by the unit price at purchase, before tax, delivery charges and returns. One crore equals ten million INR.

<details>
<summary>Product demand and payment mix</summary>

**Which products sold the most units on completed orders?**

<!-- products:start -->
![Best-selling products by units](docs/assets/charts/products.svg)

Lamp 877 topped the unit ranking with 587 units sold.
<!-- products:end -->

**How were payment attempts distributed across methods?**

<!-- payments:start -->
![Payment attempts by method](docs/assets/charts/payments.svg)

UPI accounted for 20,171 of 100,000 attempts (20.2%), including all payment statuses.
<!-- payments:end -->

</details>

**How often did active customers buy within the same month?**

<!-- frequency:start -->
![Monthly buyers by purchase frequency](docs/assets/charts/frequency.svg)

Jan 2025 had the most repeat buyers in the displayed period. 1,807 customers placed at least two completed orders that month.
<!-- frequency:end -->

Each cell counts distinct buyers in one monthly frequency band. The heatmap shows up to twelve months ending with the latest completed sale.

## Execution and performance

**What happens if the pipeline fails during a load?**

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#0D1117","primaryColor":"#161B22","primaryTextColor":"#E6EDF3","primaryBorderColor":"#58A6FF","lineColor":"#58A6FF","secondaryColor":"#161B22","tertiaryColor":"#0D1117","edgeLabelBackground":"#161B22","signalColor":"#58A6FF","signalTextColor":"#E6EDF3","actorTextColor":"#E6EDF3","labelTextColor":"#E6EDF3"}}}%%
sequenceDiagram
    participant CLI as main.py
    participant ETL as Loader
    participant DB as PostgreSQL
    CLI->>ETL: Run batch
    ETL->>DB: Open run audit entry
    ETL->>DB: Begin transaction and acquire writer lock
    loop Each source table
        ETL->>DB: Stage valid rows and record rejections
        ETL->>DB: Update changed rows and insert new IDs
    end
    alt All tables loaded
        ETL->>DB: Finalize counters and commit
        CLI->>DB: Read committed data for CSV reports
    else Load error
        ETL->>DB: Roll back and mark audit entry failed
    end
```

The audit entry survives a rollback. On a successful rerun, matching rows keep their existing timestamps and the counters distinguish accepted input from actual writes.

**How long did recent successful loads take?**

<!-- performance:start -->
![Elapsed time per successful run](docs/assets/charts/performance.svg)

The latest run processed 502,707 source rows in 13.82 seconds. It inserted 0 business rows and updated 0.
<!-- performance:end -->

<details>
<summary>SQL lookup benchmark</summary>

**How much did secondary indexes change lookup time?**

<!-- benchmark:start -->
![Secondary index lookup cost](docs/assets/charts/benchmark.svg)

Lines for order 425 took 14.332 ms without the secondary index and 0.102 ms with it. These are single executions on the documented benchmark dataset.
<!-- benchmark:end -->

The comparison uses the recorded PostgreSQL benchmark on a disposable copy. Planning time is excluded. [Measurement conditions and reproduction SQL](docs/performance.md)

</details>

Refresh all analytical figures and their README captions after loading a dataset:

```powershell
.venv\Scripts\python scripts/generate_charts.py
```

The generator reads a consistent PostgreSQL snapshot. The index comparison uses the archived measurements in `docs/performance.md`. The underlying [SQL analyses](analytics/) also cover retention, delivery delays and cash reconciliation.

## Windows setup

Use Python 3.14, Git and PostgreSQL with the command-line client on PATH. Create an empty dedicated database once with an account authorized to create databases. The runtime account needs permission to create tables and temporary tables in that database.

```powershell
py -3.14 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
createdb -h localhost -U postgres ecommerce_pipeline
Copy-Item .env.example .env
```

Set PGUSER, PGHOST, PGPORT and PGPASSWORD in the local .env file. Quote values containing whitespace or comment characters. The application always targets ecommerce_pipeline.

## Execution

```powershell
.venv\Scripts\python main.py all
.venv\Scripts\python -m pytest -q
```

The default generation uses seed 42, 10,000 customers, 1,000 products and 100,000 orders dated in 2025. Generation replaces source files in its output directory. For a separate small fixture use `main.py generate --input data/sample --customers 50 --products 20 --orders 200`.

| Command | Operation |
|---|---|
| generate | Write CSV dimensions, orders and items plus newline-delimited JSON payments and shipments |
| init-db | Create tables, indexes and reporting views |
| run | Read the input directory, merge the batch and refresh reports |
| report | Export monthly sales, rejection summaries and run history to reports/ |
| all | Generate, initialize, load and report |

Run tests against a local development database. Integration tests create a uniquely named schema and remove it on completion. The same account needs CREATE permission on the database for these tests.

## Data handling

Psycopg streams validated rows into temporary PostgreSQL tables with COPY. A transaction-scoped advisory lock serializes pipeline writers. The merge updates changed business attributes and inserts unseen source IDs. Equal records retain their original timestamps. Submit a delta with `run --input data/delta` using the same filenames and headers. Empty files (header only for CSV) represent tables with no changes. Existing parent records can satisfy foreign keys.

A structural CSV error or missing file fails the batch and rolls back business changes. Individual row errors are stored with source, record number, original payload and reason in rejected_records on successful runs. Rejection history is per run. Failed runs preserve the error and attempted counters in pipeline_logs. Structured events are written to logs/pipeline.jsonl. Pandas exports aggregate results to CSV.

## Troubleshooting a pipeline run

Start with the run audit rather than rerunning blindly. In the dedicated development database, inspect the latest entries with this read-only query:

```sql
SELECT run_id, status, started_at, ended_at,
       extracted, accepted, rejected, duplicates, inserted, updated, error
FROM pipeline_logs
ORDER BY started_at DESC, run_id DESC
LIMIT 5;
```

- **Success:** `extracted = accepted + rejected`; duplicates are a subset of rejected rows, not an additional count. An identical rerun should have zero inserted and updated rows even when records are accepted again.
- **Failed:** business changes roll back and inserted/updated are reset to zero. Other counters describe attempted processing, not committed rows. Check the error and input files before retrying.
- **Running:** a long-running or interrupted process can leave this status. Check whether the original process is still active before starting another one.

To investigate records quarantined by the latest successful run without exposing the original payloads, group them by source and reason:

```sql
SELECT source, reason, count(*) AS records
FROM rejected_records
WHERE run_id = (
    SELECT run_id FROM pipeline_logs
    WHERE status = 'success'
    ORDER BY started_at DESC, run_id DESC
    LIMIT 1
)
GROUP BY source, reason
ORDER BY records DESC, source, reason;
```

If the load succeeded but CSV export failed, retry only the reporting stage from the repository root:

```powershell
.venv\Scripts\python main.py report
```

This reads the current committed warehouse without regenerating source files or repeating the load.

## Operational limits

Source IDs must be stable. Delta input supports inserts and updates. Deletions, late-arrival ordering and source change capture would require an explicit event contract. Validation holds reference keys and per-file IDs in memory. A process killed before finalization can leave a running audit entry. Report generation follows database commit and can be retried separately. The generator models one currency, simplified payment outcomes and no refunds. Future extensions include revision-aware ingestion, refund accounting and bounded-memory key validation.

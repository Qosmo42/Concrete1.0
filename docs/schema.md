# Schema and validation

```mermaid
erDiagram
    categories ||--o{ products : contains
    customers ||--o{ orders : places
    orders ||--o{ order_items : contains
    products ||--o{ order_items : identifies
    orders ||--o{ payments : funds
    orders ||--o{ shipments : fulfills
    pipeline_logs ||--o{ rejected_records : records
```

Business tables use positive bigint source IDs as primary keys. Each row has created_at and updated_at timestamps with time zone. The loader maintains updated_at on changed rows. Dates represent business calendar days. Monetary fields retain two decimal places.

| Relation | Grain and attributes |
|---|---|
| categories | One category per ID, with display name |
| customers | One buyer per ID, with name, normalized email, city and state |
| products | One catalog item per ID, with parent category, name and current price |
| orders | One order header per ID, with customer, order date and status |
| order_items | One line per ID, with order, product, positive quantity and historical unit price |
| payments | One attempt per ID, with order, method, status and attempted amount |
| shipments | One shipment per ID, with order, promised date and nullable delivery date |
| rejected_records | One rejected source position per run and table, with JSON payload, reason and ingestion timestamp |
| pipeline_logs | One UUID per run, with start/end timestamps, status, extracted/accepted/inserted/updated/rejected/duplicate counts and error detail |

Validation collapses whitespace, standardizes text case, lowercases email, checks address syntax and parses ISO dates. IDs must fit a positive bigint, quantities a positive integer and monetary values the nonnegative precision of the destination column. Parent IDs must exist. Order and payment fields accept only enumerated statuses and methods. The first valid occurrence of a source ID wins within a file. Later occurrences are quarantined and included in the duplicate and rejected counters.

Completed order lines feed sales_lines. Quantity multiplied by unit_price gives line revenue. The order_sales view groups those amounts by order, buyer and date. Payment status is independent of recognized merchandise sales.

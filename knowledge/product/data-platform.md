# Nimbus Data Platform

## Lakehouse storage
Nimbus Data Platform stores data in customer-owned object storage using open file and table formats, including Parquet and Apache Iceberg. Because data is held in open formats, customers can read it with other engines and are not locked in to Nimbus tooling.

## SQL analytics and BI
Nimbus Data Platform includes a distributed SQL engine for interactive analytics over lakehouse tables. Business intelligence tools connect through standard JDBC and ODBC drivers.

## Data catalogue and lineage
The Nimbus data catalogue records every table, column and owner, and captures column-level lineage for SQL and pipeline jobs automatically. Data stewards can tag sensitive columns and apply access policies from the catalogue.

## Data ingestion
Nimbus Data Platform ingests data from on-premises relational databases through change data capture connectors and from streaming sources through a managed event streaming service. Ingestion connectors run inside the customer's region and can reach on-premises systems over private connectivity.

## AI workloads near the data
Data science notebooks and model training jobs run on Nimbus GPU clusters in the same region as the lakehouse, so data does not leave the region for AI workloads. GPU quotas are allocated per project and can be scheduled with priority classes so that production jobs pre-empt experiments.

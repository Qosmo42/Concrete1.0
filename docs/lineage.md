# Data Lineage

## Overview

This document describes how raw household electricity readings move through the data quality pipeline and become analytics reports and Power BI visualizations.

## End-to-End Data Flow

```text
UCI Raw Dataset
      |
      v
Data Ingestion
      |
      v
DuckDB Staging Table
(staging_meter_readings)
      |
      v
Data Profiling
      |
      v
Data Quality Validation
      |
      v
Quality Scorecard
      |
      v
Data Transformation
      |
      +-------------------------+
      |                         |
      v                         v
Clean Meter Readings     Quality Exceptions
      |                         |
      v                         v
Consumption Analytics    Quality Investigation
      |                         |
      +------------+------------+
                   |
                   v
            CSV Reports
                   |
                   v
          Power BI Dashboard
```

## Pipeline Stages

| Stage | Input | Processing | Output |
|---|---|---|---|
| Ingestion | Raw UCI text file | Parse dates, convert measurement columns, load records | DuckDB staging table |
| Profiling | Staging table | Analyze data types, missing values, distributions and duplicates | Profiling reports |
| Validation | Staging table | Apply individual value and energy consistency rules | Validation reports |
| Scoring | Quality results | Calculate dimension-level quality percentages | Data quality scorecard |
| Transformation | Staging and validation results | Classify records by quality status | Clean and exception tables |
| Analytics | Clean records | Calculate consumption and sub-meter metrics | Analytics CSV reports |
| Visualization | CSV reports | Build dashboard visuals and KPIs | Power BI report |

## Main Data Tables

### staging_meter_readings
Contains the ingested source records, including the original row number and parsed timestamp.

### meter_readings_enriched
Contains all source records with derived energy fields, quality indicators and data quality status.

### clean_meter_readings
Contains records classified as CLEAN.

### quality_exceptions
Contains records classified as INCOMPLETE or INCONSISTENT, along with any other non-clean status if present.

## Data Quality Classification Results

| Status | Records |
|---|---:|
| CLEAN | 2,048,230 |
| INCOMPLETE | 25,979 |
| INCONSISTENT | 1,050 |
| **Total** | **2,075,259** |

## Reporting Outputs

The `reports/` directory stores generated outputs, including:

- Completeness and validation reports.
- Uniqueness and timeliness reports.
- Data quality scorecards.
- Daily, hourly and monthly consumption analytics.
- Anomaly and sub-meter contribution analysis.

## Dashboard Consumption

The Power BI dashboard uses the generated reporting outputs to present:

1. Data Quality Overview.
2. Energy Consumption Insights.

**Methodology:** Consumption totals are based on clean records. Daily totals with low data coverage may understate actual consumption. The residual energy category is calculated rather than independently measured.
# Smart Meter Data Quality Audit & Energy Insights Dashboard

An end-to-end data engineering and analytics project that audits household electricity meter readings, identifies data quality issues, transforms raw data into analysis-ready tables, and visualizes consumption patterns through Power BI.

## Project Overview

Raw smart meter data can contain missing readings, duplicate timestamps, invalid measurements, and inconsistent energy values. These issues can lead to misleading analytics and unreliable reporting.

This project builds a data quality pipeline to assess the reliability of smart meter data before using it for consumption analysis.
## Dashboard Preview

### 1. Data Quality Overview

![Data Quality Overview](image/data%20quality%20overview.png)

Highlights:
- Five data quality KPI metrics.
- Clean, incomplete, and inconsistent record distribution.
- Daily data coverage monitoring.
- Low-coverage days and consistency failures.

### 2. Energy Consumption Insights

![Energy Consumption Insights](image/energy%20consumption.png)

Highlights:
- Monthly electricity consumption trends.
- Household energy contribution by category.
- Daily consumption versus data coverage.
- Monthly average active power.

The interactive Power BI report is available at `dashboard/Smart_Meter_Data_Quality.pbix`.

**Key objectives:**
- Profile and validate raw electricity consumption data.
- Measure completeness, validity, uniqueness, consistency, and timeliness.
- Separate clean records from incomplete and inconsistent records.
- Generate data quality reports and consumption analytics.
- Present the findings through an interactive Power BI dashboard.

## Dataset

**Source:** UCI Machine Learning Repository — Individual Household Electric Power Consumption

- Approximately 2.07 million minute-level records.
- Coverage: December 2006 to November 2010.
- Seven electricity measurement attributes.
- Contains missing values represented by `?`.

The raw dataset is not included in this repository. Download it from the [UCI Machine Learning Repository](https://archive.ics.uci.edu/dataset/235/individual+household+electric+power+consumption) and place the extracted `household_power_consumption.txt` file inside `data/raw/`.

## Technology Stack

| Area | Tools |
|---|---|
| Programming | Python |
| Data Processing | Pandas, NumPy |
| Data Validation | Pandera |
| Database | DuckDB |
| Querying | SQL |
| Visualization | Power BI |
| Testing | Pytest |
| Version Control | Git |

## Data Pipeline

1. **Ingestion:** Read the raw text dataset, parse timestamps, convert measurement columns, and load records into DuckDB.
2. **Profiling:** Examine data types, missing values, numerical distributions, and duplicate timestamps.
3. **Validation:** Apply completeness, validity, uniqueness, consistency, and timeliness checks.
4. **Scoring:** Calculate dimension-level data quality scores.
5. **Transformation:** Classify records into clean, incomplete, and inconsistent categories.
6. **Analytics:** Generate daily, hourly, monthly, and sub-meter consumption reports.
7. **Visualization:** Present data quality and energy consumption insights in Power BI.

## Data Quality Results

| Quality Dimension | Score |
|---|---:|
| Completeness | 98.75% |
| Validity | 100.00% |
| Uniqueness | 100.00% |
| Consistency | 99.95% |
| Timeliness | 100.00% |

**Record classification:**

| Status | Records |
|---|---:|
| Clean | 2,048,230 |
| Incomplete | 25,979 |
| Inconsistent | 1,050 |
| **Total** | **2,075,259** |

The quality dimensions use their own denominators and should be interpreted independently rather than treated as interchangeable measures.

## Power BI Dashboard

The dashboard contains two report pages:

### 1. Data Quality Overview
- Data quality KPI cards.
- Clean, incomplete, and inconsistent record distribution.
- Daily data coverage trend.
- Low-coverage days.
- Daily inconsistent-record analysis.

### 2. Energy Consumption Insights
- Monthly electricity consumption.
- Household energy contribution by sub-meter category.
- Daily consumption compared with data coverage.
- Monthly average active power.

**Important methodology notes:**
- Consumption totals are calculated using clean records.
- Low-coverage days may understate actual daily consumption.
- The residual energy category is calculated, not independently measured.
- Timeliness measures internal timestamp continuity within the observed period.

## Repository Structure

```text
SMART-METER-DATA-QUALITY/
│
├── dashboard/
│   └── Smart_Meter_Data_Quality.pbix
│
├── screenshots/
│   ├── data-quality-overview.png
│   └── energy-consumption-insights.png
│
├── docs/
├── reports/
├── sql/
├── src/
├── tests/
├── README.md
└── requirements.txt

## Setup

### 1. Clone the repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
cd SMART-METER-DATA-QUALITY
```

### 2. Create a virtual environment

```bash
python -m venv venv
```

Activate it on Windows:

```powershell
.\venv\Scripts\Activate.ps1
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Add the dataset

Download and extract the UCI dataset into:

```text
data/raw/household_power_consumption.txt
```

### 5. Run the project

Run the relevant Python modules from the project root after configuring the dataset path and local DuckDB database. SQL scripts are maintained in the `sql/` directory.

The generated reports are stored in `reports/`. The Power BI report is available in `dashboard/`.

## Project Outcomes

- Built a data quality audit pipeline for over two million meter readings.
- Implemented five independent data quality dimensions.
- Identified and classified incomplete and inconsistent records.
- Created reproducible SQL-based analytics outputs.
- Developed a two-page Power BI dashboard combining data reliability and household energy insights.

## Future Improvements

- Add automated pipeline orchestration.
- Expand automated test coverage across ingestion and transformation.
- Introduce scheduled data quality monitoring.
- Add configurable validation thresholds and alerting.

---

**Project Focus:** Data Engineering | Data Quality | SQL Analytics | Business Intelligence
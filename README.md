# Cyclistic Bike-Share Analysis

**Business question:** how do casual riders and annual members use the bikes differently,
and how can the company turn casual riders into members?

![Dashboard](excel/dashboard.png)

Capstone case study from the Google Data Analytics Certificate. Cyclistic is a fictional
company; the analysis uses real trip data from Divvy, Chicago's bike-share system.

## Findings and recommendations

| # | Finding | Recommendation |
|---|---|---|
| 1 | Members' weekday rides peak at 8 AM and 5 PM. **Casual riders also peak at 5 PM on weekdays**, and 29% of their weekday rides start between 4 PM and 7 PM. | Show a membership offer after weekday rush-hour rides. These riders already ride at the same times as members. |
| 2 | **Casual rides are 91% lower in winter than in summer**, compared with 74% for members. | Run the main campaign from April to June, as casual riding climbs towards its July peak. |
| 3 | **The top casual start stations are mostly on the lakefront or at attractions**, led by Navy Pier (49,689 rides). Saturday is the busiest day for casual riders. | Advertise at these stations at weekends, and test a day or weekly pass for visitors who are unlikely to buy an annual membership. |

Casual riders also take longer trips: 17.9 minutes on average, against 12.1 for members
(medians 11.0 and 8.7). They make up 35.2% of all rides.

Summer is June to August and winter is December to February.

## Data
Trip data for December 2025 to November 2026 from the
[Divvy trip data page](https://divvybikes.com/system-data): 6,386,317 rides before cleaning
and 6,222,358 after. The raw files are large, so they are not included here.

**Removed during cleaning**

| Reason | Rides |
|---|---|
| Under 1 minute, including 249 with an end time before the start time | 158,869 |
| Over 24 hours | 5,053 |
| Duplicate ride IDs | 35 |
| Started in November 2025, outside the 12 months | 9 |

A few rides fit more than one reason, so these add up to slightly more than the total removed.

## Limits
- The data has no rider IDs, so it shows rides, not people. It cannot show how many casual
  riders are tourists or how many rides one person takes.
- 1,222,143 rides have no start station name, and all of them are on electric bikes. Station
  rankings undercount electric bikes.
- The top 10 casual stations cover about 11% of casual rides that have a station name.
- Eight locations appear under more than one name, such as "Kingsbury St & Kinzie St 1" and
  "2". These are combined in the Excel files but not in the SQL queries, so some station
  rankings differ.
- One year of data cannot show whether the seasonal pattern repeats every year.
- Commuting, leisure and weather are likely explanations, but the data does not prove them.

## Tools
- **SQL (SQLite):** cleaning and analysis, using CTEs, window functions and `CASE`
- **Excel:** pivot tables, charts and the dashboard
- **Python:** loading the files and exporting summaries

## Files
- [`sql/01_clean.sql`](sql/01_clean.sql): cleaning rules
- [`sql/02_analysis.sql`](sql/02_analysis.sql): 10 business questions
- [`excel/cyclistic_dashboard.xlsx`](excel/cyclistic_dashboard.xlsx): dashboard and pivot tables
- [`scripts/`](scripts): load, run and export scripts

## How to run
1. Download the 12 monthly zip files into `data/raw/`.
2. `python scripts/load_data.py`
3. `python scripts/run_sql.py sql/01_clean.sql`
4. `python scripts/run_sql.py sql/02_analysis.sql`
5. `python scripts/export_for_excel.py`

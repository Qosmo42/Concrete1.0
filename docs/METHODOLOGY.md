# Methodology

## 1. Observations
VIIRS 375 m active-fire detections (FIRMS standard-processing products) for **S-NPP** (primary) and **NOAA-20** (reference/repair), bounding box around Iran, fire-years defined **Oct 1 – Sep 30**.

## 2. Gap handling
`check_firms_gaps.py` classifies days as normal, zero, or abnormally low (rolling 61-day median). `fill_firms_gaps.py` repairs S-NPP gap days with NOAA-20 detections where the reference is healthy and keeps unrepaired days flagged.
`event_gap_flags.py` marks events that touch a true gap or a repaired day so every result can be re-run with and without them (`class_gap_sensitivity.csv`).

## 3. Cleaning (`clean_fires.py`)
raw → `type == 0` → confidence ≠ low → inside Iran (ADM1 polygons) → drop **static** 1-km cells seen on ≥ 15 % of days within a fire-year (minimum 20 days; about 54 days for a full year) → clean table. `cleaning_report.json` records counts at every step.

## 4. Events (`cluster_events.py`)
DBSCAN on (x km, y km, t · eps_km / eps_days) with defaults 1.5 km / 2 days / min_samples 3; events with fewer than 5 detections are discarded. Per event: start/end, duration, area (convex hull), summed FRP, night share, centroid, province.

## 5. Context
- **Weather** (`weather_join.py`): NASA POWER daily point data on 0.5° cells (T2M, T2M_MAX, RH2M, WS10M, WS10M_MAX, WD10M, PRECTOTCORR) summarised over the event window; antecedent 30-day precipitation.
- **Recurrence and typology** (`event_typology.py`): neighbours within 3 km separated by more than 30 days count as recurrence; k-means (k = 3…7 by silhouette) on event features.
- **Land cover** (`landcover_local.py`): ESA WorldCover (10 m) sampled at the event centroid. An earlier one-year run used MODIS MCD12Q1 via AppEEARS.

## 6. Classes (`event_classes.py`)
Ordered, transparent rules (see README). Outputs include Wilson CIs for shares, month-of-year profiles with peak-month stability across fire-years, Kruskal–Wallis and pairwise effect sizes, and sensitivity tables (typology rule on/off, events touching gaps).

## 7. Statistics
Spearman ρ with cluster-bootstrap confidence intervals (resampling weather cells), Benjamini–Hochberg FDR across all tests, month-adjusted ρ, and leave-Khuzestan-out ρ. A result is called *robust* only if it survives all of these; robustness is **not** the same as practical importance.

## 8. Forecasts and occurrence probability (dashboard)
Monthly counts per class/province are forecast with climatology, seasonal-naive, Poisson-GLM and ETS (the last two need `statsmodels`); the best method per series is chosen by a 3-fold rolling-origin backtest and the empirical 80 % band comes from those errors.
The probability map is the empirical probability of at least one event in a 0.25° cell in a calendar month, smoothed, and evaluated on the last fire-year using only training-year cells.

## 9. What the methods cannot do
They cannot establish cause, cannot see fires shorter than the overpass interval, and inherit the biases of the land-cover and weather products.

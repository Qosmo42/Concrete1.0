<div align="center">

# 🔥 Iran VIIRS Fire Events

**From raw NASA FIRMS satellite detections to cleaned fire *events*, land-cover context, seasonal forecasts and an interactive dashboard — a transparent, reproducible pipeline for Iran (Oct 2016 – Sep 2026).**

![Python](https://img.shields.io/badge/python-3.10%2B-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Dashboard](https://img.shields.io/badge/dashboard-Streamlit-ff4b4b)
![Data](https://img.shields.io/badge/data-NASA%20FIRMS%20VIIRS-orange)
![Status](https://img.shields.io/badge/status-research%20prototype-lightgrey)

</div>

> **What this is — and is not.** The project describes *where* and *when* satellites detected heat, groups detections into events, and
> attaches context (land cover, weather, recurrence). It **cannot determine the cause of a fire** (agriculture, wildfire, industry, conflict…).
> Event "classes" are land-cover-based *hypotheses* until they are checked against independent labels (see [Validation](docs/VALIDATION.md)).

---

## Highlights

Numbers below come from the author's run on data through **30 Sep 2026** (VIIRS S-NPP, gap-patched with NOAA-20). They are *descriptive*, not proof of cause.

| Step | Count |
|---|---|
| Raw VIIRS rows in the Iran bounding box | 3,950,681 |
| After: vegetation-fire type only, confidence ≠ low, inside Iran | 326,888 |
| After removing persistent static sources (flares/industry) | **252,533** detections |
| Clustered into fire **events** | **6,890** |

- **Cropland burning peaks in May** (≈37 % of that class; the same peak month appears in 8 of 10 fire-years) and is concentrated in Khuzestan.
- **Khuzestan holds ≈37 % of all events**; Fars and Kermanshah follow.
- Patching VIIRS S-NPP outage days with NOAA-20 changes class shares by only a few tenths of a percent — conclusions are not driven by the gap repair.
- Weather associations are **statistically detectable but small** (|ρ| ≲ 0.12 for all events after season adjustment); stronger links appear only in small, heterogeneous classes.

## Gallery

Figures produced by `pipeline/make_figures.py` from the author's 10-year run (see [limitations](#limitations-read-before-citing)).

<table><tr><td width="50%" valign="top"><b>National overview</b><br><img src="docs/img/01_national_overview.jpg" width="100%"></td><td width="50%" valign="top"><b>Event map by class</b><br><img src="docs/img/03_event_map.jpg" width="100%"></td></tr></table>
<table><tr><td width="50%" valign="top"><b>Seasonality by class</b><br><img src="docs/img/05_seasonality_by_class.jpg" width="100%"></td><td width="50%" valign="top"><b>Weather association (exploratory)</b><br><img src="docs/img/06_weather_rho_heatmap.jpg" width="100%"></td></tr></table>
<table><tr><td width="50%" valign="top"><b>Class distributions</b><br><img src="docs/img/04_class_distributions.jpg" width="100%"></td><td width="50%" valign="top"><b>Fire-year stability</b><br><img src="docs/img/09_fireyear_stability.jpg" width="100%"></td></tr></table>

## Pipeline

```mermaid
flowchart LR
    A[NASA FIRMS<br/>VIIRS S-NPP & NOAA-20] --> B[Gap check & patch<br/>fill_firms_gaps.py]
    B --> C[Clean<br/>type 0 · confidence · inside Iran · static sources]
    C --> D[Cluster into events<br/>DBSCAN space-time]
    D --> E[Weather join<br/>NASA POWER]
    E --> F[Typology + recurrence<br/>k-means]
    F --> G[Land cover<br/>ESA WorldCover]
    G --> H[Rule-based classes<br/>+ statistics]
    H --> I[Figures & review pack]
    H --> J[Interactive dashboard<br/>Streamlit + Plotly]
```

Every step writes a log, can be resumed, and is orchestrated by `pipeline/run_all.py`.

## Repository layout

```
iran-viirs-fire-events/
├── README.md
├── LICENSE · CITATION.cff · CONTRIBUTING.md
├── requirements.txt · .env.example · .gitignore
├── pipeline/                  # all code; run everything from inside this folder
│   ├── run_all.py             # one-command orchestrator (resumable, logged)
│   ├── run_all.bat · run_dashboard_full.bat · run_dashboard_snpp.bat
│   ├── download_firms.py · check_firms_gaps.py · fill_firms_gaps.py · download_open_data.py
│   ├── prepare_10y_input.py · clean_fires.py · cluster_events.py · weather_join.py
│   ├── event_typology.py · event_gap_flags.py · landcover_local.py · event_classes.py
│   ├── make_figures.py · make_review_pack.py
│   ├── fire_dashboard_full.py # one-file interactive dashboard (builder + app)
│   └── data/                  # created locally, git-ignored (see data/README.md)
├── docs/                      # METHODOLOGY · DATA_SOURCES · VALIDATION · img/
├── tools/check_secrets.py     # credential scanner used by CI
└── .github/                   # CI workflow, issue templates
```

## Quick start

```bash
git clone https://github.com/Ajafarnezhad/iran-viirs-fire-events.git
cd iran-viirs-fire-events
python -m venv .venv && . .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# set the keys (see table below), then:
cd pipeline
python run_all.py --install        # full chain; safe to re-run: finished steps are skipped
streamlit run fire_dashboard_full.py
```

Required free accounts / keys (never commit them — see `.env.example`):

| Variable | Used for | Where to get it |
|---|---|---|
| `FIRMS_MAP_KEY` | FIRMS area downloads | <https://firms.modaps.eosdis.nasa.gov/api/map_key/> |
| `EARTHDATA_USER` / `EARTHDATA_PASS` | optional AppEEARS land-cover sampling | <https://urs.earthdata.nasa.gov/> |

## Interactive dashboard

`pipeline/fire_dashboard_full.py` is a single file (data builder + figure library + app). First start shows a **Build dashboard data** button (1–3 min).
Tabs: **Overview · Map · Time · Classes · Weather · Forecast · War window · Data quality · Validation · Export · Guide**, in Persian and English.

- *Map*: events, density, cropland grid, seasonal occurrence probability, review-candidate tiers, reported incidents.
- *Forecast*: seasonal 12-month forecasts; the method is chosen by a rolling-origin backtest and its error is shown.
- *War window*: compares a user-defined window with the same calendar window in earlier years (z-scores). The output is a **review queue of unusual events, not attribution**.
- *Validation*: blind labelling against imagery with per-class precision and Wilson 95 % intervals.

## Method in brief

1. **Cleaning** — keep FIRMS `type = 0` (presumed vegetation fire), drop low confidence, keep points inside Iran (geoBoundaries ADM1), and remove persistent *static* 1-km cells (≥ 15 % of days in a fire-year) such as gas flares.
2. **Events** — DBSCAN in space-time (defaults: 1.5 km, 2 days, ≥ 5 detections per event).
3. **Context** — daily NASA POWER weather on a 0.5° grid (temperature, humidity, wind, precipitation, 30-day antecedent rain); recurrence within 3 km / 30 days.
4. **Typology** — k-means (k chosen by silhouette) on event features; used to flag recurrent / night-detected sources.
5. **Classes** — ordered rules on land cover + typology:

| # | Rule | Class |
|---|---|---|
| 1 | known recurrent site | Suspect non-vegetation thermal source |
| 2 | recurrent type on bare / built-up land | Suspect non-vegetation thermal source |
| 3 | tree cover / forest | Forest/woodland fire |
| 4 | cropland | Cropland burning |
| 5 | grassland / shrubland | Rangeland/shrub fire |
| 6 | wetland | Wetland fire |
| 7 | built-up | Urban-edge fire |
| 8 | bare / sparse vegetation | Barren-area event (uncertain) |

6. **Statistics** — Spearman correlations with cluster-bootstrap CIs, Benjamini–Hochberg FDR, month-adjusted and leave-Khuzestan-out checks; class-sensitivity analyses (typology rule on/off, events touching data gaps).

Details: [docs/METHODOLOGY.md](docs/METHODOLOGY.md) · Sources and licences: [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

## Limitations (read before citing)

- **Classes are hypotheses.** They come from land cover, not from observing the fire. Precision is unknown until independent validation (≥ 30 events per class) is done.
- **"Forest" = tree cover**, which includes orchards and palm groves; open oak woodland in the Zagros is often mapped as grassland, so forest fires are likely under-counted.
- **"Suspect non-vegetation source"** is defined mostly by the typology rule; it is not proven to be industrial.
- **Night share mostly reflects the satellite overpass** (≈01:30 / 13:30), not when the fire burned.
- Two VIIRS passes per day miss short fires; FRP is the summed radiative power of detections, not ground intensity.
- Weather effects are small; with thousands of events even tiny correlations are "significant" — read effect sizes.

## Reproducibility

- Seeds are fixed; each run logs package versions, parameters and the SHA-256 of its input.
- `python run_all.py --list` shows the plan; `--force <step>` re-runs a step; `make_review_pack.py` writes a single `REVIEW_SUMMARY.txt` with the key results.

## Contributing, license, citation

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Code is released under the MIT license (see [LICENSE](LICENSE)); third-party data keep their own terms ([docs/DATA_SOURCES.md](docs/DATA_SOURCES.md)).
If you use this work, please cite it using [CITATION.cff](CITATION.cff).

## Acknowledgements

NASA FIRMS / LANCE, NASA POWER, ESA WorldCover, geoBoundaries, and the open-source Python ecosystem (pandas, scikit-learn, GeoPandas, Plotly, Streamlit).

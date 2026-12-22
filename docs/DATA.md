# Fog Mode — Data Playbook (sources, recipes, priors, licences)

Accessed 2026-12-19. Companions: [README](../README.md), [PLAN](PLAN.md), [EDGE-CASES](EDGE-CASES.md), [COPY-DECK](COPY-DECK.md).

## 1. Source mix (clean and licence-safe)

| Source | Use | Quota | Licence / risk | Notes |
|---|---|---|---|---|
| RailRadar (railradar.in) | primary live adapter at runtime | free key; 500/month; 30/min | non-commercial; may show data in own app; no resale, bulk redistribution or competing data service; credit "Data by RailRadar"; no bulk snapshots in repo | live calls only; cache lookup/schedule responses in DynamoDB with TTL |
| railgrid-india (GitHub) | timetable + station master | free | code MIT; data per-source in data-sources.json (OSM-derived parts ODbL) | commit with notices |
| Open-Meteo | visibility + weather | no key; ≤10,000 calls/day, 5,000/h, 600/min | CC BY 4.0 data (attribution: Weather data by Open-Meteo.com); the free API tier is non-commercial, ≤10,000 calls/day | visibility history unreliable before 2025 |
| NOAA Aviation Weather Center (METAR) | METAR reference (`fltCat`, `visib`); live METAR cross-check is P1 / not wired yet (the weather adapter currently calls Open-Meteo only) | free | US Government public domain | courtesy credit "NOAA/AWC" |
| Ogimet | historical METARs | free | keep "(c) Ogimet" + link | low volume |
| pjay-in/indian-railways-delays (Hugging Face) | winter delay prior — measured context only, not an input to pMake or σ (fog prior is wired; delay prior is not) | free | CC BY 4.0; upstream Kaggle rxydenxd/indian-railways-delay-dataset, MIT | cite both; 28.5M rows Feb 2025–Feb 2026, only 3 winter days sampled |
| RSTGCN (GitHub, arXiv:2510.01262) | reference only | free | no LICENSE; cite only | do not redistribute |
| India_GTFS (GitHub) | optional GTFS shortcut | free | repo code no licence; per-feed licences, mostly ODbL | credit each feed |
| indianrailapi.com | backup live adapter | 50 req/day free | student/academic, non-commercial, no resale; live only | credit "IndianRailAPI.com" |
| irctc.dev | secondary platform hints | 10,000 free credits, then ₹99/100k | revocable licence; commercial needs subscription; live only, no snapshot | keep key secret |
| NTES (enquiry.indianrail.gov.in) | NOT used by Fog Mode; optional manual one-shot local capture only | free, manual | **RED for public repo**: personal use only; no database/systematic download; nothing stored elsewhere; no commercial use | never committed, redistributed or used in fixtures/tests/build; public fixtures synthetic |
| eRail.in / ConfirmTkt endpoint / pyinrail | avoid | — | no terms / red | do not use |

**Avoid also:** RailYatri / ixigo / Where is my Train scraping, data.gov.in live (403 today; timetable 2017), Rail Drishti (permission needed, morning-synced), CAPTCHA'd PNR endpoints, Reddit/X scraping.

## 2. RailRadar endpoints (primary live adapter)

Base `https://railradar.in`; docs `/docs`; free key signup (no card); envelope `{success, data, meta{traceId,timestamp,executionTime,source}}`.

- `GET /v1/trains/{number}/live` (query: `date`, `authoritative=true`, `haltsOnly`, `geometry`, `includeCoordinates`, `lang`) -> `data{lastUpdatedAt, delayMinutes, isLive, trackingMode, startDate, previousHalt, nextHalt, currentLocation{stationCode, status, distanceFromOriginKm, speedKmh, delayMinutes}, route[]{seq, stationCode, scheduledArrival, scheduledDeparture, actualArrival, actualDeparture, delayArrival, delayDeparture, platform, provenance, status}, exceptions[]}`; provenance sample `observed`.
- `GET /v1/stations/{code}/live` (`hours` = 2|4|6|8) -> `trains[]{train, stop{arrival, departure, day, distance, isHalt, platform}, live{type: at-station|upcoming|not-started|departed|cancelled|scheduled, startDate, expectedArrivalTime, expectedDepartureTime, delayMinutes}}`. `live.type = scheduled` means no live data (timetable times only).
- `GET /v1/trains/between/{from}/{to}` -> `trains[]{train{number, name, type, runDays, runningDaysBitmap}, from{departure, day, sequence}, to{arrival, day, sequence}, distance, duration, totalHaltsBetween}`; `live=true` enriches.
- Delay report (per halt `arrivalDelayMinutes`/`departureDelayMinutes`, `summary{averageArrivalDelayMinutes, punctualityPercentage, maxDelayStation}`) — cached 12h.
- Other endpoints: `trains/{n}/coaches/{station}`, `exceptions`, `exceptions/summary`, `stations/{code}/trains`, lookups.

**Budget:** live poll every 5 min inside the 3h window ≈ 36 calls; station board every 10 min ≈ 18; between cached 1h ≈ 6; delay profile cached 12h ≈ 2 -> **<100 calls/demo day**. Cache schedule/lookups in DynamoDB; `authoritative=true` only in the final hour.

## 3. NTES raw endpoints — NOT used by Fog Mode

- NTES terms are red for a public repo: personal enquiry only, no storage elsewhere, no systematic download/collection, no commercial use.
- Fog Mode does not call NTES in its build, tests or runtime. Any optional manual one-shot local capture stays outside the repo and is never committed, redistributed, or used in fixtures/tests/build.
- Public fixtures are synthetic (or railgrid-derived, per section 4).
- Capture mechanics are intentionally omitted from the public repo.

## 4. Static data

- **railgrid-india** snapshot `2026.12.15` (generated 2026-12-16): 9,915 stations, 17,551 trains (15,318 active + 2,233 archived), 338,070 stops. Files: `datasets/stations/stations.csv` 1.9 MB (code, name, lat, lon, state, district, zone, division, station_category, scheduled_trains, wikidata_qid); `datasets/trains/trains.csv` 3.56 MB; `data/processed/routes.json.gz` 4.18 MB (fields `seq, corridor_seq, code, name, arr, dep, day, dep_day, halt, type, day_status`; **no per-stop distance**); `datasets/running-days/train-running-days.json` 7.05 MB. API `/api/v1/routes?from=CSMT&to=PUNE&status=ACTIVE` returns direct trains (28 for the example). DataMeet/railways CC0 ~2016 is legacy only.
- **India_GTFS:** 103 feeds; Indian Railways GTFS 3.65 MB, 10,389 trips, 8,550 stops (valid 2025–2099); metros Delhi/Mumbai/Bengaluru/Chennai/Hyderabad/Kochi etc.; 11 live GTFS-RT feeds (mostly buses), **no Indian Railways GTFS-RT**.
- **OSM Overpass** (ODbL) query for platform geometry:

  ```
  [out:json][timeout:60]; ( nwr["railway"="platform"](around:900,LAT,LON); nwr["railway"="station"](around:900,LAT,LON); nwr["footway"="bridge"](around:900,LAT,LON); nwr["railway"="footbridge"](around:900,LAT,LON); nwr["highway"="steps"](around:900,LAT,LON); nwr["highway"="elevator"](around:900,LAT,LON); ); out tags center;
  ```

  Measured: NDLS 10 platform ways refs 1–16, 24 footbridges, 50 steps, 2 elevators; CNB 6 ways 1–10, 3 footbridges, 0 elevators; PRYJ 6 ways 1–10, 34 bridge segments, 0 elevators. Lifts under-mapped; count refs not ways (`6;7` = island).
- Platform counts from Wikipedia infoboxes; NSG/A1 official lists are PDF-only.

## 5. Winter delay prior — pjay-in/indian-railways-delays (Hugging Face, CC BY 4.0; upstream Kaggle rxydenxd/indian-railways-delay-dataset, MIT)

**Status: measured context only — not an input to pMake or σ (the fog prior in §6 is wired; this delay prior is not).** It is shown as context for how severe winter delays get by train class. The runtime-shift formula below is an earlier design note and is not wired.

- Size: 28,533,994 rows, 277,079,725 bytes parquet. Configs: `2025-02-08_2026-02-07` (from Kaggle `rxydenxd/indian-railways-delay-dataset`, MIT) and `2026-10-10_` (daily, to 2026-12-18; upstream NTES/CRIS crawl).
- Columns (16): `train_number, train_name, category, status, station_code, start_date, seq, scheduled/actual arr/dep timestamps [ms, +05:30], arrival_reported, departure_reported, arrival_delay_min, departure_delay_min, run_quality`. Gotcha: in the Kaggle config the delay at origin is departure delay, elsewhere arrival delay; intermediate departure delays are null.
- Measured quantiles (all-stop arrival delay, min):

| Season | p50 | p80 | p90 | >15 min | >60 min |
|---|---|---|---|---|---|
| Baseline (15 Jun + 15 Sep 2025) | 12–13 | 40–45 | 73–85 | 41–42% | 12–14% |
| Winter (20 Dec 2025, 10 + 15 Jan 2026) | 16–21 | 47–61 | 80–113 | 48–54% | 14–19% |

- Winter by category (p50 / p80 / p90): MEX 20/51/95; SUF 23/70/156; RAJ 26/111/289; SHT 23/94/123; VNDB 13/37/70; PAS 16/54/89. Baseline MEX 15/42/75; SUF 17/42/82.
- NTES-crawl day 2026-12-10: 8,209 runs, 8,576 stations; p50 15, p80 46, p90 80.
- Shipped as `fixtures/winter-delay-prior.json` with fields `{category, season, p50, p80, p90, share_gt15, share_gt60}`. **Measured context only — not an input to pMake or σ (fog prior is wired; delay prior is not).** The earlier design note `leg_arrival_prior = max(dataset_p90, averageArrivalDelayMinutes + (100 - punctualityPercentage)/100 * dataset_p80)` (add one station-tier bump if `maxDelayStation` lies on the connecting route) is not wired. Sample = 3 winter days only (20 Dec 2025, 10 + 15 Jan 2026) — label as prior.
- RSTGCN (arXiv:2510.01262): Sept 1–30 2024; 3,892 trains, 4,735 stations, 17 zones, 1,282,326 records; schema `train, date, station, sch_arr, act_arr, arr_delay, sch_dep, act_dep, dep_delay`; no licence -> cite only; not winter.

## 6. Fog prior + live sources

**Status: wired into the decision.** `fogRisk` from this prior enters the engine: it stretches the platform-change walk (`walk = median × (1 + 0.5·fog)`) and `σ_walk`, adds `round(25 × fogRisk)` minutes of buffer, and at `fogRisk ≥ 0.30` recommends booking one earlier service (example Patna 07:00: .517 × .65 × 1.0 = 0.336 → +8 min buffer + earlier service). Live input is Open-Meteo visibility + dew-point depression; a live METAR `fltCat` cross-check is P1 / not wired.

Historical METARs from IEM ASOS (hourly; IST = UTC+5:30):

| Station | Month | % hours < 1 km | < 500 m | < 200 m | Fog days | Onset -> clear (IST) |
|---|---|---|---|---|---|---|
| VIDP Delhi | Dec 2025 | 33.7% | 16.1% | 6.0% | 23 | 01 -> 13 |
| VIDP | Jan 2026 | 25.6% | 8.2% | 3.2% | 24 | 03 -> 11 |
| VIDP | Feb 2026 | 5.4% | 3.7% | 2.9% | 5 | 05 -> 09 |
| VILK Lucknow | Dec 2025 | 34.7% | 13.7% | 8.9% | 26 | 00 -> 23* |
| VILK | Jan 2026 | 19.3% | 8.5% | 5.9% | 21 | 02 -> 09 |
| VILK | Feb 2026 | 4.3% | 2.8% | 2.0% | 6 | 06:30 -> 09 |
| VEPT Patna | Dec 2025 | 27.5% | 6.7% | 2.7% | 18 | 00 -> 18:30* |
| VEPT | Jan 2026 | 19.0% | 6.1% | 3.3% | 20 | 02 -> 09 |
| VEPT | Feb 2026 | 1.4% | 0 | 0 | 2 | 04 -> 07:30 |
| VIAR Amritsar | Dec 2025 | 53.2% | 33.1% | 22.5% | 29 | 00 -> 23* |
| VIAR | Jan 2026 | 54.8% | 34.8% | 25.9% | 24 | 00 -> 23* |
| VIAR | Feb 2026 | 24.5% | 13.0% | 8.3% | 22 | 02:30 -> 09 |

\* fog persisted across midnight (naive per-day min/max). **06–09 IST is the worst band at every station-month**, hourly peak 07–08 (VIAR 08h = 93% in Dec). Feb collapses except Amritsar.

Hour-band prior P(< 1 km) for bands 00–03 / 03–06 / 06–09 / 09–12 / 12–24:

VIDP Dec .411 .461 .600 .494 .183; VIDP Jan .278 .433 .667 .500 .042; VIDP Feb .062 .099 .160 .086 .006;
VILK Dec .511 .547 .636 .455 .160; VILK Jan .303 .349 .506 .267 .034; VILK Feb .025 .051 .171 .086 .003;
VEPT Dec .385 .378 .517 .352 .142; VEPT Jan .270 .411 .557 .156 .033; VEPT Feb 0 .049 .062 0 0;
VIAR Dec .600 .775 .857 .596 .352; VIAR Jan .633 .722 .767 .600 .415; VIAR Feb .321 .630 .679 .272 .015.

`fogRisk = clamp01(P1k[station][month][band(hour)] * V(vis) * D(T-Td))`

- V: 1.0 ≤500 m, 0.9 ≤1 km, 0.65 ≤2 km, 0.35 ≤5 km, 0.15 ≤10 km, else 0.05.
- D = exp(-0.18 * max(0, depression - 1)).
- Buffer += round(25 * fogRisk); fogRisk >= 0.30 -> recommend booking one earlier service (`FOG_EARLIER_SERVICE`).
- Example Patna 07:00: .517 * .65 * 1.0 = 0.336 -> +8 min buffer + earlier service. Delhi 07:00: .600 * .35 * .165 = 0.035 -> no change. Constants are estimates; visibility is not delay minutes.

Live recipe:

- Open-Meteo (no key): `https://api.open-meteo.com/v1/forecast?latitude=28.5562&longitude=77.1000&hourly=visibility,dew_point_2m,temperature_2m,relative_humidity_2m,weather_code&forecast_days=1&timezone=Asia%2FKolkata` (measured 19 Dec: 05:00 IST vis 6180 m, T 9.2, Td 6.6; 12:00 vis 7520 m).
- METAR (P1 cross-check; not wired — `app/adapters/weather.py` currently calls Open-Meteo only): `https://aviationweather.gov/api/data/metar?ids=VIDP,VILK,VEPT,VIAR&format=json` (`visib`, `fltCat`, raw METAR with metres/RVR; ~30-min cadence).
- Reference: `https://fog.iitk.ac.in/fog-prediction` (IITK fog index/forecast).
- IMD nowcast page loads without login: `https://mausam.imd.gov.in/responsive/stationWiseNowcastGIS.php` (no keyless JSON API). `api.imd.gov.in` needs registration.
- Caveats: Open-Meteo historical visibility unreliable before 2025; archive API returns null; airport METAR is a proxy, not line-side.

Fog-season notices (press reports; no primary PDF retrieved): ECR 20 trains cancelled + 26 frequency-cut, Dec 1 2026–Feb 28 2027 (ET, 30 Nov 2026). Cancelled pairs: 13035/36 Upasana, 14003/04 Malda–New Delhi, 14111/12 Muzaffarpur–Prayagraj, 14523/24 Barauni–Ambala, 14617/18 Purnia–Amritsar, 15619/20 Gaya–Kamakhya, 15621/22 Kamakhya–Anand Vihar, 15903/04 Dibrugarh–Chandigarh, 22197/98 Kolkata–Jhansi, 22857/58 Santragachi–Anand Vihar. NR Delhi division: 25 local/passenger services suspended Dec 1–Feb 28 (India.com, 9 Dec 2026).

## 7. Attribution block (paste into README)

```
## Data sources & licences
- OpenStreetMap / Overpass: © OpenStreetMap contributors, ODbL 1.0
  (https://www.openstreetmap.org/copyright). Derived databases are ODbL.
- Open-Meteo: CC BY 4.0 data (attribution: Weather data by Open-Meteo.com); the free API tier is non-commercial, ≤10,000 calls/day.
- NOAA Aviation Weather Center (METAR): US Government public-domain data.
- RailGrid India (github.com/134shubhamyadav/railgrid-india): MIT;
  individual data sources as listed in its data-sources.json.
- Indian Railways delays (pjay-in/indian-railways-delays, Hugging Face, CC BY 4.0; upstream Kaggle rxydenxd/indian-railways-delay-dataset, MIT).
- Ogimet: (c) Ogimet, https://www.ogimet.com
- RailRadar / IndianRailAPI: used live at runtime, credited in-app;
  no data is redistributed.
Our code: MIT.
```

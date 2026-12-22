# Data sources and licences

| Data | Provider | Used for | Terms |
|---|---|---|---|
| VIIRS 375 m active fire (S-NPP, NOAA-20), FIRMS | NASA LANCE / FIRMS | detections | NASA open data; cite FIRMS |
| Daily weather (T2M, RH2M, WS10M, PRECTOTCORR …) | NASA POWER | event weather | NASA open data |
| ESA WorldCover 10 m | ESA / Copernicus | land cover at event centroid | CC BY 4.0 |
| MODIS MCD12Q1 v061 (optional, via AppEEARS) | NASA LP DAAC | one-year land-cover test | NASA open data |
| ADM1 boundaries (Iran) | geoBoundaries | province assignment | see geoBoundaries licence (open) |
| Reported incidents (optional, user-supplied CSV) | user | review-queue matching | user's responsibility |

**This repository contains no raw data.** Re-create it with `pipeline/download_firms.py` and `pipeline/download_open_data.py` (see `data/README.md`).
Always cite the original providers when you publish results.

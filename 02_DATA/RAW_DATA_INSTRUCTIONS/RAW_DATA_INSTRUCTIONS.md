# Raw Data Download and Reconstruction Instructions

Large upstream archives (`MetroPT3(AirCompressor).csv` ~218 MB, `hyd.zip` ~126 MB, `skab_master.zip` ~5.4 MB) are fetched automatically by the deterministic preparation scripts with SHA-256 verification.

## Automated Reconstruction

```bash
# Optional: specify a fast local SSD cache directory for large raw archives
export V5_RAW_CACHE_DIR="/path/to/local_cache"

# Step 1: Prepare MetroPT-3 (1,516,948 rows), Hydraulic Systems (rig.csv & rig_v5.csv), and verify AI4I/BAL
python 03_CODE/DATA_PREPARATION/prepare.py

# Step 2: Prepare SKAB (37,401 rows across 34 independent physical runs)
python 03_CODE/DATA_PREPARATION/prepare_skab.py
```

## Verified Checksums

| Asset | File | Expected SHA-256 |
|---|---|---|
| MetroPT-3 Raw CSV | `MetroPT3(AirCompressor).csv` | `db30ccb4ea402e3c8bf2c99db06e288d4f2a772f6928f9dbe26a920d69793e24` |
| Hydraulic Rig Archive | `hyd.zip` | `24128aad2ee45eea7e6b63ebbd9992cdf25d0483a2cebefbfc13bc69079af1f2` |
| AI4I 2020 CSV | `ai4i2020.csv` | `dc6630cd9b1f0f853922fad78a1b6436570d3f1ec863f1dd5c4340ac56bc8a8e` |
| Balanced MetroPT-3 CSV | `metropt_clean.csv` | `4ee519a4bb19d7bdc65ea5987dd3b5e7182fb7844ec6237c10266324715dffc2` |
| SKAB Archive | `skab_master.zip` | Recorded in `02_DATA/PROVENANCE/skab_provenance.json` |

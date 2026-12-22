# V5.0 Data Provenance and Transformation Record

This document records the exact provenance, checksums, physical sensor definitions, licensing, and preprocessing transformations for all datasets evaluated in V5.0.

## 1. Primary Real Measured System: MetroPT-3 Railway Air-Compressor Dataset

- **Citation:** Davari, N., Veloso, B., Ribeiro, R. P., Pereira, P. M., & Gama, J. (2021). *MetroPT-3 Dataset*. UCI Machine Learning Repository. DOI: `10.24432/C5VW3R` (related descriptor: Veloso et al., 2022, *Scientific Data*, 9, 764, DOI: `10.1038/s41597-022-01877-3`).
- **Source URL:** `https://archive.ics.uci.edu/static/public/791/metropt+3+dataset.zip`
- **Extracted CSV:** `MetroPT3(AirCompressor).csv`
- **Pinned SHA-256:** `db30ccb4ea402e3c8bf2c99db06e288d4f2a772f6928f9dbe26a920d69793e24`
- **Structure:** 1,516,948 strictly monotonic, unique timestamped rows (February–August 2020), zero native missing values.
- **Physical Channels (14 inputs; `timestamp`, source index, and `LPS` excluded):**
  - **7 Analogue Physical Sensors:**
    1. `TP2` (bar): Pressure on the compressor.
    2. `TP3` (bar): Pressure generated at the pneumatic panel.
    3. `H1` (bar): Pressure drop generated when the cyclonic filter discharge valve activates.
    4. `DV_pressure` (bar): Pressure drop generated when the air-dryer towers discharge air droplets; zero/near-zero under normal load without discharge.
    5. `Reservoirs` (bar): Downstream pressure of the air reservoirs (closely follows `TP3`).
    6. `Oil_temperature` (deg C): Temperature of compressor lubricating oil.
    7. `Motor_current` (A): Current drawn by one phase of the three-phase compressor motor (approximately 0 A off, ~4 A offloaded, ~7 A loaded, ~9 A startup).
  - **7 Digital Binary Indicators (evaluated separately from analogue channels):**
    `COMP`, `DV_eletric`, `Towers`, `MPG`, `Pressure_switch`, `Oil_level`, `Caudal_impulses`.
- **Failure Intervals (inclusive source-clock endpoints yielding 29,954 positive rows):**
  - F1: `2020-04-18 00:00:00` to `2020-04-18 23:59:00` (Air leak)
  - F2: `2020-05-29 23:30:00` to `2020-05-30 06:00:00` (Air leak)
  - F3: `2020-06-05 10:00:00` to `2020-06-07 14:30:00` (Air leak)
  - F4: `2020-07-15 14:30:00` to `2020-07-15 19:00:00` (Air leak)
- **Measurement Gaps:** Raw UCI timestamps contain irregular telemetry outages, including multi-hour gaps within test windows (quantified exactly in `04_RESULTS/TEMPORAL_EXPOSURE/`). Manufacturer calibration certificates and certified instrument accuracy tolerances are not supplied by UCI and are documented as absent.
- **Secondary Balanced/Filtered Cohort (`BAL`):** `metropt_clean.csv` (59,445 rows, 29,607 positives), derived from `https://github.com/harveyphm/MetroPT-3-Anomaly-Detection`, verified row-by-row against exact UCI timestamps (`derivative_rows.txt`). Canonical OS-independent LF (`\n`) reconstructed SHA-256 (`["timestamp", "status"] + METRO_COLS`): `87c04d26b93a9bf1ef1c530470fecce63a58a8acd1d3b46f5a85c74734248ed7` (legacy V4.1 workspace copy with leading source-row index column: `4ee519a4bb19d7bdc65ea5987dd3b5e7182fb7844ec6237c10266324715dffc2`). Retained strictly as a secondary non-chronological contrast showing temporal-proximity inflation.

## 2. Secondary Real Measured System: UCI Condition Monitoring of Hydraulic Systems (`RIG` / `RIG48`)

- **Citation:** Helwig, N., Pignanelli, E., & Schütze, A. (2015). *Condition Monitoring of Hydraulic Systems*. UCI Machine Learning Repository. DOI: `10.24432/C5CW21`.
- **Source URL:** `https://archive.ics.uci.edu/static/public/447/condition+monitoring+of+hydraulic+systems.zip`
- **Pinned Archive SHA-256:** `24128aad2ee45eea7e6b63ebbd9992cdf25d0483a2cebefbfc13bc69079af1f2`
- **Structure:** 2,205 60-second load cycles, 14 measured physical sensor channels (cycle means of `PS1`–`PS6` [bar, 100 Hz], `EPS1` [W, 100 Hz], `FS1`–`FS2` [L/min, 10 Hz], `TS1`–`TS4` [deg C, 1 Hz], `VS1` [mm/s, 1 Hz]; 3 virtual sensors `CE`, `CP`, `SE` excluded).
- **Target:** Binary internal pump leakage (`profile[:, 2] > 0`, yielding 984 positive cycles).
- **V5 Dual Grouping & Stability Audit (`rig_v5.csv`):**
  - `group` (144 groups): Joint setting of `[Cooler, Valve, Pump_leakage, Accumulator]` (V4 reference protocol).
  - `group_48` (48 groups): Strictly non-target operating setting `[Cooler, Valve, Accumulator]` excluding the target `Pump_leakage` (zero overlap across the three non-target operating settings).
  - `stable_flag`: Column 5 of `profile.txt` (`0 = stable` [1,449 cycles], `1 = transition/not yet stable` [756 cycles]), audited explicitly in V5.

## 3. Third Real Measured Industrial Testbed: SKAB Water-Circulation Loop (`SKAB`)

- **Citation:** Katser, I. D., & Kozitsin, V. O. (2020). *Skoltech Anomaly Benchmark (SKAB)*. Kaggle / GitHub (`https://github.com/waico/SKAB`), DOI: `10.34740/KAGGLE/DSV/1693952`.
- **Source URL (Pinned Immutable Commit):** `https://github.com/waico/SKAB/archive/b2c0d46c2971dcbfe71e26087b6d231998bb91c2.zip`
- **Pinned Archive SHA-256:** `5afa5de6cdb053084231f4bef896f921ed181d565af0c01dbe36bfe64191526c`
- **Pinned Assembled CSV SHA-256 (`skab_v5.csv`, OS-independent LF `\n` line endings):** `0991580660e6f83ac3a992450952e8de662ccfa536438c5b1a4e6993a0ac7af4`
- **Structure:** 37,401 1 Hz timestamped observations across **34 independent physical experimental runs** (`16 valve1`, `4 valve2`, `14 other`), 13,067 fault/anomaly observations (34.94%), zero native missing values.
- **Physical Channels (8 measured analogue sensors):**
  `Accelerometer1RMS` (g), `Accelerometer2RMS` (g), `Current` (A), `Pressure` (bar), `Temperature` (deg C), `Thermocouple` (deg C), `Voltage` (V), `Volume Flow RateRMS` (L/min).
- **Independent Unit:** Each experimental run (`run_id` 0..33) is a distinct testbed experiment. V5 splits strictly by `run_id` into disjoint fit, calibration, validation, and test run sets (5-fold grouped cross-evaluation stratified across `fault_group`), ensuring zero run overlap and within-run causal ordering for temporal and LOCF tests.

## 4. Synthetic Secondary Benchmark: AI4I 2020 Predictive Maintenance (`AI`)

- **Citation:** Matzka, S. (2020). *AI4I 2020 Predictive Maintenance Dataset*. UCI Machine Learning Repository. DOI: `10.24432/C5HS5C`.
- **Source URL:** `https://archive.ics.uci.edu/dataset/601/ai4i+2020+predictive+maintenance+dataset`
- **Pinned CSV SHA-256:** `dc6630cd9b1f0f853922fad78a1b6436570d3f1ec863f1dd5c4340ac56bc8a8e`
- **Structure:** 10,000 synthetic rows, 339 positive `Machine failure` outcomes, 5 numeric predictors + 3 one-hot `Type` columns (`Type_H`, `Type_L`, `Type_M`; all 8 columns tracked explicitly in V5 feature diagnostics). IDs and failure-mode flags (`TWF`, `HDF`, `PWF`, `OSF`, `RNF`) excluded.

# How much charge fits in the same SOC window?

Yujia Li · Battery health estimation · 2025 team project

Two partial charging sessions rarely start and stop at the same state of charge (SOC). Comparing their total ampere-hours would confound the length of the session with capacity changes.

My role was to develop the Python charge-fragment comparison module. The project notebook ranks session pairs by overlap, temperature, current similarity and accumulated use. This standalone rewrite isolates the paired-window calculation. It contains synthetic readings only.

## Run with Python 3.9 or later

    python capacity.py
    python -m unittest -v

The early session spans 20–60% SOC. The later session spans 30–70%. Between 30% and 60%, the synthetic sessions accept 15.00 and 13.50 Ah respectively. Their ratio is **90% relative retention**. The earlier session may itself be aged, so this ratio cannot establish absolute state of health.

## Assumptions

Pass preselected, comparable, charge-only sessions as (seconds, SOC percent, current in amperes). Each current reading represents the preceding interval. The code integrates absolute current and interpolates cumulative charge at the shared endpoints. Overlap must exceed 15 percentage points.

The demo rejects repeated SOC values. Real BMS records need plateau handling, gap checks and temperature matching upstream. Fleet preprocessing, cycle estimation and extrapolation are outside this example. No vehicle records or team reports are distributed here.

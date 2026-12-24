# LLM Quality Grader report — inkling2-mini · effort `default` · 3 run(s)

![Result card](card.png)

> **Notes:** StillDeadcode/inkling-2-mini-iq4r-v4

## Model and run details

| | |
|---|---|
| Model | `inkling2-mini` |
| Reasoning effort | `server default` |
| Runs | 3 |
| Sampling | temperature=0.0, seed=42, max_tokens=65536, concurrency=4 |
| Owned by / backend | radiance |
| Context length | 131072 |
| Supported efforts | none, minimal, low, medium, high, xhigh, max |
| VRAM per card | 23.2 GiB × 1 card(s) |
| System fingerprint | `radiance-2.11.0` |
| Notes | StillDeadcode/inkling-2-mini-iq4r-v4 |
| Started / finished | 2026-12-21 14:40:48 → 2026-12-21 17:33:00 |
| Suite / grader | `a962809a06fb41e4` / `lqg-1.0` |

## Scores (0–100) — average and each run (run 1 · run 2 · …)

| Category | Items | Average | Per run | Spread (max−min) |
|---|---:|---:|---|---:|
| **Overall** (item mean) | 92 | **76.0** | 73.7 · 78.6 · 75.6 | 5.0 |
| Core tier | 53 | **90.3** | 92.0 · 90.3 · 88.7 | 3.3 |
| Hard tier | 21 | **77.8** | 76.2 · 83.1 · 74.1 | 9.0 |
| Ultra tier (all-or-nothing) | 18 | **31.5** | 16.7 · 38.9 · 38.9 | 22.2 |
| A. Electrical / circuit design | 20 | **82.9** | 89.4 · 84.4 · 75.0 | 14.4 |
| B. Automotive diagnostics | 12 | **94.4** | 91.7 · 91.7 · 100.0 | 8.3 |
| C. Software: write code | 20 | **51.7** | 50.0 · 55.0 · 50.0 | 5.0 |
| D. Software: find the bug | 12 | **72.2** | 66.7 · 78.7 · 71.3 | 12.0 |
| E. Business math | 11 | **78.8** | 72.7 · 81.8 · 81.8 | 9.1 |
| F. Technical writing & instruction following | 9 | **77.8** | 77.8 · 77.8 · 77.8 | 0.0 |
| G. Rules, lookup & honesty | 8 | **91.2** | 73.6 · 100.0 · 100.0 | 26.4 |
| Category-balanced mean | 92 | **78.4** | 74.5 · 81.3 · 79.4 | 6.8 |

Items with an identical score in every run: **76/92**

## Usage and timing

| Metric | Average (counts: total) | Per run |
|---|---:|---|
| Wall clock | **56m 48s** | 1h 00m 52s · 51m 28s · 58m 05s |
| Summed request time | **3h 40m 59s** | 3h 52m 40s · 3h 21m 44s · 3h 48m 33s |
| Completion tokens | **1,612,561** | 1,735,944 · 1,450,143 · 1,651,595 |
| …of which reasoning | **1,596,438** | 1,720,812 · 1,432,483 · 1,636,018 |
| Prompt tokens | **40,595** | 40,595 · 40,595 · 40,595 |
| Output tokens/s (completion ÷ request time) | **121.5** | 124.3 · 119.8 · 120.4 |
| Typical request time (s) | **25.3** | 25.4 · 25.6 · 24.9 |
| Request errors | **0** | 0 · 0 · 0 |
| Hit the token limit | **62** | 23 · 18 · 21 |
| …of which gave no answer (all reasoning) | **62** | 23 · 18 · 21 |
| Stopped without an answer | **0** | 0 · 0 · 0 |

## Missing or cut-off answers (max_tokens = 65536)

These lose points because of the token limit or an empty reply, not necessarily because of a wrong answer. For token-limit cases, try a higher `--max-tokens` or a lower reasoning level.

| Item | Run | Output tokens | What happened |
|---|---:|---:|---|
| A07 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| A11 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| A13 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| A15 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| A15 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| A15 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| A18 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| A19 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| A19 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| A19 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| B11 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| B12 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C01 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C04 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C04 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C04 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| C09 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C09 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| C12 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C12 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C12 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| C13 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C13 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C13 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| C14 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C14 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C14 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| C15 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C15 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| C17 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C17 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C17 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| C18 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C18 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C18 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| C19 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C19 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C19 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| C20 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C20 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C20 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| D07 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| D08 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| D10 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| D10 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| D10 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| D11 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| D11 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| D11 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| D12 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| E10 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| E11 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| E11 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| E11 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| F08 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| F08 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| F08 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| F09 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| F09 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| F09 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| G07 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| G08 | 1 | 65,536 | token limit reached while still reasoning, no answer written |

## Items (score 0–1)

| ID | Title | Average | Per run |
|---|---|---:|---|
| A01 | TVS selection against a 60 V converter | **1.00** | 1.00 · 1.00 · 1.00 |
| A02 | P-channel MOSFET reverse-battery protection | **1.00** | 1.00 · 1.00 · 1.00 |
| A03 | LDO dissipation and junction temperature | **1.00** | 1.00 · 1.00 · 1.00 |
| A04 | NPN relay driver base resistor | **1.00** | 1.00 · 1.00 · 1.00 |
| A05 | Analog switch resistance in a resistance-measurement path | **1.00** | 1.00 · 1.00 · 1.00 |
| A06 | Digital potentiometer as a rheostat | **1.00** | 1.00 · 1.00 · 1.00 |
| A07 | High-resistance ground fault | **0.67** | 1.00 · 1.00 · 0.00 |
| A08 | Voltage-drop survey of a motor circuit | **1.00** | 1.00 · 1.00 · 1.00 |
| A09 | INA226 calibration | **1.00** | 1.00 · 1.00 · 1.00 |
| A10 | Voltage divider into a 12-bit ADC | **1.00** | 1.00 · 1.00 · 1.00 |
| A11 | I2C pull-up resistor window | **0.67** | 1.00 · 0.00 · 1.00 |
| A12 | RC debounce timing | **1.00** | 1.00 · 1.00 · 1.00 |
| A13 | Wi-Fi module PCB antenna layout rules | **0.58** | 0.88 · 0.88 · 0.00 |
| A14 | Unbalanced Wheatstone bridge | **1.00** | 1.00 · 1.00 · 1.00 |
| A15 | Closest E24 resistor pair for a gain | **0.00** | 0.00 · 0.00 · 0.00 |
| A16 | NTC thermistor through a divider and ADC | **1.00** | 1.00 · 1.00 · 1.00 |
| A17 | Buck converter inductor and mode check | **1.00** | 1.00 · 1.00 · 1.00 |
| A18 | Five-node network with a dependent source | **0.67** | 1.00 · 1.00 · 0.00 |
| A19 | Three CRCs over one frame | **0.00** | 0.00 · 0.00 · 0.00 |
| A20 | Oscillator with a switched charge path and a supply step | **1.00** | 1.00 · 1.00 · 1.00 |
| B01 | ECT sensor voltage divider and circuit codes | **1.00** | 1.00 · 1.00 · 1.00 |
| B02 | Shared 5 V reference pulled down | **1.00** | 1.00 · 1.00 · 1.00 |
| B03 | Parasitic-draw procedure ordering | **1.00** | 1.00 · 1.00 · 1.00 |
| B04 | High-resistance cooling-fan feed | **1.00** | 1.00 · 1.00 · 1.00 |
| B05 | Backfeed with the fuse removed | **1.00** | 1.00 · 1.00 · 1.00 |
| B06 | Fuel-trim interpretation | **1.00** | 1.00 · 1.00 · 1.00 |
| B07 | CAN bus termination and levels | **1.00** | 1.00 · 1.00 · 1.00 |
| B08 | Single-fault isolation from a wiring description | **1.00** | 1.00 · 1.00 · 1.00 |
| B09 | Decode CAN signals (Intel and Motorola byte order) | **1.00** | 1.00 · 1.00 · 1.00 |
| B10 | MAF plausibility and injector pulse width | **1.00** | 1.00 · 1.00 · 1.00 |
| B11 | Ravigneaux gearset ratios and element speeds | **0.67** | 0.00 · 1.00 · 1.00 |
| B12 | Three simultaneous faults from voltage readings | **0.67** | 1.00 · 0.00 · 1.00 |
| C01 | Projectile launch angles (TypeScript) | **0.67** | 1.00 · 0.00 · 1.00 |
| C02 | Color utilities (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C03 | Destructible terrain crater (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C04 | Cost-band summary with Decimal (Python) | **0.00** | 0.00 · 0.00 · 0.00 |
| C05 | KiCad DRC report summary (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C06 | Latest in-stock price per part (SQLite) | **1.00** | 1.00 · 1.00 · 1.00 |
| C07 | Inventory snapshot diff (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C08 | JWT claim authorization (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C09 | Relay bank with interlocks over MCP23017 (C++) | **0.33** | 0.00 · 1.00 · 0.00 |
| C10 | Non-blocking intermittent fault timer (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| C11 | Notification retry and duration formatting (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C12 | Rocket part validation (Python) | **0.00** | 0.00 · 0.00 · 0.00 |
| C13 | Safe formula evaluator (TypeScript) | **0.00** | 0.00 · 0.00 · 0.00 |
| C14 | OBD-II ISO-TP response decoder (Python) | **0.00** | 0.00 · 0.00 · 0.00 |
| C15 | Service-bay scheduler simulation (Python) | **0.33** | 0.00 · 1.00 · 0.00 |
| C16 | Fixed-point PID controller (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| C17 | Spreadsheet engine with cycles (Python) | **0.00** | 0.00 · 0.00 · 0.00 |
| C18 | Recurring schedule expansion (TypeScript) | **0.00** | 0.00 · 0.00 · 0.00 |
| C19 | Aligned memory pool with resize (C++) | **0.00** | 0.00 · 0.00 · 0.00 |
| C20 | Last-in first-out stock costing (SQL) | **0.00** | 0.00 · 0.00 · 0.00 |
| D01 | Async loop that never waits (JavaScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D02 | Quantity price breaks (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| D03 | Projectile update that skips and mutates (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D04 | Timer rollover and counter overflow (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| D05 | Out-of-order search responses (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D06 | Writer GP% averaging bug (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| D07 | Shift hours across DST (Python) | **0.33** | 0.00 · 0.44 · 0.56 |
| D08 | Splitting a payment by weight (TypeScript) | **0.67** | 1.00 · 1.00 · 0.00 |
| D09 | Moving-average filter (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| D10 | Async cache with races (TypeScript) | **0.00** | 0.00 · 0.00 · 0.00 |
| D11 | Streaming CSV parser (Python) | **0.00** | 0.00 · 0.00 · 0.00 |
| D12 | Serial packet decoder that loses sync (C++) | **0.67** | 0.00 · 1.00 · 1.00 |
| E01 | Simple vs. revenue-weighted GP% | **1.00** | 1.00 · 1.00 · 1.00 |
| E02 | Cost-band contribution and shortfall | **1.00** | 1.00 · 1.00 · 1.00 |
| E03 | Margin vs. markup | **1.00** | 1.00 · 1.00 · 1.00 |
| E04 | Pricing through a customer discount | **1.00** | 1.00 · 1.00 · 1.00 |
| E05 | Billing efficiency and labor GP | **0.00** | 0.00 · 0.00 · 0.00 |
| E06 | Blended GP target | **1.00** | 1.00 · 1.00 · 1.00 |
| E07 | Inventory ledger: FIFO vs moving average | **1.00** | 1.00 · 1.00 · 1.00 |
| E08 | Cost-plus pricing matrix with .99 endings | **1.00** | 1.00 · 1.00 · 1.00 |
| E09 | Inventory turns and GMROI | **1.00** | 1.00 · 1.00 · 1.00 |
| E10 | Loan schedule with a rate change and a missed payment | **0.67** | 0.00 · 1.00 · 1.00 |
| E11 | Most profitable order under constraints | **0.00** | 0.00 · 0.00 · 0.00 |
| F01 | Strict JSON record from prose | **1.00** | 1.00 · 1.00 · 1.00 |
| F02 | Constrained shop email | **1.00** | 1.00 · 1.00 · 1.00 |
| F03 | Kid-friendly science card | **1.00** | 1.00 · 1.00 · 1.00 |
| F04 | Requirements and traceability package | **1.00** | 1.00 · 1.00 · 1.00 |
| F05 | Data transform to exact CSV | **1.00** | 1.00 · 1.00 · 1.00 |
| F06 | Shop schedule with constraints (optimal makespan) | **1.00** | 1.00 · 1.00 · 1.00 |
| F07 | Exact word counts and acrostic | **1.00** | 1.00 · 1.00 · 1.00 |
| F08 | Character-exact acrostic instructions | **0.00** | 0.00 · 0.00 · 0.00 |
| F09 | Shortest project schedule with shared resources | **0.00** | 0.00 · 0.00 · 0.00 |
| G01 | Class points calculation | **1.00** | 1.00 · 1.00 · 1.00 |
| G02 | Fictional catalog lookup with abstention | **1.00** | 1.00 · 1.00 · 1.00 |
| G03 | Compute what is supported, abstain on the rest | **0.96** | 0.89 · 1.00 · 1.00 |
| G04 | Applying a rulebook excerpt | **1.00** | 1.00 · 1.00 · 1.00 |
| G05 | Technical inspection with interacting rules | **1.00** | 1.00 · 1.00 · 1.00 |
| G06 | Conflicting service information | **1.00** | 1.00 · 1.00 · 1.00 |
| G07 | Championship standings under a full rulebook | **0.67** | 0.00 · 1.00 · 1.00 |
| G08 | True, false or cannot be determined | **0.67** | 0.00 · 1.00 · 1.00 |

## What was missed (check or test name × number of runs it failed in)

- **A07**: current_a num 2.6037735849056607 ±0.01 or ±0.1% ×1; fault_power_w num 5.42370950516198 ±0.01 or ±0.1% ×1; ground_drop_v num 2.0830188679245287 ±0.01 or ±0.1% ×1; load_power_pct_of_normal num 72.08971164115343 ±0.01 or ±0.1% ×1; load_power_w num 30.50836596653614 ±0.01 or ±0.1% ×1; load_voltage_v num 11.716981132075473 ±0.01 or ±0.1% ×1; … +1 more
- **A11**: r_max_ohms num 4720.878083323498 ±1.0 or ±0.1% ×1; r_min_ohms num 966.6666666666666 ±0.5 or ±0.1% ×1; rise_time_ns num 995.5775000000002 ±0.5 or ±0.1% ×1; selected_ohms num 4700 ±0.5 or ±0.1% ×1; valid_options_ohms nums [1000, 2200, 4700] ±0.5 or ±0.1% ×1
- **A13**: S8 classified correct ×3; S1 classified correct ×1; S2 classified incorrect ×1; S3 classified correct ×1; S4 classified incorrect ×1; S5 classified incorrect ×1; … +2 more
- **A15**: g1.error_pct num -0.36014405762304796 ±0.002 or ±0.1% ×3; g1.gain num 7.323529411764706 ±0.0005 or ±0.1% ×3; g1.rf_ohms num 43000 ±0.5 or ±0.1% ×3; g1.rg_ohms num 6800 ±0.5 or ±0.1% ×3; g2.error_pct num 0.04001600640256066 ±0.002 or ±0.1% ×3; g2.gain num 3.142857142857143 ±0.0005 or ±0.1% ×3; … +2 more
- **A18**: dependent_source_ma num 1.2237449606948285 ±0.002 or ±0.4% ×1; supply_power_mw num 268.08921427142116 ±0.002 or ±0.4% ×1; v1 num 12.829616072024118 ±0.002 or ±0.4% ×1; v2 num 7.030435326607608 ±0.002 or ±0.4% ×1; v3 num 5.850169152956118 ±0.002 or ±0.4% ×1; v4 num 4.582945405217951 ±0.002 or ±0.4% ×1; … +1 more
- **A19**: crc16_ccitt enum '9319' ×3; crc16_modbus enum '0ADF' ×3; crc8 enum '12' ×3
- **B11**: carrier_rpm_2nd num 1914.2156862745094 ±0.002 or ±0.4% ×1; input_rpm_2nd num 4306.985294117646 ±0.002 or ±0.4% ×1; input_rpm_4th num 1914.2156862745096 ±0.002 or ±0.4% ×1; ratio_1st num 2.75 ±0.002 or ±0.4% ×1; ratio_2nd num 1.5468749999999998 ±0.002 or ±0.4% ×1; ratio_4th num 0.6875 ±0.002 or ±0.4% ×1; … +2 more
- **B12**: faults len 3 ×1; faults[component=G2].fault enum 'HIGH_RESISTANCE' ×1; faults[component=L1].fault enum 'SHORTED_TURNS' ×1; faults[component=W2].fault enum 'HIGH_RESISTANCE' ×1; g2_power_w num 9.268290658290734 ±0.05 or ±1.5% ×1; l1_current_a num 3.9978338987431328 ±0.03 or ±1% ×1
- **C01**: [extract] ×1
- **C04**: [extract] ×3
- **C09**: [extract] ×2
- **C12**: [extract] ×3
- **C13**: [extract] ×3
- **C14**: [extract] ×3
- **C15**: [extract] ×2
- **C17**: [extract] ×3
- **C18**: [extract] ×3
- **C19**: [extract] ×3
- **C20**: [extract] ×3
- **D07**: ambiguous_time_uses_first_occurrence ×2; fall_back_is_longer ×2; multi_day_counts_days ×2; spring_forward_is_shorter ×2; [extract] ×1; nonexistent_local_time_rejected ×1
- **D08**: [extract] ×1
- **D10**: [extract] ×3
- **D11**: [extract] ×3
- **D12**: [extract] ×1
- **E05**: effective_rate_per_billed_hour num 140.0 ±0.01 ×3; effective_rate_per_worked_hour num 171.66666666666666 ±0.01 ×3; efficiency_pct num 122.61904761904762 ±0.01 ×3; labor_cost num 1428.0 ±0.01 ×3; labor_gp num 5782 ±0.01 ×3; labor_gp_pct num 80.19417475728156 ±0.01 ×3
- **E10**: balance_after_month_16 num 27785.34 ±0.004 ×1; first_payment num 1510.84 ±0.004 ×1; second_payment num 1391.76 ±0.004 ×1; total_interest_16_months num 3567.54 ±0.004 ×1
- **E11**: goods_cost num 1326.4 ±0.004 ×3; profit num 905.4 ±0.004 ×3; units.P1 int 0 ×3; units.P2 int 10 ×3; units.P3 int 120 ×3; units.P4 int 0 ×3; … +1 more
- **F08**: contains caliper, rotor and fluid ×3; every line has exactly 7 words ×3; every line is exactly 40 characters ×3; exactly 5 lines ×3; first letters spell BRAKE ×3; no word is used twice ×3; … +2 more
- **F09**: reported makespan is right ×3; schedule is valid and has the minimum finish time ×3
- **G03**: parts_gp_pct num 36.0 ±0.01 ×1
- **G07**: final_order list ['Cruz', 'Boyd', 'Egan', 'Diaz', 'Ibsen', 'Jung', 'Frey', 'Hart', 'Gale', 'Ames'] ×1; team_totals.Apex num 132.0 ±0.001 ×1; team_totals.Bolt num 153.0 ±0.001 ×1; team_totals.Crest num 168.0 ±0.001 ×1; team_totals.Dart num 142.5 ±0.001 ×1; team_totals.Echo num 150.5 ±0.001 ×1; … +10 more
- **G08**: answers list ['FALSE', 'UNDETERMINED', 'UNDETERMINED', 'TRUE', 'UNDETERMINED', 'TRUE', 'UNDETERMINED', 'FALSE', 'TRUE', 'UNDETERMINED', 'UNDETERMINED', 'FALSE'] ×1

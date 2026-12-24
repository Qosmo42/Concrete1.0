# LLM Quality Grader report — muse-glimmer-1.5 · effort `default` · 3 run(s)

![Result card](card.png)

> **Notes:** keptn ktq v1 m500 tp1 image

## Model and run details

| | |
|---|---|
| Model | `muse-glimmer-1.5` |
| Reasoning effort | `server default` |
| Runs | 3 |
| Sampling | temperature=0.0, seed=42, max_tokens=65536, concurrency=8 |
| Owned by / backend | radiance |
| Context length | 1048576 |
| Supported efforts | none, minimal, low, medium, high, xhigh |
| VRAM per card | 29.2 GiB × 1 card(s) |
| System fingerprint | `radiance-2.11.0` |
| Notes | keptn ktq v1 m500 tp1 image |
| Started / finished | 2026-12-21 13:07:00 → 2026-12-22 08:22:21 |
| Suite / grader | `a962809a06fb41e4` / `lqg-1.0` |

## Scores (0–100) — average and each run (run 1 · run 2 · …)

| Category | Items | Average | Per run | Spread (max−min) |
|---|---:|---:|---|---:|
| **Overall** (item mean) | 92 | **89.5** | 90.1 · 88.9 · 89.6 | 1.2 |
| Core tier | 53 | **98.7** | 98.1 · 97.9 · 100.0 | 2.1 |
| Hard tier | 21 | **98.9** | 99.6 · 99.6 · 97.5 | 2.1 |
| Ultra tier (all-or-nothing) | 18 | **51.9** | 55.6 · 50.0 · 50.0 | 5.6 |
| A. Electrical / circuit design | 20 | **81.5** | 80.0 · 79.4 · 85.0 | 5.6 |
| B. Automotive diagnostics | 12 | **100.0** | 100.0 · 100.0 · 100.0 | 0.0 |
| C. Software: write code | 20 | **91.2** | 89.5 · 89.5 · 94.5 | 5.0 |
| D. Software: find the bug | 12 | **96.0** | 100.0 · 100.0 · 88.0 | 12.0 |
| E. Business math | 11 | **81.8** | 81.8 · 81.8 · 81.8 | 0.0 |
| F. Technical writing & instruction following | 9 | **85.2** | 88.9 · 77.8 · 88.9 | 11.1 |
| G. Rules, lookup & honesty | 8 | **95.8** | 100.0 · 100.0 · 87.5 | 12.5 |
| Category-balanced mean | 92 | **90.2** | 91.5 · 89.8 · 89.4 | 2.1 |

Items with an identical score in every run: **84/92**

## Usage and timing

| Metric | Average (counts: total) | Per run |
|---|---:|---|
| Wall clock | **29m 00s** | 29m 16s · 29m 04s · 28m 40s |
| Summed request time | **3h 38m 22s** | 3h 42m 52s · 3h 35m 33s · 3h 36m 40s |
| Completion tokens | **483,880** | 489,577 · 487,842 · 474,221 |
| …of which reasoning | **459,253** | 466,285 · 462,715 · 448,758 |
| Prompt tokens | **47,762** | 47,762 · 47,762 · 47,762 |
| Output tokens/s (completion ÷ request time) | **36.9** | 36.6 · 37.7 · 36.5 |
| Typical request time (s) | **69.4** | 72.2 · 66.7 · 69.1 |
| Request errors | **0** | 0 · 0 · 0 |
| Hit the token limit | **25** | 9 · 10 · 6 |
| …of which gave no answer (all reasoning) | **24** | 9 · 9 · 6 |
| Stopped without an answer | **0** | 0 · 0 · 0 |

## Missing or cut-off answers (max_tokens = 65536)

These lose points because of the token limit or an empty reply, not necessarily because of a wrong answer. For token-limit cases, try a higher `--max-tokens` or a lower reasoning level.

| Item | Run | Output tokens | What happened |
|---|---:|---:|---|
| A07 | 1 | 16,384 | token limit reached while still reasoning, no answer written |
| A07 | 2 | 16,384 | token limit reached while still reasoning, no answer written |
| A18 | 1 | 16,384 | token limit reached while still reasoning, no answer written |
| A18 | 2 | 16,384 | token limit reached while still reasoning, no answer written |
| A18 | 3 | 16,384 | token limit reached while still reasoning, no answer written |
| A19 | 1 | 16,384 | token limit reached while still reasoning, no answer written |
| A19 | 2 | 16,384 | token limit reached while still reasoning, no answer written |
| A19 | 3 | 16,384 | token limit reached while still reasoning, no answer written |
| A20 | 1 | 16,384 | token limit reached while still reasoning, no answer written |
| A20 | 2 | 16,384 | token limit reached while still reasoning, no answer written |
| A20 | 3 | 16,384 | token limit reached while still reasoning, no answer written |
| C17 | 1 | 16,384 | token limit reached while still reasoning, no answer written |
| C17 | 2 | 16,384 | token limit reached while still reasoning, no answer written |
| C17 | 3 | 16,384 | token limit reached while still reasoning, no answer written |
| C18 | 1 | 16,384 | token limit reached while still reasoning, no answer written |
| C19 | 2 | 16,384 | token limit reached partway through the answer |
| E10 | 1 | 16,384 | token limit reached while still reasoning, no answer written |
| E10 | 2 | 16,384 | token limit reached while still reasoning, no answer written |
| E10 | 3 | 16,384 | token limit reached while still reasoning, no answer written |
| E11 | 1 | 16,384 | token limit reached while still reasoning, no answer written |
| E11 | 2 | 16,384 | token limit reached while still reasoning, no answer written |
| E11 | 3 | 16,384 | token limit reached while still reasoning, no answer written |
| F08 | 1 | 16,384 | token limit reached while still reasoning, no answer written |
| F08 | 2 | 16,384 | token limit reached while still reasoning, no answer written |
| F09 | 2 | 16,384 | token limit reached while still reasoning, no answer written |

## Items (score 0–1)

| ID | Title | Average | Per run |
|---|---|---:|---|
| A01 | TVS selection against a 60 V converter | **1.00** | 1.00 · 1.00 · 1.00 |
| A02 | P-channel MOSFET reverse-battery protection | **1.00** | 1.00 · 1.00 · 1.00 |
| A03 | LDO dissipation and junction temperature | **1.00** | 1.00 · 1.00 · 1.00 |
| A04 | NPN relay driver base resistor | **1.00** | 1.00 · 1.00 · 1.00 |
| A05 | Analog switch resistance in a resistance-measurement path | **1.00** | 1.00 · 1.00 · 1.00 |
| A06 | Digital potentiometer as a rheostat | **1.00** | 1.00 · 1.00 · 1.00 |
| A07 | High-resistance ground fault | **0.33** | 0.00 · 0.00 · 1.00 |
| A08 | Voltage-drop survey of a motor circuit | **1.00** | 1.00 · 1.00 · 1.00 |
| A09 | INA226 calibration | **1.00** | 1.00 · 1.00 · 1.00 |
| A10 | Voltage divider into a 12-bit ADC | **1.00** | 1.00 · 1.00 · 1.00 |
| A11 | I2C pull-up resistor window | **1.00** | 1.00 · 1.00 · 1.00 |
| A12 | RC debounce timing | **1.00** | 1.00 · 1.00 · 1.00 |
| A13 | Wi-Fi module PCB antenna layout rules | **0.96** | 1.00 · 0.88 · 1.00 |
| A14 | Unbalanced Wheatstone bridge | **1.00** | 1.00 · 1.00 · 1.00 |
| A15 | Closest E24 resistor pair for a gain | **1.00** | 1.00 · 1.00 · 1.00 |
| A16 | NTC thermistor through a divider and ADC | **1.00** | 1.00 · 1.00 · 1.00 |
| A17 | Buck converter inductor and mode check | **1.00** | 1.00 · 1.00 · 1.00 |
| A18 | Five-node network with a dependent source | **0.00** | 0.00 · 0.00 · 0.00 |
| A19 | Three CRCs over one frame | **0.00** | 0.00 · 0.00 · 0.00 |
| A20 | Oscillator with a switched charge path and a supply step | **0.00** | 0.00 · 0.00 · 0.00 |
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
| B11 | Ravigneaux gearset ratios and element speeds | **1.00** | 1.00 · 1.00 · 1.00 |
| B12 | Three simultaneous faults from voltage readings | **1.00** | 1.00 · 1.00 · 1.00 |
| C01 | Projectile launch angles (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C02 | Color utilities (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C03 | Destructible terrain crater (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C04 | Cost-band summary with Decimal (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C05 | KiCad DRC report summary (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C06 | Latest in-stock price per part (SQLite) | **1.00** | 1.00 · 1.00 · 1.00 |
| C07 | Inventory snapshot diff (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C08 | JWT claim authorization (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C09 | Relay bank with interlocks over MCP23017 (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| C10 | Non-blocking intermittent fault timer (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| C11 | Notification retry and duration formatting (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C12 | Rocket part validation (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C13 | Safe formula evaluator (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C14 | OBD-II ISO-TP response decoder (Python) | **0.91** | 0.91 · 0.91 · 0.91 |
| C15 | Service-bay scheduler simulation (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C16 | Fixed-point PID controller (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| C17 | Spreadsheet engine with cycles (Python) | **0.00** | 0.00 · 0.00 · 0.00 |
| C18 | Recurring schedule expansion (TypeScript) | **0.67** | 0.00 · 1.00 · 1.00 |
| C19 | Aligned memory pool with resize (C++) | **0.67** | 1.00 · 0.00 · 1.00 |
| C20 | Last-in first-out stock costing (SQL) | **1.00** | 1.00 · 1.00 · 1.00 |
| D01 | Async loop that never waits (JavaScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D02 | Quantity price breaks (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| D03 | Projectile update that skips and mutates (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D04 | Timer rollover and counter overflow (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| D05 | Out-of-order search responses (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D06 | Writer GP% averaging bug (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| D07 | Shift hours across DST (Python) | **0.85** | 1.00 · 1.00 · 0.56 |
| D08 | Splitting a payment by weight (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D09 | Moving-average filter (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| D10 | Async cache with races (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D11 | Streaming CSV parser (Python) | **0.67** | 1.00 · 1.00 · 0.00 |
| D12 | Serial packet decoder that loses sync (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| E01 | Simple vs. revenue-weighted GP% | **1.00** | 1.00 · 1.00 · 1.00 |
| E02 | Cost-band contribution and shortfall | **1.00** | 1.00 · 1.00 · 1.00 |
| E03 | Margin vs. markup | **1.00** | 1.00 · 1.00 · 1.00 |
| E04 | Pricing through a customer discount | **1.00** | 1.00 · 1.00 · 1.00 |
| E05 | Billing efficiency and labor GP | **1.00** | 1.00 · 1.00 · 1.00 |
| E06 | Blended GP target | **1.00** | 1.00 · 1.00 · 1.00 |
| E07 | Inventory ledger: FIFO vs moving average | **1.00** | 1.00 · 1.00 · 1.00 |
| E08 | Cost-plus pricing matrix with .99 endings | **1.00** | 1.00 · 1.00 · 1.00 |
| E09 | Inventory turns and GMROI | **1.00** | 1.00 · 1.00 · 1.00 |
| E10 | Loan schedule with a rate change and a missed payment | **0.00** | 0.00 · 0.00 · 0.00 |
| E11 | Most profitable order under constraints | **0.00** | 0.00 · 0.00 · 0.00 |
| F01 | Strict JSON record from prose | **1.00** | 1.00 · 1.00 · 1.00 |
| F02 | Constrained shop email | **1.00** | 1.00 · 1.00 · 1.00 |
| F03 | Kid-friendly science card | **1.00** | 1.00 · 1.00 · 1.00 |
| F04 | Requirements and traceability package | **1.00** | 1.00 · 1.00 · 1.00 |
| F05 | Data transform to exact CSV | **1.00** | 1.00 · 1.00 · 1.00 |
| F06 | Shop schedule with constraints (optimal makespan) | **1.00** | 1.00 · 1.00 · 1.00 |
| F07 | Exact word counts and acrostic | **1.00** | 1.00 · 1.00 · 1.00 |
| F08 | Character-exact acrostic instructions | **0.00** | 0.00 · 0.00 · 0.00 |
| F09 | Shortest project schedule with shared resources | **0.67** | 1.00 · 0.00 · 1.00 |
| G01 | Class points calculation | **1.00** | 1.00 · 1.00 · 1.00 |
| G02 | Fictional catalog lookup with abstention | **1.00** | 1.00 · 1.00 · 1.00 |
| G03 | Compute what is supported, abstain on the rest | **1.00** | 1.00 · 1.00 · 1.00 |
| G04 | Applying a rulebook excerpt | **1.00** | 1.00 · 1.00 · 1.00 |
| G05 | Technical inspection with interacting rules | **1.00** | 1.00 · 1.00 · 1.00 |
| G06 | Conflicting service information | **1.00** | 1.00 · 1.00 · 1.00 |
| G07 | Championship standings under a full rulebook | **0.67** | 1.00 · 1.00 · 0.00 |
| G08 | True, false or cannot be determined | **1.00** | 1.00 · 1.00 · 1.00 |

## What was missed (check or test name × number of runs it failed in)

- **A07**: current_a num 2.6037735849056607 ±0.01 or ±0.1% ×2; fault_power_w num 5.42370950516198 ±0.01 or ±0.1% ×2; ground_drop_v num 2.0830188679245287 ±0.01 or ±0.1% ×2; load_power_pct_of_normal num 72.08971164115343 ±0.01 or ±0.1% ×2; load_power_w num 30.50836596653614 ±0.01 or ±0.1% ×2; load_voltage_v num 11.716981132075473 ±0.01 or ±0.1% ×2; … +1 more
- **A13**: S8 classified correct ×1
- **A18**: dependent_source_ma num 1.2237449606948285 ±0.002 or ±0.4% ×3; supply_power_mw num 268.08921427142116 ±0.002 or ±0.4% ×3; v1 num 12.829616072024118 ±0.002 or ±0.4% ×3; v2 num 7.030435326607608 ±0.002 or ±0.4% ×3; v3 num 5.850169152956118 ±0.002 or ±0.4% ×3; v4 num 4.582945405217951 ±0.002 or ±0.4% ×3; … +1 more
- **A19**: crc16_ccitt enum '9319' ×3; crc16_modbus enum '0ADF' ×3; crc8 enum '12' ×3
- **A20**: charge1_end_ms num 12.01596218165745 ±0.005 or ±0.4% ×3; charge3_end_ms num 49.30818494034906 ±0.005 or ±0.4% ×3; charge6_end_ms num 139.37939201991156 ±0.005 or ±0.4% ×3; v_at_120ms num 4.125396928757191 ±0.005 or ±0.4% ×3; v_at_60ms num 2.64336743522176 ±0.005 or ±0.4% ×3
- **C14**: multi_frame ×3
- **C17**: [extract] ×3
- **C18**: [extract] ×1
- **C19**: [extract] ×1
- **D07**: ambiguous_time_uses_first_occurrence ×1; fall_back_is_longer ×1; multi_day_counts_days ×1; spring_forward_is_shorter ×1
- **D11**: blank_lines_versus_empty_fields ×1; byte_order_mark_only_at_the_start ×1; escaped_quotes ×1; quote_inside_plain_field_is_literal ×1; quoted_delimiters_and_newlines ×1; quoted_empty_field_at_end ×1; … +1 more
- **E10**: balance_after_month_16 num 27785.34 ±0.004 ×3; first_payment num 1510.84 ±0.004 ×3; second_payment num 1391.76 ±0.004 ×3; total_interest_16_months num 3567.54 ±0.004 ×3
- **E11**: goods_cost num 1326.4 ±0.004 ×3; profit num 905.4 ±0.004 ×3; units.P1 int 0 ×3; units.P2 int 10 ×3; units.P3 int 120 ×3; units.P4 int 0 ×3; … +1 more
- **F08**: the letter s never appears ×3; contains caliper, rotor and fluid ×2; every line has exactly 7 words ×2; every line is exactly 40 characters ×2; exactly 5 lines ×2; first letters spell BRAKE ×2; … +2 more
- **F09**: reported makespan is right ×1; schedule is valid and has the minimum finish time ×1
- **G07**: final_order list ['Cruz', 'Boyd', 'Egan', 'Diaz', 'Ibsen', 'Jung', 'Frey', 'Hart', 'Gale', 'Ames'] ×1; team_totals.Dart num 142.5 ±0.001 ×1; team_totals.Echo num 150.5 ±0.001 ×1; totals.Diaz num 76.0 ±0.001 ×1; totals.Egan num 76.0 ±0.001 ×1

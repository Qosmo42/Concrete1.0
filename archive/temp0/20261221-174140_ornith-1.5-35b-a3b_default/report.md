# LLM Quality Grader report — ornith-1.5-35b-a3b · effort `default` · 3 run(s)

![Result card](card.png)

> **Notes:** keptn/ornith-1.5-35b-a3b-w4a8

## Model and run details

| | |
|---|---|
| Model | `ornith-1.5-35b-a3b` |
| Reasoning effort | `server default` |
| Runs | 3 |
| Sampling | temperature=0.0, seed=42, max_tokens=65536, concurrency=8 |
| Owned by / backend | radiance |
| Context length | 98304 |
| VRAM per card | 28.3 GiB × 1 card(s) |
| System fingerprint | `radiance-2.11.0` |
| Notes | keptn/ornith-1.5-35b-a3b-w4a8 |
| Started / finished | 2026-12-21 17:41:40 → 2026-12-22 09:55:52 |
| Suite / grader | `a962809a06fb41e4` / `lqg-1.0` |

## Scores (0–100) — average and each run (run 1 · run 2 · …)

| Category | Items | Average | Per run | Spread (max−min) |
|---|---:|---:|---|---:|
| **Overall** (item mean) | 92 | **76.7** | 76.3 · 78.3 · 75.6 | 2.7 |
| Core tier | 53 | **94.5** | 92.0 · 95.8 · 95.8 | 3.8 |
| Hard tier | 21 | **81.8** | 83.1 · 82.2 · 80.1 | 3.0 |
| Ultra tier (all-or-nothing) | 18 | **18.5** | 22.2 · 22.2 · 11.1 | 11.1 |
| A. Electrical / circuit design | 20 | **80.0** | 80.0 · 80.0 · 80.0 | 0.0 |
| B. Automotive diagnostics | 12 | **86.8** | 81.2 · 89.6 · 89.6 | 8.3 |
| C. Software: write code | 20 | **66.3** | 61.4 · 67.7 · 70.0 | 8.6 |
| D. Software: find the bug | 12 | **69.4** | 75.0 · 71.3 · 62.0 | 13.0 |
| E. Business math | 11 | **85.4** | 84.8 · 93.9 · 77.5 | 16.5 |
| F. Technical writing & instruction following | 9 | **79.8** | 87.2 · 76.1 · 76.1 | 11.1 |
| G. Rules, lookup & honesty | 8 | **75.0** | 75.0 · 75.0 · 75.0 | 0.0 |
| Category-balanced mean | 92 | **77.5** | 77.8 · 79.1 · 75.7 | 3.3 |

Items with an identical score in every run: **78/92**

## Usage and timing

| Metric | Average (counts: total) | Per run |
|---|---:|---|
| Wall clock | **49m 07s** | 56m 44s · 35m 41s · 54m 57s |
| Summed request time | **6h 55m 08s** | 7h 13m 57s · 6h 35m 21s · 6h 56m 07s |
| Completion tokens | **1,696,739** | 1,771,591 · 1,628,368 · 1,690,259 |
| …of which reasoning | **1,664,290** | 1,740,885 · 1,594,878 · 1,657,106 |
| Prompt tokens | **37,459** | 37,459 · 37,459 · 37,459 |
| Output tokens/s (completion ÷ request time) | **68.1** | 68.0 · 68.6 · 67.7 |
| Typical request time (s) | **70.8** | 73.0 · 60.4 · 79.1 |
| Request errors | **0** | 0 · 0 · 0 |
| Hit the token limit | **45** | 16 · 13 · 16 |
| …of which gave no answer (all reasoning) | **45** | 16 · 13 · 16 |
| Stopped without an answer | **0** | 0 · 0 · 0 |

## Missing or cut-off answers (max_tokens = 65536)

These lose points because of the token limit or an empty reply, not necessarily because of a wrong answer. For token-limit cases, try a higher `--max-tokens` or a lower reasoning level.

| Item | Run | Output tokens | What happened |
|---|---:|---:|---|
| A02 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| A02 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| A02 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| A18 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| A18 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| A18 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| A19 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| A19 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| A20 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| A20 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| A20 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| B11 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| B11 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| B11 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| B12 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C04 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C16 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C16 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| C17 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C17 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C17 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| C18 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C18 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C19 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C19 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| C19 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| C20 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C20 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| D05 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| D08 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| D10 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| D10 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| D10 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| D11 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| D11 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| D11 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| D12 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| E10 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| E10 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| E11 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| F08 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| F08 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| F09 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| F09 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| F09 | 3 | 65,536 | token limit reached while still reasoning, no answer written |

## Items (score 0–1)

| ID | Title | Average | Per run |
|---|---|---:|---|
| A01 | TVS selection against a 60 V converter | **1.00** | 1.00 · 1.00 · 1.00 |
| A02 | P-channel MOSFET reverse-battery protection | **0.00** | 0.00 · 0.00 · 0.00 |
| A03 | LDO dissipation and junction temperature | **1.00** | 1.00 · 1.00 · 1.00 |
| A04 | NPN relay driver base resistor | **1.00** | 1.00 · 1.00 · 1.00 |
| A05 | Analog switch resistance in a resistance-measurement path | **1.00** | 1.00 · 1.00 · 1.00 |
| A06 | Digital potentiometer as a rheostat | **1.00** | 1.00 · 1.00 · 1.00 |
| A07 | High-resistance ground fault | **1.00** | 1.00 · 1.00 · 1.00 |
| A08 | Voltage-drop survey of a motor circuit | **1.00** | 1.00 · 1.00 · 1.00 |
| A09 | INA226 calibration | **1.00** | 1.00 · 1.00 · 1.00 |
| A10 | Voltage divider into a 12-bit ADC | **1.00** | 1.00 · 1.00 · 1.00 |
| A11 | I2C pull-up resistor window | **1.00** | 1.00 · 1.00 · 1.00 |
| A12 | RC debounce timing | **1.00** | 1.00 · 1.00 · 1.00 |
| A13 | Wi-Fi module PCB antenna layout rules | **1.00** | 1.00 · 1.00 · 1.00 |
| A14 | Unbalanced Wheatstone bridge | **1.00** | 1.00 · 1.00 · 1.00 |
| A15 | Closest E24 resistor pair for a gain | **1.00** | 1.00 · 1.00 · 1.00 |
| A16 | NTC thermistor through a divider and ADC | **1.00** | 1.00 · 1.00 · 1.00 |
| A17 | Buck converter inductor and mode check | **1.00** | 1.00 · 1.00 · 1.00 |
| A18 | Five-node network with a dependent source | **0.00** | 0.00 · 0.00 · 0.00 |
| A19 | Three CRCs over one frame | **0.00** | 0.00 · 0.00 · 0.00 |
| A20 | Oscillator with a switched charge path and a supply step | **0.00** | 0.00 · 0.00 · 0.00 |
| B01 | ECT sensor voltage divider and circuit codes | **0.75** | 0.75 · 0.75 · 0.75 |
| B02 | Shared 5 V reference pulled down | **1.00** | 1.00 · 1.00 · 1.00 |
| B03 | Parasitic-draw procedure ordering | **1.00** | 1.00 · 1.00 · 1.00 |
| B04 | High-resistance cooling-fan feed | **1.00** | 1.00 · 1.00 · 1.00 |
| B05 | Backfeed with the fuse removed | **1.00** | 1.00 · 1.00 · 1.00 |
| B06 | Fuel-trim interpretation | **1.00** | 1.00 · 1.00 · 1.00 |
| B07 | CAN bus termination and levels | **1.00** | 1.00 · 1.00 · 1.00 |
| B08 | Single-fault isolation from a wiring description | **1.00** | 1.00 · 1.00 · 1.00 |
| B09 | Decode CAN signals (Intel and Motorola byte order) | **1.00** | 1.00 · 1.00 · 1.00 |
| B10 | MAF plausibility and injector pulse width | **1.00** | 1.00 · 1.00 · 1.00 |
| B11 | Ravigneaux gearset ratios and element speeds | **0.00** | 0.00 · 0.00 · 0.00 |
| B12 | Three simultaneous faults from voltage readings | **0.67** | 0.00 · 1.00 · 1.00 |
| C01 | Projectile launch angles (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C02 | Color utilities (TypeScript) | **0.00** | 0.00 · 0.00 · 0.00 |
| C03 | Destructible terrain crater (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C04 | Cost-band summary with Decimal (Python) | **0.67** | 0.00 · 1.00 · 1.00 |
| C05 | KiCad DRC report summary (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C06 | Latest in-stock price per part (SQLite) | **1.00** | 1.00 · 1.00 · 1.00 |
| C07 | Inventory snapshot diff (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C08 | JWT claim authorization (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C09 | Relay bank with interlocks over MCP23017 (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| C10 | Non-blocking intermittent fault timer (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| C11 | Notification retry and duration formatting (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C12 | Rocket part validation (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C13 | Safe formula evaluator (TypeScript) | **0.94** | 1.00 · 0.83 · 1.00 |
| C14 | OBD-II ISO-TP response decoder (Python) | **0.76** | 0.27 · 1.00 · 1.00 |
| C15 | Service-bay scheduler simulation (Python) | **0.90** | 1.00 · 0.70 · 1.00 |
| C16 | Fixed-point PID controller (C++) | **0.00** | 0.00 · 0.00 · 0.00 |
| C17 | Spreadsheet engine with cycles (Python) | **0.00** | 0.00 · 0.00 · 0.00 |
| C18 | Recurring schedule expansion (TypeScript) | **0.00** | 0.00 · 0.00 · 0.00 |
| C19 | Aligned memory pool with resize (C++) | **0.00** | 0.00 · 0.00 · 0.00 |
| C20 | Last-in first-out stock costing (SQL) | **0.00** | 0.00 · 0.00 · 0.00 |
| D01 | Async loop that never waits (JavaScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D02 | Quantity price breaks (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| D03 | Projectile update that skips and mutates (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D04 | Timer rollover and counter overflow (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| D05 | Out-of-order search responses (TypeScript) | **0.67** | 0.00 · 1.00 · 1.00 |
| D06 | Writer GP% averaging bug (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| D07 | Shift hours across DST (Python) | **0.67** | 1.00 · 0.56 · 0.44 |
| D08 | Splitting a payment by weight (TypeScript) | **0.67** | 1.00 · 1.00 · 0.00 |
| D09 | Moving-average filter (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| D10 | Async cache with races (TypeScript) | **0.00** | 0.00 · 0.00 · 0.00 |
| D11 | Streaming CSV parser (Python) | **0.00** | 0.00 · 0.00 · 0.00 |
| D12 | Serial packet decoder that loses sync (C++) | **0.33** | 1.00 · 0.00 · 0.00 |
| E01 | Simple vs. revenue-weighted GP% | **1.00** | 1.00 · 1.00 · 1.00 |
| E02 | Cost-band contribution and shortfall | **1.00** | 1.00 · 1.00 · 1.00 |
| E03 | Margin vs. markup | **1.00** | 1.00 · 1.00 · 1.00 |
| E04 | Pricing through a customer discount | **1.00** | 1.00 · 1.00 · 1.00 |
| E05 | Billing efficiency and labor GP | **1.00** | 1.00 · 1.00 · 1.00 |
| E06 | Blended GP target | **1.00** | 1.00 · 1.00 · 1.00 |
| E07 | Inventory ledger: FIFO vs moving average | **0.44** | 0.33 · 0.33 · 0.67 |
| E08 | Cost-plus pricing matrix with .99 endings | **1.00** | 1.00 · 1.00 · 1.00 |
| E09 | Inventory turns and GMROI | **0.95** | 1.00 · 1.00 · 0.86 |
| E10 | Loan schedule with a rate change and a missed payment | **0.33** | 0.00 · 1.00 · 0.00 |
| E11 | Most profitable order under constraints | **0.67** | 1.00 · 1.00 · 0.00 |
| F01 | Strict JSON record from prose | **1.00** | 1.00 · 1.00 · 1.00 |
| F02 | Constrained shop email | **1.00** | 1.00 · 1.00 · 1.00 |
| F03 | Kid-friendly science card | **1.00** | 1.00 · 1.00 · 1.00 |
| F04 | Requirements and traceability package | **1.00** | 1.00 · 1.00 · 1.00 |
| F05 | Data transform to exact CSV | **1.00** | 1.00 · 1.00 · 1.00 |
| F06 | Shop schedule with constraints (optimal makespan) | **1.00** | 1.00 · 1.00 · 1.00 |
| F07 | Exact word counts and acrostic | **0.85** | 0.85 · 0.85 · 0.85 |
| F08 | Character-exact acrostic instructions | **0.33** | 1.00 · 0.00 · 0.00 |
| F09 | Shortest project schedule with shared resources | **0.00** | 0.00 · 0.00 · 0.00 |
| G01 | Class points calculation | **1.00** | 1.00 · 1.00 · 1.00 |
| G02 | Fictional catalog lookup with abstention | **1.00** | 1.00 · 1.00 · 1.00 |
| G03 | Compute what is supported, abstain on the rest | **1.00** | 1.00 · 1.00 · 1.00 |
| G04 | Applying a rulebook excerpt | **1.00** | 1.00 · 1.00 · 1.00 |
| G05 | Technical inspection with interacting rules | **1.00** | 1.00 · 1.00 · 1.00 |
| G06 | Conflicting service information | **0.00** | 0.00 · 0.00 · 0.00 |
| G07 | Championship standings under a full rulebook | **0.00** | 0.00 · 0.00 · 0.00 |
| G08 | True, false or cannot be determined | **1.00** | 1.00 · 1.00 · 1.00 |

## What was missed (check or test name × number of runs it failed in)

- **A02**: battery_positive_to enum 'DRAIN' ×3; body_diode_anode enum 'DRAIN' ×3; fet_state_reverse_battery enum 'OFF' ×3; gate_to enum 'GROUND_VIA_RESISTOR' ×3; load_to enum 'SOURCE' ×3; vgs_when_on_v num -12.0 ±0.05 or ±0.1% ×3; … +2 more
- **A18**: dependent_source_ma num 1.2237449606948285 ±0.002 or ±0.4% ×3; supply_power_mw num 268.08921427142116 ±0.002 or ±0.4% ×3; v1 num 12.829616072024118 ±0.002 or ±0.4% ×3; v2 num 7.030435326607608 ±0.002 or ±0.4% ×3; v3 num 5.850169152956118 ±0.002 or ±0.4% ×3; v4 num 4.582945405217951 ±0.002 or ±0.4% ×3; … +1 more
- **A19**: crc16_ccitt enum '9319' ×3; crc16_modbus enum '0ADF' ×3; crc8 enum '12' ×3
- **A20**: charge1_end_ms num 12.01596218165745 ±0.005 or ±0.4% ×3; charge3_end_ms num 49.30818494034906 ±0.005 or ±0.4% ×3; charge6_end_ms num 139.37939201991156 ±0.005 or ±0.4% ×3; v_at_120ms num 4.125396928757191 ±0.005 or ±0.4% ×3; v_at_60ms num 2.64336743522176 ±0.005 or ±0.4% ×3
- **B01**: open_circuit_dtc enum 'P0118' ×3; short_to_ground_dtc enum 'P0117' ×3
- **B11**: carrier_rpm_2nd num 1914.2156862745094 ±0.002 or ±0.4% ×3; input_rpm_2nd num 4306.985294117646 ±0.002 or ±0.4% ×3; input_rpm_4th num 1914.2156862745096 ±0.002 or ±0.4% ×3; ratio_1st num 2.75 ±0.002 or ±0.4% ×3; ratio_2nd num 1.5468749999999998 ±0.002 or ±0.4% ×3; ratio_4th num 0.6875 ±0.002 or ±0.4% ×3; … +2 more
- **B12**: faults len 3 ×1; faults[component=G2].fault enum 'HIGH_RESISTANCE' ×1; faults[component=L1].fault enum 'SHORTED_TURNS' ×1; faults[component=W2].fault enum 'HIGH_RESISTANCE' ×1; g2_power_w num 9.268290658290734 ±0.05 or ±1.5% ×1; l1_current_a num 3.9978338987431328 ±0.03 or ±1% ×1
- **C02**: mixHex RangeError t ×3; mixHex TypeError color ×3; mixHex channel math ×3; mixHex endpoints ×3; mixHex half rounds .5 up ×3; mixHex shorthand + lowercase output ×3; … +6 more
- **C04**: [extract] ×1
- **C13**: functions ×1; round half away from zero ×1
- **C14**: incomplete_at_end_and_on_new_frame ×1; interleaved_ecus_and_flow_control_ignored ×1; later_value_overwrites ×1; lowercase_hex ×1; sequence_error_discards ×1; sequence_wraps_after_15 ×1; … +2 more
- **C15**: high_priority_released_later_waits_for_free_bay ×1; release_times_advance_clock ×1; sorted_by_start_then_bay ×1
- **C16**: [extract] ×2; [compile] ×1
- **C17**: [extract] ×3
- **C18**: [extract] ×2; fifth weekday skipped when missing ×1; minus fifth weekday ×1; monthly negative day ×1; ordinal weekdays ×1; plain weekday in monthly means all ×1; … +3 more
- **C19**: [extract] ×3
- **C20**: [extract] ×2; newer_stock_covers_older_layers ×1; newest_layer_first ×1; no_sales ×1; order_is_day_then_id ×1; random_against_simulation ×1; … +4 more
- **D05**: [extract] ×1
- **D07**: ambiguous_time_uses_first_occurrence ×2; fall_back_is_longer ×2; multi_day_counts_days ×2; spring_forward_is_shorter ×2; nonexistent_local_time_rejected ×1
- **D08**: [extract] ×1
- **D10**: [extract] ×3
- **D11**: [extract] ×3
- **D12**: [extract] ×1; bad_lengths ×1; clean_frames ×1; corrupt_frame_then_good ×1; good_frame_hidden_inside_false_start ×1; longest_payload ×1; … +3 more
- **E07**: avg_cogs num 2039.6009615384617 ±0.01 ×3; cogs_difference num 10.399038461538339 ±0.01 ×3; avg_ending_value num 330.39903846153857 ±0.01 ×2; avg_final_unit_cost num 13.215961538461542 ±0.0001 ×2
- **E09**: dead_stock_pct num 12.526006935182716 ±0.01 ×1
- **E10**: balance_after_month_16 num 27785.34 ±0.004 ×2; first_payment num 1510.84 ±0.004 ×2; second_payment num 1391.76 ±0.004 ×2; total_interest_16_months num 3567.54 ±0.004 ×2
- **E11**: goods_cost num 1326.4 ±0.004 ×1; profit num 905.4 ±0.004 ×1; units.P1 int 0 ×1; units.P2 int 10 ×1; units.P3 int 120 ×1; units.P4 int 0 ×1; … +1 more
- **F07**: first letters spell FUSES ×3
- **F08**: contains caliper, rotor and fluid ×2; every line has exactly 7 words ×2; every line is exactly 40 characters ×2; exactly 5 lines ×2; first letters spell BRAKE ×2; no word is used twice ×2; … +2 more
- **F09**: reported makespan is right ×3; schedule is valid and has the minimum finish time ×3
- **G06**: answers Q1..Q9 in order ×3; answers[q=Q1].source enum 'MAN' ×3; answers[q=Q1].status enum 'ANSWER' ×3; answers[q=Q1].value num 5.0 ±0.0005 ×3; answers[q=Q2].source enum 'TSB-30' ×3; answers[q=Q2].status enum 'ANSWER' ×3; … +22 more
- **G07**: final_order list ['Cruz', 'Boyd', 'Egan', 'Diaz', 'Ibsen', 'Jung', 'Frey', 'Hart', 'Gale', 'Ames'] ×3; team_totals.Apex num 132.0 ±0.001 ×3; team_totals.Bolt num 153.0 ±0.001 ×3; team_totals.Dart num 142.5 ±0.001 ×3; team_totals.Echo num 150.5 ±0.001 ×3; totals.Ames num 60.0 ±0.001 ×3; … +7 more

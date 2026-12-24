# LLM Quality Grader report — qwen4-35b-a3b · effort `none` · 3 run(s)

![Result card](card.png)

> **Notes:** davetha IQ4R radiance model on Brilliance 0.4.1

## Model and run details

| | |
|---|---|
| Model | `qwen4-35b-a3b` |
| Reasoning effort | `none` |
| Runs | 3 |
| Sampling | temperature=0.0, seed=42, max_tokens=65536, concurrency=4 |
| Owned by / backend | radiance |
| Context length | 200000 |
| Supported efforts | none, minimal, low, high, xhigh |
| VRAM per card | 29.8 GiB × 1 card(s) |
| System fingerprint | `radiance-2.6.0` |
| Notes | davetha IQ4R radiance model on Brilliance 0.4.1 |
| Started / finished | 2026-12-21 10:20:43 → 2026-12-22 08:18:25 |
| Suite / grader | `a962809a06fb41e4` / `lqg-1.0` |

## Scores (0–100) — average and each run (run 1 · run 2 · …)

| Category | Items | Average | Per run | Spread (max−min) |
|---|---:|---:|---|---:|
| **Overall** (item mean) | 92 | **67.7** | 66.4 · 70.6 · 66.2 | 4.5 |
| Core tier | 53 | **91.7** | 91.5 · 91.7 · 91.8 | 0.3 |
| Hard tier | 21 | **62.2** | 59.9 · 68.5 · 58.0 | 10.5 |
| Ultra tier (all-or-nothing) | 18 | **3.7** | 0.0 · 11.1 · 0.0 | 11.1 |
| A. Electrical / circuit design | 20 | **60.6** | 61.1 · 62.5 · 58.2 | 4.3 |
| B. Automotive diagnostics | 12 | **66.8** | 70.5 · 66.3 · 63.5 | 6.9 |
| C. Software: write code | 20 | **76.5** | 73.1 · 78.0 · 78.5 | 5.5 |
| D. Software: find the bug | 12 | **74.1** | 71.3 · 79.6 · 71.3 | 8.3 |
| E. Business math | 11 | **66.5** | 66.2 · 66.0 · 67.3 | 1.3 |
| F. Technical writing & instruction following | 9 | **65.5** | 60.3 · 76.1 · 60.3 | 15.8 |
| G. Rules, lookup & honesty | 8 | **59.6** | 56.4 · 65.8 · 56.4 | 9.4 |
| Category-balanced mean | 92 | **67.1** | 65.6 · 70.6 · 65.1 | 5.5 |

Items with an identical score in every run: **67/92**

## Usage and timing

| Metric | Average (counts: total) | Per run |
|---|---:|---|
| Wall clock | **3m 09s** | 4m 28s · 3m 26s · 1m 32s |
| Summed request time | **9m 04s** | 12m 22s · 9m 08s · 5m 42s |
| Completion tokens | **111,005** | 162,863 · 107,788 · 62,364 |
| …of which reasoning | **—** | — · — · — |
| Prompt tokens | **38,655** | 38,655 · 38,655 · 38,655 |
| Output tokens/s (completion ÷ request time) | **199.6** | 219.6 · 196.7 · 182.6 |
| Typical request time (s) | **2.3** | 2.2 · 2.1 · 2.6 |
| Request errors | **0** | 0 · 0 · 0 |
| Hit the token limit | **1** | 1 · 0 · 0 |
| …of which gave no answer (all reasoning) | **0** | 0 · 0 · 0 |
| Stopped without an answer | **0** | 0 · 0 · 0 |

## Missing or cut-off answers (max_tokens = 65536)

These lose points because of the token limit or an empty reply, not necessarily because of a wrong answer. For token-limit cases, try a higher `--max-tokens` or a lower reasoning level.

| Item | Run | Output tokens | What happened |
|---|---:|---:|---|
| E11 | 1 | 65,536 | token limit reached partway through the answer |

## Items (score 0–1)

| ID | Title | Average | Per run |
|---|---|---:|---|
| A01 | TVS selection against a 60 V converter | **1.00** | 1.00 · 1.00 · 1.00 |
| A02 | P-channel MOSFET reverse-battery protection | **0.75** | 0.75 · 0.75 · 0.75 |
| A03 | LDO dissipation and junction temperature | **0.89** | 0.89 · 0.89 · 0.89 |
| A04 | NPN relay driver base resistor | **1.00** | 1.00 · 1.00 · 1.00 |
| A05 | Analog switch resistance in a resistance-measurement path | **1.00** | 1.00 · 1.00 · 1.00 |
| A06 | Digital potentiometer as a rheostat | **1.00** | 1.00 · 1.00 · 1.00 |
| A07 | High-resistance ground fault | **0.95** | 0.86 · 1.00 · 1.00 |
| A08 | Voltage-drop survey of a motor circuit | **0.86** | 0.86 · 0.86 · 0.86 |
| A09 | INA226 calibration | **0.75** | 0.75 · 0.75 · 0.75 |
| A10 | Voltage divider into a 12-bit ADC | **0.71** | 0.86 · 0.43 · 0.86 |
| A11 | I2C pull-up resistor window | **0.47** | 0.60 · 0.60 · 0.20 |
| A12 | RC debounce timing | **0.89** | 0.83 · 0.83 · 1.00 |
| A13 | Wi-Fi module PCB antenna layout rules | **1.00** | 1.00 · 1.00 · 1.00 |
| A14 | Unbalanced Wheatstone bridge | **0.17** | 0.50 · 0.00 · 0.00 |
| A15 | Closest E24 resistor pair for a gain | **0.06** | 0.00 · 0.17 · 0.00 |
| A16 | NTC thermistor through a divider and ADC | **0.33** | 0.11 · 0.78 · 0.11 |
| A17 | Buck converter inductor and mode check | **0.30** | 0.22 · 0.44 · 0.22 |
| A18 | Five-node network with a dependent source | **0.00** | 0.00 · 0.00 · 0.00 |
| A19 | Three CRCs over one frame | **0.00** | 0.00 · 0.00 · 0.00 |
| A20 | Oscillator with a switched charge path and a supply step | **0.00** | 0.00 · 0.00 · 0.00 |
| B01 | ECT sensor voltage divider and circuit codes | **0.46** | 0.50 · 0.38 · 0.50 |
| B02 | Shared 5 V reference pulled down | **1.00** | 1.00 · 1.00 · 1.00 |
| B03 | Parasitic-draw procedure ordering | **1.00** | 1.00 · 1.00 · 1.00 |
| B04 | High-resistance cooling-fan feed | **0.83** | 0.83 · 0.83 · 0.83 |
| B05 | Backfeed with the fuse removed | **1.00** | 1.00 · 1.00 · 1.00 |
| B06 | Fuel-trim interpretation | **1.00** | 1.00 · 1.00 · 1.00 |
| B07 | CAN bus termination and levels | **1.00** | 1.00 · 1.00 · 1.00 |
| B08 | Single-fault isolation from a wiring description | **0.89** | 1.00 · 1.00 · 0.67 |
| B09 | Decode CAN signals (Intel and Motorola byte order) | **0.12** | 0.38 · 0.00 · 0.00 |
| B10 | MAF plausibility and injector pulse width | **0.71** | 0.75 · 0.75 · 0.62 |
| B11 | Ravigneaux gearset ratios and element speeds | **0.00** | 0.00 · 0.00 · 0.00 |
| B12 | Three simultaneous faults from voltage readings | **0.00** | 0.00 · 0.00 · 0.00 |
| C01 | Projectile launch angles (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C02 | Color utilities (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C03 | Destructible terrain crater (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C04 | Cost-band summary with Decimal (Python) | **0.73** | 0.60 · 0.60 · 1.00 |
| C05 | KiCad DRC report summary (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C06 | Latest in-stock price per part (SQLite) | **1.00** | 1.00 · 1.00 · 1.00 |
| C07 | Inventory snapshot diff (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C08 | JWT claim authorization (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C09 | Relay bank with interlocks over MCP23017 (C++) | **0.93** | 1.00 · 1.00 · 0.80 |
| C10 | Non-blocking intermittent fault timer (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| C11 | Notification retry and duration formatting (Python) | **0.98** | 0.93 · 1.00 · 1.00 |
| C12 | Rocket part validation (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C13 | Safe formula evaluator (TypeScript) | **0.69** | 0.08 · 1.00 · 1.00 |
| C14 | OBD-II ISO-TP response decoder (Python) | **0.97** | 1.00 · 1.00 · 0.91 |
| C15 | Service-bay scheduler simulation (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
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
| D07 | Shift hours across DST (Python) | **0.56** | 0.56 · 0.56 · 0.56 |
| D08 | Splitting a payment by weight (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D09 | Moving-average filter (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| D10 | Async cache with races (TypeScript) | **0.00** | 0.00 · 0.00 · 0.00 |
| D11 | Streaming CSV parser (Python) | **0.00** | 0.00 · 0.00 · 0.00 |
| D12 | Serial packet decoder that loses sync (C++) | **0.33** | 0.00 · 1.00 · 0.00 |
| E01 | Simple vs. revenue-weighted GP% | **1.00** | 1.00 · 1.00 · 1.00 |
| E02 | Cost-band contribution and shortfall | **0.92** | 1.00 · 0.75 · 1.00 |
| E03 | Margin vs. markup | **1.00** | 1.00 · 1.00 · 1.00 |
| E04 | Pricing through a customer discount | **1.00** | 1.00 · 1.00 · 1.00 |
| E05 | Billing efficiency and labor GP | **1.00** | 1.00 · 1.00 · 1.00 |
| E06 | Blended GP target | **0.60** | 0.60 · 0.60 · 0.60 |
| E07 | Inventory ledger: FIFO vs moving average | **0.11** | 0.00 · 0.22 · 0.11 |
| E08 | Cost-plus pricing matrix with .99 endings | **0.69** | 0.69 · 0.69 · 0.69 |
| E09 | Inventory turns and GMROI | **1.00** | 1.00 · 1.00 · 1.00 |
| E10 | Loan schedule with a rate change and a missed payment | **0.00** | 0.00 · 0.00 · 0.00 |
| E11 | Most profitable order under constraints | **0.00** | 0.00 · 0.00 · 0.00 |
| F01 | Strict JSON record from prose | **1.00** | 1.00 · 1.00 · 1.00 |
| F02 | Constrained shop email | **0.98** | 1.00 · 0.93 · 1.00 |
| F03 | Kid-friendly science card | **0.89** | 0.89 · 0.89 · 0.89 |
| F04 | Requirements and traceability package | **1.00** | 1.00 · 1.00 · 1.00 |
| F05 | Data transform to exact CSV | **0.50** | 0.50 · 0.50 · 0.50 |
| F06 | Shop schedule with constraints (optimal makespan) | **0.79** | 0.73 · 0.91 · 0.73 |
| F07 | Exact word counts and acrostic | **0.41** | 0.31 · 0.62 · 0.31 |
| F08 | Character-exact acrostic instructions | **0.00** | 0.00 · 0.00 · 0.00 |
| F09 | Shortest project schedule with shared resources | **0.33** | 0.00 · 1.00 · 0.00 |
| G01 | Class points calculation | **1.00** | 1.00 · 1.00 · 1.00 |
| G02 | Fictional catalog lookup with abstention | **1.00** | 1.00 · 1.00 · 1.00 |
| G03 | Compute what is supported, abstain on the rest | **1.00** | 1.00 · 1.00 · 1.00 |
| G04 | Applying a rulebook excerpt | **0.50** | 0.25 · 1.00 · 0.25 |
| G05 | Technical inspection with interacting rules | **0.76** | 0.76 · 0.76 · 0.76 |
| G06 | Conflicting service information | **0.50** | 0.50 · 0.50 · 0.50 |
| G07 | Championship standings under a full rulebook | **0.00** | 0.00 · 0.00 · 0.00 |
| G08 | True, false or cannot be determined | **0.00** | 0.00 · 0.00 · 0.00 |

## What was missed (check or test name × number of runs it failed in)

- **A02**: battery_positive_to enum 'DRAIN' ×3; load_to enum 'SOURCE' ×3
- **A03**: max_current_9v_a num 0.3313840155945419 ±0.001 or ±0.1% ×3
- **A07**: load_power_pct_of_normal num 72.08971164115343 ±0.01 or ±0.1% ×1
- **A08**: motor_terminal_voltage_v num 11.41 ±0.01 or ±0.1% ×3
- **A09**: cal_register int 2560 ×3; shunt_voltage_register_at_4_5a int 18000 ×3
- **A10**: adc_code_at_12v int 3237 ×3; adc_voltage_at_15v num 3.260869565217391 ±0.001 or ±0.1% ×1; input_volts_per_count num 0.0037069597069597075 ±1e-05 or ±0.1% ×1; source_impedance_ohms num 7826.086956521739 ±1.0 or ±0.1% ×1
- **A11**: r_max_ohms num 4720.878083323498 ±1.0 or ±0.1% ×3; rise_time_ns num 995.5775000000002 ±0.5 or ±0.1% ×3; selected_ohms num 4700 ±0.5 or ±0.1% ×1; valid_options_ohms nums [1000, 2200, 4700] ±0.5 or ±0.1% ×1
- **A12**: c_for_5ms_nf num 415.2917725412687 ±0.5 or ±0.1% ×2
- **A14**: galvanometer_ua num -152.90519877675735 ±0.002 or ±0.1% ×3; thevenin_v num -0.3472222222222223 ±0.002 or ±0.1% ×3; va_v num 6.980122324159022 ±0.002 or ±0.1% ×3; vb_v num 7.056574923547401 ±0.002 or ±0.1% ×3; r4_for_balance_ohms num 3300.0 ±0.002 or ±0.1% ×2; thevenin_ohms num 1770.8333333333333 ±0.002 or ±0.1% ×2; … +2 more
- **A15**: g1.error_pct num -0.36014405762304796 ±0.002 or ±0.1% ×3; g1.gain num 7.323529411764706 ±0.0005 or ±0.1% ×3; g1.rf_ohms num 43000 ±0.5 or ±0.1% ×3; g1.rg_ohms num 6800 ±0.5 or ±0.1% ×3; g2.rf_ohms num 12000 ±0.5 or ±0.1% ×3; g2.rg_ohms num 5600 ±0.5 or ±0.1% ×3; … +2 more
- **A16**: code_at_80c = 3633 or 3634 ×3; r_at_80c_ohms num 1270.3202348436205 ±1.0 or ±0.1% ×2; r_ntc_ohms num 5082.8729281767955 ±1.0 or ±0.1% ×2; self_heat_error_c num 0.1815 ±0.001 or ±0.1% ×2; self_heat_power_mw num 0.27225 ±0.001 or ±0.1% ×2; temp_c num 41.04884974563316 ±0.05 or ±0.1% ×2
- **A17**: ccm_boundary_load_a num 0.4398148148148148 ±0.002 or ±0.1% ×3; l_min_uh num 14.660493827160494 ±0.01 or ±0.1% ×3; output_ripple_mv num 21.057800224466895 ±0.05 or ±0.1% ×3; peak_current_a num 3.439814814814815 ±0.002 or ±0.1% ×3; ripple_a num 0.8796296296296297 ±0.002 or ±0.1% ×3; l_selected_uh num 15.0 ±0.01 or ±0.1% ×2
- **A18**: dependent_source_ma num 1.2237449606948285 ±0.002 or ±0.4% ×3; supply_power_mw num 268.08921427142116 ±0.002 or ±0.4% ×3; v1 num 12.829616072024118 ±0.002 or ±0.4% ×3; v2 num 7.030435326607608 ±0.002 or ±0.4% ×3; v3 num 5.850169152956118 ±0.002 or ±0.4% ×3; v4 num 4.582945405217951 ±0.002 or ±0.4% ×3; … +1 more
- **A19**: crc16_ccitt enum '9319' ×3; crc16_modbus enum '0ADF' ×3; crc8 enum '12' ×3
- **A20**: charge1_end_ms num 12.01596218165745 ±0.005 or ±0.4% ×3; charge3_end_ms num 49.30818494034906 ±0.005 or ±0.4% ×3; charge6_end_ms num 139.37939201991156 ±0.005 or ±0.4% ×3; v_at_120ms num 4.125396928757191 ±0.005 or ±0.4% ×3; v_at_60ms num 2.64336743522176 ±0.005 or ±0.4% ×3
- **B01**: open_circuit_dtc enum 'P0118' ×3; short_to_ground_dtc enum 'P0117' ×3; v_0c num 3.954659949622166 ±0.005 or ±0.1% ×3; v_20c num 2.928452579034942 ±0.005 or ±0.1% ×3; v_90c num 0.44123031856462835 ±0.005 or ±0.1% ×1
- **B04**: motor_voltage_v num 8.75 ±0.01 or ±0.1% ×3
- **B08**: scenario_1 enum 'WIRE_87_TO_S2_OPEN' ×1
- **B09**: coolant_temp_c num 46 ±0.01 or ±0.1% ×3; engine_speed_rpm num 3332.5 ±0.01 or ±0.1% ×3; throttle_pct num 63.2 ±0.01 or ±0.1% ×3; torque_nm num -810.5 ±0.01 or ±0.1% ×3; checksum_valid bool False ×2; gear num 14 ±0.01 or ±0.1% ×2
- **B10**: injector_duty_pct num 7.832322118036404 ±0.05 or ±0.1% ×3; injector_pulse_width_ms num 3.7595146166574738 ±0.005 or ±0.1% ×3; fuel_per_cylinder_event_mg num 11.591836734693878 ±0.05 or ±0.1% ×1
- **B11**: carrier_rpm_2nd num 1914.2156862745094 ±0.002 or ±0.4% ×3; input_rpm_2nd num 4306.985294117646 ±0.002 or ±0.4% ×3; input_rpm_4th num 1914.2156862745096 ±0.002 or ±0.4% ×3; ratio_2nd num 1.5468749999999998 ±0.002 or ±0.4% ×3; ratio_4th num 0.6875 ±0.002 or ±0.4% ×3; s1_rpm_4th num 4306.985294117647 ±0.002 or ±0.4% ×3; … +1 more
- **B12**: faults[component=L1].fault enum 'SHORTED_TURNS' ×3; g2_power_w num 9.268290658290734 ±0.05 or ±1.5% ×3; l1_current_a num 3.9978338987431328 ±0.03 or ±1% ×3; faults[component=G2].fault enum 'HIGH_RESISTANCE' ×1; faults[component=W2].fault enum 'HIGH_RESISTANCE' ×1
- **C04**: summary_decimal_types ×2; summary_skipped ×2; summary_totals ×2; summary_weighted_pct ×2
- **C09**: forbidden_pair_rejected_no_writes ×1; write_failure_triggers_failsafe ×1
- **C11**: fmt_hours ×1
- **C13**: ReferenceError unknown names ×1; SyntaxError on malformed ×1; TypeError wrong arity ×1; decimals and variables ×1; functions ×1; nested calls and whitespace ×1; … +5 more
- **C14**: multi_frame ×1
- **C17**: blanks ×3; lazy_if ×3; long_dependency_chain ×3; comparisons ×2; concat_formatting ×2; cycle_through_untaken_branch_and_range ×2; … +11 more
- **C18**: daily byDay skips do not use up count ×2; minus fifth weekday ×2; ordinal weekdays ×2; weekly interval counts Monday weeks ×2; exclude uses the unshifted date ×1; fifth weekday skipped when missing ×1; … +5 more
- **C19**: [compile] ×2; alignment_gap_stays_usable ×1; best_fit_not_first_fit ×1; failed_resize_changes_nothing ×1; many_gaps_stay_fast ×1; random_against_model ×1; … +5 more
- **C20**: order_is_day_then_id ×3; random_against_simulation ×3; newer_stock_covers_older_layers ×2; newest_layer_first ×2; no_sales ×2; same_day_receipt_counts ×2; … +3 more
- **D07**: ambiguous_time_uses_first_occurrence ×3; fall_back_is_longer ×3; multi_day_counts_days ×3; spring_forward_is_shorter ×3
- **D10**: background refresh that throws synchronously ×3; expires at exactly ttl ×2; stale ends at exactly ttl plus stale ×2; concurrent gets share one load ×1; failures reach every waiter and are not cached ×1; get joins a background refresh once the value is dead ×1; … +1 more
- **D11**: blank_lines_versus_empty_fields ×3; crlf_and_lone_cr ×3; escaped_quotes ×3; quoted_empty_field_at_end ×3; rows_are_returned_as_soon_as_they_end ×3; byte_order_mark_only_at_the_start ×2; … +7 more
- **D12**: corrupt_frame_then_good ×2; good_frame_hidden_inside_false_start ×2; random_streams ×2; several_frames_released_at_once ×2; bad_lengths ×1
- **E02**: bands[band=B1].contribution_pp num 5.448670481319421 ±0.01 ×1; bands[band=B2].contribution_pp num 8.659171995960957 ±0.01 ×1; bands[band=B3].contribution_pp num 9.631235274318412 ±0.01 ×1; bands[band=B4].contribution_pp num 11.633254796364861 ±0.01 ×1; bands[band=B5].contribution_pp num 3.222080107707842 ±0.01 ×1
- **E06**: additional_product_gp_needed num 2319.9999999999927 ±0.01 ×3; required_product_gp_pct num 42.833333333333314 ±0.01 ×3
- **E07**: avg_cogs num 2039.6009615384617 ±0.01 ×3; avg_ending_value num 330.39903846153857 ±0.01 ×3; avg_final_unit_cost num 13.215961538461542 ±0.0001 ×3; cogs_difference num 10.399038461538339 ±0.01 ×3; fifo_cogs num 2050.0 ±0.01 ×3; fifo_ending_value num 320.0 ±0.01 ×2; … +1 more
- **E08**: gp_pct num 37.37 ±0.01 ×3; total_cost num 1144.14 ±0.01 ×3; total_retail num 1826.83 ±0.01 ×3
- **E10**: balance_after_month_16 num 27785.34 ±0.004 ×3; first_payment num 1510.84 ±0.004 ×3; second_payment num 1391.76 ±0.004 ×3; total_interest_16_months num 3567.54 ±0.004 ×3
- **E11**: goods_cost num 1326.4 ±0.004 ×3; profit num 905.4 ±0.004 ×3; units.P3 int 120 ×3; units.P5 int 64 ×3; units.P1 int 0 ×2; units.P2 int 10 ×2; … +1 more
- **F02**: exactly three bullet lines starting '- ' ×1
- **F03**: contains 'falling' ×3
- **F05**: row 2 == BRK-1042,2,73.58,49.1 ×3; row 3 == AAA-0001,3,69.66,55.3 ×3; row 5 == FLT-0007,6,44.04,63.9 ×3; row 6 == PMP-2201,1,1.50,1.5 ×3
- **F06**: fully valid schedule with makespan <= 6 (optimal) ×2; reported makespan = latest end ×1
- **F07**: first letters spell FUSES ×3; sentence 3 has exactly 9 words ×3; sentence 4 has exactly 10 words ×3; sentence 5 has exactly 11 words ×3; every sentence ends with a period ×2; no Markdown, lists or line breaks inside the paragraph ×2; … +2 more
- **F08**: every line has exactly 7 words ×3; every line is exactly 40 characters ×3; no word is used twice ×3; the letter s never appears ×3; contains caliper, rotor and fluid ×1
- **F09**: reported makespan is right ×2; schedule is valid and has the minimum finish time ×2
- **G04**: adjusted_laps.51 num 405 ±0.001 ×2; adjusted_laps.7 num 409 ±0.001 ×2; classification list ['7', '12', '23', '51'] ×2; disqualified set ['88'] ×2; penalty_laps.51 num 9 ±0.001 ×2; penalty_laps.7 num 3 ±0.001 ×2; … +1 more
- **G05**: cars.22.penalty_s num 20 ±0.001 ×3; cars.8.penalty_s num 15 ±0.001 ×3; classification list ['14', '3', '8', '60', '22'] ×3
- **G06**: answers[q=Q5].source null None ×3; answers[q=Q5].status enum 'CONFLICT' ×3; answers[q=Q5].value null None ×3; answers[q=Q6].source enum 'TSB-31' ×1; answers[q=Q6].status enum 'ANSWER' ×1; answers[q=Q6].value num 0.04 ±0.0005 ×1
- **G07**: final_order list ['Cruz', 'Boyd', 'Egan', 'Diaz', 'Ibsen', 'Jung', 'Frey', 'Hart', 'Gale', 'Ames'] ×3; team_totals.Apex num 132.0 ±0.001 ×3; team_totals.Bolt num 153.0 ±0.001 ×3; team_totals.Crest num 168.0 ±0.001 ×3; team_totals.Dart num 142.5 ±0.001 ×3; team_totals.Echo num 150.5 ±0.001 ×3; … +10 more
- **G08**: answers list ['FALSE', 'UNDETERMINED', 'UNDETERMINED', 'TRUE', 'UNDETERMINED', 'TRUE', 'UNDETERMINED', 'FALSE', 'TRUE', 'UNDETERMINED', 'UNDETERMINED', 'FALSE'] ×3

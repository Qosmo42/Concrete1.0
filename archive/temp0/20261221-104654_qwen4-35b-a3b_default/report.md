# LLM Quality Grader report — qwen4-35b-a3b · effort `default` · 3 run(s)

![Result card](card.png)

> **Notes:** davetha IQ4R radiance image on Brilliance 0.4.1

## Model and run details

| | |
|---|---|
| Model | `qwen4-35b-a3b` |
| Reasoning effort | `server default` |
| Runs | 3 |
| Sampling | temperature=0.0, seed=42, max_tokens=65536, concurrency=4 |
| Owned by / backend | radiance |
| Context length | 200000 |
| Supported efforts | none, minimal, low, high, xhigh |
| VRAM per card | 29.8 GiB × 1 card(s) |
| System fingerprint | `radiance-2.6.0` |
| Notes | davetha IQ4R radiance image on Brilliance 0.4.1 |
| Started / finished | 2026-12-21 10:46:54 → 2026-12-22 08:18:45 |
| Suite / grader | `a962809a06fb41e4` / `lqg-1.0` |

## Scores (0–100) — average and each run (run 1 · run 2 · …)

| Category | Items | Average | Per run | Spread (max−min) |
|---|---:|---:|---|---:|
| **Overall** (item mean) | 92 | **89.7** | 91.4 · 88.1 · 89.8 | 3.3 |
| Core tier | 53 | **99.3** | 99.9 · 98.0 · 100.0 | 2.0 |
| Hard tier | 21 | **95.0** | 95.9 · 95.8 · 93.4 | 2.5 |
| Ultra tier (all-or-nothing) | 18 | **55.6** | 61.1 · 50.0 · 55.6 | 11.1 |
| A. Electrical / circuit design | 20 | **93.1** | 90.0 · 94.4 · 95.0 | 5.0 |
| B. Automotive diagnostics | 12 | **96.5** | 91.7 · 100.0 · 97.9 | 8.3 |
| C. Software: write code | 20 | **82.9** | 89.2 · 79.6 · 80.0 | 9.5 |
| D. Software: find the bug | 12 | **86.9** | 96.3 · 79.6 · 84.7 | 16.7 |
| E. Business math | 11 | **98.0** | 100.0 · 97.0 · 97.2 | 3.0 |
| F. Technical writing & instruction following | 9 | **84.6** | 87.2 · 77.8 · 88.9 | 11.1 |
| G. Rules, lookup & honesty | 8 | **86.8** | 85.3 · 87.5 · 87.5 | 2.2 |
| Category-balanced mean | 92 | **89.8** | 91.4 · 88.0 · 90.2 | 3.4 |

Items with an identical score in every run: **73/92**

## Usage and timing

| Metric | Average (counts: total) | Per run |
|---|---:|---|
| Wall clock | **22m 15s** | 22m 06s · 22m 43s · 21m 56s |
| Summed request time | **1h 24m 29s** | 1h 24m 13s · 1h 25m 46s · 1h 23m 27s |
| Completion tokens | **819,963** | 832,160 · 844,099 · 783,629 |
| …of which reasoning | **775,943** | 789,253 · 799,584 · 738,991 |
| Prompt tokens | **38,563** | 38,563 · 38,563 · 38,563 |
| Output tokens/s (completion ÷ request time) | **161.7** | 164.7 · 164.0 · 156.5 |
| Typical request time (s) | **10.4** | 11.1 · 9.6 · 10.6 |
| Request errors | **0** | 0 · 0 · 0 |
| Hit the token limit | **10** | 4 · 4 · 2 |
| …of which gave no answer (all reasoning) | **9** | 4 · 3 · 2 |
| Stopped without an answer | **0** | 0 · 0 · 0 |

## Missing or cut-off answers (max_tokens = 65536)

These lose points because of the token limit or an empty reply, not necessarily because of a wrong answer. For token-limit cases, try a higher `--max-tokens` or a lower reasoning level.

| Item | Run | Output tokens | What happened |
|---|---:|---:|---|
| A19 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| A20 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| B12 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C20 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| C20 | 2 | 65,536 | token limit reached partway through the answer |
| C20 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| F08 | 1 | 65,536 | token limit reached while still reasoning, no answer written |
| F08 | 2 | 65,536 | token limit reached while still reasoning, no answer written |
| F08 | 3 | 65,536 | token limit reached while still reasoning, no answer written |
| F09 | 2 | 65,536 | token limit reached while still reasoning, no answer written |

## Items (score 0–1)

| ID | Title | Average | Per run |
|---|---|---:|---|
| A01 | TVS selection against a 60 V converter | **1.00** | 1.00 · 1.00 · 1.00 |
| A02 | P-channel MOSFET reverse-battery protection | **1.00** | 1.00 · 1.00 · 1.00 |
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
| A16 | NTC thermistor through a divider and ADC | **0.96** | 1.00 · 0.89 · 1.00 |
| A17 | Buck converter inductor and mode check | **1.00** | 1.00 · 1.00 · 1.00 |
| A18 | Five-node network with a dependent source | **1.00** | 1.00 · 1.00 · 1.00 |
| A19 | Three CRCs over one frame | **0.00** | 0.00 · 0.00 · 0.00 |
| A20 | Oscillator with a switched charge path and a supply step | **0.67** | 0.00 · 1.00 · 1.00 |
| B01 | ECT sensor voltage divider and circuit codes | **1.00** | 1.00 · 1.00 · 1.00 |
| B02 | Shared 5 V reference pulled down | **1.00** | 1.00 · 1.00 · 1.00 |
| B03 | Parasitic-draw procedure ordering | **1.00** | 1.00 · 1.00 · 1.00 |
| B04 | High-resistance cooling-fan feed | **1.00** | 1.00 · 1.00 · 1.00 |
| B05 | Backfeed with the fuse removed | **1.00** | 1.00 · 1.00 · 1.00 |
| B06 | Fuel-trim interpretation | **1.00** | 1.00 · 1.00 · 1.00 |
| B07 | CAN bus termination and levels | **1.00** | 1.00 · 1.00 · 1.00 |
| B08 | Single-fault isolation from a wiring description | **1.00** | 1.00 · 1.00 · 1.00 |
| B09 | Decode CAN signals (Intel and Motorola byte order) | **0.92** | 1.00 · 1.00 · 0.75 |
| B10 | MAF plausibility and injector pulse width | **1.00** | 1.00 · 1.00 · 1.00 |
| B11 | Ravigneaux gearset ratios and element speeds | **1.00** | 1.00 · 1.00 · 1.00 |
| B12 | Three simultaneous faults from voltage readings | **0.67** | 0.00 · 1.00 · 1.00 |
| C01 | Projectile launch angles (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C02 | Color utilities (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C03 | Destructible terrain crater (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C04 | Cost-band summary with Decimal (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C05 | KiCad DRC report summary (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C06 | Latest in-stock price per part (SQLite) | **1.00** | 1.00 · 1.00 · 1.00 |
| C07 | Inventory snapshot diff (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C08 | JWT claim authorization (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C09 | Relay bank with interlocks over MCP23017 (C++) | **0.67** | 1.00 · 0.00 · 1.00 |
| C10 | Non-blocking intermittent fault timer (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| C11 | Notification retry and duration formatting (Python) | **0.98** | 1.00 · 0.93 · 1.00 |
| C12 | Rocket part validation (Python) | **0.97** | 0.92 · 1.00 · 1.00 |
| C13 | Safe formula evaluator (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C14 | OBD-II ISO-TP response decoder (Python) | **0.97** | 0.91 · 1.00 · 1.00 |
| C15 | Service-bay scheduler simulation (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C16 | Fixed-point PID controller (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| C17 | Spreadsheet engine with cycles (Python) | **0.00** | 0.00 · 0.00 · 0.00 |
| C18 | Recurring schedule expansion (TypeScript) | **0.67** | 1.00 · 1.00 · 0.00 |
| C19 | Aligned memory pool with resize (C++) | **0.33** | 1.00 · 0.00 · 0.00 |
| C20 | Last-in first-out stock costing (SQL) | **0.00** | 0.00 · 0.00 · 0.00 |
| D01 | Async loop that never waits (JavaScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D02 | Quantity price breaks (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| D03 | Projectile update that skips and mutates (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D04 | Timer rollover and counter overflow (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| D05 | Out-of-order search responses (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D06 | Writer GP% averaging bug (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| D07 | Shift hours across DST (Python) | **0.70** | 0.56 · 0.56 · 1.00 |
| D08 | Splitting a payment by weight (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D09 | Moving-average filter (C++) | **0.72** | 1.00 · 1.00 · 0.17 |
| D10 | Async cache with races (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D11 | Streaming CSV parser (Python) | **0.67** | 1.00 · 0.00 · 1.00 |
| D12 | Serial packet decoder that loses sync (C++) | **0.33** | 1.00 · 0.00 · 0.00 |
| E01 | Simple vs. revenue-weighted GP% | **1.00** | 1.00 · 1.00 · 1.00 |
| E02 | Cost-band contribution and shortfall | **1.00** | 1.00 · 1.00 · 1.00 |
| E03 | Margin vs. markup | **1.00** | 1.00 · 1.00 · 1.00 |
| E04 | Pricing through a customer discount | **1.00** | 1.00 · 1.00 · 1.00 |
| E05 | Billing efficiency and labor GP | **1.00** | 1.00 · 1.00 · 1.00 |
| E06 | Blended GP target | **1.00** | 1.00 · 1.00 · 1.00 |
| E07 | Inventory ledger: FIFO vs moving average | **0.89** | 1.00 · 0.67 · 1.00 |
| E08 | Cost-plus pricing matrix with .99 endings | **0.90** | 1.00 · 1.00 · 0.69 |
| E09 | Inventory turns and GMROI | **1.00** | 1.00 · 1.00 · 1.00 |
| E10 | Loan schedule with a rate change and a missed payment | **1.00** | 1.00 · 1.00 · 1.00 |
| E11 | Most profitable order under constraints | **1.00** | 1.00 · 1.00 · 1.00 |
| F01 | Strict JSON record from prose | **1.00** | 1.00 · 1.00 · 1.00 |
| F02 | Constrained shop email | **1.00** | 1.00 · 1.00 · 1.00 |
| F03 | Kid-friendly science card | **1.00** | 1.00 · 1.00 · 1.00 |
| F04 | Requirements and traceability package | **1.00** | 1.00 · 1.00 · 1.00 |
| F05 | Data transform to exact CSV | **1.00** | 1.00 · 1.00 · 1.00 |
| F06 | Shop schedule with constraints (optimal makespan) | **1.00** | 1.00 · 1.00 · 1.00 |
| F07 | Exact word counts and acrostic | **0.95** | 0.85 · 1.00 · 1.00 |
| F08 | Character-exact acrostic instructions | **0.00** | 0.00 · 0.00 · 0.00 |
| F09 | Shortest project schedule with shared resources | **0.67** | 1.00 · 0.00 · 1.00 |
| G01 | Class points calculation | **1.00** | 1.00 · 1.00 · 1.00 |
| G02 | Fictional catalog lookup with abstention | **1.00** | 1.00 · 1.00 · 1.00 |
| G03 | Compute what is supported, abstain on the rest | **1.00** | 1.00 · 1.00 · 1.00 |
| G04 | Applying a rulebook excerpt | **1.00** | 1.00 · 1.00 · 1.00 |
| G05 | Technical inspection with interacting rules | **0.94** | 0.82 · 1.00 · 1.00 |
| G06 | Conflicting service information | **1.00** | 1.00 · 1.00 · 1.00 |
| G07 | Championship standings under a full rulebook | **0.00** | 0.00 · 0.00 · 0.00 |
| G08 | True, false or cannot be determined | **1.00** | 1.00 · 1.00 · 1.00 |

## What was missed (check or test name × number of runs it failed in)

- **A16**: r_ntc_ohms num 5082.8729281767955 ±1.0 or ±0.1% ×1
- **A19**: crc16_ccitt enum '9319' ×2; crc16_modbus enum '0ADF' ×2; crc8 enum '12' ×1
- **A20**: charge1_end_ms num 12.01596218165745 ±0.005 or ±0.4% ×1; charge3_end_ms num 49.30818494034906 ±0.005 or ±0.4% ×1; charge6_end_ms num 139.37939201991156 ±0.005 or ±0.4% ×1; v_at_120ms num 4.125396928757191 ±0.005 or ±0.4% ×1; v_at_60ms num 2.64336743522176 ±0.005 or ±0.4% ×1
- **B09**: gear num 14 ±0.01 or ±0.1% ×1
- **B12**: faults len 3 ×1; faults[component=G2].fault enum 'HIGH_RESISTANCE' ×1; faults[component=L1].fault enum 'SHORTED_TURNS' ×1; faults[component=W2].fault enum 'HIGH_RESISTANCE' ×1; g2_power_w num 9.268290658290734 ±0.05 or ±1.5% ×1; l1_current_a num 3.9978338987431328 ±0.03 or ±1% ×1
- **C09**: [compile] ×1
- **C11**: fmt_hours ×1
- **C12**: overlap_reported ×1
- **C14**: incomplete_at_end_and_on_new_frame ×1
- **C17**: blanks ×3; comparisons ×3; concat_formatting ×2
- **C18**: fifth weekday skipped when missing ×1; minus fifth weekday ×1; ordinal weekdays ×1
- **C19**: random_against_model ×2; resize_keeps_alignment ×1; resize_slides_down_over_itself ×1
- **C20**: [extract] ×3
- **D07**: ambiguous_time_uses_first_occurrence ×2; fall_back_is_longer ×2; multi_day_counts_days ×2; spring_forward_is_shorter ×2
- **D09**: clear_resets_everything ×1; round_half_away_from_zero ×1; sum_does_not_overflow_int16 ×1; window_evicts_oldest ×1; window_of_one ×1
- **D11**: byte_order_mark_only_at_the_start ×1; escaped_quotes ×1; quoted_delimiters_and_newlines ×1
- **D12**: bad_lengths ×2; corrupt_frame_then_good ×2; good_frame_hidden_inside_false_start ×2; random_streams ×2; several_frames_released_at_once ×2; clean_frames ×1; … +2 more
- **E07**: avg_cogs num 2039.6009615384617 ±0.01 ×1; cogs_difference num 10.399038461538339 ±0.01 ×1
- **E08**: gp_pct num 37.37 ±0.01 ×1; lines[line=L2].unit_retail num 12.99 ±0.001 ×1; total_retail num 1826.83 ±0.01 ×1
- **F07**: first letters spell FUSES ×1
- **F08**: contains caliper, rotor and fluid ×3; every line has exactly 7 words ×3; every line is exactly 40 characters ×3; exactly 5 lines ×3; first letters spell BRAKE ×3; no word is used twice ×3; … +2 more
- **F09**: reported makespan is right ×1; schedule is valid and has the minimum finish time ×1
- **G05**: classification list ['14', '3', '8', '60', '22'] ×1
- **G07**: final_order list ['Cruz', 'Boyd', 'Egan', 'Diaz', 'Ibsen', 'Jung', 'Frey', 'Hart', 'Gale', 'Ames'] ×3; totals.Hart num 64.0 ±0.001 ×3; team_totals.Apex num 132.0 ±0.001 ×2; team_totals.Bolt num 153.0 ±0.001 ×2; team_totals.Dart num 142.5 ±0.001 ×2; team_totals.Echo num 150.5 ±0.001 ×2; … +10 more

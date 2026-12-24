# LLM Quality Grader report — claude-sonnet-5-5 · effort `default` · 3 run(s)

![Result card](card.png)

## Model and run details

| | |
|---|---|
| Model | `claude-sonnet-5-5` |
| Reasoning effort | `server default` |
| Runs | 3 |
| Sampling | via Claude Code |
| Request limits | max_tokens=65536, concurrency=4 |
| Owned by / backend | Claude Code |
| Supported efforts | low, medium, high, xhigh, max |
| Started / finished | 2026-12-21 10:32:03 → 2026-12-21 17:32:51 |
| Suite / grader | `8762012b05760d7f` / `lqg-1.0` |

## Scores (0–100) — average and each run (run 1 · run 2 · …)

| Category | Items | Average | Per run | Spread (max−min) |
|---|---:|---:|---|---:|
| **Overall** (item mean) | 92 | **96.3** | 96.6 · 95.5 · 96.7 | 1.3 |
| Core tier | 53 | **100.0** | 100.0 · 100.0 · 100.0 | 0.0 |
| Hard tier | 21 | **99.5** | 99.3 · 99.3 · 100.0 | 0.7 |
| Ultra tier (all-or-nothing) | 18 | **81.5** | 83.3 · 77.8 · 83.3 | 5.6 |
| A. Electrical / circuit design | 20 | **93.3** | 95.0 · 95.0 · 90.0 | 5.0 |
| B. Automotive diagnostics | 12 | **97.2** | 100.0 · 91.7 · 100.0 | 8.3 |
| C. Software: write code | 20 | **100.0** | 100.0 · 100.0 · 100.0 | 0.0 |
| D. Software: find the bug | 12 | **100.0** | 100.0 · 100.0 · 100.0 | 0.0 |
| E. Business math | 11 | **87.9** | 81.8 · 90.9 · 90.9 | 9.1 |
| F. Technical writing & instruction following | 9 | **95.2** | 98.3 · 87.2 · 100.0 | 12.8 |
| G. Rules, lookup & honesty | 8 | **100.0** | 100.0 · 100.0 · 100.0 | 0.0 |
| Category-balanced mean | 92 | **96.2** | 96.4 · 95.0 · 97.3 | 2.3 |

Items with an identical score in every run: **87/92**

## Usage and timing

| Metric | Average (counts: total) | Per run |
|---|---:|---|
| Wall clock | **4m 11s** | 3m 55s · 4m 14s · 4m 25s |
| Summed request time | **14m 38s** | 13m 44s · 14m 47s · 15m 23s |
| Completion tokens | **116,582** | 119,650 · 113,170 · 116,926 |
| …of which reasoning | **74,581** | 77,333 · 71,158 · 75,253 |
| Prompt tokens | **102,950** | 102,951 · 102,947 · 102,953 |
| Output tokens/s (completion ÷ request time) | **133.1** | 145.1 · 127.5 · 126.6 |
| Typical request time (s) | **5.7** | 4.7 · 6.1 · 6.4 |
| Request errors | **0** | 0 · 0 · 0 |
| Hit the token limit | **0** | 0 · 0 · 0 |
| …of which gave no answer (all reasoning) | **0** | 0 · 0 · 0 |
| Stopped without an answer | **0** | 0 · 0 · 0 |
| Tried to call a tool | **0** | 0 · 0 · 0 |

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
| B11 | Ravigneaux gearset ratios and element speeds | **0.67** | 1.00 · 0.00 · 1.00 |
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
| C14 | OBD-II ISO-TP response decoder (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C15 | Service-bay scheduler simulation (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C16 | Fixed-point PID controller (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| C17 | Spreadsheet engine with cycles (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| C18 | Recurring schedule expansion (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| C19 | Aligned memory pool with resize (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| C20 | Last-in first-out stock costing (SQL) | **1.00** | 1.00 · 1.00 · 1.00 |
| D01 | Async loop that never waits (JavaScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D02 | Quantity price breaks (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| D03 | Projectile update that skips and mutates (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D04 | Timer rollover and counter overflow (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| D05 | Out-of-order search responses (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D06 | Writer GP% averaging bug (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| D07 | Shift hours across DST (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
| D08 | Splitting a payment by weight (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D09 | Moving-average filter (C++) | **1.00** | 1.00 · 1.00 · 1.00 |
| D10 | Async cache with races (TypeScript) | **1.00** | 1.00 · 1.00 · 1.00 |
| D11 | Streaming CSV parser (Python) | **1.00** | 1.00 · 1.00 · 1.00 |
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
| E11 | Most profitable order under constraints | **0.67** | 0.00 · 1.00 · 1.00 |
| F01 | Strict JSON record from prose | **1.00** | 1.00 · 1.00 · 1.00 |
| F02 | Constrained shop email | **1.00** | 1.00 · 1.00 · 1.00 |
| F03 | Kid-friendly science card | **1.00** | 1.00 · 1.00 · 1.00 |
| F04 | Requirements and traceability package | **1.00** | 1.00 · 1.00 · 1.00 |
| F05 | Data transform to exact CSV | **1.00** | 1.00 · 1.00 · 1.00 |
| F06 | Shop schedule with constraints (optimal makespan) | **1.00** | 1.00 · 1.00 · 1.00 |
| F07 | Exact word counts and acrostic | **0.90** | 0.85 · 0.85 · 1.00 |
| F08 | Character-exact acrostic instructions | **0.67** | 1.00 · 0.00 · 1.00 |
| F09 | Shortest project schedule with shared resources | **1.00** | 1.00 · 1.00 · 1.00 |
| G01 | Class points calculation | **1.00** | 1.00 · 1.00 · 1.00 |
| G02 | Fictional catalog lookup with abstention | **1.00** | 1.00 · 1.00 · 1.00 |
| G03 | Compute what is supported, abstain on the rest | **1.00** | 1.00 · 1.00 · 1.00 |
| G04 | Applying a rulebook excerpt | **1.00** | 1.00 · 1.00 · 1.00 |
| G05 | Technical inspection with interacting rules | **1.00** | 1.00 · 1.00 · 1.00 |
| G06 | Conflicting service information | **1.00** | 1.00 · 1.00 · 1.00 |
| G07 | Championship standings under a full rulebook | **1.00** | 1.00 · 1.00 · 1.00 |
| G08 | True, false or cannot be determined | **1.00** | 1.00 · 1.00 · 1.00 |

## What was missed (check or test name × number of runs it failed in)

- **A18**: dependent_source_ma num 1.2237449606948285 ±0.002 or ±0.4% ×1; supply_power_mw num 268.08921427142116 ±0.002 or ±0.4% ×1; v1 num 12.829616072024118 ±0.002 or ±0.4% ×1; v2 num 7.030435326607608 ±0.002 or ±0.4% ×1; v3 num 5.850169152956118 ±0.002 or ±0.4% ×1; v4 num 4.582945405217951 ±0.002 or ±0.4% ×1; … +1 more
- **A19**: crc16_ccitt enum '9319' ×3
- **B11**: input_rpm_4th num 1914.2156862745096 ±0.002 or ±0.4% ×1; ratio_4th num 0.6875 ±0.002 or ±0.4% ×1; s1_rpm_4th num 4306.985294117647 ±0.002 or ±0.4% ×1
- **E10**: balance_after_month_16 num 27785.34 ±0.004 ×3; second_payment num 1391.76 ±0.004 ×3; first_payment num 1510.84 ±0.004 ×1
- **E11**: goods_cost num 1326.4 ±0.004 ×1; profit num 905.4 ±0.004 ×1; units.P1 int 0 ×1; units.P2 int 10 ×1; units.P5 int 64 ×1
- **F07**: first letters spell FUSES ×2
- **F08**: the letter s never appears ×1

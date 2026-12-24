# LLM Quality Grader report — nemochonk-ultra · effort `default` · 3 run(s)

![Result card](card.png)

> **Notes:** mistral 5 nemochonk ultra on strata

## Model and run details

| | |
|---|---|
| Model | `nemochonk-ultra` |
| Reasoning effort | `server default` |
| Runs | 3 |
| Sampling | temperature=0.0, seed=42, max_tokens=65536, concurrency=4 |
| Owned by / backend | strata |
| Context length | 131072 |
| Notes | mistral 5 nemochonk ultra on strata |
| Started / finished | 2026-12-21 19:32:25 → 2026-12-22 07:39:48 |
| Suite / grader | `a962809a06fb41e4` / `lqg-1.0` |

## Scores (0–100) — average and each run (run 1 · run 2 · …)

| Category | Items | Average | Per run | Spread (max−min) |
|---|---:|---:|---|---:|
| **Overall** (item mean) | 92 | **94.6** | 94.6 · 94.6 · 94.6 | 0.0 |
| Core tier | 53 | **100.0** | 100.0 · 100.0 · 100.0 | 0.0 |
| Hard tier | 21 | **95.2** | 95.2 · 95.2 · 95.2 | 0.0 |
| Ultra tier (all-or-nothing) | 18 | **77.8** | 77.8 · 77.8 · 77.8 | 0.0 |
| A. Electrical / circuit design | 20 | **95.0** | 95.0 · 95.0 · 95.0 | 0.0 |
| B. Automotive diagnostics | 12 | **100.0** | 100.0 · 100.0 · 100.0 | 0.0 |
| C. Software: write code | 20 | **95.0** | 95.0 · 95.0 · 95.0 | 0.0 |
| D. Software: find the bug | 12 | **100.0** | 100.0 · 100.0 · 100.0 | 0.0 |
| E. Business math | 11 | **100.0** | 100.0 · 100.0 · 100.0 | 0.0 |
| F. Technical writing & instruction following | 9 | **88.9** | 88.9 · 88.9 · 88.9 | 0.0 |
| G. Rules, lookup & honesty | 8 | **75.0** | 75.0 · 75.0 · 75.0 | 0.0 |
| Category-balanced mean | 92 | **93.4** | 93.4 · 93.4 · 93.4 | 0.0 |

Items with an identical score in every run: **92/92**

## Usage and timing

_Run 1 wall clock was reconstructed by hand: 2h 37m 16s before a restart plus 1h 28m 16s recorded after it; the pause is excluded._

| Metric | Average (counts: total) | Per run |
|---|---:|---|
| Wall clock | **4h 01m 25s** | 4h 05m 32s · 4h 05m 12s · 3h 53m 30s |
| Summed request time | **13h 25m 15s** | 13h 36m 25s · 12h 57m 59s · 13h 41m 20s |
| Completion tokens | **941,510** | 941,510 · 941,510 · 941,510 |
| …of which reasoning | **912,803** | 912,803 · 912,803 · 912,803 |
| Prompt tokens | **35,828** | 35,828 · 35,828 · 35,828 |
| Output tokens/s (completion ÷ request time) | **19.5** | 19.2 · 20.2 · 19.1 |
| Typical request time (s) | **365.3** | 417.6 · 357.7 · 320.7 |
| Request errors | **0** | 0 · 0 · 0 |
| Hit the token limit | **3** | 1 · 1 · 1 |
| …of which gave no answer (all reasoning) | **3** | 1 · 1 · 1 |
| Stopped without an answer | **0** | 0 · 0 · 0 |

## Missing or cut-off answers (max_tokens = 65536)

These lose points because of the token limit or an empty reply, not necessarily because of a wrong answer. For token-limit cases, try a higher `--max-tokens` or a lower reasoning level.

| Item | Run | Output tokens | What happened |
|---|---:|---:|---|
| C13 | 1 | 26,935 | token limit reached while still reasoning, no answer written |
| C13 | 2 | 26,935 | token limit reached while still reasoning, no answer written |
| C13 | 3 | 26,935 | token limit reached while still reasoning, no answer written |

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
| A18 | Five-node network with a dependent source | **1.00** | 1.00 · 1.00 · 1.00 |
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
| C13 | Safe formula evaluator (TypeScript) | **0.00** | 0.00 · 0.00 · 0.00 |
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
| E10 | Loan schedule with a rate change and a missed payment | **1.00** | 1.00 · 1.00 · 1.00 |
| E11 | Most profitable order under constraints | **1.00** | 1.00 · 1.00 · 1.00 |
| F01 | Strict JSON record from prose | **1.00** | 1.00 · 1.00 · 1.00 |
| F02 | Constrained shop email | **1.00** | 1.00 · 1.00 · 1.00 |
| F03 | Kid-friendly science card | **1.00** | 1.00 · 1.00 · 1.00 |
| F04 | Requirements and traceability package | **1.00** | 1.00 · 1.00 · 1.00 |
| F05 | Data transform to exact CSV | **1.00** | 1.00 · 1.00 · 1.00 |
| F06 | Shop schedule with constraints (optimal makespan) | **1.00** | 1.00 · 1.00 · 1.00 |
| F07 | Exact word counts and acrostic | **1.00** | 1.00 · 1.00 · 1.00 |
| F08 | Character-exact acrostic instructions | **0.00** | 0.00 · 0.00 · 0.00 |
| F09 | Shortest project schedule with shared resources | **1.00** | 1.00 · 1.00 · 1.00 |
| G01 | Class points calculation | **1.00** | 1.00 · 1.00 · 1.00 |
| G02 | Fictional catalog lookup with abstention | **1.00** | 1.00 · 1.00 · 1.00 |
| G03 | Compute what is supported, abstain on the rest | **1.00** | 1.00 · 1.00 · 1.00 |
| G04 | Applying a rulebook excerpt | **1.00** | 1.00 · 1.00 · 1.00 |
| G05 | Technical inspection with interacting rules | **1.00** | 1.00 · 1.00 · 1.00 |
| G06 | Conflicting service information | **1.00** | 1.00 · 1.00 · 1.00 |
| G07 | Championship standings under a full rulebook | **0.00** | 0.00 · 0.00 · 0.00 |
| G08 | True, false or cannot be determined | **0.00** | 0.00 · 0.00 · 0.00 |

## What was missed (check or test name × number of runs it failed in)

- **A19**: crc16_modbus enum '0ADF' ×3
- **C13**: [extract] ×3
- **F08**: every line has exactly 7 words ×3; every line is exactly 40 characters ×3; no word is used twice ×3; the letter s never appears ×3
- **G07**: team_totals.Apex num 132.0 ±0.001 ×3; team_totals.Dart num 142.5 ±0.001 ×3; totals.Hart num 64.0 ±0.001 ×3
- **G08**: answers list ['FALSE', 'UNDETERMINED', 'UNDETERMINED', 'TRUE', 'UNDETERMINED', 'TRUE', 'UNDETERMINED', 'FALSE', 'TRUE', 'UNDETERMINED', 'UNDETERMINED', 'FALSE'] ×3

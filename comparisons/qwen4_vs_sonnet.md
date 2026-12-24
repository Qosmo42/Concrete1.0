# LLM Quality Grader comparison — 3 results

![Comparison chart](qwen4_vs_sonnet.png)

Generated 2026-12-21 11:54. Scores are 0–100; each cell is the **average** of the runs, then each run.

## Results compared

| # | Model | Effort | Runs | Context | Backend | Started | Notes |
|---:|---|---|---:|---:|---|---|---|
| 1 | `qwen4-35b-a3b` | `none` | 3 | 200000 | radiance | 2026-12-21 10:20:43 | davetha IQ4R radiance model on Brilliance 0.4.1 |
| 2 | `claude-sonnet-5-5` | `default` | 3 | — | Claude Code | 2026-12-21 10:32:03 |  |
| 3 | `qwen4-35b-a3b` | `default` | 3 | 200000 | radiance | 2026-12-21 10:46:54 | davetha IQ4R radiance image on Brilliance 0.4.1 |

## Scores

| | #1 qwen4-35b-a3b (none) | #2 claude-sonnet-5-5 (default) | #3 qwen4-35b-a3b (default) |
|---|---|---|---|
| **Overall** | **67.7** <sub>66.4 · 70.6 · 66.2</sub> | **96.2** <sub>96.6 · 95.2 · 96.7</sub> | **89.7** <sub>91.4 · 88.1 · 89.6</sub> |
| Core tier | **91.7** <sub>91.5 · 91.7 · 91.8</sub> | **100.0** <sub>100.0 · 100.0 · 100.0</sub> | **99.2** <sub>99.9 · 98.0 · 99.6</sub> |
| Hard tier | **62.2** <sub>59.9 · 68.5 · 58.0</sub> | **99.2** <sub>99.3 · 98.2 · 100.0</sub> | **95.0** <sub>95.9 · 95.8 · 93.4</sub> |
| Ultra tier | **3.7** <sub>0.0 · 11.1 · 0.0</sub> | **81.5** <sub>83.3 · 77.8 · 83.3</sub> | **55.6** <sub>61.1 · 50.0 · 55.6</sub> |
| A. Electrical / circuit design | **60.6** <sub>61.1 · 62.5 · 58.2</sub> | **93.0** <sub>95.0 · 93.9 · 90.0</sub> | **93.1** <sub>90.0 · 94.4 · 95.0</sub> |
| B. Automotive diagnostics | **66.8** <sub>70.5 · 66.3 · 63.5</sub> | **97.2** <sub>100.0 · 91.7 · 100.0</sub> | **96.0** <sub>91.7 · 100.0 · 96.2</sub> |
| C. Software: write code | **76.5** <sub>73.1 · 78.0 · 78.5</sub> | **100.0** <sub>100.0 · 100.0 · 100.0</sub> | **82.9** <sub>89.2 · 79.6 · 80.0</sub> |
| D. Software: find the bug | **74.1** <sub>71.3 · 79.6 · 71.3</sub> | **100.0** <sub>100.0 · 100.0 · 100.0</sub> | **86.9** <sub>96.3 · 79.6 · 84.7</sub> |
| E. Business math | **66.5** <sub>66.2 · 66.0 · 67.3</sub> | **87.9** <sub>81.8 · 90.9 · 90.9</sub> | **98.0** <sub>100.0 · 97.0 · 97.2</sub> |
| F. Technical writing & instruction following | **65.5** <sub>60.3 · 76.1 · 60.3</sub> | **95.2** <sub>98.3 · 87.2 · 100.0</sub> | **84.6** <sub>87.2 · 77.8 · 88.9</sub> |
| G. Rules, lookup & honesty | **59.6** <sub>56.4 · 65.8 · 56.4</sub> | **100.0** <sub>100.0 · 100.0 · 100.0</sub> | **86.8** <sub>85.3 · 87.5 · 87.5</sub> |
| Category-balanced | **67.1** <sub>65.6 · 70.6 · 65.1</sub> | **96.2** <sub>96.4 · 94.8 · 97.3</sub> | **89.8** <sub>91.4 · 88.0 · 89.9</sub> |
| Stable items | 67/92 | 86/92 | 72/92 |

## Usage and timing (average per run; error and token-limit counts are totals)

| | #1 qwen4-35b-a3b (none) | #2 claude-sonnet-5-5 (default) | #3 qwen4-35b-a3b (default) |
|---|---|---|---|
| Wall clock | **3m 09s** <sub>4m 28s · 3m 26s · 1m 32s</sub> | **4m 11s** <sub>3m 55s · 4m 14s · 4m 25s</sub> | **22m 15s** <sub>22m 06s · 22m 43s · 21m 56s</sub> |
| Completion tokens | **111,010** <sub>162,868 · 107,788 · 62,374</sub> | **116,582** <sub>119,650 · 113,170 · 116,926</sub> | **821,078** <sub>831,907 · 844,068 · 787,260</sub> |
| Reasoning tokens | **—** <sub>— · — · —</sub> | **74,581** <sub>77,333 · 71,158 · 75,253</sub> | **777,060** <sub>789,000 · 799,553 · 742,628</sub> |
| Prompt tokens | **38,631** <sub>38,631 · 38,631 · 38,631</sub> | **102,921** <sub>102,923 · 102,916 · 102,924</sub> | **38,539** <sub>38,539 · 38,539 · 38,539</sub> |
| Output tok/s | **199.7** <sub>219.9 · 196.6 · 182.5</sub> | **133.0** <sub>145.1 · 127.5 · 126.2</sub> | **161.5** <sub>164.7 · 164.0 · 156.0</sub> |
| Typical request time (s) | **2.3** <sub>2.2 · 2.1 · 2.6</sub> | **5.7** <sub>4.7 · 6.1 · 6.4</sub> | **10.5** <sub>11.1 · 9.6 · 10.8</sub> |
| Errors | **0** <sub>0 · 0 · 0</sub> | **0** <sub>0 · 0 · 0</sub> | **0** <sub>0 · 0 · 0</sub> |
| Hit the token limit | **1** <sub>1 · 0 · 0</sub> | **0** <sub>0 · 0 · 0</sub> | **10** <sub>4 · 4 · 2</sub> |
| …gave no answer (all reasoning) | **0** <sub>0 · 0 · 0</sub> | **0** <sub>0 · 0 · 0</sub> | **9** <sub>4 · 3 · 2</sub> |
| Stopped without an answer | **0** <sub>0 · 0 · 0</sub> | **0** <sub>0 · 0 · 0</sub> | **0** <sub>0 · 0 · 0</sub> |

## Items (average score 0–1; ◆ = results disagree by ≥ 0.25)

| ID | Title | #1 | #2 | #3 |
|---|---|---:|---:|---:|
| A01 | TVS selection against a 60 V converter | 1.00 | 1.00 | 1.00 |
| A02 ◆ | P-channel MOSFET reverse-battery protection | 0.75 | **1.00** | **1.00** |
| A03 | LDO dissipation and junction temperature | 0.89 | **1.00** | **1.00** |
| A04 | NPN relay driver base resistor | 1.00 | 1.00 | 1.00 |
| A05 | Analog switch resistance in a resistance-measurement path | 1.00 | 1.00 | 1.00 |
| A06 | Digital potentiometer as a rheostat | 1.00 | 1.00 | 1.00 |
| A07 | High-resistance ground fault | 0.95 | **1.00** | **1.00** |
| A08 | Voltage-drop survey of a motor circuit | 0.86 | **1.00** | **1.00** |
| A09 ◆ | INA226 calibration | 0.75 | **1.00** | **1.00** |
| A10 ◆ | Voltage divider into a 12-bit ADC | 0.71 | **1.00** | **1.00** |
| A11 ◆ | I2C pull-up resistor window | 0.47 | **1.00** | **1.00** |
| A12 | RC debounce timing | 0.89 | **1.00** | **1.00** |
| A13 | Wi-Fi module PCB antenna layout rules | 1.00 | 1.00 | 1.00 |
| A14 ◆ | Unbalanced Wheatstone bridge | 0.17 | **1.00** | **1.00** |
| A15 ◆ | Closest E24 resistor pair for a gain | 0.06 | **1.00** | **1.00** |
| A16 ◆ | NTC thermistor through a divider and ADC | 0.33 | 0.93 | **0.96** |
| A17 ◆ | Buck converter inductor and mode check | 0.30 | **1.00** | **1.00** |
| A18 ◆ | Five-node network with a dependent source | 0.00 | 0.67 | **1.00** |
| A19 | Three CRCs over one frame | 0.00 | 0.00 | 0.00 |
| A20 ◆ | Oscillator with a switched charge path and a supply step | 0.00 | **1.00** | 0.67 |
| B01 ◆ | ECT sensor voltage divider and circuit codes | 0.46 | **1.00** | **1.00** |
| B02 | Shared 5 V reference pulled down | 1.00 | 1.00 | 1.00 |
| B03 | Parasitic-draw procedure ordering | 1.00 | 1.00 | 1.00 |
| B04 | High-resistance cooling-fan feed | 0.83 | **1.00** | **1.00** |
| B05 | Backfeed with the fuse removed | **1.00** | **1.00** | 0.93 |
| B06 | Fuel-trim interpretation | 1.00 | 1.00 | 1.00 |
| B07 | CAN bus termination and levels | 1.00 | 1.00 | 1.00 |
| B08 | Single-fault isolation from a wiring description | 0.89 | **1.00** | **1.00** |
| B09 ◆ | Decode CAN signals (Intel and Motorola byte order) | 0.12 | **1.00** | 0.92 |
| B10 ◆ | MAF plausibility and injector pulse width | 0.71 | **1.00** | **1.00** |
| B11 ◆ | Ravigneaux gearset ratios and element speeds | 0.00 | 0.67 | **1.00** |
| B12 ◆ | Three simultaneous faults from voltage readings | 0.00 | **1.00** | 0.67 |
| C01 | Projectile launch angles (TypeScript) | 1.00 | 1.00 | 1.00 |
| C02 | Color utilities (TypeScript) | 1.00 | 1.00 | 1.00 |
| C03 | Destructible terrain crater (TypeScript) | 1.00 | 1.00 | 1.00 |
| C04 ◆ | Cost-band summary with Decimal (Python) | 0.73 | **1.00** | **1.00** |
| C05 | KiCad DRC report summary (Python) | 1.00 | 1.00 | 1.00 |
| C06 | Latest in-stock price per part (SQLite) | 1.00 | 1.00 | 1.00 |
| C07 | Inventory snapshot diff (TypeScript) | 1.00 | 1.00 | 1.00 |
| C08 | JWT claim authorization (TypeScript) | 1.00 | 1.00 | 1.00 |
| C09 ◆ | Relay bank with interlocks over MCP23017 (C++) | 0.93 | **1.00** | 0.67 |
| C10 | Non-blocking intermittent fault timer (C++) | 1.00 | 1.00 | 1.00 |
| C11 | Notification retry and duration formatting (Python) | 0.98 | **1.00** | 0.98 |
| C12 | Rocket part validation (Python) | **1.00** | **1.00** | 0.97 |
| C13 ◆ | Safe formula evaluator (TypeScript) | 0.69 | **1.00** | **1.00** |
| C14 | OBD-II ISO-TP response decoder (Python) | 0.97 | **1.00** | 0.97 |
| C15 | Service-bay scheduler simulation (Python) | 1.00 | 1.00 | 1.00 |
| C16 | Fixed-point PID controller (C++) | 1.00 | 1.00 | 1.00 |
| C17 ◆ | Spreadsheet engine with cycles (Python) | 0.00 | **1.00** | 0.00 |
| C18 ◆ | Recurring schedule expansion (TypeScript) | 0.00 | **1.00** | 0.67 |
| C19 ◆ | Aligned memory pool with resize (C++) | 0.00 | **1.00** | 0.33 |
| C20 ◆ | Last-in first-out stock costing (SQL) | 0.00 | **1.00** | 0.00 |
| D01 | Async loop that never waits (JavaScript) | 1.00 | 1.00 | 1.00 |
| D02 | Quantity price breaks (Python) | 1.00 | 1.00 | 1.00 |
| D03 | Projectile update that skips and mutates (TypeScript) | 1.00 | 1.00 | 1.00 |
| D04 | Timer rollover and counter overflow (C++) | 1.00 | 1.00 | 1.00 |
| D05 | Out-of-order search responses (TypeScript) | 1.00 | 1.00 | 1.00 |
| D06 | Writer GP% averaging bug (Python) | 1.00 | 1.00 | 1.00 |
| D07 ◆ | Shift hours across DST (Python) | 0.56 | **1.00** | 0.70 |
| D08 | Splitting a payment by weight (TypeScript) | 1.00 | 1.00 | 1.00 |
| D09 ◆ | Moving-average filter (C++) | **1.00** | **1.00** | 0.72 |
| D10 ◆ | Async cache with races (TypeScript) | 0.00 | **1.00** | **1.00** |
| D11 ◆ | Streaming CSV parser (Python) | 0.00 | **1.00** | 0.67 |
| D12 ◆ | Serial packet decoder that loses sync (C++) | 0.33 | **1.00** | 0.33 |
| E01 | Simple vs. revenue-weighted GP% | 1.00 | 1.00 | 1.00 |
| E02 | Cost-band contribution and shortfall | 0.92 | **1.00** | **1.00** |
| E03 | Margin vs. markup | 1.00 | 1.00 | 1.00 |
| E04 | Pricing through a customer discount | 1.00 | 1.00 | 1.00 |
| E05 | Billing efficiency and labor GP | 1.00 | 1.00 | 1.00 |
| E06 ◆ | Blended GP target | 0.60 | **1.00** | **1.00** |
| E07 ◆ | Inventory ledger: FIFO vs moving average | 0.11 | **1.00** | 0.89 |
| E08 ◆ | Cost-plus pricing matrix with .99 endings | 0.69 | **1.00** | 0.90 |
| E09 | Inventory turns and GMROI | 1.00 | 1.00 | 1.00 |
| E10 ◆ | Loan schedule with a rate change and a missed payment | 0.00 | 0.00 | **1.00** |
| E11 ◆ | Most profitable order under constraints | 0.00 | 0.67 | **1.00** |
| F01 | Strict JSON record from prose | 1.00 | 1.00 | 1.00 |
| F02 | Constrained shop email | 0.98 | **1.00** | **1.00** |
| F03 | Kid-friendly science card | 0.89 | **1.00** | **1.00** |
| F04 | Requirements and traceability package | 1.00 | 1.00 | 1.00 |
| F05 ◆ | Data transform to exact CSV | 0.50 | **1.00** | **1.00** |
| F06 | Shop schedule with constraints (optimal makespan) | 0.79 | **1.00** | **1.00** |
| F07 ◆ | Exact word counts and acrostic | 0.41 | 0.90 | **0.95** |
| F08 ◆ | Character-exact acrostic instructions | 0.00 | **0.67** | 0.00 |
| F09 ◆ | Shortest project schedule with shared resources | 0.33 | **1.00** | 0.67 |
| G01 | Class points calculation | 1.00 | 1.00 | 1.00 |
| G02 | Fictional catalog lookup with abstention | 1.00 | 1.00 | 1.00 |
| G03 | Compute what is supported, abstain on the rest | 1.00 | 1.00 | 1.00 |
| G04 ◆ | Applying a rulebook excerpt | 0.50 | **1.00** | **1.00** |
| G05 | Technical inspection with interacting rules | 0.76 | **1.00** | 0.94 |
| G06 ◆ | Conflicting service information | 0.50 | **1.00** | **1.00** |
| G07 ◆ | Championship standings under a full rulebook | 0.00 | **1.00** | 0.00 |
| G08 ◆ | True, false or cannot be determined | 0.00 | **1.00** | **1.00** |

## Model details

### #1 — `20261221-102043_qwen4-35b-a3b_none`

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
| Started / finished | 2026-12-21 10:20:43 → 2026-12-21 10:30:08 |
| Suite / grader | `98f24da963015514` / `lqg-1.0` |

### #2 — `20261221-103203_claude-sonnet-5-5_default`

| | |
|---|---|
| Model | `claude-sonnet-5-5` |
| Reasoning effort | `server default` |
| Runs | 3 |
| Sampling | temperature=not set, seed=not set, max_tokens=65536, concurrency=4 |
| Owned by / backend | Claude Code |
| Supported efforts | low, medium, high, xhigh, max |
| Started / finished | 2026-12-21 10:32:03 → 2026-12-21 10:44:37 |
| Suite / grader | `98f24da963015514` / `lqg-1.0` |

### #3 — `20261221-104654_qwen4-35b-a3b_default`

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
| Started / finished | 2026-12-21 10:46:54 → 2026-12-21 11:53:40 |
| Suite / grader | `98f24da963015514` / `lqg-1.0` |


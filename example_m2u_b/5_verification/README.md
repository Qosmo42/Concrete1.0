# Step 5: verification assertions and correction rounds of task M2U-B

## Files

| Path | Content |
|---|---|
| `solving_test_cases.json` | Test inputs and expected values used by the verification client while the task was solved: target nodes, four rounds of source values with expected target values, one isolation register, and the checks required. They were not part of any prompt. |
| `evaluation_cases.json` | Test cases of the longer run in step 6. |
| `make_assertions.py` | Writes `assertions.csv` from `solving_test_cases.json`. It serves both examples. |
| `assertions.csv` | One row per assertion of the verification client, 82 rows. |
| `run_record.json` | Summary of the solving record: trial, code hashes, decisions, outcome of each version, durations, model requests and tokens. |
| `rounds/v0`, `v1`, `v2` | What happened to each version, see below. |

The verification client is `runtime/metamodel/experiments/zinc_smelting_case/verify_expanded.py`, function `verify_m2u_v2`.

## Assertions

```bash
python make_assertions.py --task M2U-B
python make_assertions.py --task U2S-B
```

Columns of `assertions.csv`:

| Column | Meaning |
|---|---|
| `round` | Round label from the test cases, or `before the rounds` |
| `logical_point` | Logical point of the task |
| `member_or_index` | Array index or object member |
| `source` | Source area and register addresses, with the encoding the client uses to write them |
| `source_value` | Value the client writes to the source in that round |
| `target` | Target node address |
| `expected_value` | Expected value at the target |
| `check` | Check of the test cases the row belongs to |
| `criterion` | How the client decides the row |
| `test_case_path` | Fields of `solving_test_cases.json` the row is taken from |

Rows by check: `namespace_resolution` 1, `address_and_type` 8, `array_length_and_order` 2, `object_members` 2, `isolation` 1, `values_all_points` 64 (16 values in each of 4 rounds), `continuous_update` 4.

Value checks compare exactly: a Float target must read as a float equal to the float32 value of the expected number, an Int16 target as an equal integer, and arrays element by element (`same_value`, `verify_expanded.py` lines 66 to 75). A round is in time when all expected values are read within 3 x 1000 ms + 2 x 0.1 s = 3.2 s of the source write. The client reads the target every 0.1 s for at most (3 x 1000 + 1500) ms = 4.5 s (`verify_expanded.py` lines 268, 269 and 308; `timing` in `solving_test_cases.json`).

The stirrer speed has 20 value rows, five elements in each round. In `round_one_distinct`, element 0 is written to holding registers 2000 and 2001 as 72.79640197753906 and expected at `nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.CoStirrerSpeed`, index 0, with the same value.

## Correction rounds

Each `rounds/vN` holds the correction that produced version N (`correction_prompt_*.txt` and `*.diff`, not for v0) and the run of version N: `run_record.json` (processes, ports, outcome), `failure_analysis.json` (which program the failure is attributed to), the relevant log in `logs/`, and `verify_report.json` when the verification client ran.

| Version | Programs | Outcome of its run | Next step |
|---|---|---|---|
| v0 | converter and target server from req1 and req2 | The target server exited with code 1 at start: `write_array_dimensions(None)` on a scalar node raised `UaError` (`rounds/v0/logs/storage_server.log`). The verification client did not run. | Correct the target server (req3) |
| v1 | target server corrected (`rounds/v1/storage_server.diff`, 4 lines added, 1 removed) | The converter exited with code 1 within 3 s: `RuntimeError ... got Future <Future pending> attached to a different loop` (`rounds/v1/logs/converter.log`). The verification client did not run. | Correct the converter (req4) |
| v2 | converter corrected (`rounds/v2/converter.diff`, 7 lines added, 15 removed) | All seven required checks passed (`rounds/v2/verify_report.json`); round latencies 0.579, 1.038, 1.235 and 0.971 s. The TCP connection check passed. | Accepted |

Two corrections, four model requests out of a limit of five, 66032 tokens in all (`run_record.json`).

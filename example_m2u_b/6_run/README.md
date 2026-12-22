# Step 6: run the generated programs

| Path | Content |
|---|---|
| `run_demo.py` | Runs the converter and the target server of one task with the fixed data source and a checker, for a number of update rounds. It serves both examples. |
| `run_demo.sh` | Calls `run_demo.py` with `${PYTHON:-python3}`. |
| `demo_inputs.json` | For each task: trial, accepted version, seed of the round values, and the SHA-256 of the two programs. |
| `suite/` | The accepted programs of M2U-B, version v2 (the same files as `../4_llm/versions/v2/`). The programs of U2S-B are in `../../example_u2s_b/6_run/suite/`, version v0. |

The data source, the checker and the orchestration are in `../../runtime/`. They are the scripts used for the paper's continuous update test, with paths made relative.

## Run

Ports 15512, 14851, 14852 and 10112 on 127.0.0.1 must be free.

```bash
./run_demo.sh M2U-B
./run_demo.sh U2S-B
```

`--rounds N` sets the number of rounds, a multiple of 50, default 100. If `python3` is not a Python 3.9 with the packages of `requirements.txt`, set `PYTHON` to one that is.

For the chosen task the script checks that the two programs are byte-identical to the versions in `demo_inputs.json` and that the ports are free. It then calls `runtime/metamodel/experiments/zinc_smelting_expanded_v2/formal_experiment/continuous_run.py`. That script starts the data source, the target server and the converter once and changes the source values every round. It checks every target value against the expected result, in blocks of 50 rounds, and stops all processes it started at the end. `run_demo.py` prints the outcome, the number of rounds in time, with a wrong value and over the time limit, the update latency, and the CPU and memory use of the converter. Results are written to `results/<task>_<time>/`. The CPU and memory sampler reads `/proc`, so these two lines stay empty on macOS.

Output of `./run_demo.sh M2U-B` on macOS, with the local part of the results path shortened to `...`:

```text
running M2U-B: 100 rounds, recorded version v2 of trial C-M2U-B-01, results in .../example_m2u_b/6_run/results/M2U-B_20261218T134246Z
programs                                  recorded version v2 of trial C-M2U-B-01
outcome                                   completed
rounds run                                100
rounds updated in time                    100
rounds with a wrong value                 0
rounds over the time limit                0
update latency median / max (s)           0.992 / 1.104
converter CPU mean / max (% of one core)  - / -
converter memory mean / max (MB)          - / -
passed                                    True
```

`./run_demo.sh U2S-B` on the same machine: outcome `completed`, 100 of 100 rounds in time, no wrong value, latency median 1.054 s and max 1.071 s, `passed True`.

## Run other programs

After the two calls shown in `../4_llm/README.md`:

```bash
mkdir -p ../4_llm/my_calls/suite
cp ../4_llm/my_calls/converter/converter.py ../4_llm/my_calls/server/storage_server.py ../4_llm/my_calls/suite/
./run_demo.sh M2U-B --suite ../4_llm/my_calls/suite
```

The folder given by `--suite` must hold `converter.py` and `storage_server.py`. They are run as they are and are not compared with the recorded versions. The output says so, and the result is not a result of the recorded programs.

For example, with the programs written by the two calls against a local stand-in server that returned the recorded replies of requests 1 and 2, that is version v0, the output has these lines among others:

```text
note: --suite given; this run is not a run of the recorded version v2
outcome                                   startup_failed
rounds run                                0
passed                                    False
```

`results/<task>_<time>/logs/storage_server.log` gives the reason, the same as in the recorded round v0 (`../5_verification/rounds/v0/logs/storage_server.log`): `UaError: Non array Variant of type VariantType.UInt32 cannot have value None`, raised by `write_array_dimensions(None)` in the target server.

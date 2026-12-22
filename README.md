# ApexRL

A deep reinforcement learning research platform for training an autonomous F1 2021
driver that improves lap after lap.

The package is split so the learning layer never depends on the game being open:
telemetry decoding, the simulator, and all racing bookkeeping run offline, which is what
makes the logic testable and the test suite fast.

> **Mock data is never real performance.** The simulator exists to validate bookkeeping
> offline. Any number it produces is a simulation result and is labelled as one by the
> code that reports it.

## Requirements

- **Python 3.11 or newer** (developed and tested on 3.14; `pyproject.toml` enforces `>=3.11`)
- `numpy` and `pyyaml` at runtime
- `pytest` to run the tests

Optional extras, not needed for anything below: `gymnasium`, `stable-baselines3`, `torch`,
`tensorboard` (`pip install -e ".[rl]"`).

## Installation

From the project root:

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows
# source .venv/bin/activate     # macOS / Linux

pip install -r requirements.txt
pip install -e .                # installs the `apexrl` command
```

`pip install -e .` is what creates the `apexrl` console script. Without it you can still
run `python -m apexrl.cli`.

### Environment setup

The project needs no environment variables to run. `APEXRL_HOME` optionally relocates the
project root, which is how the tests get an isolated directory instead of writing into the
real tree.

F1 2021 must be configured to send UDP telemetry for live use
(`ip: 127.0.0.1`, `port: 20777`, `send_rate_hz: 20` in `config/f1_2021.yaml`).

## Command line

```bash
apexrl --help
apexrl config                       # dump the resolved default bundle
apexrl config racing --key racing.lap.min_lap_time_s
apexrl config --check               # validate only
apexrl mock                         # run the simulator end to end
apexrl mock --steps 4000 --json     # machine-readable output
apexrl telemetry                    # endpoint + decoder availability
```

`--json` works before or after the subcommand. Logs go to **stderr**, so command output on
stdout stays pipeable.

| Command | Status | Exit code |
| --- | --- | --- |
| `config` | implemented | 0 |
| `mock` | implemented | 0 |
| `telemetry` | implemented (status report only, no live capture) | 0 |
| `train` | **not implemented** | 3 |
| `evaluate` | **not implemented** | 3 |
| `dashboard` | **not implemented** | 3 |

Exit code `3` is deliberate and distinct from `1`. A command that is not built reports the
gap and exits non-zero, so a wrapper script can tell "not implemented yet" apart from
"your setup is broken". No stub ever exits 0.

## Project structure

```
apexrl/
  cli.py               command-line entry point
  control/             output devices, action filtering, safety override
  environment/         observation vector and observation config
  mock/                deterministic offline simulator and telemetry sources
  racing/              lap, sector, checkpoint, off-track bookkeeping
  recording/           JSONL session recorder and offline replay source
  telemetry/           TelemetryFrame contracts, UDP receiver
    f1_2021/           F1 2021 packet decoding (parser, adapter, synthetic)
  tracks/              circuit geometry, definitions, projection provider
  utils/               config loading, logging, path resolution
config/                YAML bundles: f1_2021, training, reward, observation,
                       controller, racing, dashboard
tests/                 pytest suite
data/ logs/ models/ checkpoints/ experiments/    generated artefacts
```

Writes are funnelled through `apexrl/utils/paths.py`, which discovers the project root from
its own location, so nothing is ever written outside the project.

## Recording and replay

A telemetry session can be written to JSONL and read back as an ordinary telemetry
source, with no game, socket or F1 install involved.

```python
from apexrl.recording import TelemetryRecorder, RecordedTelemetrySource

with TelemetryRecorder("data/telemetry/lap.jsonl", model="ppo-v3",
                       experiment_id="exp-014", game="f1_2021") as rec:
    rec.write(frame)

with RecordedTelemetrySource("data/telemetry/lap.jsonl") as source:
    frame = source.read()
```

The first line of the file is a metadata header recording the schema version, start
times, game, track, session, model and experiment. Each later line is one frame.

A few properties worth relying on:

- **A killed process loses at most the final line.** Every line is flushed as it is
  written, and a truncated line is skipped on read rather than aborting the replay.
- **Replay keeps the truth about the data.** A recorded live session still reports
  `LIVE`; it is not relabelled as mock. The header adopts the provenance of the first
  frame, so the header cannot claim a mode the frames contradict.
- **An existing recording is never silently overwritten.** A numeric suffix is added
  unless `overwrite=True`.
- **A partial record still yields a usable frame.** Missing fields fall back to their
  declared defaults and unconvertible values degrade to those defaults rather than
  raising, and fields written by a newer build are preserved under
  `extra["_unknown_fields"]` instead of vanishing.

## Configuration

Config is strict: an unknown key is a startup error, not a silently ignored typo.

```bash
apexrl config --list-bundles
apexrl config training --key training.total_timesteps
```

| File | Contents |
| --- | --- |
| `f1_2021.yaml` | UDP endpoint, player index, timeouts |
| `training.yaml` | PPO hyper-parameters, curriculum gates |
| `reward.yaml` | dense reward weights |
| `observation.yaml` | observation normalisation constants |
| `controller.yaml` | output device, action filter, safety override |
| `racing.yaml` | lap, sector, checkpoint, off-track rules |
| `dashboard.yaml` | read-only display settings (dashboard not built yet) |

## Logging

`apexrl.utils.logging_utils.setup_logging()` configures the `apexrl` logger once: console
plus a rotating file under `data/logs/`. Every line carries timestamp, level, module and
message.

```python
from apexrl.utils.logging_utils import get_logger

log = get_logger(__name__)
log.info("ready")
```

## Safety

These defaults are the reason a missing config file cannot be dangerous:

- AI is **disabled** by default (`controller.safety.ai_enabled: false`)
- F8 and Escape disengage
- Stale or invalid telemetry stops the car
- Running off track stops the car
- The controller only ever binds a configured virtual gamepad
- The dashboard is read-only and binds loopback only

## Tests

```bash
pytest                       # whole suite
pytest tests/test_foundation.py
```

681 tests, no game required.

| Area | Tests |
| --- | --- |
| Track geometry / loader / factory | 137 |
| Control (safety, session, config) | 126 |
| Observation | 112 |
| F1 2021 telemetry | 106 |
| Telemetry recording / replay / buffer | 65 |
| Racing state | 45 |
| Foundation (imports, CLI, logging) | 41 |
| Mock telemetry | 25 |
| Utils config | 24 |

## Implementation status

**Working and tested**

- strict YAML configuration with per-bundle loading and validation
- centralized logging (console + rotating file)
- CLI with working `config`, `mock` and `telemetry` commands
- circuit geometry, track definitions, projection provider, lap recorder
- F1 2021 packet decoding, parser, adapter and synthetic packet source
- UDP telemetry receiver and rolling frame buffer
- JSONL telemetry session recording and offline replay
- deterministic offline simulator with mock telemetry sources
- racing bookkeeping: laps, sectors, checkpoints, off-track, progress, records
- control layer: action filtering, safety override, device abstraction
- observation vector construction

**Not implemented**

- `apexrl.training` — training loop (`apexrl train`)
- `apexrl.analysis` — post-lap analysis (`apexrl evaluate`)
- `apexrl.dashboard` — live display (`apexrl dashboard`)
- `apexrl.agent` — PPO policy
- a Gymnasium `Env` wrapper joining the simulator to the policy

The next milestone is the Gymnasium environment, which is what turns the existing
bookkeeping into something trainable.

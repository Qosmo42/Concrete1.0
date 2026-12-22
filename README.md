# F1TENTH zero-shot track transfer

A steering policy trained by imitation on Melbourne completed **80 of 80 clean laps** across Monza, Spa, Brands Hatch and Catalunya in simulation. The same frozen checkpoint ran every target case at 2 m/s with no target training. Each circuit contributed ten grid starts and ten starts with lateral and heading offsets.

| Track | Grid starts | Varied starts |
| --- | ---: | ---: |
| Monza | 10/10 | 10/10 |
| Spa | 10/10 | 10/10 |
| Brands Hatch | 10/10 | 10/10 |
| Catalunya | 10/10 | 10/10 |

The controller used deterministic LiDAR and vehicle-state observations, steering-only control and 100 Hz physics. A clean finish required a directed circuit and valid finish-line crossing. The offline audit checked route, occupied-cell contact and time-to-collision flags across 2,681,038 saved physics transitions.

The result covers one imitation-trained checkpoint, four simulator circuits and the fixed reset panels. It provides no estimate across training seeds or on a physical vehicle. Catalunya served as a development circuit in the larger study. A separate sampled PPO evaluation on Melbourne completed 182 of 200 laps and is outside this replication package.

The [frozen experiment plan](configs/clean_transfer_v1.json) binds the cases, asset hashes and checkpoint. The [recorded run summary](artifacts/clean_transfer/zero_shot_v1_retry/summary.json) contains the measured counts. The [runtime receipt](artifacts/clean_transfer/zero_shot_v1_retry/runtime_sha256.json) records original source file digests.

## Reproduce the transfer run

The original six-worker run took about 30 minutes on Windows x64 with Python 3.11.4 and CPU PyTorch. From this directory, set up the pinned environment in PowerShell.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-g0-g1.lock.txt
git clone https://github.com/f1tenth/f1tenth_racetracks.git ../f1tenth_racetracks
git -C ../f1tenth_racetracks checkout b95c4eff766f6367d66b310ea20cd2c9563712c0
.\.venv\Scripts\python.exe scripts/setup_tracks.py ../f1tenth_racetracks
```

The track installer validates all 12 files against the frozen plan. For CSV and YAML files it tests LF and CRLF line endings and writes the exact matching bytes.

```powershell
.\.venv\Scripts\python.exe scripts/evaluate_clean_transfer.py --checkpoint artifacts/clean_lap/local_frozen_v1/policy_round_00.pt --output results/transfer --workers 6
.\.venv\Scripts\python.exe scripts/audit_clean_transfer_results.py --zero-shot results/transfer
```

Keep the output directory fresh. The full evaluator writes per-episode trajectories, which the audit reads from that output directory.

## Attribution

The vendored F110 simulator includes MIT-licensed files and a BSD 3-Clause dynamics module. The original notices are retained in the source headers, along with the [F110 archive license](racing/_vendor/f110/LICENSE) and [provenance and patch notes](racing/_vendor/f110/PROVENANCE.json).

The benchmark installer retrieves circuit assets from [F1TENTH Racetracks](https://github.com/f1tenth/f1tenth_racetracks) under its GPL-3.0 license. The circuit assets remain in the separate track distribution.

The project builds on [Racing-RL](https://github.com/luigiberducci/racing-rl) by Luigi Berducci. See the [original Racing-RL license](LICENSE-RACING-RL).

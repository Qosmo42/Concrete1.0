# What the measurements support

The experiments answer different questions. The public dataset estimates how this fixed rule behaves on later sessions. The synthetic suite isolates changes such as a global slowdown or per-key drift. Only the first contains human observations.

## Human data

Kevin S. Killourhy and Roy A. Maxion collected [a public benchmark](https://www.cs.cmu.edu/~keystroke/) for their DSN 2009 paper, [Comparing Anomaly-Detection Algorithms for Keystroke Dynamics](https://www.cs.cmu.edu/~maxion/pubs/KillourhyMaxion09.pdf). The file has 20,400 entries, from 51 people typing the same assigned phrase 50 times in each of eight sessions.

Download `DSL-StrongPasswordData.csv` from the benchmark page, keep it outside this repository and preserve its original line endings. The release measurement used [a public copy](https://github.com/rehassachdeva/Anomaly-Detection-for-Keystroke-Dynamics/blob/master/DSL-StrongPasswordData.csv) matching the checksum published by CMU. The program checks the exact source bytes, session order and row counts. It never fetches data.

```sh
python evaluate_cmu.py ../DSL-StrongPasswordData.csv
python tools/update_results.py
git diff -- research/cmu.csv docs/assets/results.js
```

Expected SHA-256 for the original CSV is `b11d23538b1865fa6ecf4e8b78567caa312e9c1027604bb022fcc6ad7eaa7a33`. The [aggregate results](cmu.csv) are included. Raw biometric records are excluded.

### Protocol

1. Sort subject IDs lexicographically. Use the first 24 for development and reserve the remaining 27 for evaluation. Other-person comparisons stay inside the same split. This is a single deterministic split, with no demographic stratification.
2. Use the nine DD intervals and ten H durations before Return. Convert seconds to milliseconds. Omit the redundant up-to-down intervals and all Return features.
3. For each person, train a fresh profile from one fixed window. **Cold** uses the first eight attempts of session 1. **Practiced** uses the last eight of session 1. **Late** uses the last eight of session 4. No rejected enrollment row is replaced.
4. For each usable profile, compare all 200 later attempts from that person in sessions 5–8. Compare the first five attempts from each of these sessions from each other person in the same split. Each held-out profile therefore has 520 other-person comparisons.
5. Count an incomplete test trace as a non-match for every rule. Record that count separately in the CSV. Exclude failed enrollments from both denominators. People whose enrollment failed can still supply test traces for other targets.
6. Divide matches by evaluated attempts within each group. The same-person non-match rate is one minus the same-person match rate. The other-person match rate is the false-match rate in this protocol.

These are custom fixed-threshold comparisons. The original CMU evaluation used a different enrollment size, different probes and an equal-error-rate metric. Direct leaderboard comparisons would be misleading.

### Held-out comparison

Each cell shows **same-person match % / other-person match %**. A useful improvement raises the first number while keeping the second low. Compare the two together.

| Enrollment window | Original v2.1 gap rule | Corrected gaps with guard | Keyprint gaps + holds |
| --- | ---: | ---: | ---: |
| Cold | 0.56 / 1.45 | 0.98 / 1.78 | 7.98 / 3.22 |
| Practiced | 15.78 / 1.35 | 17.34 / 1.79 | 32.30 / 3.70 |
| Late | 35.48 / 0.86 | 39.37 / 1.21 | 57.37 / 2.17 |

In the late window, Keyprint missed **2,217 of 5,200** same-person attempts and incorrectly matched **294 of 13,520** other-person attempts. That is too much error for an access decision. A later window also means more practice and a different gap to test time. These figures cannot establish which variable caused the change.

The 27 people are the independent units of interest. Many comparisons share the same typist, enrollment and probe. Treating the thousands of comparisons as independent volunteers would greatly overstate precision. The results cannot establish performance for another population, arbitrary phrases or modern browser hardware.

### Comparison rules

All rules receive the same validity filter, enrollment windows and probes. `fingerprint.compare(..., adjust=False)` reproduces the v2.1 gap decision on complete traces. The intermediate rule estimates pace, uses the same v2.1 tolerances, and requires at least 82 points and at most one outlier for a change beyond ±15%. The ungated variant appears only in the synthetic CSV.

The [final rule](model.md) uses different spreads and threshold as well as key holds. This is a comparison of complete rules. It cannot quantify the causal benefit of adding holds alone. Parameters were selected after inspecting development-set behavior. The holdout is a check of those choices, not a guarantee of future performance.

## Synthetic stress test

```sh
python benchmark.py
python tools/update_results.py
python tests/parity.py
```

The two random streams use seeds 20261220 and 20261221. Each of 80 artificial profiles gets ten test traces per condition. The script uses the same profile and probe across rules. See [the generator](../benchmark.py) and [all counts](synthetic.csv).

| Input change | Keyprint matches out of 800 | Interpretation |
| --- | ---: | --- |
| Ordinary jitter | 800 | A simplified control with stable timing |
| Gaps ×1.30, holds ×1.07 plus jitter | 767 | Global slowdown can preserve the relative pattern |
| Gaps ×0.80 plus jitter | 777 | The correction also works in the other direction |
| One extra 210 ms pause | 510 | A moderate interruption can survive clipping and the guard |
| Shifted keys with the original template | 94 | A single scale cannot explain local changes |
| The identical probes with a separately enrolled template | 800 | Calibration works in a generator built around stable centers |
| Independent centers | 6 | Some unrelated traces still match |
| Similar centers scaled by 1.20 with larger noise | 92 | A deliberately difficult negative control |

The two changed-key rows differ only in the reference. Their difference is a functional demonstration of explicit recalibration. The generator does not emulate any particular keyboard. It does not model posture, pain, fatigue, network latency or skill acquisition. The labels describe a scenario, not the cause of a measured pattern.

## A better follow-up study

Recruit consenting participants who can opt out, use a public phrase and avoid recording genuine credentials. Counterbalance two physical keyboards across people. Collect repeats on different days, separating familiarization from enrollment. Ask for an optional self-reported tiredness rating during ordinary use. Do not induce discomfort.

Keep device and fatigue labels separate. Reserve entire participants before selecting thresholds. For each condition, publish failed enrollment counts, missing traces, same-person misses, other-person matches and participant-level uncertainty. Compare an unchanged primary profile against a separately trained profile on identical held-out attempts. Predefine how any additional verification would work before evaluating usability.

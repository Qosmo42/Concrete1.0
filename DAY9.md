# Day 9 • Technical report and independent reproduction

## Question

How closely does a small feedforward network approximate a disk trajectory for unseen releases drawn from the generator? The unit of generalization is a complete 400 ms release. The task predicts a requested position directly from the initial conditions and time. It does not roll predictions forward.

## Protocol

Day 6 generated 20,000 positions at 50 Hz. The seeded 70/15/15 split grouped by release before generating rows. A structural audit checked IDs, exact configurations, finite values and time grids. Test labels had been stored and audited for integrity. They were excluded from training and checkpoint selection.

Day 7 compared two baselines and eight learned configurations. The winning epoch was 79 of 80. Nine raw inputs were augmented by gravity projected along the slope, hypothetical free-fall displacement and analytical contact time. The last feature depends only on initial geometry and gravity. A measured future collision timestamp would leak the answer. Standardization used training statistics. Training minimized coordinate MSE in centimetres using Adam. Selection minimized validation mean Euclidean error. The SHA-256 in metrics.json identifies the frozen weights. This run made no parameter updates.

## Read the metric

For each frame calculate 1,000 × sqrt((predicted x − x)² + (predicted y − y)²) with coordinates in metres. Average 20 distances per scene, then 150 means. Each scene contributes equally. Errors of +3 and −4 mm produce 5 mm of distance. Averaging signed errors could hide failures.

Validation mean was 1.301 mm. Test mean was 1.520 mm, 0.219 mm higher. Selection favored validation performance. Sampling variation is another possible contributor. This alone cannot diagnose overfitting. The test 90th percentile of scene means was 2.208 mm. The worst scene average was 4.824 mm on scene 27. The average at 400 ms was 2.139 mm.

The percentile bootstrap samples 150 whole scene means with replacement 10,000 times. Its 2.5th and 97.5th percentiles are 1.413 and 1.635 mm. Adjacent frames share physical conditions, so sampling independent rows would discard dependence. This interval describes uncertainty in the mean for one frozen model under the sampled distribution. It excludes retraining variation and physical measurement error.

## Diagnose a failure

![Test error by horizon and axis breakdown](results/test.png)

The single largest miss occurred on scene 714. Its slope was 17.24°, gravity 11.90 m/s², friction 0.084 and elasticity 0.484. At 360, 380 and 400 ms the model missed by 5.37, 8.82 and 12.01 mm. The simulator’s height stayed at 14.54 mm. At 400 ms the horizontal coordinates were 69.43 mm simulated and 81.44 mm predicted. The height difference was −0.078 mm. The model overshot horizontally. The outputs are direct predictions, so this is a horizon-dependent error rather than a chain of recursively amplified mistakes. To investigate, sweep friction and gravity on fresh validation scenes and compare errors after ground contact. Do not tune on scene 714.

## Separate stress experiment

Reused the same 100 fresh seeded setups in three conditions. Extended flat ground and 20 observation times are shared. Altered only gravity or elasticity relative to control.

| Condition | Gravity | Elasticity | Mean miss |
|---|---:|---:|---:|
| Control | 9.81 | 0.15 | 1.151 mm |
| Low gravity | 1.62 | 0.15 | 5.238 mm |
| High rebound | 9.81 | 0.90 | 7.606 mm |

The generator trained on gravity 3–12 and elasticity 0–0.6. This comparison supports caution in these two settings. It does not quantify every unfamiliar environment. The experiment is separate from the main test result. A future real-world study would use calibrated video and manually checked disk centres at synchronized timestamps.

## Five-hour practice plan

1. Spend 45 minutes following one row from test.csv through features.py and forecast.py. Write down which fields are hidden from the model.
2. Spend 60 minutes independently computing the distance for scene 714 and a mean for all its rows using results/predictions.csv.
3. Spend 60 minutes explaining the bootstrap and comparing stress conditions. Predict the direction of change before opening results.
4. Spend 60 minutes launching the demo from a fresh folder. Explain why a horizontal floor replaces the detected finite one.
5. Spend 75 minutes practicing the two-minute walkthrough, implementing one function from memory and answering questions without notes.

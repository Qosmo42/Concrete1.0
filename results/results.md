# Results (n_val=297, n_test=237 phone photos in 149 bursts)

| model | val macro-F1 | phone macro-F1 | domain drop (95% CI) | ECE phone before→after T | T |
|---|---|---|---|---|---|
| scratch CNN | 27.7 ± 0.7 | 17.0 ± 0.4 | 10.8 [5.7, 15.5] | 0.099 → 0.075 | 1.23 |
| ResNet-18 fine-tuned | 64.2 ± 0.8 | 47.1 ± 3.5 | 17.2 [9.8, 24.6] | 0.249 → 0.116 | 1.73 |

Mean ± std over seeds, in macro-F1 points.

**Main comparison** (phone macro-F1, fine-tuned − scratch): 30.1 points, 95% CI photo-level [24.3, 35.8], burst-level [21.9, 37.4].

**Selective prediction (fine-tuned, calibrated, threshold chosen on validation):**

| seed | threshold | val coverage | val acc | phone coverage | phone acc (answered) | phone acc (all) |
|---|---|---|---|---|---|---|
| 0 | 0.873 | 20.9 | 95.2 | 10.1 | 83.3 | 45.6 |
| 1 | 0.857 | 20.9 | 95.2 | 13.1 | 71.0 | 49.8 |
| 2 | 0.845 | 26.9 | 95.0 | 11.8 | 75.0 | 51.9 |

**Per-class phone F1 (mean over seeds):**

| class | scratch | fine-tuned |
|---|---|---|
| sleeping | 23.2 | 37.2 |
| eating | 0.0 | 67.5 |
| grooming | 7.4 | 32.2 |
| sitting | 30.1 | 47.0 |
| lying_awake | 26.4 | 60.4 |
| playing | 14.7 | 38.1 |

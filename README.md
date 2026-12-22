# Genesis Lite

**Siddharth Tiwari** · Computer vision, rigid-body simulation and trajectory prediction

Sketch a ramp or upload a photograph. Watch a simulated disk roll alongside a small neural network’s forecast, then scrub to the largest disagreement. Runs locally on CPU.

![Held-out error and worst-case breakdown](results/test.png)

## Run the studio

Use Python 3.13 on Windows. From the extracted repository folder in PowerShell run

    python -m venv .venv
    .\.venv\Scripts\python.exe -m pip install -r requirements.txt
    .\.venv\Scripts\python.exe day8.py

On macOS or Linux use python3 and .venv/bin/python instead. Windows users can also double-click Start-Genesis.cmd after setup. The server opens a browser on a free loopback port. Keep the terminal open and press Ctrl+C to quit. No API keys, retraining or private photos required.

1. Try **Example**, pause, then select **Jump to worst miss**. Green follows Pymunk. Gold is the network’s prediction.
2. Change gravity to 1.62 m/s² to explore extrapolation. Restore the defaults before comparing other parameters.
3. For **Sketch**, click the top, lower-right foot and disk centre above the upper third. For **Upload photo**, use a closely cropped JPEG or PNG with dark ink on plain paper. Draw one downward ramp and a separate circle. The initial ramp length is assumed to be 13 cm. A missing disk triggers a labeled sample disk.

The default example runs a synthetic drawing through OpenCV unless photos/03_scene.jpeg exists locally. Photo-derived geometry initializes a standardized horizontal track. The app processes photos in memory. Use only trusted local images. This is a local demo and has no public hosting configuration.

## How it works

| Stage | Implementation | Design choice |
|---|---|---|
| Vision | [Preprocessing](day2.py) and [detection](day3.py) | Adaptive threshold, connected components, Canny, Hough candidates, line refinement |
| Geometry | [Coordinates](day4.py) | Ramp foot as origin, metres, positive y upward |
| Reference | [Simulator](day5.py) | 20 g uniform disk, Pymunk at 2,000 Hz |
| Dataset | [Generator](day6.py) | 1,000 seeded releases, 20 positions each from 20 to 400 ms |
| Learning | [Training](day7.py) and [MLP](network.py) | Two 64-unit ReLU layers and two linear outputs |
| Inference | [NumPy](forecast.py) and [features](features.py) | 5,122 parameters, no PyTorch runtime required |
| UI | [Server](day8.py) and [canvas](studio.js) | Independent simulation and prediction, time-aligned scoring |
| Evaluation | [Locked benchmark](day9.py) | Checks original weight hash before scoring |

## Results

Each scene belongs to one split. The 700 training scenes fit the models. The 150 validation scenes informed feature and checkpoint selection. The 150 test scenes were scored after freezing the network. No scene ID or exact setup crossed splits. One row split experiment on training data put all 689 evaluation scene IDs in both groups.

| Mean Euclidean position error | Validation | Held-out test |
|---|---:|---:|
| Selected MLP | 1.30 mm | **1.52 mm** |
| At 400 ms | 1.72 mm | 2.14 mm |
| 90th percentile of scene means | 1.87 mm | 2.21 mm |

The mean gives each trajectory equal weight. A 10,000-resample scene bootstrap gives a 95% interval of 1.41–1.63 mm for the test mean under this synthetic distribution. The largest individual miss was 12.01 mm. See the [evaluation report](DAY9.md), [metrics](results/metrics.json), [frame-level predictions](results/predictions.csv) and [validation leaderboard](day7_results/scores.csv). Adding physics-derived features reduced the MLP’s validation error by 28.7% in one seeded run.

## Reproduce

With the runtime environment above, run

    .\.venv\Scripts\python.exe -m unittest
    .\.venv\Scripts\python.exe day9.py

The benchmark reads the bundled original CSVs and checkpoint. It overwrites derived metrics and predictions. A rerun verifies the published result. It is not a new blind experiment. For further tuning collect a fresh holdout. The data generator is optional. Run day6.py only in a separate working copy because it replaces the original data.

To retrain in a separate copy, use a second Python 3.13 environment and requirements-ml.txt. Run day7.py, day7.py --mlp, report7.py and forecast.py in that order. Run plot_test.py to render the benchmark plot using Matplotlib. Retraining replaces the checkpoint and can change the hash. Keep the reference run intact.

## Scope

The benchmark covers synthetic dynamics with known inputs. It does not measure real ball motion, image detection accuracy or end-to-end camera error. Air resistance, variable mass, multiple ramps, perspective correction and rolling resistance are outside this model. The MLP has no hard collision constraints. Range warnings check individual variables only. See [dataset ranges](DAY6.md) and [training notes](DAY7.md).

## Learning path

[Pixels](DAY1.md) · [Ink](DAY2.md) · [Shapes](DAY3.md) · [Coordinates](DAY4.md) · [Motion](DAY5.md) · [Data](DAY6.md) · [ML](DAY7.md) · [Studio](DAY8.md) · [Evaluation](DAY9.md)

Earlier notebooks and lessons describe the development laptop and private experiments. Use the setup above for a fresh checkout. AI assistance was used for implementation, documentation and testing.

# Day 6 • Forecast a new scene

The question is where a disk released from rest will be at a requested time. One row is a question about a scene. One scene supplies 20 related questions. The independent unit for evaluation is the scene.

## 1 • Generate (60 min)

Run from GenesisLite. Rebuilding replaces generated CSVs. The optional chart uses the Anaconda environment with matplotlib 3.10.6. The generator needs only the project environment.

    $py = '..\..\work\genesis-env\Scripts\python.exe'
    & $py day6.py
    & $py -m unittest
    python plot_day6.py

Seed 42 determines the split and a separate reproducible random stream per scene. Keep the seed, code and pinned physics version fixed for comparisons. Different platforms may have small floating point differences.

Day 5 uses the photographed scene. Day 6 samples idealized ramps with the same origin and SI units. A positive angle here is the magnitude of a downhill slope. The ground is flat and extended so fast trajectories remain observable at 400 ms. The 20 g uniform disk starts at rest. Integration runs at 2000 Hz. Keep every 40th step, starting at step 40. This yields 50 samples per second. Time zero is omitted because the starting position is already supplied.

The design ranges are uniform: 15–40 degrees, length 12–24 cm, radius 8–16 mm, gravity 3–12 m/s², friction 0–0.9 and elasticity 0–0.6. Choose a point 15–35% down the ramp, move one radius along its normal and lift 5–35 mm vertically. This avoids starting inside the ramp. Each release is checked for a ramp collision. These choices define a synthetic distribution, not measured properties of real balls.

## 2 • Features (60 min)

Read schema.json. Only the nine fields in features are baseline inputs. scene_id is a grouping key. The two targets are the centre coordinates in metres. Use features.engineer(row) for an optional second model. Gravity along the slope is g sin(angle), a component rather than the actual acceleration of a rolling disk. Free fall gives 0.5 g t² before impact. For a line y = -x tan(angle), a touching disk centre is r/cos(angle) above that line vertically. Subtract this offset from the initial vertical clearance and solve for contact time. This estimate uses only release information. A logged collision timestamp would leak future information.

## 3 • Explore (60 min)

Open day6_data/training.png. Compare the six curves. A rising centre height after a local minimum suggests rebound. A plateau can indicate horizontal motion. Colour encodes gravity on the scatter plot. Similar angles can produce different displacements. To estimate a causal effect, rerun the same scene changing only one parameter.

## 4 • Audit leakage (60 min)

The split assigns entire IDs before generating rows. audit() rejects repeated IDs or exact setups, changing parameters, incomplete time grids and nonfinite numbers. Try the practice split in plot_day6.py. Adjacent samples are highly related. Row splitting measures interpolation within familiar trajectories. It cannot fairly estimate generalization to an unseen setup. A controlled follow-up varying only friction for the same ramp should group by parent geometry if the goal is unseen ramps.

## 5 • Plan the next experiment (60 min)

Fit preprocessing on training data only. Pick models and features on validation. Freeze choices before opening test scores. Compare raw features with raw plus engineered features using identical splits. Compute Euclidean error per frame in cm, then average per scene. Also report 400 ms error. Compare with a stationary predictor and a free-fall predictor. The latter is physically invalid after impact, which is precisely why it is useful as a baseline. Report limitations for angles outside the training range and unfamiliar surfaces. The photo used to develop the simulator is a demonstration, not an independent physical validation.

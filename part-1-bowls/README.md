# Part I: the bowl

Does bowl shape change the splash? An automated search designed 48 bowls and tested them against six familiar shapes. The winner cut high splashes from 17 to 8 in 120 unseen drops. The median peak fell by 4.6%.

[![Water speed in a redesigned bowl](../media/still-velocity.jpg)](https://raw.githubusercontent.com/noclipepe/poseidons-kiss/main/media/poseidons-kiss.mp4)

[Watch the film](https://raw.githubusercontent.com/noclipepe/poseidons-kiss/main/media/poseidons-kiss.mp4) · [Full study](../README.md#3-part-i-can-a-bowl-prevent-it) · [Methods](../docs/METHODS.md)

## Files

| File | What it does |
| --- | --- |
| [`solve.cpp`](solve.cpp) | The fluid solver. One bowl and one drop in, peak height out |
| [`shapes.py`](shapes.py) | The six reference bowls |
| [`search.py`](search.py) | Designs, screens and validates |
| [`verify.py`](verify.py) | Checks the tables against the archived arrays |
| [`data/runs.csv`](data/runs.csv) | 888 runs |
| [`data/profiles.csv`](data/profiles.csv) | 54 bowls. Custom #18 is zero-based row 23 |
| [`Study.txt`](Study.txt) | Original lab notes |

![Custom #18 in the closing scene of the film](../media/still-no-kiss.jpg)

*The closing scene of the film. The 3D bowl and the sitter are illustrations.*

## Reproducibility

### Verify the archived data

From this folder, use Python 3 with NumPy installed.

```sh
python3 -m pip install numpy
python3 verify.py
```

The verifier compares the CSV values with the archived NumPy arrays, checks that the trial inputs are paired, and prints the validation summary.

### Run a fresh search

On Linux with GNU C++ and the same Python dependencies, work in a copy of this folder.

```sh
g++ -std=c++17 -O3 -ffast-math solve.cpp -o solve
python3 search.py
python3 verify.py .
```

The search writes new `runs.csv`, `profiles.csv`, and `study.npz` files in the working folder. Running `verify.py .` reads those generated files. Running `verify.py` without an argument reads the original files under `data/`.

The seed is fixed. Compiler and floating-point differences can still change particle trajectories, rankings, and which profiles advance. A later run documented in the archive used GCC 14.2.0 and NumPy 2.3.5 and selected Classic oval (profile 0) and Custom #18 (profile 23), with 17 and 7 high splashes, respectively. The table and video report the original Wide basin comparison.

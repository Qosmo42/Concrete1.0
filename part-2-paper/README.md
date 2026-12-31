# Part II: the paper

Does toilet paper on the water lower the splash? One sheet is unreliable. Two connected sheets lowered it in 115 of 150 drops.

[![One sheet, contact](../media/still-hit.jpg)](https://raw.githubusercontent.com/noclipepe/poseidons-kiss/main/media/poseidons-kiss-2.mp4)

[Watch the film](https://raw.githubusercontent.com/noclipepe/poseidons-kiss/main/media/poseidons-kiss-2.mp4) · [Full study](../README.md#4-part-ii-can-toilet-paper-prevent-it) · [Methods](../docs/METHODS.md)

## Files

| File | What it does |
| --- | --- |
| [`strip.cpp`](strip.cpp) | The Part I solver with a flexible strip on the surface |
| [`study.py`](study.py) | Screens 41 layouts, validates the best ones |
| [`sense.cpp`](sense.cpp), [`replay-target.py`](replay-target.py) | Repeats the validation with an eggplant-shaped sensor |
| [`extra.py`](extra.py) | Writes `target-hits.csv` and `folding.csv` |
| [`verify.py`](verify.py) | Checks the tables against the archived arrays |
| [`trials.csv`](trials.csv) | 1,230 screening runs and 450 validation runs |
| [`target-hits.csv`](target-hits.csv), [`folding.csv`](folding.csv) | Eggplant contacts and paper width over time |
| [`bounds.dat`](bounds.dat), [`target.png`](target.png) | The eggplant, as data and as itself |
| [`Study.txt`](Study.txt) | Original lab notes |

## Check the archive

```sh
python3 part-2-paper/verify.py
```

## Run it again

On Linux with `g++` and NumPy. Work in a copy, because the scripts overwrite the tables.

```sh
cp -r part-2-paper rerun-paper
cd rerun-paper
g++ -std=c++17 -O3 -ffast-math strip.cpp -o strip
python3 study.py
python3 replay-target.py
```

`replay-target.py` stops if the new runs differ from the archive in any digit. That is expected on other compilers. [Section 5](../README.md#5-does-it-survive-a-different-compiler) of the study shows what changes and what doesn't.

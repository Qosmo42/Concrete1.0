# ZnO, TiO₂ and ZnO/TiO₂ bilayer memristive switching: VTEAM simulation code

This repository contains the code that generates every figure and table in

> Fatih Gül, *Simulation-Driven Comparison of ZnO, TiO₂, and ZnO/TiO₂ Bilayer Memristive
> Switching for Nanoscale Resistive Devices*, Journal of NanoScience in Advanced Materials
> (2026), in press.

The study is purely computational. A single phenomenological compact model (VTEAM;
Kvatinsky et al., IEEE TCAS-II 62(8), 786–790, 2015, doi:10.1109/TCSII.2015.2433536) with a
direction-dependent Biolek-type window function is parameterised from the published
literature. The ZnO/TiO₂ bilayer is treated as an ideal series combination of the two
single-oxide elements. No experimental data are used and no device was fabricated for this
work.

## Reproduce

```bash
pip install -r requirements.txt
python3 code/sim_zno_tio2.py     # Figures 1–5, Table 1, convergence check (about 10 s)
python3 code/make_schematic.py   # Figure 6 (device structures)
```

Tested with Python 3.13, NumPy 2.2 and Matplotlib 3.10. The simulation is deterministic: it
uses no random numbers, so the outputs are reproduced exactly.

## Outputs

| File | In the article |
|---|---|
| `figures/figure1_iv_hysteresis.png` | Figure 1: steady-state I–V loops of the three configurations |
| `figures/figure2_bilayer_mechanism.png` | Figure 2: layer-resolved bilayer mechanism over the first cycle |
| `figures/figure3_multicycle.png` | Figure 3: multi-cycle convergence of the bilayer |
| `figures/figure4_mobility_sweep.png` | Figure 4: sensitivity to ionic mobility (0.1–10×) |
| `figures/figure5_thickness_sweep.png` | Figure 5: sensitivity to oxide thickness (0.5–2×) |
| `figures/figure6_device_structures.png` | Figure 6: device structures and equivalent circuit |
| `results/table1_metrics.csv` | Table 1 (and the simulated rows of Table 2) |
| `results/multicycle.csv` | per-cycle bilayer metrics behind Figure 3 |
| `results/convergence.csv` | time-step convergence check (N = 4000 vs 32000), Method section |
| `results/summary.txt` | plain-text summary of Table 1 |

The model parameters (Table 3 of the article) are defined in the `PARAMS` dictionary at the
top of `code/sim_zno_tio2.py`, together with their literature provenance.

## Author

Fatih Gül, Department of Electrical-Electronics Engineering, Artificial Intelligence and
Internet of Things Research Laboratory, Recep Tayyip Erdoğan University, Rize, Türkiye.
ORCID [0000-0001-5072-2122](https://orcid.org/0000-0001-5072-2122)

## Licence

MIT (see `LICENSE`).

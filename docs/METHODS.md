# Methods

Everything here describes [`solve.cpp`](../part-1-bowls/solve.cpp), [`strip.cpp`](../part-2-paper/strip.cpp) and [`sense.cpp`](../part-2-paper/sense.cpp). Back to the [study](../README.md).

## 1. Governing model

Water is treated as incompressible and inviscid, with a free surface open to empty space.

$$\frac{\partial \mathbf{u}}{\partial t} + (\mathbf{u}\cdot\nabla)\mathbf{u} = -\frac{1}{\rho}\nabla p + \mathbf{g}, \qquad \nabla\cdot\mathbf{u} = 0$$

No viscosity term is solved. The scheme still dissipates energy numerically.

## 2. One time step

1. **Gravity.** Each marker gains $\mathbf{g}\Delta t$.
2. **Markers to grid.** Velocities are spread to the faces of a staggered grid with bilinear weights $w$:

$$u_f = \frac{\sum_p w_{fp}u_p}{\sum_p w_{fp}}$$

3. **Boundaries.** Faces that touch a wall carry zero normal velocity. Faces above and below the projectile carry its vertical speed.
4. **Projection.** 19 Gauss–Seidel sweeps with over-relaxation 1.55 remove most of the divergence. Cells holding more than five markers push outward slightly, which counters clumping.
5. **Grid to markers.** The update blends FLIP, which keeps detail, with PIC, which keeps calm:

$$u_p \leftarrow \bar{u}^{\mathrm{new}} + \alpha(u_p - \bar{u}^{\mathrm{old}}), \qquad \alpha = 0.91$$

6. **Advection and contact.** Markers move, then are pushed out of the projectile and the walls.

| Constant | Value |
| --- | ---: |
| Grid spacing | 6 mm |
| Grid size | 84 × 90 cells |
| Marker spacing at start | 3 mm |
| Time step | 1.5 ms |
| Steps per drop | 340, or 510 ms |
| FLIP share $\alpha$ | 0.91 |
| Pressure sweeps | 19 |
| Gravity | 9,810 mm/s² |
| Still water depth | 100 mm |
| Release height | 230 mm, bottom of the projectile to the water |

## 3. The projectile

A rigid circle of radius $r$ falls freely from rest:

$$y(t) = y_0 - \tfrac{1}{2} g t^2$$

Over the last 32 mm it decelerates smoothly to rest, just above the floor or at the first point where the walls stop it. Its path is fixed in advance. The water feels the projectile, and the projectile does not feel the water.

## 4. Bowl geometry

A bowl is fourteen numbers: the distance from the center to the left and right wall at 0, 40, 100, 150, 210, 260 and 300 mm above the floor. Straight lines connect them. Water depth is fixed, so wider bowls hold more water.

**Search.** 24 random bowls, half symmetric and half not. Then two rounds of 12 mutants, each a copy of one of the three current leaders with every lower wall point moved by up to 15 mm. The objective is the median peak height over 12 drops.

## 5. Paper

Paper is the top layer of markers within a given width, linked in a chain. A link of length $\ell$ longer than its rest length of 3 mm is pulled back, and neighbors share part of their velocity:

$$s = \max(0, \ell - 3), \qquad \Delta\mathbf{x} = 0.36 s \hat{\mathbf{n}}$$

Six passes run per step in alternating directions. The chain resists stretching and folds freely. One sheet spans 102 mm and two connected sheets span 204 mm. The coefficients were chosen for plausible behavior and are not calibrated against real paper.

## 6. Outcomes

| Outcome | Definition |
| --- | --- |
| Peak height | Highest marker over all steps, minus 100 mm. Paper markers count. |
| High splash | At least three markers at or above +97 mm at the same step |
| Eggplant hit | Any marker inside a fixed 145 mm silhouette whose tip hangs at +97 mm, at any step |
| Horizontal span | Rightmost minus leftmost paper marker, which differs from its length once folded |

The eggplant is a sensor. Water passes through it.

## 7. Design of experiments

| | Part I | Part II |
| --- | --- | --- |
| Bowl | 54 candidates | Classic oval, profile 0 |
| Screening | 54 bowls × 12 drops = 648 | 41 layouts × 30 drops = 1,230 |
| Screening radii, mm | 18, 23, 27, 31 | 18, 21, 24, 27, 29, 31 |
| Screening offsets, mm | −15, 0, 15 | −20, −10, 0, 10, 20 |
| Validation | 2 bowls × 120 drops = 240 | 3 layouts × 150 drops = 450 |
| Validation radii, mm | uniform, 16 to 32 | uniform, 16 to 32 |
| Validation offsets, mm | uniform, −20 to 20 | uniform, −22 to 22 |
| Seed | 1791 | 219 |
| **Total** | **888** | **1,680** |

## 8. Statistics

[`statistics.py`](../checks/statistics.py) computes everything from the archived validation runs.

- **Sign test** on how many pairs improved.
- **Wilcoxon signed-rank test** on the size of the change.
- **Exact McNemar test** on high splashes, using only the drops where the two setups disagree.
- **Bootstrap interval** for the median paired change, 20,000 resamples.

| Comparison | Pairs improved | Sign | Wilcoxon | Median change, 95% interval | High splashes | McNemar |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Wide basin → Custom #18 | 66 / 120 | 0.32 | 0.23 | −2.3 mm (−9.2, +2.0) | 17 → 8 | 0.093 |
| No paper → 1 sheet | 76 / 150 | 0.93 | 0.031 | −0.6 mm (−4.9, +2.4) | 6 → 15 | 0.035 |
| No paper → 2 sheets | 115 / 150 | 4 × 10⁻¹¹ | 3 × 10⁻⁹ | −8.6 mm (−12.2, −6.9) | 6 → 3 | 0.51 |
| 1 sheet → 2 sheets | 102 / 150 | 1 × 10⁻⁵ | 7 × 10⁻⁵ | −9.0 mm (−12.4, −4.4) | 15 → 3 | 0.004 |

These tests were added after the experiments. They are not corrected for multiple comparisons, and they describe drops inside this model only.

## 9. Data dictionary

**`part-1-bowls/data/runs.csv`**, 888 rows

| Column | Meaning |
| --- | --- |
| `stage` | `fit` for screening, `validation` for the final comparison |
| `profile` | Bowl, zero-based. 0 to 5 are references, 6 to 53 are Custom #01 to #48 |
| `offset_mm`, `radius_mm` | Landing point from center and projectile radius |
| `peak_mm` | Peak height above still water |
| `markers_above_97mm` | Most markers above the line at any one step |

**`part-2-paper/trials.csv`**, 1,680 rows

| Column | Meaning |
| --- | --- |
| `stage` | `screen` or `validation` |
| `layout`, `sheets`, `sheet_center_mm` | Layout number, sheets used, center of the strip |
| `case` | Drop number, shared by all layouts in a stage |
| `drop_offset_mm`, `radius_mm` | Landing point from center and projectile radius |
| `peak_mm`, `max_simultaneous_markers_at_97mm` | As above |

**`part-1-bowls/data/profiles.csv`** lists the left distances `L0` to `L300`, then the right distances `R0` to `R300`, in mm. **`target-hits.csv`** holds eggplant contacts at nine positions. **`folding.csv`** follows the paper through drop 66. The `.npz` files hold the same results as arrays.

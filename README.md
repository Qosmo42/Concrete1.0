# Poseidon's Kiss

### A numerical study of toilet splashback, in two parts

*2,568 simulated drops. 54 bowls. 40 paper layouts. One eggplant.*

| Part I: the bowl | Part II: the paper |
| :---: | :---: |
| [![Six bowls, the same drop, six different splashes](media/part-1.webp)](https://raw.githubusercontent.com/noclipepe/poseidons-kiss/main/media/poseidons-kiss.mp4) | [![The same drop with and without one sheet of toilet paper](media/part-2.webp)](https://raw.githubusercontent.com/noclipepe/poseidons-kiss/main/media/poseidons-kiss-2.mp4) |
| [Watch the film](https://raw.githubusercontent.com/noclipepe/poseidons-kiss/main/media/poseidons-kiss.mp4) · [Code and data](part-1-bowls) | [Watch the film](https://raw.githubusercontent.com/noclipepe/poseidons-kiss/main/media/poseidons-kiss-2.mp4) · [Code and data](part-2-paper) |

**Contents:** [Abstract](#abstract) · [Findings](#findings) · [Background](#1-background) · [Methods](#2-methods) · [Part I](#3-part-i-can-a-bowl-prevent-it) · [Part II](#4-part-ii-can-toilet-paper-prevent-it) · [Robustness](#5-does-it-survive-a-different-compiler) · [Review](#6-community-review) · [Limitations](#7-limitations) · [Reproduce it](#8-reproduce-it) · [FAQ](#9-frequently-asked-questions)

## Abstract

*Poseidon's kiss* is the upward jet of toilet water that follows a solid impact and reaches the person responsible. We study it with a two-dimensional hybrid FLIP/PIC fluid solver.

In **Part I**, an automated search designs 48 new bowls and tests them against six familiar shapes. The winner has a narrow floor and walls that flare outward just above it. Over 120 unseen drops it cuts high splashes from 17 to 8, a 53% reduction, while the typical splash barely changes.

In **Part II**, we test the folk remedy of laying toilet paper on the water. One sheet lowers the splash in 76 of 150 drops, which is a coin flip. Two connected sheets lower it in 115 of 150 (*p* < 10⁻¹⁰). We then rebuild both solvers with four sets of compiler flags. The bowl result and the two-sheet result survive every build. The verdict on one sheet does not. An independent review finds that the bowl's advantage also depends on how the projectile moves.

No physical toilets were involved.

## Findings

| | Question | Answer | Evidence | Survives every build? |
| :---: | --- | --- | --- | :---: |
| **1** | Does bowl shape matter? | Yes. Median peaks range from 64 to 120 mm for the same 12 drops. | [Fig. 2](#31-screening) | not retested |
| **2** | Can a search find a better bowl? | It halves the high splashes. It leaves the typical one alone. | 17 → 8 of 120, *p* = 0.09 | yes, but [see review](#6-community-review) |
| **3** | Does one sheet of paper help? | Don't rely on it. | 76 of 150, *p* = 0.93 | **no** |
| **4** | Do two sheets help? | Yes. | 115 of 150, *p* = 4 × 10⁻¹¹ | yes |
| **5** | Where do they go? | Near the center, as one strip. | [Fig. 6](#41-where-should-the-paper-go) | not retested |
| **6** | What does it cost? | $1.46 a year for the second sheet. | [Table 4](#44-economics) | inflation pending |

## 1. Background

Solid objects falling into liquid have been studied with a camera since Worthington and Cole photographed splashes in 1897 [[1]](#references). The object opens a cavity, the cavity collapses, and the collapse fires a thin column upward: the Worthington jet. Water entry now has its own review literature [[2]](#references). The bathroom has received less attention, although the Waterloo group's splash-free urinals show what geometry alone can do [[3]](#references).

![The baseline scene at the moment of contact](media/still-contact.jpg)

*The problem. This opening scene is an animation. Every splash from Figure 3 onward comes from the solver.*

A drop released 230 mm above the water lands at about 2.1 m/s. For projectiles 32 to 64 mm across, that puts the event here:

| Quantity | Symbol | Value | What it means |
| --- | :---: | ---: | --- |
| Entry speed | *v* = √(2*gh*) | 2.12 m/s | a slow jog, straight down |
| Froude number | *v* / √(*gd*) | 2.7 to 3.8 | gravity shapes the cavity |
| Weber number | *ρv*²*d* / *σ* | 2,000 to 4,000 | surface tension loses to inertia |
| Reynolds number | *vd* / *ν* | 68,000 to 136,000 | viscosity loses as well |
| Water depth | *H* / *d* | 1.6 to 3.1 | the floor is close enough to matter |

*Table 1. The regime, with water at room temperature.*

## 2. Methods

```mermaid
flowchart LR
    subgraph P1 ["Part I: 888 runs"]
        A["6 reference bowls"] --> C["Screening<br/>12 drops each"]
        B["24 random bowls<br/>and 2 × 12 mutants"] --> C
        C --> D["Best of each"] --> E["Validation<br/>120 new drops"]
    end
    subgraph P2 ["Part II: 1,680 runs"]
        F["1 sheet, 29 positions<br/>2 sheets, 11 positions<br/>no paper"] --> G["Screening<br/>30 drops each"]
        G --> H["Best of each<br/>and no paper"] --> J["Validation<br/>150 new drops"]
    end
    E -.-> K["Rebuild with 4 sets<br/>of compiler flags"]
    J -.-> K
```

- **Fluid.** A few thousand markers carry the water. A 6 mm grid makes the flow nearly incompressible 340 times per drop, 1.5 ms apart. This is the FLIP family of methods [[4, 5]](#references), also used for splashes in films.
- **Projectile.** A circle 32 to 64 mm across falls freely and slows near the floor. Its path is prescribed, so the water cannot push back.
- **Paper.** A chain of linked surface markers, 102 mm long per sheet, that bends, drags water along and resists stretching.
- **Peak height.** The highest point any marker reaches above the still water.
- **High splash.** At least three markers above the **97 mm line** at the same moment. In our geometry, that is where the eggplant begins.

Every comparison is paired: both contenders receive exactly the same drops. Designs are chosen on one set of drops and judged on another.

The governing equations, every constant and the data dictionary are in **[METHODS.md](docs/METHODS.md)**.

## 3. Part I: can a bowl prevent it?

![Cross-sections of six reference bowls and the winning design](figures/01-bowl-profiles.png)

*Figure 1. Six idealized references and the winner, with median peak height in screening. All hold 100 mm of water.*

### 3.1 Screening

The deep funnel is the worst bowl tested. Its steep, narrow walls leave the displaced water nowhere to go but up. Our search tried 24 random shapes, then bred two generations of mutants from the leaders. Neither generation beat **Custom #18**, a random guess from the first round. Evolution remains undefeated elsewhere.

![Median peak height of all 54 bowls, sorted](figures/02-screening.png)

*Figure 2. All 54 bowls. The winner's floor is 88 mm wide and opens to 304 mm just 40 mm higher.*

### 3.2 The same drop in two bowls

![Five moments of one drop in the Wide basin and in Custom #18](figures/03-flow-bowls.png)

*Figure 3. Validation drop 14, colored by water speed. The dashed line is 97 mm. In the Wide basin a thin sheet detaches on the right and crosses it. In Custom #18 the water rises as two blunt lobes and stays below.*

### 3.3 Validation

![Landing point and diameter of all 120 drops, high splashes highlighted](figures/04-validation-map.png)

*Figure 4. The same 120 unseen drops in both bowls.*

| Measure | Wide basin | Custom #18 | Change | Test |
| --- | ---: | ---: | ---: | --- |
| High splashes | 17 / 120 | **8 / 120** | **−53%** | exact McNemar, *p* = 0.093 |
| Median peak | 78.67 mm | 75.05 mm | −4.6% | Wilcoxon, *p* = 0.23 |
| Lower peak in pair | 54 | 66 | | sign test, *p* = 0.32 |
| Worst splash | 176 mm | 154 mm | −13% | |

*Table 2. Part I validation.*

The new bowl trims the tail of the distribution and leaves the middle where it was. It won't improve an ordinary morning, but it makes a bad one rarer. With only 25 high splashes in total, a 53% reduction is suggestive rather than settled. Section 5 tests it again.

![Share of drops exceeding each height](figures/05-exceedance.png)

*Figure 5. The share of drops that rise above a given height. Lower is drier.*

## 4. Part II: can toilet paper prevent it?

Part I was [posted on X](https://x.com/noclipepe/status/2134341360639758490), where more than 11 million views produced a fair methodological objection. [Trade Chemicals](https://x.com/trade_chemicals) pointed out that we never tried one piece of toilet paper on the water. We hadn't. So we went back to the Classic oval and ran another 1,680 drops.

### 4.1 Where should the paper go?

![Median peak height against paper position](figures/06-paper-position.png)

*Figure 6. Screening, 30 drops per position. One sheet works best at dead center, two sheets 6 mm to the right. Neighboring points scatter by several millimeters, so aim for the middle and don't bring a ruler.*

### 4.2 The same drop with zero, one and two sheets

![Five moments of one drop without paper, with one sheet and with two sheets](figures/07-flow-paper.png)

*Figure 7. Validation drop 66. One sheet is pushed aside and the splash rises by 16 mm. Two sheets wrap the projectile and the splash falls by 19 mm.*

| Measure | No paper | 1 sheet | 2 sheets |
| --- | ---: | ---: | ---: |
| Median peak | 74.3 mm | 65.9 mm | **62.8 mm** |
| Median change in pair | | −0.6 mm | **−8.6 mm** |
| 95% bootstrap interval | | −4.9 to +2.4 mm | **−12.2 to −6.9 mm** |
| Lower than no paper | | 76 / 150 | **115 / 150** |
| Sign test | | *p* = 0.93 | ***p* = 4 × 10⁻¹¹** |
| High splashes | 6 / 150 | 15 / 150 | **3 / 150** |

*Table 3. Part II validation.*

![Paired change in peak height for every drop](figures/08-paired-differences.png)

*Figure 8. Every validation drop, sorted by how much the paper changed it. One sheet wins and loses about equally often. Two sheets mostly win, with one spectacular exception on the far right.*

One sheet has a lower median and more than twice as many high splashes. Both are true in the archived runs. It softens ordinary splashes and occasionally makes a worse one.

### 4.3 The eggplant

We hung a virtual eggplant 97 mm above the water and checked whether any marker touched it. Then we moved it sideways and checked again.

![Number of drops that hit the eggplant at nine positions](figures/09-eggplant-hits.png)

*Figure 9. Eggplants hit, out of 150 drops. The nine columns reuse the same drops, so they can't be added up.*

Two sheets recorded zero hits in every position. Figure 10 suggests why. At the critical moment one sheet has crumpled to 45 mm, while two sheets still cover about 150.

![Horizontal span of the paper over time](figures/10-folding.png)

*Figure 10. Width of the paper during drop 66. Water contact comes a little after 200 ms.*

| One sheet: hit | Two sheets: still holding |
| :---: | :---: |
| ![One sheet, contact](media/still-hit.jpg) | ![Paper folding around the projectile](media/still-folding.jpg) |

### 4.4 Economics

| Protocol | Sheets a year | Rolls a year | Annual cost |
| --- | ---: | ---: | ---: |
| No paper | 0 | 0 | $0.00 |
| One sheet | 365 | 1.46 | $1.46 |
| **Two sheets** | **730** | **2.92** | **$2.92** |

*Table 4. One visit a day, 250 sheets per roll, $1.00 per roll. The price is an example. Leap years are left to future work.*

![Annual cost of both protocols](media/still-cost.jpg)

### 4.5 Laboratory precedent

This has been tried with real water. Watson, Stephen and Dickerson dropped smooth spheres through a thin fabric floating on a pool and found that a **single layer raised the jet** at every speed they tested [[6]](#references). The fabric is drawn inward and becomes a funnel. Follow-up work connects the splash to how easily the fabric is punctured [[7]](#references).

Their spheres, fabrics and deep pool differ from our bowl, so this isn't a validation. It is an independent reason to distrust one sheet.

## 5. Does it survive a different compiler?

Splashes are chaotic. Change how the last decimal is rounded and an individual drop can land tens of millimeters away. We rebuilt both solvers with four sets of compiler flags and repeated all the validation drops. A real effect of the model should not care.

![Results of both parts under five builds](figures/11-compiler-check.png)

*Figure 11. The archived runs and four new builds. These are the same drops computed with different rounding, so they test stability and add no new sample.*

| Build | Wide basin | Custom #18 | 1 sheet lower | 2 sheets lower |
| --- | ---: | ---: | ---: | ---: |
| Archive | 17 | **8** | 76 / 150 | **115 / 150** |
| `-O3 -ffast-math` | 20 | **7** | 76 / 150 | **115 / 150** |
| `-O2 -ffast-math` | 20 | **10** | 77 / 150 | **115 / 150** |
| `-O3 -ffast-math -mavx2 -mfma` | 15 | **8** | 98 / 150 | **125 / 150** |
| `-O3` | 19 | **10** | 99 / 150 | **117 / 150** |

*Table 5. High splashes per 120 drops for the bowls, and drops improved per 150 for the paper. [Full table](checks/compiler_check.csv).*

- **The bowl holds.** Custom #18 has 47% to 65% fewer high splashes in every build.
- **Two sheets hold.** They win 77% to 83% of the time.
- **One sheet does not.** It is a coin flip in three rows and wins about two drops in three in the others. Its surplus of high splashes also disappears. Whether one sheet works depends on your compiler, which is not a property you want in a bathroom.

## 6. Community review

Strangers on GitHub reviewed Part I within a day of release. Their findings belong here more than our jokes do.

| Reviewer | What they found | Our response |
| --- | --- | --- |
| [hobby-programmer-5000, #2](https://github.com/noclipepe/poseidons-kiss/issues/2) | The same paired statistics, computed independently, and the same counts on GCC 13.3 | Agreed. See Tables 2 and 5 |
| [hobby-programmer-5000, #2](https://github.com/noclipepe/poseidons-kiss/issues/2) | With a projectile that has mass and drag, and a longer clock, Custom #18 **loses its advantage**. At a relative density of 1.05 it does worse, 38 high splashes against 23 | The most serious objection so far. The bowl result holds for our prescribed drop and should not be stretched further |
| [hsrxr, #4](https://github.com/noclipepe/poseidons-kiss/issues/4) | Mirrored drops in symmetric bowls should match. They differ by a median of 13.8 mm, and 8 of 64 pairs disagree on a high splash | Confirmed on the archive. Single drops are noisy, so read the totals |
| [johschmitz, #1](https://github.com/noclipepe/poseidons-kiss/issues/1) | "Important work for mankind." Requests 3D and a catalog of scanned toilets | Seeking volunteers with a phone and no shame |

Part II uses the same prescribed drop and the same 0.51 s clock, so the second objection applies to it until someone checks.

## 7. Limitations

1. **The world is three-dimensional.** This model isn't. Real jets are round and real water can escape sideways.
2. **No air, no surface tension.** Fine droplets and trapped bubbles are missing.
3. **The projectile is rigid, circular and indifferent.** Real ones vary.
4. **The paper never gets soggy.** It doesn't absorb, tear or sink, and its stiffness was chosen by hand.
5. **One grid, one time step, half a second.** There is no convergence study, and late jets are cut off.
6. **No physical validation.** Nobody has built the bowl.
7. **97 mm is a convention.** It represents one seated geometry, and bodies differ.
8. **The statistics came later.** The tests and intervals were added after the experiments and are not corrected for multiple comparisons.

Please don't remodel a bathroom on the strength of this repository.

## 8. Reproduce it

Check the archived data and recompute the statistics. Nothing is simulated.

```sh
git clone https://github.com/noclipepe/poseidons-kiss.git
cd poseidons-kiss
python3 -m pip install -r requirements.txt

python3 part-1-bowls/verify.py
python3 part-2-paper/verify.py
python3 checks/statistics.py
```

Simulate again. This needs Linux and `g++`, and takes a few minutes.

```sh
python3 checks/compiler_check.py            # Section 5: four builds, 2,760 runs
python3 figures/make_figures.py --flow      # every figure on this page
```

On Ubuntu 24.04 with GCC 13.3, all 450 validation runs of Part II match the archive to the last digit. Part I matches in direction but not in digits. To repeat the full searches, see the notes for [Part I](part-1-bowls) and [Part II](part-2-paper).

| Folder | Contents |
| --- | --- |
| [`part-1-bowls/`](part-1-bowls) | Solver, search, 54 profiles, 888 runs |
| [`part-2-paper/`](part-2-paper) | Solver with paper, position sweep, eggplant sensor, 1,680 runs |
| [`checks/`](checks) | Paired statistics and the compiler test |
| [`figures/`](figures) | Every figure and the script that draws it |
| [`docs/METHODS.md`](docs/METHODS.md) | Equations, constants, data dictionary |
| [`media/`](media) | Both films |

## 9. Frequently asked questions

**Is this real?**
The simulations are real. The toilet is not.

**Is it peer reviewed?**
Not by a journal. It has been reviewed by [strangers on GitHub](#6-community-review), who were thorough.

**So what should I do?**
Two connected sheets, middle of the bowl. This is not medical, plumbing or legal advice.

**Can I buy Custom #18?**
No. If you manufacture toilets, the [coordinates are here](part-1-bowls/data/profiles.csv), zero-based row 23.

**Why an eggplant?**
Reviewer comfort.

## Statements

**Ethics.** No human participants were splashed. One eggplant was, up to six times in 150.
**Author contributions.** [@noclipepe](https://x.com/noclipepe) asked the question. GPT-6.3 Astra wrote the solvers, ran the searches and made the films. The internet supplied Part II.
**Funding.** $2.92 a year.
**Data availability.** All of it, right here.

## References

1. Worthington, A. M. & Cole, R. S. (1897). Impact with a liquid surface, studied by the aid of instantaneous photography. *Phil. Trans. R. Soc. A* 189, 137–148. [doi:10.1098/rsta.1897.0005](https://doi.org/10.1098/rsta.1897.0005)
2. Truscott, T. T., Epps, B. P. & Belden, J. (2014). Water entry of projectiles. *Annu. Rev. Fluid Mech.* 46, 355–378. [doi:10.1146/annurev-fluid-011212-140753](https://doi.org/10.1146/annurev-fluid-011212-140753)
3. Thurairajah, K. et al. (2025). Splash-free urinals for global sustainability and accessibility: Design through physics and differential equations. *PNAS Nexus* 4(4), pgaf087. [doi:10.1093/pnasnexus/pgaf087](https://doi.org/10.1093/pnasnexus/pgaf087)
4. Brackbill, J. U. & Ruppel, H. M. (1986). FLIP: A method for adaptively zoned, particle-in-cell calculations of fluid flows in two dimensions. *J. Comput. Phys.* 65(2), 314–343. [doi:10.1016/0021-9991(86)90211-1](https://doi.org/10.1016/0021-9991%2886%2990211-1)
5. Zhu, Y. & Bridson, R. (2005). Animating sand as a fluid. *ACM SIGGRAPH 2005 Papers*, 965–972. [doi:10.1145/1186822.1073298](https://doi.org/10.1145/1186822.1073298)
6. Watson, D. A., Stephen, J. L. & Dickerson, A. K. (2018). Jet amplification and cavity formation induced by penetrable fabrics in hydrophilic sphere entry. *Phys. Fluids* 30(8), 082109. [doi:10.1063/1.5036655](https://doi.org/10.1063/1.5036655)
7. Watson, D. A. et al. (2020). Making a splash with fabrics in hydrophilic sphere entry. *J. Fluids Struct.* 94, 102907. [doi:10.1016/j.jfluidstructs.2020.102907](https://doi.org/10.1016/j.jfluidstructs.2020.102907)

To cite this study, use **Cite this repository** in the sidebar. We dare you.

# SurgeWatch: Disease Spread and Hospital Bed Planner
**MATHMODE`2026
**Problem Statement P8: Disease Spread and Healthcare Resource Allocation**

Live website: https://surgewatch.vercel.app/

## 1. What is this project?

When a disease spreads in a city, many people fall sick at the same time.
Hospitals fill up fast, and then patients cannot get a bed.

SurgeWatch is a small tool that helps a health officer answer three simple questions:

1. How many hospital beds will we need at the worst time?
2. On which day will the beds run out, and for how many days?
3. How should we share the limited beds between hospital zones (ICU, high-dependency, isolation and general)?

It also tells the officer the last day to start opening extra beds.

## 2. Real-life examples of this problem

- **Lombardy, Italy (2020):** Before the outbreak the region had about 720 ICU beds.
  130 COVID ICU beds were set up in 48 hours and 482 by 7 March, but the demand
  still grew faster. (Source: Grasselli et al., JAMA 2020)
- **Chennai, India (5 May 2021):** Only 347 of 5,264 oxygen beds were free,
  while 3,687 of 9,636 ordinary beds were empty. Beds existed, but not the right type.
  (Source: The Quint, 5 May 2021)
- **Wuhan, China (2020):** A 1,000-bed hospital was built in about 10 days.
  Even the fastest build takes days, so you must know early when beds will run out.

**What we learn:** forecast early, match the bed type to the need, and know the date to act.


## 3. Example of how our project is used (a test city)

Imagine a town of **100,000 people** with **328 hospital beds**.
Ten people are contagious and twenty are exposed at the start.

Our tool shows:

- The outbreak is worst on **day 110**, with **9,716** people contagious at the same time.
- The town needs **439 beds** on the worst day, but has only **328**.
- Beds are over the limit from **day 95 to day 128** (33 days). The town is **111 beds short**.
- If extra beds take 10 days to build, the officer must **start by day 85**.
- If the town cuts spread by 33% (masks, distancing or lockdown):
  - starting on **day 40**: only 128 beds are needed (safe)
  - starting on **day 80**: only 227 beds are needed (safe)
  - starting on **day 100**: 398 beds are needed, over the limit for 20 days (too late)
- With 328 beds, the priority split of beds between zones leaves a smaller
  shortage than an equal split (111 compared with 186).

This is a test example with illustrative numbers. It is not real patient data.


## 4. How it works (simple words)

We imagine everyone in the city is in one of four groups:

| Group | Meaning |
|---|---|
| S (Susceptible) | Not infected yet |
| E (Exposed) | Infected, but not contagious yet (about 5.2 days) |
| I (Infectious) | Contagious (about 7 days) |
| R (Recovered) | Recovered and immune |

Out of every 100 people who become contagious, 4 need a hospital bed.
They stay about 8 days, then the bed is free again.

The number **R0 = beta / gamma = 0.30 / (1/7) = 2.1** tells us how fast it grows.
If R0 is above 1, the outbreak grows. Here, one sick person infects about 2 others.


## 5. The maths used

**Disease model (SEIR with hospital beds):**

```
dS/dt = -beta * S * I / N
dE/dt =  beta * S * I / N - sigma * E
dI/dt =  sigma * E - gamma * I
dR/dt =  gamma * I
dH/dt =  0.04 * sigma * E - H / 8
```

**Parameters:** N = 100,000, beta = 0.30, sigma = 1/5.2, gamma = 1/7,
starting values E0 = 20 and I0 = 10.

**Solving method:** Forward Euler, step dt = 0.1 day, for 300 days:

```
y(k+1) = y(k) + dt * f(y(k))
```

**Bed sharing (optimisation):**

```
minimise   sum of  w_r * max(D_r - x_r, 0)
subject to sum of  x_r <= B   and   0 <= x_r <= D_r
```

- D = beds a zone needs, x = beds we give, w = how urgent the zone is, B = total beds (328)
- Rule: fill the highest-weight zone first. This is the best answer for this problem
  (it works like a fractional knapsack).

---

## 6. Results

| Result | Value |
|---|---|
| R0 | 2.10 |
| Peak contagious people | 9,716 (day 110) |
| Peak beds needed | 439 (day 111) |
| Bed limit | 328 |
| Days over the limit | 33 (day 95 to day 128) |
| Shortage at the worst day | 111 beds |
| People infected by day 300 | 82.3% |
| Never infected | 17,737 |
| Start extra beds by | day 85 (10-day build) |
| Weighted shortfall: priority / equal / proportional split | 111 / 186 / 252 |
| Priority split compared with equal split | 40.6% lower shortfall |

Zone settings used (illustrative and editable):

| Zone | Share of demand | Priority weight |
|---|---|---|
| ICU | 22% | 4 |
| High-dependency | 22% | 3 |
| Isolation | 18% | 2 |
| General | 38% | 1 |


## 7. How we checked that the maths is right

1. **Population stays the same:** S + E + I + R stays at 100,000
   (error about 2 x 10^-10 persons).
2. **Matches theory:** the final-size equation `z = 1 - exp(-R0 * z)` gives 82.2%
   infected, and our simulation gives 82.3%.
3. **Matches a better solver:** SciPy RK45 gives a peak of 9,695 and our Euler
   method gives 9,716 (0.22% apart).
4. **Step size test:** peak contagious people for dt = 1, 0.5, 0.1 and 0.05 are
   9,914, 9,803, 9,716 and 9,705. A smaller step gives a more accurate answer.
5. **Uncertainty test (200 random runs, illustrative ranges):** peak beds range
   from 323 to 687 (10th to 90th percentile). 88% of runs go over 328 beds.


## 8. What is in this project

| Part | What it does |
|---|---|
| Website (https://surgewatch.vercel.app/) | Interactive planner that works offline. Has scenario buttons (baseline, act on day 40, 80 or 100, higher severity), sliders for the disease and hospital settings, key numbers, an infection chart, a beds-vs-limit chart, and the zone allocation table with the priority, equal and proportional comparison. It also has reset and dark mode. |
| `surgewatch_sim.py` | Python simulation. Runs the model, the bed sharing, the checks and the uncertainty test, and saves a chart. |
| `surgewatch_results.png` | Chart produced by the Python code. |
| Presentation (PPT) | 10 slides about the problem, model, results and prototype. |


## 9. How to run the Python code

1. Install Python from python.org (tick "Add Python to PATH").
2. Install the libraries:
   ```
   python -m pip install numpy scipy matplotlib
   ```
3. Open a terminal in the folder where `surgewatch_sim.py` is saved and run:
   ```
   python surgewatch_sim.py
   ```
4. Read the results in the terminal. A chart is saved as `surgewatch_results.png`.

Tip: you can also run it in Google Colab without installing anything.

To try your own what-if, change `beta` (spread rate) or `B` (total beds) at the top
of the file and run it again.


## 10. How to use the website

1. Open https://surgewatch.vercel.app/
2. Pick a scenario button, or move the sliders (population, spread rate, bed limit and so on).
3. Read the red or green warning at the top. It tells you the day to start opening extra beds.
4. Check the charts to see when beds run out.
5. Look at the zone table to see how the beds should be shared.
6. Press **Reset Defaults** to go back to the starting values.


## 11. Limits (what this project does not do)

- The numbers (zone shares, priority weights, parameter ranges) are **illustrative**.
  They are not taken from real patient data.
- We assume everyone mixes equally, with no age groups and no deaths.
- Spread rate and settings stay constant unless an intervention is added.
- The zone split is calculated for one day (the peak day). A daily split over time is future work.

## 12. Future work

- Share beds across zones for every day, not only the peak day.
- Fit the spread rate to real daily case data.
- Add age groups and several hospitals.
- Connect to a live bed registry (for example a state bed-booking centre).
- Add a cost-aware plan for opening extra beds.

## 13. References

- Kermack and McKendrick (1927), Proceedings of the Royal Society A, 115.
- Hethcote (2000), "The Mathematics of Infectious Diseases", SIAM Review 42(4).
- Lauer et al. (2020), Annals of Internal Medicine 172(9).
- Grasselli et al. (2020), JAMA 323(16).
- The Quint (5 May 2021), Chennai hospital beds and oxygen report.
- AP and NBC News (February 2020), Huoshenshan hospital in Wuhan.

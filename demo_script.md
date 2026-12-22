# Live Prototype Demo Script (4 Steps · ~2 Minutes)

**File to open:** `outbreak_prototype.html` (opens offline in any browser; no internet or server needed).

---

## Step 1 — Baseline Outbreak: See the Cliff Before It Arrives *(30 sec)*
- **Action:** Leave the default **Baseline (No Action)** preset active. Point to the **red warning banner**, the **KPI cards**, and the **Beds vs Limit** chart.
- **Say:** *"With 100,000 people and just 30 initial cases, the outbreak looks quiet for weeks. Yet our model flags a cliff: hospital demand hits 439 beds on day 111—111 beds over our 328-bed limit—and stays overloaded for 33 days. Because building surge capacity takes 10 days, the banner gives one concrete decision date: **start opening beds by day 85**."*

---

## Step 2 — Timing Beats Delay: Move the Intervention Slider *(30 sec)*
- **Action:** Click **Act Day 40 (33% cut)**, then **Act Day 80 (33% cut)**, and finally **Act Day 100 (33% cut)**. Watch the **green/red banner**, the **overload shading**, and the **dashed no-action baseline**.
- **Say:** *"A 33% cut in transmission works completely differently depending on when you act. Day 40 keeps peak beds at 128—banner turns green. Day 80 keeps it at 227—still green. Wait until day 100 and the peak still hits 398 beds with 20 days of overload. The model shows the exact window where action actually works."*

---

## Step 3 — Share Scarce Beds: Edit Zone Weights *(30 sec)*
- **Action:** Return to **Baseline (No Action)**. Scroll to the **Optimal Bed Allocation** table and point to the three comparison bars. Change one weight (for example, raise **Isolation** from `2` to `5`) to show instant recalculation.
- **Say:** *"When beds run short, how we split them matters as much as how many we have. Greedy priority allocation by clinical urgency gives a weighted shortfall of **111**—**40.6% lower** than equal split (**186**) and far below proportional split (**252**). If local triage rules change, planners type new weights right here and see the new plan immediately."*

---

## Step 4 — Stress-Test Any Scenario & Toggle Theme *(20 sec)*
- **Action:** Click **Higher Severity (6% need bed)** to show the planner adapting to a worse variant, then click **Dark Mode** (top-right) to confirm control-room readability.
- **Say:** *"Every slider recalculates the exact same SEIR + hospital equations live in the browser at `dt = 0.1` day—completely offline, mobile-ready, and with zero external dependencies. That makes it deployable anywhere a district health team needs a clear decision today."*

# Live Internet Flight Route, Award Seat & Transfer Research Playbook

> **Purpose**: Guides `credit-card-points-optimizer` on how to use `search_web` and `read_url_content` to verify real-world flight routes, operating carriers, award seat availability patterns, exact miles + taxes/surcharges, cash fare comparisons, and active bank transfer bonuses before recommending any irreversible points transfer.

---

## 1. Mandatory 4-Layer Internet Search Workflow (For Any Flight Redemption Query)

Whenever the user asks how to fly from **Origin** to **Destination** using points/miles (after clarifying missing parameters), run targeted `search_web` queries across these 4 layers:

### Layer 1: Operating Airlines & Practical Routes (Direct & 1-Stop)
- **Goal**: Confirm which airlines actually fly the requested city/country pair (including seasonal routes and newly launched India corridors).
- **Example `search_web` queries**:
  - `"{ORIGIN_CITY} to {DEST_CITY} direct flights airlines"`
  - `"{ORIGIN_IATA} to {DEST_IATA} nonstop airlines flightconnections"`
  - `"best one stop airlines {ORIGIN_CITY} to {DEST_CITY} {CABIN_CLASS}"`
- **What to extract**:
  - Direct/nonstop operating airlines (and aircraft/product quality if Business/First, e.g., Air India A350, Qatar Qsuite, JAL Apex/A350, ANA The Room, SQ A350/B777, Emirates A380, Lufthansa Allegris).
  - Best 1-stop connecting hubs & carriers (e.g., India → Europe/US via DOH/AUH/DXB/IST/SIN/FRA/ZRH/CDG/AMS/LHR/HEL; India → Japan/Korea via SIN/BKK/HKG/TPE/HAN/SGN/DEL/BLR).

### Layer 2: Award Seat Availability & Partner Booking Access
- **Goal**: Identify **which transferable loyalty programs** can actually book award seats on those operating carriers AND which programs realistically show saver award inventory for the user's cabin & passenger count.
- **Example `search_web` queries**:
  - `"best miles to book {ORIGIN_CITY} to {DEST_CITY} {CABIN_CLASS} award"`
  - `"{OPERATING_AIRLINE} {ORIGIN_IATA} {DEST_IATA} award availability {CABIN_CLASS} partner miles"`
  - `"seats.aero {ORIGIN_IATA} {DEST_IATA} {CABIN_CLASS}"` or `"award chart {LOYALTY_PROGRAM} India to {DEST_REGION} {CABIN_CLASS}"`
  - `"{LOYALTY_PROGRAM} fuel surcharges {OPERATING_AIRLINE} award"`
- **Authoritative Sources to Read via `read_url_content` when returned by `search_web`**:
  - Airline official award charts / calculators (Singapore KrisFlyer, Air Canada Aeroplan, Air India Maharaja Club, Qatar Privilege Club Qcalculator, Finnair Plus, British Airways, JAL Mileage Bank, Flying Blue Promo Rewards, Turkish Miles&Smiles, Miles & More Mileage Bargains, Avianca LifeMiles, United MileagePlus, Cathay Asia Miles, Qantas, Etihad Guest).
  - Reputable award-search & route references (`points.casa`, `seats.aero` public guides, `awardhacker`, `flightconnections`, `livefromalounge`, `cardinsider`, `onemileatatime`, `frequentmiler`, `headforpoints`, `upgradedpoints`).
- **Critical Availability & Release Rules to Verify Live**:
  - **Own-Program-Only Inventory**: e.g., Singapore Airlines long-haul Business/First Saver is largely exclusive to **KrisFlyer**; Lufthansa First Class is available up to 360d on **Miles & More** but only ~T-14 days on Star Alliance partners (Aeroplan/United/LifeMiles); Air France/KLM long-haul saver awards are widest via **Flying Blue**; Qatar Qsuite saver seats release ~355–360 days out on **Qatar Privilege Club** (and BA/Finnair via Avios); JAL/ANA release ~355–360 days out (watch JAL's 60-day new-account award booking restriction!).
  - **Multi-Passenger Saver Scarcity**: Booking 2–4 Business/First seats together is far harder than 1 seat — highlight programs known to release 2+ seats (e.g., Qatar Qsuite [typically 2], Air India, Flying Blue, Turkish, Aeroplan on select partners, or mixed-carrier/split-booking strategies).
  - **Fuel Surcharges (YQ/YR)**: Verify whether the booking program passes heavy surcharges (e.g., British Airways through LHR, Miles & More on LH/LX/OS, Emirates) vs. **zero/low surcharges** (Aeroplan, United MileagePlus, Avianca LifeMiles, KrisFlyer on SQ metal, Finnair Plus on AY metal).

### Layer 3: Live Transfer Bonuses & Recent Devaluations
- **Goal**: Check if any bank (Axis, HSBC, HDFC, etc.) is running a **limited-time transfer bonus** (e.g., 15–30% bonus to Avios, Flying Blue, KrisFlyer, Accor, Air India, etc.) OR recently changed ratios/caps!
- **Example `search_web` queries**:
  - `"India credit card points transfer bonus {CURRENT_MONTH_YEAR}"`
  - `"Axis HSBC HDFC transfer bonus {TARGET_PROGRAM} {YEAR}"`
  - `"Flying Blue Promo Rewards {CURRENT_MONTH_YEAR}"` or `"KrisFlyer Spontaneous Escapes {CURRENT_MONTH_YEAR}"`

### Layer 4: Cash Fare Benchmark (Transfer vs. Portal Floor Check)
- **Goal**: Search approximate cash fares for the requested route, dates/season, and cabin class to calculate **Effective Value per Bank Point (₹/point)** after subtracting award taxes & surcharges:
  $$\text{Effective Value (₹/Bank Pt)} = \frac{\text{Cash Fare (₹)} - \text{Award Taxes \& Surcharges (₹)} - \text{Transfer Fee (₹)}}{\text{Total Bank Points Transferred}}$$
- **Decision Rule**:
  - If **Effective Value (₹/Bank Pt) < Card's Portal Floor** (e.g., ₹1.00 on HDFC Infinia/DCB/HSBC Privé/Premier, ₹0.50 on Regalia Gold/Biz Power), **explicitly advise booking via the bank's travel portal (SmartBuy / Travel with Points) or cash** instead of transferring points (especially common for cheap Economy fares!).
  - Remember portal bookings also earn **accelerated reward points** on the cash portion (e.g., 5X on HDFC SmartBuy flights, 4X–6X on HSBC Travel with Points), which further raises the bar that an award transfer must beat!

---

## 2. Live Verification Transparency Standard

When presenting flight & award findings from internet research:
1. **Cite what was verified live**: Link/reference the sources retrieved via `search_web` / `read_url_content` for operating routes, published award rates, surcharges, and any active transfer bonuses.
2. **Be transparent about real-time seat inventory**: Live award seat inventory changes minute-by-minute and many airline search engines require member login. Never claim a specific seat is "guaranteed available right now" unless confirmed directly from a live availability result; instead, give the user the **exact booking portal / aggregator check steps** (e.g., *Search exact dates on Qatar Privilege Club / Aeroplan / Flying Blue / seats.aero / pointsyeah BEFORE initiating any transfer*).
3. **Never Bypass Anti-Bot Gates**: If a site returns a CAPTCHA, login wall, or HTTP 403/bot challenge, do NOT attempt workarounds — report it cleanly and cross-check via alternative accessible sources.

---

## 3. Standing User Preference: ANA (`NH`) Award Seat Queries via Seats.aero (`ana-verify`)

Whenever the user asks for **ANA (`NH`) award seat availability** (especially India ↔ Japan Business Class), **ALWAYS** use the dedicated Seats.aero verification backend command:

```bash
python3 /usr/local/google/home/ajaykrishn/.gemini/config/agents/credit-card-points-optimizer/scripts/seats_aero_search.py \
  ana-verify --origin DEL,BOM --dest HND,NRT --start-date YYYY-MM-DD --end-date YYYY-MM-DD --cabin business
```

### Mandatory Verification & Output Format Rules
1. **Backend Verification (Zero False Positives)**: Never rely on `/partnerapi/search` summary `JAirlines` alone. Always drill into `/partnerapi/trips/{id}` (`min_cabin_pct=100`, `Stops=0`, strictly target cabin, strictly `NH` operating carrier & flight number — filtering out `AI358`/`AI356` & mixed-cabin itineraries and excluding `Seats=0`).
2. **Standardized Dual-Table Output**:
   - **Section 1: Outbound** (`India → Japan`) and **Section 2: Return** (`Japan → India`).
   - Columns: `Month | Route & Flight | Aeroplan (75K) | United (90K, Seats >= 1) | Confirmed by BOTH`.
   - **Legend (always include)**:
     - **Bold dates** = Confirmed simultaneously by **BOTH Aeroplan & United** *(highest live confidence)*.
     - **Non-bold dates** = Shown on only one program *(higher phantom/stale risk)*.
     - **Asterisk (`*`)** = Cache refreshed within the **last 48 hours**.
     - Always note exact seat counts (e.g., `1` seat outbound vs. `2` seats on return `NRT → BOM`), miles + taxes, and `X-RateLimit-Remaining`.

# Build Log — Kcal & Lift PWA

## 2026-12-20 — v3.3 Bigger Food Database & Editable Meal Photo

- **Food database (`ask-oyg4x5`):** Built-in per-100g whole foods went from 38 to **291** (new `src/lib/wholeFoodsData.ts`, USDA / Matvaretabellen values rounded). Includes thorough pork (tenderloin, loin/chops, shoulder, leg, svineknoke, belly/ribbe, mince, ribs, bacon, spekeskinke, kokt skinke, pølser, pulled pork, nakke, chorizo, salami), beef in 5/10/14/20% mince, steaks, veal, lamb, game (elg, hjort, reinsdyr), poultry, fish & seafood, Norwegian dairy, grains, bread, potatoes, veg, fruit, legumes, nuts, oils & sauces. English + Norwegian aliases.
- **Search:** `searchWholeFoods` now does multi-word token matching with word-start and name boosts, returning up to 15 results. `+ Add Food` shows them in a scrollable list with a `kcal · P · C · F` per-100g preview. Open Food Facts search and AI auto-fill are unchanged.
- **Meal Photo:** Each item now has editable **grams** and **kcal** fields (comma-safe, 16px). A typed kcal is kept exactly; changing grams afterwards scales from that density. The meal total kcal is editable too: it rescales all items so they add up to the exact number. Log Meal and Save as Meal use the edited values. Helpers: `withItemKcal` and `withTotalKcal` in `src/lib/meal.ts`.
- **Verification:** tsc, vitest 14 files / 58 tests, build, `e2e/v33_food_db_meal_edit.py` + `e2e/v3_ui.py` at 375×667 & 390×844 (local + live). `e2e/meal_photo.py` has been stale since the v3 UI (old button selector) and fails the same way on the pre-change code.

## 2026-12-20 — v3.2 Complete Exercise, Finish Training, 152-Exercise Library, Bodyweight & Kettlebell Intervals, Collapsible Day List

- **Exercise library & tracking modes (`ask-vyxu4f`):**
  - Expanded `EXERCISE_LIBRARY` in `src/lib/exercises.ts` from 81 to **152 real exercises** across all 10 groups, including OG lifting classics (Goblet Squat, Sumo Squat, Pendlay Row, Meadows Row, JM Press, Zottman Curl, Nordic Hamstring Curl), bodyweight moves (Diamond Push-Ups, Inverted Row, Bicycle Crunch, V-Ups, Toe-to-Bar, Ramp / Hill Jumps), timed holds (Plank, Side Plank, Hollow Body Hold, Dead Hang), and Kettlebell / Fight S&C moves (Kettlebell Swings, Kettlebell Clean & Press, Kettlebell Snatch, Kettlebell Thrusters, Turkish Get-Up, Farmer's Walk, Shadowboxing, Bear Crawl, Wall Balls).
  - Added explicit `ExerciseTrackingType` (`'weighted' | 'bodyweight' | 'timed' | 'cardio'`) with smart inference (`inferTrackingType`, `resolveExerciseTrackingType`) and persisted `customExerciseTypes` in `StorageAdapter` + JSON backup export/import.
  - **Bodyweight ("Own weight") cards:** Show a clean `Own wt` pill + `REPS` column (no empty `KG` input) plus a 1-tap `+kg` toggle in the header for weighted vests/belts.
  - **Custom exercise creation:** Typing any custom exercise name (e.g. `"Fast jumps on ramp"`) in `ExercisePickerPanel` shows 1-tap tracking-type chips (`Weighted (kg)` · `Own weight` · `Time / Interval` · `Cardio`) with smart auto-selection and persistent storage.
  - **Kettlebell & Interval time logging:** Added timed interval cards (`# | SEC/MIN | KG (OPT) | RPE | ✓`) with a `sec | min` unit toggle and a compact `Reps | Time` toggle on Kettlebell & interval-friendly cards. Excluded pure bodyweight, timed, and cardio sets from lifting volume, 1RM, and PRs while counting timed + cardio minutes in session & monthly totals.
- **Complete Exercise, Finish Training & Collapsible Day List (`ask-vyxu4f` + `ask-d7s2xv`):**
  - Added a crisp `Done` toggle inside every exercise card (marks `exercise.completed = true`, ticks all rows completed, syncs with today's Accordion Day Plan, and collapses the card to a 1-line sage `✓` summary row); tapping any card header or collapsed row also collapses/expands individually.
  - Added a collapsible `Today's Workout (N)` dropdown bar above today's logged exercises to minimize/expand the entire day's list in 1 tap.
  - Added `Finish Training` at the bottom of the daily Gym log (`session.completed = true`, persisted in `StorageAdapter`): auto-collapses the entire exercise list into a sage **Training Complete ✓** summary dropdown (exercises, sets, volume, time) with 1-tap `Show Exercises` and `Edit Workout`.
- **Verification:** `npx tsc --noEmit`, `npm test` (13 files, 52/52 passing), `npm run build`, and Playwright E2E `e2e/v32_gym_upgrades.py` at `375×667` & `390×844` (local + live) all green with zero horizontal overflow and `16px` inputs.

## 2026-12-20 — v3.1 Cardio-Native Gym Log, Saved Workouts, Day Plan & Monthly Totals

- **Cardio detection & backward-compatible data model (`ask-s2ixun`):**
  - Added `isCardioExercise` and `getCardioInclineMeta` in `src/lib/exercises.ts` (recognizing all library cardio machines plus custom cardio names like `incline walk`, `stair steps`, `rowing`, and explicit `category: "cardio"` picks without misclassifying `Walking Lunges`).
  - Extended `WorkoutSet`, `WorkoutExercise`, and `WorkoutTemplateExercise` with optional cardio fields (`durationMin`, `speedKmh`, `incline`, `intensity`, `targetMinutes`, `targetSpeedKmh`, `targetIncline`, `targetIntensity`, `category`), persisted cleanly through `StorageAdapter` and JSON backup export/import with 100% legacy compatibility.
- **Gym Workout Log (Cardio card):**
  - Cardio exercises now render a Future × Hevy cardio card (`MIN | KM/H | INCL % / LEVEL | RPE | ✓`) with steel-blue `Cardio` pill, `Prev:` summary from the last session, comma-safe inputs, 1–10 RPE selector, 1-tap sage-tinted completed checkmark toggle, and `+ Add Interval`.
- **Saved Workouts builder & Accordion Day Plan:**
  - Cardio exercises in `WorkoutTemplatesModal.tsx` use target Minutes / Speed / Incline-or-Level / RPE inputs instead of `sets × reps`, render formatted cardio targets in the saved list and `WeeklyCalendarCard` Accordion Day Plan, and pre-fill cardio intervals on `Start [Workout]`.
- **PRs & Monthly Totals:**
  - Excluded cardio exercises from lifting volume, sets, 1RM, and PRs; counted logged gym cardio minutes in `MonthlySummary` (`gymCardioMinutes`, `totalCardioMinutes`) and surfaced them in the Month tab Totals card.
- **Verification:** `npx tsc --noEmit`, `npm test` (12 files, 47/47 passing), `npm run build`, and Playwright E2E `e2e/v31_cardio.py` at `375×667` & `390×844` all green with zero overflow and `16px` inputs.

## 2026-12-20 — v3 Future × Hevy UI Polish + Auto-Fill Macro Lookup in `+ Add Food`

- **Design system & shell (`ask-josmb5`):**
  - Applied Designer Grok's approved Future × Hevy v3 tokens across all 4 tabs: warm off-white `#F5F3EE` canvas, crisp `#FFFFFF` `16px` hairline-bordered cards (`1px solid rgba(17,20,20,0.085)`), `Barlow` + `IBM Plex Sans` + `IBM Plex Mono` (`tabular-nums`) hierarchy, Reset Zero SVG mark in the compact header, and clean translucent bottom nav (`#E85D26` active accent).
  - **Food tab:** Light white `Eaten / Goal` hero card with `Training Day` / `On target` / remaining delta pills and a 3-column macro strip that collapses cleanly in Calories-Only mode; 4-across capture row (`Barcode | Label Photo | Meal Photo | + Add Food` in `#E85D26`); matte-charcoal `#111414` `"What should I eat?"` AI card with minimal orange compass badge; hairline Food Log with `Saved Meals` and `Copy Yesterday`.
  - **Gym tab:** Elevated Sogningar weekly calendar with ISO week header and sage completion pill, collapsible Accordion Day Plan (`Assign`, `Swap`, circular sage checks), `Workout | Fight & Cond. | PRs` segmented control, and **Hevy-grade 5-column set table** (`SET | PREVIOUS | KG | REPS | ✓`) with 1-tap completed set checkmark toggle + sage row tint + persisted `WorkoutSet.completed` + orange `1RM` pill. No Rest Timer.
  - **Month tab:** Elevated Sogningar full-month calendar (solid, dashed planned, diagonal multi-activity splits, selected ring, today dot), inline multi-select `Plan this day` card (`N selected` pill, swatch + check toggles), and 2×2 `Training & Nutrition Totals` grid with left accent bars.
  - **Settings tab:** Harmonized with warm paper canvas, hairline cards, and segmented tracking-mode control.
- **Automatic macro lookup in `+ Add Food` (`ask-d357lz`):**
  - Added `src/lib/wholeFoods.ts` (~38 common whole foods & Norwegian staples with aliases + leading/trailing comma-safe gram parsing like `"100g raw chicken breast"` / `"150,5g oats"`).
  - Wired instant built-in whole-foods auto-fill, free `Search Database` via Open Food Facts (`searchOpenFoodFacts`), and 1-tap `Auto-fill with AI` (`lookupFoodMacrosWithAI` via `gemini-3.5-flash-lite`) directly inside `FoodAddModal.tsx` with live portion-scaled macro preview.
- **Verification:** `npx tsc --noEmit`, `npm test` (11 files, 42/42 passing), `npm run build`, and Playwright checks at `375×667` & `390×844` (`v3_ui.py`, `v24_food_card.py`, `v25_multi_plan.py`, `v22_checks.py`) all green with zero horizontal overflow and `16px` inputs.

## 2026-12-20 — v1 Local Build & Verification
- Scaffolded Vite + React 19 + TypeScript + Tailwind CSS v4 + Lucide icons PWA at `/home/box/shared/code/fitness-diet-pwa/`.
- Added iPhone PWA manifest, custom 180/192/512 PNG icons + SVG icon, Apple home-screen meta tags, safe-area padding, and minimal app-shell service worker.
- Implemented clean `StorageAdapter` (`LocalStorageAdapter`) with schema-validated JSON export/import.
- Implemented Food & Daily Log tab: day switcher, high-contrast remaining kcal/macro instrument card, Open Food Facts barcode + text search modal, Gemini Flash nutrition-label photo scanner with client-side 1000px JPEG resize, manual/saved food entry, and inline AI "What should I eat?" coach with 1-tap logging.
- Implemented Gym Progress tab: workout session logger with automatic previous-session reference strip, Epley 1RM calculation, PR tiles, SVG progression chart, and session history.
- Implemented Settings tab: daily targets, masked Gemini API key input, JSON backup export/import, and 2-step clear data.
- Added GitHub Pages deployment workflow (`.github/workflows/deploy.yml`) and initialized local git repo on `main` (not pushed/published).

## 2026-12-20 — v1.1 Bugfix (Gemini model, barcode grams, Norwegian labels)
- Gemini: switched to `gemini-3.5-flash-lite` (2.5-flash closed to new keys); key sent in `x-goog-api-key` header instead of URL; thought parts ignored. Verified live with Mantas's key: label scan + coach both return valid JSON; CORS from bebriukas20.github.io allowed.
- Label prompt handles Norwegian/Lithuanian/EU labels, decimal commas, kJ->kcal, English product name. Coach replies in English with foods from Kiwi/Rema 1000/Coop/Extra/Spar.
- Barcode/grams: all number fields are now comma-safe text inputs (iOS Norwegian keypad types "150,5", which type=number turned into an empty value -> 0 g -> disabled Log button). Open Food Facts string/comma nutrients ("1,2") no longer become 0. Confirm sheet is a noValidate form with a sticky Log button; scanner success callback handled once.
- Gym weight inputs accept "82,5". Service worker cache bumped to v2.
- Tests: 13 unit tests, Playwright E2E `e2e/barcode_flow.py` (390x844). Untracked tsconfig.tsbuildinfo.

## 2026-12-20 — v1.2 Meal Photo
- Food tab actions are now a 2x2 grid: Barcode, Label Photo, Meal Photo, Add Food.
- Meal Photo: optional weights note + camera photo -> gemini-3.5-flash-lite splits the plate into items with basis raw/dry/cooked/est and per-100g macros (prompt carries raw vs cooked reference values). Editable confirm sheet: title, comma-safe grams per item, remove item, live totals, sticky Log Meal. Logs one entry per item ("Chicken breast (raw)") so the existing edit/delete works.
- Live test with Mantas's key: note "200g raw chicken breast, 80g dry white rice, 100g broccoli" -> chicken 120 kcal/22.5 P per 100g (raw), rice 360 kcal (dry), total 562 kcal / 53.2 P / 69.8 C / 6.2 F. Without note it estimates cooked portions.
- Tests: 15 unit tests, e2e/meal_photo.py + e2e/barcode_flow.py at 390x844. SW cache v3.

## 2026-12-20 — v1.3 Time-aware coach
- "What should I eat?" now sends local time + meal slot (Morning 06-11, Midday/Lunch 11-15, Afternoon/Dinner 15-19, Evening 19-21:30, Late night 21:30-06), today's logged food names (no repeats), the macro furthest behind, and a hard kcal cap. Strict per-slot rules; late night = light slow protein only, no heavy/sugary/caffeine.
- Live test 22:15 Late night, 180 kcal / 25 P left: quark 150g (98 kcal, 18 P), cottage cheese 1% 120g (116 kcal, 15 P), boiled egg (78 kcal). 17 unit tests. SW cache v4.

## 2026-12-20 — v2 Weekly Calendar, Fight Log, Saved Meals, Split Targets & Monthly Overview
- **Gym Weekly Calendar Planner:** Added matte-black Mon–Sun weekly calendar at top of Gym tab with 2-tap day assignment (Saved Workout or Off Day), 2-tap Swap between days, Saved Workouts/Templates CRUD manager, 1-tap "Start [Workout]" pre-loading exercises + previous session numbers, and compact built-in Rest Timer (60s/90s/2m/custom, +15s, pause/reset, beep/vibrate).
- **Fight Sport & Conditioning Log:** Added Sparring, Bag Work, Grappling/Drilling, Conditioning, Cardio logger (duration, rounds, RPE 1–10, notes) with calendar completion dots and history.
- **Training Day vs. Off Day Targets:** Optional toggle in Settings auto-selecting target from weekly schedule / logged strength or fight sessions, with 1-tap override pill on Food tab and training load passed into the "What should I eat?" AI coach prompt.
- **Saved Meals & Copy Yesterday:** Save multi-item meals from today's log, Meal Photo confirm sheet, or manual builder for 1-tap logging; Copy Yesterday checklist modal right on the Food tab.
- **Monthly Overview (Month tab):** Full-month Mon–Sun calendar grid with Gym, Fight, Off Day, and Nutrition target indicators, tappable day summary card, monthly Training Totals (gym sessions/sets/volume, fight minutes & breakdown, new PRs set that month), and Nutrition Totals (days logged, avg kcal/P/C/F, on-target %).
- Backward-compatible with v1 JSON backups. Service worker cache bumped to v5.

## 2026-12-20 — v2.1 iPhone Zero-Overflow Fix, Sogningar-Style Calendars, Accordion Day Plan & 71-Exercise Library
- **Zero Side-Scroll & No iOS Auto-Zoom:** Enforced `font-size: 16px !important` on all inputs/textareas/selects, locked viewport `maximum-scale=1`, clamped `html, body, #root` with `overflow-x: clip`, and added `min-w-0` / `overflow-x-hidden` across all modals and flex rows. Verified at 375×667 and 390×844 across every tab and open modal (including focused Add Exercise).
- **Sogningar.no-Style Calendars:** Restyled both the Gym Weekly Calendar and Monthly Overview Calendar with white rounded cards, Mo–Su square tiles, top-left day numbers, Today ring + horizontal dash, sage-green / terracotta / steel-blue fills with 45° diagonal split when Gym + Fight occur on the same day, bottom-right dots, dashed empty cells, and 2-column swatch legends.
- **Accordion Day Plan + Check-off:** Assigned day workout collapses cleanly by default showing `X/N done` progress; tapping expands a checklist with 1-tap exercise checkmarks persisted per date in `StorageAdapter`, muscle icons, and quick Log buttons.
- **71-Exercise Library + Muscle Icons:** Added `src/lib/exercises.ts` (71 exercises across 9 muscle groups) and `src/components/MuscleIcon.tsx` (9 minimal SVG icons) in Add Exercise, Saved Workouts builder, Accordion Day Plan, and active Workout Log.
- Service worker cache bumped to `kcal-lift-v6`.

## v2.2 — 2026-12-20
- Delete saved workouts from the Assign picker (trash per row), the Workouts list, and the edit form; confirm first; any weekday using it is cleared (removeTemplate in src/lib/templates.ts).
- Tap the selected calendar day again to hide/show the day plan card; switching days opens it collapsed.
- Removed the Rest Timer (RestTimerBar deleted).
- New Cardio group (10 exercises) with its own SVG icon and keyword inference.
- SW cache now auto-versioned per build (replaces manual kcal-lift-vN bumps).
- Auto-update: build stamps dist/sw.js (__BUILD_VERSION__) and writes dist/version.json; SW skipWaiting/claim, network-first HTML, cache-first /assets; client checks for updates on load, foreground, focus and every 5 min, reloads once on controllerchange (only if a previous controller existed).

## v2.3 — 2026-12-20
- Rebrand to DAYZERO (title, manifest, Food header, README, backup file dayzero-backup-YYYY-MM-DD.json). Temporary icon: bold 0 on #111414 with #E85D26 bar. Storage key kcal_lift_data_v1 unchanged, so no data is lost.
- Month planner: tap any date → "Plan this day": saved workouts, Gym, Cardio, Off Day, Fight (Sparring / Bag Work / Grappling / Conditioning), Clear · use weekly default.
- New datePlans (per date) in storage + backups; overrides the Mon–Sun schedule on Month and Gym calendars, the Gym day plan (check-off, Load All) and training/off-day targets.
- Planned days = light tint + dashed outline; completed = solid fill + dots.

## v2.4 — 2026-12-20
- Food card now shows eaten vs goal: big "2,390 / 2,500 kcal", status pill (N kcal left / On target / N kcal over, ±5% or ±50 kcal counts as on target) and bar; macros show eaten / goal g with Hit / left / over.
- Settings › Tracking mode: Calories + Macros (default) or Calories Only (settings.trackingMode, in backups). Calories Only hides P/C/F goal inputs (incl. training/off-day), shows only kcal on the Food card plus a muted "Logged: P · C · F" line, and tells the AI coach there are no macro goals.
- Official DAYZERO icon "Reset Zero" from Designer Grok: icon.svg, 192/512 manifest PNGs, 180 apple-touch-icon, small mark next to the DAYZERO wordmark.

## v2.5 — 2026-12-20
- Month "Plan this day" is multi-select: saved workouts, Gym, Cardio and fight types toggle on/off and combine on one date (e.g. "Legs / Abs / Cardio · Cardio · Sparring"). Off Day clears the rest; any training item clears Off Day. Unticking the last item leaves Off Day; "Clear · use weekly default" still falls back to Mon–Sun.
- datePlans values are now lists. Old single-object plans (v2.3 storage and backups) are converted on load/import; duplicates and invalid items dropped.
- Mixed days get a soft 135° diagonal tint split on Month and Gym calendars. Gym day plan shows the first saved workout plus the full combined label; any non-off item = Training Day targets.

## v3.4 — 2026-12-20
- "What should I eat?" card: Close pill (X) beside Ask appears once suggestions or an error are open; one tap clears them and collapses the card.

## v3.5 — 2026-12-21: Goal-based macros + Body Profile
- Settings: Goal pills Cut / Maintain / Bulk / Custom (settings.nutritionGoal; fresh installs Maintain, older data loads as Custom so numbers stay). Splits 35/40/25, 30/45/25, 25/50/25 shown under the pills.
- Changing kcal (main, Training, Off Day; comma-safe) recalculates P/C/F from the goal split, or scales the existing ratio on Custom. Editing P/C/F keeps the number and switches to Custom. Works silently in Calories-Only mode.
- Body Profile: weight, height, age (blank = 30), sex, activity (default Moderate). "Calculate targets" uses Mifflin-St Jeor TDEE: Cut -500 (min 1200), Maintain, Bulk +300; Custom uses TDEE with Maintain split; Off Day 200 kcal lower.
- AI coach prompt now includes goal, weight and height.
- New src/lib/nutrition.ts + v35 tests (68 total pass).

## v3.6 — 21 Dec 2026: unit / piece food logging
- wholeFoods: optional unitLabel / gramsPerUnit / defaultUnits; 79 countable foods (eggs, fruit, bread slices, crispbread, wraps, pita, bagel, rice cakes, pancakes, waffles, potatoes, scoops, bacon, sausages, fish cakes, drumsticks, wings, fillets, cheese/ham slices, tbsp spreads/oils/sauces).
- + Add Food: g | eggs/slices/pcs toggle, 1-4 quick chips, editable g / pc (works for any food), live "3 eggs (165g)" preview, logs as "Boiled Egg (3 eggs)" with the gram total. Countable foods open in pieces; tbsp items and meat stay in grams. "3 eggs" in the name field pre-sets the count. Preview hides macros in Calories-Only Mode.
- Search tolerates plurals (eggs, bananas, tomatoes).
- Removed stale e2e/meal_photo.py. New tests: src/lib/__tests__/v36.test.ts.

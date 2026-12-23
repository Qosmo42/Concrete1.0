"""v3.2: 150+ exercise library, Own weight + optional +kg, custom exercise type chips,
Kettlebell Reps|Time intervals, per-exercise Done & collapse, entire-day minimize dropdown,
and Finish Training auto-collapse summary at 375x667 and 390x844.
Usage: python3 e2e/v32_gym_upgrades.py <base_url> [preview_dir]"""
import os, re, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1]
PREVIEW = sys.argv[2] if len(sys.argv) > 2 else None
src = open(os.path.join(os.path.dirname(__file__), "v21_polish.py")).read()
SEED = eval(re.search(r"SEED = (\{.*?\n\})\n", src, re.S).group(1), {"True": True, "False": False, "None": None})
SEED["workouts"] = [w for w in SEED.get("workouts", []) if w.get("date") != "2026-12-20"]

errs, bad = [], []

def no_overflow(pg, label):
    sw, iw = pg.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
    assert sw <= iw, f"{label}: scrollWidth {sw} > innerWidth {iw}"

def check_inputs_16px(pg, label):
    sizes = pg.evaluate("""() => Array.from(document.querySelectorAll('input, textarea, select'))
      .filter(el => el.offsetParent !== null)
      .map(el => parseFloat(getComputedStyle(el).fontSize))""")
    for sz in sizes:
        assert sz >= 16.0, f"{label}: input/select font-size {sz} < 16px"

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, executable_path="/usr/bin/google-chrome")
    for vw, vh in [(375, 667), (390, 844)]:
        ctx = b.new_context(viewport={"width": vw, "height": vh}, device_scale_factor=2, has_touch=True, is_mobile=True)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("response", lambda r: bad.append((r.status, r.url)) if r.status >= 400 else None)

        pg.goto(BASE, wait_until="networkidle")
        pg.evaluate("(d) => localStorage.setItem('kcal_lift_data_v1', JSON.stringify(d))", SEED)
        pg.reload(wait_until="networkidle")

        # Navigate to Gym tab
        pg.tap("nav button:has-text('Gym')")
        pg.wait_for_selector("[data-testid='day-plan']", timeout=4000)

        # 1. Search Goblet Squat in 150+ library & add
        pg.tap("button:has-text('Add Exercise')")
        modal = pg.locator("div.fixed.inset-0.z-50")
        modal.wait_for(state="visible", timeout=3000)
        all_btn_text = modal.locator("button:has-text('All (')").inner_text()
        lib_count = int(re.search(r"All \((\d+)\)", all_btn_text).group(1))
        assert lib_count >= 130, f"expected >=130 exercises, got {lib_count}"
        modal.locator("input[type='text']").fill("Goblet Squat")
        modal.locator("button", has_text="Goblet Squat").first.tap()
        pg.wait_for_selector("[data-testid='weighted-card']", timeout=3000)

        goblet_card = pg.locator("[data-testid='weighted-card']").first
        goblet_card.locator("input[aria-label='Set 1 weight kg']").fill("32")
        goblet_card.locator("input[aria-label='Set 1 reps']").fill("12")
        pg.wait_for_timeout(100)
        assert "1RM" in goblet_card.inner_text()

        # 2. Add bodyweight Abs exercise (Hanging Leg Raises) -> Own wt pill + optional +kg toggle
        pg.tap("button:has-text('Add Exercise')")
        modal = pg.locator("div.fixed.inset-0.z-50")
        modal.wait_for(state="visible", timeout=3000)
        modal.locator("input[type='text']").fill("Hanging Leg Raises")
        modal.locator("button", has_text="Hanging Leg Raises").first.tap()
        pg.wait_for_selector("[data-testid='bodyweight-card']", timeout=3000)

        abs_card = pg.locator("[data-testid='bodyweight-card']").first
        assert abs_card.locator("[data-testid='own-wt-pill']").count() == 1
        assert abs_card.locator("input[aria-label='Set 1 weight kg']").count() == 0
        abs_card.locator("input[aria-label='Set 1 reps']").fill("15")
        # Toggle +kg on, then off
        abs_card.locator("[data-testid='bodyweight-plus-kg-btn']").tap()
        pg.wait_for_timeout(100)
        assert abs_card.locator("input[aria-label='Set 1 added kg']").count() == 1
        abs_card.locator("[data-testid='bodyweight-plus-kg-btn']").tap()
        pg.wait_for_timeout(100)
        assert abs_card.locator("[data-testid='own-wt-pill']").count() == 1

        # 3. Custom exercise: "Fast jumps on ramp" -> auto-selects Own weight chip
        pg.tap("button:has-text('Add Exercise')")
        modal = pg.locator("div.fixed.inset-0.z-50")
        modal.wait_for(state="visible", timeout=3000)
        modal.locator("input[type='text']").fill("Fast jumps on ramp")
        pg.wait_for_selector("[data-testid='custom-type-selector']", timeout=2000)
        assert modal.locator("[data-testid='custom-type-bodyweight']").get_attribute("aria-pressed") == "true"
        no_overflow(pg, f"custom picker {vw}")
        check_inputs_16px(pg, f"custom picker {vw}")
        modal.locator("button:has-text('Add')").first.tap()
        pg.wait_for_timeout(150)
        assert pg.locator("[data-testid='bodyweight-card']").count() == 2
        ramp_card = pg.locator("[data-testid='bodyweight-card']").nth(1)
        assert "Fast jumps on ramp" in ramp_card.inner_text()
        ramp_card.locator("input[aria-label='Set 1 reps']").fill("10")

        # 4. Kettlebell Swings -> Reps | Time toggle switches to timed interval mode
        pg.tap("button:has-text('Add Exercise')")
        modal = pg.locator("div.fixed.inset-0.z-50")
        modal.wait_for(state="visible", timeout=3000)
        modal.locator("input[type='text']").fill("Kettlebell Swings")
        modal.locator("button", has_text="Kettlebell Swings").first.tap()
        pg.wait_for_timeout(150)

        kb_weighted = pg.locator("[data-testid='weighted-card']").nth(1)
        assert kb_weighted.locator("[data-testid='reps-time-toggle']").count() == 1
        kb_weighted.locator("[data-testid='reps-time-toggle'] button:has-text('Time')").tap()
        pg.wait_for_selector("[data-testid='timed-card']", timeout=3000)
        kb_timed = pg.locator("[data-testid='timed-card']").first
        kb_timed.locator("input[aria-label='Interval 1 duration sec']").fill("45")
        kb_timed.locator("input[aria-label='Interval 1 weight kg']").fill("20")
        kb_timed.locator("input[aria-label='Interval 1 RPE']").fill("8")

        no_overflow(pg, f"gym v32 expanded {vw}")
        check_inputs_16px(pg, f"gym v32 expanded {vw}")

        # 5. Individual Exercise Done -> ticks rows & collapses into 1-line sage summary row
        goblet_card.locator("[data-testid='exercise-done-btn']").tap()
        pg.wait_for_timeout(150)
        collapsed_rows = pg.locator("[data-testid='exercise-collapsed-row']")
        assert collapsed_rows.count() == 1
        assert "Goblet Squat" in collapsed_rows.first.inner_text()
        assert "32 kg" in collapsed_rows.first.inner_text()

        # Capture clean 390x844 screenshot showing Today's Workout dropdown + collapsed Done row + Own wt + Kettlebell Time + Finish Training
        if PREVIEW and vw == 390:
            pg.locator("[data-testid='day-workout-toggle']").scroll_into_view_if_needed()
            pg.wait_for_timeout(150)
            pg.screenshot(path=f"{PREVIEW}/24-v32-gym-upgrades.png")

        # Tap collapsed row -> expands again to edit
        collapsed_rows.first.tap()
        pg.wait_for_timeout(150)
        assert pg.locator("[data-testid='exercise-collapsed-row']").count() == 0
        # Tap header -> collapses individually
        pg.locator("[data-testid='weighted-card']").first.locator("[data-testid='exercise-header-toggle']").tap()
        pg.wait_for_timeout(150)
        assert pg.locator("[data-testid='exercise-collapsed-row']").count() == 1

        # 6. Entire-day dropdown minimize & expand
        day_toggle = pg.locator("[data-testid='day-workout-toggle']")
        assert "Today's Workout (4)" in day_toggle.inner_text()
        day_toggle.tap()
        pg.wait_for_timeout(150)
        assert pg.locator("[data-testid='exercise-list']").count() == 0
        day_toggle.tap()
        pg.wait_for_timeout(150)
        assert pg.locator("[data-testid='exercise-list']").count() == 1

        # 7. Finish Training -> auto-collapses entire day into Training Complete summary dropdown
        pg.locator("[data-testid='finish-training-btn']").tap()
        pg.wait_for_selector("[data-testid='training-complete-card']", timeout=3000)
        assert pg.locator("[data-testid='exercise-list']").count() == 0
        complete_text = pg.locator("[data-testid='training-complete-card']").inner_text()
        assert "Training Complete" in complete_text
        assert "4 exercises" in complete_text
        no_overflow(pg, f"training complete {vw}")

        # 1-tap expand inside Training Complete reveals exercises
        pg.locator("[data-testid='training-complete-card'] button:has-text('Show Exercises')").tap()
        pg.wait_for_timeout(150)
        assert pg.locator("[data-testid='exercise-list']").count() == 1

        # Reload persistence: Training Complete + auto-collapsed + customExerciseTypes survive reload
        pg.reload(wait_until="networkidle")
        pg.tap("nav button:has-text('Gym')")
        pg.wait_for_selector("[data-testid='training-complete-card']", timeout=4000)
        assert pg.locator("[data-testid='exercise-list']").count() == 0
        stored_custom = pg.evaluate("() => JSON.parse(localStorage.getItem('kcal_lift_data_v1')).customExerciseTypes")
        assert stored_custom.get("fast jumps on ramp") == "bodyweight", f"custom type not persisted: {stored_custom}"

        # Edit Workout reopens editing
        pg.locator("[data-testid='edit-workout-btn']").tap()
        pg.wait_for_timeout(150)
        assert pg.locator("[data-testid='finish-training-btn']").count() == 1
        assert pg.locator("[data-testid='exercise-list']").count() == 1
        no_overflow(pg, f"after edit workout {vw}")

        ctx.close()
    b.close()

assert not errs, f"console/page errors: {errs}"
assert not bad, f"http >=400: {bad}"
print("PASS v32_gym_upgrades.py at 375x667 and 390x844")

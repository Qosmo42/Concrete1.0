"""v3.1: Cardio-native Gym log, Saved Workouts, Accordion Day Plan, and Month totals at 375x667 and 390x844.
Usage: python3 e2e/v31_cardio.py <base_url> [preview_dir]"""
import os, re, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1]
PREVIEW = sys.argv[2] if len(sys.argv) > 2 else None
src = open(os.path.join(os.path.dirname(__file__), "v21_polish.py")).read()
SEED = eval(re.search(r"SEED = (\{.*?\n\})\n", src, re.S).group(1), {"True": True, "False": False, "None": None})

# Add a prior Incline Treadmill Walk session on 2026-12-18 so Prev: shows up on 2026-12-20
SEED.setdefault("workouts", []).append({
    "id": "wk_cardio_prev",
    "date": "2026-12-18",
    "updatedAt": "2026-12-18T10:00:00.000Z",
    "exercises": [
        {
            "id": "ex_prev_walk",
            "name": "Incline Treadmill Walk",
            "category": "cardio",
            "sets": [
                {
                    "id": "s_prev_1",
                    "weightKg": 0,
                    "reps": 0,
                    "durationMin": 25,
                    "speedKmh": 5.5,
                    "incline": 12,
                    "intensity": 7,
                    "completed": True,
                }
            ],
        }
    ],
})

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

        # 1. Navigate to Gym tab
        pg.tap("nav button:has-text('Gym')")
        pg.wait_for_selector("[data-testid='day-plan']", timeout=4000)

        # 2. Add Incline Treadmill Walk via Add Exercise -> Cardio
        pg.tap("button:has-text('Add Exercise')")
        modal = pg.locator("div.fixed.inset-0.z-50")
        modal.wait_for(state="visible", timeout=3000)
        modal.locator("button", has_text="Cardio").first.tap()
        modal.locator("button", has_text="Incline Treadmill Walk").first.tap()
        pg.wait_for_selector("[data-testid='cardio-card']", timeout=3000)

        walk_card = pg.locator("[data-testid='cardio-card']").first
        walk_text = walk_card.inner_text()
        assert "Incline Treadmill Walk" in walk_text
        assert "Prev: 25m · 5.5 km/h · 12% · RPE 7" in walk_text, f"missing Prev summary: {walk_text}"
        assert "INCL %" in walk_text.upper(), f"expected Incl % header: {walk_text}"
        assert "1RM" not in walk_text, f"cardio card should not show 1RM: {walk_text}"

        # Edit comma-safe time, speed, incline, RPE
        row0 = walk_card.locator("[data-testid='cardio-row']").first
        row0.locator("input[aria-label='Interval 1 time minutes']").fill("22,5")
        row0.locator("input[aria-label='Interval 1 speed km/h']").fill("5,8")
        row0.locator("input[aria-label='Interval 1 Incline (%)']").fill("12")
        row0.locator("select[aria-label='Interval 1 intensity RPE']").select_option("8")

        # Toggle completed checkmark -> sage tint
        row0.locator("button[aria-label='Toggle interval 1 completed']").tap()
        pg.wait_for_timeout(200)
        assert row0.get_attribute("data-completed") == "true"
        bg = row0.evaluate("e => getComputedStyle(e).backgroundColor")
        assert "136, 171, 98" in bg, f"expected sage tint, got {bg}"

        # Add Interval
        walk_card.locator("button:has-text('Add Interval')").tap()
        pg.wait_for_timeout(150)
        assert walk_card.locator("[data-testid='cardio-row']").count() == 2

        # 3. Add StairMaster and verify Level header
        pg.tap("button:has-text('Add Exercise')")
        modal = pg.locator("div.fixed.inset-0.z-50")
        modal.wait_for(state="visible", timeout=3000)
        modal.locator("button", has_text="Cardio").first.tap()
        modal.locator("button", has_text="StairMaster").first.tap()
        pg.wait_for_timeout(200)
        assert pg.locator("[data-testid='cardio-card']").count() == 2
        stair_card = pg.locator("[data-testid='cardio-card']").nth(1)
        assert "LEVEL" in stair_card.inner_text().upper()
        stair_row = stair_card.locator("[data-testid='cardio-row']").first
        stair_row.locator("input[aria-label='Interval 1 time minutes']").fill("15")
        stair_row.locator("input[aria-label='Interval 1 Level']").fill("9")
        stair_row.locator("select[aria-label='Interval 1 intensity RPE']").select_option("8")
        stair_row.locator("button[aria-label='Toggle interval 1 completed']").tap()
        pg.wait_for_timeout(150)

        no_overflow(pg, f"gym cardio {vw}")
        check_inputs_16px(pg, f"gym cardio {vw}")

        # Capture clean 390x844 screenshot scrolled to the cardio cards
        if PREVIEW and vw == 390:
            walk_card.scroll_into_view_if_needed()
            pg.wait_for_timeout(150)
            pg.screenshot(path=f"{PREVIEW}/23-v31-cardio-gym.png")

        # 4. Verify PRs tab excludes cardio exercises
        pg.tap("button:has-text('PRs')")
        pg.wait_for_timeout(150)
        prs_text = pg.inner_text("main")
        assert "Incline Treadmill Walk" not in prs_text
        assert "StairMaster" not in prs_text
        no_overflow(pg, f"prs {vw}")

        # Back to Workout view
        pg.tap("button:has-text('Workout')")
        pg.wait_for_timeout(150)

        # 5. Saved Workouts builder: create template with cardio exercise
        pg.tap("button:has-text('Workouts (')")
        modal = pg.locator("div.fixed.inset-0.z-50")
        modal.wait_for(state="visible", timeout=3000)
        modal.locator("button:has-text('New Workout Template')").tap()
        modal.locator("input[placeholder*='Legs / Abs']").fill("Conditioning Mix")
        modal.locator("button", has_text="Cardio").first.tap()
        modal.locator("button", has_text="Treadmill Run").first.tap()
        pg.wait_for_selector("[data-testid='template-cardio-row']", timeout=3000)
        trow = pg.locator("[data-testid='template-cardio-row']").first
        trow.locator("input[aria-label='Treadmill Run target minutes']").fill("30")
        trow.locator("input[aria-label='Treadmill Run target speed']").fill("10,5")
        trow.locator("input[aria-label='Treadmill Run target Incline (%)']").fill("2")
        trow.locator("select[aria-label='Treadmill Run target RPE']").select_option("7")
        no_overflow(pg, f"template builder {vw}")
        check_inputs_16px(pg, f"template builder {vw}")
        pg.tap("button:has-text('Save Workout')")
        pg.wait_for_timeout(200)
        assert "30 min · 10.5 km/h · 2% · RPE 7" in pg.inner_text("body")
        pg.locator("button[aria-label='Close']").tap()
        pg.wait_for_timeout(150)

        # Assign Conditioning Mix to today, expand Accordion Day Plan, verify cardio target & load into log
        pg.locator("[data-testid='day-plan'] button:has-text('Assign')").tap()
        pg.wait_for_timeout(150)
        pg.locator("[data-testid='day-plan'] button:has-text('Conditioning Mix')").tap()
        pg.wait_for_timeout(150)
        # Expand accordion
        pg.locator("[data-testid='day-plan'] button[aria-expanded]").tap()
        pg.wait_for_timeout(150)
        plan_text = pg.locator("[data-testid='day-plan']").inner_text()
        assert "30 min · 10.5 km/h · 2% · RPE 7" in plan_text, f"accordion missing cardio target: {plan_text}"
        assert "3 ×" not in plan_text
        # Start Conditioning Mix -> pre-fills Treadmill Run in Workout log
        pg.locator("[data-testid='day-plan'] button:has-text('Start Conditioning Mix')").tap()
        pg.wait_for_timeout(200)
        assert pg.locator("[data-testid='cardio-card']").count() == 3
        run_card = pg.locator("[data-testid='cardio-card']").nth(2)
        assert run_card.locator("input[aria-label='Interval 1 time minutes']").input_value() == "30"
        assert run_card.locator("input[aria-label='Interval 1 speed km/h']").input_value() == "10.5"
        assert run_card.locator("input[aria-label='Interval 1 Incline (%)']").input_value() == "2"
        assert run_card.locator("select[aria-label='Interval 1 intensity RPE']").input_value() == "7"
        no_overflow(pg, f"gym after template load {vw}")

        # 6. Check Month tab totals include logged gym cardio minutes
        pg.tap("nav button:has-text('Month')")
        pg.wait_for_timeout(250)
        month_text = pg.inner_text("main")
        assert "cardio" in month_text.lower(), f"expected gym cardio minutes in Month totals: {month_text}"
        no_overflow(pg, f"month {vw}")

        ctx.close()
    b.close()

assert not errs, f"console/page errors: {errs}"
assert not bad, f"http >=400: {bad}"
print("PASS v31_cardio.py at 375x667 and 390x844")

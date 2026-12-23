"""E2E v2.1 checks at BOTH 375x667 and 390x844:
- Zero horizontal overflow across all tabs and modals
- All visible inputs have computed font-size >= 16px (no iOS Safari auto-zoom)
- Add Exercise modal with focused input: Add button & Close (X) button stay 100% inside [0, innerWidth]
- Sogningar-style Weekly & Monthly calendars render cleanly
- Accordion Day Plan expands and 1-tap check-off persists across reload
Usage: python3 e2e/v21_polish.py <base_url> [preview_dir]
"""
import json, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1]
PREVIEW = sys.argv[2] if len(sys.argv) > 2 else None

SEED = {
    "version": 1,
    "settings": {
        "targets": {"kcal": 2400, "protein": 165, "carbs": 260, "fat": 75},
        "splitTrainingTargets": True,
        "trainingTargets": {"kcal": 2500, "protein": 170, "carbs": 280, "fat": 75},
        "offDayTargets": {"kcal": 2000, "protein": 170, "carbs": 165, "fat": 70},
        "geminiApiKey": ""
    },
    "foods": [],
    "foodLogs": [
        {"id": "m1", "date": "2026-12-14", "name": "Meals", "grams": 1400, "kcal": 2440, "protein": 172, "carbs": 270, "fat": 72, "loggedAt": "2026-12-14T19:00:00Z"},
        {"id": "m2", "date": "2026-12-15", "name": "Meals", "grams": 1200, "kcal": 1960, "protein": 168, "carbs": 160, "fat": 68, "loggedAt": "2026-12-15T19:00:00Z"},
        {"id": "m3", "date": "2026-12-16", "name": "Meals", "grams": 1500, "kcal": 2520, "protein": 175, "carbs": 285, "fat": 74, "loggedAt": "2026-12-16T19:00:00Z"},
        {"id": "m4", "date": "2026-12-18", "name": "Meals", "grams": 1600, "kcal": 2820, "protein": 160, "carbs": 330, "fat": 92, "loggedAt": "2026-12-18T19:00:00Z"},
        {"id": "m5", "date": "2026-12-20", "name": "Meals", "grams": 1400, "kcal": 2390, "protein": 168, "carbs": 265, "fat": 71, "loggedAt": "2026-12-20T18:00:00Z"}
    ],
    "workouts": [
        {"id": "w1", "date": "2026-12-14", "updatedAt": "2026-12-14T18:00:00Z", "exercises": [
            {"id": "e1", "name": "Back Squat", "sets": [{"id": "s1", "weightKg": 100, "reps": 6}]}
        ]},
        {"id": "w2", "date": "2026-12-16", "updatedAt": "2026-12-16T18:00:00Z", "exercises": [
            {"id": "e2", "name": "Bench Press", "sets": [{"id": "s2", "weightKg": 85, "reps": 6}]}
        ]},
        {"id": "w3", "date": "2026-12-20", "updatedAt": "2026-12-20T17:00:00Z", "exercises": [
            {"id": "e3", "name": "Back Squat", "sets": [{"id": "s3", "weightKg": 102.5, "reps": 6}]},
            {"id": "e4", "name": "Romanian Deadlift", "sets": [{"id": "s4", "weightKg": 100, "reps": 8}]}
        ]}
    ],
    "workoutTemplates": [
        {"id": "tpl_legs", "name": "Legs / Abs / Cardio", "updatedAt": "2026-12-10T10:00:00Z", "exercises": [
            {"id": "te1", "name": "Back Squat", "targetSets": 4, "targetReps": "6-8"},
            {"id": "te2", "name": "Romanian Deadlift", "targetSets": 3, "targetReps": "8"},
            {"id": "te3", "name": "Bulgarian Split Squat", "targetSets": 3, "targetReps": "10"},
            {"id": "te4", "name": "Hanging Leg Raises", "targetSets": 3, "targetReps": "12"}
        ]},
        {"id": "tpl_upper", "name": "Upper Strength", "updatedAt": "2026-12-10T10:00:00Z", "exercises": [
            {"id": "te5", "name": "Bench Press", "targetSets": 4, "targetReps": "6-8"},
            {"id": "te6", "name": "Barbell Row", "targetSets": 3, "targetReps": "8-10"},
            {"id": "te7", "name": "Hammer Curl", "targetSets": 3, "targetReps": "12"}
        ]}
    ],
    "weeklySchedule": {
        "mon": "tpl_legs", "tue": None, "wed": "tpl_upper", "thu": "tpl_legs", "fri": "tpl_upper", "sat": None, "sun": "tpl_legs"
    },
    "fightSessions": [
        {"id": "fg1", "date": "2026-12-15", "activity": "bag_work", "durationMin": 35, "rounds": "8 × 3m", "rpe": 8, "loggedAt": "2026-12-15T18:00:00Z"},
        {"id": "fg2", "date": "2026-12-18", "activity": "sparring", "durationMin": 50, "rounds": "6 × 3m", "rpe": 9, "loggedAt": "2026-12-18T19:00:00Z"},
        {"id": "fg3", "date": "2026-12-20", "activity": "sparring", "durationMin": 45, "rounds": "6 × 3m", "rpe": 8, "loggedAt": "2026-12-20T18:30:00Z"}
    ],
    "savedMeals": [],
    "completedPlanExercises": {}
}

errs, bad = [], []

def assert_fits(pg, label, width):
    info = pg.evaluate("""() => {
      const sw = document.documentElement.scrollWidth;
      const iw = window.innerWidth;
      const badInputs = [];
      for (const el of document.querySelectorAll('input, textarea, select')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 16) badInputs.push({ph: el.placeholder, fs});
      }
      return {sw, iw, badInputs};
    }""")
    assert info["sw"] <= info["iw"], f"{label} ({width}px): scrollWidth {info['sw']} > innerWidth {info['iw']}"
    assert len(info["badInputs"]) == 0, f"{label} ({width}px): inputs <16px: {info['badInputs']}"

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
        pg.wait_for_timeout(250)

        # Food tab
        assert_fits(pg, "Food tab", vw)

        # Gym tab + Accordion Day Plan check-off
        pg.tap("nav button:has-text('Gym')")
        pg.wait_for_selector("text=Legs / Abs / Cardio", timeout=4000)
        assert_fits(pg, "Gym tab collapsed", vw)

        # Expand Accordion Day Plan and check off Back Squat
        pg.tap("button:has-text('Legs / Abs / Cardio')")
        pg.wait_for_selector("text=Bulgarian Split Squat", timeout=4000)
        pg.locator("button[aria-label='Mark Back Squat done']").tap()
        pg.wait_for_selector("text=1/4 done", timeout=3000)
        assert_fits(pg, "Gym tab accordion expanded", vw)

        if PREVIEW and vw == 390:
            pg.wait_for_timeout(260)
            pg.screenshot(path=f"{PREVIEW}/11-sogningar-weekly-cal.png")

        # Reload and confirm 1/4 done persisted!
        pg.reload(wait_until="networkidle")
        pg.tap("nav button:has-text('Gym')")
        pg.wait_for_selector("text=1/4 done", timeout=4000)

        # Open Add Exercise modal, focus input, filter Legs, verify Add & Close (X) inside [0, vw]
        pg.tap("button:has-text('Add Exercise')")
        pg.wait_for_selector("input[placeholder*='Search or type']", timeout=4000)
        inp = pg.locator("input[placeholder*='Search or type']")
        inp.focus()
        pg.locator("div.fixed button", has_text="Legs").first.tap()
        pg.wait_for_selector("text=Hack Squat", timeout=4000)
        assert_fits(pg, "Add Exercise modal focused", vw)

        add_box = pg.locator("div.fixed button:text-is('Add')").bounding_box()
        close_box = pg.locator("button[aria-label='Close']").bounding_box()
        assert add_box and add_box["x"] >= 0 and add_box["x"] + add_box["width"] <= vw + 0.5, f"Add button clipped at {vw}: {add_box}"
        assert close_box and close_box["x"] >= 0 and close_box["x"] + close_box["width"] <= vw + 0.5, f"Close button clipped at {vw}: {close_box}"

        if PREVIEW and vw == 390:
            pg.wait_for_timeout(260)
            pg.screenshot(path=f"{PREVIEW}/13-add-exercise-no-overflow.png")

        pg.locator("button[aria-label='Close']").tap()

        # Fight & Cond sub-tab
        pg.tap("button:has-text('Fight & Cond.')")
        pg.wait_for_selector("text=Log Fight & Conditioning", timeout=4000)
        assert_fits(pg, "Fight & Cond tab", vw)

        # Month tab (Sogningar-style calendar)
        pg.tap("nav button:has-text('Month')")
        pg.wait_for_selector("text=December 2026", timeout=4000)
        pg.wait_for_timeout(200)
        assert_fits(pg, "Month tab", vw)

        if PREVIEW and vw == 390:
            pg.screenshot(path=f"{PREVIEW}/12-sogningar-monthly-cal.png")

        # Settings tab
        pg.tap("nav button:has-text('Settings')")
        pg.wait_for_selector("text=Daily Nutrition Targets", timeout=4000)
        assert_fits(pg, "Settings tab", vw)

        ctx.close()
        print(f"VIEWPORT_{vw}x{vh}_OK")

    b.close()

print("V21_ERRORS:", errs, "HTTP>=400:", bad)
assert not errs and not bad
print("V21_POLISH_OK")

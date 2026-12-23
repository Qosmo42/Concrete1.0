"""E2E v2 flows at iPhone 390x844:
- Weekly calendar swap + Start Today's Workout
- Fight & Conditioning logging (Sparring)
- Saved Meals 1-tap log + Copy Yesterday + Training/Off-Day toggle
- Monthly Overview calendar grid, day tap, Training & Nutrition totals
Usage: python3 e2e/v2_flows.py <base_url> [preview_dir]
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
    "foods": [
        {"id": "f1", "name": "Q-Meieriene Skyr Vanilla", "kcalPer100g": 64, "proteinPer100g": 11, "carbsPer100g": 4.2, "fatPer100g": 0.2, "defaultGrams": 160, "source": "barcode", "updatedAt": "2026-12-20T08:00:00Z"},
        {"id": "f2", "name": "Rolled Oats", "kcalPer100g": 375, "proteinPer100g": 13, "carbsPer100g": 60, "fatPer100g": 7, "defaultGrams": 80, "source": "manual", "updatedAt": "2026-12-20T08:00:00Z"}
    ],
    "foodLogs": [
        {"id": "y1", "date": "2026-12-19", "name": "Chicken Breast & Rice", "grams": 420, "kcal": 640, "protein": 56, "carbs": 74, "fat": 11, "kcalPer100g": 152, "proteinPer100g": 13.3, "carbsPer100g": 17.6, "fatPer100g": 2.6, "loggedAt": "2026-12-19T13:00:00Z"},
        {"id": "y2", "date": "2026-12-19", "name": "Salmon & Potatoes", "grams": 380, "kcal": 680, "protein": 44, "carbs": 52, "fat": 30, "kcalPer100g": 179, "proteinPer100g": 11.6, "carbsPer100g": 13.7, "fatPer100g": 7.9, "loggedAt": "2026-12-19T18:30:00Z"},
        {"id": "m1", "date": "2026-12-14", "name": "Daily Meals", "grams": 1400, "kcal": 2440, "protein": 172, "carbs": 270, "fat": 72, "loggedAt": "2026-12-14T19:00:00Z"},
        {"id": "m2", "date": "2026-12-15", "name": "Daily Meals", "grams": 1200, "kcal": 1960, "protein": 168, "carbs": 160, "fat": 68, "loggedAt": "2026-12-15T19:00:00Z"},
        {"id": "m3", "date": "2026-12-16", "name": "Daily Meals", "grams": 1500, "kcal": 2520, "protein": 175, "carbs": 285, "fat": 74, "loggedAt": "2026-12-16T19:00:00Z"},
        {"id": "m4", "date": "2026-12-18", "name": "Daily Meals", "grams": 1600, "kcal": 2820, "protein": 160, "carbs": 330, "fat": 92, "loggedAt": "2026-12-18T19:00:00Z"},
        {"id": "t1", "date": "2026-12-20", "name": "Chicken Breast, Rice & Broccoli", "grams": 420, "kcal": 645, "protein": 58, "carbs": 72, "fat": 11.5, "kcalPer100g": 154, "proteinPer100g": 13.8, "carbsPer100g": 17.1, "fatPer100g": 2.7, "loggedAt": "2026-12-20T13:15:00Z"}
    ],
    "workouts": [
        {"id": "w_nov", "date": "2026-11-28", "updatedAt": "2026-11-28T18:00:00Z", "exercises": [
            {"id": "en1", "name": "Back Squat", "sets": [{"id": "sn1", "weightKg": 95, "reps": 6}]},
            {"id": "en2", "name": "Bench Press", "sets": [{"id": "sn2", "weightKg": 80, "reps": 6}]}
        ]},
        {"id": "w1", "date": "2026-12-14", "updatedAt": "2026-12-14T18:00:00Z", "exercises": [
            {"id": "e1", "name": "Back Squat", "sets": [{"id": "s1", "weightKg": 100, "reps": 6}, {"id": "s2", "weightKg": 102.5, "reps": 6}]},
            {"id": "e2", "name": "Romanian Deadlift", "sets": [{"id": "s3", "weightKg": 100, "reps": 8}]}
        ]},
        {"id": "w2", "date": "2026-12-16", "updatedAt": "2026-12-16T18:00:00Z", "exercises": [
            {"id": "e3", "name": "Bench Press", "sets": [{"id": "s4", "weightKg": 82.5, "reps": 8}, {"id": "s5", "weightKg": 85, "reps": 6}]},
            {"id": "e4", "name": "Barbell Row", "sets": [{"id": "s6", "weightKg": 75, "reps": 8}]}
        ]}
    ],
    "workoutTemplates": [
        {"id": "tpl_legs", "name": "Legs / Abs / Cardio", "updatedAt": "2026-12-10T10:00:00Z", "exercises": [
            {"id": "te1", "name": "Back Squat", "targetSets": 3, "targetReps": "6-8"},
            {"id": "te2", "name": "Romanian Deadlift", "targetSets": 3, "targetReps": "8"}
        ]},
        {"id": "tpl_upper", "name": "Upper Strength", "updatedAt": "2026-12-10T10:00:00Z", "exercises": [
            {"id": "te3", "name": "Bench Press", "targetSets": 3, "targetReps": "6-8"},
            {"id": "te4", "name": "Barbell Row", "targetSets": 3, "targetReps": "8-10"}
        ]},
        {"id": "tpl_fight", "name": "Fight S&C", "updatedAt": "2026-12-10T10:00:00Z", "exercises": [
            {"id": "te5", "name": "Pull-Ups", "targetSets": 3, "targetReps": "8"}
        ]}
    ],
    "weeklySchedule": {
        "mon": "tpl_legs",
        "tue": None,
        "wed": "tpl_upper",
        "thu": "tpl_fight",
        "fri": "tpl_legs",
        "sat": None,
        "sun": "tpl_upper"
    },
    "fightSessions": [
        {"id": "fg1", "date": "2026-12-15", "activity": "bag_work", "durationMin": 35, "rounds": "8 × 3m", "rpe": 8, "notes": "Sharp jab-cross combos", "loggedAt": "2026-12-15T18:00:00Z"},
        {"id": "fg2", "date": "2026-12-18", "activity": "sparring", "durationMin": 50, "rounds": "6 × 3m", "rpe": 9, "notes": "Hard boxing rounds", "loggedAt": "2026-12-18T19:00:00Z"}
    ],
    "savedMeals": [
        {"id": "sm1", "name": "Morning Oats & Skyr", "updatedAt": "2026-12-19T08:00:00Z", "items": [
            {"id": "si1", "name": "Rolled Oats", "grams": 80, "kcalPer100g": 375, "proteinPer100g": 13, "carbsPer100g": 60, "fatPer100g": 7},
            {"id": "si2", "name": "Q-Meieriene Skyr Vanilla", "grams": 160, "kcalPer100g": 64, "proteinPer100g": 11, "carbsPer100g": 4.2, "fatPer100g": 0.2}
        ]},
        {"id": "sm2", "name": "Post-Gym Shake & Banana", "updatedAt": "2026-12-19T17:00:00Z", "items": [
            {"id": "si3", "name": "Whey Protein", "grams": 35, "kcalPer100g": 380, "proteinPer100g": 80, "carbsPer100g": 6, "fatPer100g": 4},
            {"id": "si4", "name": "Banana", "grams": 120, "kcalPer100g": 89, "proteinPer100g": 1.1, "carbsPer100g": 22.8, "fatPer100g": 0.3}
        ]}
    ]
}

errs, bad = [], []

def check_no_overflow(pg, label):
    ov = pg.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
    assert not ov, f"Horizontal overflow on {label}"

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, executable_path="/usr/bin/google-chrome")
    pg = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True, is_mobile=True).new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("response", lambda r: bad.append((r.status, r.url)) if r.status >= 400 else None)

    pg.goto(BASE, wait_until="networkidle")
    pg.evaluate("(d) => localStorage.setItem('kcal_lift_data_v1', JSON.stringify(d))", SEED)
    pg.reload(wait_until="networkidle")
    pg.wait_for_timeout(350)

    # 1. Food Tab: Training Day pill + Saved Meals + Copy Yesterday
    assert "TRAINING DAY" in pg.inner_text("section").upper()
    check_no_overflow(pg, "Food tab v2")
    if PREVIEW:
        pg.screenshot(path=f"{PREVIEW}/09-v2-saved-meals.png")

    # Toggle Training -> Off Day pill -> target switches 2500 -> 2000
    pg.tap("button:has-text('Training Day')")
    pg.wait_for_selector("button:has-text('Off Day')", timeout=3000)
    assert "/ 2,000" in pg.inner_text("section")
    # Toggle back to Training Day
    pg.tap("button:has-text('Off Day')")
    pg.wait_for_selector("button:has-text('Training Day')", timeout=3000)

    # Saved Meals 1-tap log
    pg.tap("button:has-text('Saved Meals')")
    pg.wait_for_selector("text=Morning Oats & Skyr", timeout=4000)
    pg.locator("button:has-text('Log')").first.tap()
    pg.wait_for_selector("text=Rolled Oats", timeout=4000)

    # Copy Yesterday 1-tap copy
    pg.tap("button:has-text('Copy Yesterday')")
    pg.wait_for_selector("text=Copy Selected (2)", timeout=4000)
    pg.tap("button:has-text('Copy Selected (2)')")
    pg.wait_for_selector("text=Salmon & Potatoes", timeout=4000)

    # 2. Gym Tab: Weekly Calendar + Start Today's Workout + 2-tap Swap
    pg.tap("nav button:has-text('Gym')")
    pg.wait_for_selector("text=Start Upper Strength", timeout=4000)
    check_no_overflow(pg, "Gym weekly calendar")

    # Start Today's Workout; Rest Timer was removed in v2.2
    pg.tap("button:has-text('Start Upper Strength')")
    pg.wait_for_selector("text=Last (Dec 16):", timeout=4000)
    assert pg.locator("text=Rest Timer").count() == 0
    check_no_overflow(pg, "Gym started workout + timer")
    if PREVIEW:
        pg.screenshot(path=f"{PREVIEW}/07-v2-calendar-gym.png")

    # 2-tap Swap: Sunday (Upper Strength) <-> Saturday (Off Day)
    pg.tap("button:has-text('Swap')")
    pg.wait_for_selector("text=Tap another day to swap", timeout=3000)
    pg.locator("button[aria-label^='Saturday']").tap()
    pg.wait_for_selector("text=Start Upper Strength", timeout=4000)
    # Swap back so Sunday stays Upper Strength
    pg.tap("button:has-text('Swap')")
    pg.locator("button[aria-label^='Sunday']").tap()
    pg.wait_for_selector("text=Start Upper Strength", timeout=4000)

    # 3. Fight & Conditioning Logger
    pg.tap("button:has-text('Fight & Cond.')")
    pg.wait_for_selector("text=Log Fight & Conditioning", timeout=4000)
    pg.fill("input[placeholder*='6 × 3m']", "6 × 3m")
    pg.fill("input[placeholder*='Hard boxing']", "Light technical sparring")
    pg.tap("button[type=submit]:has-text('Log Sparring')")
    pg.wait_for_selector("text=Light technical sparring", timeout=4000)
    check_no_overflow(pg, "Fight & Conditioning tab")
    if PREVIEW:
        pg.screenshot(path=f"{PREVIEW}/08-v2-fight-log.png")

    # 4. Monthly Overview tab
    pg.tap("nav button:has-text('Month')")
    pg.wait_for_selector("text=Monthly Overview", timeout=4000)
    pg.wait_for_selector("text=December 2026", timeout=4000)
    pg.wait_for_selector("text=Training Totals", timeout=4000)
    pg.wait_for_selector("text=Nutrition Totals", timeout=4000)
    pg.wait_for_timeout(250)
    check_no_overflow(pg, "Monthly Overview tab")
    if PREVIEW:
        pg.screenshot(path=f"{PREVIEW}/10-v2-monthly-overview.png", full_page=True)

    b.close()

print("V2_E2E_ERRORS:", errs, "HTTP>=400:", bad)
assert not errs and not bad
print("V2_E2E_OK")

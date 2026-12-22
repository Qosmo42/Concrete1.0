"""Build the 10-slide 16:9 PowerPoint presentation for Problem P8."""

from __future__ import annotations

import json
from pathlib import Path

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION, XL_LABEL_POSITION
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.util import Inches, Pt

# Palette
DEEP_TEAL = RGBColor(0x0B, 0x3C, 0x49)
TEAL = RGBColor(0x0F, 0x76, 0x6E)
CORAL = RGBColor(0xD9, 0x48, 0x2B)
AMBER = RGBColor(0xE0, 0xA1, 0x00)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
MINT = RGBColor(0xEA, 0xF4, 0xF2)
TEXT_DARK = RGBColor(0x10, 0x2A, 0x31)
TEXT_MUTED = RGBColor(0x4A, 0x66, 0x6D)
BORDER = RGBColor(0xC6, 0xDC, 0xD8)
CORAL_SOFT = RGBColor(0xFD, 0xEC, 0xE8)
AMBER_SOFT = RGBColor(0xFD, 0xF6, 0xE3)
GRAY_LINE = RGBColor(0x7B, 0x8F, 0x94)

HEAD_FONT = "Cambria"
BODY_FONT = "Calibri"


def set_slide_bg(slide, color: RGBColor) -> None:
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_rect(slide, left, top, width, height, fill_color, border_color=None, border_pt=0.75, rounded=False):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    shp = slide.shapes.add_shape(shape_type, Inches(left), Inches(top), Inches(width), Inches(height))
    shp.fill.solid()
    shp.fill.fore_color.rgb = fill_color
    if border_color is not None:
        shp.line.color.rgb = border_color
        shp.line.width = Pt(border_pt)
    else:
        shp.line.fill.background()
    if rounded:
        shp.adjustments[0] = 0.05
    return shp


def add_text(
    slide, left, top, width, height, text,
    font_name=BODY_FONT, font_size=12, color=TEXT_DARK,
    bold=False, italic=False, align=PP_ALIGN.LEFT, valign=MSO_ANCHOR.TOP, line_spacing=1.15
):
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.02)
    tf.margin_right = Inches(0.02)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    tf.vertical_anchor = valign
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = line_spacing
    run = p.add_run()
    run.text = text
    run.font.name = font_name
    run.font.size = Pt(font_size)
    run.font.color.rgb = color
    run.font.bold = bold
    run.font.italic = italic
    return tb


def add_title(slide, title: str, kicker: str | None = None):
    """Left-aligned 30pt Cambria title, NO accent line under title, >= 0.5in margins."""
    if kicker:
        add_text(slide, 0.55, 0.30, 12.2, 0.28, kicker.upper(),
                 font_name=BODY_FONT, font_size=11, color=TEAL, bold=True)
    add_text(slide, 0.55, 0.54, 12.2, 0.72, title,
             font_name=HEAD_FONT, font_size=28 if len(title) > 58 else 30,
             color=DEEP_TEAL, bold=True, line_spacing=1.08)


def add_footer(slide, page_num: int, source_text: str = "Problem P8 · Disease Spread & Healthcare Resource Allocation"):
    add_text(slide, 0.55, 7.05, 10.5, 0.28, source_text,
             font_name=BODY_FONT, font_size=9.5, color=TEXT_MUTED)
    add_text(slide, 11.8, 7.05, 0.98, 0.28, f"{page_num} / 10",
             font_name=BODY_FONT, font_size=9.5, color=TEXT_MUTED, bold=True, align=PP_ALIGN.RIGHT)


def set_notes(slide, notes_text: str) -> None:
    ns = slide.notes_slide
    ns.notes_text_frame.text = notes_text


def style_line_series(series, color: RGBColor, width_pt: float = 2.4, dashed: bool = False):
    series.format.line.color.rgb = color
    series.format.line.width = Pt(width_pt)
    if dashed:
        from pptx.oxml.ns import qn
        ln = series.format.line._get_or_add_ln()
        for child in list(ln):
            if child.tag == qn("a:prstDash"):
                ln.remove(child)
        prst = ln.makeelement(qn("a:prstDash"), {"val": "dash"})
        ln.append(prst)


def main() -> None:
    data = json.loads(Path("simulation_results.json").read_text(encoding="utf-8"))
    daily = data["daily"]
    base = data["baseline"]
    inter = data["interventions"]
    alloc = data["allocation"]

    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    # =========================================================================
    # SLIDE 1 — Title + 3 Headline Numbers
    # =========================================================================
    s1 = prs.slides.add_slide(blank)
    set_slide_bg(s1, DEEP_TEAL)

    # Subtle decorative mint panel at right side
    add_rect(s1, 0.0, 6.72, 13.333, 0.78, RGBColor(0x07, 0x2B, 0x35))
    add_rect(s1, 0.55, 0.85, 1.15, 0.08, TEAL)  # top kicker bar (not under title)
    add_text(s1, 0.55, 1.05, 12.0, 0.35, "MATHEMATICAL MODELLING COMPETITION  ·  PROBLEM P8",
             font_name=BODY_FONT, font_size=12, color=RGBColor(0x88, 0xD4, 0xCC), bold=True)
    add_text(s1, 0.55, 1.55, 11.8, 1.65,
             "Predict the Surge Before\nHospital Beds Run Out",
             font_name=HEAD_FONT, font_size=44, color=WHITE, bold=True, line_spacing=1.08)
    add_text(s1, 0.55, 3.32, 9.8, 0.65,
             "Disease spread modelling, surge timing, and optimal bed allocation across zones — grounded in real outbreaks and backed by an offline planner.",
             font_name=BODY_FONT, font_size=16, color=RGBColor(0xD3, 0xE9, 0xE6), line_spacing=1.25)

    kpis_s1 = [
        ("439 beds", "Peak hospital demand on day 111\n(111 beds above the 328 limit)", CORAL),
        ("Day 85", "Latest start for a 10-day surge build\nbefore overload begins on day 95", AMBER),
        ("40.6% lower", "Weighted shortfall vs equal split\nusing priority knapsack allocation", RGBColor(0x28, 0xB5, 0xA6)),
    ]
    for idx, (num, desc, bar_col) in enumerate(kpis_s1):
        x = 0.55 + idx * 4.18
        add_rect(s1, x, 4.45, 3.85, 1.72, RGBColor(0x10, 0x4A, 0x59), border_color=RGBColor(0x22, 0x67, 0x76), border_pt=1, rounded=True)
        add_rect(s1, x, 4.45, 3.85, 0.09, bar_col)
        add_text(s1, x + 0.25, 4.70, 3.35, 0.60, num,
                 font_name=HEAD_FONT, font_size=30, color=WHITE, bold=True)
        add_text(s1, x + 0.25, 5.36, 3.35, 0.65, desc,
                 font_name=BODY_FONT, font_size=12.5, color=RGBColor(0xD3, 0xE9, 0xE6), line_spacing=1.25)

    add_text(s1, 0.55, 6.95, 12.2, 0.35,
             "Baseline: N = 100,000  |  E₀ = 20, I₀ = 10  |  R₀ = 2.1  |  Forward Euler, dt = 0.1 day, 300 days",
             font_name=BODY_FONT, font_size=11.5, color=RGBColor(0xA9, 0xCF, 0xCA))
    set_notes(s1,
              "Good afternoon, judges. Our submission tackles Problem P8: Disease Spread and Healthcare Resource Allocation. "
              "Rather than waiting for wards to overflow, we answer three questions using one transparent model: how fast the wave spreads, "
              "when beds run out, and how to share limited beds fairly. These three headline numbers summarize our baseline scenario: "
              "peak demand hits 439 beds on day 111, a 10-day surge build must begin by day 85, and priority allocation cuts weighted shortfall by 40.6% compared with an equal split.")

    # =========================================================================
    # SLIDE 2 — Real-World Evidence
    # =========================================================================
    s2 = prs.slides.add_slide(blank)
    set_slide_bg(s2, WHITE)
    add_title(s2, "Real Outbreaks Prove Timing and Bed Type Decide Survival", "Why this matters")

    cases = [
        ("LOMBARDY, ITALY · 2020", "Forecast Early", CORAL,
         "~720 pre-crisis ICU beds",
         "130 COVID ICU beds opened in 48 hours;\n482 patients needed ICU by 7 March 2020.",
         "Lesson: Waiting for full wards forces reactive expansion under crisis pressure.",
         "Source: Grasselli et al., JAMA 2020"),
        ("CHENNAI, INDIA · 5 MAY 2021", "Match Bed Type to Need", TEAL,
         "347 oxygen beds free",
         "9,636 ordinary beds (3,687 free) vs\n5,264 oxygen beds (only 347 free).",
         "Lesson: Total spare beds mislead when the critical bed type is almost gone.",
         "Source: The Quint, 5 May 2021"),
        ("WUHAN, CHINA · JAN–FEB 2020", "Know the Start Date", AMBER,
         "1,000 beds in ~10 days",
         "Huoshenshan Hospital built rapidly and\nstaffed with 1,400 military medics.",
         "Lesson: Even rapid builds have a lead time — forecast the overload date minus build time.",
         "Source: AP, NBC News"),
    ]
    for idx, (tag, lesson_head, col, big_stat, detail, lesson, src) in enumerate(cases):
        x = 0.55 + idx * 4.18
        add_rect(s2, x, 1.58, 3.88, 4.95, MINT, border_color=BORDER, border_pt=1, rounded=True)
        add_rect(s2, x, 1.58, 3.88, 0.12, col)
        add_text(s2, x + 0.24, 1.88, 3.4, 0.3, tag,
                 font_name=BODY_FONT, font_size=11, color=col, bold=True)
        add_text(s2, x + 0.24, 2.22, 3.4, 0.50, big_stat,
                 font_name=HEAD_FONT, font_size=19.5, color=DEEP_TEAL, bold=True)
        add_text(s2, x + 0.24, 2.90, 3.4, 1.15, detail,
                 font_name=BODY_FONT, font_size=13.2, color=TEXT_DARK, line_spacing=1.28)
        # Lesson box inside card
        add_rect(s2, x + 0.20, 4.25, 3.48, 1.52, WHITE, border_color=BORDER, border_pt=0.75, rounded=True)
        add_text(s2, x + 0.36, 4.40, 3.16, 0.32, lesson_head,
                 font_name=BODY_FONT, font_size=12.5, color=col, bold=True)
        add_text(s2, x + 0.36, 4.74, 3.16, 0.90, lesson,
                 font_name=BODY_FONT, font_size=12.2, color=TEXT_DARK, line_spacing=1.22)
        add_text(s2, x + 0.24, 6.02, 3.4, 0.30, src,
                 font_name=BODY_FONT, font_size=10.5, color=TEXT_MUTED, italic=True)

    add_footer(s2, 2)
    set_notes(s2,
              "Three real outbreaks shaped our entire model design. First, Lombardy in 2020 showed how fast ICU demand overwhelms pre-crisis capacity—130 COVID ICU beds in 48 hours and 482 by 7 March—so we must forecast early. "
              "Second, Chennai on 5 May 2021 had thousands of free ordinary beds but only 347 free oxygen beds, proving bed type matters as much as total bed count. "
              "Third, Wuhan's Huoshenshan Hospital took roughly 10 days to build, which sets the exact lead time in our surge-build trigger date.")

    # =========================================================================
    # SLIDE 3 — Questions + 4-Step Method
    # =========================================================================
    s3 = prs.slides.add_slide(blank)
    set_slide_bg(s3, WHITE)
    add_title(s3, "Three Operational Questions, One Four-Step Method", "Approach")

    questions = [
        ("QUESTION 1", "How fast does the outbreak spread?", "Predict daily infections and total attack rate from a small seed of cases.", DEEP_TEAL),
        ("QUESTION 2", "When do hospital beds run out?", "Compare bed demand to capacity and subtract build lead time to get a trigger date.", CORAL),
        ("QUESTION 3", "How should we share limited beds?", "Divide scarce beds across care zones to minimise harm when demand exceeds supply.", TEAL),
    ]
    for idx, (qtag, qtitle, qbody, col) in enumerate(questions):
        x = 0.55 + idx * 4.18
        add_rect(s3, x, 1.55, 3.88, 1.85, WHITE, border_color=col, border_pt=1.5, rounded=True)
        add_rect(s3, x + 0.22, 1.76, 1.28, 0.28, col, rounded=True)
        add_text(s3, x + 0.22, 1.77, 1.28, 0.26, qtag,
                 font_name=BODY_FONT, font_size=10, color=WHITE, bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_text(s3, x + 0.22, 2.16, 3.44, 0.42, qtitle,
                 font_name=HEAD_FONT, font_size=14.2, color=DEEP_TEAL, bold=True)
        add_text(s3, x + 0.22, 2.66, 3.44, 0.62, qbody,
                 font_name=BODY_FONT, font_size=12.2, color=TEXT_MUTED, line_spacing=1.22)

    add_text(s3, 0.55, 3.82, 12.2, 0.36, "OUR FOUR-STEP METHOD",
             font_name=BODY_FONT, font_size=12, color=TEAL, bold=True)

    steps = [
        ("1", "Model", "SEIR + hospital bed compartment\nForward Euler, dt = 0.1 day", DEEP_TEAL),
        ("2", "Validate", "Mass conservation, final-size\nequation, and RK45 cross-check", TEAL),
        ("3", "Stress-Test", "Bed limit (328), 33% β cut at\ndays 40 / 80 / 100, lead time", AMBER),
        ("4", "Allocate", "Optimal fractional knapsack\nvs equal and proportional splits", CORAL),
    ]
    for idx, (num, stitle, sdesc, col) in enumerate(steps):
        x = 0.55 + idx * 3.12
        add_rect(s3, x, 4.28, 2.86, 2.02, MINT, border_color=BORDER, border_pt=1, rounded=True)
        circ = s3.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x + 0.22), Inches(4.50), Inches(0.56), Inches(0.56))
        circ.fill.solid()
        circ.fill.fore_color.rgb = col
        circ.line.fill.background()
        tf = circ.text_frame
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.alignment = PP_ALIGN.CENTER
        r = p.add_run()
        r.text = num
        r.font.name = HEAD_FONT
        r.font.size = Pt(18)
        r.font.bold = True
        r.font.color.rgb = WHITE
        add_text(s3, x + 0.90, 4.58, 1.8, 0.40, stitle,
                 font_name=HEAD_FONT, font_size=19, color=DEEP_TEAL, bold=True)
        add_text(s3, x + 0.22, 5.25, 2.42, 0.85, sdesc,
                 font_name=BODY_FONT, font_size=12.5, color=TEXT_DARK, line_spacing=1.25)
        if idx < 3:
            arr = s3.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(x + 2.91), Inches(5.16), Inches(0.18), Inches(0.24))
            arr.fill.solid()
            arr.fill.fore_color.rgb = TEAL
            arr.line.fill.background()

    add_footer(s3, 3)
    set_notes(s3,
              "Our workflow connects every piece directly to a decision. We start with three plain questions: how fast the disease spreads, when beds run out, and how to divide scarce beds. "
              "We answer them in four steps: simulate with a transparent SEIR plus hospital model, validate with three independent mathematical checks, stress-test intervention timing against a 328-bed limit, "
              "and optimise bed sharing with a fractional knapsack algorithm.")

    # =========================================================================
    # SLIDE 4 — SEIR in Plain Words + R0
    # =========================================================================
    s4 = prs.slides.add_slide(blank)
    set_slide_bg(s4, WHITE)
    add_title(s4, "Each Person Moves Through Four Stages — Plus Hospital Care", "How the model works")

    # SEIR boxes
    boxes = [
        ("S", "Susceptible", "Can catch the\ndisease", DEEP_TEAL, 0.65),
        ("E", "Exposed", "Infected, not yet\ninfectious (~5.2 d)", AMBER, 3.65),
        ("I", "Infectious", "Can spread it to\nothers (~7.0 d)", CORAL, 6.65),
        ("R", "Recovered", "No longer spreading\nor catching it", TEAL, 9.65),
    ]
    for sym, label, desc, col, x in boxes:
        add_rect(s4, x, 2.05, 2.40, 1.85, MINT, border_color=col, border_pt=2, rounded=True)
        add_rect(s4, x, 2.05, 2.40, 0.52, col)
        add_text(s4, x, 2.09, 2.40, 0.44, f"{sym}  ·  {label}",
                 font_name=HEAD_FONT, font_size=16, color=WHITE, bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_text(s4, x + 0.16, 2.75, 2.08, 0.95, desc,
                 font_name=BODY_FONT, font_size=13.5, color=TEXT_DARK, align=PP_ALIGN.CENTER, line_spacing=1.22)

    # Arrows between S-E-I-R
    arrow_labels = ["βSI / N", "σ · E", "γ · I"]
    for idx, albl in enumerate(arrow_labels):
        ax = 3.12 + idx * 3.00
        arr = s4.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(ax), Inches(2.86), Inches(0.46), Inches(0.28))
        arr.fill.solid()
        arr.fill.fore_color.rgb = DEEP_TEAL
        arr.line.fill.background()
        add_text(s4, ax - 0.14, 2.48, 0.74, 0.30, albl,
                 font_name=BODY_FONT, font_size=10.5, color=DEEP_TEAL, bold=True, align=PP_ALIGN.CENTER)

    # Hospital branch from E->I arrow down to H box
    branch = add_rect(s4, 6.26, 3.16, 0.06, 1.25, CORAL)
    arr_d = s4.shapes.add_shape(MSO_SHAPE.DOWN_ARROW, Inches(6.16), Inches(4.32), Inches(0.26), Inches(0.30))
    arr_d.fill.solid()
    arr_d.fill.fore_color.rgb = CORAL
    arr_d.line.fill.background()
    add_text(s4, 4.95, 3.92, 1.25, 0.42, "4% need a bed\n(0.04 · σ · E)",
             font_name=BODY_FONT, font_size=11.5, color=CORAL, bold=True, align=PP_ALIGN.RIGHT)

    # Hospital box
    add_rect(s4, 4.75, 4.68, 3.10, 1.55, CORAL_SOFT, border_color=CORAL, border_pt=2, rounded=True)
    add_text(s4, 4.95, 4.82, 2.70, 0.40, "H  ·  Hospital Beds",
             font_name=HEAD_FONT, font_size=17, color=CORAL, bold=True, align=PP_ALIGN.CENTER)
    add_text(s4, 4.95, 5.26, 2.70, 0.82, "Occupied beds at any day.\nPatients leave after mean\nstay of 8 days (H / 8).",
             font_name=BODY_FONT, font_size=12.5, color=TEXT_DARK, align=PP_ALIGN.CENTER, line_spacing=1.2)

    # R0 callout box
    add_rect(s4, 8.65, 4.58, 3.45, 1.82, DEEP_TEAL, rounded=True)
    add_text(s4, 8.92, 4.76, 2.95, 0.30, "BASIC REPRODUCTION NUMBER",
             font_name=BODY_FONT, font_size=10.5, color=RGBColor(0x88, 0xD4, 0xCC), bold=True)
    add_text(s4, 8.92, 5.06, 2.95, 0.56, "R₀ = β / γ = 2.1",
             font_name=HEAD_FONT, font_size=26, color=WHITE, bold=True)
    add_text(s4, 8.92, 5.66, 2.95, 0.62, "On average, one sick person infects\n2.1 others in a fresh population.",
             font_name=BODY_FONT, font_size=12, color=RGBColor(0xD3, 0xE9, 0xE6), line_spacing=1.2)

    # Short jargon note on left
    add_rect(s4, 0.65, 4.68, 3.45, 1.55, WHITE, border_color=BORDER, border_pt=1, rounded=True)
    add_text(s4, 0.88, 4.84, 3.0, 0.30, "PLAIN-ENGLISH PARAMETERS",
             font_name=BODY_FONT, font_size=10.5, color=TEAL, bold=True)
    add_text(s4, 0.88, 5.18, 3.0, 0.96,
             "• β = 0.30: daily transmission rate\n• σ = 1/5.2: exit incubation rate\n• γ = 1/7: daily recovery rate",
             font_name=BODY_FONT, font_size=12.5, color=TEXT_DARK, line_spacing=1.35)

    add_footer(s4, 4)
    set_notes(s4,
              "Here is the model in plain words. Everyone starts Susceptible. When infected, they spend an average of 5.2 days Exposed before becoming Infectious for 7 days, then move to Recovered. "
              "Four percent of people moving from Exposed to Infectious need a hospital bed, where they stay 8 days on average. "
              "The single most useful summary number is R0 = beta divided by gamma = 2.1: each infectious person passes the disease to about two others when no one is immune.")

    # =========================================================================
    # SLIDE 5 — Equations + 3 Validation Checks
    # =========================================================================
    s5 = prs.slides.add_slide(blank)
    set_slide_bg(s5, WHITE)
    add_title(s5, "Simple Equations, Verified Three Independent Ways", "Mathematics & validation")

    # Equations box (left)
    add_rect(s5, 0.55, 1.55, 5.85, 3.25, MINT, border_color=DEEP_TEAL, border_pt=1.5, rounded=True)
    add_text(s5, 0.82, 1.72, 5.3, 0.35, "DIFFERENTIAL EQUATIONS (RATE OF CHANGE PER DAY)",
             font_name=BODY_FONT, font_size=11, color=TEAL, bold=True)
    eqs = (
        "dS / dt  =  − β · S · I / N\n"
        "dE / dt  =    β · S · I / N  −  σ · E\n"
        "dI / dt  =    σ · E  −  γ · I\n"
        "dR / dt  =    γ · I\n"
        "dH / dt  =    0.04 · σ · E  −  H / 8"
    )
    add_text(s5, 0.82, 2.18, 5.3, 2.40, eqs,
             font_name="Consolas", font_size=16, color=DEEP_TEAL, bold=True, line_spacing=1.52)

    # Setup box bottom left
    add_rect(s5, 0.55, 4.98, 5.85, 1.60, WHITE, border_color=BORDER, border_pt=1, rounded=True)
    add_text(s5, 0.82, 5.14, 5.3, 0.30, "NUMERICAL SETUP & INITIAL CONDITIONS",
             font_name=BODY_FONT, font_size=11, color=TEAL, bold=True)
    add_text(s5, 0.82, 5.48, 5.3, 0.98,
             "Method: Forward Euler, time step dt = 0.1 day for 300 days (3,000 steps).\n"
             "Start: N = 100,000  |  E₀ = 20  |  I₀ = 10  |  R₀ = 0  |  H₀ = 0.\n"
             "Intervention: multiply β by (1 − effect) starting from the chosen day.",
             font_name=BODY_FONT, font_size=12.5, color=TEXT_DARK, line_spacing=1.32)

    # 3 Validation check cards (right)
    checks = [
        ("CHECK 1  ·  POPULATION CONSERVATION",
         "Max drift: 1.89 × 10⁻¹⁰",
         "Target: < 1 × 10⁻⁹. People are neither created nor lost across all 3,000 time steps (S + E + I + R = 100,000).",
         TEAL),
        ("CHECK 2  ·  FINAL-SIZE EQUATION",
         "Theory 82.2%  vs  Model 82.3%",
         "Solving z = 1 − exp(−R₀·z) analytically for R₀ = 2.1 gives 82.2%. Our simulation leaves S(300) = 17,737 (82.3% infected).",
         DEEP_TEAL),
        ("CHECK 3  ·  INDEPENDENT RK45 SOLVER",
         "RK45 peak 9,695  vs  Euler 9,716",
         "Only 0.22% apart! Confirms dt = 0.1 day Forward Euler is accurate enough for operational planning.",
         CORAL),
    ]
    for idx, (ctag, cbig, cdesc, col) in enumerate(checks):
        y = 1.55 + idx * 1.72
        add_rect(s5, 6.72, y, 6.06, 1.55, WHITE, border_color=BORDER, border_pt=1, rounded=True)
        add_rect(s5, 6.72, y, 0.14, 1.55, col)
        add_text(s5, 7.06, y + 0.18, 4.4, 0.28, ctag,
                 font_name=BODY_FONT, font_size=10.5, color=col, bold=True)
        badge = add_rect(s5, 11.62, y + 0.18, 0.92, 0.30, TEAL, rounded=True)
        add_text(s5, 11.62, y + 0.18, 0.92, 0.30, "PASS",
                 font_name=BODY_FONT, font_size=10, color=WHITE, bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_text(s5, 7.06, y + 0.48, 5.45, 0.40, cbig,
                 font_name=HEAD_FONT, font_size=20, color=DEEP_TEAL, bold=True)
        add_text(s5, 7.06, y + 0.92, 5.45, 0.52, cdesc,
                 font_name=BODY_FONT, font_size=12, color=TEXT_DARK, line_spacing=1.2)

    add_footer(s5, 5)
    set_notes(s5,
              "Every forecast should earn trust before anyone acts on it. We implemented Forward Euler at dt = 0.1 day and ran three independent checks. "
              "First, total population stays conserved to within 1.89 times 10 to the minus 10. Second, the analytical final-size equation gives 82.2%, matching our simulated 82.3%. "
              "Third, a higher-order RK45 solver peaks at 9,695 infectious people versus 9,716 with Euler—just 0.22% apart.")

    # =========================================================================
    # SLIDE 6 — Results Chart (Quiet Start, Sudden Surge)
    # =========================================================================
    s6 = prs.slides.add_slide(blank)
    set_slide_bg(s6, WHITE)
    add_title(s6, "A Quiet 60-Day Start Hides a Sudden Wave at Day 110", "Baseline outbreak results")

    # Sample every 5 days for crisp native line chart
    idxs = list(range(0, len(daily["t"]), 5))
    cd6 = CategoryChartData()
    cd6.categories = [str(int(daily["t"][i])) for i in idxs]
    cd6.add_series("Infectious (I)", [daily["I"][i] for i in idxs])
    cd6.add_series("Exposed (E)", [daily["E"][i] for i in idxs])

    ch6 = s6.shapes.add_chart(
        XL_CHART_TYPE.LINE, Inches(0.55), Inches(1.48), Inches(8.35), Inches(5.15), cd6
    ).chart
    ch6.has_title = True
    ch6.chart_title.text_frame.text = "Active Infections Over 300 Days (Population = 100,000)"
    ch6.chart_title.text_frame.paragraphs[0].font.size = Pt(13)
    ch6.chart_title.text_frame.paragraphs[0].font.name = BODY_FONT
    ch6.chart_title.text_frame.paragraphs[0].font.color.rgb = DEEP_TEAL
    ch6.has_legend = True
    ch6.legend.position = XL_LEGEND_POSITION.BOTTOM
    ch6.legend.include_in_layout = False
    ch6.legend.font.size = Pt(11.5)
    ch6.legend.font.name = BODY_FONT

    style_line_series(ch6.series[0], TEAL, 2.8)
    style_line_series(ch6.series[1], AMBER, 2.2)

    va6 = ch6.value_axis
    va6.minimum_scale = 0
    va6.maximum_scale = 11000
    va6.major_unit = 2000
    va6.tick_labels.font.size = Pt(10.5)
    va6.tick_labels.font.name = BODY_FONT
    va6.has_major_gridlines = True
    ca6 = ch6.category_axis
    ca6.tick_labels.font.size = Pt(9.5)
    ca6.tick_labels.font.name = BODY_FONT
    ca6.tick_label_spacing = 6

    # Right summary stack
    s6_cards = [
        ("9,716", "Peak infectious people\n(Day 110)", TEAL),
        ("82.3%", "Total attack rate\n(17,737 remain susceptible)", DEEP_TEAL),
        ("439 beds", "Peak hospital demand\n(Day 111 — 1 day after peak I)", CORAL),
    ]
    for idx, (val, lbl, col) in enumerate(s6_cards):
        y = 1.55 + idx * 1.24
        add_rect(s6, 9.20, y, 3.58, 1.08, MINT, border_color=BORDER, border_pt=1, rounded=True)
        add_rect(s6, 9.20, y, 0.12, 1.08, col)
        add_text(s6, 9.50, y + 0.12, 3.1, 0.44, val,
                 font_name=HEAD_FONT, font_size=24, color=col, bold=True)
        add_text(s6, 9.50, y + 0.56, 3.1, 0.44, lbl,
                 font_name=BODY_FONT, font_size=12, color=TEXT_DARK, line_spacing=1.15)

    add_rect(s6, 9.20, 5.30, 3.58, 1.26, AMBER_SOFT, border_color=AMBER, border_pt=1.2, rounded=True)
    add_text(s6, 9.42, 5.44, 3.15, 0.28, "KEY INSIGHT",
             font_name=BODY_FONT, font_size=10.5, color=RGBColor(0x9E, 0x6F, 0x00), bold=True)
    add_text(s6, 9.42, 5.74, 3.15, 0.72,
             "Through day 60, cases still look small. Then exponential growth takes over and peaks 50 days later.",
             font_name=BODY_FONT, font_size=12, color=TEXT_DARK, line_spacing=1.2)

    add_footer(s6, 6)
    set_notes(s6,
              "Look at the shape of the epidemic curve. For the first two months, infectious cases look almost flat—easy for a busy hospital to dismiss. "
              "Then the wave rockets up, peaking at 9,716 infectious people on day 110. Hospital beds peak one day later at 439. "
              "By day 300, 82.3% of the population has been infected, leaving only 17,737 susceptible.")

    # =========================================================================
    # SLIDE 7 — Beds vs Limit + What-If Lines
    # =========================================================================
    s7 = prs.slides.add_slide(blank)
    set_slide_bg(s7, WHITE)
    add_title(s7, "Early Action Prevents Overload; Waiting Until Day 100 Fails", "Capacity & intervention timing")

    cd7 = CategoryChartData()
    cd7.categories = [str(int(daily["t"][i])) for i in idxs]
    cd7.add_series("Baseline (no action)", [daily["H"][i] for i in idxs])
    cd7.add_series("Limit (328 beds)", [328 for _ in idxs])
    cd7.add_series("33% cut, day 40", [daily["H_d40"][i] for i in idxs])
    cd7.add_series("33% cut, day 80", [daily["H_d80"][i] for i in idxs])
    cd7.add_series("33% cut, day 100", [daily["H_d100"][i] for i in idxs])

    ch7 = s7.shapes.add_chart(
        XL_CHART_TYPE.LINE, Inches(0.55), Inches(1.48), Inches(8.15), Inches(5.15), cd7
    ).chart
    ch7.has_title = True
    ch7.chart_title.text_frame.text = "Hospital Beds Needed vs 328-Bed Limit"
    ch7.chart_title.text_frame.paragraphs[0].font.size = Pt(13)
    ch7.chart_title.text_frame.paragraphs[0].font.name = BODY_FONT
    ch7.chart_title.text_frame.paragraphs[0].font.color.rgb = DEEP_TEAL
    ch7.has_legend = True
    ch7.legend.position = XL_LEGEND_POSITION.BOTTOM
    ch7.legend.include_in_layout = False
    ch7.legend.font.size = Pt(10.5)
    ch7.legend.font.name = BODY_FONT

    style_line_series(ch7.series[0], DEEP_TEAL, 2.6)
    style_line_series(ch7.series[1], CORAL, 2.0, dashed=True)
    style_line_series(ch7.series[2], TEAL, 2.1)
    style_line_series(ch7.series[3], AMBER, 2.1)
    style_line_series(ch7.series[4], RGBColor(0x9E, 0x36, 0x22), 2.1, dashed=True)

    va7 = ch7.value_axis
    va7.minimum_scale = 0
    va7.maximum_scale = 500
    va7.major_unit = 100
    va7.tick_labels.font.size = Pt(10.5)
    va7.has_major_gridlines = True
    ca7 = ch7.category_axis
    ca7.tick_labels.font.size = Pt(9.5)
    ca7.tick_label_spacing = 6

    # Right summary table
    add_text(s7, 8.95, 1.55, 3.85, 0.30, "SCENARIO COMPARISON (328-BED LIMIT)",
             font_name=BODY_FONT, font_size=11, color=TEAL, bold=True)

    tbl_shape = s7.shapes.add_table(5, 3, Inches(8.95), Inches(1.92), Inches(3.83), Inches(2.55))
    tbl = tbl_shape.table
    tbl.columns[0].width = Inches(1.55)
    tbl.columns[1].width = Inches(1.08)
    tbl.columns[2].width = Inches(1.20)
    headers = ["Scenario", "Peak Beds", "Over Limit"]
    rows_data = [
        ["No action", "439", "33 days"],
        ["33% cut, d40", "128", "0 days"],
        ["33% cut, d80", "227", "0 days"],
        ["33% cut, d100", "398", "20 days"],
    ]
    for c_idx, htxt in enumerate(headers):
        cell = tbl.cell(0, c_idx)
        cell.fill.solid()
        cell.fill.fore_color.rgb = DEEP_TEAL
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = cell.text_frame.paragraphs[0]
        p.alignment = PP_ALIGN.LEFT if c_idx == 0 else PP_ALIGN.RIGHT
        r = p.add_run()
        r.text = htxt
        r.font.name = BODY_FONT
        r.font.size = Pt(11.5)
        r.font.bold = True
        r.font.color.rgb = WHITE

    for r_idx, rdata in enumerate(rows_data, start=1):
        bg_c = MINT if r_idx % 2 == 1 else WHITE
        for c_idx, val in enumerate(rdata):
            cell = tbl.cell(r_idx, c_idx)
            cell.fill.solid()
            cell.fill.fore_color.rgb = bg_c
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = cell.text_frame.paragraphs[0]
            p.alignment = PP_ALIGN.LEFT if c_idx == 0 else PP_ALIGN.RIGHT
            r = p.add_run()
            r.text = val
            r.font.name = BODY_FONT
            r.font.size = Pt(12)
            r.font.bold = (c_idx == 2 and val != "0 days")
            r.font.color.rgb = CORAL if (c_idx == 2 and val != "0 days") else (TEAL if (c_idx == 2 and val == "0 days") else TEXT_DARK)

    # Surge build callout card
    add_rect(s7, 8.95, 4.72, 3.83, 1.80, CORAL_SOFT, border_color=CORAL, border_pt=1.5, rounded=True)
    add_text(s7, 9.18, 4.88, 3.38, 0.28, "OPERATIONAL TRIGGER DATE",
             font_name=BODY_FONT, font_size=10.5, color=CORAL, bold=True)
    add_text(s7, 9.18, 5.18, 3.38, 0.44, "Start opening beds: Day 85",
             font_name=HEAD_FONT, font_size=19, color=DEEP_TEAL, bold=True)
    add_text(s7, 9.18, 5.68, 3.38, 0.72,
             "Baseline crosses 328 beds on day 95 (until day 128). Minus a 10-day surge build (Wuhan benchmark), Day 85 is the latest start.",
             font_name=BODY_FONT, font_size=11.8, color=TEXT_DARK, line_spacing=1.2)

    add_footer(s7, 7)
    set_notes(s7,
              "Same 33% reduction in transmission, three completely different outcomes depending on timing. "
              "Act on day 40 and peak beds drop to 128. Act on day 80 and beds peak at 227—still safely under the 328 limit. "
              "Wait until day 100 and the hospital still hits 398 beds with 20 days of overload. With no intervention, demand crosses 328 on day 95; subtracting a 10-day build time gives Day 85 as the latest start.")

    # =========================================================================
    # SLIDE 8 — Allocation Maths + Comparison Chart + Chennai Tie-In
    # =========================================================================
    s8 = prs.slides.add_slide(blank)
    set_slide_bg(s8, WHITE)
    add_title(s8, "Priority Allocation Cuts Weighted Shortfall by 40.6%", "Optimal bed sharing")

    # Left top: Optimisation formulation
    add_rect(s8, 0.55, 1.50, 6.25, 1.65, MINT, border_color=DEEP_TEAL, border_pt=1.2, rounded=True)
    add_text(s8, 0.80, 1.64, 5.8, 0.28, "OPTIMISATION PROBLEM (FRACTIONAL KNAPSACK)",
             font_name=BODY_FONT, font_size=10.5, color=TEAL, bold=True)
    add_text(s8, 0.80, 1.96, 5.8, 0.42, "minimise  Σ  wᵣ · max(Dᵣ − xᵣ, 0)",
             font_name="Consolas", font_size=16, color=DEEP_TEAL, bold=True)
    add_text(s8, 0.80, 2.40, 5.8, 0.62,
             "subject to  Σ xᵣ ≤ 328  and  0 ≤ xᵣ ≤ Dᵣ\nGreedy rule: fill highest-weight zones first — provably optimal.",
             font_name=BODY_FONT, font_size=12, color=TEXT_DARK, line_spacing=1.25)

    # Left bottom: Illustrative zones table
    add_text(s8, 0.55, 3.30, 6.2, 0.28, "ILLUSTRATIVE ZONES AT PEAK DEMAND (439 BEDS)",
             font_name=BODY_FONT, font_size=10.5, color=TEAL, bold=True)
    zt_shape = s8.shapes.add_table(5, 5, Inches(0.55), Inches(3.62), Inches(6.25), Inches(2.22))
    zt = zt_shape.table
    widths = [1.85, 0.88, 0.82, 1.15, 1.55]
    for ci, w in enumerate(widths):
        zt.columns[ci].width = Inches(w)
    zheaders = ["Zone", "Share", "Weight", "Demand", "Priority Beds"]
    for ci, htxt in enumerate(zheaders):
        c = zt.cell(0, ci)
        c.fill.solid()
        c.fill.fore_color.rgb = DEEP_TEAL
        c.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = c.text_frame.paragraphs[0]
        p.alignment = PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.RIGHT
        r = p.add_run()
        r.text = htxt
        r.font.name = BODY_FONT
        r.font.size = Pt(11.5)
        r.font.bold = True
        r.font.color.rgb = WHITE

    for ri, zname in enumerate(alloc["zones"], start=1):
        bg_c = MINT if ri % 2 == 1 else WHITE
        vals = [
            zname,
            f"{int(round(alloc['shares'][ri-1]*100))}%",
            f"w = {alloc['weights'][ri-1]}",
            f"{alloc['demands'][ri-1]:.1f}",
            f"{alloc['greedy']['alloc'][ri-1]:.1f}",
        ]
        for ci, val in enumerate(vals):
            c = zt.cell(ri, ci)
            c.fill.solid()
            c.fill.fore_color.rgb = bg_c
            c.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = c.text_frame.paragraphs[0]
            p.alignment = PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.RIGHT
            r = p.add_run()
            r.text = val
            r.font.name = BODY_FONT
            r.font.size = Pt(12)
            r.font.bold = (ci == 4)
            r.font.color.rgb = TEAL if ci == 4 else TEXT_DARK

    # Right: Native column chart comparing weighted shortfall
    cd8 = CategoryChartData()
    cd8.categories = ["Priority\n(Greedy)", "Equal\nSplit", "Proportional\nSplit"]
    cd8.add_series("Weighted Shortfall", [111, 186, 252])
    ch8 = s8.shapes.add_chart(
        XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(7.10), Inches(1.48), Inches(5.68), Inches(4.36), cd8
    ).chart
    ch8.has_title = True
    ch8.chart_title.text_frame.text = "Weighted Unmet Demand (Lower is Better)"
    ch8.chart_title.text_frame.paragraphs[0].font.size = Pt(13)
    ch8.chart_title.text_frame.paragraphs[0].font.name = BODY_FONT
    ch8.chart_title.text_frame.paragraphs[0].font.color.rgb = DEEP_TEAL
    ch8.has_legend = False

    plot8 = ch8.plots[0]
    plot8.has_data_labels = True
    plot8.data_labels.position = XL_LABEL_POSITION.OUTSIDE_END
    plot8.data_labels.font.size = Pt(14)
    plot8.data_labels.font.bold = True
    plot8.data_labels.font.color.rgb = DEEP_TEAL

    bar_colors = [TEAL, AMBER, CORAL]
    for idx, pt_obj in enumerate(ch8.series[0].points):
        pt_obj.format.fill.solid()
        pt_obj.format.fill.fore_color.rgb = bar_colors[idx]

    va8 = ch8.value_axis
    va8.minimum_scale = 0
    va8.maximum_scale = 300
    va8.major_unit = 50
    va8.tick_labels.font.size = Pt(11)
    ch8.category_axis.tick_labels.font.size = Pt(12)
    ch8.category_axis.tick_labels.font.bold = True

    # Bottom Chennai tie-in bar
    add_rect(s8, 0.55, 6.02, 12.23, 0.80, CORAL_SOFT, border_color=CORAL, border_pt=1.2, rounded=True)
    add_text(s8, 0.80, 6.14, 11.75, 0.56,
             "Chennai tie-in (5 May 2021):  With 3,687 free ordinary beds but only 347 free oxygen beds, equal sharing treats every bed as interchangeable. "
             "Priority weights protect critical ICU and oxygen capacity first. (Zone shares and weights above are illustrative and editable in the prototype.)",
             font_name=BODY_FONT, font_size=12, color=TEXT_DARK, line_spacing=1.22, valign=MSO_ANCHOR.MIDDLE)

    add_footer(s8, 8)
    set_notes(s8,
              "When beds run short, how we split them decides who receives critical care. Our optimisation minimises weighted unmet demand across four illustrative zones. "
              "Because beds can be assigned continuously, greedy allocation by highest clinical weight is mathematically optimal—a fractional knapsack problem. "
              "It achieves a weighted shortfall of 111 versus 186 for equal split (40.6% lower) and 252 for proportional split. This mirrors Chennai in May 2021: ordinary beds cannot substitute for scarce critical care.")

    # =========================================================================
    # SLIDE 9 — Prototype Screenshot + What It Does
    # =========================================================================
    s9 = prs.slides.add_slide(blank)
    set_slide_bg(s9, WHITE)
    add_title(s9, "An Offline Planner Turns the Model Into Instant Decisions", "Working prototype")

    shot_path = Path("prototype_dashboard.png")
    if shot_path.exists():
        # Frame fitted cleanly above footer
        add_rect(s9, 0.55, 1.50, 8.35, 5.15, MINT, border_color=BORDER, border_pt=1.2, rounded=False)
        pic_h = 5.01
        pic_w = pic_h * (1400.0 / 1080.0)
        pic_x = 0.55 + (8.35 - pic_w) / 2.0
        s9.shapes.add_picture(str(shot_path), Inches(pic_x), Inches(1.57), height=Inches(pic_h))
    else:
        add_rect(s9, 0.55, 1.50, 8.35, 5.15, MINT, border_color=BORDER, border_pt=1.2, rounded=True)
        add_text(s9, 0.75, 3.80, 7.95, 0.6, "Prototype screenshot placeholder", font_size=16, align=PP_ALIGN.CENTER)

    features = [
        ("10 Live Sliders", "Population, β, incubation, infectious period, % bed need, stay length, bed limit, action & build time.", TEAL),
        ("Exact Trigger Banner", "Turns red or green automatically with the exact 'start opening beds by day X' date.", CORAL),
        ("Interactive Charts", "Infections and Beds-vs-Limit with overload shading, no-action baseline & tooltips.", DEEP_TEAL),
        ("Editable Zone Weights", "Adjust weights live and instantly compare priority vs equal vs proportional shortfall.", AMBER),
    ]
    for idx, (ftitle, fdesc, col) in enumerate(features):
        y = 1.50 + idx * 1.14
        add_rect(s9, 9.15, y, 3.63, 1.00, MINT, border_color=BORDER, border_pt=0.8, rounded=True)
        add_rect(s9, 9.15, y, 0.11, 1.00, col)
        add_text(s9, 9.40, y + 0.09, 3.25, 0.27, ftitle,
                 font_name=HEAD_FONT, font_size=14, color=DEEP_TEAL, bold=True)
        add_text(s9, 9.40, y + 0.37, 3.25, 0.56, fdesc,
                 font_name=BODY_FONT, font_size=11.0, color=TEXT_DARK, line_spacing=1.15)

    add_rect(s9, 9.15, 6.08, 3.63, 0.56, DEEP_TEAL, rounded=True)
    add_text(s9, 9.25, 6.08, 3.43, 0.56,
             "Single HTML file  ·  Zero libraries  ·  Offline\nLight & dark mode  ·  Mobile responsive",
             font_name=BODY_FONT, font_size=10.8, color=WHITE, bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    add_footer(s9, 9)
    set_notes(s9,
              "This is our live prototype: one self-contained HTML file that runs the exact same Forward Euler equations at dt = 0.1 day with zero external libraries. "
              "It works completely offline in light or dark mode and on mobile screens. Judges can click any scenario preset, drag any slider, or edit zone weights and watch the banner date and charts update instantly.")

    # =========================================================================
    # SLIDE 10 — Feasibility, Viability, Impact, Roadmap, Limits, References
    # =========================================================================
    s10 = prs.slides.add_slide(blank)
    set_slide_bg(s10, WHITE)
    add_title(s10, "Ready Today, Honest About Limits, Built to Scale", "Impact & roadmap")

    quads = [
        (0.55, 1.48, "FEASIBILITY & VIABILITY", TEAL,
         "• Runs offline in any browser — no server or license cost.\n"
         "• Needs only routine counts: cases, length of stay, beds.\n"
         "• Same verified equations power deck and live planner."),
        (6.80, 1.48, "EXPECTED IMPACT", DEEP_TEAL,
         "• Turns a 111-bed surprise into a clear Day 85 trigger.\n"
         "• Early 33% β cut saves 212–311 peak beds.\n"
         "• Priority allocation cuts weighted shortfall by 40.6%."),
        (0.55, 3.74, "THREE-PHASE ROADMAP", AMBER,
         "• Phase 1 (Now): District tabletop tool with manual sliders.\n"
         "• Phase 2 (3–6 mo): CSV/hospital feed + multi-zone demand.\n"
         "• Phase 3 (6–12 mo): Stochastic uncertainty & staff/oxygen."),
        (6.80, 3.74, "HONEST LIMITS", CORAL,
         "• Assumes uniform mixing and fixed disease parameters.\n"
         "• Zone shares and weights are illustrative placeholders.\n"
         "• Tracks beds only — not staffing, vents, or oxygen supply."),
    ]
    for x, y, title, col, body in quads:
        add_rect(s10, x, y, 5.98, 2.04, MINT, border_color=BORDER, border_pt=1, rounded=True)
        add_rect(s10, x, y, 5.98, 0.10, col)
        add_text(s10, x + 0.24, y + 0.22, 5.5, 0.30, title,
                 font_name=BODY_FONT, font_size=11.5, color=col, bold=True)
        add_text(s10, x + 0.24, y + 0.60, 5.5, 1.28, body,
                 font_name=BODY_FONT, font_size=13, color=TEXT_DARK, line_spacing=1.35)

    # References box
    add_rect(s10, 0.55, 5.98, 12.23, 0.86, WHITE, border_color=BORDER, border_pt=1, rounded=True)
    add_text(s10, 0.80, 6.08, 1.5, 0.25, "REFERENCES",
             font_name=BODY_FONT, font_size=10, color=TEAL, bold=True)
    add_text(s10, 0.80, 6.32, 11.75, 0.44,
             "[1] Grasselli G, Pesenti A, Cecconi M. Critical Care Utilization for the COVID-19 Outbreak in Lombardy, Italy. JAMA (2020).   "
             "[2] The Quint, 5 May 2021 — Chennai bed availability (ordinary vs oxygen beds).   "
             "[3] AP / NBC News — Huoshenshan Hospital, Wuhan (Jan–Feb 2020): 1,000 beds in ~10 days, 1,400 military medics.",
             font_name=BODY_FONT, font_size=10.5, color=TEXT_MUTED, line_spacing=1.18)

    add_footer(s10, 10)
    set_notes(s10,
              "To close: this solution is deployable today because it needs zero infrastructure and uses simple, auditable data. "
              "Its impact is concrete—turning a surprise shortage into a clear build date and cutting weighted shortfall by 40.6%. "
              "We are equally transparent about what it does not yet model: non-uniform mixing, changing variants, staffing, and oxygen logistics—all clear next steps on our roadmap. Thank you, and we welcome your questions.")

    out_file = Path("Problem_P8_Disease_Spread_and_Beds.pptx")
    prs.save(str(out_file))
    print(f"Saved {out_file.resolve()} ({len(prs.slides)} slides)")


if __name__ == "__main__":
    main()

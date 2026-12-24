"""Build the editable PowerPoint deck."""

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches, Pt

from .content import (
    bench,
    data,
    headers,
    leader,
    method,
    models,
    out,
    profile,
    rows,
    sample,
    student,
    why,
)


def slides():
    deck = Presentation()
    deck.slide_width = Inches(13.333)
    deck.slide_height = Inches(7.5)
    ink, paper, lime, lilac, red = "181623", "FFF9EB", "D6FF43", "BFA7FF", "FF705E"
    rgb = RGBColor.from_string

    def box(x, y, w, h, text, size=20, bg=None, bold=False):
        if bg:
            shape = slide.shapes.add_shape(
                MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h)
            )
            shape.fill.solid()
            shape.fill.fore_color.rgb = rgb(bg)
            shape.line.color.rgb = rgb(ink)
            shape.line.width = Pt(2)
        else:
            shape = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
        frame = shape.text_frame
        frame.word_wrap = True
        frame.auto_size = None
        frame.margin_left = Inches(0.15)
        frame.text = text
        for par in frame.paragraphs:
            par.font.name = "Arial"
            par.font.size = Pt(size)
            par.font.bold = bold
            par.font.color.rgb = rgb(ink)

    def start(title):
        nonlocal slide
        slide = deck.slides.add_slide(deck.slide_layouts[6])
        fill = slide.background.fill
        fill.solid()
        fill.fore_color.rgb = rgb(paper)
        box(
            0.55,
            0.35,
            12.2,
            0.48,
            f"ANIRANK     /     AID 411     +     FALL 2026                                        {len(deck.slides):02}    /    08",
            15,
            lilac,
            True,
        )
        box(0.52, 1, 12.3, 1, title, 38, None, True)
        box(0.55, 6.92, 12, 0.42, student, 13, None, True)

    slide = None
    start("AniRank")
    box(0.7, 2.1, 11.9, 2.2, "Which ten anime should a fan try next?", 40, lime, True)
    box(
        0.7,
        4.7,
        11.9,
        1.4,
        "Can a personal model beat popularity? Hide known likes, generate recommendations and check where those likes rank.",
        24,
    )
    start("From ratings to preferences")
    for i, (key, label) in enumerate(
        [("raw", "interactions"), ("titles", "titles"), ("users", "rated profiles")]
    ):
        box(
            0.65 + 4.05 * i,
            2.2,
            3.85,
            1.4,
            f"{profile[key]:,}\n{label}",
            24,
            [red, lime, lilac][i],
            True,
        )
    box(
        0.65,
        4,
        12,
        1.8,
        f"Join rating.csv to anime.csv by anime ID. Treat −1 as unrated, keep scores 1–10 and average duplicate pairs. The result is {profile['clean']:,} pairs. Use genres to represent content.",
        22,
    )
    box(
        0.65,
        6,
        12,
        0.6,
        "Cooper Union  /  Kaggle  /  Anime Recommendations Database",
        16,
        lilac,
        True,
    )
    start("Spark training in training.ipynb")
    for i, line in enumerate(
        [
            "Typed CSV  →  Spark DataFrames  →  Parquet",
            "Shared split  →  Four models  →  Ranked candidates",
            "Top tens + metrics  →  results.json  →  Streamlit + React",
        ]
    ):
        box(0.65, 2 + i, 12, 0.83, line, 22, [lilac, lime, red][i], True)
    box(0.65, 5.2, 12, 1.3, method, 19)
    start("Four ways to rank a title")
    for i, (m, desc) in enumerate(models.items()):
        x, y = 0.65 + (i % 2) * 6.1, 2 + (i // 2) * 2.37
        box(x, y, 5.85, 0.52, m, 17, [lime, lilac, red, lime][i], True)
        box(x, y + 0.55, 5.85, 1.75, desc, 17)
    start("What counts as a hit?")
    box(0.65, 2, 12, 1.95, sample, 20, lilac)
    box(
        0.65,
        4.15,
        12,
        1.25,
        "A hit is a held-out rating of at least 8 in the top ten. Precision divides hits by ten. Recall divides by all held-out likes.",
        21,
    )
    box(
        0.65,
        5.6,
        12,
        0.95,
        "NDCG rewards early hits. Only ALS predicts rating values.",
        20,
        lime,
        True,
    )
    start("Results on the shared pool")
    for i, row in enumerate([headers] + rows):
        for j, value in enumerate(row):
            box(
                0.65 + 2 * j,
                2 + 0.58 * i,
                2,
                0.58,
                value,
                16,
                lilac if i == 0 else lime if row[0] == leader else "FFFFFF",
                True,
            )
    box(0.65, 5.1, 12, 1.65, why, 18)
    start("Performance on a local machine")
    box(
        0.65,
        2,
        12,
        0.9,
        f"{data['seconds']} seconds  /  startup through evaluation",
        25,
        lime,
        True,
    )
    for i, r in enumerate(data["benchmark"]):
        box(
            0.65 + 4 * i,
            3.2,
            3.85,
            1.36,
            f"{r['rows']:,} pairs\n{r['seconds']} seconds",
            21,
            lilac,
            True,
        )
    box(0.65, 4.9, 12, 1.65, bench, 19)
    start("Explore the live dashboard")
    slide.shapes.add_picture(
        str(out / "dashboard-1240.png"), Inches(0.7), Inches(1.96), height=Inches(4.83)
    )
    box(
        6.7,
        2,
        5.93,
        1.8,
        "Pick a fan profile and change the model. Look for titles that move into the top ten.",
        21,
        lime,
        True,
    )
    box(
        6.7,
        4.05,
        5.93,
        2.55,
        "Open Model lab to compare results.\n\nNext test — use popularity-matched distractors to see whether the ranking changes.",
        19,
    )
    deck.save(out / "presentation.pptx")
    assert len(Presentation(out / "presentation.pptx").slides) == 8

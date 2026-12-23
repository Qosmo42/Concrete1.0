"""Build the Review-1 presentation and approval documents from one editable CONFIG."""

from __future__ import annotations

from pathlib import Path
import re
import sys

import markdown
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Inches, Pt
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]

# Edit only this block when student/guide details or verified papers change.
CONFIG = {
    "college": {
        "name": "NRI INSTITUTE OF TECHNOLOGY (AUTONOMOUS)",
        "approval": "Approved by AICTE, New Delhi; Permanently Affiliated to JNTUK, Kakinada",
        "accreditation": 'Accredited by NAAC with "A" Grade, Accredited by NBA (CSE, ECE, EEE, IT & MECH)',
        "iso": "An ISO 9001:2015 Certified Institution",
        "address": "Pothavarappadu (V), Agiripalli (M), Eluru District, A.P., Pin: 521 212",
        "department": "Department of Information Technology",
        "circular": "Circular/IT/Project-01",
        "circular_date": "19-12-2026",
        "review_date": "24-12-2026",
    },
    "project_title": (
        "DataGuard AI: A Serverless, S3-Only Data Quality Monitoring, "
        "Cleaning, and Anomaly Detection Platform"
    ),
    "year_branch": "IV Year B.Tech — IT",
    "section": "[SECTION]",
    "batch_no": "[BATCH NO.]",
    "team_members": [
        {"name": "[STUDENT NAME 1]", "roll_no": "[ROLL NO. 1]"},
        {"name": "[STUDENT NAME 2]", "roll_no": "[ROLL NO. 2]"},
        {"name": "[STUDENT NAME 3]", "roll_no": "[ROLL NO. 3]"},
        {"name": "[STUDENT NAME 4]", "roll_no": "[ROLL NO. 4]"},
    ],
    "guide": {"name": "[GUIDE NAME]", "designation": "[DESIGNATION]"},
    "review_officials": {
        "coordinator_1": "[COORDINATOR NAME]",
        "coordinator_2": "[COORDINATOR NAME]",
        "hod": "[HOD NAME]",
    },
    "base_paper": {
        "title": "Automating Large-Scale Data Quality Verification",
        "authors": (
            "Sebastian Schelter, Dustin Lange, Philipp Schmidt, Meltem Celikel, "
            "Felix Biessmann, and Andreas Grafberger"
        ),
        "venue": "Proceedings of the VLDB Endowment (PVLDB), Vol. 11, No. 12, pp. 1781–1794",
        "year": "2018",
        "doi_url": (
            "https://doi.org/10.14778/3229863.3229867 "
            "(PDF: https://www.vldb.org/pvldb/vol11/p1781-schelter.pdf)"
        ),
        "problem": (
            "Manual, error-prone verification of data quality across large processing pipelines "
            "where missing or incorrect records compromise downstream decisions."
        ),
        "method": (
            "Declarative constraint verification over dataset metrics (size, uniqueness, "
            "distinctness, data types, value ranges, predicate compliance, min, max, mean, "
            "standard deviation, histogram, entropy)."
        ),
        "core_idea": (
            "Incremental state-plus-delta metric computation "
            "S(t) = f(ΔD(t), S(t-1)) with structured pass/fail reporting."
        ),
        "strengths": (
            "Automates repeatable constraint checks, exposes which constraint failed and the "
            "value causing failure, and avoids full recomputation via incremental metric updates "
            "on append-only data."
        ),
        "limitations": (
            "Focuses on verification metrics and batch/incremental computation rather than "
            "providing a browser-based zero-database serverless app, interactive draft Rule "
            "Preview without saving, row-level clean/quarantined CSV splitting with failure "
            "reasons, or per-dataset SES threshold alerting."
        ),
        "relevance": (
            "Directly inspires DataGuard AI's declarative rule-check design, summary metrics, "
            "pass/fail reporting, and dataset-level validation workflow while extending it into "
            "a self-contained S3-only AWS serverless web platform."
        ),
    },
    "literature_survey": [
        {
            "title": "Data Validation for Machine Learning",
            "authors": "Eric Breck, Neoklis Polyzotis, Sudip Roy, Steven Whang, and Martin Zinkevich",
            "year": "2019",
            "venue": "Proceedings of Machine Learning and Systems (MLSys 2019), Vol. 1",
            "doi_url": (
                "https://proceedings.mlsys.org/paper_files/paper/2019/hash/"
                "928f1160e52192e3e0017fb63ab65391-Abstract.html"
            ),
            "method": (
                "Automated data validation system deployed in production ML pipelines to catch "
                "data errors early and support data-centric workflows."
            ),
            "strengths": (
                "Demonstrates tangible production benefits—early error detection, improved "
                "downstream model quality, and reduced debugging effort."
            ),
            "limitations": (
                "Built around ML production pipelines rather than lightweight standalone "
                "tabular uploads with S3-only persistence, draft Rule Preview, and SES threshold alerts."
            ),
        },
        {
            "title": "Profiling Relational Data: A Survey",
            "authors": "Ziawasch Abedjan, Lukasz Golab, and Felix Naumann",
            "year": "2015",
            "venue": "The VLDB Journal, Vol. 24, pp. 557–581",
            "doi_url": "https://doi.org/10.1007/s00778-015-0389-y",
            "method": (
                "Survey and taxonomy of relational data profiling tasks: single-column "
                "statistics (nulls, distinct counts, types, patterns), multi-column analysis, "
                "and dependency detection."
            ),
            "strengths": (
                "Comprehensive foundation for automated metadata extraction and highlights "
                "input, scalability, and interpretability challenges."
            ),
            "limitations": (
                "Survey centered on relational tables; does not provide a multi-format "
                "object-store pipeline (CSV/JSON/JSONL/Parquet/XLSX), clean/quarantine outputs, "
                "or run-alerting workflow."
            ),
        },
        {
            "title": "Methodologies for Data Quality Assessment and Improvement",
            "authors": "Carlo Batini, Cinzia Cappiello, Chiara Francalanci, and Andrea Maurino",
            "year": "2009",
            "venue": "ACM Computing Surveys, Vol. 41, No. 3, pp. 1–52",
            "doi_url": "https://doi.org/10.1145/1541880.1541883",
            "method": (
                "Comparative survey of data quality assessment/improvement methodologies, "
                "quality dimensions (e.g., completeness, accuracy), and weighted scoring "
                "(e.g., Simple Additive Weighting scaling metrics to [0, 1])."
            ),
            "strengths": (
                "Establishes structured, stakeholder-oriented dimension definitions and "
                "weighted score aggregation principles."
            ),
            "limitations": (
                "Conceptual/methodological survey rather than an executable cloud tool with "
                "schema versioning, rule preview, or automated alerting."
            ),
        },
        {
            "title": "How to Detect and Handle Outliers",
            "authors": "Boris Iglewicz and David C. Hoaglin",
            "year": "1993",
            "venue": "ASQC Quality Press (Basic References in Quality Control, Vol. 16, 87 pp.), ISBN 978-0-87389-260-5",
            "doi_url": (
                "https://books.google.com/books/about/Volume_16_How_to_Detect_and_Handle_Outli."
                "html?id=FuuiEAAAQBAJ"
            ),
            "method": (
                "Statistical reference covering outlier labeling, accommodation, and "
                "identification procedures including boxplot rules."
            ),
            "strengths": (
                "Rigorous classical foundation for univariate statistical outlier screening "
                "without heavy ML dependencies."
            ),
            "limitations": (
                "Theory/statistical handbook only; does not address pipeline automation, "
                "multi-rule validation, file chunking, or cloud notifications."
            ),
        },
        {
            "title": "Measuring Data Drift with the Unstable Population Indicator",
            "authors": "Marcel R. Haas and Lisette Sibbald",
            "year": "2024",
            "venue": "Data Science (IOS Press), Vol. 7, No. 1, pp. 1–12",
            "doi_url": "https://doi.org/10.3233/DS-240059",
            "method": (
                "Evaluates discretized KL/Jeffrey's divergence and compares against "
                "Population Stability Index (PSI) for quantifying data drift, introducing "
                "the Unstable Population Indicator (UPI)."
            ),
            "strengths": (
                "Empirically highlights PSI binning flaws (empty bins on continuous data) and "
                "advises against blind universal drift cut-offs."
            ),
            "limitations": (
                "Focuses purely on statistical divergence measurement; justifies treating PSI "
                "flags as 'potential anomalies' rather than confirmed data errors."
            ),
        },
        {
            "title": "Lambada: Interactive Data Analytics on Cold Data Using Serverless Cloud Infrastructure",
            "authors": "Ingo Müller, Renato Marroquín, and Gustavo Alonso",
            "year": "2020",
            "venue": (
                "Proceedings of the 2020 ACM SIGMOD International Conference on Management "
                "of Data (SIGMOD '20), Portland, OR, USA, 16 pp."
            ),
            "doi_url": "https://doi.org/10.1145/3318464.3389758",
            "method": (
                "Serverless cloud data processing framework using AWS Lambda, Amazon S3 "
                "(large data), Amazon SQS (short messages), and Amazon DynamoDB (small metadata/state)."
            ),
            "strengths": (
                "Demonstrates cost- and latency-effective elasticity of FaaS over cold "
                "object-store data with scan and exchange operators."
            ),
            "limitations": (
                "Still relies on DynamoDB for small state/metadata and focuses on ad-hoc "
                "analytical queries rather than data quality validation, schema review, or "
                "alert-driven quarantine exports."
            ),
        },
    ],
}

NAVY = "0F172A"
SLATE = "334155"
BLUE = "0284C7"
TEAL = "0F766E"
WHITE = "FFFFFF"
OFF_WHITE = "F8FAFC"
PALE_BLUE = "EFF6FF"
LINE = "CBD5E1"
MUTED = "64748B"
FONT = "Arial"
SLIDE_W = 13.333333
SLIDE_H = 7.5

SUPPORTING_REFERENCES = [
    (
        'NIST/SEMATECH, "Detection of Outliers," '
        "https://www.itl.nist.gov/div898/handbook/eda/section3/eda35h.htm"
    ),
    (
        'NIST/SEMATECH, "What are outliers in the data?," '
        "https://www.itl.nist.gov/div898/handbook/prc/section1/prc16.htm"
    ),
    (
        'AWS, "Lambda packaging with Python," '
        "https://docs.aws.amazon.com/lambda/latest/dg/python-package.html"
    ),
    (
        'AWS, "Lambda deployment quotas," '
        "https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html"
    ),
    (
        "AWS SDK for pandas, managed layers by region, "
        "https://aws-sdk-pandas.readthedocs.io/en/stable/layers.html"
    ),
    (
        'AWS, "SQS event sources," '
        "https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html"
    ),
    (
        'AWS, "S3 conditional writes," '
        "https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html"
    ),
]


ABSTRACT = (
    "DataGuard AI is a serverless prototype for reviewing tabular data quality without "
    "maintaining an application database server. Its AWS design targets ap-south-1 (Mumbai), "
    "uses private S3 for application persistence, four Python ZIP Lambda functions with SQS, "
    "CloudFormation, GitHub Actions OIDC, and SES for email. It discovers and versions schemas, "
    "offers 25 rule types and a read-only Rule Preview (at most 1 MB and 10,000 rows), and "
    "detects potential anomalies using IQR, Z-score, Modified Z-score/MAD, and historical PSI. "
    "Rule failures determine clean and quarantine CSV exports; anomaly signals remain review "
    "evidence. The interface provides a quality score, comparison of completed runs, and "
    "configurable per-dataset score/quarantine thresholds. Local evidence is limited: in one "
    "synthetic 2,000-row experiment, rules found 120 of 160 labelled errors with no false "
    "positives; the combined screen found all 160 and flagged 46 valid rows (F1 0.857 versus "
    "0.874). The hybrid flags do not automatically define quarantine. A separate local "
    "200,000,000-byte CSV trial (390,624 rows) took 19.589 seconds of serial worker time. "
    "These are local observations, not AWS measurements or general performance guarantees."
)


def verified_rule_count() -> int:
    sys.path.insert(0, str(ROOT / "backend"))
    from shared import rule_engine

    return len(rule_engine.REG)


def rgb(value: str) -> RGBColor:
    return RGBColor.from_string(value)


def add_box(slide, x, y, w, h, fill=WHITE, line=LINE, radius=True):
    kind = MSO_SHAPE.ROUNDED_RECTANGLE if radius else MSO_SHAPE.RECTANGLE
    shape = slide.shapes.add_shape(kind, Inches(x), Inches(y), Inches(w), Inches(h))
    shape.fill.solid()
    shape.fill.fore_color.rgb = rgb(fill)
    shape.line.color.rgb = rgb(line)
    shape.line.width = Pt(0.8)
    return shape


def add_rule(slide, x, y, w, color=LINE, thickness=0.012):
    shape = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(thickness)
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = rgb(color)
    shape.line.fill.background()
    return shape


def add_text(
    slide,
    x,
    y,
    w,
    h,
    text,
    size=14,
    color=SLATE,
    bold=False,
    align=PP_ALIGN.LEFT,
    valign=MSO_ANCHOR.TOP,
    margin=0.02,
    fill=None,
):
    shape = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    if fill:
        shape.fill.solid()
        shape.fill.fore_color.rgb = rgb(fill)
    else:
        shape.fill.background()
    shape.line.fill.background()
    frame = shape.text_frame
    frame.clear()
    frame.word_wrap = True
    frame.auto_size = MSO_AUTO_SIZE.NONE
    frame.vertical_anchor = valign
    frame.margin_left = Inches(margin)
    frame.margin_right = Inches(margin)
    frame.margin_top = Inches(margin)
    frame.margin_bottom = Inches(margin)
    paragraph = frame.paragraphs[0]
    paragraph.alignment = align
    paragraph.line_spacing = 1.03
    run = paragraph.add_run()
    run.text = str(text)
    run.font.name = FONT
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = rgb(color)
    return shape


def add_label_value(slide, x, y, w, label, value, value_h=0.4):
    add_text(slide, x, y, w, 0.22, label.upper(), 9.5, BLUE, True)
    add_text(slide, x, y + 0.22, w, value_h, value, 11.5, SLATE)


def add_bullet(slide, x, y, w, h, text, size=14):
    dot = slide.shapes.add_shape(
        MSO_SHAPE.OVAL, Inches(x), Inches(y + 0.12), Inches(0.105), Inches(0.105)
    )
    dot.fill.solid()
    dot.fill.fore_color.rgb = rgb(BLUE)
    dot.line.fill.background()
    add_text(slide, x + 0.22, y, w - 0.22, h, text, size, SLATE)


def add_header(slide, title, page):
    add_text(slide, 0.62, 0.22, 6.0, 0.22, "NRIIT  |  DEPARTMENT OF INFORMATION TECHNOLOGY", 9.2, BLUE, True)
    add_text(slide, 0.62, 0.58, 12.15, 0.65, title, 23.5, NAVY, True)
    add_rule(slide, 0.62, 1.34, 12.1, BLUE, 0.025)
    add_rule(slide, 0.62, 1.37, 1.05, TEAL, 0.025)
    add_footer(slide, page)


def add_footer(slide, page):
    add_rule(slide, 0.62, 7.02, 12.1, LINE, 0.012)
    add_text(
        slide,
        0.64,
        7.09,
        9.4,
        0.18,
        "Project Review-1  |  Circular/IT/Project-01  |  24-12-2026",
        8.5,
        MUTED,
    )
    add_text(slide, 11.9, 7.08, 0.8, 0.2, f"{page:02d} / 10", 8.5, MUTED, align=PP_ALIGN.RIGHT)


def new_slide(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = rgb(WHITE)
    return slide


def set_cell_border(cell, color=LINE, width=6350):
    tc_pr = cell._tc.get_or_add_tcPr()
    for edge in ("lnL", "lnR", "lnT", "lnB"):
        tag = qn(f"a:{edge}")
        line = tc_pr.find(tag)
        if line is None:
            line = OxmlElement(f"a:{edge}")
            tc_pr.append(line)
        for child in list(line):
            line.remove(child)
        line.set("w", str(width))
        solid = OxmlElement("a:solidFill")
        shade = OxmlElement("a:srgbClr")
        shade.set("val", color)
        solid.append(shade)
        line.append(solid)
        dash = OxmlElement("a:prstDash")
        dash.set("val", "solid")
        line.append(dash)


def format_table_cell(cell, text, size=11.2, color=SLATE, bold=False, fill=WHITE, align=PP_ALIGN.LEFT):
    cell.text = str(text)
    cell.fill.solid()
    cell.fill.fore_color.rgb = rgb(fill)
    cell.margin_left = Inches(0.075)
    cell.margin_right = Inches(0.075)
    cell.margin_top = Inches(0.055)
    cell.margin_bottom = Inches(0.045)
    cell.vertical_anchor = MSO_ANCHOR.MIDDLE
    set_cell_border(cell)
    for paragraph in cell.text_frame.paragraphs:
        paragraph.alignment = align
        paragraph.line_spacing = 1.0
        paragraph.space_after = Pt(0)
        for run in paragraph.runs:
            run.font.name = FONT
            run.font.size = Pt(size)
            run.font.bold = bold
            run.font.color.rgb = rgb(color)


def paper_citation(paper, number):
    return (
        f"[{number}] {paper['authors']}, “{paper['title']},” {paper['venue']}, "
        f"{paper['year']}. DOI/URL: {paper['doi_url']}."
    )


def build_slide_1(prs):
    slide = new_slide(prs)
    college = CONFIG["college"]
    add_text(slide, 0.62, 0.22, 12.0, 0.3, college["name"], 14, NAVY, True)
    details = "\n".join(
        (
            college["approval"],
            college["accreditation"],
            college["iso"],
            college["address"],
            f'{college["department"]}  |  {college["circular"]}  |  '
            f'Circular dated {college["circular_date"]}',
        )
    )
    add_text(slide, 0.64, 0.55, 12.05, 0.98, details, 9.7, SLATE)
    add_rule(slide, 0.62, 1.61, 12.1, BLUE, 0.028)
    add_text(slide, 0.66, 1.83, 12.0, 1.08, CONFIG["project_title"], 25, NAVY, True)
    add_text(
        slide,
        0.67,
        2.93,
        12.0,
        0.32,
        f'Project Review-1  |  Review date: {college["review_date"]}',
        14,
        BLUE,
        True,
    )
    add_text(slide, 0.67, 3.4, 3.0, 0.25, "TEAM MEMBERS", 10, TEAL, True)
    for index, person in enumerate(CONFIG["team_members"]):
        row, col = divmod(index, 2)
        x = 0.67 + col * 6.15
        y = 3.73 + row * 0.47
        add_text(
            slide,
            x,
            y,
            5.85,
            0.36,
            f'{index + 1}. {person["name"]}  —  {person["roll_no"]}',
            11.5,
            SLATE,
        )
    add_box(slide, 0.65, 4.78, 5.92, 1.22, OFF_WHITE, LINE)
    add_text(slide, 0.84, 4.94, 5.55, 0.2, "YEAR / BRANCH / SECTION / BATCH", 9.7, BLUE, True)
    add_text(
        slide,
        0.84,
        5.25,
        5.55,
        0.55,
        f'{CONFIG["year_branch"]}  |  Section: {CONFIG["section"]}  |  '
        f'Batch: {CONFIG["batch_no"]}',
        11.5,
        SLATE,
    )
    add_box(slide, 6.78, 4.78, 5.97, 1.22, OFF_WHITE, LINE)
    add_text(slide, 6.97, 4.94, 5.56, 0.2, "PROJECT GUIDE", 9.7, BLUE, True)
    add_text(
        slide,
        6.97,
        5.25,
        5.56,
        0.55,
        f'{CONFIG["guide"]["name"]}, {CONFIG["guide"]["designation"]}\n'
        "Department of Information Technology",
        11.5,
        SLATE,
    )
    add_text(
        slide,
        0.67,
        6.32,
        12.0,
        0.32,
        f'Date: {college["review_date"]}  |  {college["department"]}',
        12,
        NAVY,
        True,
    )
    add_footer(slide, 1)


def build_slide_2(prs):
    slide = new_slide(prs)
    add_header(slide, "Abstract — Problem Context & Motivation", 2)
    bullets = [
        "Tabular data moves through ingestion, transformation and reporting pipelines; missing, malformed, duplicated or inconsistent values can pass unnoticed.",
        "Silent quality defects can propagate into downstream decisions, creating rework and weakening confidence in reports; manual spot checks do not provide repeatable coverage.",
        "Students and small teams need explainable validation and anomaly review without operating a separate database server.",
        "A useful workflow should preserve the original source, explain rule failures and distinguish policy violations from unusual-but-potentially-valid records.",
    ]
    for i, text in enumerate(bullets):
        add_bullet(slide, 0.84, 1.67 + i * 1.0, 11.65, 0.82, text, 14)
    add_box(slide, 0.83, 5.92, 11.65, 0.72, PALE_BLUE, "BFDBFE")
    add_text(
        slide,
        1.05,
        6.08,
        11.2,
        0.38,
        "Review-1 focus: a serverless, inspectable prototype—not a claim of production deployment or universal accuracy.",
        12.5,
        NAVY,
        True,
    )


def build_slide_3(prs):
    slide = new_slide(prs)
    add_header(slide, "Abstract — Proposed Solution & Objectives", 3)
    bullets = [
        "S3-only application persistence with schema discovery, explicit approval and version history.",
        "The code registry contains 25 rule types; Rule Preview evaluates a draft on an approved source, read-only, up to 1 MB / 10,000 rows.",
        "Potential anomalies use IQR fences, population Z-score, Modified Z-score with MAD, and PSI against prior successful-run bins.",
        "Rule failures determine clean and quarantine CSV exports; anomaly findings are review signals, not automatic quarantine decisions.",
        "A weighted quality score and run-history UI compare summary metrics, rule results, column profiles, schema changes and null-rate deltas.",
        "Per-dataset score / quarantine thresholds produce alert findings and can notify through SES; the deployment target is Mumbai (ap-south-1).",
    ]
    for i, text in enumerate(bullets):
        add_bullet(slide, 0.84, 1.52 + i * 0.84, 11.65, 0.72, text, 13.4)
    add_text(
        slide,
        0.86,
        6.65,
        11.5,
        0.2,
        "One local synthetic evaluation and local file trials are reported separately from cloud performance.",
        10.2,
        MUTED,
    )


def build_slide_4(prs):
    slide = new_slide(prs)
    add_header(slide, "Base Paper — Details & Problem Addressed", 4)
    paper = CONFIG["base_paper"]
    add_box(slide, 0.62, 1.58, 5.85, 4.98, OFF_WHITE, LINE)
    add_box(slide, 6.72, 1.58, 6.0, 4.98, OFF_WHITE, LINE)
    add_text(slide, 0.84, 1.78, 5.4, 0.35, "VERIFIED CITATION", 12, BLUE, True)
    citation = "\n".join(
        (
            f"Title: {paper['title']}",
            f"Authors: {paper['authors']}",
            f"Venue: {paper['venue']}",
            f"Year: {paper['year']}",
            f"DOI / URL: {paper['doi_url']}",
        )
    )
    add_text(slide, 0.84, 2.2, 5.4, 4.12, citation, 10.2, SLATE)
    add_text(slide, 6.96, 1.78, 5.55, 0.35, "PROBLEM, METHOD & CONTRIBUTION", 11.5, BLUE, True)
    summary = "\n\n".join(
        (
            f"Problem: {paper['problem']}",
            f"Method / core idea: {paper['method']} {paper['core_idea']}",
            f"Strengths: {paper['strengths']}",
            f"Limitations: {paper['limitations']}",
            f"Relevance: {paper['relevance']}",
        )
    )
    add_text(slide, 6.96, 2.2, 5.55, 4.12, summary, 9.5, SLATE)
    add_text(
        slide,
        0.85,
        6.67,
        11.7,
        0.22,
        "Citation and summary follow the supplied verified source record.",
        10.5,
        MUTED,
    )


def build_slide_5(prs):
    slide = new_slide(prs)
    add_header(slide, "Base Paper — Methodology, Strengths & Research Gap", 5)
    add_text(
        slide,
        0.68,
        1.48,
        12.0,
        0.32,
        "Constraint verification and incremental metric reporting motivate a broader, integrated workflow.",
        12.5,
        MUTED,
    )
    paper = CONFIG["base_paper"]
    add_box(slide, 0.65, 1.94, 4.22, 4.38, OFF_WHITE, LINE)
    add_text(slide, 0.88, 2.15, 3.78, 0.35, "BASE PAPER METHOD & SCOPE", 11.2, BLUE, True)
    source_items = [
        "Declarative constraints cover dataset size, uniqueness, distinctness, types, ranges, predicates and summary metrics.",
        f"Incremental metric state: {paper['core_idea']}",
        "Structured pass/fail reporting identifies the failed constraint and its value; append-only deltas avoid full recomputation.",
        "The paper focuses on verification metrics and batch/incremental computation.",
    ]
    for i, item in enumerate(source_items):
        add_bullet(slide, 0.88, 2.62 + i * 0.86, 3.78, 0.77, item, 10.5)
    arrow = slide.shapes.add_shape(
        MSO_SHAPE.RIGHT_ARROW, Inches(4.98), Inches(3.55), Inches(0.66), Inches(0.66)
    )
    arrow.fill.solid()
    arrow.fill.fore_color.rgb = rgb(BLUE)
    arrow.line.fill.background()
    add_box(slide, 5.86, 1.94, 6.84, 4.38, WHITE, LINE)
    add_text(slide, 6.1, 2.15, 6.34, 0.35, "DATAGUARD AI EXTENSIONS", 11.5, TEAL, True)
    capabilities = [
        "Browser-based, S3-only serverless application; no application database.",
        "Interactive draft Rule Preview without saving (≤ 1 MB / 10,000 rows).",
        "Row-level clean / quarantined CSVs with failure reasons.",
        "Per-dataset SES threshold alerts and run comparison.",
        "Four ZIP Lambdas, SQS, CloudFormation and GitHub Actions OIDC in ap-south-1.",
    ]
    for i, item in enumerate(capabilities):
        add_bullet(slide, 6.12, 2.62 + i * 0.68, 6.2, 0.62, item, 12.2)
    add_text(
        slide,
        0.86,
        6.55,
        11.75,
        0.28,
        "The comparison distinguishes the cited paper's stated scope from DataGuard AI's implemented platform workflow.",
        10.4,
        MUTED,
    )


def build_survey_slide(prs, slide_no, part, indices):
    slide = new_slide(prs)
    first, last = indices[0] + 1, indices[-1] + 1
    add_header(slide, f"Literature Survey — Part {part} (Papers {first}–{last})", slide_no)
    add_text(
        slide,
        0.68,
        1.47,
        11.95,
        0.3,
        "Verified citation records summarized by method, contribution and stated limitation; full citations on Slide 10.",
        11.2,
        MUTED,
    )
    rows = 4
    x, y, width, height = 0.62, 1.86, 12.1, 5.0
    table_shape = slide.shapes.add_table(rows, 5, Inches(x), Inches(y), Inches(width), Inches(height))
    table = table_shape.table
    for col, col_width in enumerate((2.72, 1.66, 2.3, 2.5, 2.92)):
        table.columns[col].width = Inches(col_width)
    table.rows[0].height = Inches(0.48)
    body_height = (height - 0.48) / 3
    headers = ("Ref", "Author & Year", "Approach / Tool", "Key Strength", "Limitation / Gap")
    for col, label in enumerate(headers):
        format_table_cell(table.cell(0, col), label, 11.2, NAVY, True, PALE_BLUE)
    for row_index, paper_index in enumerate(indices, start=1):
        paper = CONFIG["literature_survey"][paper_index]
        table.rows[row_index].height = Inches(body_height)
        ref_title = f"[{paper_index + 1}]\n{paper['title']}"
        values = (
            ref_title,
            f"{paper['authors']}\n{paper['year']}",
            paper["method"],
            paper["strengths"],
            paper["limitations"],
        )
        fill = WHITE if row_index % 2 else OFF_WHITE
        for col, value in enumerate(values):
            format_table_cell(table.cell(row_index, col), value, 11.0, SLATE, False, fill)
def build_slide_8(prs):
    slide = new_slide(prs)
    add_header(slide, "Comparative Gap Analysis", 8)
    add_text(
        slide,
        0.68,
        1.47,
        12.0,
        0.28,
        "Markers reflect the supplied source descriptions; DataGuard AI marks reflect implemented repository capabilities.",
        11.2,
        MUTED,
    )
    headings = [
        "Approach",
        "Zero-DB\nS3 Metadata",
        "Multi-format\nUpload UI",
        "Draft Rule\nPreview",
        "Stat / Drift\nScreening",
        "Clean / Quarantine\nSplit",
        "Run Compare\n& Alerts",
    ]
    comparisons = [
        ("Base Paper [BP]", ("—", "—", "—", "Partial", "—", "—")),
        ("P1 — Breck et al.", ("—", "—", "Partial", "—", "—", "—")),
        ("P2 — Abedjan et al.", ("—", "—", "—", "Partial", "—", "—")),
        ("P3 — Batini et al.", ("—", "—", "—", "Partial", "—", "—")),
        ("P4 — Iglewicz & Hoaglin", ("—", "—", "—", "✓", "—", "—")),
        ("P5 — Haas & Sibbald", ("—", "—", "—", "✓", "—", "—")),
        ("P6 — Müller et al.", ("✗", "—", "—", "—", "—", "—")),
        ("DataGuard AI", ("✓", "✓", "✓", "✓", "✓", "✓")),
    ]
    x, y, width, height = 0.62, 1.88, 12.1, 4.72
    table_shape = slide.shapes.add_table(1 + len(comparisons), len(headings), Inches(x), Inches(y), Inches(width), Inches(height))
    table = table_shape.table
    widths = [2.4, 1.55, 1.62, 1.45, 1.66, 1.65, 1.77]
    for col, col_width in enumerate(widths):
        table.columns[col].width = Inches(col_width)
    table.rows[0].height = Inches(0.66)
    for col, heading in enumerate(headings):
        format_table_cell(
            table.cell(0, col),
            heading,
            11.0,
            NAVY,
            True,
            PALE_BLUE,
            PP_ALIGN.CENTER if col else PP_ALIGN.LEFT,
        )
    data_height = (height - 0.66) / len(comparisons)
    markers = {"✓": TEAL, "✗": "B91C1C", "Partial": "9A6700", "—": MUTED}
    for row, (approach, cells) in enumerate(comparisons, start=1):
        table.rows[row].height = Inches(data_height)
        is_dataguard = approach == "DataGuard AI"
        fill = PALE_BLUE if is_dataguard else (WHITE if row % 2 else OFF_WHITE)
        format_table_cell(
            table.cell(row, 0),
            approach,
            11.0,
            NAVY if is_dataguard else SLATE,
            is_dataguard,
            fill,
        )
        for col, marker in enumerate(cells, start=1):
            format_table_cell(
                table.cell(row, col),
                marker,
                11.0 if marker == "Partial" else 12.0,
                markers[marker],
                is_dataguard or marker in ("✓", "✗"),
                fill,
                PP_ALIGN.CENTER,
            )
    add_text(
        slide,
        0.68,
        6.64,
        11.8,
        0.3,
        "✓ = explicit; Partial = related foundation; — = not stated / out of scope; ✗ = DynamoDB metadata (P6). "
        "Rule Preview is limited to ≤ 1 MB / 10,000 rows.",
        9.4,
        MUTED,
    )


def build_slide_9(prs):
    slide = new_slide(prs)
    add_header(slide, "Proposed System Direction — DataGuard AI Overview", 9)
    add_text(
        slide,
        0.68,
        1.5,
        12.0,
        0.3,
        "Single-phase serverless design target in ap-south-1 (Mumbai); not a live-deployment claim.",
        11.8,
        MUTED,
    )
    blocks = [
        ("UPLOAD", "CSV / JSON /\nJSONL / Parquet /\nXLSX"),
        ("PRIVATE S3", "Versioned source,\nschemas, rules,\nrun artifacts"),
        ("WORKERS", "4 Python ZIP\nLambdas + SQS\nap-south-1"),
        ("VALIDATE", "Schema + 25 rules\nPreview limits\nIQR / Z / MAD / PSI"),
        ("REVIEW", "Quality score\nClean / quarantine\nCompare + SES alerts"),
    ]
    block_w, block_h, gap = 2.16, 2.3, 0.34
    start_x, y = 0.62, 2.47
    for i, (heading, details) in enumerate(blocks):
        x = start_x + i * (block_w + gap)
        add_box(slide, x, y, block_w, block_h, PALE_BLUE if i in (0, 4) else OFF_WHITE, LINE)
        add_text(slide, x + 0.12, y + 0.34, block_w - 0.24, 0.3, heading, 12.5, BLUE, True, PP_ALIGN.CENTER)
        add_rule(slide, x + 0.36, y + 0.78, block_w - 0.72, LINE, 0.012)
        add_text(
            slide,
            x + 0.13,
            y + 0.98,
            block_w - 0.26,
            1.05,
            details,
            12.2,
            NAVY,
            False,
            PP_ALIGN.CENTER,
            MSO_ANCHOR.MIDDLE,
        )
        if i < len(blocks) - 1:
            arrow_x = x + block_w + 0.04
            arrow = slide.shapes.add_shape(
                MSO_SHAPE.CHEVRON, Inches(arrow_x), Inches(y + 1.02), Inches(0.24), Inches(0.42)
            )
            arrow.fill.solid()
            arrow.fill.fore_color.rgb = rgb(BLUE)
            arrow.line.fill.background()
    add_box(slide, 0.85, 5.35, 11.65, 0.78, WHITE, LINE)
    add_text(
        slide,
        1.05,
        5.56,
        11.25,
        0.34,
        "Infrastructure-as-code: CloudFormation  |  Delivery: GitHub Actions OIDC  |  Email: SES",
        12.2,
        SLATE,
        True,
        PP_ALIGN.CENTER,
    )
    add_text(
        slide,
        0.87,
        6.36,
        11.5,
        0.27,
        "Source bytes and application records are stored in S3; no database resource is part of the design.",
        10.8,
        MUTED,
        align=PP_ALIGN.CENTER,
    )


def build_slide_10(prs):
    slide = new_slide(prs)
    add_header(slide, "References & Review-1 Checklist", 10)
    add_box(slide, 0.62, 1.55, 12.1, 4.95, OFF_WHITE, LINE)
    add_text(slide, 0.82, 1.72, 11.7, 0.28, "IEEE-STYLE VERIFIED PAPER REFERENCES (BASE PAPER + P1–P6)", 10.8, BLUE, True)
    refs = [paper_citation(CONFIG["base_paper"], 1)]
    refs.extend(paper_citation(paper, i + 2) for i, paper in enumerate(CONFIG["literature_survey"]))
    y = 2.04
    for ref in refs:
        add_text(slide, 0.84, y, 11.65, 0.39, ref, 8.7, SLATE)
        y += 0.395
    add_text(slide, 0.84, 4.84, 11.65, 0.24, "SUPPORTING TECHNICAL REFERENCES", 10.5, TEAL, True)
    y = 5.11
    for ref in SUPPORTING_REFERENCES:
        add_text(slide, 0.84, y, 11.65, 0.18, ref, 8.3, SLATE)
        y += 0.18
    add_text(
        slide,
        0.75,
        6.54,
        11.8,
        0.2,
        "Checklist: complete team / guide fields • confirm committee sign-off • review local-only evidence",
        9.5,
        NAVY,
        True,
        PP_ALIGN.CENTER,
    )
    add_text(slide, 0.75, 6.78, 11.8, 0.19, "THANK YOU  |  QUESTIONS", 12.5, BLUE, True, PP_ALIGN.CENTER)


def build_presentation() -> Path:
    count = verified_rule_count()
    if count != 25:
        raise RuntimeError(f"Expected 25 registered rule types; found {count}.")
    prs = Presentation()
    prs.slide_width = Inches(SLIDE_W)
    prs.slide_height = Inches(SLIDE_H)
    prs.core_properties.title = "DataGuard AI — Project Review-1"
    prs.core_properties.subject = "NRI Institute of Technology (Autonomous), Department of IT"
    prs.core_properties.author = "NRI Institute of Technology (Autonomous)"
    build_slide_1(prs)
    build_slide_2(prs)
    build_slide_3(prs)
    build_slide_4(prs)
    build_slide_5(prs)
    build_survey_slide(prs, 6, 1, (0, 1, 2))
    build_survey_slide(prs, 7, 2, (3, 4, 5))
    build_slide_8(prs)
    build_slide_9(prs)
    build_slide_10(prs)
    if len(prs.slides) != 10:
        raise AssertionError(f"Expected exactly 10 slides, created {len(prs.slides)}.")
    for slide in prs.slides:
        for shape in slide.shapes:
            if shape.has_table:
                for row in shape.table.rows:
                    for cell in row.cells:
                        sizes = [
                            run.font.size.pt
                            for paragraph in cell.text_frame.paragraphs
                            for run in paragraph.runs
                            if run.font.size
                        ]
                        if sizes and min(sizes) < 11:
                            raise AssertionError(f"Table font below 11 pt: {min(sizes)}")
    destination = ROOT / "presentation" / "Review1_DataGuard_AI_10Slides.pptx"
    destination.parent.mkdir(parents=True, exist_ok=True)
    prs.save(destination)
    reopened = Presentation(destination)
    if len(reopened.slides) != 10:
        raise AssertionError("Saved presentation did not reopen with exactly 10 slides.")
    return destination


def md_table(headers, rows):
    output = [
        "| " + " | ".join(headers) + " |",
        "| " + " | ".join("---" for _ in headers) + " |",
    ]
    output.extend("| " + " | ".join(row) + " |" for row in rows)
    return "\n".join(output)


def build_approval_markdown() -> Path:
    college = CONFIG["college"]
    members = CONFIG["team_members"]
    base = CONFIG["base_paper"]
    lines = [
        f'# {college["name"]}',
        "",
        college["approval"] + "  ",
        college["accreditation"] + "  ",
        college["iso"] + "  ",
        college["address"] + "  ",
        f'**{college["department"]} | {college["circular"]} | '
        f'Circular date: {college["circular_date"]} | Review-1: {college["review_date"]}**',
        "",
        "## Project Review-1 Submission",
        "",
        f"### {CONFIG['project_title']}",
        "",
        "### 1. Major Project Title & Team / Guide Details",
        "",
        md_table(
            ("Item", "Details"),
            [
                ("Year / Branch", CONFIG["year_branch"]),
                ("Section / Batch", f'{CONFIG["section"]} / {CONFIG["batch_no"]}'),
                (
                    "Project Guide",
                    f'{CONFIG["guide"]["name"]}, {CONFIG["guide"]["designation"]}, '
                    "Department of Information Technology",
                ),
            ],
        ),
        "",
        md_table(
            ("No.", "Student Name", "Roll No."),
            [(str(i), person["name"], person["roll_no"]) for i, person in enumerate(members, 1)],
        ),
        "",
        "### 2. Abstract",
        "",
        ABSTRACT,
        "",
        "### 3. Base Paper Details & Summary",
        "",
        md_table(
            ("Field", "Verified information"),
            [
                ("Title", base["title"]),
                ("Authors", base["authors"]),
                ("Venue / journal", base["venue"]),
                ("Year", base["year"]),
                ("DOI / URL", base["doi_url"]),
                ("Problem addressed", base["problem"]),
                ("Method / core idea", f'{base["method"]} / {base["core_idea"]}'),
                ("Strengths / limitations", f'{base["strengths"]} / {base["limitations"]}'),
                ("Relevance to DataGuard AI", base["relevance"]),
            ],
        ),
        "",
        "The citation and summaries above follow the verified source information supplied for this submission.",
        "",
        "### 4. Literature Survey",
        "",
        md_table(
            ("Paper / verified citation", "Method / tool", "Strengths", "Limitations / gap"),
            [
                (
                    f'{paper["title"]}<br><br>{paper["authors"]}, {paper["year"]}; '
                    f'{paper["venue"]}; DOI/URL: {paper["doi_url"]}',
                    paper["method"],
                    paper["strengths"],
                    paper["limitations"],
                )
                for paper in CONFIG["literature_survey"]
            ],
        ),
        "",
        "### Survey synthesis",
        "",
        "The literature provides complementary foundations rather than one end-to-end predecessor. "
        "The base paper (BP) contributes declarative constraints over dataset metrics, incremental "
        "state-plus-delta computation, and structured pass/fail reporting. Breck et al. (P1) describe "
        "production ML data validation and early error detection; Abedjan et al. (P2) organize "
        "relational profiling from column statistics through dependency detection; Batini et al. "
        "(P3) provide data-quality dimensions and weighted aggregation principles. Iglewicz and "
        "Hoaglin (P4) ground classical univariate outlier procedures, while Haas and Sibbald (P5) "
        "evaluate PSI and divergence limitations, cautioning against universal drift cut-offs. "
        "Müller et al. (P6) demonstrate elastic S3/SQS serverless processing while retaining "
        "DynamoDB for small metadata/state. Together, these sources motivate explicit constraints, "
        "profiling, quality scoring, statistical review, careful drift interpretation, and "
        "serverless object-store execution; they do not individually establish DataGuard AI's "
        "integrated workflow.",
        "",
        "### 5. Research Gap & Problem Statement",
        "",
        "These sources address complementary parts of data quality and execution: BP focuses on "
        "constraint metrics and incremental verification; P1 on ML pipeline validation; P2 on "
        "relational profiling; P3 on quality dimensions and weighted assessment; P4 on statistical "
        "outlier handling; P5 on drift measures and PSI limitations; and P6 on serverless analytics "
        "over S3/SQS with DynamoDB metadata. As described in the supplied records, they do not "
        "present a single browser-based, S3-only quality application that combines multi-format "
        "uploads, schema/version review, draft Rule Preview without saving, row-level clean and "
        "quarantined CSVs with failure reasons, run comparison, and per-dataset SES threshold "
        "alerts. This is the implementation gap DataGuard AI addresses; it is a synthesis of the "
        "specified source scopes, not a claim that every possible feature of each publication was "
        "exhaustively evaluated. The cloud design targets four Python ZIP Lambdas, SQS, "
        "CloudFormation and GitHub Actions OIDC in ap-south-1.",
        "",
        "The implementation includes 25 rule types; a read-only draft preview is capped at 1 MB "
        "and 10,000 rows. Potential anomalies use IQR, Z-score, Modified Z-score/MAD and PSI "
        "against stored historical bins. Rule violations determine clean and quarantine CSV "
        "exports; statistical findings remain review evidence. Dataset alert settings include "
        "`quality_score_below` and `quarantined_percentage_above`, are snapshotted into run "
        "manifests, and produce `threshold_alerts` in final reports. For alert-only runs, "
        "`NO_ALERT` records that configured thresholds did not match.",
        "",
        "Local results are limited to the evidence already recorded in the project research: one "
        "synthetic 2,000-row experiment and seven local CSV-size trials. The 200,000,000-byte "
        "trial contained 390,624 rows and took 19.589 seconds of serial local worker time. "
        "These observations are not cloud benchmarks and are not generalized beyond the tested fixture.",
        "",
        "### 6. References",
        "",
        "#### Base paper and literature survey — verified references",
        "",
        f"1. {paper_citation(base, 1)}",
        "",
    ]
    lines.extend(
        f"{i + 2}. {paper_citation(paper, i + 2)}"
        for i, paper in enumerate(CONFIG["literature_survey"])
    )
    lines.extend(("", "#### Supporting Technical References", ""))
    lines.extend(f"- {reference}" for reference in SUPPORTING_REFERENCES)
    lines.extend(
        (
            "",
            '<div class="page-break"></div>',
            "",
            "## Guide Approval & Sign-Off",
            "",
            "Review-1 presentation and submission are placed for academic review. Names and dates "
            "below are to be completed at the time of signing.",
            "",
            md_table(
                ("Role", "Name", "Signature", "Date"),
                [
                    ("Student 1", members[0]["name"], "________________", "____________"),
                    ("Student 2", members[1]["name"], "________________", "____________"),
                    ("Student 3", members[2]["name"], "________________", "____________"),
                    ("Student 4", members[3]["name"], "________________", "____________"),
                    (
                        "Project Guide",
                        CONFIG["guide"]["name"],
                        "________________",
                        "____________",
                    ),
                    (
                        "Project Coordinator-1",
                        CONFIG["review_officials"]["coordinator_1"],
                        "________________",
                        "____________",
                    ),
                    (
                        "Project Coordinator-2",
                        CONFIG["review_officials"]["coordinator_2"],
                        "________________",
                        "____________",
                    ),
                    (
                        "Head of the Department — IT",
                        CONFIG["review_officials"]["hod"],
                        "________________",
                        "____________",
                    ),
                ],
            ),
            "",
            f"Review-1 submission date: **{college['review_date']}**",
            "",
        )
    )
    destination = ROOT / "docs" / "Review1_Submission_Approval.md"
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text("\n".join(lines), encoding="utf-8")
    return destination


APPROVAL_CSS = """
@page { size: A4; margin: 15mm 16mm 16mm; }
* { box-sizing: border-box; }
body { margin: 0; color: #334155; font: 11pt/1.42 Arial, sans-serif; }
h1, h2, h3, h4 { color: #0f172a; line-height: 1.18; margin: 0 0 5mm; }
h1 { color: #0f172a; font-size: 17pt; text-align: center; margin-bottom: 2mm; }
h2 { color: #0284c7; font-size: 15pt; margin-top: 5mm; }
h3 { font-size: 12.5pt; margin-top: 4mm; }
h4 { font-size: 11.5pt; margin-top: 3mm; }
p { margin: 0 0 3mm; }
ul, ol { margin: 2mm 0 4mm; padding-left: 6mm; }
li { margin-bottom: 1mm; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; margin: 3mm 0 4mm; font-size: 11pt; line-height: 1.27; }
th, td { border: 0.6pt solid #cbd5e1; padding: 2mm 1.6mm; vertical-align: top; overflow-wrap: anywhere; }
th { color: #0f172a; background: #eff6ff; text-align: left; }
tr { break-inside: avoid; }
thead { display: table-header-group; }
blockquote { border-left: 2pt solid #0284c7; margin: 3mm 0; padding: 1mm 4mm; color: #475569; }
a { color: #0369a1; overflow-wrap: anywhere; }
hr { border: 0; border-top: 0.6pt solid #cbd5e1; margin: 4mm 0; }
.page-break { break-before: page; page-break-before: always; height: 0; }
body > h2:last-of-type { break-after: avoid; page-break-after: avoid; }
body > h2:last-of-type + p { break-after: avoid; page-break-after: avoid; }
body > h2:last-of-type + p + table { break-inside: avoid; page-break-inside: avoid; }
"""


def render_approval_pdf(markdown_path: Path) -> Path:
    html_body = markdown.markdown(
        markdown_path.read_text(encoding="utf-8"),
        extensions=["tables", "sane_lists"],
        output_format="html",
    )
    html_doc = (
        '<!doctype html><html><head><meta charset="utf-8"><style>'
        + APPROVAL_CSS
        + "</style></head><body>"
        + html_body
        + "</body></html>"
    )
    destination = markdown_path.with_suffix(".pdf")
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        page = browser.new_page()
        page.set_content(html_doc, wait_until="load")
        page.emulate_media(media="print")
        page.pdf(
            path=str(destination),
            prefer_css_page_size=True,
            print_background=True,
            tagged=True,
        )
        browser.close()
    if not destination.exists() or destination.stat().st_size == 0:
        raise RuntimeError(f"Approval PDF was not created: {destination}")
    return destination


def main():
    if len(CONFIG["literature_survey"]) != 6 or len(CONFIG["team_members"]) != 4:
        raise RuntimeError("CONFIG must contain four team members and six survey-paper slots.")
    pptx_path = build_presentation()
    markdown_path = build_approval_markdown()
    approval_pdf = render_approval_pdf(markdown_path)
    print(f"Created: {pptx_path}")
    print(f"Created: {markdown_path}")
    print(f"Created: {approval_pdf}")
    print("Export the PPTX to PDF and slide PNGs with PowerPoint; see the task instructions.")


if __name__ == "__main__":
    main()

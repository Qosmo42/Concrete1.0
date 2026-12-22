import re
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

NAVY = colors.HexColor("#17233b")
INDIGO = colors.HexColor("#4f46e5")


def inline(text):
    text = escape(text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", text)
    return re.sub(r"`([^`]+)`", r'<font name="Courier">\1</font>', text)


def write_report(path, title, summary, profile):
    styles = getSampleStyleSheet()
    body = ParagraphStyle(
        "ReportBody",
        parent=styles["BodyText"],
        fontSize=10,
        leading=15,
        textColor=NAVY,
        spaceAfter=7,
    )
    heading = ParagraphStyle(
        "ReportHeading",
        parent=styles["Heading2"],
        textColor=INDIGO,
        spaceBefore=12,
        spaceAfter=6,
        keepWithNext=True,
    )
    cover = ParagraphStyle(
        "ReportTitle",
        parent=styles["Title"],
        textColor=NAVY,
        fontSize=25,
        leading=30,
        alignment=0,
    )
    label = ParagraphStyle("ReportLabel", parent=body, fontSize=9, textColor=INDIGO)
    doc = SimpleDocTemplate(
        str(path),
        pagesize=A4,
        leftMargin=42,
        rightMargin=42,
        topMargin=65,
        bottomMargin=52,
        title="DataPilot AI | Business report",
    )
    story = [
        Paragraph("DATA INTELLIGENCE / EXECUTIVE REPORT", label),
        Paragraph("Business data quality report", cover),
        Paragraph(escape(str(title)), heading),
        Spacer(1, 12),
    ]
    metrics = Table(
        [
            ["RECORDS", "MISSING CELLS", "DUPLICATE ROWS"],
            [str(profile["rows"]), str(profile["missing"]), str(profile["duplicates"])],
        ],
        colWidths=[doc.width / 3] * 3,
    )
    metrics.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#eef2ff")),
                ("TEXTCOLOR", (0, 0), (-1, -1), NAVY),
                ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 9),
                ("FONTSIZE", (0, 1), (-1, 1), 19),
                ("LEADING", (0, 1), (-1, 1), 23),
                ("TOPPADDING", (0, 0), (-1, -1), 10),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
            ]
        )
    )
    story.extend([metrics, Spacer(1, 16)])
    for line in summary.splitlines():
        line = line.strip()
        if not line or re.fullmatch(r"[-*_]{3,}", line):
            continue
        if re.match(r"^#{1,6}\s", line):
            story.append(Paragraph(inline(re.sub(r"^#+\s+", "", line)), heading))
        elif re.match(r"^[-*]\s", line):
            story.append(Paragraph(inline(line[2:]), body, bulletText="•"))
        else:
            story.append(Paragraph(inline(line), body))
    story.extend(
        [
            Spacer(1, 12),
            Paragraph(
                "AI-generated analysis. Verify findings against the source dataset before making decisions.",
                label,
            ),
        ]
    )

    def decorate(canvas, document):
        width, height = A4
        canvas.setFillColor(NAVY)
        canvas.rect(0, height - 38, width, 38, fill=1, stroke=0)
        canvas.setFillColor(colors.white)
        canvas.setFont("Helvetica-Bold", 12)
        canvas.drawString(42, height - 24, "DataPilot AI")
        canvas.setFillColor(NAVY)
        canvas.setFont("Helvetica", 9)
        canvas.drawString(42, 28, "DataPilot AI | Business intelligence")
        canvas.drawRightString(width - 42, 28, f"Page {document.page}")

    doc.build(story, onFirstPage=decorate, onLaterPages=decorate)

"""Altair charts for the "My Progress" page.

Chart choices (kept deliberately simple so they are easy to read and to explain):
  * Accuracy per section -> horizontal bars, ONE colour for every bar (sections are names, not a
    ranking, so colour must not change with the value). A dashed 60% reference line shows the
    "weak" cut-off; "weak" is also written in the row label, so it is never colour-only.
  * Scores over time and one section's accuracy over time -> single-series lines with dots.
    One series each, so there is no legend; the title says what is plotted.
  * Light and dark mode each get their own validated blue and grey, chosen from the
    dataviz reference palette (slot 1 blue: #257de0 light / #338ced dark).
"""

from __future__ import annotations

import altair as alt
import pandas as pd

from app.diagnosis import WEAK_THRESHOLD, ProgressReport

COLORS = {
    "light": {"series": "#257de0", "muted": "#666666", "text": "#191919"},
    "dark": {"series": "#338ced", "muted": "#9c9c9c", "text": "#efefef"},
}
BAR_PX = 20          # thin bars (<= 24px), 4px rounded end
ROW_PX = 34


def sections_frame(progress: ProgressReport) -> pd.DataFrame:
    rows = []
    for s in progress.sections:
        label = f"{s.section.section_id} {s.section.title}"
        rows.append({
            "Section": label + ("  (weak)" if s.is_weak else ""),
            "Accuracy": round(s.accuracy, 3),
            "Correct": s.correct,
            "Answered": s.attempted,
            "Pages": s.section.page_label,
            "Status": "weak" if s.is_weak else "ok",
        })
    return pd.DataFrame(rows)


def history_frame(progress: ProgressReport) -> pd.DataFrame:
    df = pd.DataFrame(progress.history)
    if df.empty:
        return df
    df["Date"] = pd.to_datetime(df["submitted_at"]).dt.strftime("%d %b %Y, %H:%M")
    return df.rename(columns={"attempt_no": "Quiz", "topic": "Topic", "percent": "Score %",
                              "score": "Correct", "total": "Questions"})


def section_accuracy_chart(progress: ProgressReport, mode: str = "light") -> alt.LayerChart:
    c = COLORS.get(mode, COLORS["light"])
    df = sections_frame(progress)
    order = df["Section"].tolist()          # book order, not sorted by value
    x = alt.X("Accuracy:Q", scale=alt.Scale(domain=[0, 1]), axis=alt.Axis(format="%", title=None, tickCount=5))
    y = alt.Y("Section:N", sort=order, title=None, axis=alt.Axis(labelLimit=320))
    tooltip = [alt.Tooltip("Section:N"), alt.Tooltip("Accuracy:Q", format=".0%"),
               alt.Tooltip("Correct:Q"), alt.Tooltip("Answered:Q"), alt.Tooltip("Pages:N")]

    bars = alt.Chart(df).mark_bar(size=BAR_PX, cornerRadiusEnd=4, color=c["series"]).encode(x=x, y=y, tooltip=tooltip)
    labels = alt.Chart(df).mark_text(align="left", dx=6, baseline="middle", color=c["text"]).encode(
        x=x, y=y, text=alt.Text("Accuracy:Q", format=".0%"), tooltip=tooltip)
    rule_df = pd.DataFrame({"Accuracy": [WEAK_THRESHOLD], "label": [f"weak below {WEAK_THRESHOLD:.0%}"]})
    rule = alt.Chart(rule_df).mark_rule(strokeDash=[6, 4], strokeWidth=1.5, color=c["muted"]).encode(
        x="Accuracy:Q", tooltip=[alt.Tooltip("label:N", title="Threshold")])
    rule_label = alt.Chart(rule_df).mark_text(align="left", dx=4, dy=-6, color=c["muted"], fontSize=11).encode(
        x="Accuracy:Q", y=alt.value(0), text="label:N")
    # Step height = a fixed row per section, so the chart grows with the number of sections.
    return (rule + bars + labels + rule_label).properties(height=alt.Step(ROW_PX))


def line_chart(df: pd.DataFrame, x: str, y: str, y_title: str, tooltip: list, mode: str = "light",
               y_format: str = "%") -> alt.LayerChart:
    c = COLORS.get(mode, COLORS["light"])
    enc_x = alt.X(f"{x}:O", title=x, axis=alt.Axis(labelAngle=0))
    enc_y = alt.Y(f"{y}:Q", scale=alt.Scale(domain=[0, 1] if y_format == "%" else [0, 100]),
                  axis=alt.Axis(format=y_format if y_format == "%" else "d", title=y_title, tickCount=5))
    base = alt.Chart(df).encode(x=enc_x, y=enc_y, tooltip=tooltip)
    line = base.mark_line(strokeWidth=2, color=c["series"], strokeJoin="round", strokeCap="round")
    dots = base.mark_point(filled=True, size=90, opacity=1, color=c["series"], strokeWidth=2)
    hits = base.mark_point(size=500, opacity=0)   # bigger invisible hover target than the dot
    return (line + dots + hits).properties(height=240)


def score_history_chart(progress: ProgressReport, mode: str = "light") -> alt.LayerChart:
    df = history_frame(progress)
    tooltip = [alt.Tooltip("Quiz:O"), alt.Tooltip("Score %:Q"), alt.Tooltip("Topic:N"), alt.Tooltip("Date:N")]
    return line_chart(df, "Quiz", "Score %", "Score (%)", tooltip, mode, y_format="d")


def section_timeline_chart(progress: ProgressReport, section_id: str, mode: str = "light") -> alt.LayerChart:
    df = pd.DataFrame([t for t in progress.timeline if t["section_id"] == section_id])
    df = df.rename(columns={"attempt_no": "Quiz", "accuracy": "Accuracy so far"})
    tooltip = [alt.Tooltip("Quiz:O"), alt.Tooltip("Accuracy so far:Q", format=".0%")]
    return line_chart(df, "Quiz", "Accuracy so far", "Accuracy so far", tooltip, mode)

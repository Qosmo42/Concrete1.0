"""Interactive Plotly figures driven strictly by Result statistics."""
import plotly.graph_objects as go

from .domain import Result, SENTIMENTS, TopicStat

NAVY = "#102B42"
EMERALD = "#00866D"
COLORS = ["#0DB38F", "#8AA5B8", "#D87560", "#D5AD5E"]


def sentiment_figure(result: Result) -> go.Figure:
    counts = result.sentiment_counts
    total = len(result.comments)
    positive = counts["positive"] / total if total else 0
    figure = go.Figure(go.Pie(
        labels=[SENTIMENTS[key] for key in counts], values=list(counts.values()),
        hole=0.75, sort=False, direction="clockwise",
        marker={"colors": COLORS, "line": {"color": "white", "width": 3}},
        textinfo="none", hovertemplate="%{label}<br>%{value} تعليق (%{percent})<extra></extra>",
        showlegend=True,
    ))
    figure.update_layout(
        height=350, margin={"l": 10, "r": 10, "t": 8, "b": 8},
        paper_bgcolor="rgba(0,0,0,0)", font={"family": "Segoe UI, Tahoma, Arial", "color": NAVY},
        legend={"orientation": "h", "x": 0.5, "xanchor": "center", "y": -0.04,
                "font": {"size": 12}, "traceorder": "normal"},
        annotations=[{"text": f"<b>{positive:.0%}</b><br><span style='font-size:13px;color:#00866D'>إيجابي</span>",
                      "x": 0.5, "y": 0.5, "showarrow": False, "font": {"size": 29, "color": NAVY}}],
    )
    return figure


def topic_figure(topics: list[TopicStat], color: str = EMERALD) -> go.Figure:
    items = list(reversed(topics[:8]))
    figure = go.Figure(go.Bar(
        x=[item.count for item in items], y=[item.label for item in items],
        orientation="h", marker={"color": color, "cornerradius": 5},
        text=[item.count for item in items], textposition="outside",
        cliponaxis=False,
        hovertemplate="%{y}<br>%{x} تعليق داعم<extra></extra>",
    ))
    maximum = max((item.count for item in items), default=1)
    figure.update_layout(
        height=295, margin={"l": 8, "r": 6, "t": 8, "b": 18},
        paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
        font={"family": "Segoe UI, Tahoma, Arial", "color": NAVY},
        bargap=0.48, xaxis={"range": [0, maximum * 1.2 + 1], "showgrid": True,
                            "gridcolor": "#EAF0F1", "zeroline": False, "dtick": max(1, maximum // 5)},
        yaxis={"side": "right", "automargin": True, "tickfont": {"size": 12}, "showgrid": False},
    )
    return figure

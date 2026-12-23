"""DRISHTI UI/UX Design System & Reusable Dark-Theme Components.

Palette:
    - Deep navy canvas: #0B1220
    - Secondary surface / sidebar: #121D2E
    - Card surface: #18263A
    - Cyan accent: #22D3EE
    - Teal accent: #14B8A6
    - Purple (obstruction): #A855F7
    - Amber (moderate / hidden candidate): #F59E0B
    - Red (elevated / conflict): #EF4444
"""

from __future__ import annotations

import html
from typing import Any

import plotly.graph_objects as go
import streamlit as st

# Design tokens
BG_PRIMARY = "#0B1220"
BG_SECONDARY = "#121D2E"
BG_CARD = "#18263A"
BORDER_SUBTLE = "rgba(148, 163, 184, 0.16)"
BORDER_ACCENT = "rgba(34, 211, 238, 0.35)"

ACCENT_CYAN = "#22D3EE"
ACCENT_TEAL = "#14B8A6"
ACCENT_PURPLE = "#A855F7"
ACCENT_AMBER = "#F59E0B"
ACCENT_RED = "#EF4444"

TEXT_PRIMARY = "#F1F5F9"
TEXT_SECONDARY = "#94A3B8"
TEXT_MUTED = "#64748B"

PLOTLY_COLORWAY = [
    ACCENT_CYAN,
    ACCENT_TEAL,
    ACCENT_AMBER,
    ACCENT_PURPLE,
    ACCENT_RED,
    "#38BDF8",
]

NAV_ITEMS: tuple[tuple[str, str], ...] = (
    ("Overview", "◉"),
    ("Video Analysis", "▸"),
    ("Image Testing — NETRA", "◫"),
    ("Sample Dataset Gallery", "▦"),
    ("HARP Risk Analysis", "◈"),
    ("Near-Miss Analysis", "⇄"),
    ("ROAD MEMORY", "▤"),
    ("About & Methodology", "ⓘ"),
)


def inject_global_styles() -> None:
    """Inject refined dark-mode stylesheet for a cohesive AI-intelligence aesthetic."""
    st.markdown(
        f"""
        <style>
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

            html, body, [class*="css"] {{
                font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            }}

            .stApp {{
                background: radial-gradient(circle at 12% 0%, rgba(34, 211, 238, 0.06), transparent 42%),
                            radial-gradient(circle at 88% 8%, rgba(20, 184, 166, 0.05), transparent 36%),
                            {BG_PRIMARY};
                color: {TEXT_PRIMARY};
            }}

            section[data-testid="stSidebar"] {{
                background-color: {BG_SECONDARY};
                border-right: 1px solid {BORDER_SUBTLE};
            }}

            section[data-testid="stSidebar"] .stRadio > div {{
                gap: 0.2rem;
            }}

            section[data-testid="stSidebar"] .stRadio label {{
                background: transparent;
                border: 1px solid transparent;
                border-radius: 8px;
                padding: 0.42rem 0.65rem;
                transition: all 0.15s ease;
                color: {TEXT_SECONDARY};
                font-weight: 500;
            }}

            section[data-testid="stSidebar"] .stRadio label:hover {{
                background: rgba(34, 211, 238, 0.08);
                border-color: rgba(34, 211, 238, 0.22);
                color: {TEXT_PRIMARY};
            }}

            section[data-testid="stSidebar"] .stRadio label:has(input:checked) {{
                background: rgba(34, 211, 238, 0.14);
                border-color: {BORDER_ACCENT};
                color: {ACCENT_CYAN};
                font-weight: 600;
            }}

            section[data-testid="stSidebar"] .stRadio div[role="radiogroup"] label > div:first-child {{
                display: none;
            }}

            .block-container {{
                padding-top: 1.5rem;
                padding-bottom: 2.5rem;
                max-width: 1400px;
            }}

            /* Top system bar */
            .drishti-topbar {{
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                justify-content: space-between;
                gap: 0.75rem;
                padding: 0.55rem 0.95rem;
                margin-bottom: 1rem;
                background: rgba(18, 29, 46, 0.85);
                border: 1px solid {BORDER_SUBTLE};
                border-radius: 10px;
                font-size: 0.8rem;
                color: {TEXT_SECONDARY};
            }}

            .drishti-topbar-left {{
                display: flex;
                align-items: center;
                gap: 0.65rem;
                color: {TEXT_PRIMARY};
                font-weight: 600;
                letter-spacing: 0.03em;
            }}

            .drishti-dot {{
                display: inline-block;
                width: 8px;
                height: 8px;
                border-radius: 50%;
                background: {ACCENT_TEAL};
                box-shadow: 0 0 8px rgba(20, 184, 166, 0.7);
            }}

            .drishti-badge {{
                display: inline-block;
                padding: 0.18rem 0.58rem;
                border-radius: 999px;
                font-size: 0.72rem;
                font-weight: 600;
                letter-spacing: 0.03em;
                border: 1px solid {BORDER_ACCENT};
                background: rgba(34, 211, 238, 0.10);
                color: {ACCENT_CYAN};
            }}

            .drishti-badge-amber {{
                border-color: rgba(245, 158, 11, 0.40);
                background: rgba(245, 158, 11, 0.12);
                color: #FCD34D;
            }}

            .drishti-badge-teal {{
                border-color: rgba(20, 184, 166, 0.40);
                background: rgba(20, 184, 166, 0.12);
                color: #5EEAD4;
            }}

            .drishti-badge-purple {{
                border-color: rgba(168, 85, 247, 0.40);
                background: rgba(168, 85, 247, 0.12);
                color: #D8B4FE;
            }}

            .drishti-badge-red {{
                border-color: rgba(239, 68, 68, 0.45);
                background: rgba(239, 68, 68, 0.14);
                color: #FCA5A5;
            }}

            .drishti-badge-muted {{
                border-color: {BORDER_SUBTLE};
                background: rgba(100, 116, 139, 0.16);
                color: #CBD5E1;
            }}

            /* Sidebar brand block */
            .drishti-brand {{
                padding: 0.75rem 0.85rem;
                margin-bottom: 0.65rem;
                border-radius: 10px;
                background: linear-gradient(135deg, rgba(34, 211, 238, 0.12), rgba(20, 184, 166, 0.06));
                border: 1px solid {BORDER_ACCENT};
            }}

            .drishti-brand-name {{
                font-size: 1.15rem;
                font-weight: 700;
                letter-spacing: 0.08em;
                color: {TEXT_PRIMARY};
                margin: 0;
            }}

            .drishti-brand-sub {{
                font-size: 0.74rem;
                color: {TEXT_SECONDARY};
                margin: 0.18rem 0 0 0;
                line-height: 1.3;
            }}

            /* Hero panel */
            .drishti-hero {{
                padding: 1.7rem 2rem;
                margin-bottom: 1.2rem;
                border-radius: 14px;
                background: linear-gradient(125deg, #121D2E 0%, #18263A 58%, rgba(34, 211, 238, 0.12) 100%);
                border: 1px solid {BORDER_ACCENT};
                box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
            }}

            .drishti-hero-kicker {{
                font-size: 0.76rem;
                font-weight: 600;
                letter-spacing: 0.08em;
                text-transform: uppercase;
                color: {ACCENT_CYAN};
                margin-bottom: 0.45rem;
            }}

            .drishti-hero-title {{
                margin: 0;
                font-size: 1.9rem;
                font-weight: 700;
                color: {TEXT_PRIMARY};
                line-height: 1.2;
            }}

            .drishti-hero-tagline {{
                margin: 0.45rem 0 0.7rem 0;
                font-size: 1.02rem;
                font-weight: 500;
                color: #7DD3FC;
            }}

            .drishti-hero-desc {{
                margin: 0;
                max-width: 780px;
                font-size: 0.9rem;
                line-height: 1.5;
                color: {TEXT_SECONDARY};
            }}

            /* Page header */
            .drishti-page-header {{
                padding-bottom: 0.7rem;
                margin-bottom: 1rem;
                border-bottom: 1px solid {BORDER_SUBTLE};
            }}

            .drishti-breadcrumb {{
                font-size: 0.72rem;
                text-transform: uppercase;
                letter-spacing: 0.09em;
                color: {ACCENT_CYAN};
                font-weight: 600;
                margin-bottom: 0.22rem;
            }}

            .drishti-page-title {{
                margin: 0;
                font-size: 1.5rem;
                font-weight: 700;
                color: {TEXT_PRIMARY};
            }}

            .drishti-page-sub {{
                margin: 0.25rem 0 0 0;
                font-size: 0.9rem;
                color: {TEXT_SECONDARY};
            }}

            /* KPI card */
            .drishti-kpi {{
                background: {BG_CARD};
                border: 1px solid {BORDER_SUBTLE};
                border-top: 2px solid {ACCENT_CYAN};
                border-radius: 12px;
                padding: 1rem 1.15rem;
                height: 100%;
                transition: border-color 0.15s ease, transform 0.15s ease;
            }}

            .drishti-kpi:hover {{
                border-color: {BORDER_ACCENT};
                transform: translateY(-1px);
            }}

            .drishti-kpi-label {{
                font-size: 0.76rem;
                font-weight: 600;
                letter-spacing: 0.05em;
                text-transform: uppercase;
                color: {TEXT_SECONDARY};
                margin-bottom: 0.35rem;
            }}

            .drishti-kpi-value {{
                font-size: 1.75rem;
                font-weight: 700;
                color: {TEXT_PRIMARY};
                line-height: 1.15;
            }}

            .drishti-kpi-foot {{
                margin-top: 0.32rem;
                font-size: 0.74rem;
                color: {TEXT_MUTED};
            }}

            /* Generic card */
            .drishti-card {{
                background: {BG_CARD};
                border: 1px solid {BORDER_SUBTLE};
                border-radius: 12px;
                padding: 1rem 1.15rem;
                margin-bottom: 0.75rem;
                transition: border-color 0.15s ease;
            }}

            .drishti-card:hover {{
                border-color: rgba(148, 163, 184, 0.32);
            }}

            .drishti-card-title {{
                margin: 0 0 0.25rem 0;
                font-size: 0.96rem;
                font-weight: 600;
                color: {TEXT_PRIMARY};
            }}

            .drishti-card-body {{
                margin: 0;
                font-size: 0.84rem;
                line-height: 1.48;
                color: {TEXT_SECONDARY};
            }}

            /* Empty state */
            .drishti-empty {{
                background: {BG_SECONDARY};
                border: 1px dashed rgba(148, 163, 184, 0.30);
                border-radius: 12px;
                padding: 1.8rem 1.5rem;
                text-align: center;
                margin: 0.6rem 0 1rem 0;
            }}

            .drishti-empty-title {{
                font-size: 1rem;
                font-weight: 600;
                color: {TEXT_PRIMARY};
                margin: 0 0 0.35rem 0;
            }}

            .drishti-empty-body {{
                font-size: 0.86rem;
                color: {TEXT_SECONDARY};
                max-width: 560px;
                margin: 0 auto;
                line-height: 1.5;
            }}

            /* Note / callout */
            .drishti-callout {{
                background: rgba(18, 29, 46, 0.92);
                border-left: 3px solid {ACCENT_CYAN};
                border-top: 1px solid {BORDER_SUBTLE};
                border-right: 1px solid {BORDER_SUBTLE};
                border-bottom: 1px solid {BORDER_SUBTLE};
                border-radius: 8px;
                padding: 0.72rem 0.95rem;
                margin: 0.4rem 0 0.95rem 0;
                font-size: 0.84rem;
                line-height: 1.48;
                color: #CBD5E1;
            }}

            .drishti-callout-amber {{ border-left-color: {ACCENT_AMBER}; background: rgba(245, 158, 11, 0.08); }}
            .drishti-callout-red {{ border-left-color: {ACCENT_RED}; background: rgba(239, 68, 68, 0.08); }}
            .drishti-callout-teal {{ border-left-color: {ACCENT_TEAL}; background: rgba(20, 184, 166, 0.08); }}

            /* Section divider title */
            .drishti-section-title {{
                font-size: 0.95rem;
                font-weight: 600;
                letter-spacing: 0.02em;
                color: {TEXT_PRIMARY};
                margin: 1.1rem 0 0.55rem 0;
            }}

            /* Workflow steps */
            .drishti-step {{
                background: {BG_CARD};
                border: 1px solid {BORDER_SUBTLE};
                border-radius: 10px;
                padding: 0.85rem 0.9rem;
                height: 100%;
            }}

            .drishti-step-num {{
                font-size: 0.7rem;
                font-weight: 700;
                letter-spacing: 0.08em;
                color: {ACCENT_CYAN};
                text-transform: uppercase;
                margin-bottom: 0.28rem;
            }}

            .drishti-step-title {{
                font-size: 0.9rem;
                font-weight: 600;
                color: {TEXT_PRIMARY};
                margin-bottom: 0.22rem;
            }}

            .drishti-step-desc {{
                font-size: 0.79rem;
                color: {TEXT_SECONDARY};
                line-height: 1.4;
            }}

            /* Primary button tuning */
            .stButton > button[kind="primary"] {{
                background: linear-gradient(135deg, {ACCENT_CYAN} 0%, {ACCENT_TEAL} 100%);
                color: #06121E;
                font-weight: 700;
                border: none;
                border-radius: 8px;
                transition: opacity 0.15s ease;
            }}

            .stButton > button[kind="primary"]:hover {{
                opacity: 0.92;
                color: #06121E;
            }}

            .stButton > button {{
                border-radius: 8px;
                border: 1px solid {BORDER_SUBTLE};
            }}

            .stTabs [data-baseweb="tab-list"] {{
                gap: 0.35rem;
                border-bottom: 1px solid {BORDER_SUBTLE};
            }}

            .stTabs [data-baseweb="tab"] {{
                background: {BG_SECONDARY};
                border: 1px solid {BORDER_SUBTLE};
                border-bottom: none;
                border-radius: 8px 8px 0 0;
                color: {TEXT_SECONDARY};
                font-size: 0.83rem;
                padding: 0.45rem 0.85rem;
            }}

            .stTabs [aria-selected="true"] {{
                background: {BG_CARD};
                color: {ACCENT_CYAN};
                border-color: {BORDER_ACCENT};
                font-weight: 600;
            }}

            /* Subtle footer */
            .drishti-footer {{
                margin-top: 2rem;
                padding-top: 0.85rem;
                border-top: 1px solid {BORDER_SUBTLE};
                font-size: 0.76rem;
                color: {TEXT_MUTED};
                display: flex;
                justify-content: space-between;
                flex-wrap: wrap;
                gap: 0.5rem;
            }}

            /* Hide default Streamlit footer noise cleanly */
            #MainMenu {{ visibility: hidden; }}
            footer {{ visibility: hidden; }}
        </style>
        """,
        unsafe_allow_html=True,
    )


def _esc(text: object) -> str:
    return html.escape(str(text))


def render_top_bar(active_page: str, context_label: str | None = None) -> None:
    """Render compact top status bar showing identity, mode, and active context."""
    ctx_html = (
        f'<span class="drishti-badge drishti-badge-muted">{_esc(context_label)}</span>'
        if context_label
        else ""
    )
    st.markdown(
        f"""
        <div class="drishti-topbar">
            <div class="drishti-topbar-left">
                <span class="drishti-dot"></span>
                <span>DRISHTI</span>
                <span style="color:{TEXT_MUTED};font-weight:400;">/</span>
                <span style="color:{TEXT_SECONDARY};font-weight:500;">{_esc(active_page)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                {ctx_html}
                <span class="drishti-badge">Research Prototype</span>
                <span class="drishti-badge drishti-badge-teal">Theme 2 · 2027</span>
            </div>
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_page_header(breadcrumb: str, title: str, subtitle: str) -> None:
    """Render consistent page header across every section."""
    st.markdown(
        f"""
        <div class="drishti-page-header">
            <div class="drishti-breadcrumb">{_esc(breadcrumb)}</div>
            <h2 class="drishti-page-title">{_esc(title)}</h2>
            <p class="drishti-page-sub">{_esc(subtitle)}</p>
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_kpi_card(
    label: str,
    value: Any,
    footnote: str = "",
    accent: str = ACCENT_CYAN,
) -> None:
    """Render a dark KPI metric card with subtle top accent rule."""
    foot_html = f'<div class="drishti-kpi-foot">{_esc(footnote)}</div>' if footnote else ""
    st.markdown(
        f"""
        <div class="drishti-kpi" style="border-top-color:{accent};">
            <div class="drishti-kpi-label">{_esc(label)}</div>
            <div class="drishti-kpi-value">{_esc(value)}</div>
            {foot_html}
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_module_card(
    name: str,
    role: str,
    status_text: str,
    tone: str = "cyan",
) -> None:
    """Render a compact module status card."""
    badge_class = {
        "cyan": "drishti-badge",
        "teal": "drishti-badge drishti-badge-teal",
        "amber": "drishti-badge drishti-badge-amber",
        "purple": "drishti-badge drishti-badge-purple",
        "red": "drishti-badge drishti-badge-red",
        "muted": "drishti-badge drishti-badge-muted",
    }.get(tone, "drishti-badge")
    st.markdown(
        f"""
        <div class="drishti-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;margin-bottom:0.35rem;">
                <span class="drishti-card-title" style="margin:0;">{_esc(name)}</span>
                <span class="{badge_class}">{_esc(status_text)}</span>
            </div>
            <p class="drishti-card-body">{_esc(role)}</p>
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_callout(text: str, tone: str = "cyan") -> None:
    """Render a refined bordered research/scientific callout."""
    cls = "drishti-callout"
    if tone == "amber":
        cls += " drishti-callout-amber"
    elif tone == "red":
        cls += " drishti-callout-red"
    elif tone == "teal":
        cls += " drishti-callout-teal"
    st.markdown(f'<div class="{cls}">{text}</div>', unsafe_allow_html=True)


def render_empty_state(title: str, body: str) -> None:
    """Render a clean, intentional empty state card."""
    st.markdown(
        f"""
        <div class="drishti-empty">
            <p class="drishti-empty-title">{_esc(title)}</p>
            <p class="drishti-empty-body">{_esc(body)}</p>
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_section_title(title: str) -> None:
    st.markdown(f'<div class="drishti-section-title">{_esc(title)}</div>', unsafe_allow_html=True)


def risk_badge_html(level: str) -> str:
    """Return dark-mode styled pill HTML for standardized DRISHTI risk levels."""
    upper = (level or "").upper()
    if "ELEVATED" in upper:
        cls = "drishti-badge drishti-badge-red"
    elif "MODERATE" in upper:
        cls = "drishti-badge drishti-badge-amber"
    elif "LOW" in upper:
        cls = "drishti-badge drishti-badge-teal"
    else:
        cls = "drishti-badge drishti-badge-muted"
    return f'<span class="{cls}">{_esc(level)}</span>'


def apply_dark_plotly_theme(fig: go.Figure, height: int | None = None) -> go.Figure:
    """Apply consistent deep-navy styling to any Plotly figure."""
    layout_kwargs: dict[str, Any] = dict(
        template="plotly_dark",
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor=BG_SECONDARY,
        font=dict(family="Inter, sans-serif", color=TEXT_PRIMARY, size=12),
        colorway=PLOTLY_COLORWAY,
        margin=dict(l=42, r=20, t=48, b=42),
        title=dict(font=dict(size=14, color=TEXT_PRIMARY)),
        legend=dict(
            bgcolor="rgba(18, 29, 46, 0.7)",
            bordercolor="rgba(148, 163, 184, 0.18)",
            borderwidth=1,
            font=dict(size=11, color=TEXT_SECONDARY),
        ),
    )
    if height is not None:
        layout_kwargs["height"] = height
    fig.update_layout(**layout_kwargs)
    fig.update_xaxes(
        gridcolor="rgba(148, 163, 184, 0.12)",
        zerolinecolor="rgba(148, 163, 184, 0.22)",
    )
    fig.update_yaxes(
        gridcolor="rgba(148, 163, 184, 0.12)",
        zerolinecolor="rgba(148, 163, 184, 0.22)",
    )
    return fig


def render_workflow_stepper(steps: list[str], active_index: int = 0) -> None:
    """Render a clean horizontal workflow bar highlighting progress."""
    chips: list[str] = []
    for idx, label in enumerate(steps):
        if idx < active_index:
            bg = "rgba(20, 184, 166, 0.16)"
            border = "rgba(20, 184, 166, 0.45)"
            fg = "#5EEAD4"
            marker = "✓"
        elif idx == active_index:
            bg = "rgba(34, 211, 238, 0.18)"
            border = "rgba(34, 211, 238, 0.65)"
            fg = ACCENT_CYAN
            marker = f"{idx + 1}"
        else:
            bg = "rgba(18, 29, 46, 0.72)"
            border = BORDER_SUBTLE
            fg = TEXT_MUTED
            marker = f"{idx + 1}"

        chips.append(
            f'<div style="flex:1;min-width:118px;display:flex;align-items:center;gap:0.45rem;'
            f'padding:0.48rem 0.68rem;border-radius:8px;background:{bg};border:1px solid {border};'
            f'font-size:0.74rem;font-weight:600;color:{fg};letter-spacing:0.03em;">'
            f'<span style="display:inline-flex;align-items:center;justify-content:center;'
            f'width:18px;height:18px;border-radius:50%;border:1px solid {border};font-size:0.68rem;">'
            f'{marker}</span><span>{_esc(label)}</span></div>'
        )
        if idx < len(steps) - 1:
            chips.append(f'<span style="color:{TEXT_MUTED};font-size:0.85rem;">→</span>')

    st.markdown(
        f'<div style="display:flex;align-items:center;gap:0.35rem;flex-wrap:wrap;margin:0.3rem 0 1rem 0;">'
        f'{"".join(chips)}</div>',
        unsafe_allow_html=True,
    )


def render_footer() -> None:
    st.markdown(
        """
        <div class="drishti-footer">
            <span>DRISHTI · Dynamic Road Intelligence for Safety, Hazard Tracking and Intervention</span>
            <span>Research prototype only — not certified for operational traffic control or real-time driver warnings.</span>
        </div>
        """,
        unsafe_allow_html=True,
    )

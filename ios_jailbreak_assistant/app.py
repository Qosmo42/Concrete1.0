"""Main entry point for the iOS Legacy Jailbreak Assistant Streamlit application."""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image
import streamlit as st

APP_DIR = Path(__file__).resolve().parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from utils.device_checker import DatabaseLoadError, get_metadata, get_supported_models

LOGO_PATH = APP_DIR / "assets" / "logo.png"


def _load_logo_image() -> Image.Image | None:
    """Safely load the application logo using Pillow."""
    if not LOGO_PATH.exists():
        return None
    try:
        return Image.open(LOGO_PATH)
    except OSError:
        return None


def _init_session_state() -> None:
    """Initialize shared application session state keys."""
    defaults = {
        "theme_variant": "Apple Light (Default)",
        "compact_mode": False,
        "selected_model": "iPhone 6s",
        "selected_ios": "15.8.8",
        "last_compatibility_result": None,
        "guide_warning_acknowledged": False,
        "last_usb_scan": None,
    }
    for key, value in defaults.items():
        if key not in st.session_state:
            st.session_state[key] = value


def _apply_theme_css(theme_variant: str, compact_mode: bool) -> None:
    """Apply clean, Apple-inspired light CSS without gradients, neon, or animations."""
    if theme_variant == "High-Contrast Light":
        page_bg = "#FFFFFF"
        card_bg = "#FFFFFF"
        muted_bg = "#F2F2F7"
        sidebar_bg = "#F2F2F7"
        border_color = "#C7C7CC"
        text_primary = "#111111"
        text_secondary = "#3A3A3C"
    else:
        page_bg = "#FFFFFF"
        card_bg = "#FFFFFF"
        muted_bg = "#F5F5F7"
        sidebar_bg = "#F5F5F7"
        border_color = "#E5E5EA"
        text_primary = "#1D1D1F"
        text_secondary = "#6E6E73"

    card_padding = "14px 16px" if compact_mode else "20px 22px"
    section_gap = "10px" if compact_mode else "16px"

    css = f"""
    <style>
        /* Clean light canvas and professional Apple-inspired typography */
        html, body, [data-testid="stAppViewContainer"], .stApp {{
            background-color: {page_bg} !important;
            color: {text_primary} !important;
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif !important;
        }}

        [data-testid="stHeader"] {{
            background-color: {page_bg} !important;
            border-bottom: 1px solid {border_color};
        }}

        [data-testid="stSidebar"] {{
            background-color: {sidebar_bg} !important;
            border-right: 1px solid {border_color} !important;
        }}

        [data-testid="stSidebar"] * {{
            color: {text_primary};
        }}

        /* Remove unnecessary motion/transitions */
        *, *::before, *::after {{
            animation: none !important;
            transition: none !important;
        }}

        /* Headings */
        h1, h2, h3, h4 {{
            color: {text_primary} !important;
            letter-spacing: -0.02em;
            font-weight: 600 !important;
        }}

        p, li, label, span {{
            color: {text_primary};
        }}

        .muted-text {{
            color: {text_secondary} !important;
            font-size: 0.92rem;
            line-height: 1.5;
        }}

        /* Primary solid Apple Blue buttons (no gradients, no neon) */
        button[kind="primary"], [data-testid="stBaseButton-primary"] {{
            background-color: #0071E3 !important;
            color: #FFFFFF !important;
            border: 1px solid #0071E3 !important;
            border-radius: 10px !important;
            font-weight: 500 !important;
            box-shadow: none !important;
        }}

        button[kind="primary"]:hover, [data-testid="stBaseButton-primary"]:hover {{
            background-color: #0066CC !important;
            border-color: #0066CC !important;
            color: #FFFFFF !important;
        }}

        button[kind="primary"] *, [data-testid="stBaseButton-primary"] * {{
            color: #FFFFFF !important;
        }}

        /* Secondary buttons */
        button[kind="secondary"], [data-testid="stBaseButton-secondary"] {{
            background-color: {card_bg} !important;
            color: {text_primary} !important;
            border: 1px solid {border_color} !important;
            border-radius: 10px !important;
            font-weight: 500 !important;
            box-shadow: none !important;
        }}

        button[kind="secondary"]:hover, [data-testid="stBaseButton-secondary"]:hover {{
            background-color: {muted_bg} !important;
            border-color: #B8B8BF !important;
        }}

        /* Clean inputs and selectboxes */
        [data-baseweb="select"] > div,
        [data-baseweb="input"] > div,
        .stTextInput input {{
            background-color: #FFFFFF !important;
            color: {text_primary} !important;
            border-color: {border_color} !important;
            border-radius: 10px !important;
        }}

        /* Rounded cards */
        .apple-card {{
            background-color: {card_bg};
            border: 1px solid {border_color};
            border-radius: 14px;
            padding: {card_padding};
            margin-bottom: {section_gap};
            box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
        }}

        .apple-card-muted {{
            background-color: {muted_bg};
            border: 1px solid {border_color};
            border-radius: 14px;
            padding: {card_padding};
            margin-bottom: {section_gap};
        }}

        .apple-hero {{
            background-color: {muted_bg};
            border: 1px solid {border_color};
            border-radius: 16px;
            padding: 22px 24px;
            margin-bottom: 18px;
        }}

        .warning-card {{
            background-color: #FFFBF2;
            border: 1px solid #F3D9A4;
            border-left: 4px solid #D97706;
            border-radius: 12px;
            padding: 16px 18px;
            margin-bottom: {section_gap};
            color: #4A3200;
        }}

        .safety-card {{
            background-color: #F4F8FD;
            border: 1px solid #C8DDF6;
            border-left: 4px solid #0071E3;
            border-radius: 12px;
            padding: 16px 18px;
            margin-bottom: {section_gap};
            color: {text_primary};
        }}

        /* Flat status pills */
        .status-pill {{
            display: inline-block;
            padding: 5px 14px;
            border-radius: 999px;
            font-size: 0.85rem;
            font-weight: 600;
            letter-spacing: 0.01em;
        }}

        .status-supported {{
            background-color: #E8F5E9;
            color: #1B7F37;
            border: 1px solid #B7DFBF;
        }}

        .status-unsupported {{
            background-color: #FDECEC;
            color: #B42318;
            border: 1px solid #F6C7C4;
        }}

        .status-unknown {{
            background-color: #FEF6E7;
            color: #9A6700;
            border: 1px solid #F3D9A4;
        }}

        .chip-badge {{
            display: inline-block;
            background-color: {muted_bg};
            color: {text_secondary};
            border: 1px solid {border_color};
            border-radius: 8px;
            padding: 2px 10px;
            font-size: 0.8rem;
            font-weight: 500;
            margin-right: 6px;
        }}

        /* Style native Streamlit metrics & expanders cleanly */
        [data-testid="stMetric"] {{
            background-color: {muted_bg};
            border: 1px solid {border_color};
            border-radius: 12px;
            padding: 12px 14px;
        }}

        [data-testid="stExpander"] {{
            background-color: {card_bg};
            border: 1px solid {border_color} !important;
            border-radius: 12px !important;
        }}

        /* Clean links */
        a {{
            color: #0071E3 !important;
            text-decoration: none;
        }}
        a:hover {{
            text-decoration: underline;
        }}
    </style>
    """
    st.markdown(css, unsafe_allow_html=True)


def main() -> None:
    """Configure page chrome, navigation sidebar, and route to selected page."""
    logo_img = _load_logo_image()

    st.set_page_config(
        page_title="iOS Legacy Jailbreak Assistant",
        page_icon=logo_img if logo_img is not None else "📱",
        layout="wide",
        initial_sidebar_state="expanded",
    )

    _init_session_state()
    _apply_theme_css(
        st.session_state["theme_variant"],
        st.session_state["compact_mode"],
    )

    # Sidebar brand header
    with st.sidebar:
        brand_col1, brand_col2 = st.columns([1, 3], vertical_alignment="center")
        with brand_col1:
            if logo_img is not None:
                st.image(logo_img, width=48)
            else:
                st.markdown("### 📱")
        with brand_col2:
            st.markdown("**iOS Legacy**\n\nJailbreak Assistant")
        st.divider()

    # Define clean multipage navigation
    pages = [
        st.Page("pages/dashboard.py", title="Dashboard", icon=":material/dashboard:", default=True),
        st.Page("pages/compatibility.py", title="Compatibility Checker", icon=":material/verified:"),
        st.Page("pages/device_detection.py", title="Device Connection", icon=":material/usb:"),
        st.Page("pages/jailbreak_information.py", title="Jailbreak Information", icon=":material/info:"),
        st.Page("pages/guides.py", title="Guides & Recovery", icon=":material/menu_book:"),
        st.Page("pages/settings.py", title="Settings", icon=":material/settings:"),
    ]

    page_runner = st.navigation(pages, position="sidebar")

    # Sidebar footer metadata
    with st.sidebar:
        st.divider()
        try:
            models = get_supported_models()
            meta = get_metadata()
            st.caption(f"Supported: {', '.join(models)}")
            st.caption(f"Database: v{meta.get('database_version', '1.0')}")
        except DatabaseLoadError as exc:
            st.error(f"Database error: {exc}")
        st.caption("Educational & compatibility reference only.")

    page_runner.run()


if __name__ == "__main__":
    main()

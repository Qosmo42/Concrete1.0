"""Application Settings, Cache Management, Version Info, and About page."""

from __future__ import annotations

import platform
import sys

import pandas as pd
import requests
import streamlit as st

from utils.device_checker import DatabaseLoadError, get_metadata, get_supported_models

APP_VERSION = "1.0.0"


def render_settings_page() -> None:
    """Render theme preferences, version metadata, cache clearing, and About information."""
    st.title("Settings")
    st.markdown(
        "<p class='muted-text'>Manage light theme display preferences, inspect version metadata, "
        "or clear cached session state.</p>",
        unsafe_allow_html=True,
    )

    # 1. Application Theme
    st.subheader("Application Theme")
    with st.container(border=True):
        theme_options = ["Apple Light (Default)", "High-Contrast Light"]
        current_theme = st.session_state.get("theme_variant", theme_options[0])
        theme_idx = theme_options.index(current_theme) if current_theme in theme_options else 0

        col_t1, col_t2 = st.columns([2, 1], vertical_alignment="center")
        with col_t1:
            chosen_theme = st.selectbox(
                "Light Theme Variant",
                options=theme_options,
                index=theme_idx,
                help="Uses a clean white background with Apple-inspired minimal cards and blue primary buttons.",
            )
        with col_t2:
            compact_mode = st.toggle(
                "Compact Card Spacing",
                value=st.session_state.get("compact_mode", False),
            )

        if chosen_theme != st.session_state.get("theme_variant") or compact_mode != st.session_state.get("compact_mode"):
            st.session_state["theme_variant"] = chosen_theme
            st.session_state["compact_mode"] = compact_mode
            st.rerun()

        st.caption(
            "Design standard: Clean light theme, white background, solid blue primary controls, no neon or gradients."
        )

    # 2. Application Information & Version Information
    try:
        metadata = get_metadata()
        supported_models = get_supported_models()
    except DatabaseLoadError as exc:
        metadata = {}
        supported_models = []
        st.error(f"Could not read database metadata: {exc}")

    info_col1, info_col2 = st.columns(2, gap="medium")

    with info_col1:
        st.subheader("Application Information")
        st.markdown(
            f"""
            <div class="apple-card">
                <p style="margin:4px 0;"><strong>Application Name:</strong> iOS Legacy Jailbreak Assistant</p>
                <p style="margin:4px 0;"><strong>Supported Models:</strong> {", ".join(supported_models) if supported_models else "Unavailable"}</p>
                <p style="margin:4px 0;"><strong>Database Source:</strong> <code>database/compatibility.json</code></p>
                <p style="margin:4px 0;"><strong>Host Operating System:</strong> {platform.system()} {platform.release()}</p>
            </div>
            """,
            unsafe_allow_html=True,
        )

    with info_col2:
        st.subheader("Version Information")
        version_rows = [
            {"Component": "Application Version", "Version": APP_VERSION},
            {"Component": "Compatibility DB Version", "Version": metadata.get("database_version", "Unknown")},
            {"Component": "DB Schema Version", "Version": metadata.get("schema_version", "Unknown")},
            {"Component": "DB Last Verified", "Version": metadata.get("last_verified", "Unknown")},
            {"Component": "Python Runtime", "Version": sys.version.split()[0]},
            {"Component": "Streamlit", "Version": st.__version__},
            {"Component": "Pandas", "Version": pd.__version__},
            {"Component": "Requests", "Version": requests.__version__},
        ]
        st.dataframe(pd.DataFrame(version_rows), width="stretch", hide_index=True)

    # 3. Clear Application Cache
    st.subheader("Clear Application Cache")
    with st.container(border=True):
        st.write(
            "Clear Streamlit cached data/resources and reset saved compatibility/USB scan selections."
        )
        c_btn1, c_btn2 = st.columns(2)
        with c_btn1:
            if st.button("Clear Cache Only", type="primary", width="stretch"):
                st.cache_data.clear()
                st.cache_resource.clear()
                st.success("Application data and resource caches cleared.")
        with c_btn2:
            if st.button("Clear Cache & Reset Session State", width="stretch"):
                st.cache_data.clear()
                st.cache_resource.clear()
                for key in [
                    "last_compatibility_result",
                    "last_usb_scan",
                    "guide_warning_acknowledged",
                ]:
                    st.session_state[key] = None if key != "guide_warning_acknowledged" else False
                st.session_state["selected_model"] = "iPhone 6s"
                st.session_state["selected_ios"] = "15.8.8"
                st.success("Caches and session selections have been reset.")

    # 4. About Section
    st.subheader("About")
    st.markdown(
        """
        <div class="apple-card">
            <p style="margin-top:0;">
                <strong>iOS Legacy Jailbreak Assistant</strong> is an educational desktop-friendly Streamlit tool
                designed to help users safely identify legacy iPhone hardware (iPhone 5, iPhone 5s, iPhone 6, and iPhone 6s),
                verify exact iOS version compatibility, review established tool limitations, and follow safe backup
                and recovery practices.
            </p>
            <p class="muted-text" style="margin-bottom:8px;">
                <strong>Responsible Use Policy:</strong> This application does not perform exploits, modify devices,
                or bypass passcodes, Activation Lock, or any Apple security protections.
            </p>
            <p class="muted-text" style="margin-bottom:0;">
                Primary Community References:
                <a href="https://ios.cfw.guide/" target="_blank">ios.cfw.guide</a> &middot;
                <a href="https://checkra.in/" target="_blank">checkra.in</a> &middot;
                <a href="https://palera.in/" target="_blank">palera.in</a> &middot;
                <a href="https://appledb.dev/" target="_blank">appledb.dev</a> &middot;
                <a href="https://github.com/LukeZGD/Legacy-iOS-Kit" target="_blank">Legacy iOS Kit</a>
            </p>
        </div>
        """,
        unsafe_allow_html=True,
    )


render_settings_page()

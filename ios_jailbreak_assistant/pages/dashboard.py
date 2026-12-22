"""Main Dashboard page for iOS Legacy Jailbreak Assistant."""

from __future__ import annotations

import html
from pathlib import Path

from PIL import Image
import pandas as pd
import streamlit as st

from utils.compatibility_checker import check_compatibility, get_jailbreak_tools
from utils.device_checker import (
    DatabaseLoadError,
    get_all_devices_summary,
    get_device_info,
    get_supported_models,
)

LOGO_PATH = Path(__file__).resolve().parent.parent / "assets" / "logo.png"


def _status_badge_html(status: str) -> str:
    """Return a clean flat status pill HTML snippet."""
    safe_status = html.escape(status)
    if status == "Supported":
        css_class = "status-supported"
    elif status == "Not Supported":
        css_class = "status-unsupported"
    else:
        css_class = "status-unknown"
    return f'<span class="status-pill {css_class}">{safe_status}</span>'


def render_dashboard() -> None:
    """Render the main dashboard overview and quick compatibility checker."""
    try:
        supported_models = get_supported_models()
        device_rows = get_all_devices_summary()
    except DatabaseLoadError as exc:
        st.error(f"Unable to load compatibility database: {exc}")
        return

    # 1. Application Name & Logo Hero
    hero_col_logo, hero_col_text = st.columns([1, 7], vertical_alignment="center")
    with hero_col_logo:
        if LOGO_PATH.exists():
            try:
                st.image(Image.open(LOGO_PATH), width=76)
            except OSError:
                st.markdown("## 📱")
        else:
            st.markdown("## 📱")
    with hero_col_text:
        st.title("iOS Legacy Jailbreak Assistant")
        st.markdown(
            "<p class='muted-text'>Educational device identification, verified compatibility lookup, "
            "and safe preparation guide for legacy Apple iPhone models.</p>",
            unsafe_allow_html=True,
        )

    # 2. Supported iPhone Models Section
    st.subheader("Supported iPhone Models")
    model_cols = st.columns(len(supported_models))
    for col, model_name in zip(model_cols, supported_models):
        info = get_device_info(model_name) or {}
        with col:
            identifiers = ", ".join(info.get("model_identifiers", []))
            st.markdown(
                f"""
                <div class="apple-card">
                    <div style="font-weight:600;font-size:1.05rem;margin-bottom:6px;">{html.escape(model_name)}</div>
                    <div class="muted-text" style="font-size:0.86rem;">
                        <strong>Chipset:</strong> {html.escape(info.get("chipset", "Unknown"))}<br>
                        <strong>Architecture:</strong> {html.escape(info.get("architecture", "Unknown"))}<br>
                        <strong>Official iOS:</strong> {html.escape(info.get("min_ios", "?"))} – {html.escape(info.get("max_ios", "?"))}<br>
                        <strong>IDs:</strong> {html.escape(identifiers)}
                    </div>
                </div>
                """,
                unsafe_allow_html=True,
            )

    # 3. Quick Device Compatibility Checker + Current iOS Version Card
    left_col, right_col = st.columns([3, 2], gap="medium")

    with left_col:
        st.subheader("Quick Device Compatibility Checker")
        with st.container(border=True):
            default_model = st.session_state.get("selected_model", supported_models[-1])
            model_index = supported_models.index(default_model) if default_model in supported_models else 0

            selected_model = st.selectbox(
                "Select iPhone Model",
                options=supported_models,
                index=model_index,
                key="dash_model_select",
            )
            device_info = get_device_info(selected_model) or {}
            common_versions = device_info.get("common_ios_versions", [])

            quick_col1, quick_col2 = st.columns(2)
            with quick_col1:
                preset_choice = st.selectbox(
                    "Common iOS Version",
                    options=["Custom input"] + common_versions,
                    index=0,
                    key="dash_preset_select",
                    help="Pick a common version or leave on 'Custom input' to enter any version.",
                )
            with quick_col2:
                prev_dash_model = st.session_state.get("_dash_prev_model")
                prev_dash_preset = st.session_state.get("_dash_prev_preset")
                if "dash_ios_input" not in st.session_state or prev_dash_model != selected_model:
                    st.session_state["dash_ios_input"] = (
                        preset_choice
                        if preset_choice != "Custom input"
                        else device_info.get("max_ios", "")
                    )
                elif prev_dash_preset != preset_choice and preset_choice != "Custom input":
                    st.session_state["dash_ios_input"] = preset_choice
                st.session_state["_dash_prev_model"] = selected_model
                st.session_state["_dash_prev_preset"] = preset_choice

                entered_ios = st.text_input(
                    "Current iOS Version",
                    key="dash_ios_input",
                    placeholder="e.g., 12.5.7 or 15.8.8",
                    help="Check Settings > General > About > Version on your iPhone.",
                )

            if st.button("Check Compatibility", type="primary", width="stretch"):
                try:
                    result = check_compatibility(selected_model, entered_ios)
                    st.session_state["selected_model"] = selected_model
                    st.session_state["selected_ios"] = result["ios_version"]
                    st.session_state["last_compatibility_result"] = result
                except ValueError as exc:
                    st.session_state["last_compatibility_result"] = None
                    st.error(str(exc))

            # Display active compatibility result or quick guidance
            active_result = st.session_state.get("last_compatibility_result")
            if active_result:
                badge = _status_badge_html(active_result["status"])
                st.markdown(
                    f"""
                    <div class="apple-card-muted" style="margin-top:12px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
                            <strong>{html.escape(active_result["device_model"])} &middot; iOS {html.escape(active_result["ios_version"])}</strong>
                            {badge}
                        </div>
                        <div class="muted-text" style="font-size:0.9rem;">
                            <strong>Chipset:</strong> {html.escape(active_result["chipset"])}<br>
                            <strong>Method:</strong> {html.escape(active_result["relevant_method"])}<br>
                            <strong>Notes:</strong> {html.escape(active_result["explanation"])}
                        </div>
                    </div>
                    """,
                    unsafe_allow_html=True,
                )
                st.markdown(
                    f"[Open Official Source Documentation]({active_result['source_url']})"
                )

    with right_col:
        st.subheader("Current iOS Version Context")
        active_model = st.session_state.get("selected_model", "iPhone 6s")
        active_ios = st.session_state.get("selected_ios", "15.8.8")
        active_info = get_device_info(active_model) or {}

        st.metric(label=f"Selected Device ({active_model})", value=f"iOS {active_ios}")
        st.metric(
            label=f"Latest Official Release ({active_model})",
            value=f"iOS {active_info.get('max_ios', 'Unknown')}",
        )
        st.markdown(
            """
            <div class="apple-card-muted">
                <strong>Where to verify on your iPhone</strong>
                <p class="muted-text" style="margin:6px 0 0 0;">
                    Open <strong>Settings &gt; General &gt; About</strong> and verify both
                    <strong>Model Name</strong> and <strong>iOS / Software Version</strong>.
                    Compatibility is never assumed from the iPhone model alone.
                </p>
            </div>
            """,
            unsafe_allow_html=True,
        )

    # 4. Available Jailbreak Information Overview
    st.subheader("Available Jailbreak Information")
    tools = get_jailbreak_tools()
    highlight_ids = {"checkra1n", "palera1n", "dopamine", "amethyst", "socket", "legacy_32bit_resources"}
    highlighted_tools = [t for t in tools if t.get("id") in highlight_ids]

    jb_rows = []
    for tool in highlighted_tools:
        jb_rows.append(
            {
                "Tool": tool.get("name", ""),
                "Category": tool.get("category", ""),
                "Supported Devices (Legacy Set)": ", ".join(tool.get("supported_devices", [])),
                "iOS Versions": tool.get("supported_ios_versions", ""),
                "Official Source": tool.get("official_url", ""),
            }
        )
    st.dataframe(
        pd.DataFrame(jb_rows),
        width="stretch",
        hide_index=True,
        column_config={
            "Official Source": st.column_config.LinkColumn("Official Source"),
        },
    )

    # 5. Important Warnings & Quick Troubleshooting
    warn_col, trouble_col = st.columns(2, gap="medium")

    with warn_col:
        st.subheader("Important Warnings")
        st.markdown(
            """
            <div class="warning-card">
                <strong>Read Before Modifying Any Device</strong>
                <ul style="margin:8px 0 0 18px;padding:0;line-height:1.55;">
                    <li><strong>Back up first:</strong> Create a full encrypted local backup on your computer before proceeding.</li>
                    <li><strong>Exact iOS version matters:</strong> Never assume a tool works based solely on your iPhone model.</li>
                    <li><strong>Windows host limits:</strong> checkra1n and palera1n have no native Windows app and require macOS, Linux, or a bootable USB environment.</li>
                    <li><strong>Security integrity:</strong> This assistant is educational only and never bypasses passcodes or Activation Lock.</li>
                </ul>
            </div>
            """,
            unsafe_allow_html=True,
        )

    with trouble_col:
        st.subheader("Quick Troubleshooting")
        with st.expander("checkra1n / palera1n fails on Windows or inside a VM"):
            st.write(
                "Virtual machines (VirtualBox, VMware, WSL) cannot pass low-level DFU USB handoffs reliably. "
                "Boot natively into Linux or use an official live USB tool such as checkn1x / palen1x."
            )
        with st.expander("iPhone 5s freezes at 'Right Before Trigger' in checkra1n"):
            st.write(
                "Apple A7 devices are officially unsupported on the Linux build of checkra1n. "
                "Use macOS with a direct USB-A to Lightning cable or consider sideloading Amethyst on iOS 12.0–12.5.8."
            )
        with st.expander("USB Device Detection shows generic 'Apple iPhone' instead of model"):
            st.write(
                "Standard USB descriptors only expose Apple Vendor ID (0x05AC) and device mode (Normal, Recovery, DFU). "
                "Check Settings > General > About on your device for the exact model and iOS version."
            )
        with st.expander("Device summary table", expanded=False):
            st.dataframe(pd.DataFrame(device_rows), width="stretch", hide_index=True)


render_dashboard()

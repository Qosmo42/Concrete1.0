"""Device Compatibility Checker page."""

from __future__ import annotations

import html

import pandas as pd
import streamlit as st

from utils.compatibility_checker import (
    check_compatibility,
    get_compatibility_matrix_rows,
    verify_source_url,
)
from utils.device_checker import DatabaseLoadError, get_device_info, get_supported_models


def _render_status_pill(status: str) -> str:
    """Return flat CSS pill HTML for the three compatibility statuses."""
    safe_status = html.escape(status)
    if status == "Supported":
        cls = "status-supported"
    elif status == "Not Supported":
        cls = "status-unsupported"
    else:
        cls = "status-unknown"
    return f'<span class="status-pill {cls}">{safe_status}</span>'


def render_compatibility_page() -> None:
    """Render the Device Compatibility Checker form, results, and matrix."""
    st.title("Device Compatibility Checker")
    st.markdown(
        "<p class='muted-text'>Verify whether a specific iPhone model and exact iOS version are "
        "compatible with established jailbreak methods. Compatibility is never assumed from the "
        "device model alone.</p>",
        unsafe_allow_html=True,
    )

    try:
        supported_models = get_supported_models()
    except DatabaseLoadError as exc:
        st.error(f"Compatibility database error: {exc}")
        return

    default_model = st.session_state.get("selected_model", supported_models[-1])
    model_idx = supported_models.index(default_model) if default_model in supported_models else 0

    # Input controls
    col_model, col_mode = st.columns([1, 1], gap="medium")
    with col_model:
        selected_model = st.selectbox(
            "Device Model",
            options=supported_models,
            index=model_idx,
            help="Supported legacy models: iPhone 5, iPhone 5s, iPhone 6, iPhone 6s.",
        )

    device_info = get_device_info(selected_model) or {}
    common_versions = device_info.get("common_ios_versions", [])

    with col_mode:
        input_method = st.radio(
            "iOS Version Input Mode",
            options=["Select from common versions", "Enter iOS version manually"],
            horizontal=True,
        )

    with st.form("compatibility_checker_form", clear_on_submit=False):
        if input_method == "Select from common versions":
            default_ios = st.session_state.get("selected_ios", device_info.get("max_ios", ""))
            preset_idx = common_versions.index(default_ios) if default_ios in common_versions else len(common_versions) - 1
            ios_version_input = st.selectbox(
                "iOS Version",
                options=common_versions,
                index=max(0, preset_idx),
                help="Switch to manual input above to test any custom or unlisted iOS version.",
            )
        else:
            if "compat_manual_ios_input" not in st.session_state:
                st.session_state["compat_manual_ios_input"] = st.session_state.get(
                    "selected_ios", device_info.get("max_ios", "")
                )
            ios_version_input = st.text_input(
                "iOS Version",
                key="compat_manual_ios_input",
                placeholder="e.g., 10.3.4, 12.5.8, 14.8.1, 15.8.8",
                help="Enter your exact version from Settings > General > About > Version.",
            )

        submitted = st.form_submit_button(
            "Verify Compatibility",
            type="primary",
            width="stretch",
        )

    if submitted:
        try:
            result = check_compatibility(selected_model, ios_version_input)
            st.session_state["selected_model"] = selected_model
            st.session_state["selected_ios"] = result["ios_version"]
            st.session_state["last_compatibility_result"] = result
        except ValueError as exc:
            st.session_state["last_compatibility_result"] = None
            st.error(str(exc))

    # Render detailed verification result
    result = st.session_state.get("last_compatibility_result")
    if result:
        st.subheader("Compatibility Result")
        pill_html = _render_status_pill(result["status"])

        st.markdown(
            f"""
            <div class="apple-card">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
                    <div>
                        <div style="font-size:1.2rem;font-weight:600;">{html.escape(result["device_model"])}</div>
                        <div class="muted-text">iOS {html.escape(result["ios_version"])} &middot; {html.escape(result["chipset"])} ({html.escape(result["architecture"])})</div>
                    </div>
                    {pill_html}
                </div>
                <hr style="border:none;border-top:1px solid #E5E5EA;margin:12px 0;">
                <p style="margin:6px 0;"><strong>Device Model:</strong> {html.escape(result["device_model"])}</p>
                <p style="margin:6px 0;"><strong>iOS Version:</strong> {html.escape(result["ios_version"])}</p>
                <p style="margin:6px 0;"><strong>Chipset:</strong> {html.escape(result["chipset"])}</p>
                <p style="margin:6px 0;"><strong>Compatibility Status:</strong> {html.escape(result["status"])}</p>
                <p style="margin:6px 0;"><strong>Relevant Jailbreak Method:</strong> {html.escape(result["relevant_method"])}</p>
                <p style="margin:6px 0;"><strong>Summary:</strong> {html.escape(result["explanation"])}</p>
            </div>
            """,
            unsafe_allow_html=True,
        )

        doc_col1, doc_col2 = st.columns([3, 1], vertical_alignment="center")
        with doc_col1:
            st.markdown(f"**Source Documentation:** [{result['source_url']}]({result['source_url']})")
        with doc_col2:
            if st.button("Check Link Status", width="stretch"):
                with st.spinner("Checking official documentation URL..."):
                    check = verify_source_url(result["source_url"])
                if check["reachable"]:
                    st.success(f"Online (HTTP {check['status_code']})")
                else:
                    st.warning(f"Could not verify online: {check['error']}")

        if result.get("tools"):
            st.markdown("#### Matched Tool Details")
            for tool in result["tools"]:
                with st.expander(f"{tool['name']} — {tool['jailbreak_type']}", expanded=True):
                    st.write(f"**OS Requirements:** {', '.join(tool.get('os_requirements', []))}")
                    st.write(f"**Official Documentation:** {tool.get('official_url', '')}")
                    if tool.get("limitations"):
                        st.write("**Known Limitations:**")
                        for lim in tool["limitations"]:
                            st.write(f"- {lim}")

        if result.get("warnings"):
            st.markdown(
                "<div class='warning-card'><strong>Important Notes & Caveats</strong><ul style='margin:6px 0 0 18px;padding:0;'>"
                + "".join(f"<li>{html.escape(w)}</li>" for w in result["warnings"])
                + "</ul></div>",
                unsafe_allow_html=True,
            )

    # Full Compatibility Matrix Table
    st.divider()
    st.subheader("Verified Compatibility Reference Table")
    filter_choice = st.selectbox(
        "Filter Reference Table by Device",
        options=["All"] + supported_models,
        index=0,
    )
    matrix_rows = get_compatibility_matrix_rows(device_filter=filter_choice)
    st.dataframe(
        pd.DataFrame(matrix_rows),
        width="stretch",
        hide_index=True,
        column_config={
            "Documentation": st.column_config.LinkColumn("Documentation"),
        },
    )


render_compatibility_page()

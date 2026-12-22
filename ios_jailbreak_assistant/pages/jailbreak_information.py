"""Educational Jailbreak Information module."""

from __future__ import annotations

import html

import pandas as pd
import streamlit as st

from utils.compatibility_checker import (
    get_jailbreak_tools,
    get_tool_categories,
    verify_source_url,
)
from utils.device_checker import DatabaseLoadError


def render_jailbreak_information_page() -> None:
    """Display verified educational details for jailbreak tools and legacy resources."""
    st.title("Jailbreak Information")
    st.markdown(
        "<p class='muted-text'>Educational overview of established jailbreak tools, hardware "
        "limitations, host OS requirements, and official community documentation.</p>",
        unsafe_allow_html=True,
    )

    try:
        categories = ["All"] + get_tool_categories()
        all_tools = get_jailbreak_tools()
    except DatabaseLoadError as exc:
        st.error(f"Unable to load jailbreak tool database: {exc}")
        return

    # Highlighted notice explaining palera1n and checkra1n boundaries clearly
    st.markdown(
        """
        <div class="safety-card">
            <strong>Key Device Limitation Note (checkra1n vs. palera1n vs. Legacy Tools)</strong>
            <p class="muted-text" style="margin:6px 0 0 0;">
                <strong>palera1n</strong> requires <strong>iOS 15.0 or higher</strong>, so among the four
                supported legacy models it only applies to the <strong>iPhone 6s</strong> (iOS 15.0–15.8.8).
                It does <strong>not</strong> support the iPhone 5, iPhone 5s, or iPhone 6 because they stopped
                at iOS 10.3.4 or iOS 12.5.8. Meanwhile, <strong>checkra1n</strong> covers iOS 12.0–14.8.1 on
                A7–A11 (iPhone 5s, 6, and 6s up to 14.8.1), and <strong>iPhone 5</strong> (32-bit A6) uses
                dedicated 32-bit tools such as <strong>Socket</strong>, <strong>Carbon</strong>,
                <strong>Lyncis</strong>, and <strong>Aquila</strong>.
            </p>
        </div>
        """,
        unsafe_allow_html=True,
    )

    filter_col1, filter_col2 = st.columns([1, 2])
    with filter_col1:
        selected_category = st.selectbox("Filter by Category", options=categories, index=0)
    with filter_col2:
        search_query = st.text_input(
            "Search Tools, Devices, or iOS Versions",
            placeholder="e.g., checkra1n, palera1n, iPhone 5, iOS 15, macOS",
        ).strip().lower()

    filtered_tools = get_jailbreak_tools(category=selected_category)
    if search_query:
        filtered_tools = [
            tool
            for tool in filtered_tools
            if search_query in tool.get("name", "").lower()
            or search_query in tool.get("supported_ios_versions", "").lower()
            or any(search_query in dev.lower() for dev in tool.get("supported_devices", []))
            or any(search_query in os_req.lower() for os_req in tool.get("os_requirements", []))
            or any(search_query in lim.lower() for lim in tool.get("limitations", []))
        ]

    if not filtered_tools:
        st.info("No tools matched your search filter. Try clearing the search box.")
        return

    # Quick comparison table
    table_rows = [
        {
            "Tool Name": t.get("name", ""),
            "Type": t.get("jailbreak_type", ""),
            "Supported Devices": "; ".join(t.get("supported_devices", [])),
            "Supported iOS Versions": t.get("supported_ios_versions", ""),
            "Official Documentation": t.get("official_url", ""),
        }
        for t in filtered_tools
    ]
    st.dataframe(
        pd.DataFrame(table_rows),
        width="stretch",
        hide_index=True,
        column_config={
            "Official Documentation": st.column_config.LinkColumn("Official Documentation"),
        },
    )

    st.subheader("Detailed Tool Breakdown")
    for tool in filtered_tools:
        tool_name = tool.get("name", "Unknown Tool")
        category = tool.get("category", "")
        jb_type = tool.get("jailbreak_type", "")
        supported_devices = tool.get("supported_devices", [])
        supported_ios = tool.get("supported_ios_versions", "")
        os_reqs = tool.get("os_requirements", [])
        official_url = tool.get("official_url", "")
        guide_url = tool.get("guide_url", "")
        limitations = tool.get("limitations", [])

        st.markdown(
            f"""
            <div class="apple-card">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
                    <span style="font-size:1.15rem;font-weight:600;">{html.escape(tool_name)}</span>
                    <span class="chip-badge">{html.escape(category)}</span>
                </div>
                <p style="margin:4px 0;"><strong>Method / Architecture:</strong> {html.escape(jb_type)}</p>
                <p style="margin:4px 0;"><strong>Supported Devices:</strong> {html.escape(", ".join(supported_devices))}</p>
                <p style="margin:4px 0;"><strong>Supported iOS Versions:</strong> {html.escape(supported_ios)}</p>
                <p style="margin:4px 0;"><strong>Operating System Requirements:</strong> {html.escape(" | ".join(os_reqs))}</p>
                <p style="margin:4px 0;"><strong>Official Documentation URL:</strong> <a href="{html.escape(official_url)}" target="_blank">{html.escape(official_url)}</a></p>
            </div>
            """,
            unsafe_allow_html=True,
        )

        col_lim, col_check = st.columns([4, 1], vertical_alignment="top")
        with col_lim:
            with st.expander(f"Known Limitations & Guide Link — {tool_name}"):
                for lim in limitations:
                    st.write(f"- {lim}")
                if guide_url and guide_url != official_url:
                    st.markdown(f"**Step-by-step Guide:** [{guide_url}]({guide_url})")
        with col_check:
            if st.button("Verify URL", key=f"verify_{tool.get('id', tool_name)}", width="stretch"):
                res = verify_source_url(official_url)
                if res["reachable"]:
                    st.success(f"HTTP {res['status_code']}")
                else:
                    st.warning(f"Offline / {res['error']}")


render_jailbreak_information_page()

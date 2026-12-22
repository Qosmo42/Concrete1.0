"""Optional Safe USB Device Connection & Identification page."""

from __future__ import annotations

import html

import pandas as pd
import streamlit as st

from utils.usb_detector import detect_apple_usb_devices


def render_device_detection_page() -> None:
    """Render safe USB detection status and detected Apple USB descriptors."""
    st.title("Device Connection")
    st.markdown(
        "<p class='muted-text'>Optional read-only USB inspection to check whether an Apple iPhone "
        "is connected in Normal, Recovery, or DFU mode.</p>",
        unsafe_allow_html=True,
    )

    st.markdown(
        """
        <div class="safety-card">
            <strong>Security &amp; Privacy Boundaries</strong>
            <p class="muted-text" style="margin:6px 0 0 0;">
                This module performs strictly passive, read-only USB descriptor checks via
                <code>pyusb</code> and <code>libusb-package</code>. It never bypasses passcodes,
                Activation Lock, Trust prompts, or Apple security protections.
            </p>
        </div>
        """,
        unsafe_allow_html=True,
    )

    scan_col1, scan_col2 = st.columns([1, 3], vertical_alignment="center")
    with scan_col1:
        if st.button("Scan USB Devices", type="primary", width="stretch"):
            st.session_state["last_usb_scan"] = detect_apple_usb_devices()
    with scan_col2:
        st.caption(
            "Connect your iPhone with a reliable USB-A to Lightning cable and tap Scan USB Devices."
        )

    # Run an initial safe scan if none has been run yet during this session.
    if st.session_state.get("last_usb_scan") is None:
        st.session_state["last_usb_scan"] = detect_apple_usb_devices()

    scan_result = st.session_state["last_usb_scan"]
    status = scan_result.get("connection_status", "Unknown")

    if status == "Connected":
        pill = '<span class="status-pill status-supported">Connected</span>'
    elif status == "Not Connected":
        pill = '<span class="status-pill status-unknown">No iPhone Detected</span>'
    else:
        pill = f'<span class="status-pill status-unsupported">{html.escape(status)}</span>'

    st.markdown(
        f"""
        <div class="apple-card">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                <div>
                    <div style="font-weight:600;font-size:1.05rem;">USB Connection Status</div>
                    <div class="muted-text">
                        USB Backend: {html.escape(scan_result.get("backend_name", "Unknown"))} &middot;
                        Total USB Devices Scanned: {scan_result.get("total_usb_devices_scanned", 0)} &middot;
                        Apple Devices Found: {scan_result.get("apple_devices_count", 0)}
                    </div>
                </div>
                {pill}
            </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

    if scan_result.get("error"):
        st.warning(scan_result["error"])

    detected_devices = scan_result.get("devices", [])
    if detected_devices:
        st.subheader("Detected Apple USB Device(s)")
        for idx, dev in enumerate(detected_devices, start=1):
            st.markdown(
                f"""
                <div class="apple-card">
                    <div style="font-weight:600;font-size:1.02rem;margin-bottom:8px;">
                        Apple Device #{idx} &mdash; {html.escape(dev["connection_mode"])}
                    </div>
                    <p style="margin:4px 0;"><strong>Connection Status:</strong> Connected</p>
                    <p style="margin:4px 0;"><strong>Detected Model / Hint:</strong> {html.escape(dev["detected_model"])}</p>
                    <p style="margin:4px 0;"><strong>USB Product Name:</strong> {html.escape(dev["product_name"])}</p>
                    <p style="margin:4px 0;"><strong>Manufacturer:</strong> {html.escape(dev["manufacturer"])}</p>
                    <p style="margin:4px 0;"><strong>Vendor ID / Product ID:</strong> {html.escape(dev["vendor_id"])} / {html.escape(dev["product_id"])}</p>
                    <p style="margin:4px 0;"><strong>USB Bus Location:</strong> {html.escape(dev["bus_address"])}</p>
                    <p class="muted-text" style="margin:6px 0 0 0;">{html.escape(dev["descriptor_note"])}</p>
                </div>
                """,
                unsafe_allow_html=True,
            )

        df = pd.DataFrame(detected_devices).rename(
            columns={
                "vendor_id": "Vendor ID",
                "product_id": "Product ID",
                "manufacturer": "Manufacturer",
                "product_name": "Product Name",
                "detected_model": "Detected Model",
                "connection_mode": "Connection Mode",
                "bus_address": "Bus / Address",
                "descriptor_note": "Descriptor Note",
            }
        )
        st.dataframe(df, width="stretch", hide_index=True)
    else:
        st.markdown(
            """
            <div class="apple-card-muted">
                <strong>No Apple iPhone detected over USB</strong>
                <ul style="margin:8px 0 0 18px;padding:0;line-height:1.55;">
                    <li>Confirm the Lightning cable is securely plugged into a native USB port (avoid unpowered hubs).</li>
                    <li>Unlock the iPhone and tap <strong>Trust</strong> if prompted by iOS.</li>
                    <li>On Windows, install <strong>Apple Devices</strong> or <strong>iTunes</strong> so the Apple Mobile Device USB Driver is available.</li>
                    <li>Note: Even without an iPhone attached, you can check compatibility manually on the <strong>Compatibility Checker</strong> page.</li>
                </ul>
            </div>
            """,
            unsafe_allow_html=True,
        )

    st.subheader("Technical & Identification Notes")
    for note in scan_result.get("notes", []):
        st.write(f"- {note}")


render_device_detection_page()

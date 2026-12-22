"""Step-by-Step Educational Guides, Checklist, Recovery & Troubleshooting page."""

from __future__ import annotations

import streamlit as st


def render_guides_page() -> None:
    """Render educational preparation steps, recovery instructions, and troubleshooting."""
    st.title("Guides & Recovery")
    st.markdown(
        "<p class='muted-text'>Step-by-step educational preparation checklist, backup guidance, "
        "recovery procedures, and common troubleshooting notes.</p>",
        unsafe_allow_html=True,
    )

    # Mandatory pre-procedure warning before proceeding
    st.markdown(
        """
        <div class="warning-card">
            <strong>Important Safety Warning — Read Before Proceeding</strong>
            <ul style="margin:8px 0 0 18px;padding:0;line-height:1.55;">
                <li>Modifying system software carries risk, including boot loops or needing a full DFU restore.</li>
                <li>Never run untrusted tools, modified IPAs, or third-party re-packaged binaries outside official repositories linked on <strong>ios.cfw.guide</strong>.</li>
                <li>Do not attempt any tool until you have verified your exact device model and iOS version.</li>
                <li>This guide is strictly educational and does not cover bypassing Activation Lock, MDM, or device passcodes.</li>
            </ul>
        </div>
        """,
        unsafe_allow_html=True,
    )

    acknowledged = st.checkbox(
        "I have read the warning above and understand I should back up my device and verify exact compatibility first.",
        value=st.session_state.get("guide_warning_acknowledged", False),
    )
    st.session_state["guide_warning_acknowledged"] = acknowledged

    if not acknowledged:
        st.info("Check the acknowledgement box above to reveal the full step-by-step educational guide.")
        return

    # 1. Before-You-Start Checklist
    st.subheader("1. Before-You-Start Checklist")
    with st.container(border=True):
        c1 = st.checkbox("Confirmed exact iPhone model (iPhone 5, 5s, 6, or 6s) and hardware identifier")
        c2 = st.checkbox("Confirmed exact iOS version under Settings > General > About > Version")
        c3 = st.checkbox("Battery charged to at least 60% (or connected to reliable power)")
        c4 = st.checkbox("Using a genuine or MFi-certified USB-A to Lightning cable connected directly to the computer")
        c5 = st.checkbox("Completed a full local device backup before attempting any changes")
        c6 = st.checkbox("Verified exact tool compatibility on the Compatibility Checker page & ios.cfw.guide")
        completed_count = sum([c1, c2, c3, c4, c5, c6])
        st.progress(completed_count / 6, text=f"Preparation Checklist: {completed_count}/6 completed")

    # 2. Backup Recommendations
    st.subheader("2. Backup Recommendations")
    st.markdown(
        """
        <div class="apple-card">
            <ul style="margin:0 0 0 18px;padding:0;line-height:1.6;">
                <li><strong>Windows (Apple Devices app or iTunes):</strong> Connect your iPhone, tap <em>Trust</em> on the device, select <strong>Back Up Now</strong>, and enable <strong>Encrypt local backup</strong> so passwords and Health data are preserved.</li>
                <li><strong>macOS (Finder):</strong> Open Finder, select your iPhone in the sidebar, enable encrypted local backup, and click <strong>Back Up Now</strong>.</li>
                <li><strong>iCloud Backup (Secondary):</strong> Go to <em>Settings &gt; [Your Name] &gt; iCloud &gt; iCloud Backup</em> as an extra safeguard, though local encrypted backups are faster and more reliable for restores.</li>
                <li><strong>SHSH Blobs (Advanced Legacy Users):</strong> Tools like <em>Legacy iOS Kit</em> (macOS/Linux) can save onboard SHSH blobs on supported legacy firmware prior to restoring.</li>
            </ul>
        </div>
        """,
        unsafe_allow_html=True,
    )

    # 3. Device Compatibility Verification & Tool Requirements
    col_ver, col_req = st.columns(2, gap="medium")
    with col_ver:
        st.subheader("3. Device Compatibility Verification")
        st.markdown(
            """
            <div class="apple-card">
                <ol style="margin:0 0 0 18px;padding:0;line-height:1.6;">
                    <li>Open <strong>Settings &gt; General &gt; About</strong> on your iPhone.</li>
                    <li>Note the exact <strong>Model Name</strong> and <strong>Software Version</strong> (e.g., 10.3.4, 12.5.8, or 15.8.8).</li>
                    <li>Check the <strong>Compatibility Checker</strong> page in this app to verify supported tools.</li>
                    <li>Always follow the exact walkthrough on <a href="https://ios.cfw.guide/" target="_blank">ios.cfw.guide</a> for that version.</li>
                </ol>
            </div>
            """,
            unsafe_allow_html=True,
        )

    with col_req:
        st.subheader("4. Tool & Host OS Requirements")
        st.markdown(
            """
            <div class="apple-card">
                <ul style="margin:0 0 0 18px;padding:0;line-height:1.6;">
                    <li><strong>checkra1n / palera1n:</strong> Native macOS or Linux only. Windows users must boot a dedicated live Linux USB (<code>checkn1x</code> or <code>palen1x</code>); VMs and WSL do not work.</li>
                    <li><strong>Sideloaded IPAs (Socket, Amethyst, Electra, Taurine, kok3shi9):</strong> Works on Windows, macOS, or Linux via Sideloadly or PlumeImpactor.</li>
                    <li><strong>Dopamine (iPhone 6s iOS 15):</strong> Best installed permanently via TrollStore.</li>
                    <li><strong>Safari WebKit Tools (Carbon, Lyncis, TotallyNotSpyware):</strong> Executed directly in Safari on-device.</li>
                </ul>
            </div>
            """,
            unsafe_allow_html=True,
        )

    # 5. Recovery Instructions
    st.subheader("5. Recovery & Exit DFU Instructions")
    st.markdown(
        """
        <div class="apple-card">
            <p><strong>Force Restart (All 4 Supported Models: iPhone 5, 5s, 6, and 6s):</strong></p>
            <p class="muted-text">
                All four of these legacy models use a physical Home button connected directly to the restart circuit:
                press and hold <strong>both the Home button and the Power (Sleep/Wake) button</strong> together for
                about 10–15 seconds until the Apple logo appears, then release.
            </p>
            <p style="margin-top:10px;"><strong>Entering Recovery Mode Safely:</strong></p>
            <ol style="margin:4px 0 0 18px;padding:0;line-height:1.55;">
                <li>Power off the iPhone completely.</li>
                <li>Hold down the <strong>Home button</strong> while plugging the Lightning cable into your computer.</li>
                <li>Keep holding Home until the Recovery Mode (cable-to-computer) icon appears.</li>
                <li>On Windows (Apple Devices / iTunes) or macOS (Finder), you can choose <em>Update</em> or <em>Restore</em> to return to official stock iOS.</li>
            </ol>
        </div>
        """,
        unsafe_allow_html=True,
    )

    # 6. Common Troubleshooting Problems
    st.subheader("6. Common Troubleshooting Problems")
    with st.expander("Sideloaded jailbreak app stops opening after 7 days"):
        st.write(
            "Apps signed with a free Apple ID expire every 7 days. Re-connect to Sideloadly / AltStore / PlumeImpactor "
            "to re-sign, or use TrollStore where supported (such as iPhone 6s on iOS 14.0–15.8.8)."
        )
    with st.expander("Device stuck in boot loop or won't load tweaks after installing a bad package"):
        st.write(
            "For semi-tethered or semi-untethered jailbreaks, force restart (Home + Power) to boot back into stock "
            "unjailbroken mode, then re-jailbreak with tweak injection disabled / Safe Mode enabled to uninstall the problematic tweak."
        )
    with st.expander("checkra1n / palera1n fails DFU handoff on Windows or AMD PCs"):
        st.write(
            "Ensure you booted directly from a USB drive (checkn1x / palen1x) rather than using a Virtual Machine. "
            "Prefer a USB-A to Lightning cable plugged directly into a rear motherboard USB 2.0/3.0 port."
        )
    with st.expander("Cydia or Safari shows SSL / certificate errors on iOS 6 – 9"):
        st.write(
            "Very old iOS versions ship with expired root certificates. Follow the certificate update steps on "
            "ios.cfw.guide or install updated root certificates from trusted community guides."
        )


render_guides_page()

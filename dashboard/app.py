"""DRISHTI – Predictive Road Safety Intelligence (Streamlit Dashboard).

Modern dark-theme AI intelligence platform integrating eight pages:
1. Overview
2. Video Analysis (NETRA)
3. Image Testing — NETRA
4. Sample Dataset Gallery
5. HARP Risk Analysis
6. Near-Miss Analysis
7. ROAD MEMORY
8. About & Methodology
"""

from __future__ import annotations

import sys
import tempfile
import time
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import pandas as pd
import plotly.express as px
import streamlit as st
import streamlit.components.v1 as components

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from config.settings import (
    DEFAULT_CONFIDENCE,
    DEFAULT_CONFLICT_ZONE,
    DEFAULT_DB_PATH,
    DEFAULT_HIDDEN_ZONE,
    DEFAULT_MAX_FRAMES,
    DEFAULT_MODEL_NAME,
    DEFAULT_OBSTRUCTION_ZONE,
    DEFAULT_THRESHOLDS,
    EVENT_CATEGORIES,
    MAX_MAX_FRAMES,
    MIN_MAX_FRAMES,
    OUTPUTS_DIR,
    RECOMMENDED_MODELS,
    REVIEW_STATUSES,
    RISK_ELEVATED,
    RISK_INSUFFICIENT,
    RISK_LOW,
    RISK_MODERATE,
    SUPPORTED_VIDEO_EXTENSIONS,
)
from dashboard.theme import (
    ACCENT_AMBER,
    ACCENT_CYAN,
    ACCENT_PURPLE,
    ACCENT_RED,
    ACCENT_TEAL,
    NAV_ITEMS,
    apply_dark_plotly_theme,
    inject_global_styles,
    render_callout,
    render_empty_state,
    render_footer,
    render_kpi_card,
    render_module_card,
    render_page_header,
    render_section_title,
    render_top_bar,
    render_workflow_stepper,
    risk_badge_html,
)
from modules.analytics.event_manager import EventManager
from modules.analytics.near_miss import (
    NearMissAnalyzer,
    classify_candidate_ttc,
    estimate_pet,
    estimate_ttc,
)
from modules.analytics.road_memory import (
    export_events_csv,
    get_analysis_runs,
    get_overview_metrics,
    query_events,
    reset_database,
    save_analysis_run,
    update_review_status,
)
from modules.harp.risk_engine import RiskResult, evaluate_with_zone_config
from modules.harp.trajectory_analysis import HarpTrajectoryTracker
from modules.harp.zone_manager import (
    ZONE_PRESETS,
    ZoneConfig,
    build_zone_diagram_figure,
    draw_harp_zones,
    list_saved_zone_configs,
    load_camera_zone_config,
    save_camera_zone_config,
)
from modules.netra.detection import (
    MODEL_ATTRIBUTION,
    detect_image,
    load_yolo_model,
    process_video_stream,
)
from utils.dataset_utils import (
    IMAGE_CATEGORIES,
    IMAGE_CATEGORY_LABELS,
    SAMPLE_IMAGES_DIR,
    assign_image_category,
    find_extracted_frames_for_video,
    get_gallery_summary,
    get_image_dimensions,
    list_sample_images,
    list_sample_videos,
    load_image_metadata,
    load_sample_metadata,
    save_uploaded_dataset_image,
)
from utils.logger import get_logger
from utils.video_utils import bgr_to_rgb, create_video_writer, get_video_metadata

logger = get_logger("dashboard")

st.set_page_config(
    page_title="DRISHTI — Predictive Road Safety Intelligence",
    page_icon="◈",
    layout="wide",
    initial_sidebar_state="expanded",
)

NAV_LABELS: list[str] = [f"{icon}  {name}" for name, icon in NAV_ITEMS]
LABEL_TO_PAGE: dict[str, str] = {f"{icon}  {name}": name for name, icon in NAV_ITEMS}
PAGE_TO_LABEL: dict[str, str] = {name: f"{icon}  {name}" for name, icon in NAV_ITEMS}


def _init_session_state() -> None:
    defaults: dict[str, Any] = {
        "active_nav": PAGE_TO_LABEL["Overview"],
        "stop_requested": False,
        "video_job_status": "idle",
        "last_run_summary": None,
        "last_harp_timeline": [],
        "last_risk_result": None,
        "last_frame_detections": [],
        "last_frame_rgb": None,
        "last_frame_size": (1280, 720),
        "last_class_counts": {},
        "last_track_summaries": [],
        "last_trajectory_points": [],
        "last_near_miss_events": [],
        "last_untracked_count": 0,
        "last_output_video_path": None,
        "last_video_name": None,
        "netra_preselected_image": None,
        "gallery_selected_image": None,
        "gallery_show_upload": False,
        "gallery_extract_trigger": False,
        "camera_zone_id": "cam_01_default",
        "harp_obs_x": (DEFAULT_OBSTRUCTION_ZONE[0], DEFAULT_OBSTRUCTION_ZONE[2]),
        "harp_obs_y": (DEFAULT_OBSTRUCTION_ZONE[1], DEFAULT_OBSTRUCTION_ZONE[3]),
        "harp_hid_x": (DEFAULT_HIDDEN_ZONE[0], DEFAULT_HIDDEN_ZONE[2]),
        "harp_hid_y": (DEFAULT_HIDDEN_ZONE[1], DEFAULT_HIDDEN_ZONE[3]),
        "harp_con_x": (DEFAULT_CONFLICT_ZONE[0], DEFAULT_CONFLICT_ZONE[2]),
        "harp_con_y": (DEFAULT_CONFLICT_ZONE[1], DEFAULT_CONFLICT_ZONE[3]),
        "harp_zone_notice": None,
    }
    for key, value in defaults.items():
        if key not in st.session_state:
            st.session_state[key] = value


def _navigate_to(page_name: str) -> None:
    st.session_state["active_nav"] = PAGE_TO_LABEL[page_name]


def _request_stop() -> None:
    st.session_state["stop_requested"] = True


def _ensure_span(bounds: tuple[float, float], min_span: float = 0.02) -> tuple[float, float]:
    a, b = float(bounds[0]), float(bounds[1])
    if b - a < min_span:
        if a + min_span <= 1.0:
            b = a + min_span
        else:
            a = max(0.0, 1.0 - min_span)
            b = 1.0
    return (round(a, 3), round(b, 3))


def _apply_zone_config(cfg: ZoneConfig, notice: str | None = None) -> None:
    st.session_state["camera_zone_id"] = cfg.zone_id
    st.session_state["harp_obs_x"] = (cfg.obstruction_zone[0], cfg.obstruction_zone[2])
    st.session_state["harp_obs_y"] = (cfg.obstruction_zone[1], cfg.obstruction_zone[3])
    st.session_state["harp_hid_x"] = (cfg.hidden_zone[0], cfg.hidden_zone[2])
    st.session_state["harp_hid_y"] = (cfg.hidden_zone[1], cfg.hidden_zone[3])
    st.session_state["harp_con_x"] = (cfg.conflict_zone[0], cfg.conflict_zone[2])
    st.session_state["harp_con_y"] = (cfg.conflict_zone[1], cfg.conflict_zone[3])
    st.session_state["harp_zone_notice"] = notice


def _get_active_zone_config() -> tuple[ZoneConfig | None, str | None]:
    """Build and validate active ZoneConfig from interactive range sliders."""
    try:
        ox1, ox2 = _ensure_span(st.session_state["harp_obs_x"])
        oy1, oy2 = _ensure_span(st.session_state["harp_obs_y"])
        hx1, hx2 = _ensure_span(st.session_state["harp_hid_x"])
        hy1, hy2 = _ensure_span(st.session_state["harp_hid_y"])
        cx1, cx2 = _ensure_span(st.session_state["harp_con_x"])
        cy1, cy2 = _ensure_span(st.session_state["harp_con_y"])
        zone_id = str(st.session_state["camera_zone_id"]).strip() or "cam_01_default"
        cfg = ZoneConfig(
            zone_id=zone_id,
            obstruction_zone=(ox1, oy1, ox2, oy2),
            hidden_zone=(hx1, hy1, hx2, hy2),
            conflict_zone=(cx1, cy1, cx2, cy2),
            description="Camera-specific normalized zone configuration.",
            is_manual=True,
        ).validate()
        return cfg, None
    except ValueError as exc:
        return None, str(exc)


@st.cache_resource(show_spinner=False)
def _get_cached_yolo_model(model_name: str) -> Any:
    """Cache loaded YOLO weights across Streamlit reruns."""
    return load_yolo_model(model_name)


@st.cache_data(ttl=10, show_spinner=False)
def _cached_sample_videos() -> list[Any]:
    return list_sample_videos()


@st.cache_data(ttl=10, show_spinner=False)
def _cached_sample_images(category: str | None = None) -> list[Any]:
    return list_sample_images(
        SAMPLE_IMAGES_DIR,
        category=category,
        validate_integrity=True,
        include_metadata_tags=True,
    )


def _render_sidebar() -> tuple[str, str, float, bool, int, bool]:
    """Render DRISHTI branded sidebar with navigation and collapsible model config."""
    with st.sidebar:
        st.markdown(
            """
            <div class="drishti-brand">
                <p class="drishti-brand-name">◈ DRISHTI</p>
                <p class="drishti-brand-sub">Dynamic Road Intelligence for Safety,<br>Hazard Tracking &amp; Intervention</p>
            </div>
            """,
            unsafe_allow_html=True,
        )

        selected_label = st.radio(
            "Navigation",
            options=NAV_LABELS,
            key="active_nav",
            label_visibility="collapsed",
        )
        page = LABEL_TO_PAGE.get(selected_label, "Overview")

        st.divider()
        with st.expander("Model Configuration", expanded=False):
            model_choice = st.selectbox(
                "YOLO model",
                options=list(RECOMMENDED_MODELS) + ["Custom path..."],
                index=0,
            )
            if model_choice == "Custom path...":
                model_name = st.text_input("Custom .pt weights path", DEFAULT_MODEL_NAME)
            else:
                model_name = model_choice

            confidence = st.slider(
                "Confidence threshold",
                min_value=0.10,
                max_value=0.90,
                value=DEFAULT_CONFIDENCE,
                step=0.05,
            )
            use_tracking = st.checkbox("Enable ByteTrack tracking", value=True)
            save_annotated = st.checkbox("Save annotated output video", value=True)
            max_frames = int(
                st.number_input(
                    "Frame processing limit",
                    min_value=MIN_MAX_FRAMES,
                    max_value=MAX_MAX_FRAMES,
                    value=DEFAULT_MAX_FRAMES,
                    step=30,
                )
            )

        st.markdown(
            f"""
            <div style="margin-top:0.75rem;padding:0.65rem 0.75rem;border-radius:8px;
                        background:rgba(11,18,32,0.6);border:1px solid rgba(148,163,184,0.14);
                        font-size:0.74rem;color:#94A3B8;line-height:1.4;">
                <strong style="color:#CBD5E1;">Scientific Scope</strong><br>
                HARP estimates occlusion-aware <em>candidate</em> risk from visible cues.
                It cannot see through opaque vehicles or confirm hidden pedestrians.
            </div>
            """,
            unsafe_allow_html=True,
        )

    return page, model_name, confidence, use_tracking, max_frames, save_annotated


def _page_overview() -> None:
    metrics = get_overview_metrics(DEFAULT_DB_PATH)
    runs = get_analysis_runs(DEFAULT_DB_PATH, limit=15)
    recent_events = query_events(db_path=DEFAULT_DB_PATH, limit=8)

    render_top_bar("Overview", f"Zone: {st.session_state['camera_zone_id']}")

    st.markdown(
        """
        <div class="drishti-hero">
            <div class="drishti-hero-kicker">Road Safety Innovation Challenge 2027 &nbsp;·&nbsp; Theme 2: Protecting Two-Wheeler Riders &amp; Pedestrians</div>
            <h1 class="drishti-hero-title">DRISHTI — Predictive Road Safety Intelligence</h1>
            <p class="drishti-hero-tagline">"Seeing Hidden Road Risks Before They Become Crashes."</p>
            <p class="drishti-hero-desc">
                An explainable research platform combining visible road-user detection, multi-object
                tracking, occlusion-aware emergence screening, trajectory interaction proxies, and
                human-reviewed historical risk memory.
            </p>
        </div>
        """,
        unsafe_allow_html=True,
    )

    cta1, cta2, _ = st.columns([1.3, 1.0, 2.7])
    cta1.button(
        "Start New Video Analysis",
        type="primary",
        width="stretch",
        on_click=_navigate_to,
        args=("Video Analysis",),
    )
    cta2.button(
        "Test an Image",
        width="stretch",
        on_click=_navigate_to,
        args=("Image Testing — NETRA",),
    )

    st.markdown("<div style='height:0.65rem;'></div>", unsafe_allow_html=True)

    class_totals = metrics.get("class_counts", {})
    ped_total = class_totals.get("person", 0)
    moto_total = class_totals.get("motorcycle", 0)
    bus_total = class_totals.get("bus", 0)
    car_total = class_totals.get("car", 0)
    avg_inf_ms = metrics.get("mean_inference_ms", 0.0)

    k1, k2, k3, k4 = st.columns(4)
    with k1:
        render_kpi_card(
            "Videos Analyzed",
            metrics["videos_analyzed"],
            "Recorded in SQLite analysis_runs",
            accent=ACCENT_CYAN,
        )
    with k2:
        render_kpi_card(
            "Objects Detected",
            f"{metrics['total_detections']:,}",
            "Visible road-user detections",
            accent=ACCENT_TEAL,
        )
    with k3:
        render_kpi_card(
            "Candidate Risk Events",
            metrics["candidate_events"],
            "HARP & Near-Miss records",
            accent=ACCENT_AMBER,
        )
    with k4:
        render_kpi_card(
            "Human-Reviewed Events",
            metrics["reviewed_events"],
            "Verified in ROAD MEMORY",
            accent=ACCENT_TEAL,
        )

    st.markdown("<div style='height:0.45rem;'></div>", unsafe_allow_html=True)

    c1, c2, c3, c4 = st.columns(4)
    with c1:
        render_kpi_card(
            "Pedestrian Detections",
            f"{ped_total:,}" if metrics["videos_analyzed"] else "—",
            "Class: person (cumulative)",
            accent=ACCENT_TEAL,
        )
    with c2:
        render_kpi_card(
            "Motorcycle Detections",
            f"{moto_total:,}" if metrics["videos_analyzed"] else "—",
            "Class: motorcycle (cumulative)",
            accent=ACCENT_AMBER,
        )
    with c3:
        render_kpi_card(
            "Bus & Car Detections",
            f"{bus_total + car_total:,}" if metrics["videos_analyzed"] else "—",
            f"Bus: {bus_total:,} · Car: {car_total:,}" if metrics["videos_analyzed"] else "Run video analysis",
            accent=ACCENT_PURPLE,
        )
    with c4:
        fps_str = f"{metrics['mean_fps']:.1f}" if metrics["mean_fps"] > 0 else "—"
        ms_note = f"~{avg_inf_ms:.0f} ms/frame" if avg_inf_ms > 0 else "Measured NETRA throughput"
        render_kpi_card(
            "Avg Processing FPS",
            fps_str,
            ms_note,
            accent=ACCENT_CYAN,
        )

    render_section_title("Core Module Health")
    last_summary = st.session_state["last_run_summary"]
    last_risk: RiskResult | None = st.session_state["last_risk_result"]
    nm_count = len(st.session_state["last_near_miss_events"])

    m1, m2, m3, m4 = st.columns(4)
    with m1:
        render_module_card(
            "NETRA",
            "YOLO detection & ByteTrack IDs for 6 road-user classes.",
            "Active" if last_summary else "Ready",
            tone="teal" if last_summary else "cyan",
        )
    with m2:
        harp_badge = last_risk.level.split()[0].title() if last_risk else "Ready"
        harp_tone = (
            "red" if last_risk and "ELEVATED" in last_risk.level
            else "amber" if last_risk and "MODERATE" in last_risk.level
            else "purple"
        )
        render_module_card(
            "HARP",
            "Occlusion-aware risk screening with explicit uncertainty.",
            harp_badge,
            tone=harp_tone,
        )
    with m3:
        render_module_card(
            "Near-Miss AI",
            "Trajectory intersections & zone PET timestamp proxies.",
            f"{nm_count} flagged" if st.session_state["last_track_summaries"] else "Standby",
            tone="amber" if nm_count > 0 else "cyan",
        )
    with m4:
        render_module_card(
            "ROAD MEMORY",
            "SQLite historical store, review workflow & CSV export.",
            f"{metrics['candidate_events']} records",
            tone="teal" if metrics["candidate_events"] > 0 else "muted",
        )

    # Real data-driven charts (prefer persistent SQLite class totals; fallback to latest session).
    session_counts = metrics.get("class_counts") or st.session_state["last_class_counts"]
    has_runs_chart = len(runs) > 0
    has_class_chart = len(session_counts) > 0

    if has_class_chart or has_runs_chart:
        render_section_title("Measured Activity & Detections")
        ch_l, ch_r = st.columns(2)
        with ch_l:
            if has_class_chart:
                cdf = pd.DataFrame(
                    [{"Class": k, "Count": v} for k, v in sorted(session_counts.items(), key=lambda x: -x[1])]
                )
                fig_cls = px.bar(
                    cdf,
                    x="Class",
                    y="Count",
                    color="Class",
                    title="Object Class Distribution (Latest Analyzed Video)",
                )
                apply_dark_plotly_theme(fig_cls, height=320)
                st.plotly_chart(fig_cls, width="stretch")
            else:
                render_empty_state(
                    "No class distribution in current session",
                    "Run Video Analysis during this session to inspect frame-level detected class counts.",
                )
        with ch_r:
            if has_runs_chart:
                rdf = pd.DataFrame(runs).copy()
                rdf["parsed_dt"] = pd.to_datetime(rdf["created_at_utc"], errors="coerce")
                rdf = rdf.dropna(subset=["parsed_dt"]).sort_values("parsed_dt")
                if not rdf.empty:
                    rdf["run_label"] = rdf["video_name"].astype(str).str.slice(0, 22)
                    fig_act = px.bar(
                        rdf,
                        x="run_label",
                        y="total_detections",
                        color="mean_fps",
                        title="Analysis Activity (Total Detections per Run)",
                        labels={"run_label": "Video", "total_detections": "Detections", "mean_fps": "FPS"},
                        color_continuous_scale=["#14B8A6", "#22D3EE"],
                    )
                    apply_dark_plotly_theme(fig_act, height=320)
                    st.plotly_chart(fig_act, width="stretch")
            else:
                render_empty_state(
                    "No analysis history yet",
                    "Completed video analysis runs are logged automatically to ROAD MEMORY.",
                )

    render_section_title("Recent Analysis History & Events")
    if not runs and not recent_events:
        render_empty_state(
            "No real analysis records yet",
            "DRISHTI never displays fabricated metrics. Click 'Start New Video Analysis' or 'Test an Image' "
            "above to analyze road footage and populate live dashboard intelligence.",
        )
        return

    tl, tr = st.columns([1.15, 1.0])
    with tl:
        if runs:
            runs_df = pd.DataFrame(runs[:8]).rename(
                columns={
                    "created_at_utc": "Timestamp (UTC)",
                    "video_name": "Video",
                    "camera_zone_id": "Zone",
                    "frames_processed": "Frames",
                    "total_detections": "Detections",
                    "candidate_events": "Events",
                    "mean_fps": "FPS",
                    "model_name": "Model",
                }
            )
            st.caption("Recent Video Analysis Runs")
            st.dataframe(
                runs_df.drop(columns=["id", "tracking_enabled"], errors="ignore"),
                width="stretch",
                hide_index=True,
            )
    with tr:
        if recent_events:
            ev_df = pd.DataFrame(recent_events)[
                ["id", "video_name", "frame_number", "risk_level", "risk_score", "review_status"]
            ].rename(
                columns={
                    "id": "ID",
                    "video_name": "Video",
                    "frame_number": "Frame",
                    "risk_level": "Risk Level",
                    "risk_score": "Score",
                    "review_status": "Status",
                }
            )
            st.caption("Latest Candidate Risk Events")
            st.dataframe(ev_df, width="stretch", hide_index=True)
        else:
            render_empty_state(
                "No candidate events logged",
                "Videos analyzed without triggering HARP or Near-Miss thresholds appear in run history only.",
            )


def _render_linked_extracted_frames(video_name: str) -> None:
    linked_frames = find_extracted_frames_for_video(video_name)
    if not linked_frames:
        st.caption(
            "No extracted JPG frames linked to this clip yet. Run "
            "`python scripts/extract_sample_frames.py` to generate them."
        )
        return

    with st.expander(f"Extracted Frames for {video_name} ({len(linked_frames)})", expanded=False):
        fcols = st.columns(4)
        for idx, fp in enumerate(linked_frames[:12]):
            with fcols[idx % 4]:
                st.image(str(fp), caption=fp.name, width="stretch")


def _page_video_analysis(
    model_name: str,
    confidence: float,
    use_tracking: bool,
    max_frames: int,
    save_annotated: bool,
) -> None:
    render_top_bar("Video Analysis", f"Model: {model_name} · conf ≥ {confidence:.2f}")
    render_page_header(
        "NETRA · Computer Vision Workspace",
        "Video Analysis",
        "Select a sample road video or upload your own clip to run YOLO detection, ByteTrack tracking, "
        "HARP occlusion-aware screening, Near-Miss trajectory proxies, and ROAD MEMORY persistence.",
    )

    zone_cfg, zone_err = _get_active_zone_config()
    if zone_err:
        render_callout(
            f"Active HARP zone configuration is invalid: {zone_err}. Adjust it on **HARP Risk Analysis**.",
            tone="red",
        )

    # Clear 5-stage workflow stepper reflecting real session state.
    wf_steps = ["SELECT VIDEO", "CONFIGURE", "RUN NETRA", "VIEW RESULTS", "DOWNLOAD"]
    job_state = st.session_state["video_job_status"]
    has_dl = bool(
        st.session_state["last_output_video_path"]
        and Path(st.session_state["last_output_video_path"]).exists()
    )
    if job_state == "completed" and has_dl:
        wf_idx = 4
    elif job_state == "completed":
        wf_idx = 3
    elif job_state == "processing":
        wf_idx = 2
    elif st.session_state["last_video_name"]:
        wf_idx = 1
    else:
        wf_idx = 0
    render_workflow_stepper(wf_steps, active_index=wf_idx)

    left_col, right_col = st.columns([1.0, 1.35], gap="large")

    sample_videos = _cached_sample_videos()
    metadata_map = load_sample_metadata()
    exts = [e.lstrip(".") for e in SUPPORTED_VIDEO_EXTENSIONS]

    selected_video_name: str | None = None
    selected_sample_path: Path | None = None
    uploaded = None

    with left_col:
        render_section_title("1. Input Video & Configuration")
        source_mode = st.radio(
            "Video source",
            options=["Select Sample Video", "Upload Your Own Video"],
            horizontal=True,
        )

        if source_mode == "Select Sample Video":
            if not sample_videos:
                render_empty_state(
                    "No sample videos found",
                    "Place MP4, AVI, or MOV clips inside `data/sample_videos/` (or switch to Upload Your Own Video). "
                    "See `data/dataset_sources/SOURCES.md` for recommended public sources.",
                )
            else:
                label_map = {
                    f"[{item.category}] {item.filename} ({item.size_bytes / (1024 * 1024):.1f} MB)": item
                    for item in sample_videos
                }
                chosen_label = st.selectbox("Sample video", options=list(label_map.keys()))
                chosen_item = label_map[chosen_label]
                selected_sample_path = chosen_item.path
                selected_video_name = chosen_item.filename
                st.video(str(selected_sample_path))

                meta_entry = metadata_map.get(chosen_item.filename)
                if meta_entry:
                    with st.expander("Video Metadata & Attribution", expanded=False):
                        st.markdown(
                            f"- **Category:** `{meta_entry.get('scenario_category', chosen_item.category)}`\n"
                            f"- **Source:** {meta_entry.get('source_url', 'Not specified')}\n"
                            f"- **License:** {meta_entry.get('license_attribution', 'Verify manually')}\n"
                            f"- **HARP Suitable:** {meta_entry.get('harp_suitable', 'Pending verification')}"
                        )
                _render_linked_extracted_frames(chosen_item.filename)
        else:
            uploaded = st.file_uploader(
                "Upload road video (MP4, AVI, MOV, MKV, WEBM)",
                type=exts,
            )
            if uploaded:
                selected_video_name = uploaded.name
                st.video(uploaded)
            else:
                render_empty_state(
                    "Ready for video upload",
                    "Upload a short 10–30 second road clip to begin detection, tracking, and risk screening.",
                )

        if selected_video_name:
            render_callout(
                f"<strong>Active Config:</strong> Model <code>{model_name}</code> · "
                f"Confidence ≥ <code>{confidence:.2f}</code> · "
                f"ByteTrack: <code>{'ON' if use_tracking else 'OFF'}</code> · "
                f"Max frames: <code>{max_frames}</code> · "
                f"Zone: <code>{zone_cfg.zone_id if zone_cfg else 'invalid'}</code>",
                tone="cyan",
            )
            b1, b2 = st.columns(2)
            start_clicked = b1.button("Run NETRA Analysis", type="primary", width="stretch")
            b2.button("Stop", on_click=_request_stop, width="stretch")
        else:
            start_clicked = False

    with right_col:
        render_section_title("2. Live Inference & Annotated Output")
        status_slot = st.empty()
        progress_slot = st.empty()
        frame_slot = st.empty()

        if not start_clicked:
            last_status = st.session_state["video_job_status"]
            last_out = st.session_state["last_output_video_path"]
            last_sum = st.session_state["last_run_summary"]
            if last_status == "completed" and last_sum and last_sum.get("video_name") == selected_video_name:
                status_slot.markdown(
                    '<span class="drishti-badge drishti-badge-teal">COMPLETED</span>',
                    unsafe_allow_html=True,
                )
                if last_out and Path(last_out).exists():
                    out_p = Path(last_out)
                    st.video(str(out_p))
                    with open(out_p, "rb") as fh:
                        st.download_button(
                            "Download Annotated Video",
                            data=fh.read(),
                            file_name=out_p.name,
                            mime="video/mp4" if out_p.suffix.lower() == ".mp4" else "video/x-msvideo",
                            width="stretch",
                        )
            elif last_status == "failed":
                status_slot.markdown(
                    '<span class="drishti-badge drishti-badge-red">FAILED — Review error below</span>',
                    unsafe_allow_html=True,
                )
            else:
                render_empty_state(
                    "Awaiting analysis start",
                    "Select or upload a road clip on the left and click 'Run NETRA Analysis' "
                    "to stream live detections, tracking IDs, and HARP zone overlays here.",
                )
            return

    if zone_cfg is None or selected_video_name is None:
        return

    st.session_state["stop_requested"] = False
    st.session_state["video_job_status"] = "processing"
    tmp_path: Path | None = None
    is_temp_file = False
    writer: cv2.VideoWriter | None = None
    actual_output_path: Path | None = None

    try:
        if selected_sample_path is not None:
            input_video_path = selected_sample_path
        else:
            assert uploaded is not None
            suffix = Path(uploaded.name).suffix or ".mp4"
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
                tmp.write(uploaded.getbuffer())
                tmp_path = Path(tmp.name)
            input_video_path = tmp_path
            is_temp_file = True

        meta = get_video_metadata(input_video_path)
        if save_annotated:
            OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)
            stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            safe_stem = Path(selected_video_name).stem.replace(" ", "_")
            target_out = OUTPUTS_DIR / f"{safe_stem}_annotated_{stamp}.mp4"
            writer, actual_output_path = create_video_writer(
                target_out, meta.width, meta.height, meta.fps
            )

        harp_tracker = HarpTrajectoryTracker()
        near_miss = NearMissAnalyzer(
            conflict_zone=zone_cfg.conflict_zone,
            thresholds=DEFAULT_THRESHOLDS,
        )
        event_mgr = EventManager(
            video_name=selected_video_name,
            camera_zone_id=zone_cfg.zone_id,
            db_path=DEFAULT_DB_PATH,
            thresholds=DEFAULT_THRESHOLDS,
        )

        total_target = min(max_frames, meta.frame_count) if meta.frame_count > 0 else max_frames
        frames_done = 0
        total_detections = 0
        unique_track_ids: set[int] = set()
        fps_values: list[float] = []
        class_counter: Counter[str] = Counter()
        harp_timeline: list[dict[str, Any]] = []
        last_risk: RiskResult | None = None
        last_detections: list[Any] = []
        last_netra_frame_bgr: np.ndarray | None = None
        last_frame_size = (meta.width, meta.height)
        wall_start = time.perf_counter()

        with right_col:
            status_slot.markdown(
                '<span class="drishti-badge">PROCESSING</span>',
                unsafe_allow_html=True,
            )
            progress_bar = progress_slot.progress(0, text="Loading model & initializing stream...")
            model = _get_cached_yolo_model(model_name)

            for packet in process_video_stream(
                video_path=input_video_path,
                model_name=model_name,
                conf=confidence,
                use_tracking=use_tracking,
                max_frames=max_frames,
                model=model,
            ):
                if st.session_state["stop_requested"]:
                    st.session_state["video_job_status"] = "stopped"
                    status_slot.markdown(
                        '<span class="drishti-badge drishti-badge-amber">STOPPED BY USER</span>',
                        unsafe_allow_html=True,
                    )
                    break

                frames_done = packet.frame_index
                total_detections += len(packet.detections)
                fps_values.append(packet.processing_fps)
                class_counter.update(packet.class_counts)
                for d in packet.detections:
                    if d.track_id is not None:
                        unique_track_ids.add(d.track_id)

                h, w = packet.frame_bgr.shape[:2]
                last_frame_size = (w, h)
                last_detections = packet.detections

                harp_tracker.update(packet.detections, w, h, packet.frame_index, packet.timestamp_s)
                active_ids = [d.track_id for d in packet.detections if d.track_id is not None]
                motion_states = harp_tracker.analyze_relative_to_zone(
                    zone_cfg.conflict_zone, active_track_ids=active_ids
                )
                risk = evaluate_with_zone_config(
                    detections=packet.detections,
                    frame_width=w,
                    frame_height=h,
                    zone_config=zone_cfg,
                    motion_states=motion_states,
                    thresholds=DEFAULT_THRESHOLDS,
                    frame_index=packet.frame_index,
                    timestamp_s=packet.timestamp_s,
                )
                last_risk = risk
                event_mgr.record_harp_risk(risk, packet.frame_index)

                nm_events = near_miss.update(
                    packet.detections, w, h, packet.frame_index, packet.timestamp_s
                )
                event_mgr.record_near_miss_events(nm_events)

                harp_timeline.append(
                    {
                        "frame": packet.frame_index,
                        "timestamp_s": round(packet.timestamp_s, 2),
                        "risk_score": risk.score,
                        "risk_level": risk.level,
                        "detections": len(packet.detections),
                        "obstruction_detected": risk.obstruction_detected,
                        "fps": round(packet.processing_fps, 2),
                    }
                )

                display_frame = packet.frame_bgr.copy()
                last_netra_frame_bgr = packet.frame_bgr.copy()
                draw_harp_zones(display_frame, zone_cfg, risk_level=risk.level)
                cv2.putText(
                    display_frame,
                    f"HARP: {risk.level} ({risk.score:.2f})",
                    (12, h - 16),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.56,
                    (240, 245, 250),
                    2,
                    cv2.LINE_AA,
                )

                if writer is not None:
                    writer.write(display_frame)

                frame_slot.image(bgr_to_rgb(display_frame), channels="RGB", width="stretch")
                pct = min(1.0, frames_done / max(1, total_target))
                progress_bar.progress(
                    pct,
                    text=f"Frame {frames_done}/{total_target} · {packet.processing_fps:.1f} FPS · {len(packet.detections)} obj(s)",
                )

        wall_duration_s = time.perf_counter() - wall_start
        mean_fps = sum(fps_values) / len(fps_values) if fps_values else 0.0
        mean_inf_ms = (1000.0 / mean_fps) if mean_fps > 0 else 0.0

        if writer is not None:
            writer.release()
            writer = None

        if frames_done > 0:
            save_analysis_run(
                video_name=selected_video_name,
                camera_zone_id=zone_cfg.zone_id,
                frames_processed=frames_done,
                total_detections=total_detections,
                candidate_events=event_mgr.saved_count,
                mean_fps=mean_fps,
                model_name=model_name,
                tracking_enabled=use_tracking,
                db_path=DEFAULT_DB_PATH,
                class_counts=dict(class_counter),
                mean_inference_ms=mean_inf_ms,
            )

        if st.session_state["video_job_status"] != "stopped":
            st.session_state["video_job_status"] = "completed"

        st.session_state["last_run_summary"] = {
            "video_name": selected_video_name,
            "frames_processed": frames_done,
            "total_detections": total_detections,
            "unique_track_ids": len(unique_track_ids),
            "saved_events": event_mgr.saved_count,
            "mean_fps": round(mean_fps, 2),
            "mean_inference_ms": round(mean_inf_ms, 1),
            "duration_s": round(wall_duration_s, 2),
        }
        st.session_state["last_harp_timeline"] = harp_timeline
        st.session_state["last_risk_result"] = last_risk
        st.session_state["last_frame_detections"] = last_detections
        if frames_done > 0 and last_netra_frame_bgr is not None:
            st.session_state["last_frame_rgb"] = bgr_to_rgb(last_netra_frame_bgr)
        st.session_state["last_frame_size"] = last_frame_size
        st.session_state["last_class_counts"] = dict(class_counter)
        st.session_state["last_track_summaries"] = near_miss.get_track_summaries()
        st.session_state["last_trajectory_points"] = near_miss.all_trajectory_points()
        st.session_state["last_near_miss_events"] = near_miss.events
        st.session_state["last_untracked_count"] = near_miss.untracked_observations
        st.session_state["last_video_name"] = selected_video_name
        st.session_state["last_output_video_path"] = (
            str(actual_output_path) if actual_output_path is not None else None
        )

        with right_col:
            if st.session_state["video_job_status"] == "completed":
                status_slot.markdown(
                    '<span class="drishti-badge drishti-badge-teal">COMPLETED</span>',
                    unsafe_allow_html=True,
                )
            if actual_output_path is not None and actual_output_path.exists():
                with open(actual_output_path, "rb") as fh:
                    st.download_button(
                        "Download Annotated Video",
                        data=fh.read(),
                        file_name=actual_output_path.name,
                        mime="video/mp4" if actual_output_path.suffix.lower() == ".mp4" else "video/x-msvideo",
                        width="stretch",
                    )

        render_section_title("Run Summary & Performance")
        rk1, rk2, rk3, rk4, rk5 = st.columns(5)
        with rk1:
            render_kpi_card("Frames Processed", frames_done, f"{wall_duration_s:.1f}s wall time", ACCENT_CYAN)
        with rk2:
            render_kpi_card("Total Detections", total_detections, "Filtered road users", ACCENT_TEAL)
        with rk3:
            render_kpi_card(
                "Unique Track IDs",
                len(unique_track_ids) if use_tracking else "Off",
                "ByteTrack assigned IDs" if use_tracking else "Tracking disabled",
                ACCENT_PURPLE,
            )
        with rk4:
            render_kpi_card("Mean FPS", f"{mean_fps:.1f}", f"~{mean_inf_ms:.0f} ms/frame", ACCENT_CYAN)
        with rk5:
            render_kpi_card("Candidate Events", event_mgr.saved_count, "Saved to ROAD MEMORY", ACCENT_AMBER)

        if actual_output_path is not None and actual_output_path.exists() and selected_sample_path is not None:
            render_section_title("Side-by-Side Comparison (Original vs. Annotated)")
            cmp_l, cmp_r = st.columns(2, gap="large")
            with cmp_l:
                st.caption("Original Input Video")
                st.video(str(selected_sample_path))
            with cmp_r:
                st.caption("NETRA + HARP Annotated Output")
                st.video(str(actual_output_path))

        if class_counter:
            cnt_df = pd.DataFrame(
                [{"Class": k, "Count": v} for k, v in class_counter.most_common()]
            )
            fig = px.bar(
                cnt_df,
                x="Class",
                y="Count",
                color="Class",
                title="Detected Road-User Class Distribution",
            )
            apply_dark_plotly_theme(fig, height=320)
            st.plotly_chart(fig, width="stretch")

        render_callout(
            "Candidate risk alerts are screening estimates pending human review — "
            "not proof of a hidden pedestrian or confirmed near-miss.",
            tone="amber",
        )

    except Exception as exc:
        st.session_state["video_job_status"] = "failed"
        logger.exception("Video processing failed")
        with right_col:
            status_slot.markdown(
                '<span class="drishti-badge drishti-badge-red">FAILED</span>',
                unsafe_allow_html=True,
            )
            st.error(f"Analysis could not complete: {exc}")
            render_callout(
                "Verify the selected video is valid, Ultralytics is installed, and YOLO weights "
                "are accessible (local `.pt` file or internet connection on first download).",
                tone="red",
            )
    finally:
        if writer is not None:
            writer.release()
        if is_temp_file and tmp_path is not None:
            tmp_path.unlink(missing_ok=True)


def _page_image_testing(model_name: str, confidence: float) -> None:
    render_top_bar("Image Testing — NETRA", f"Model: {model_name} · conf ≥ {confidence:.2f}")
    render_page_header(
        "NETRA · Single-Frame Inspection",
        "Image Testing — NETRA",
        "Run the pretrained YOLO detector on any extracted dataset frame or uploaded JPG/JPEG/PNG image.",
    )

    preselected_path_str = st.session_state.get("netra_preselected_image")
    preselected_path = Path(preselected_path_str) if preselected_path_str else None
    if preselected_path is not None and not preselected_path.exists():
        st.session_state["netra_preselected_image"] = None
        preselected_path = None

    image_mode = st.radio(
        "Image source",
        options=["Select Sample Image", "Upload Your Own Image"],
        index=0,
        horizontal=True,
    )

    image_bgr: np.ndarray | None = None
    image_label = ""
    img_meta_entry: dict[str, Any] | None = None
    image_meta_map = load_image_metadata()

    if image_mode == "Select Sample Image":
        if preselected_path is not None:
            st.session_state["image_testing_category"] = "All"

        cat_choice = st.selectbox(
            "Category filter",
            options=["All"] + list(IMAGE_CATEGORIES),
            key="image_testing_category",
        )
        candidates = _cached_sample_images(cat_choice)
        if not candidates:
            render_empty_state(
                "No sample images available in this category",
                "Open **Sample Dataset Gallery** to extract frames from your videos or upload images, "
                "or switch to 'Upload Your Own Image' above.",
            )
            return

        label_map = {f"[{item.category}] {item.filename}": item for item in candidates}
        keys_list = list(label_map.keys())
        default_idx = 0
        if preselected_path is not None:
            for idx_k, k in enumerate(keys_list):
                if label_map[k].path.resolve() == preselected_path.resolve() or label_map[k].filename == preselected_path.name:
                    default_idx = idx_k
                    break
            st.session_state["netra_preselected_image"] = None

        chosen_key = st.selectbox("Sample image", options=keys_list, index=default_idx)
        chosen = label_map[chosen_key]
        image_label = chosen.filename
        img_meta_entry = image_meta_map.get(chosen.filename)
        loaded = cv2.imread(str(chosen.path))
        if loaded is None or loaded.size == 0:
            st.error("Selected image file could not be decoded as a valid JPG/PNG/WEBP image.")
            return
        image_bgr = loaded
    else:
        uploaded_img = st.file_uploader(
            "Upload road image (JPG, JPEG, PNG, WEBP)",
            type=["jpg", "jpeg", "png", "webp"],
        )
        if not uploaded_img:
            render_empty_state(
                "No image uploaded yet",
                "Choose a JPG, JPEG, or PNG image to compare original and NETRA-annotated detections side by side.",
            )
            return
        raw_bytes = np.frombuffer(uploaded_img.getvalue(), dtype=np.uint8)
        decoded = cv2.imdecode(raw_bytes, cv2.IMREAD_COLOR)
        if decoded is None or decoded.size == 0:
            st.error("Uploaded file could not be decoded. Please upload a valid JPG or PNG image.")
            return
        image_bgr = decoded
        image_label = uploaded_img.name

    if img_meta_entry:
        with st.expander("Image Provenance & Extraction Metadata", expanded=False):
            st.markdown(
                f"- **Origin Type:** `{img_meta_entry.get('origin_type', 'unknown')}`\n"
                f"- **Source Video:** `{img_meta_entry.get('source_video', '—')}`\n"
                f"- **Timestamp (s):** `{img_meta_entry.get('timestamp_s', '—')}`\n"
                f"- **Categories:** `{', '.join(img_meta_entry.get('categories', []))}`\n"
                f"- **Uncertainty / Notes:** {img_meta_entry.get('classification_uncertainty', '—')}"
            )

    run_btn = st.button("Run NETRA Detection", type="primary", width="stretch")

    col_orig, col_ann = st.columns(2, gap="large")
    with col_orig:
        render_section_title("Original Image")
        st.image(bgr_to_rgb(image_bgr), caption=image_label, width="stretch")

    if not run_btn:
        with col_ann:
            render_section_title("Annotated Output")
            render_empty_state(
                "Ready to run inference",
                f"Click 'Run NETRA Detection' to execute {model_name} at confidence ≥ {confidence:.2f}.",
            )
        return

    try:
        with st.spinner(f"Running {model_name} on {image_label}..."):
            model = _get_cached_yolo_model(model_name)
            result = detect_image(image_bgr, model_name=model_name, conf=confidence, model=model)

        with col_ann:
            render_section_title("Annotated Output")
            st.image(
                bgr_to_rgb(result.annotated_bgr),
                caption=f"{len(result.detections)} detection(s) · {result.inference_ms:.1f} ms",
                width="stretch",
            )

        k1, k2, k3 = st.columns(3)
        with k1:
            render_kpi_card("Detected Objects", len(result.detections), "Filtered road-user classes", ACCENT_CYAN)
        with k2:
            render_kpi_card("Inference Time", f"{result.inference_ms:.1f} ms", model_name, ACCENT_TEAL)
        with k3:
            render_kpi_card("Image Dimensions", f"{result.width}×{result.height}", "Width × Height (px)", ACCENT_PURPLE)

        if not result.detections:
            render_callout(
                "No supported road-user classes (<code>person</code>, <code>bicycle</code>, "
                "<code>motorcycle</code>, <code>car</code>, <code>bus</code>, <code>truck</code>) "
                "were detected above the active confidence threshold.",
                tone="amber",
            )
            return

        render_section_title("Detection Breakdown")
        tl, tr = st.columns([1.25, 1.0])
        with tl:
            det_rows = [
                {
                    "Class": d.class_name,
                    "Confidence": round(d.confidence, 3),
                    "Bounding Box (x1, y1, x2, y2)": str(d.xyxy),
                }
                for d in result.detections
            ]
            st.dataframe(pd.DataFrame(det_rows), width="stretch", hide_index=True)
        with tr:
            cnt_df = pd.DataFrame(
                [{"Class": k, "Count": v} for k, v in sorted(result.class_counts.items())]
            )
            fig = px.bar(cnt_df, x="Class", y="Count", color="Class", title="Class Counts")
            apply_dark_plotly_theme(fig, height=270)
            st.plotly_chart(fig, width="stretch")

        ok_enc, buf = cv2.imencode(".jpg", result.annotated_bgr)
        if ok_enc:
            st.download_button(
                "Download Annotated Image (JPG)",
                data=buf.tobytes(),
                file_name=f"annotated_{Path(image_label).stem}.jpg",
                mime="image/jpeg",
            )
    except Exception as exc:
        logger.exception("Image detection failed")
        st.error(f"NETRA image detection failed: {exc}")


def _send_image_to_netra(image_path: str) -> None:
    """Callback routing a selected gallery image straight into Image Testing — NETRA."""
    st.session_state["netra_preselected_image"] = image_path
    st.session_state["active_nav"] = PAGE_TO_LABEL["Image Testing — NETRA"]


def _run_gallery_extraction(model_name: str, confidence: float) -> None:
    """Execute real OpenCV frame extraction + optional NETRA tagging with progress UI."""
    from scripts.extract_sample_frames import run_extraction_pipeline

    progress = st.progress(0.0, text="Scanning data/sample_videos/...")
    status = st.empty()

    cached_model = None
    try:
        cached_model = _get_cached_yolo_model(model_name)
    except Exception:
        cached_model = None

    result = run_extraction_pipeline(
        frames_per_video=12,
        jpeg_quality=95,
        conf=confidence,
        model_name=model_name,
        categorize=True,
        force=False,
        verify_netra=False,
        model=cached_model,
        progress_callback=lambda frac, msg: (
            progress.progress(frac, text=msg),
            status.caption(msg),
        ),
    )

    st.cache_data.clear()
    progress.empty()
    status.empty()

    if result["videos_discovered"] == 0:
        render_callout(
            "No video files were found under <code>data/sample_videos/</code>. "
            "Place MP4, AVI, or MOV road clips there first, then click <strong>Extract Frames</strong> again.",
            tone="amber",
        )
    elif result["videos_processed"] == 0:
        st.error(
            "Found video file(s), but none could be decoded by OpenCV: "
            + "; ".join(result["errors"])
        )
    else:
        st.success(
            f"Processed {result['videos_processed']}/{result['videos_discovered']} video(s): "
            f"{result['newly_extracted']} new frame(s) extracted, "
            f"{result['reused_existing']} existing frame(s) preserved "
            f"({result['total_frames_ready']} total ready)."
        )
        if result["model_warning"]:
            render_callout(result["model_warning"], tone="amber")
        if result["errors"]:
            st.warning("Some videos were skipped: " + "; ".join(result["errors"]))
        st.rerun()


def _page_dataset_gallery(
    model_name: str = DEFAULT_MODEL_NAME,
    confidence: float = DEFAULT_CONFIDENCE,
) -> None:
    render_top_bar("Sample Dataset Gallery", "Source: data/sample_images/ · data/sample_videos/")
    render_page_header(
        "Dataset Explorer · Real Footage & Extracted Frames",
        "Road Scene Intelligence Gallery",
        "Explore road users, traffic scenes and extracted video evidence.",
    )

    summary = get_gallery_summary()
    image_meta_map = load_image_metadata()

    # Dynamic summary KPI cards (100% real filesystem & metadata counts).
    k1, k2, k3 = st.columns(3)
    with k1:
        render_kpi_card(
            "Total Images",
            summary["total_unique_images"],
            f"{summary['total_files']} total file(s) incl. category copies",
            accent=ACCENT_CYAN,
        )
    with k2:
        render_kpi_card(
            "Source Videos",
            summary["source_videos"],
            "Valid files under data/sample_videos/",
            accent=ACCENT_TEAL,
        )
    with k3:
        render_kpi_card(
            "Categories Populated",
            f"{summary['categories_populated']} / {summary['total_categories']}",
            "Categories with ≥1 valid image",
            accent=ACCENT_PURPLE,
        )

    st.markdown("<div style='height:0.5rem;'></div>", unsafe_allow_html=True)

    # Action bar: Refresh, Extract Frames, Upload Image, Search.
    act1, act2, act3, act4 = st.columns([1.0, 1.3, 1.0, 1.7])
    if act1.button("Refresh Dataset", width="stretch"):
        st.cache_data.clear()
        st.rerun()
    extract_clicked = act2.button("Extract Frames from Videos", type="primary", width="stretch")
    if act3.button("Upload Image", width="stretch"):
        st.session_state["gallery_show_upload"] = not st.session_state.get("gallery_show_upload", False)
    search_query = act4.text_input(
        "Search images",
        placeholder="Search filename, source video, or detected label...",
        label_visibility="collapsed",
    ).strip().lower()

    if extract_clicked:
        _run_gallery_extraction(model_name, confidence)

    if st.session_state.get("gallery_show_upload", False):
        with st.container(border=True):
            render_section_title("Upload Permitted Road-Scene Image")
            up_l, up_r = st.columns([1.5, 1.0])
            up_file = up_l.file_uploader(
                "Choose image (JPG, JPEG, PNG, WEBP)",
                type=["jpg", "jpeg", "png", "webp"],
                key="gallery_upload_widget",
            )
            up_cat = up_r.selectbox(
                "Assign category",
                options=list(IMAGE_CATEGORIES),
                format_func=lambda c: IMAGE_CATEGORY_LABELS.get(c, c),
                key="gallery_upload_category",
            )
            if up_file is not None and st.button("Save Image to Dataset", type="primary"):
                try:
                    saved_path = save_uploaded_dataset_image(
                        raw_bytes=up_file.getvalue(),
                        original_name=up_file.name,
                        category=up_cat,
                    )
                    st.cache_data.clear()
                    st.success(f"Saved '{saved_path.name}' into '{IMAGE_CATEGORY_LABELS.get(up_cat, up_cat)}'.")
                    st.session_state["gallery_show_upload"] = False
                    st.rerun()
                except Exception as exc:
                    st.error(f"Could not save uploaded image: {exc}")

    # Global empty state when zero valid images exist across all folders.
    if summary["total_unique_images"] == 0:
        render_empty_state(
            "Your road-scene dataset is ready to be populated.",
            "Extract representative frames from your sample road videos or upload permitted "
            "road-scene photographs to begin exploring the dataset.",
        )
        ec1, ec2, ec3, _ = st.columns([1.15, 1.15, 1.15, 2.55])
        if ec1.button("Extract Frames", type="primary", width="stretch", key="empty_extract_btn"):
            _run_gallery_extraction(model_name, confidence)
        if ec2.button("Upload Images", width="stretch", key="empty_upload_btn"):
            st.session_state["gallery_show_upload"] = True
            st.rerun()
        if ec3.button("Refresh Dataset", width="stretch", key="empty_refresh_btn"):
            st.cache_data.clear()
            st.rerun()
        return

    # Category tabs (including All Images).
    all_unique_items: list[Any] = []
    seen_names: set[str] = set()
    for item in _cached_sample_images("All"):
        if item.filename not in seen_names:
            seen_names.add(item.filename)
            all_unique_items.append(item)

    tab_specs: list[tuple[str, str, list[Any]]] = [
        ("All", f"All Images ({len(all_unique_items)})", all_unique_items),
    ]
    for cat_key in IMAGE_CATEGORIES:
        cat_label = IMAGE_CATEGORY_LABELS.get(cat_key, cat_key)
        cat_list = _cached_sample_images(cat_key)
        tab_specs.append((cat_key, f"{cat_label} ({len(cat_list)})", cat_list))

    tabs = st.tabs([t[1] for t in tab_specs])

    def _matches_query(img_item: Any) -> bool:
        if not search_query:
            return True
        meta = image_meta_map.get(img_item.filename, {})
        haystack = " ".join([
            img_item.filename,
            img_item.category,
            str(meta.get("source_video") or ""),
            " ".join(meta.get("categories", [])),
            " ".join(meta.get("detection_labels", [])),
            str(meta.get("origin_type") or ""),
        ]).lower()
        return search_query in haystack

    for tab, (cat_key, _tab_title, raw_items) in zip(tabs, tab_specs):
        with tab:
            items = [i for i in raw_items if _matches_query(i)]
            if not items:
                if search_query:
                    render_empty_state(
                        "No matching images",
                        f"No images in this tab match '{search_query}'. Clear the search box or switch tabs.",
                    )
                elif cat_key == "intersections":
                    render_empty_state(
                        "No images in Intersections yet",
                        "Intersections are not auto-assigned by object detection. Use 'Inspect' on any frame "
                        "to assign it manually, or upload an intersection photograph.",
                    )
                elif cat_key == "road_obstructions":
                    render_empty_state(
                        "No images in Road Obstructions yet",
                        "To avoid unverified labels, road obstructions are assigned manually. "
                        "Inspect any extracted frame to tag it when an obstruction is visibly present.",
                    )
                else:
                    label_nice = IMAGE_CATEGORY_LABELS.get(cat_key, cat_key)
                    render_empty_state(
                        f"No images in {label_nice}",
                        "Extract more frames, upload an image into this category, or manually tag an existing frame.",
                    )
                continue

            cols = st.columns(3)
            for idx, img_item in enumerate(items[:24]):
                meta = image_meta_map.get(img_item.filename, {})
                src_vid = meta.get("source_video") or "Uploaded / manual"
                ts_val = meta.get("timestamp_s")
                ts_text = f" · {ts_val:.1f}s" if isinstance(ts_val, (int, float)) else ""
                cat_badge = IMAGE_CATEGORY_LABELS.get(img_item.category, img_item.category)
                with cols[idx % 3]:
                    with st.container(border=True):
                        st.image(str(img_item.path), width="stretch")
                        st.markdown(
                            f'<div style="font-size:0.8rem;font-weight:600;color:#F1F5F9;'
                            f'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">'
                            f'{img_item.filename}</div>'
                            f'<div style="font-size:0.72rem;color:#94A3B8;margin:0.18rem 0 0.45rem 0;">'
                            f'{cat_badge} · {src_vid}{ts_text}</div>',
                            unsafe_allow_html=True,
                        )
                        bc1, bc2 = st.columns(2)
                        if bc1.button("Preview", key=f"prev_{cat_key}_{idx}_{img_item.filename}", width="stretch"):
                            st.session_state["gallery_selected_image"] = str(img_item.path)
                        bc2.button(
                            "Open in NETRA",
                            key=f"netra_{cat_key}_{idx}_{img_item.filename}",
                            width="stretch",
                            on_click=_send_image_to_netra,
                            args=(str(img_item.path),),
                        )

            if len(items) > 24:
                st.caption(f"Showing first 24 of {len(items)} image(s). Use Search to narrow results.")

    # Full-size preview, metadata inspector & manual category tagging.
    selected_str = st.session_state.get("gallery_selected_image")
    if selected_str and Path(selected_str).exists():
        sel_path = Path(selected_str)
        sel_meta = image_meta_map.get(sel_path.name, {})
        dims = get_image_dimensions(sel_path)
        dim_text = (
            f"{dims[0]} × {dims[1]} px"
            if dims
            else (
                f"{sel_meta['width']} × {sel_meta['height']} px"
                if sel_meta.get("width") and sel_meta.get("height")
                else "Unavailable"
            )
        )

        st.divider()
        render_section_title(f"Image Inspector — {sel_path.name}")
        pv_l, pv_r = st.columns([1.45, 1.0], gap="large")
        with pv_l:
            st.image(str(sel_path), width="stretch")
        with pv_r:
            render_callout(
                f"<strong>Filename:</strong> <code>{sel_path.name}</code><br>"
                f"<strong>Relative Path:</strong> <code>{sel_meta.get('relative_path', f'data/sample_images/.../{sel_path.name}')}</code><br>"
                f"<strong>Origin:</strong> <code>{sel_meta.get('origin_type', 'local_image')}</code><br>"
                f"<strong>Source Video:</strong> {sel_meta.get('source_video') or '—'}<br>"
                f"<strong>Timestamp (s):</strong> {sel_meta.get('timestamp_s') if sel_meta.get('timestamp_s') is not None else '—'}<br>"
                f"<strong>Dimensions:</strong> {dim_text}<br>"
                f"<strong>Categories:</strong> {', '.join(sel_meta.get('categories', [sel_path.parent.name]))}<br>"
                f"<strong>Extraction Method:</strong> <code>{sel_meta.get('extraction_method', '—')}</code><br>"
                f"<strong>Detected Labels:</strong> {', '.join(sel_meta.get('detection_labels', [])) or 'None recorded'}",
                tone="cyan",
            )
            if sel_meta.get("classification_uncertainty"):
                st.caption(f"Note: {sel_meta['classification_uncertainty']}")

            st.button(
                "Open in Image Testing — NETRA",
                type="primary",
                width="stretch",
                on_click=_send_image_to_netra,
                args=(str(sel_path),),
            )

            with st.expander("Assign Additional Category Manually"):
                tag_cat = st.selectbox(
                    "Add category tag",
                    options=list(IMAGE_CATEGORIES),
                    format_func=lambda c: IMAGE_CATEGORY_LABELS.get(c, c),
                    key="gallery_manual_tag_select",
                )
                if st.button("Save Category Tag", width="stretch"):
                    assign_image_category(sel_path.name, sel_path, tag_cat, copy_file=True)
                    st.cache_data.clear()
                    st.success(f"Tagged '{sel_path.name}' under '{IMAGE_CATEGORY_LABELS.get(tag_cat, tag_cat)}'.")
                    st.rerun()

            if st.button("Close Preview", width="stretch"):
                st.session_state["gallery_selected_image"] = None
                st.rerun()


def _page_harp() -> None:
    render_top_bar("HARP Risk Analysis", f"Active Zone: {st.session_state['camera_zone_id']}")
    render_page_header(
        "HARP · Core Research Innovation",
        "Hidden-Area Risk Prediction",
        "Configure camera-specific occlusion, hidden candidate, and conflict zones, then inspect "
        "transparent factor-based candidate risk estimates and uncertainty.",
    )

    render_callout(
        "<strong>Scientific Scope:</strong> HARP cannot see through buses, trucks, or parked vehicles "
        "and never claims a hidden pedestrian is confirmed. Scores are transparent rule-based screening "
        "indices in [0, 1] — <strong>not</strong> calibrated collision probabilities.",
        tone="amber",
    )

    if st.session_state["harp_zone_notice"]:
        st.success(st.session_state["harp_zone_notice"])
        st.session_state["harp_zone_notice"] = None

    col_editor, col_viz = st.columns([1.05, 1.3], gap="large")

    with col_editor:
        render_section_title("Zone Configuration & Camera Profiles")

        preset_col, saved_col = st.columns(2)
        with preset_col:
            preset_name = st.selectbox(
                "Illustrative preset",
                options=list(ZONE_PRESETS.keys()),
            )
            st.button(
                "Load Preset",
                width="stretch",
                on_click=lambda p=preset_name: _apply_zone_config(
                    ZONE_PRESETS[p], f"Loaded illustrative preset: {p}"
                ),
            )
        with saved_col:
            saved_ids = list_saved_zone_configs()
            if saved_ids:
                chosen_saved = st.selectbox("Saved camera zones", options=saved_ids)

                def _load_saved_cb(zid: str = chosen_saved) -> None:
                    try:
                        cfg_loaded = load_camera_zone_config(zid)
                        _apply_zone_config(cfg_loaded, f"Loaded saved camera zone '{cfg_loaded.zone_id}'.")
                    except Exception as exc:
                        st.session_state["harp_zone_notice"] = f"Load error: {exc}"

                st.button("Load Saved", width="stretch", on_click=_load_saved_cb)
            else:
                st.caption("No saved camera JSON files yet.")

        st.text_input("Camera / Zone ID", key="camera_zone_id")

        st.markdown(
            f'<span class="drishti-badge drishti-badge-purple">Obstruction Zone (Purple)</span>',
            unsafe_allow_html=True,
        )
        st.slider("Obstruction X range", 0.0, 1.0, step=0.01, key="harp_obs_x")
        st.slider("Obstruction Y range", 0.0, 1.0, step=0.01, key="harp_obs_y")

        st.markdown(
            f'<span class="drishti-badge drishti-badge-amber">Hidden Candidate Zone (Amber)</span>',
            unsafe_allow_html=True,
        )
        st.slider("Hidden candidate X range", 0.0, 1.0, step=0.01, key="harp_hid_x")
        st.slider("Hidden candidate Y range", 0.0, 1.0, step=0.01, key="harp_hid_y")

        st.markdown(
            f'<span class="drishti-badge drishti-badge-red">Conflict Zone (Red)</span>',
            unsafe_allow_html=True,
        )
        st.slider("Conflict X range", 0.0, 1.0, step=0.01, key="harp_con_x")
        st.slider("Conflict Y range", 0.0, 1.0, step=0.01, key="harp_con_y")

        zone_cfg, zone_err = _get_active_zone_config()
        if zone_cfg and st.button("Save Camera Zone Config", type="primary", width="stretch"):
            saved_path = save_camera_zone_config(zone_cfg)
            st.success(f"Saved zone configuration '{zone_cfg.zone_id}' ({saved_path.name}).")

    with col_viz:
        render_section_title("Interactive Zone Geometry Over Camera Frame")
        if zone_err or zone_cfg is None:
            st.error(f"Invalid zone geometry: {zone_err}")
        else:
            bg_rgb: np.ndarray | None = None
            bg_w, bg_h = st.session_state["last_frame_size"]
            bg_choice = st.radio(
                "Reference frame backdrop",
                options=["Last Analyzed Frame", "Sample Video Frame", "Blank Grid"],
                horizontal=True,
                key="harp_bg_mode",
            )
            show_paths = st.checkbox("Overlay tracked trajectories", value=True, key="harp_show_paths")

            if bg_choice == "Last Analyzed Frame":
                cached_rgb = st.session_state.get("last_frame_rgb")
                if cached_rgb is not None:
                    bg_rgb = cached_rgb
                    bg_h, bg_w = cached_rgb.shape[:2]
                else:
                    st.caption("No analyzed video frame yet — showing blank grid until you run Video Analysis or pick a Sample Video Frame.")
            elif bg_choice == "Sample Video Frame":
                avail_vids = _cached_sample_videos()
                if avail_vids:
                    v_map = {f"[{v.category}] {v.filename}": v.path for v in avail_vids}
                    sel_v_label = st.selectbox("Choose sample video frame source", options=list(v_map.keys()))
                    sel_v_path = v_map[sel_v_label]
                    cap_preview = cv2.VideoCapture(str(sel_v_path))
                    try:
                        total_f = max(1, int(cap_preview.get(cv2.CAP_PROP_FRAME_COUNT) or 1))
                        chosen_f_idx = st.slider("Frame index", 0, max(0, total_f - 1), 0, step=1)
                        cap_preview.set(cv2.CAP_PROP_POS_FRAMES, int(chosen_f_idx))
                        ok_p, p_frame = cap_preview.read()
                        if ok_p and p_frame is not None:
                            bg_rgb = bgr_to_rgb(p_frame)
                            bg_h, bg_w = p_frame.shape[:2]
                    finally:
                        cap_preview.release()
                else:
                    st.caption("No sample videos found under `data/sample_videos/`.")

            fig = build_zone_diagram_figure(
                zone_config=zone_cfg,
                detections=st.session_state["last_frame_detections"] if bg_choice == "Last Analyzed Frame" else (),
                frame_width=bg_w,
                frame_height=bg_h,
                title=f"Zone Layout — {zone_cfg.zone_id}",
                background_rgb=bg_rgb,
                trajectories=st.session_state["last_trajectory_points"] if show_paths else None,
            )
            st.plotly_chart(fig, width="stretch")
            st.caption(
                "Purple = Obstruction region · Amber = Hidden candidate emergence area · "
                "Red = Conflict zone (normalized frame space 0–1)."
            )

    render_section_title("Latest Frame Risk Assessment")
    risk: RiskResult | None = st.session_state["last_risk_result"]
    if risk is None:
        render_empty_state(
            "No HARP frame assessment available yet",
            "Run Video Analysis to evaluate visible obstruction overlap, approaching two-wheeler motion, "
            "contributing risk factors, and frame-by-frame risk timeline.",
        )
        return

    rk1, rk2, rk3 = st.columns([1.2, 0.8, 1.2])
    with rk1:
        st.markdown(
            f"""
            <div class="drishti-kpi" style="border-top-color:{ACCENT_AMBER};">
                <div class="drishti-kpi-label">Candidate Risk Level</div>
                <div style="margin-top:0.4rem;">{risk_badge_html(risk.level)}</div>
                <div class="drishti-kpi-foot">Rule-based screening state</div>
            </div>
            """,
            unsafe_allow_html=True,
        )
    with rk2:
        render_kpi_card(
            "Screening Score",
            f"{risk.score:.2f}",
            "Scale 0.0–1.0 (not probability)",
            accent=ACCENT_RED if "ELEVATED" in risk.level else ACCENT_AMBER,
        )
    with rk3:
        render_kpi_card(
            "Obstruction Visible",
            "Yes" if risk.obstruction_detected else "No",
            risk.confidence,
            accent=ACCENT_PURPLE,
        )

    if not risk.sufficient_evidence or risk.level == RISK_INSUFFICIENT:
        render_callout(
            "<strong>Insufficient Evidence State:</strong> HARP detected insufficient scene evidence "
            "in the latest frame and refused to invent a risk score.",
            tone="cyan",
        )

    render_callout(f"<strong>Uncertainty:</strong> {risk.uncertainty}", tone="teal")

    # Explicit Evidence Available vs. Evidence Missing breakdown for judges.
    ev_available: list[str] = []
    ev_missing: list[str] = []
    if risk.obstruction_detected:
        ev_available.append("Visible obstruction vehicle overlaps configured obstruction zone.")
    else:
        ev_missing.append("No visible bus/truck/car overlapping obstruction zone (relying on manual zone).")
    if risk.approaching_tracks:
        ev_available.append(f"Tracked approaching two-wheeler motion IDs: {risk.approaching_tracks}.")
    else:
        ev_missing.append("No confirmed multi-frame approaching motorcycle trajectory in latest frame.")
    if risk.evidence.get("min_eta_proxy_s") is not None:
        ev_available.append(f"Image-space ETA proxy: {risk.evidence['min_eta_proxy_s']} s.")
    else:
        ev_missing.append("No valid ETA proxy (requires active closing trajectory).")
    ev_missing.append("Hidden-area occupancy is unobservable (cannot see through opaque objects).")
    ev_missing.append("Metric camera calibration / homography unavailable (scores are not collision probabilities).")

    ev_l, ev_r = st.columns(2, gap="large")
    with ev_l:
        render_module_card(
            "Evidence Available",
            " • ".join(ev_available) if ev_available else "Manual zone geometry only.",
            f"{len(ev_available)} item(s)",
            tone="teal" if ev_available else "muted",
        )
    with ev_r:
        render_module_card(
            "Evidence Missing / Limitations",
            " • ".join(ev_missing),
            f"{len(ev_missing)} gap(s)",
            tone="amber",
        )

    if risk.factors:
        fl, fr = st.columns([1.1, 1.0])
        fdf = pd.DataFrame(
            [
                {"Factor": f.name, "Contribution": f.contribution, "Evidence Detail": f.detail}
                for f in risk.factors
            ]
        )
        with fl:
            st.dataframe(fdf, width="stretch", hide_index=True)
        with fr:
            ffig = px.bar(
                fdf,
                x="Contribution",
                y="Factor",
                orientation="h",
                title="Contributing Factor Breakdown",
            )
            ffig.update_traces(marker_color=ACCENT_CYAN)
            apply_dark_plotly_theme(ffig, height=280)
            st.plotly_chart(ffig, width="stretch")

    with st.expander("View Explanation Reasons & Raw Evidence JSON"):
        for reason in risk.reasons:
            st.write(f"- {reason}")
        st.json(risk.evidence)

    timeline = st.session_state["last_harp_timeline"]
    if timeline:
        render_section_title("Frame-by-Frame Risk Timeline")
        tdf = pd.DataFrame(timeline)
        fig_t = px.line(
            tdf,
            x="timestamp_s",
            y="risk_score",
            hover_data=["frame", "risk_level", "detections", "obstruction_detected"],
            title="HARP Screening Score Over Video Time",
            labels={"timestamp_s": "Video Time (s)", "risk_score": "Screening Score (0–1)"},
        )
        fig_t.update_traces(line=dict(color=ACCENT_CYAN, width=2.2))
        fig_t.add_hline(
            y=DEFAULT_THRESHOLDS.harp_moderate_score,
            line_dash="dash",
            line_color=ACCENT_AMBER,
            annotation_text="Moderate",
        )
        fig_t.add_hline(
            y=DEFAULT_THRESHOLDS.harp_elevated_score,
            line_dash="dash",
            line_color=ACCENT_RED,
            annotation_text="Elevated",
        )
        fig_t.update_yaxes(range=[0, 1.05])
        apply_dark_plotly_theme(fig_t, height=340)
        st.plotly_chart(fig_t, width="stretch")


def _page_near_miss() -> None:
    render_top_bar("Near-Miss Analysis", "Trajectory & Interaction Proxies")
    render_page_header(
        "Near-Miss AI · Interaction Workspace",
        "Trajectory & Near-Miss Analysis",
        "Inspect ByteTrack paths, image-space proximity indicators, conflict-zone PET timestamps, "
        "and human-reviewable candidate interactions.",
    )

    st.markdown(
        """
        <div style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.9rem;">
            <span class="drishti-badge">Observed Detection: YOLO visible bbox</span>
            <span class="drishti-badge drishti-badge-amber">Candidate Interaction: Image-space proxy</span>
            <span class="drishti-badge drishti-badge-teal">Human-Reviewed Event: Verified in ROAD MEMORY</span>
            <span class="drishti-badge drishti-badge-purple">Calibrated Metric: Metric TTC / verified PET only</span>
        </div>
        """,
        unsafe_allow_html=True,
    )

    summaries = st.session_state["last_track_summaries"]
    traj_points = st.session_state["last_trajectory_points"]
    nm_events = st.session_state["last_near_miss_events"]
    untracked = st.session_state["last_untracked_count"]

    if not summaries:
        render_empty_state(
            "No tracked interactions available",
            "Run Video Analysis with 'Enable ByteTrack tracking' turned on in Model Configuration "
            "to populate object trajectories, path intersections, and conflict-zone PET indicators.",
        )
    else:
        k1, k2, k3 = st.columns(3)
        with k1:
            render_kpi_card("Tracked Road Users", len(summaries), "Unique persistent IDs", ACCENT_CYAN)
        with k2:
            render_kpi_card("Candidate Interactions", len(nm_events), "Pending human verification", ACCENT_AMBER)
        with k3:
            render_kpi_card("Untracked Skipped", untracked, "Detections missing track ID", ACCENT_PURPLE)

        if traj_points:
            render_section_title("Tracked Object Trajectories (Normalized Image Space)")
            pdf = pd.DataFrame(traj_points)
            pdf["Track"] = pdf["class_name"] + " #" + pdf["track_id"].astype(str)
            fig = px.line(
                pdf,
                x="x_norm",
                y="y_norm",
                color="Track",
                markers=True,
                hover_data=["frame_index", "timestamp_s", "confidence"],
                title="Ground-Contact Proxy Trajectories (Not Metric Coordinates)",
            )
            zone_cfg, _ = _get_active_zone_config()
            if zone_cfg is not None:
                cx1, cy1, cx2, cy2 = zone_cfg.conflict_zone
                fig.add_shape(
                    type="rect",
                    x0=cx1,
                    y0=cy1,
                    x1=cx2,
                    y1=cy2,
                    fillcolor="rgba(239, 68, 68, 0.16)",
                    line=dict(color=ACCENT_RED, width=2, dash="dash"),
                )
            fig.update_layout(
                xaxis=dict(range=[0, 1], title="Normalized X"),
                yaxis=dict(range=[1, 0], title="Normalized Y", scaleanchor="x", scaleratio=1),
            )
            apply_dark_plotly_theme(fig, height=430)
            st.plotly_chart(fig, width="stretch")

        render_section_title("Tracked Road User Summary")
        sdf = pd.DataFrame(
            [
                {
                    "Track ID": s.track_id,
                    "Class": s.class_name,
                    "Observed Frames": s.points,
                    "First Frame": s.first_frame,
                    "Last Frame": s.last_frame,
                    "Last Pos (norm)": f"({s.last_pos_norm[0]:.3f}, {s.last_pos_norm[1]:.3f})",
                    "Avg Speed (norm/s)": s.avg_speed_norm_per_s,
                    "In Conflict Zone": "Yes" if s.in_conflict_zone else "No",
                }
                for s in summaries
            ]
        )
        st.dataframe(sdf, width="stretch", hide_index=True)

        render_section_title("Candidate Interaction Timeline & Records")
        if nm_events:
            edf = pd.DataFrame(
                [
                    {
                        "Frame": e.frame_index,
                        "Time (s)": round(e.timestamp_s, 2),
                        "Track IDs": f"{e.track_ids[0]} & {e.track_ids[1]}",
                        "Classes": f"{e.classes[0]} ↔ {e.classes[1]}",
                        "Risk Level": e.risk_level,
                        "Score": e.risk_score,
                        "PET (s)": e.pet_s if e.pet_s is not None else "—",
                        "Pseudo-TTC Proxy (s)": e.ttc_proxy_s if e.ttc_proxy_s is not None else "—",
                        "Paths Intersect": "Yes" if e.trajectory_intersection else "No",
                        "Basis": e.measurement_basis,
                        "Status": e.review_status,
                        "Explanation": e.explanation,
                    }
                    for e in nm_events
                ]
            )
            tl_fig = px.scatter(
                edf,
                x="Time (s)",
                y="Score",
                color="Risk Level",
                size="Score",
                hover_data=["Frame", "Track IDs", "Classes", "Basis"],
                title="Candidate Interaction Timeline",
                color_discrete_map={
                    RISK_ELEVATED: ACCENT_RED,
                    RISK_MODERATE: ACCENT_AMBER,
                    RISK_LOW: ACCENT_TEAL,
                },
            )
            apply_dark_plotly_theme(tl_fig, height=280)
            st.plotly_chart(tl_fig, width="stretch")
            st.dataframe(edf, width="stretch", hide_index=True)
        else:
            render_callout(
                "No candidate near-miss interactions triggered in the processed frames. "
                "Absence of a trigger does not confirm the scene is safe.",
                tone="teal",
            )

    render_section_title("Calibrated Metric TTC / PET Calculator")
    render_callout(
        "Use strictly when you have manually measured/calibrated metric distances (metres, m/s) "
        "and verified conflict-zone entry/exit timestamps. Pixel coordinates are NOT metres.",
        tone="cyan",
    )
    tc1, tc2 = st.columns(2, gap="large")
    with tc1:
        st.caption("Time-to-Collision (Calibrated Metric Inputs)")
        dist_m = st.number_input("Distance (metres)", min_value=0.0, value=6.0, step=0.5)
        speed_mps = st.number_input("Closing speed (m/s)", min_value=0.0, value=3.0, step=0.5)
        ttc_val = estimate_ttc(dist_m, speed_mps)
        ttc_label = classify_candidate_ttc(ttc_val, threshold_s=DEFAULT_THRESHOLDS.near_miss_ttc_threshold_s)
        st.markdown(
            f"**TTC:** `{f'{ttc_val:.2f} s' if ttc_val is not None else 'Not valid'}` &nbsp;|&nbsp; "
            f"**Label:** `{ttc_label}`"
        )
    with tc2:
        st.caption("Post-Encroachment Time (Verified Timestamps)")
        exit_s = st.number_input("First user zone exit (s)", min_value=0.0, value=4.2, step=0.1)
        arr_s = st.number_input("Second user zone arrival (s)", min_value=0.0, value=5.5, step=0.1)
        pet_val = estimate_pet(exit_s, arr_s)
        st.markdown(
            f"**PET:** `{f'{pet_val:.2f} s' if pet_val is not None else 'Invalid (arrival < exit)'}`"
        )


def _page_road_memory() -> None:
    render_top_bar("ROAD MEMORY", "SQLite Historical Intelligence")
    render_page_header(
        "ROAD MEMORY · Historical Analytics",
        "Candidate Road Risk Intelligence",
        "Filter, review, chart, and export deduplicated candidate screening events. "
        "Stored records are never labeled as confirmed road accidents.",
    )

    rm_metrics = get_overview_metrics(DEFAULT_DB_PATH)
    rm_runs = get_analysis_runs(DEFAULT_DB_PATH, limit=30)
    rm_classes = rm_metrics.get("class_counts", {})

    render_section_title("Platform Analytics Summary (SQLite)")
    ak1, ak2, ak3, ak4 = st.columns(4)
    with ak1:
        render_kpi_card("Total Videos", rm_metrics["videos_analyzed"], "Logged analysis runs", ACCENT_CYAN)
    with ak2:
        render_kpi_card("Visible Objects", f"{rm_metrics['total_detections']:,}", "Cumulative detections", ACCENT_TEAL)
    with ak3:
        render_kpi_card(
            "Ped. / Moto",
            f"{rm_classes.get('person', 0):,} / {rm_classes.get('motorcycle', 0):,}",
            "Pedestrians / Motorcycles",
            ACCENT_AMBER,
        )
    with ak4:
        render_kpi_card(
            "Bus / Car",
            f"{rm_classes.get('bus', 0):,} / {rm_classes.get('car', 0):,}",
            f"Avg FPS: {rm_metrics['mean_fps']:.1f}" if rm_metrics["mean_fps"] > 0 else "Avg FPS: —",
            ACCENT_PURPLE,
        )

    if rm_runs:
        perf_df = pd.DataFrame(rm_runs).copy()
        perf_df["parsed_dt"] = pd.to_datetime(perf_df["created_at_utc"], errors="coerce")
        perf_df = perf_df.dropna(subset=["parsed_dt"]).sort_values("parsed_dt")
        if not perf_df.empty:
            perf_df["label"] = perf_df["video_name"].astype(str).str.slice(0, 22) + " (#" + perf_df["id"].astype(str) + ")"
            perf_fig = px.line(
                perf_df,
                x="label",
                y="mean_fps",
                markers=True,
                title="Processing Performance (Mean FPS per Analysis Run)",
                labels={"label": "Run", "mean_fps": "FPS"},
            )
            perf_fig.update_traces(line=dict(color=ACCENT_CYAN, width=2.2))
            apply_dark_plotly_theme(perf_fig, height=260)
            st.plotly_chart(perf_fig, width="stretch")

    all_events = query_events(db_path=DEFAULT_DB_PATH, limit=2000)
    if not all_events:
        render_empty_state(
            "No candidate events recorded yet",
            "Run a video analysis to populate your historical risk intelligence. "
            "Deduplicated HARP and Near-Miss candidate records will appear here for human review and CSV export.",
        )
        return

    all_videos = sorted({e["video_name"] for e in all_events})
    all_zones = sorted({e["camera_zone_id"] for e in all_events})

    f1, f2, f3, f4 = st.columns(4)
    sel_cat = f1.selectbox("Event category", ["All"] + list(EVENT_CATEGORIES))
    sel_level = f2.selectbox(
        "Risk level",
        ["All", RISK_ELEVATED, RISK_MODERATE, RISK_LOW, RISK_INSUFFICIENT],
    )
    sel_status = f3.selectbox("Review status", ["All"] + list(REVIEW_STATUSES))
    sel_video = f4.selectbox("Video name", ["All"] + all_videos)

    f5, f6, f7 = st.columns([1.2, 1.0, 1.0])
    sel_zone = f5.selectbox("Camera / zone ID", ["All"] + all_zones)
    use_dates = f6.checkbox("Filter UTC date range", value=False)
    start_str: str | None = None
    end_str: str | None = None
    if use_dates:
        start_dt = f6.date_input("Start date")
        end_dt = f7.date_input("End date")
        start_str = start_dt.isoformat()
        end_str = end_dt.isoformat()

    filtered = query_events(
        db_path=DEFAULT_DB_PATH,
        event_category=sel_cat,
        risk_level=sel_level,
        review_status=sel_status,
        video_name=sel_video,
        start_date=start_str,
        end_date=end_str,
        limit=2000,
    )
    if sel_zone != "All":
        filtered = [e for e in filtered if e["camera_zone_id"] == sel_zone]

    k1, k2, k3, k4 = st.columns(4)
    with k1:
        render_kpi_card("Filtered Events", len(filtered), f"{len(all_events)} total stored", ACCENT_CYAN)
    with k2:
        elev = sum(1 for e in filtered if e["risk_level"] == RISK_ELEVATED)
        render_kpi_card("Elevated Candidates", elev, "Requires priority review", ACCENT_RED)
    with k3:
        rev = sum(1 for e in filtered if e["review_status"] != "Pending Review")
        render_kpi_card("Reviewed Events", rev, "Completed human review", ACCENT_TEAL)
    with k4:
        render_kpi_card("Unique Zones", len({e["camera_zone_id"] for e in filtered}), "Camera viewpoints", ACCENT_PURPLE)

    if filtered:
        df = pd.DataFrame(filtered)
        df["parsed_ts"] = pd.to_datetime(df["timestamp_utc"], errors="coerce")

        c1, c2 = st.columns(2)
        with c1:
            cat_df = df.groupby("event_category").size().reset_index(name="count")
            fig_cat = px.bar(
                cat_df,
                x="event_category",
                y="count",
                color="event_category",
                title="Event Category Distribution",
            )
            apply_dark_plotly_theme(fig_cat, height=300)
            st.plotly_chart(fig_cat, width="stretch")
        with c2:
            lvl_df = df.groupby("risk_level").size().reset_index(name="count")
            fig_lvl = px.pie(
                lvl_df,
                names="risk_level",
                values="count",
                hole=0.52,
                title="Candidate Risk Distribution",
                color="risk_level",
                color_discrete_map={
                    RISK_ELEVATED: ACCENT_RED,
                    RISK_MODERATE: ACCENT_AMBER,
                    RISK_LOW: ACCENT_TEAL,
                    RISK_INSUFFICIENT: "#64748B",
                },
            )
            apply_dark_plotly_theme(fig_lvl, height=300)
            st.plotly_chart(fig_lvl, width="stretch")

        ts_valid = df.dropna(subset=["parsed_ts"]).copy()
        if not ts_valid.empty:
            ts_valid["date"] = ts_valid["parsed_ts"].dt.date.astype(str)
            trend_df = ts_valid.groupby(["date", "risk_level"]).size().reset_index(name="count")
            fig_time = px.bar(
                trend_df,
                x="date",
                y="count",
                color="risk_level",
                title="Historical Candidate Event Trend (UTC Date)",
                color_discrete_map={
                    RISK_ELEVATED: ACCENT_RED,
                    RISK_MODERATE: ACCENT_AMBER,
                    RISK_LOW: ACCENT_TEAL,
                    RISK_INSUFFICIENT: "#64748B",
                },
            )
            apply_dark_plotly_theme(fig_time, height=300)
            st.plotly_chart(fig_time, width="stretch")

        render_section_title("Stored Event Records")
        st.dataframe(df.drop(columns=["parsed_ts"], errors="ignore"), width="stretch", hide_index=True)

        render_section_title("Human Review & Export")
        rc1, rc2, rc3 = st.columns([1, 1.4, 1])
        target_id = int(rc1.selectbox("Event ID", options=[e["id"] for e in filtered]))
        new_status = rc2.selectbox("Review status", options=list(REVIEW_STATUSES))
        if rc3.button("Update Status", type="primary", width="stretch"):
            if update_review_status(target_id, new_status, db_path=DEFAULT_DB_PATH):
                st.success(f"Event #{target_id} updated to '{new_status}'.")
                st.rerun()
            else:
                st.error(f"Event #{target_id} not found.")

        ex1, ex2 = st.columns(2)
        ex1.download_button(
            "Export Filtered Events (CSV)",
            data=export_events_csv(events=filtered, only_reviewed=False),
            file_name="drishti_candidate_events.csv",
            mime="text/csv",
            width="stretch",
        )
        ex2.download_button(
            "Export Reviewed Events Only (CSV)",
            data=export_events_csv(events=filtered, only_reviewed=True),
            file_name="drishti_reviewed_events.csv",
            mime="text/csv",
            width="stretch",
        )

    st.divider()
    with st.expander("Danger Zone — Reset ROAD MEMORY Database"):
        render_callout(
            "This permanently deletes all stored candidate events and video analysis run history.",
            tone="red",
        )
        confirm_reset = st.checkbox("I confirm permanently clearing all ROAD MEMORY records.")
        if st.button("Reset Database", disabled=not confirm_reset):
            reset_database(DEFAULT_DB_PATH)
            st.success("ROAD MEMORY database has been reset.")
            st.rerun()


def _page_about() -> None:
    render_top_bar("About & Methodology", "Research Prototype Documentation")
    render_page_header(
        "Architecture & Scientific Integrity",
        "About DRISHTI & Methodology",
        "Dynamic Road Intelligence for Safety, Hazard Tracking and Intervention — "
        "Road Safety Innovation Challenge & Hackathon 2027 (Theme 2).",
    )

    p1, p2 = st.columns(2, gap="large")
    with p1:
        render_module_card(
            "The Road Safety Problem",
            "Indian mixed-traffic roads expose pedestrians and two-wheeler riders to sudden "
            "conflicts near stopped buses, parked vehicles, and blind roadside edges. "
            "Traditional object detectors only identify currently visible road users.",
            "Occlusion Gap",
            tone="red",
        )
    with p2:
        render_module_card(
            "DRISHTI's Proposed Solution",
            "Combines visible detection, persistent tracking, manually calibrated occlusion "
            "zones, image-space trajectory proxies, and historical event memory to flag "
            "candidate emergence risks earlier for human review.",
            "Explainable AI",
            tone="teal",
        )

    render_section_title("Four Core Modules")
    m1, m2, m3, m4 = st.columns(4)
    with m1:
        render_module_card(
            "NETRA",
            "Pretrained Ultralytics YOLO detection and ByteTrack IDs for person, bicycle, motorcycle, car, bus, and truck.",
            "Module A",
            tone="cyan",
        )
    with m2:
        render_module_card(
            "HARP",
            "Occlusion-aware risk engine scoring visible obstruction overlap, conflict proximity, motion trend, and uncertainty.",
            "Module B",
            tone="purple",
        )
    with m3:
        render_module_card(
            "Near-Miss AI",
            "Track path intersections, image-space closing proxies, conflict-zone PET timestamps, and metric TTC calculator.",
            "Module C",
            tone="amber",
        )
    with m4:
        render_module_card(
            "ROAD MEMORY",
            "SQLite historical store with cooldown deduplication, filtering, human review status, trend charts, and CSV export.",
            "Module D",
            tone="teal",
        )

    render_section_title("Technical Architecture Diagram")
    architecture_html = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    background: transparent;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    overflow: hidden;
  }
  .arch-wrap {
    width: 100%;
    background: #18263A;
    border: 1px solid rgba(148, 163, 184, 0.20);
    border-radius: 12px;
    padding: 18px 16px 14px 16px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }
  .arch-svg {
    width: 100%;
    max-width: 1120px;
    height: auto;
    display: block;
    margin: 0 auto;
  }
  .arch-legend {
    margin-top: 10px;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 14px;
    font-size: 11px;
    color: #94A3B8;
  }
  .arch-legend span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    display: inline-block;
  }
</style>
</head>
<body>
  <div class="arch-wrap">
    <svg class="arch-svg" viewBox="0 0 1120 288" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="DRISHTI Technical Architecture Diagram">
      <defs>
        <marker id="arr-cyan" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
          <path d="M0,1 L8,4.5 L0,8 Z" fill="#22D3EE"/>
        </marker>
        <marker id="arr-purple" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
          <path d="M0,1 L8,4.5 L0,8 Z" fill="#A855F7"/>
        </marker>
        <marker id="arr-amber" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
          <path d="M0,1 L8,4.5 L0,8 Z" fill="#F59E0B"/>
        </marker>
        <marker id="arr-teal" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
          <path d="M0,1 L8,4.5 L0,8 Z" fill="#14B8A6"/>
        </marker>
        <marker id="arr-blue" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
          <path d="M0,1 L8,4.5 L0,8 Z" fill="#3B82F6"/>
        </marker>
      </defs>

      <!-- Background frame grid accent -->
      <rect x="2" y="2" width="1116" height="284" rx="10" fill="#121D2E" stroke="rgba(148,163,184,0.12)" stroke-width="1"/>

      <!-- Connectors -->
      <!-- Input -> NETRA -->
      <path d="M 164 144 L 198 144" fill="none" stroke="#22D3EE" stroke-width="2.2" marker-end="url(#arr-cyan)"/>
      <!-- NETRA -> HARP (upper branch) -->
      <path d="M 378 124 C 406 124, 404 72, 430 72" fill="none" stroke="#A855F7" stroke-width="2.2" marker-end="url(#arr-purple)"/>
      <!-- NETRA -> Near-Miss AI (lower branch) -->
      <path d="M 378 164 C 406 164, 404 216, 430 216" fill="none" stroke="#F59E0B" stroke-width="2.2" marker-end="url(#arr-amber)"/>
      <!-- HARP -> Event Manager -->
      <path d="M 636 72 C 662 72, 658 128, 682 128" fill="none" stroke="#A855F7" stroke-width="2.0" marker-end="url(#arr-purple)"/>
      <!-- Near-Miss AI -> Event Manager -->
      <path d="M 636 216 C 662 216, 658 160, 682 160" fill="none" stroke="#F59E0B" stroke-width="2.0" marker-end="url(#arr-amber)"/>
      <!-- Event Manager -> ROAD MEMORY -->
      <path d="M 792 144 L 820 144" fill="none" stroke="#14B8A6" stroke-width="2.2" marker-end="url(#arr-teal)"/>
      <!-- ROAD MEMORY -> Dashboard -->
      <path d="M 970 144 L 998 144" fill="none" stroke="#3B82F6" stroke-width="2.2" marker-end="url(#arr-blue)"/>
      <!-- Dashed direct preview link: NETRA -> Dashboard -->
      <path d="M 289 194 L 289 264 L 1053 264 L 1053 196" fill="none" stroke="rgba(34,211,238,0.45)" stroke-width="1.5" stroke-dasharray="5,5" marker-end="url(#arr-blue)"/>
      <text x="672" y="257" text-anchor="middle" fill="#64748B" font-size="10.5">Annotated frames &amp; live preview stream</text>

      <!-- 1. Road Video / Image Input -->
      <rect x="18" y="96" width="146" height="96" rx="10" fill="#18263A" stroke="#64748B" stroke-width="1.8"/>
      <rect x="18" y="96" width="146" height="6" rx="3" fill="#94A3B8"/>
      <text x="91" y="128" text-anchor="middle" fill="#F1F5F9" font-size="12.5" font-weight="700">Road Video / Image</text>
      <text x="91" y="147" text-anchor="middle" fill="#CBD5E1" font-size="11.5" font-weight="600">Input</text>
      <text x="91" y="170" text-anchor="middle" fill="#94A3B8" font-size="10">Upload · Sample Dataset</text>

      <!-- 2. NETRA (Cyan) -->
      <rect x="200" y="94" width="178" height="100" rx="10" fill="#18263A" stroke="#22D3EE" stroke-width="2.0"/>
      <rect x="200" y="94" width="178" height="6" rx="3" fill="#22D3EE"/>
      <text x="289" y="126" text-anchor="middle" fill="#22D3EE" font-size="14" font-weight="700">NETRA</text>
      <text x="289" y="146" text-anchor="middle" fill="#E2E8F0" font-size="10.8" font-weight="600">YOLO Object Detection</text>
      <text x="289" y="163" text-anchor="middle" fill="#CBD5E1" font-size="10.5">+ ByteTrack Tracking</text>
      <text x="289" y="180" text-anchor="middle" fill="#64748B" font-size="9.5">6 road-user classes · Track IDs</text>

      <!-- 3. HARP (Purple) -->
      <rect x="432" y="24" width="204" height="96" rx="10" fill="#18263A" stroke="#A855F7" stroke-width="2.0"/>
      <rect x="432" y="24" width="204" height="6" rx="3" fill="#A855F7"/>
      <text x="534" y="55" text-anchor="middle" fill="#D8B4FE" font-size="14" font-weight="700">HARP</text>
      <text x="534" y="75" text-anchor="middle" fill="#E2E8F0" font-size="10.8" font-weight="600">Hidden-Area Risk Screening</text>
      <text x="534" y="93" text-anchor="middle" fill="#94A3B8" font-size="9.8">Manual zones · Explainable factors</text>
      <text x="534" y="108" text-anchor="middle" fill="#94A3B8" font-size="9.5">Uncertainty &amp; insufficient-evidence state</text>

      <!-- 4. Near-Miss AI (Amber) -->
      <rect x="432" y="168" width="204" height="82" rx="10" fill="#18263A" stroke="#F59E0B" stroke-width="2.0"/>
      <rect x="432" y="168" width="204" height="6" rx="3" fill="#F59E0B"/>
      <text x="534" y="198" text-anchor="middle" fill="#FCD34D" font-size="13.5" font-weight="700">Near-Miss AI</text>
      <text x="534" y="217" text-anchor="middle" fill="#E2E8F0" font-size="10.5" font-weight="600">Trajectory &amp; Interaction Analysis</text>
      <text x="534" y="235" text-anchor="middle" fill="#94A3B8" font-size="9.6">Path intersections · PET / TTC proxies</text>

      <!-- Event Manager bridge -->
      <rect x="684" y="106" width="108" height="76" rx="8" fill="#0F1B2B" stroke="#14B8A6" stroke-width="1.4" stroke-dasharray="4,3"/>
      <text x="738" y="135" text-anchor="middle" fill="#5EEAD4" font-size="11" font-weight="700">Event</text>
      <text x="738" y="150" text-anchor="middle" fill="#5EEAD4" font-size="11" font-weight="700">Manager</text>
      <text x="738" y="168" text-anchor="middle" fill="#94A3B8" font-size="9.3">Cooldown Dedup</text>

      <!-- 5. ROAD MEMORY (Teal) -->
      <rect x="822" y="94" width="148" height="100" rx="10" fill="#18263A" stroke="#14B8A6" stroke-width="2.0"/>
      <rect x="822" y="94" width="148" height="6" rx="3" fill="#14B8A6"/>
      <text x="896" y="126" text-anchor="middle" fill="#5EEAD4" font-size="13" font-weight="700">ROAD MEMORY</text>
      <text x="896" y="146" text-anchor="middle" fill="#E2E8F0" font-size="10.5" font-weight="600">SQLite Historical</text>
      <text x="896" y="162" text-anchor="middle" fill="#CBD5E1" font-size="10.2">Candidate Events</text>
      <text x="896" y="180" text-anchor="middle" fill="#64748B" font-size="9.5">Filter · Trends · CSV</text>

      <!-- 6. DRISHTI Dashboard (Blue) -->
      <rect x="1000" y="94" width="106" height="100" rx="10" fill="#18263A" stroke="#3B82F6" stroke-width="2.0"/>
      <rect x="1000" y="94" width="106" height="6" rx="3" fill="#3B82F6"/>
      <text x="1053" y="124" text-anchor="middle" fill="#60A5FA" font-size="12.5" font-weight="700">DRISHTI</text>
      <text x="1053" y="139" text-anchor="middle" fill="#60A5FA" font-size="11.5" font-weight="700">Dashboard</text>
      <text x="1053" y="159" text-anchor="middle" fill="#E2E8F0" font-size="9.6">Visualisation,</text>
      <text x="1053" y="172" text-anchor="middle" fill="#CBD5E1" font-size="9.6">Human Review</text>
      <text x="1053" y="185" text-anchor="middle" fill="#94A3B8" font-size="9.6">&amp; Export</text>
    </svg>
    <div class="arch-legend">
      <span><i class="dot" style="background:#94A3B8;"></i>Input Media</span>
      <span><i class="dot" style="background:#22D3EE;"></i>NETRA (Cyan)</span>
      <span><i class="dot" style="background:#A855F7;"></i>HARP (Purple)</span>
      <span><i class="dot" style="background:#F59E0B;"></i>Near-Miss AI (Amber)</span>
      <span><i class="dot" style="background:#14B8A6;"></i>ROAD MEMORY (Teal)</span>
      <span><i class="dot" style="background:#3B82F6;"></i>Dashboard (Blue)</span>
    </div>
  </div>
</body>
</html>"""
    components.html(architecture_html, height=372, scrolling=False)

    render_section_title("End-to-End Workflow")
    s1, s2, s3, s4 = st.columns(4)
    steps = [
        (s1, "Step 01", "Ingest Footage", "Select a local sample clip/frame or upload permitted road video."),
        (s2, "Step 02", "Detect & Track", "NETRA extracts visible bounding boxes, classes, confidences, and ByteTrack IDs."),
        (s3, "Step 03", "Screen Risks", "HARP and Near-Miss AI generate explainable, uncertainty-aware candidate alerts."),
        (s4, "Step 04", "Review & Learn", "ROAD MEMORY deduplicates records for human verification and CSV evaluation."),
    ]
    for col, num, title, desc in steps:
        with col:
            st.markdown(
                f'<div class="drishti-step" style="min-height:118px;">'
                f'<div class="drishti-step-num">{num}</div>'
                f'<div class="drishti-step-title">{title}</div>'
                f'<div class="drishti-step-desc">{desc}</div>'
                f'</div>',
                unsafe_allow_html=True,
            )

    render_section_title("Technology Stack")
    stack = ["Python 3.11 / 3.12", "Streamlit", "Ultralytics YOLO", "OpenCV", "ByteTrack", "SQLite", "Pandas", "Plotly", "NumPy", "Pytest"]
    pills_html = " ".join(f'<span class="drishti-badge">{item}</span>' for item in stack)
    st.markdown(f'<div style="display:flex;flex-wrap:wrap;gap:0.45rem;">{pills_html}</div>', unsafe_allow_html=True)

    render_section_title("Datasets & Model Attribution")
    a1, a2 = st.columns(2, gap="large")
    with a1:
        render_callout(f"<strong>Pretrained Model:</strong> {MODEL_ATTRIBUTION}", tone="cyan")
    with a2:
        render_callout(
            "<strong>Recommended Research Datasets (not bundled):</strong> "
            "India Driving Dataset (IDD) — https://idd.insaan.iiit.ac.in/ &nbsp;·&nbsp; "
            "BDD100K — https://bdd-data.berkeley.edu/",
            tone="teal",
        )

    render_section_title("Responsible AI & Known Limitations")
    l1, l2 = st.columns(2, gap="large")
    with l1:
        render_module_card(
            "Opacity & Calibration Limits",
            "HARP cannot see through opaque vehicles or confirm hidden pedestrians. "
            "Pixel coordinates are not real-world metres; speeds, ETAs, and pseudo-TTC "
            "values are uncalibrated proxies unless camera homography is provided.",
            "Scientific Honesty",
            tone="amber",
        )
    with l2:
        render_module_card(
            "Privacy & Human-in-the-Loop",
            "Accuracy claims require held-out, manually annotated clips split by video/camera. "
            "Blur faces and number plates before sharing media. Never deploy DRISHTI for "
            "operational traffic control or real-time driver warnings.",
            "Governance",
            tone="purple",
        )


def main() -> None:
    inject_global_styles()
    _init_session_state()
    page, model_name, confidence, use_tracking, max_frames, save_annotated = _render_sidebar()

    if page == "Overview":
        _page_overview()
    elif page == "Video Analysis":
        _page_video_analysis(model_name, confidence, use_tracking, max_frames, save_annotated)
    elif page == "Image Testing — NETRA":
        _page_image_testing(model_name, confidence)
    elif page == "Sample Dataset Gallery":
        _page_dataset_gallery(model_name, confidence)
    elif page == "HARP Risk Analysis":
        _page_harp()
    elif page == "Near-Miss Analysis":
        _page_near_miss()
    elif page == "ROAD MEMORY":
        _page_road_memory()
    elif page == "About & Methodology":
        _page_about()

    render_footer()


if __name__ == "__main__":
    main()

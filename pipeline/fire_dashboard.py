#!/usr/bin/env python3
r"""
fire_dashboard.py - interactive national dashboard for the Iran fire-event analysis (Streamlit + Plotly).

  pip install streamlit plotly scipy pyarrow
  streamlit run fire_dashboard.py

Reads the OUTPUT of event_classes.py (events_classified_<sensor>.parquet/.csv). Optional extras (auto-detected):
  data\geo\IRN_ADM1.geojson                         province polygons (created by clean_fires.py)
  data\classified_*\class_weather_tests.csv         pre-computed weather tests with robustness flags
  data\firms_raw\*_daily_coverage.csv, gap_days_action.csv   data-gap diagnostics
Everything runs locally: no map tiles, no internet needed.
"""
import glob, json, math, os, re
from pathlib import Path
import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
from scipy import stats
import streamlit as st

st.set_page_config(page_title="Iran fire events - national dashboard", layout="wide")

# ----------------------------------------------------------------------------- language
TR = {
 "en": {
  "title": "Iran fire events - national analysis dashboard", "lang": "Language / \u0632\u0628\u0627\u0646",
  "sub": "VIIRS active-fire events, land-cover based classes (hypotheses, not verified causes). Use the filters on the left.",
  "data": "Data", "events_file": "Events file", "found": "Detected files", "geojson": "Province GeoJSON", "filters": "Filters",
  "fy": "Fire-year (Oct-Sep)", "months": "Period (year-month)", "calm": "Calendar months", "classes": "Event classes",
  "prov": "Provinces", "types": "Typology type_id", "minfrp": "Minimum total FRP", "dur": "Duration (days)",
  "excl_gap": "Exclude events touching an unpatched data gap", "only_susp": "Only suspect-site flagged events",
  "n_sel": "events selected", "no_data": "No events match the filters.",
  "k_events": "Events", "k_frp": "Total FRP (MW)", "k_area": "Total area (km2)", "k_prov": "Provinces", "k_dur": "Median duration (d)",
  "k_top": "Top province share", "k_susp": "Suspect-source share",
  "t_over": "Overview", "t_map": "Map", "t_seas": "Seasonality", "t_cls": "Classes", "t_hot": "Hotspots", "t_wx": "Weather",
  "t_qa": "Data quality", "t_val": "Validation", "t_prov": "Province report", "t_meth": "Methods & limits", "t_data": "Data",
  "ev_month": "Events starting per month", "ev_class": "Class composition", "ev_prov": "Events per province (top 15)",
  "ev_fy": "Events per fire-year and class", "ci": "share with 95% Wilson CI", "count": "events", "share": "share (%)",
  "metric": "Map metric", "m_events": "Events", "m_frp": "Total FRP", "m_area": "Total area", "show_pts": "Show event points",
  "pt_size": "Point size", "heat_mode": "Heatmap values", "h_count": "Counts", "h_log": "log10(1+count)", "h_row": "Row share (%)",
  "cls_month": "Class x calendar month", "prov_month": "Province x month", "top_n": "Top N provinces", "per_year": "Monthly counts by fire-year",
  "sel_class": "Class", "yvar": "Metric", "violin": "Distribution by class", "profile": "Class profile (median [IQR])",
  "lc_type": "Typology type x land cover", "lc_frac": "Mean land-cover composition in 500 m buffer",
  "grid": "Grid size (degrees)", "min_ev": "Minimum events per cell", "hot_tbl": "Recurrent hotspot cells",
  "wx_var": "Weather variable", "wx_y": "Event metric", "wx_grp": "Group", "wx_note": "Exploratory, non-causal. Spearman rho with bootstrap 95% CI; month/year-adjusted rho removes seasonality.",
  "wx_pre": "Pre-computed tests (event_classes.py)", "wx_all": "All events",
  "qa_cov": "Daily detections (S-NPP) and problem days", "qa_flags": "Events touching data gaps / patched days",
  "val_intro": "Stratified random sample for visual checking (Sentinel-2 / satellite imagery). Mark whether the assigned class is correct.",
  "val_n": "Events per class", "val_seed": "Random seed", "val_new": "Draw new sample", "val_file": "Labels file (CSV)", "val_save": "Save labels",
  "val_prec": "Class precision from your labels (Yes / (Yes + No))", "val_dl": "Download labels",
  "prov_sel": "Province", "prov_ts": "Monthly events", "prov_mix": "Class mix", "prov_top": "Largest events (by FRP)",
  "download": "Download filtered events (CSV)", "table": "Events table",
  "meth": ("**What this is.** Fire events are spatio-temporal clusters of VIIRS 375 m detections (static flares removed). "
           "Classes come from land cover at the event centroid and typology flags: they are *hypotheses* about fire type, not ground truth.\n\n"
           "**Main limits.** (1) Satellite overpasses miss short/small/cloud-covered fires. (2) Land cover is a single epoch. "
           "(3) Khuzestan dominates national totals. (4) Weather associations are exploratory and non-causal. "
           "(5) 'Suspect thermal source' is inferred from recurrence/night/flags, not facility records. "
           "(6) Trends in counts can come from sensor changes, gap patching or clustering parameters.\n\n"
           "Use the Validation tab to measure the real precision of each class before publishing."),
 },
 "fa": {
  "title": "\u062f\u0627\u0634\u0628\u0648\u0631\u062f \u062a\u062d\u0644\u06cc\u0644 \u06a9\u0634\u0648\u0631\u06cc \u0631\u0648\u06cc\u062f\u0627\u062f\u0647\u0627\u06cc \u0622\u062a\u0634\u200c\u0633\u0648\u0632\u06cc \u0627\u06cc\u0631\u0627\u0646", "lang": "Language / \u0632\u0628\u0627\u0646",
  "sub": "\u0631\u0648\u06cc\u062f\u0627\u062f\u0647\u0627\u06cc \u0622\u062a\u0634 VIIRS\u060c \u06a9\u0644\u0627\u0633\u200c\u0647\u0627 \u0628\u0631 \u067e\u0627\u06cc\u0647 \u06a9\u0627\u0631\u0628\u0631\u06cc \u0632\u0645\u06cc\u0646 (\u0641\u0631\u0636\u06cc\u0647\u060c \u0646\u0647 \u0639\u0644\u062a \u062a\u0623\u06cc\u06cc\u062f\u0634\u062f\u0647). \u0627\u0632 \u0641\u06cc\u0644\u062a\u0631\u0647\u0627\u06cc \u0633\u0645\u062a \u0686\u067e \u0627\u0633\u062a\u0641\u0627\u062f\u0647 \u06a9\u0646\u06cc\u062f.",
  "data": "\u062f\u0627\u062f\u0647", "events_file": "\u0641\u0627\u06cc\u0644 \u0631\u0648\u06cc\u062f\u0627\u062f\u0647\u0627", "found": "\u0641\u0627\u06cc\u0644\u200c\u0647\u0627\u06cc \u067e\u06cc\u062f\u0627\u0634\u062f\u0647", "geojson": "GeoJSON \u0627\u0633\u062a\u0627\u0646\u200c\u0647\u0627", "filters": "\u0641\u06cc\u0644\u062a\u0631\u0647\u0627",
  "fy": "\u0633\u0627\u0644 \u0622\u062a\u0634 (\u0645\u0647\u0631 \u062a\u0627 \u0634\u0647\u0631\u06cc\u0648\u0631 \u0645\u06cc\u0644\u0627\u062f\u06cc: \u0627\u06a9\u062a\u0628\u0631-\u0633\u067e\u062a\u0627\u0645\u0628\u0631)", "months": "\u0628\u0627\u0632\u0647 \u0632\u0645\u0627\u0646\u06cc (\u0633\u0627\u0644-\u0645\u0627\u0647)", "calm": "\u0645\u0627\u0647\u200c\u0647\u0627\u06cc \u062a\u0642\u0648\u06cc\u0645\u06cc", "classes": "\u06a9\u0644\u0627\u0633 \u0631\u0648\u06cc\u062f\u0627\u062f",
  "prov": "\u0627\u0633\u062a\u0627\u0646\u200c\u0647\u0627", "types": "\u062a\u06cc\u067e (type_id)", "minfrp": "\u062d\u062f\u0627\u0642\u0644 \u0645\u062c\u0645\u0648\u0639 FRP", "dur": "\u0645\u062f\u062a (\u0631\u0648\u0632)",
  "excl_gap": "\u062d\u0630\u0641 \u0631\u0648\u06cc\u062f\u0627\u062f\u0647\u0627\u06cc \u0645\u062a\u0645\u0627\u0633 \u0628\u0627 \u062e\u0644\u0623 \u062f\u0627\u062f\u0647 \u062a\u0631\u0645\u06cc\u0645\u200c\u0646\u0634\u062f\u0647", "only_susp": "\u0641\u0642\u0637 \u0631\u0648\u06cc\u062f\u0627\u062f\u0647\u0627\u06cc \u067e\u0631\u0686\u0645\u200c\u062f\u0627\u0631 \u0645\u0634\u06a9\u0648\u06a9",
  "n_sel": "\u0631\u0648\u06cc\u062f\u0627\u062f \u0627\u0646\u062a\u062e\u0627\u0628\u200c\u0634\u062f\u0647", "no_data": "\u0647\u06cc\u0686 \u0631\u0648\u06cc\u062f\u0627\u062f\u06cc \u0628\u0627 \u0627\u06cc\u0646 \u0641\u06cc\u0644\u062a\u0631\u0647\u0627 \u0646\u06cc\u0633\u062a.",
  "k_events": "\u0631\u0648\u06cc\u062f\u0627\u062f\u0647\u0627", "k_frp": "\u0645\u062c\u0645\u0648\u0639 FRP (\u0645\u06af\u0627\u0648\u0627\u062a)", "k_area": "\u0645\u062c\u0645\u0648\u0639 \u0645\u0633\u0627\u062d\u062a (\u06a9\u06cc\u0644\u0648\u0645\u062a\u0631 \u0645\u0631\u0628\u0639)", "k_prov": "\u0627\u0633\u062a\u0627\u0646\u200c\u0647\u0627", "k_dur": "\u0645\u06cc\u0627\u0646\u0647 \u0645\u062f\u062a (\u0631\u0648\u0632)",
  "k_top": "\u0633\u0647\u0645 \u0628\u0632\u0631\u06af\u200c\u062a\u0631\u06cc\u0646 \u0627\u0633\u062a\u0627\u0646", "k_susp": "\u0633\u0647\u0645 \u0645\u0646\u0628\u0639 \u0645\u0634\u06a9\u0648\u06a9",
  "t_over": "\u0646\u0645\u0627\u06cc \u06a9\u0644\u06cc", "t_map": "\u0646\u0642\u0634\u0647", "t_seas": "\u0641\u0635\u0644\u06cc \u0628\u0648\u062f\u0646", "t_cls": "\u06a9\u0644\u0627\u0633\u200c\u0647\u0627", "t_hot": "\u06a9\u0627\u0646\u0648\u0646\u200c\u0647\u0627\u06cc \u062a\u06a9\u0631\u0627\u0631\u0634\u0648\u0646\u062f\u0647", "t_wx": "\u0647\u0648\u0627\u0634\u0646\u0627\u0633\u06cc",
  "t_qa": "\u06a9\u06cc\u0641\u06cc\u062a \u062f\u0627\u062f\u0647", "t_val": "\u0627\u0639\u062a\u0628\u0627\u0631\u0633\u0646\u062c\u06cc", "t_prov": "\u06af\u0632\u0627\u0631\u0634 \u0627\u0633\u062a\u0627\u0646", "t_meth": "\u0631\u0648\u0634 \u0648 \u0645\u062d\u062f\u0648\u062f\u06cc\u062a\u200c\u0647\u0627", "t_data": "\u062f\u0627\u062f\u0647",
  "ev_month": "\u0631\u0648\u06cc\u062f\u0627\u062f\u0647\u0627\u06cc \u0634\u0631\u0648\u0639\u200c\u0634\u062f\u0647 \u062f\u0631 \u0647\u0631 \u0645\u0627\u0647", "ev_class": "\u062a\u0631\u06a9\u06cc\u0628 \u06a9\u0644\u0627\u0633\u200c\u0647\u0627", "ev_prov": "\u0631\u0648\u06cc\u062f\u0627\u062f \u062f\u0631 \u0647\u0631 \u0627\u0633\u062a\u0627\u0646 (\u06f1\u06f5 \u0627\u0633\u062a\u0627\u0646 \u0628\u0631\u062a\u0631)",
  "ev_fy": "\u0631\u0648\u06cc\u062f\u0627\u062f \u062f\u0631 \u0647\u0631 \u0633\u0627\u0644 \u0622\u062a\u0634 \u0648 \u06a9\u0644\u0627\u0633", "ci": "\u0633\u0647\u0645 \u0628\u0627 \u0628\u0627\u0632\u0647 \u0627\u0637\u0645\u06cc\u0646\u0627\u0646 \u06f9\u06f5\u066a \u0648\u06cc\u0644\u0633\u0648\u0646", "count": "\u0631\u0648\u06cc\u062f\u0627\u062f", "share": "\u0633\u0647\u0645 (\u066a)",
  "metric": "\u0645\u0639\u06cc\u0627\u0631 \u0646\u0642\u0634\u0647", "m_events": "\u062a\u0639\u062f\u0627\u062f \u0631\u0648\u06cc\u062f\u0627\u062f", "m_frp": "\u0645\u062c\u0645\u0648\u0639 FRP", "m_area": "\u0645\u062c\u0645\u0648\u0639 \u0645\u0633\u0627\u062d\u062a", "show_pts": "\u0646\u0645\u0627\u06cc\u0634 \u0646\u0642\u0627\u0637 \u0631\u0648\u06cc\u062f\u0627\u062f",
  "pt_size": "\u0627\u0646\u062f\u0627\u0632\u0647 \u0646\u0642\u0637\u0647", "heat_mode": "\u0645\u0642\u0627\u062f\u06cc\u0631 \u0646\u0642\u0634\u0647 \u062d\u0631\u0627\u0631\u062a\u06cc", "h_count": "\u062a\u0639\u062f\u0627\u062f", "h_log": "log10(1+\u062a\u0639\u062f\u0627\u062f)", "h_row": "\u0633\u0647\u0645 \u0647\u0631 \u0633\u0637\u0631 (\u066a)",
  "cls_month": "\u06a9\u0644\u0627\u0633 \u00d7 \u0645\u0627\u0647 \u062a\u0642\u0648\u06cc\u0645\u06cc", "prov_month": "\u0627\u0633\u062a\u0627\u0646 \u00d7 \u0645\u0627\u0647", "top_n": "\u062a\u0639\u062f\u0627\u062f \u0627\u0633\u062a\u0627\u0646\u200c\u0647\u0627\u06cc \u0628\u0631\u062a\u0631", "per_year": "\u062a\u0639\u062f\u0627\u062f \u0645\u0627\u0647\u0627\u0646\u0647 \u0628\u0647 \u062a\u0641\u06a9\u06cc\u06a9 \u0633\u0627\u0644 \u0622\u062a\u0634",
  "sel_class": "\u06a9\u0644\u0627\u0633", "yvar": "\u0645\u0639\u06cc\u0627\u0631", "violin": "\u062a\u0648\u0632\u06cc\u0639 \u0628\u0647 \u062a\u0641\u06a9\u06cc\u06a9 \u06a9\u0644\u0627\u0633",
  "profile": "\u0645\u0634\u062e\u0635\u0627\u062a \u06a9\u0644\u0627\u0633 (\u0645\u06cc\u0627\u0646\u0647 [\u0628\u0627\u0632\u0647 \u0645\u06cc\u0627\u0646\u06a9\u0648\u0627\u0631\u062a\u06cc\u0644])", "lc_type": "\u062a\u06cc\u067e \u00d7 \u06a9\u0627\u0631\u0628\u0631\u06cc \u0632\u0645\u06cc\u0646", "lc_frac": "\u062a\u0631\u06a9\u06cc\u0628 \u0645\u06cc\u0627\u0646\u06af\u06cc\u0646 \u06a9\u0627\u0631\u0628\u0631\u06cc \u0632\u0645\u06cc\u0646 \u062f\u0631 \u0628\u0627\u0641\u0631 \u06f5\u06f0\u06f0 \u0645\u062a\u0631\u06cc",
  "grid": "\u0627\u0646\u062f\u0627\u0632\u0647 \u0633\u0644\u0648\u0644 (\u062f\u0631\u062c\u0647)", "min_ev": "\u062d\u062f\u0627\u0642\u0644 \u0631\u0648\u06cc\u062f\u0627\u062f \u062f\u0631 \u0647\u0631 \u0633\u0644\u0648\u0644", "hot_tbl": "\u0633\u0644\u0648\u0644\u200c\u0647\u0627\u06cc \u062a\u06a9\u0631\u0627\u0631\u0634\u0648\u0646\u062f\u0647",
  "wx_var": "\u0645\u062a\u063a\u06cc\u0631 \u0647\u0648\u0627\u0634\u0646\u0627\u0633\u06cc", "wx_y": "\u0645\u0639\u06cc\u0627\u0631 \u0631\u0648\u06cc\u062f\u0627\u062f", "wx_grp": "\u06af\u0631\u0648\u0647", "wx_note": "\u0627\u06a9\u062a\u0634\u0627\u0641\u06cc \u0648 \u0628\u062f\u0648\u0646 \u0627\u062f\u0639\u0627\u06cc \u0639\u0644\u0651\u06cc. \u0647\u0645\u0628\u0633\u062a\u06af\u06cc \u0627\u0633\u067e\u06cc\u0631\u0645\u0646 \u0628\u0627 \u0628\u0627\u0632\u0647 \u0627\u0637\u0645\u06cc\u0646\u0627\u0646 \u0628\u0648\u062a\u200c\u0627\u0633\u062a\u0631\u067e\u061b \u0645\u0642\u062f\u0627\u0631 \u062a\u0639\u062f\u06cc\u0644\u200c\u0634\u062f\u0647 \u0627\u062b\u0631 \u0641\u0635\u0644 \u0631\u0627 \u062d\u0630\u0641 \u0645\u06cc\u200c\u06a9\u0646\u062f.",
  "wx_pre": "\u0622\u0632\u0645\u0648\u0646\u200c\u0647\u0627\u06cc \u0627\u0632 \u067e\u06cc\u0634 \u0645\u062d\u0627\u0633\u0628\u0647\u200c\u0634\u062f\u0647 (event_classes.py)", "wx_all": "\u0647\u0645\u0647 \u0631\u0648\u06cc\u062f\u0627\u062f\u0647\u0627",
  "qa_cov": "\u062a\u0634\u062e\u06cc\u0635\u200c\u0647\u0627\u06cc \u0631\u0648\u0632\u0627\u0646\u0647 (S-NPP) \u0648 \u0631\u0648\u0632\u0647\u0627\u06cc \u0645\u0634\u06a9\u0644\u200c\u062f\u0627\u0631", "qa_flags": "\u0631\u0648\u06cc\u062f\u0627\u062f\u0647\u0627\u06cc \u0645\u062a\u0645\u0627\u0633 \u0628\u0627 \u062e\u0644\u0623 \u06cc\u0627 \u0631\u0648\u0632 \u062a\u0631\u0645\u06cc\u0645\u200c\u0634\u062f\u0647",
  "val_intro": "\u0646\u0645\u0648\u0646\u0647 \u062a\u0635\u0627\u062f\u0641\u06cc \u0637\u0628\u0642\u0647\u200c\u0628\u0646\u062f\u06cc\u200c\u0634\u062f\u0647 \u0628\u0631\u0627\u06cc \u0628\u0631\u0631\u0633\u06cc \u0628\u0635\u0631\u06cc (\u0633\u0646\u062a\u06cc\u0646\u0644-\u06f2 / \u062a\u0635\u0648\u06cc\u0631 \u0645\u0627\u0647\u0648\u0627\u0631\u0647\u200c\u0627\u06cc). \u0645\u0634\u062e\u0635 \u06a9\u0646\u06cc\u062f \u06a9\u0644\u0627\u0633 \u0627\u062e\u062a\u0635\u0627\u0635\u200c\u06cc\u0627\u0641\u062a\u0647 \u062f\u0631\u0633\u062a \u0627\u0633\u062a \u06cc\u0627 \u0646\u0647.",
  "val_n": "\u062a\u0639\u062f\u0627\u062f \u0631\u0648\u06cc\u062f\u0627\u062f \u062f\u0631 \u0647\u0631 \u06a9\u0644\u0627\u0633", "val_seed": "\u0628\u0630\u0631 \u062a\u0635\u0627\u062f\u0641\u06cc", "val_new": "\u0646\u0645\u0648\u0646\u0647 \u062c\u062f\u06cc\u062f", "val_file": "\u0641\u0627\u06cc\u0644 \u0628\u0631\u0686\u0633\u0628\u200c\u0647\u0627 (CSV)", "val_save": "\u0630\u062e\u06cc\u0631\u0647 \u0628\u0631\u0686\u0633\u0628\u200c\u0647\u0627",
  "val_prec": "\u062f\u0642\u062a \u0647\u0631 \u06a9\u0644\u0627\u0633 \u0627\u0632 \u0631\u0648\u06cc \u0628\u0631\u0686\u0633\u0628\u200c\u0647\u0627\u06cc \u0634\u0645\u0627 (\u0628\u0644\u0647 / (\u0628\u0644\u0647 + \u062e\u06cc\u0631))", "val_dl": "\u062f\u0627\u0646\u0644\u0648\u062f \u0628\u0631\u0686\u0633\u0628\u200c\u0647\u0627",
  "prov_sel": "\u0627\u0633\u062a\u0627\u0646", "prov_ts": "\u0631\u0648\u06cc\u062f\u0627\u062f \u0645\u0627\u0647\u0627\u0646\u0647", "prov_mix": "\u062a\u0631\u06a9\u06cc\u0628 \u06a9\u0644\u0627\u0633\u200c\u0647\u0627", "prov_top": "\u0628\u0632\u0631\u06af\u200c\u062a\u0631\u06cc\u0646 \u0631\u0648\u06cc\u062f\u0627\u062f\u0647\u0627 (\u0628\u0631 \u0627\u0633\u0627\u0633 FRP)",
  "download": "\u062f\u0627\u0646\u0644\u0648\u062f \u0631\u0648\u06cc\u062f\u0627\u062f\u0647\u0627\u06cc \u0641\u06cc\u0644\u062a\u0631\u0634\u062f\u0647 (CSV)", "table": "\u062c\u062f\u0648\u0644 \u0631\u0648\u06cc\u062f\u0627\u062f\u0647\u0627",
  "meth": ("**\u0627\u06cc\u0646 \u0686\u06cc\u0633\u062a\u061f** \u0631\u0648\u06cc\u062f\u0627\u062f\u0647\u0627\u06cc \u0622\u062a\u0634 \u062e\u0648\u0634\u0647\u200c\u0647\u0627\u06cc \u0645\u06a9\u0627\u0646\u06cc-\u0632\u0645\u0627\u0646\u06cc \u062a\u0634\u062e\u06cc\u0635\u200c\u0647\u0627\u06cc VIIRS \u06f3\u06f7\u06f5 \u0645\u062a\u0631\u06cc \u0647\u0633\u062a\u0646\u062f (\u0641\u0644\u0631\u0647\u0627\u06cc \u062b\u0627\u0628\u062a \u062d\u0630\u0641 \u0634\u062f\u0647). "
           "\u06a9\u0644\u0627\u0633\u200c\u0647\u0627 \u0627\u0632 \u06a9\u0627\u0631\u0628\u0631\u06cc \u0632\u0645\u06cc\u0646 \u062f\u0631 \u0645\u0631\u06a9\u0632 \u0631\u0648\u06cc\u062f\u0627\u062f \u0648 \u067e\u0631\u0686\u0645\u200c\u0647\u0627\u06cc \u062a\u06cc\u067e\u200c\u0628\u0646\u062f\u06cc \u0622\u0645\u062f\u0647\u200c\u0627\u0646\u062f\u061b *\u0641\u0631\u0636\u06cc\u0647* \u0647\u0633\u062a\u0646\u062f\u060c \u0646\u0647 \u062d\u0642\u06cc\u0642\u062a \u0632\u0645\u06cc\u0646\u06cc.\n\n"
           "**\u0645\u062d\u062f\u0648\u062f\u06cc\u062a\u200c\u0647\u0627.** (\u06f1) \u06af\u0630\u0631 \u0645\u0627\u0647\u0648\u0627\u0631\u0647 \u0622\u062a\u0634\u200c\u0647\u0627\u06cc \u06a9\u0648\u062a\u0627\u0647\u060c \u06a9\u0648\u0686\u06a9 \u06cc\u0627 \u0627\u0628\u0631\u06cc \u0631\u0627 \u0627\u0632 \u062f\u0633\u062a \u0645\u06cc\u200c\u062f\u0647\u062f. (\u06f2) \u06a9\u0627\u0631\u0628\u0631\u06cc \u0632\u0645\u06cc\u0646 \u06cc\u06a9 \u0633\u0627\u0644 \u0627\u0633\u062a. "
           "(\u06f3) \u062e\u0648\u0632\u0633\u062a\u0627\u0646 \u0645\u062c\u0645\u0648\u0639 \u06a9\u0634\u0648\u0631\u06cc \u0631\u0627 \u062a\u062d\u062a \u062a\u0623\u062b\u06cc\u0631 \u0645\u06cc\u200c\u06af\u0630\u0627\u0631\u062f. (\u06f4) \u0627\u0631\u062a\u0628\u0627\u0637 \u0647\u0648\u0627\u0634\u0646\u0627\u0633\u06cc \u0627\u06a9\u062a\u0634\u0627\u0641\u06cc \u0648 \u0628\u062f\u0648\u0646 \u0627\u062f\u0639\u0627\u06cc \u0639\u0644\u0651\u06cc \u0627\u0633\u062a. "
           "(\u06f5) \u00ab\u0645\u0646\u0628\u0639 \u062d\u0631\u0627\u0631\u062a\u06cc \u0645\u0634\u06a9\u0648\u06a9\u00bb \u0627\u0632 \u062a\u06a9\u0631\u0627\u0631/\u0634\u0628/\u067e\u0631\u0686\u0645 \u0627\u0633\u062a\u0646\u0628\u0627\u0637 \u0634\u062f\u0647\u060c \u0646\u0647 \u0627\u0632 \u0631\u06a9\u0648\u0631\u062f \u062a\u0623\u0633\u06cc\u0633\u0627\u062a. "
           "(\u06f6) \u0631\u0648\u0646\u062f \u062a\u0639\u062f\u0627\u062f\u0647\u0627 \u0645\u0645\u06a9\u0646 \u0627\u0633\u062a \u0646\u0627\u0634\u06cc \u0627\u0632 \u062a\u063a\u06cc\u06cc\u0631 \u062d\u0633\u06af\u0631\u060c \u062a\u0631\u0645\u06cc\u0645 \u062e\u0644\u0623 \u06cc\u0627 \u067e\u0627\u0631\u0627\u0645\u062a\u0631\u0647\u0627\u06cc \u062e\u0648\u0634\u0647\u200c\u0628\u0646\u062f\u06cc \u0628\u0627\u0634\u062f.\n\n"
           "\u0642\u0628\u0644 \u0627\u0632 \u0627\u0646\u062a\u0634\u0627\u0631\u060c \u062f\u0631 \u062a\u0628 \u00ab\u0627\u0639\u062a\u0628\u0627\u0631\u0633\u0646\u062c\u06cc\u00bb \u062f\u0642\u062a \u0648\u0627\u0642\u0639\u06cc \u0647\u0631 \u06a9\u0644\u0627\u0633 \u0631\u0627 \u0628\u0647\u200c\u062f\u0633\u062a \u0628\u06cc\u0627\u0648\u0631\u06cc\u062f."),
 },
}


CLS_FA = {
 "Rangeland/shrub fire": "\u0622\u062a\u0634 \u0645\u0631\u062a\u0639 \u0648 \u0628\u0648\u062a\u0647\u200c\u0632\u0627\u0631",
 "Cropland burning": "\u0633\u0648\u0632\u0627\u0646\u062f\u0646 \u0632\u0631\u0627\u0639\u06cc",
 "Barren-area event (uncertain)": "\u0631\u0648\u06cc\u062f\u0627\u062f \u0632\u0645\u06cc\u0646 \u0628\u0627\u06cc\u0631 (\u0646\u0627\u0645\u0634\u062e\u0635)",
 "Suspect non-vegetation thermal source": "\u0645\u0646\u0628\u0639 \u062d\u0631\u0627\u0631\u062a\u06cc \u063a\u06cc\u0631\u06af\u06cc\u0627\u0647\u06cc (\u0645\u0634\u06a9\u0648\u06a9)",
 "Urban-edge fire": "\u0622\u062a\u0634 \u062d\u0627\u0634\u06cc\u0647 \u0634\u0647\u0631\u06cc",
 "Forest/woodland fire": "\u0622\u062a\u0634 \u062c\u0646\u06af\u0644 \u0648 \u0628\u06cc\u0634\u0647\u200c\u0632\u0627\u0631",
 "Wetland fire": "\u0622\u062a\u0634 \u062a\u0627\u0644\u0627\u0628", "Other/unmatched": "\u0633\u0627\u06cc\u0631"}
CLS_COLOR = {
 "Cropland burning": "#2ca02c", "Rangeland/shrub fire": "#bcbd22", "Forest/woodland fire": "#006400",
 "Barren-area event (uncertain)": "#8c564b", "Suspect non-vegetation thermal source": "#d62728",
 "Urban-edge fire": "#7f7f7f", "Wetland fire": "#1f77b4", "Other/unmatched": "#aaaaaa"}
PROV_FA = {
 "Khuzestan": "\u062e\u0648\u0632\u0633\u062a\u0627\u0646", "Fars": "\u0641\u0627\u0631\u0633", "Kermanshah": "\u06a9\u0631\u0645\u0627\u0646\u0634\u0627\u0647", "Ilam": "\u0627\u06cc\u0644\u0627\u0645",
 "Kerman": "\u06a9\u0631\u0645\u0627\u0646", "Kohgiluyeh and Boyer-Ahmad": "\u06a9\u0647\u06af\u06cc\u0644\u0648\u06cc\u0647 \u0648 \u0628\u0648\u06cc\u0631\u0627\u062d\u0645\u062f", "Bushehr": "\u0628\u0648\u0634\u0647\u0631",
 "East Azerbaijan": "\u0622\u0630\u0631\u0628\u0627\u06cc\u062c\u0627\u0646 \u0634\u0631\u0642\u06cc", "Lorestan": "\u0644\u0631\u0633\u062a\u0627\u0646", "Tehran": "\u062a\u0647\u0631\u0627\u0646", "Razavi Khorasan": "\u062e\u0631\u0627\u0633\u0627\u0646 \u0631\u0636\u0648\u06cc",
 "Hormozgan": "\u0647\u0631\u0645\u0632\u06af\u0627\u0646", "Ardabil": "\u0627\u0631\u062f\u0628\u06cc\u0644", "Golestan": "\u06af\u0644\u0633\u062a\u0627\u0646", "Isfahan": "\u0627\u0635\u0641\u0647\u0627\u0646", "Kurdistan": "\u06a9\u0631\u062f\u0633\u062a\u0627\u0646",
 "Yazd": "\u06cc\u0632\u062f", "West Azerbaijan": "\u0622\u0630\u0631\u0628\u0627\u06cc\u062c\u0627\u0646 \u063a\u0631\u0628\u06cc", "Mazandaran": "\u0645\u0627\u0632\u0646\u062f\u0631\u0627\u0646",
 "Sistan and Baluchestan": "\u0633\u06cc\u0633\u062a\u0627\u0646 \u0648 \u0628\u0644\u0648\u0686\u0633\u062a\u0627\u0646", "Hamadan": "\u0647\u0645\u062f\u0627\u0646", "Gilan": "\u06af\u06cc\u0644\u0627\u0646", "Qazvin": "\u0642\u0632\u0648\u06cc\u0646",
 "Zanjan": "\u0632\u0646\u062c\u0627\u0646", "Markazi": "\u0645\u0631\u06a9\u0632\u06cc", "Qom": "\u0642\u0645", "Semnan": "\u0633\u0645\u0646\u0627\u0646", "North Khorasan": "\u062e\u0631\u0627\u0633\u0627\u0646 \u0634\u0645\u0627\u0644\u06cc",
 "Chaharmahal and Bakhtiari": "\u0686\u0647\u0627\u0631\u0645\u062d\u0627\u0644 \u0648 \u0628\u062e\u062a\u06cc\u0627\u0631\u06cc", "South Khorasan": "\u062e\u0631\u0627\u0633\u0627\u0646 \u062c\u0646\u0648\u0628\u06cc", "Alborz": "\u0627\u0644\u0628\u0631\u0632"}

_lang = st.sidebar.radio("Language / \u0632\u0628\u0627\u0646", ["English", "\u0641\u0627\u0631\u0633\u06cc"], index=0, horizontal=True, key="lang")
LANG = "fa" if _lang != "English" else "en"


if LANG == "fa":
    st.markdown("<style>h1,h2,h3,label,.stMarkdown p,.stAlert,[data-testid='stMetric'],[data-testid='stCaptionContainer']"
                "{direction:rtl;text-align:right;}</style>", unsafe_allow_html=True)


def t(key):
    return TR[LANG].get(key, TR["en"].get(key, key))


def cname(c):
    return CLS_FA.get(c, c) if LANG == "fa" else c


def pname(p):
    return PROV_FA.get(p, p) if LANG == "fa" else p


_ctr = [0]


def _ver():
    try:
        a = str(getattr(st, "__version__", "0.0")).split(".")
        return int(a[0]), int(re.sub(r"\D.*", "", a[1]))
    except Exception:
        return (0, 0)


NEW_ST = _ver() >= (1, 50)


def stretch(fn, *a, **kw):
    """Call a Streamlit element with full-width on both old (use_container_width) and new (width='stretch') versions."""
    order = ([{"width": "stretch"}, {"use_container_width": True}, {}] if NEW_ST
             else [{"use_container_width": True}, {"width": "stretch"}, {}])
    last = None
    for extra in order:
        try:
            return fn(*a, **kw, **extra)
        except Exception as e:
            last = e
    raise last


def pc(fig, height=None):
    """plotly_chart wrapper (unique key per chart, full width on any Streamlit version)."""
    _ctr[0] += 1
    if height: fig.update_layout(height=height)
    fig.update_layout(margin=dict(l=10, r=10, t=45, b=10))
    stretch(st.plotly_chart, fig, key=f"pc{_ctr[0]}")


def dfshow(df, height=None, key=None):
    kw = {} if height is None else {"height": height}
    stretch(st.dataframe, df, hide_index=True, **kw)


def wilson(k, n, z=1.96):
    if n == 0: return (np.nan, np.nan)
    p = k / n; d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return max(0.0, c - h), min(1.0, c + h)


def boot_rho(x, y, B=300, seed=1, groups=None):
    """Bootstrap CI of Spearman rho; resamples whole weather cells when `groups` is given (events in a cell share weather)."""
    rng = np.random.default_rng(seed); n = len(x); rs = []
    if groups is not None:
        codes, uniq = pd.factorize(groups)
        idx_by = [np.where(codes == k)[0] for k in range(len(uniq))]
    for _ in range(B):
        if groups is None:
            i = rng.integers(0, n, n)
        else:
            pick = rng.integers(0, len(idx_by), len(idx_by)); i = np.concatenate([idx_by[k] for k in pick])
        if np.ptp(x[i]) == 0 or np.ptp(y[i]) == 0: continue
        rs.append(np.corrcoef(stats.rankdata(x[i]), stats.rankdata(y[i]))[0, 1])
    return tuple(np.percentile(rs, [2.5, 97.5])) if len(rs) > 20 else (np.nan, np.nan)


def adj_rho(d, x, y, keys):
    keys = [k for k in keys if k in d.columns and d[k].nunique() > 1]
    d = d[[x, y] + keys].dropna()
    if len(d) < 15 or not keys: return np.nan, np.nan
    rx, ry = d[x].rank(), d[y].rank(); npar = 0
    for k in keys:
        rx = rx - rx.groupby(d[k]).transform("mean"); ry = ry - ry.groupby(d[k]).transform("mean"); npar += d[k].nunique() - 1
    if rx.std() == 0 or ry.std() == 0: return np.nan, np.nan
    r = float(np.corrcoef(rx, ry)[0, 1]); dof = len(d) - npar - 2
    if dof < 3: return r, np.nan
    tt = r * np.sqrt(dof / max(1e-12, 1 - r * r))
    return r, float(2 * stats.t.sf(abs(tt), dof))


# ----------------------------------------------------------------------------- data
REQ = ["event_id", "lat", "lon", "province", "start", "area_km2", "frp_sum", "duration_days", "event_class"]


def discover():
    pats = ["data/classified_*/events_classified_*.parquet", "data/classified_*/events_classified_*.csv",
            "events_classified_*.parquet", "events_classified_*.csv"]
    out = []
    for p in pats: out += glob.glob(p)
    return sorted(set(out), key=lambda f: -os.path.getmtime(f))


@st.cache_data(show_spinner=False)
def load_events(path, mtime):
    p = Path(path)
    df = pd.read_parquet(p) if p.suffix.lower() == ".parquet" else pd.read_csv(p)
    return df


@st.cache_data(show_spinner=False)
def load_geojson(path, mtime):
    gj = json.loads(Path(path).read_text(encoding="utf-8"))
    props = gj["features"][0]["properties"] if gj.get("features") else {}
    name = "shapeName" if "shapeName" in props else next((k for k, v in props.items() if isinstance(v, str)), None)
    return gj, name


@st.cache_data(show_spinner=False)
def load_csv(path, mtime):
    return pd.read_csv(path)


def prep(df):
    miss = [c for c in REQ if c not in df.columns]
    if miss:
        st.error(f"Missing required columns: {miss}. Available: {list(df.columns)}"); st.stop()
    df = df.copy()
    df["start"] = pd.to_datetime(df["start"], errors="coerce")
    if "end" in df.columns: df["end"] = pd.to_datetime(df["end"], errors="coerce")
    df = df.dropna(subset=["start", "lat", "lon"]).reset_index(drop=True)
    df["province"] = df["province"].fillna("Unknown").astype(str)
    df["event_class"] = df["event_class"].fillna("Other/unmatched").astype(str)
    df["fy"] = (df["start"] + pd.Timedelta(days=92)).dt.year
    df["cal_month"] = df["start"].dt.month
    df["month"] = df["start"].dt.to_period("M").astype(str)
    if "suspect_site_flag" not in df.columns: df["suspect_site_flag"] = False
    df["suspect_site_flag"] = df["suspect_site_flag"].fillna(False).astype(bool)
    df["log_frp"] = np.log10(df["frp_sum"].clip(lower=0) + 1)
    df["log_area"] = np.log10(df["area_km2"].clip(lower=0) + 0.1)
    df["gmaps"] = ("https://www.google.com/maps/@" + df.lat.round(5).astype(str) + "," + df.lon.round(5).astype(str) + ",600m/data=!3m1!1e3")
    df["eobrowser"] = ("https://apps.sentinel-hub.com/eo-browser/?zoom=14&lat=" + df.lat.round(5).astype(str) + "&lng=" + df.lon.round(5).astype(str))
    return df


def ordered_classes(df):
    return list(df.event_class.value_counts().index)


# ----------------------------------------------------------------------------- sidebar: data + filters
st.title(t("title"))
st.caption(t("sub"))

with st.sidebar:
    st.header(t("data"))
    cands = discover()
    pick = st.selectbox(t("found"), cands, index=0) if cands else None
    path = st.text_input(t("events_file"), value=pick or "data/classified_10y/events_classified_VIIRS_FILLED_SP.parquet")
    gj_default = "data/geo/IRN_ADM1.geojson"
    gj_path = st.text_input(t("geojson"), value=gj_default)

if not Path(path).exists():
    st.error(f"File not found: {path}. Run event_classes.py first (or type the correct path in the sidebar).")
    st.stop()
EV = prep(load_events(path, os.path.getmtime(path)))
GJ, GJ_NAME = (None, None)
if Path(gj_path).exists():
    GJ, GJ_NAME = load_geojson(gj_path, os.path.getmtime(gj_path))
RUN_DIR = Path(path).parent

with st.sidebar:
    st.header(t("filters"))
    fys = sorted(EV.fy.unique().tolist())
    sel_fy = st.multiselect(t("fy"), fys, default=fys)
    months = sorted(EV.month.unique().tolist())
    if len(months) > 1:
        m_lo, m_hi = st.select_slider(t("months"), options=months, value=(months[0], months[-1]))
    else:
        m_lo = m_hi = months[0]
    sel_cal = st.multiselect(t("calm"), list(range(1, 13)), default=list(range(1, 13)))
    classes = ordered_classes(EV)
    sel_cls = st.multiselect(t("classes"), classes, default=classes, format_func=cname)
    provs = EV.province.value_counts().index.tolist()
    sel_prov = st.multiselect(t("prov"), provs, default=provs, format_func=pname)
    sel_types = None
    if "type_id" in EV.columns:
        tys = sorted(EV.type_id.dropna().unique().tolist())
        sel_types = st.multiselect(t("types"), tys, default=tys)
    fmax = float(EV.frp_sum.max())
    minfrp = st.slider(t("minfrp"), 0.0, max(fmax, 1.0), 0.0)
    dmin, dmax = int(EV.duration_days.min()), int(EV.duration_days.max())
    dsel = st.slider(t("dur"), dmin, max(dmax, dmin + 1), (dmin, max(dmax, dmin + 1)))
    excl_gap = st.checkbox(t("excl_gap"), value=False) if "touches_true_gap" in EV.columns else False
    only_susp = st.checkbox(t("only_susp"), value=False)

mask = (EV.fy.isin(sel_fy) & (EV.month >= m_lo) & (EV.month <= m_hi) & EV.cal_month.isin(sel_cal) &
        EV.event_class.isin(sel_cls) & EV.province.isin(sel_prov) & (EV.frp_sum >= minfrp) &
        EV.duration_days.between(dsel[0], dsel[1]))
if sel_types is not None: mask &= EV.type_id.isin(sel_types)
if excl_gap: mask &= ~EV.touches_true_gap.astype(bool)
if only_susp: mask &= EV.suspect_site_flag
F = EV[mask].copy()
F["cls_disp"] = F.event_class.map(cname)
F["prov_disp"] = F.province.map(pname)
CMAP = {cname(k): v for k, v in CLS_COLOR.items()}
st.sidebar.caption(f"{len(F):,} / {len(EV):,} {t('n_sel')}")
if F.empty:
    st.warning(t("no_data")); st.stop()
MULTI = EV.fy.nunique() > 1

k = st.columns(7)
k[0].metric(t("k_events"), f"{len(F):,}")
k[1].metric(t("k_frp"), f"{F.frp_sum.sum():,.0f}")
k[2].metric(t("k_area"), f"{F.area_km2.sum():,.0f}")
k[3].metric(t("k_prov"), f"{F.province.nunique()}")
k[4].metric(t("k_dur"), f"{F.duration_days.median():.0f}")
vc = F.province.value_counts()
k[5].metric(t("k_top"), f"{pname(vc.index[0])} {100 * vc.iloc[0] / len(F):.0f}%")
k[6].metric(t("k_susp"), f"{100 * (F.event_class == 'Suspect non-vegetation thermal source').mean():.1f}%")


def safe(fn, *a):
    try:
        fn(*a)
    except Exception as e:  # keep the dashboard alive if one tab fails
        st.error(f"{type(e).__name__}: {e}")


# ----------------------------------------------------------------------------- tabs
def tab_overview():
    g = F.groupby(["month", "cls_disp"]).size().reset_index(name="n")
    fig = px.bar(g, x="month", y="n", color="cls_disp", color_discrete_map=CMAP, title=t("ev_month"),
                 labels={"n": t("count"), "month": "", "cls_disp": ""})
    pc(fig, 420)
    c1, c2 = st.columns(2)
    with c1:
        cnt = F.event_class.value_counts()
        rows = []
        for c, n in cnt.items():
            lo, hi = wilson(int(n), len(F)); sh = n / len(F)
            rows.append(dict(cls=cname(c), n=int(n), share=100 * sh, lo=100 * (sh - lo), hi=100 * (hi - sh)))
        d = pd.DataFrame(rows)
        fig = px.bar(d.iloc[::-1], x="share", y="cls", orientation="h", error_x="hi", error_x_minus="lo", text="n",
                     title=f"{t('ev_class')} ({t('ci')})", labels={"share": t("share"), "cls": ""})
        pc(fig, 380)
    with c2:
        top = F.province.value_counts().head(15).index
        g = F[F.province.isin(top)].groupby(["prov_disp", "cls_disp"]).size().reset_index(name="n")
        order = [pname(p) for p in top][::-1]
        fig = px.bar(g, y="prov_disp", x="n", color="cls_disp", orientation="h", color_discrete_map=CMAP,
                     category_orders={"prov_disp": order}, title=t("ev_prov"), labels={"n": t("count"), "prov_disp": "", "cls_disp": ""})
        pc(fig, 380)
    if MULTI:
        g = F.groupby(["fy", "cls_disp"]).size().reset_index(name="n")
        fig = px.bar(g, x="fy", y="n", color="cls_disp", color_discrete_map=CMAP, title=t("ev_fy"),
                     labels={"n": t("count"), "fy": "", "cls_disp": ""})
        fig.update_xaxes(type="category")
        pc(fig, 360)


def base_geo(metric_df, metric_label):
    fig = go.Figure()
    if GJ is not None and GJ_NAME:
        names = [f["properties"][GJ_NAME] for f in GJ["features"]]
        metric_df = pd.DataFrame({"province": names}).merge(metric_df, on="province", how="left").fillna({"val": 0.0})
        fig.add_trace(go.Choropleth(
            geojson=GJ, locations=metric_df["province"], z=metric_df["val"], featureidkey=f"properties.{GJ_NAME}",
            colorscale="YlOrRd", marker_line_width=0.6, marker_line_color="#666", colorbar=dict(title=metric_label),
            text=[pname(p) for p in metric_df["province"]], hovertemplate="%{text}<br>" + metric_label + ": %{z:,.0f}<extra></extra>"))
        fig.update_geos(fitbounds="locations", visible=False, showcoastlines=False, showland=False, showcountries=False,
                        showlakes=False, showocean=False, projection_type="mercator")
    else:
        fig.update_xaxes(title="lon", range=[43.5, 63.8]); fig.update_yaxes(title="lat", range=[24.8, 40.2], scaleanchor="x")
    return fig


def tab_map():
    c1, c2, c3 = st.columns(3)
    metric = c1.radio(t("metric"), ["events", "frp", "area"], index=0, horizontal=True,
                      format_func=lambda m: {"events": t("m_events"), "frp": t("m_frp"), "area": t("m_area")}[m])
    pts = c2.checkbox(t("show_pts"), value=True)
    size = c3.slider(t("pt_size"), 2, 14, 6)
    agg = F.groupby("province").agg(events=("event_id", "size"), frp=("frp_sum", "sum"), area=("area_km2", "sum")).reset_index()
    agg["val"] = agg[metric]
    label = {"events": t("m_events"), "frp": t("m_frp"), "area": t("m_area")}[metric]
    fig = base_geo(agg, label)
    geo = GJ is not None and GJ_NAME
    if pts:
        P = F if len(F) <= 20000 else F.sample(20000, random_state=0)
        for c, g in P.groupby("event_class"):
            txt = (g.prov_disp + "<br>" + g.cls_disp + "<br>" + g.start.dt.strftime("%Y-%m-%d") + " (" + g.duration_days.astype(int).astype(str) +
                   " d)<br>FRP " + g.frp_sum.round(0).astype(int).astype(str) + " MW | " + g.area_km2.round(1).astype(str) + " km2")
            kw = dict(lon=g.lon, lat=g.lat, mode="markers", name=cname(c), text=txt, hoverinfo="text",
                      marker=dict(size=size, color=CLS_COLOR.get(c, "#444"), opacity=0.75, line=dict(width=0.3, color="#222")))
            fig.add_trace(go.Scattergeo(**kw) if geo else go.Scatter(x=g.lon, y=g.lat, mode="markers", name=cname(c), text=txt,
                                                                     hoverinfo="text", marker=kw["marker"]))
    fig.update_layout(legend=dict(orientation="h", y=-0.02), title=f"{label} / {t('show_pts')}")
    pc(fig, 700)
    tb = agg.sort_values("events", ascending=False).copy()
    tb["province"] = tb["province"].map(pname)
    dfshow(tb[["province", "events", "frp", "area"]].round(1), height=300)


def heat(z, x, y, title, mode, fmt=None):
    if mode == "log": zz = np.log10(1 + z)
    elif mode == "row": zz = 100 * z.div(z.sum(axis=1).replace(0, np.nan), axis=0).fillna(0)
    else: zz = z
    fig = go.Figure(go.Heatmap(z=zz.values, x=[str(a) for a in x], y=list(y), colorscale="YlOrRd", customdata=z.values,
                               hovertemplate="%{y} | %{x}<br>%{customdata}<extra></extra>"))
    fig.update_layout(title=title); fig.update_yaxes(autorange="reversed")
    return fig


def tab_seasonality():
    mode = st.radio(t("heat_mode"), ["count", "log", "row"], horizontal=True,
                    format_func=lambda m: {"count": t("h_count"), "log": t("h_log"), "row": t("h_row")}[m])
    ct = pd.crosstab(F.cls_disp, F.cal_month).reindex(columns=range(1, 13), fill_value=0)
    pc(heat(ct, ct.columns, ct.index, t("cls_month"), mode), 380)
    topn = st.slider(t("top_n"), 5, 31, 15)
    tp = F.province.value_counts().head(topn).index
    xcol = "cal_month" if MULTI else "month"
    cp = pd.crosstab(F[F.province.isin(tp)].province.map(pname), F[F.province.isin(tp)][xcol])
    pc(heat(cp, cp.columns, cp.index, t("prov_month"), mode), max(380, 24 * topn))
    if MULTI:
        cl = st.selectbox(t("sel_class"), ordered_classes(F), format_func=cname)
        g = F[F.event_class == cl].groupby(["fy", "cal_month"]).size().reset_index(name="n")
        full = pd.MultiIndex.from_product([sorted(F.fy.unique()), range(1, 13)], names=["fy", "cal_month"])
        g = g.set_index(["fy", "cal_month"]).reindex(full, fill_value=0).reset_index()
        g["fy"] = g.fy.astype(str)
        fig = px.line(g, x="cal_month", y="n", color="fy", markers=True, title=f"{t('per_year')} - {cname(cl)}",
                      labels={"n": t("count"), "cal_month": "month", "fy": "fire-year"})
        pc(fig, 420)


def mi(g):
    q = g.quantile([.25, .5, .75])
    return f"{q[.5]:.2f} [{q[.25]:.2f}-{q[.75]:.2f}]"


def tab_classes():
    opts = [c for c in ["log_frp", "log_area", "duration_days", "night_share", "recurrence", "years_active"] if c in F.columns]
    y = st.selectbox(t("yvar"), opts)
    fig = px.box(F, x="cls_disp", y=y, color="cls_disp", color_discrete_map=CMAP, points=False, title=t("violin"),
                 labels={"cls_disp": ""})
    fig.update_layout(showlegend=False)
    if y == "duration_days": fig.update_yaxes(type="log")
    pc(fig, 420)
    rows = []
    for c, g in F.groupby("event_class"):
        r = {"class": cname(c), "n": len(g)}
        for m in [m for m in ["area_km2", "frp_sum", "duration_days", "night_share", "recurrence", "years_active"] if m in g.columns]:
            r[m] = mi(g[m].dropna())
        rows.append(r)
    st.subheader(t("profile")); dfshow(pd.DataFrame(rows).sort_values("n", ascending=False))
    if "type_id" in F.columns and "lc_name" in F.columns:
        ct = pd.crosstab(F.type_id.astype(str), F.lc_name)
        pc(heat(ct, ct.columns, ct.index, t("lc_type"), "row"), 330)
    fc = [c for c in F.columns if c.startswith("wc_frac_")]
    if fc:
        m = F.groupby("cls_disp")[fc].mean().rename(columns=lambda c: c.replace("wc_frac_", ""))
        m = m.loc[:, m.sum() > 0.001].reset_index().melt("cls_disp", var_name="land cover", value_name="share")
        fig = px.bar(m, x="cls_disp", y="share", color="land cover", title=t("lc_frac"), labels={"cls_disp": ""})
        pc(fig, 420)


def tab_hotspots():
    c1, c2, c3 = st.columns(3)
    grid = c1.slider(t("grid"), 0.02, 0.30, 0.05, step=0.01)
    mn = c2.slider(t("min_ev"), 2, 30, 3)
    cl = c3.selectbox(t("sel_class"), ["*"] + ordered_classes(F), format_func=lambda c: "All" if c == "*" else cname(c))
    D = F if cl == "*" else F[F.event_class == cl]
    D = D.assign(gx=np.round(D.lon / grid).astype(int), gy=np.round(D.lat / grid).astype(int))
    g = D.groupby(["gx", "gy"]).agg(events=("event_id", "size"), years=("fy", "nunique"), lat=("lat", "mean"), lon=("lon", "mean"),
                                    frp=("frp_sum", "sum"), province=("province", lambda s: s.mode().iat[0]),
                                    top_class=("event_class", lambda s: s.mode().iat[0])).reset_index()
    g = g[g.events >= mn].sort_values(["years", "events"], ascending=False)
    if g.empty:
        st.info(t("no_data")); return
    g["events_per_year"] = (g.events / g.years).round(2)
    txt = (g.province.map(pname) + "<br>" + g.top_class.map(cname) + "<br>" + g.events.astype(str) + " events / " + g.years.astype(str) + " fire-years")
    fig = base_geo(pd.DataFrame({"province": F.province.unique(), "val": 0.0}), "")
    if GJ is not None and GJ_NAME:
        fig.data[0].showscale = False
        fig.add_trace(go.Scattergeo(lon=g.lon, lat=g.lat, mode="markers", text=txt, hoverinfo="text",
                                    marker=dict(size=np.clip(5 + g.events ** 0.6, 6, 28), color=g.years, colorscale="Turbo",
                                                colorbar=dict(title="fire-years"), line=dict(width=0.4, color="#222"))))
    else:
        fig.add_trace(go.Scatter(x=g.lon, y=g.lat, mode="markers", text=txt, hoverinfo="text",
                                 marker=dict(size=np.clip(5 + g.events ** 0.6, 6, 28), color=g.years, colorscale="Turbo",
                                             colorbar=dict(title="fire-years"))))
    fig.update_layout(title=t("hot_tbl"))
    pc(fig, 640)
    out = g.assign(province=g.province.map(pname), top_class=g.top_class.map(cname))[["province", "top_class", "events", "years", "events_per_year", "frp", "lat", "lon"]]
    dfshow(out.round(3).head(300), height=320)
    st.caption("A cell with many events across many fire-years is persistent; one event per year at the same place is typical of recurring annual burning.")


def tab_weather():
    st.caption(t("wx_note"))
    wv = [c for c in ["wind_mean", "wind_max", "rh_mean", "tmax_mean", "precip_7d_before", "precip_30d_before"] if c in F.columns]
    if not wv:
        st.info("No weather columns in the events file."); return
    c1, c2, c3 = st.columns(3)
    x = c1.selectbox(t("wx_var"), wv)
    y = c2.selectbox(t("wx_y"), [c for c in ["log_frp", "log_area", "duration_days"] if c in F.columns])
    big = [c for c, n in F.event_class.value_counts().items() if n >= 30]
    grp = c3.selectbox(t("wx_grp"), ["*"] + big, format_func=lambda c: t("wx_all") if c == "*" else cname(c))
    D = F if grp == "*" else F[F.event_class == grp]
    cols = [x, y, "cal_month", "fy", "event_class", "cls_disp"] + (["cell"] if "cell" in D.columns else [])
    d = D[cols].dropna(subset=[x, y])
    if len(d) < 15 or d[x].nunique() <= 3:
        st.info("Not enough events / variation for this selection."); return
    rho, p = stats.spearmanr(d[x], d[y])
    lo, hi = boot_rho(d[x].values, d[y].values, groups=d["cell"].values if "cell" in d.columns else None)
    ra, pa = adj_rho(d, x, y, ["cal_month", "fy"] if MULTI else ["cal_month"])
    m = st.columns(4)
    m[0].metric("n", f"{len(d):,}")
    m[1].metric("Spearman rho", f"{rho:+.2f}", f"CI95 {lo:+.2f}..{hi:+.2f}", delta_color="off")
    m[2].metric("p-value (raw, optimistic)", f"{p:.3g}")
    m[3].metric("rho adj. (season" + ("/year)" if MULTI else ")"), "n/a" if np.isnan(ra) else f"{ra:+.2f}", "" if np.isnan(pa) else f"p = {pa:.3g}", delta_color="off")
    fig = px.scatter(d, x=x, y=y, color="cls_disp", color_discrete_map=CMAP, opacity=0.55, labels={"cls_disp": ""})
    d2 = d.assign(bin=pd.qcut(d[x].rank(method="first"), 10, labels=False))
    mb = d2.groupby("bin").agg(xb=(x, "median"), yb=(y, "median"))
    fig.add_trace(go.Scatter(x=mb.xb, y=mb.yb, mode="lines+markers", name="decile medians", line=dict(color="black", width=3)))
    pc(fig, 460)
    f = RUN_DIR / "class_weather_tests.csv"
    if f.exists():
        st.subheader(t("wx_pre"))
        T = load_csv(str(f), os.path.getmtime(f)).sort_values("p_bh")
        cols = [c for c in ["group", "weather", "target", "n", "rho", "ci_lo", "ci_hi", "p", "p_bh", "rho_month_adj", "p_month_adj",
                            "rho_no_khuzestan", "robust"] if c in T.columns]
        dfshow(T[cols].head(40).round(4))


def tab_quality():
    flags = [c for c in ["touches_true_gap", "touches_low_day", "touches_filled_day"] if c in F.columns]
    st.subheader(t("qa_flags"))
    if flags:
        rows = []
        for c, g in F.groupby("event_class"):
            r = {"class": cname(c), "n": len(g)}
            for fl in flags: r[fl] = f"{100 * g[fl].astype(bool).mean():.1f}%"
            if "fill_share" in g.columns: r["mean fill_share"] = round(float(g.fill_share.mean()), 4)
            rows.append(r)
        dfshow(pd.DataFrame(rows))
    else:
        st.info("No gap flags in this events file (run event_gap_flags.py before landcover/classes).")
    cands = sorted(glob.glob("data/firms_raw/*_daily_coverage.csv"))
    cov_path = st.text_input("Daily coverage CSV", value=cands[0] if cands else "data/firms_raw/VIIRS_SNPP_SP_daily_coverage.csv")
    if Path(cov_path).exists():
        C = pd.read_csv(cov_path, index_col=0, parse_dates=True)
        fig = go.Figure()
        fig.add_trace(go.Scatter(x=C.index, y=C["count"], mode="lines", name="detections / day", line=dict(color="#1f77b4", width=1)))
        if "rolling_median" in C: fig.add_trace(go.Scatter(x=C.index, y=C["rolling_median"], mode="lines", name="61-day median", line=dict(color="#999", dash="dot")))
        if "zero" in C:
            z = C[C["zero"].astype(bool)]; fig.add_trace(go.Scatter(x=z.index, y=z["count"], mode="markers", name="zero days", marker=dict(color="red", size=7)))
        if "low" in C:
            lw = C[C["low"].astype(bool)]; fig.add_trace(go.Scatter(x=lw.index, y=lw["count"], mode="markers", name="low days", marker=dict(color="orange", size=6)))
        fig.update_layout(title=t("qa_cov"))
        pc(fig, 420)
        ga = Path(cov_path).parent / "gap_days_action.csv"
        if ga.exists():
            A = pd.read_csv(ga); dfshow(A.action.value_counts().rename_axis("action").reset_index(name="days"))
    else:
        st.info("Coverage file not found (created by check_firms_gaps.py).")


VAL_OPTS = ["", "Yes - class correct", "No - class wrong", "Unclear (cloud / no imagery)"]


def tab_validation():
    st.info(t("val_intro"))
    c1, c2, c3 = st.columns(3)
    n = int(c1.number_input(t("val_n"), 5, 200, 30))
    seed = int(c2.number_input(t("val_seed"), 0, 99999, 42))
    lab_path = c3.text_input(t("val_file"), value=str(RUN_DIR / "validation_labels.csv"))
    key = (n, seed, len(F), path)
    if st.button(t("val_new")) or st.session_state.get("val_key") != key:
        parts = [g.sample(min(n, len(g)), random_state=seed) for _, g in F.groupby("event_class")]
        S = pd.concat(parts)[["event_id", "event_class", "province", "start", "lat", "lon", "frp_sum", "area_km2", "gmaps", "eobrowser"]].copy()
        S["start"] = S.start.dt.strftime("%Y-%m-%d"); S["verdict"] = ""
        if Path(lab_path).exists():
            old = pd.read_csv(lab_path)
            if {"event_id", "verdict"} <= set(old.columns):
                mp = old.dropna(subset=["verdict"]).set_index("event_id")["verdict"].to_dict()
                S["verdict"] = S.event_id.map(mp).fillna("")
        st.session_state["val_df"] = S.reset_index(drop=True); st.session_state["val_key"] = key
    S = st.session_state["val_df"]
    cfg = {}
    try:
        cfg = {"verdict": st.column_config.SelectboxColumn("verdict", options=VAL_OPTS),
               "gmaps": st.column_config.LinkColumn("Google satellite"), "eobrowser": st.column_config.LinkColumn("EO Browser")}
    except Exception:
        cfg = {}
    E = st.data_editor(S, column_config=cfg, disabled=[c for c in S.columns if c != "verdict"], hide_index=True, key="val_editor")
    if st.button(t("val_save")):
        out = E.copy()
        if Path(lab_path).exists():
            old = pd.read_csv(lab_path)
            if "event_id" in old.columns:
                out = pd.concat([old[~old.event_id.isin(out.event_id)], out], ignore_index=True)
        out.to_csv(lab_path, index=False); st.success(f"Saved {len(out)} rows -> {lab_path}")
    st.download_button(t("val_dl"), E.to_csv(index=False).encode("utf-8"), "validation_labels.csv", "text/csv")
    rows = []
    for c, g in E.groupby("event_class"):
        yes = int(g.verdict.str.startswith("Yes").sum()); no = int(g.verdict.str.startswith("No").sum())
        un = int(g.verdict.str.startswith("Unclear").sum()); lo, hi = wilson(yes, yes + no)
        rows.append({"class": cname(c), "sampled": len(g), "yes": yes, "no": no, "unclear": un,
                     "precision_%": round(100 * yes / (yes + no), 1) if yes + no else np.nan,
                     "CI95_%": "" if yes + no == 0 else f"{100 * lo:.0f}-{100 * hi:.0f}"})
    st.subheader(t("val_prec")); dfshow(pd.DataFrame(rows))


def tab_province():
    p = st.selectbox(t("prov_sel"), F.province.value_counts().index.tolist(), format_func=pname)
    D = F[F.province == p]
    m = st.columns(4)
    m[0].metric(t("k_events"), f"{len(D):,}"); m[1].metric(t("k_frp"), f"{D.frp_sum.sum():,.0f}")
    m[2].metric(t("k_area"), f"{D.area_km2.sum():,.0f}"); m[3].metric("% of selection", f"{100 * len(D) / len(F):.1f}%")
    c1, c2 = st.columns([2, 1])
    with c1:
        g = D.groupby(["month", "cls_disp"]).size().reset_index(name="n")
        pc(px.bar(g, x="month", y="n", color="cls_disp", color_discrete_map=CMAP, title=t("prov_ts"), labels={"n": t("count"), "month": "", "cls_disp": ""}), 380)
    with c2:
        pc(px.pie(D, names="cls_disp", color="cls_disp", color_discrete_map=CMAP, hole=0.45, title=t("prov_mix")), 380)
    st.subheader(t("prov_top"))
    top = D.nlargest(15, "frp_sum")[["event_id", "cls_disp", "start", "duration_days", "area_km2", "frp_sum", "gmaps", "eobrowser"]]
    show_table(top)


def show_table(df, height=None):
    cfg = {}
    try:
        cfg = {c: st.column_config.LinkColumn(c) for c in ["gmaps", "eobrowser"] if c in df.columns}
    except Exception:
        cfg = {}
    kw = dict(column_config=cfg, hide_index=True)
    if height: kw["height"] = height
    stretch(st.dataframe, df, **kw)


def tab_data():
    cols = [c for c in ["event_id", "event_class", "province", "start", "end", "duration_days", "area_km2", "frp_sum", "night_share",
                        "type_id", "lc_name", "recurrence", "years_active", "suspect_site_flag", "lat", "lon", "gmaps", "eobrowser"] if c in F.columns]
    show_table(F[cols].sort_values("frp_sum", ascending=False).head(2000), height=520)
    st.download_button(t("download"), F.drop(columns=["cls_disp", "prov_disp"]).to_csv(index=False).encode("utf-8"), "events_filtered.csv", "text/csv")


def tab_methods():
    st.markdown(t("meth"))
    st.write({"events file": path, "rows": int(len(EV)), "period": f"{EV.start.min():%Y-%m-%d} .. {EV.start.max():%Y-%m-%d}",
              "fire-years": [int(a) for a in sorted(EV.fy.unique())], "classes": ordered_classes(EV)})


names = [t("t_over"), t("t_map"), t("t_seas"), t("t_cls"), t("t_hot"), t("t_wx"), t("t_qa"), t("t_val"), t("t_prov"), t("t_data"), t("t_meth")]
fns = [tab_overview, tab_map, tab_seasonality, tab_classes, tab_hotspots, tab_weather, tab_quality, tab_validation, tab_province, tab_data, tab_methods]
for tb, fn in zip(st.tabs(names), fns):
    with tb:
        safe(fn)

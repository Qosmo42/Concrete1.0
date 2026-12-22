import streamlit as st
from reliefready import ui, db
from reliefready.ui import icon, badge, esc, t

ui.inject_css()
S = st.session_state
ui.header(t("alerts"), "Official advisories only" if S.lang != "ur" else "صرف سرکاری اعلانات")

view = st.pills("View", ["All", "My area", "National"], default="All", label_visibility="collapsed")
rows = db.fetch(db.alerts, db.alerts.c.active == 1, order_by=db.alerts.c.created_at.desc())
if view == "My area":
    rows = [r for r in rows if r["province"] in ("", S.province)]
elif view == "National":
    rows = [r for r in rows if not r["province"]]

ICONS = {"critical": "triangle-alert", "high": "thermometer-sun", "moderate": "cloud-lightning", "info": "file-text", "safe": "shield-check"}
html = ""
for r in rows:
    c, bg, en, _ = ui.STATUS.get(r["level"], ui.STATUS["info"])
    demo = f'<span class="rr-badge" style="background:#F1F5F9;color:{ui.SLATE}">DEMO</span>' if r["is_demo"] else ""
    html += f'''<div class="rr-card" style="padding:14px;margin-bottom:10px;display:flex;gap:12px;border-left:5px solid {c}">
<div class="rr-ico" style="width:42px;height:42px;border-radius:13px;background:{bg}">{icon(ICONS.get(r["level"], "bell"), 22, c)}</div>
<div style="flex:1"><div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><span style="display:flex;gap:6px">{badge(r["level"], en.upper())}{demo}</span>
<span class="rr-muted" style="font-size:11px">{ui.time_ago(r["created_at"])}</span></div>
<div style="font-weight:600;font-size:14.5px;margin-top:6px">{esc(r["title"])}</div>
<div class="rr-muted" style="font-size:12px;display:flex;gap:4px;align-items:center;margin-top:4px">{icon("map-pin", 12, ui.SLATE)}{esc(r["place"])} · {esc(r["source"])}</div></div></div>'''
if html:
    st.markdown(html, unsafe_allow_html=True)
else:
    st.markdown(f'''<div class="rr-card" style="padding:28px 20px;text-align:center;margin-top:6px">
    <div class="rr-ico" style="width:56px;height:56px;border-radius:18px;background:#DCFCE7;margin:0 auto">{icon("shield-check", 28, ui.GREEN)}</div>
    <div class="rr-h" style="font-size:17px;margin-top:12px">No active alerts</div>
    <div class="rr-muted" style="font-size:13.5px;margin-top:4px">Official advisories from NDMA, PDMA and PMD appear here as soon as they are published.</div></div>''',
                unsafe_allow_html=True)
ui.bottom_nav("")

import streamlit as st
from reliefready import ui, seed_data
from reliefready.ui import icon, badge, t

ui.inject_css()
S = st.session_state
ur = S.lang == "ur"
ui.header(t("disaster_guide"), "15 disasters affecting Pakistan" if not ur else "پاکستان کو متاثر کرنے والی 15 آفات")

q = st.text_input("search", placeholder="🔍  " + ("Search disasters" if not ur else "آفت تلاش کریں"), label_visibility="collapsed")
region = st.pills("Region", ["My area", "All", "Punjab", "Sindh", "KPK", "Balochistan", "GB", "AJK"], default="My area", label_visibility="collapsed")

area_levels = dict(seed_data.area_hazards(S.province, S.city))
REGION_WORDS = {"Punjab": ["punjab", "lahore", "murree", "faisalabad", "gujranwala", "nationwide"],
                "Sindh": ["sindh", "karachi", "tharparkar", "nationwide"], "KPK": ["kpk", "chitral", "margalla", "nationwide"],
                "Balochistan": ["balochistan", "makran", "nationwide"], "GB": ["gilgit", "northern", "nationwide"],
                "AJK": ["ajk", "northern", "nationwide"]}

items = []
for d in seed_data.DISASTERS:
    if q and q.lower() not in d["name"].lower() and q not in d["ur"]:
        continue
    if region == "My area" and d["key"] not in area_levels:
        continue
    if region in REGION_WORDS and not any(w in d["areas"].lower() for w in REGION_WORDS[region]):
        continue
    items.append(d)

if region == "My area":
    st.caption(f"Showing hazards for {S.city}, {S.province}. Choose 'All' to see every disaster.")

cols = st.columns(2)
for i, d in enumerate(items):
    lvl = area_levels.get(d["key"], "info")
    lab = {"high": "High", "moderate": "Moderate", "info": "Low"}.get(lvl) if not ur else None
    c, bg = ui.STATUS[lvl][0], ui.STATUS[lvl][1]
    with cols[i % 2]:
        if ui.card_button(f"dis_{d['key']}", f'''<div class="rr-card" style="padding:12px;display:flex;align-items:center;gap:10px;height:76px">
        <div class="rr-ico" style="width:42px;height:42px;background:{bg}">{icon(d["icon"], 21, c)}</div>
        <div style="min-width:0"><div style="font-weight:600;font-size:13.5px;{'font-family:Noto Sans Arabic,sans-serif' if ur else ''}">{d["ur"] if ur else d["name"]}</div>
        <div style="margin-top:3px">{badge(lvl, lab)}</div></div></div>'''):
            S.selected_disaster = d["key"]
            st.switch_page("views/disaster.py")
if not items:
    st.info("No disasters match your filter.")
ui.bottom_nav("guide")

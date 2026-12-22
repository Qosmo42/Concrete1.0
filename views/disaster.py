import re
import streamlit as st
from reliefready import ui, db, seed_data, rag
from reliefready.ui import icon, badge, esc

ui.inject_css()
S = st.session_state
ur = S.lang == "ur"
key = S.get("selected_disaster", "riverine_floods")
d = seed_data.DISASTER_BY_KEY.get(key, seed_data.DISASTERS[0])
lvl = dict(seed_data.area_hazards(S.province, S.city)).get(key)

# Hero header
risk = badge(lvl, "High risk in your area" if lvl == "high" else "Moderate risk in your area") if lvl in ("high", "moderate") else badge("info", "Not a main risk in your area")
areas = "".join(f'<span style="padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.1);font-size:12px;font-weight:600;display:inline-flex;gap:4px;align-items:center">{icon("map-pin", 12, ui.ORANGE)}{esc(a.strip())}</span>'
                for a in d["areas"].split(","))
st.markdown(f'''<div class="rr-header" style="display:block;padding:22px 20px 22px">
<div style="position:absolute;right:-30px;top:10px;opacity:.12">{icon(d["icon"], 190, "#fff", 1.5)}</div>
<div style="display:flex;justify-content:space-between;align-items:center;position:relative">{risk}{ui.sos_html()}</div>
<div class="tt" style="font-size:28px;margin-top:12px;position:relative">{esc(d["name"])} <span style="font-family:'Noto Sans Arabic',sans-serif;font-size:18px;color:#94A3B8;font-weight:400">{d["ur"]}</span></div>
<div style="color:#CBD5E1;font-size:13.5px;margin-top:6px;position:relative">{esc(d["desc"])} Season: {esc(d["season"])}.</div>
<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px;position:relative">{areas}</div></div>''', unsafe_allow_html=True)

st.page_link("views/guide.py", label="All disasters", icon=":material/arrow_back:")

# Pull the guide document for this disaster from the database
docs = db.fetch(db.documents, db.documents.c.disaster == key, db.documents.c.status == "approved", order_by=db.documents.c.id)
sections = {}
if docs:
    for ch in rag.chunk_document(docs[0]):
        sections.setdefault(ch["section"], "")
        sections[ch["section"]] += ch["text"] + "\n"


def find(*words):
    for name, body in sections.items():
        if any(w in name.lower() for w in words):
            return name, body
    return None, ""


phase = st.segmented_control("Phase", ["Before", "During", "After"], default="During", label_visibility="collapsed",
                             width="stretch")
words = {"Before": ("before", "prepare", "prevention"), "During": ("during", "respond", "what to do"),
         "After": ("after", "recover")}[phase or "During"]
name, body = find(*words)
if not body and phase == "During":
    name, body = find("first aid", "what to do")

STEP_ICONS = ["zap", "house", "triangle-alert", "radio", "shield-check", "droplets", "users", "phone"]
steps = [re.sub(r"^(\d+[\.\)]|[-*])\s+", "", ln.strip()).replace("**", "") for ln in body.splitlines()
         if re.match(r"^(\d+[\.\)]|[-*])\s+", ln.strip())]
if steps:
    rows = "".join(f'''<div style="display:flex;gap:12px;padding:12px 0;{'border-bottom:1px solid #F1F5F9' if i < len(steps)-1 else ''};align-items:flex-start">
    <div class="rr-ico" style="width:36px;height:36px;border-radius:12px;background:#FFEDD5">{icon(STEP_ICONS[i % len(STEP_ICONS)], 18, ui.ORANGE)}</div>
    <div style="font-size:14px;line-height:1.5;padding-top:7px">{esc(s)}</div></div>''' for i, s in enumerate(steps))
    st.markdown(f'<div class="rr-card" style="padding:4px 16px;margin-top:4px"><div class="rr-h" style="font-size:15px;padding-top:12px">{esc(name)}</div>{rows}</div>',
                unsafe_allow_html=True)
else:
    st.info("Guidance for this phase is not available yet.")

# Warning signs
wname, wbody = find("warning")
if wbody:
    with st.expander("⚠️  Warning signs"):
        st.markdown(wbody)
vname, vbody = find("vulnerable", "special care")
if vbody:
    with st.expander("🤝  Care for vulnerable people"):
        st.markdown(vbody)

if docs:
    st.markdown(f'<div class="rr-src">{icon("file-text", 14, ui.BLUE)}<span><b>Source:</b> {esc(docs[0]["title"])} · {esc(docs[0]["authority"])}</span></div>',
                unsafe_allow_html=True)
st.write("")
if st.button(f"✨  Ask AI about {d['name'].lower()}", type="primary", use_container_width=True):
    S.pending_q = f"What should I do during {d['name'].lower()}?"
    st.switch_page("views/ask_ai.py")
if st.button("☑️  Make my checklist", use_container_width=True):
    S.check_hazard = key
    st.switch_page("views/checklist.py")
ui.bottom_nav("guide")

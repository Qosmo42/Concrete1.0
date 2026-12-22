import datetime as dt
import streamlit as st
from reliefready import ui, seed_data
from reliefready.ui import icon, esc, t

ui.inject_css()
S = st.session_state
ur = S.lang == "ur"

area = seed_data.area_hazards(S.province, S.city)
keys = [k for k, _ in area]
default = S.get("check_hazard") if S.get("check_hazard") in keys else keys[0]
if S.get("check_hazard") and S.check_hazard not in keys:
    keys = [S.check_hazard] + keys
    default = S.check_hazard
names = {k: seed_data.DISASTER_BY_KEY[k]["name"] for k in keys}

hazard = st.session_state.get("hazard_pick") or default
d = seed_data.DISASTER_BY_KEY[hazard]
ui.header(t("my_checklist"), f"{esc(d['name'])} preparedness" if not ur else f"{d['ur']} کی تیاری")

pick = st.pills("Hazard", keys, format_func=lambda k: names[k], default=hazard, key="hazard_pick", label_visibility="collapsed")
hazard = pick or default
d = seed_data.DISASTER_BY_KEY[hazard]

family = st.pills("Family", list(seed_data.FAMILY_EXTRAS), selection_mode="multi", key="family_pick",
                  label_visibility="collapsed", help="Add items for your family")
items = d["checklist"] + [seed_data.FAMILY_EXTRAS[f] for f in (family or [])]
ids = [f"{S.city}|{hazard}|{i}" for i in range(len(items))]
done = sum(1 for k in ids if S.checks.get(k))
pct = done / len(items) if items else 0
circ = 2 * 3.1416 * 36
msg = ("All done! Well prepared." if pct == 1 else "Almost ready!" if pct >= .6 else "Let's get prepared")
left = len(items) - done
st.markdown(f'''<div style="background:{ui.NAVY};border-radius:20px;padding:16px;color:#fff;display:flex;gap:16px;align-items:center;margin:4px 0 8px">
<svg width="86" height="86" viewBox="0 0 86 86"><circle cx="43" cy="43" r="36" fill="none" stroke="rgba(255,255,255,.15)" stroke-width="9"/>
<circle cx="43" cy="43" r="36" fill="none" stroke="{ui.ORANGE}" stroke-width="9" stroke-linecap="round" stroke-dasharray="{circ * pct:.1f} 400" transform="rotate(-90 43 43)"/>
<text x="43" y="49" text-anchor="middle" font-family="Plus Jakarta Sans, Inter, sans-serif" font-weight="800" font-size="19" fill="#fff">{done}/{len(items)}</text></svg>
<div style="flex:1"><div class="rr-h" style="font-size:17px;color:#fff">{msg}</div><div style="font-size:13px;color:#94A3B8;margin-top:3px">{left} items left for your family</div>
<div style="display:flex;gap:6px;align-items:center;margin-top:9px;font-size:12px;font-weight:600">{icon("map-pin", 13, ui.ORANGE)}{esc(S.city)}, {esc(S.province)}</div></div></div>''',
            unsafe_allow_html=True)

with st.container(border=True):
    for k, item in zip(ids, items):
        val = st.checkbox(item, value=S.checks.get(k, False), key=f"cb_{k}")
        if val != S.checks.get(k, False):
            S.checks[k] = val
            st.rerun()


def latin(text):
    return str(text).replace("\u2013", "-").replace("\u2014", "-").replace("\u2019", "'").encode("latin-1", "replace").decode("latin-1")


def make_pdf():
    try:
        from fpdf import FPDF   # optional package: pip install fpdf2
    except ImportError:
        return None
    pdf = FPDF()
    pdf.add_page()
    pdf.set_fill_color(15, 23, 42)
    pdf.rect(0, 0, 210, 32, "F")
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 20)
    pdf.set_xy(14, 9)
    pdf.cell(0, 10, "ReliefReady")
    pdf.set_font("Helvetica", "", 11)
    pdf.set_xy(14, 19)
    pdf.cell(0, 8, latin(f"{d['name']} preparedness checklist - {S.city}, {S.province}"))
    pdf.set_text_color(30, 41, 59)
    pdf.set_xy(14, 42)
    pdf.set_font("Helvetica", "", 10)
    pdf.cell(0, 6, f"Generated {dt.date.today():%d %B %Y}  |  Progress: {done} of {len(items)} done")
    pdf.ln(10)
    for k, item in zip(ids, items):
        pdf.set_x(14)
        pdf.set_font("Helvetica", "B" if not S.checks.get(k) else "", 12)
        pdf.cell(8, 9, "[x]" if S.checks.get(k) else "[  ]")
        pdf.multi_cell(170, 9, latin(item))
    pdf.ln(6)
    pdf.set_x(14)
    pdf.set_font("Helvetica", "B", 12)
    pdf.set_text_color(220, 38, 38)
    pdf.multi_cell(180, 8, "In an emergency call Rescue 1122. NDMA helpline: 051-111-157-157.")
    return bytes(pdf.output())


c1, c2 = st.columns(2)
with c1:
    text = f"ReliefReady - {d['name']} checklist ({S.city})\n" + "\n".join(("[x] " if S.checks.get(k) else "[ ] ") + i for k, i in zip(ids, items))
    st.download_button("Share (text)", text, file_name="ReliefReady_checklist.txt", use_container_width=True)
with c2:
    try:
        pdf_bytes = make_pdf()
    except Exception:
        pdf_bytes = None
    if pdf_bytes:
        st.download_button("Save PDF", pdf_bytes, file_name=f"ReliefReady_{hazard}_checklist.pdf", mime="application/pdf",
                           type="primary", use_container_width=True)
    else:
        st.button("Save PDF", disabled=True, use_container_width=True,
                  help="Install the PDF package once:  pip install fpdf2  then restart the app.")
st.caption("Change your city in Home → Language and location to get a checklist for another area.")
ui.bottom_nav("checklist")

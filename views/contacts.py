import streamlit as st
from reliefready import ui, db
from reliefready.ui import icon, esc, t

ui.inject_css()
S = st.session_state
ur = S.lang == "ur"
ui.header(t("emergency_contacts"), f"{esc(S.province)} · {'verified helplines' if not ur else 'تصدیق شدہ ہیلپ لائنز'}")

CAT = {"Rescue": ("siren", "#FEE2E2", ui.RED), "Medical": ("heart-pulse", "#FEE2E2", ui.RED),
       "Police": ("shield", "#DBEAFE", ui.BLUE), "Authority": ("landmark", "#F1F5F9", ui.NAVY),
       "Utility": ("zap", "#FEF3C7", ui.AMBER), "Welfare": ("hand-heart", "#DCFCE7", ui.GREEN)}

q = st.text_input("search", placeholder="🔍  " + ("Search services or numbers" if not ur else "سروس یا نمبر تلاش کریں"), label_visibility="collapsed")
cat = st.pills("Category", ["All", "Rescue", "Medical", "Police", "Authority"], default="All", label_visibility="collapsed")

rows = db.fetch(db.contacts, order_by=db.contacts.c.id)
rows = [r for r in rows if r["province"] in ("", None, S.province)]
if cat and cat != "All":
    rows = [r for r in rows if r["category"] == cat]
if q:
    ql = q.lower()
    rows = [r for r in rows if ql in r["name"].lower() or ql in r["number"] or ql in (r["description"] or "").lower()]


def card(r):
    ic, bg, fg = CAT.get(r["category"], ("phone", "#FFEDD5", ui.ORANGE))
    tel = r["number"].replace("-", "").replace(" ", "")
    ver = (f'{icon("badge-check", 13, ui.GREEN)}<span>Verified {esc(r["verified_on"])}</span>' if r["verified"]
           else f'{icon("info", 13, ui.AMBER)}<span>Please verify before use</span>')
    size = 16 if len(r["number"]) < 6 else 13
    return f'''<div class="rr-card" style="padding:12px 14px;display:flex;align-items:center;gap:12px;margin-bottom:10px">
<div class="rr-ico" style="width:46px;height:46px;background:{bg}">{icon(ic, 23, fg)}</div>
<div style="flex:1;min-width:0"><div style="font-weight:600;font-size:15px">{esc(r["name"])}</div>
<div class="rr-muted" style="font-size:12px;margin-top:1px">{esc(r["description"])}</div>
<div style="font-size:11px;display:flex;gap:4px;align-items:center;margin-top:3px;color:{ui.SLATE}">{ver}</div></div>
<div class="rr-h" style="font-size:{size}px;white-space:nowrap">{esc(r["number"])}</div>
<a href="tel:{esc(tel)}" style="width:44px;height:44px;border-radius:22px;background:{ui.GREEN};display:flex;align-items:center;justify-content:center;flex:none">{icon("phone", 19, "#fff", 2.5)}</a></div>'''


national = [r for r in rows if not r["province"]]
provincial = [r for r in rows if r["province"]]
if national:
    st.markdown(f'<div class="rr-muted" style="font-size:12px;font-weight:700;letter-spacing:.8px;margin:4px 0 8px">{"NATIONAL" if not ur else "قومی"}</div>'
                + "".join(card(r) for r in national), unsafe_allow_html=True)
if provincial:
    st.markdown(f'<div class="rr-muted" style="font-size:12px;font-weight:700;letter-spacing:.8px;margin:10px 0 8px">{esc(S.province.upper())}</div>'
                + "".join(card(r) for r in provincial), unsafe_allow_html=True)
if not rows:
    st.info("No contacts match your search.")
st.caption("Numbers marked 'Please verify' should be checked on the official PDMA website. Admins can update contacts in the Admin panel.")
ui.bottom_nav("contacts")

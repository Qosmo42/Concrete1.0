import streamlit as st
from reliefready import ui, db
from reliefready.ui import icon, esc, t

ui.inject_css()
S = st.session_state
ui.header(t("faq"), "Quick answers to common questions" if S.lang != "ur" else "عام سوالات کے فوری جوابات")

rows = db.fetch(db.faqs, order_by=db.faqs.c.id)
q = st.text_input("search", placeholder="🔍  Search questions", label_visibility="collapsed")
cats = ["Popular"] + sorted({r["category"] for r in rows if r["category"]})
cat = st.pills("Category", cats, default="Popular", label_visibility="collapsed")
if cat and cat != "Popular":
    rows = [r for r in rows if r["category"] == cat]
if q:
    ql = q.lower()
    rows = [r for r in rows if ql in r["question"].lower() or ql in r["answer"].lower()]

for i, r in enumerate(rows):
    with st.expander(r["question"], expanded=(i == 0 and not q)):
        st.write(r["answer"])
        if r["source"]:
            st.markdown(f'<div class="rr-src">{icon("file-text", 13, ui.BLUE)}<span><b>Source:</b> {esc(r["source"])}</span></div>',
                        unsafe_allow_html=True)
if not rows:
    st.info("No matching questions. Try asking the AI assistant.")

ui.card_link("faq_ai", f'''<div class="rr-card" style="padding:14px;display:flex;align-items:center;gap:12px;background:{ui.NAVY};border:none;margin-top:8px">
{icon("sparkles", 22, ui.ORANGE)}<div style="flex:1;font-weight:600;font-size:14px;color:#fff">Can't find it? Ask the AI</div>{icon("chevron-right", 20, "#fff")}</div>''',
             "views/ask_ai.py")
ui.bottom_nav("")

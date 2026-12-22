"""ReliefReady - AI Disaster Preparedness & Response Assistant for Pakistan.

Run with:  streamlit run app.py
"""
import streamlit as st

st.set_page_config(page_title="ReliefReady", page_icon="assets/favicon.png", layout="centered",
                   initial_sidebar_state="collapsed")

from reliefready import db, ui, seed_data  # noqa: E402

# Make sure the database exists, is seeded and the knowledge base is loaded.
db.get_engine()

# ---------------------------------------------------------------- session defaults
for k, v in {"lang": "en", "province": "Punjab", "city": "Rawalpindi", "onboarded": False,
             "messages": [], "checks": {}, "family": [], "selected_disaster": "riverine_floods"}.items():
    st.session_state.setdefault(k, v)


def welcome():
    ui.inject_css()
    st.markdown(f"""<style>
    [data-testid="stApp"] {{ background:{ui.NAVY} !important; }}
    [data-testid="stWidgetLabel"] p {{ color:#CBD5E1 !important; }}
    .st-key-rrcard_lang_en .rr-card, .st-key-rrcard_lang_ur .rr-card {{ background:rgba(255,255,255,.06); border:2px solid rgba(255,255,255,.14); color:#fff; }}
    .rr-lang-on {{ background:#fff !important; border-color:{ui.ORANGE} !important; }}
    </style>""", unsafe_allow_html=True)
    st.markdown(f"""<div style="display:flex;flex-direction:column;align-items:center;padding:70px 0 34px;position:relative">
      <div style="position:absolute;width:460px;height:460px;border-radius:50%;border:1px solid rgba(255,255,255,.06);top:-80px"></div>
      <div style="position:absolute;width:330px;height:330px;border-radius:50%;border:1px solid rgba(255,255,255,.08);top:-15px"></div>
      {ui.logo_mark()}
      <div style="font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:38px;margin-top:22px;color:#fff;letter-spacing:-.5px">Relief<span style="color:{ui.ORANGE}">Ready</span></div>
      <div style="color:#94A3B8;font-size:15px;margin-top:6px">{ui.t('tagline')}</div></div>""", unsafe_allow_html=True)
    st.markdown(f'<div style="color:#CBD5E1;font-weight:600;font-size:14px;margin-bottom:4px">{ui.t("choose_lang")}</div>', unsafe_allow_html=True)
    c1, c2 = st.columns(2)
    for col, code, big, small in ((c1, "en", "English", "English"), (c2, "ur", "اردو", "Urdu")):
        on = st.session_state.lang == code
        tick = (f'<div style="position:absolute;top:12px;right:12px;width:24px;height:24px;border-radius:12px;background:{ui.ORANGE};'
                f'display:flex;align-items:center;justify-content:center">{ui.icon("check", 14, "#fff", 3)}</div>') if on else ""
        fam = "Noto Sans Arabic" if code == "ur" else "Plus Jakarta Sans"
        with col:
            if ui.card_button(f"lang_{code}", f'''<div class="rr-card {'rr-lang-on' if on else ''}" style="padding:16px;position:relative;height:92px">{tick}
                <div style="font-family:'{fam}';font-weight:700;font-size:23px;color:{ui.DARK if on else '#fff'}">{big}</div>
                <div style="font-size:12px;margin-top:2px;color:{ui.SLATE if on else '#94A3B8'}">{small}</div></div>'''):
                st.session_state.lang = code
                st.rerun()
    st.write("")
    provinces = list(seed_data.PROVINCES)
    prov = st.selectbox(ui.t("province"), provinces, index=provinces.index(st.session_state.province))
    cities = seed_data.PROVINCES[prov]
    city = st.selectbox(ui.t("city"), cities, index=cities.index(st.session_state.city) if st.session_state.city in cities else 0)
    st.write("")
    if st.button(ui.t("get_started") + "  →", type="primary", use_container_width=True):
        st.session_state.update(province=prov, city=city, onboarded=True)
        st.rerun()


pages = [
    st.Page("views/home.py", title="Home", url_path="home", default=True),
    st.Page("views/contacts.py", title="Emergency Contacts", url_path="contacts"),
    st.Page("views/ask_ai.py", title="Ask AI", url_path="ask"),
    st.Page("views/guide.py", title="Disaster Guide", url_path="guide"),
    st.Page("views/disaster.py", title="Disaster Detail", url_path="disaster"),
    st.Page("views/checklist.py", title="My Checklist", url_path="checklist"),
    st.Page("views/alerts.py", title="Alerts & Notices", url_path="alerts"),
    st.Page("views/faq.py", title="FAQs", url_path="faq"),
    st.Page("views/admin.py", title="Admin", url_path="admin"),
]
current = st.navigation(pages, position="hidden")

if not st.session_state.onboarded and current.url_path != "admin":
    welcome()
else:
    current.run()

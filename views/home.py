import streamlit as st
from reliefready import ui, db, seed_data
from reliefready.ui import icon, badge, esc, t

ui.inject_css()
S = st.session_state
ur = S.lang == "ur"

# ---- header with location + greeting
st.markdown(f'''<div class="rr-header" style="padding-bottom:78px;align-items:flex-start">
  <div class="{'ur' if ur else ''}"><div style="color:#94A3B8;font-size:13px;display:flex;gap:5px;align-items:center">{icon("map-pin", 14, ui.ORANGE)}{esc(S.city)}, {esc(S.province)}</div>
  <div class="tt" style="margin-top:4px">{t("greeting")}</div></div>
  <div style="display:flex;gap:8px;align-items:center">{ui.sos_html()}</div></div>''', unsafe_allow_html=True)

# ---- big emergency button (overlaps header)
st.markdown(f'''<a href="tel:1122" style="text-decoration:none;display:block;margin-top:-80px;position:relative;z-index:2">
<div style="background:{ui.RED};border-radius:22px;padding:18px;color:#fff;display:flex;align-items:center;gap:14px;box-shadow:0 14px 30px rgba(220,38,38,.35)">
<div style="width:58px;height:58px;border-radius:29px;background:rgba(255,255,255,.18);display:flex;align-items:center;justify-content:center;flex:none">{icon("siren", 30, "#fff")}</div>
<div style="flex:1" class="{'ur' if ur else ''}"><div class="rr-h" style="font-size:19px;color:#fff">{t("emergency_help")}</div><div style="font-size:13px;opacity:.92;margin-top:2px;color:#fff">{t("tap_call")}</div></div>
<div style="width:42px;height:42px;border-radius:21px;background:#fff;display:flex;align-items:center;justify-content:center;flex:none">{icon("phone", 20, ui.RED, 2.5)}</div></div></a>''', unsafe_allow_html=True)

# ---- latest alert for my area
alerts = db.fetch(db.alerts, db.alerts.c.active == 1, order_by=db.alerts.c.created_at.desc())
mine = [a for a in alerts if a["province"] in ("", S.province)]
if mine:
    a = mine[0]
    color = ui.STATUS.get(a["level"], ui.STATUS["info"])[0]
    demo = ' · <b>DEMO</b>' if a["is_demo"] else ""
    ui.card_link("home_alert", f'''<div class="rr-card" style="padding:12px 14px;display:flex;gap:12px;align-items:center;border-left:5px solid {color}">
    {icon("triangle-alert" if a["level"] in ("critical", "high") else "cloud-rain", 26, color)}
    <div style="flex:1"><div style="font-weight:600;font-size:14px">{esc(a["title"])}</div>
    <div class="rr-muted" style="font-size:12px">{esc(a["source"])} · {ui.time_ago(a["created_at"])}{demo}</div></div>{badge(a["level"])}</div>''',
                 "views/alerts.py")
else:
    ui.card_link("home_alert", f'''<div class="rr-card" style="padding:12px 14px;display:flex;gap:12px;align-items:center;border-left:5px solid {ui.GREEN}">
    {icon("shield-check", 26, ui.GREEN)}<div style="flex:1"><div style="font-weight:600;font-size:14px">{"No active alerts in your area" if not ur else "آپ کے علاقے میں کوئی الرٹ نہیں"}</div>
    <div class="rr-muted" style="font-size:12px">{"Official advisories will appear here" if not ur else "سرکاری اعلانات یہاں نظر آئیں گے"}</div></div>{badge("safe")}</div>''', "views/alerts.py")

# ---- quick tiles
done = sum(1 for v in S.checks.values() if v)


def tile(icn, title, sub, bg, fg):
    return f'''<div class="rr-card" style="padding:16px;height:122px;display:flex;flex-direction:column;justify-content:space-between">
    <div class="rr-ico" style="width:44px;height:44px;background:{bg}">{icon(icn, 23, fg)}</div>
    <div class="{'ur' if ur else ''}"><div class="rr-h" style="font-size:15px">{title}</div><div class="rr-muted" style="font-size:12px;margin-top:2px">{sub}</div></div></div>'''


c1, c2 = st.columns(2)
with c1:
    ui.card_link("t_ai", tile("sparkles", t("ask"), t("ask_sub"), "#FFEDD5", ui.ORANGE), "views/ask_ai.py")
    ui.card_link("t_guide", tile("book-open", t("disaster_guide"), t("n_disasters"), "#DBEAFE", ui.BLUE), "views/guide.py")
with c2:
    ui.card_link("t_check", tile("list-checks", t("my_checklist"), f"{done} {'مکمل' if ur else 'items done'}", "#DCFCE7", ui.GREEN), "views/checklist.py")
    ui.card_link("t_contacts", tile("phone", t("contacts"), t("verified_helplines"), "#F1F5F9", ui.NAVY), "views/contacts.py")

# ---- risks in my area
ui.section(t("risks_area"))
hz = seed_data.area_hazards(S.province, S.city)[:3]
cols = st.columns(len(hz))
for col, (key, lvl) in zip(cols, hz):
    d = seed_data.DISASTER_BY_KEY[key]
    with col:
        if ui.card_button(f"risk_{key}", f'''<div class="rr-card" style="padding:12px;height:112px">{icon(d["icon"], 24, ui.STATUS[lvl][0])}
        <div style="font-weight:600;font-size:13px;margin:8px 0 6px;{'font-family:Noto Sans Arabic,sans-serif' if ur else ''}">{d["ur"] if ur else d["name"]}</div>{badge(lvl)}</div>'''):
            S.selected_disaster = key
            st.switch_page("views/disaster.py")

# ---- more links
ui.section("More" if not ur else "مزید")
m1, m2 = st.columns(2)
with m1:
    ui.card_link("m_alerts", f'<div class="rr-card" style="padding:14px;display:flex;gap:10px;align-items:center">{icon("bell", 20, ui.ORANGE)}<b style="font-size:14px">{t("alerts")}</b></div>', "views/alerts.py")
with m2:
    ui.card_link("m_faq", f'<div class="rr-card" style="padding:14px;display:flex;gap:10px;align-items:center">{icon("circle-help", 20, ui.BLUE)}<b style="font-size:14px">{t("faq")}</b></div>', "views/faq.py")

# ---- settings (language & location)
with st.expander("⚙️  " + ("Language and location" if not ur else "زبان اور مقام")):
    lang = st.radio("Language / زبان", ["English", "اردو"], index=1 if ur else 0, horizontal=True)
    provinces = list(seed_data.PROVINCES)
    prov = st.selectbox(t("province"), provinces, index=provinces.index(S.province))
    cities = seed_data.PROVINCES[prov]
    city = st.selectbox(t("city"), cities, index=cities.index(S.city) if S.city in cities else 0)
    if st.button("Save" if not ur else "محفوظ کریں", type="primary", use_container_width=True):
        S.update(lang="ur" if lang == "اردو" else "en", province=prov, city=city, checks={})
        st.rerun()
st.markdown('<div style="text-align:center;margin-top:18px;font-size:12px" class="rr-muted">ReliefReady supports, but does not replace, official authorities. In danger, call 1122.</div>', unsafe_allow_html=True)
st.page_link("views/admin.py", label="Admin panel", icon=":material/admin_panel_settings:")

ui.bottom_nav("home")

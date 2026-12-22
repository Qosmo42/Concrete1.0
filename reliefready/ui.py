"""Shared design system: colours, fonts, CSS, header, bottom navigation and
reusable card components. Matches the ReliefReady UI designs."""
import html
import pathlib
import re

import streamlit as st

from .icons_data import ICONS

ICON_DIR = pathlib.Path(__file__).resolve().parent.parent / "assets" / "icons"

NAVY, ORANGE, OFF, WHITE = "#0F172A", "#F97316", "#F8FAFC", "#FFFFFF"
SLATE, DARK = "#64748B", "#1E293B"
RED, HIGH, AMBER, GREEN, BLUE = "#DC2626", "#EA580C", "#F59E0B", "#16A34A", "#2563EB"

STATUS = {
    "critical": (RED, "#FEE2E2", "Critical", "انتہائی خطرہ"),
    "high": (HIGH, "#FFEDD5", "High risk", "زیادہ خطرہ"),
    "moderate": (AMBER, "#FEF3C7", "Moderate", "درمیانہ خطرہ"),
    "safe": (GREEN, "#DCFCE7", "Safe", "محفوظ"),
    "info": (BLUE, "#DBEAFE", "Info", "معلومات"),
}

# ---------------------------------------------------------------- language
TEXT = {
    "home": ("Home", "ہوم"), "guide": ("Guide", "رہنمائی"), "ask": ("Ask AI", "AI سے پوچھیں"),
    "checklist": ("Checklist", "چیک لسٹ"), "contacts": ("Contacts", "رابطے"),
    "greeting": ("Assalam-o-Alaikum", "السلام علیکم"),
    "emergency_help": ("Emergency Help", "ایمرجنسی مدد"), "tap_call": ("Tap to call Rescue 1122", "ریسکیو 1122 کو کال کریں"),
    "ask_sub": ("English or Urdu", "اردو یا انگریزی"), "my_checklist": ("My Checklist", "میری چیک لسٹ"),
    "disaster_guide": ("Disaster Guide", "آفات کی رہنمائی"), "n_disasters": ("15 disasters", "15 آفات"),
    "verified_helplines": ("Verified helplines", "تصدیق شدہ ہیلپ لائنز"),
    "risks_area": ("Risks in your area", "آپ کے علاقے کے خطرات"),
    "emergency_contacts": ("Emergency Contacts", "ایمرجنسی رابطے"),
    "alerts": ("Alerts & Notices", "الرٹس اور اعلانات"), "faq": ("FAQs", "عام سوالات"),
    "search": ("Search", "تلاش کریں"), "get_started": ("Get Started", "شروع کریں"),
    "choose_lang": ("Choose your language", "اپنی زبان منتخب کریں"), "province": ("Your province", "آپ کا صوبہ"),
    "city": ("Your city / district", "آپ کا شہر / ضلع"), "tagline": ("Prepare. Respond. Recover.", "تیاری۔ ردعمل۔ بحالی۔"),
    "ask_placeholder": ("Ask about any disaster…", "کسی بھی آفت کے بارے میں پوچھیں…"),
    "official_sources": ("Answers from official sources", "سرکاری ذرائع سے جوابات"),
}


def lang():
    return st.session_state.get("lang", "en")


def t(key):
    en, ur = TEXT.get(key, (key, key))
    return ur if lang() == "ur" else en


# ---------------------------------------------------------------- icons
def icon(name, size=20, color="currentColor", sw=2):
    s = ICONS.get(name) or ICONS["info"]
    s = re.sub(r'width="\d+"', f'width="{size}"', s, count=1)
    s = re.sub(r'height="\d+"', f'height="{size}"', s, count=1)
    return s.replace('stroke="currentColor"', f'stroke="{color}"').replace('stroke-width="2"', f'stroke-width="{sw}"')


def esc(x):
    return html.escape(str(x or ""))


def badge(kind, label=None):
    c, bg, en, ur = STATUS.get(kind, STATUS["info"])
    lab = label or (ur if lang() == "ur" else en)
    return (f'<span class="rr-badge" style="background:{bg};color:{c}">'
            f'<span class="dot" style="background:{c}"></span>{esc(lab)}</span>')


# ---------------------------------------------------------------- CSS
def inject_css(wide=False):
    maxw = "1320px" if wide else "540px"
    st.markdown(f"""<style>
@font-face{{font-family:'Inter';font-weight:400;font-display:swap;src:url('app/static/fonts/inter-latin-400-normal.woff2') format('woff2');}}
@font-face{{font-family:'Inter';font-weight:500;font-display:swap;src:url('app/static/fonts/inter-latin-500-normal.woff2') format('woff2');}}
@font-face{{font-family:'Inter';font-weight:600;font-display:swap;src:url('app/static/fonts/inter-latin-600-normal.woff2') format('woff2');}}
@font-face{{font-family:'Inter';font-weight:700;font-display:swap;src:url('app/static/fonts/inter-latin-700-normal.woff2') format('woff2');}}
@font-face{{font-family:'Plus Jakarta Sans';font-weight:700;font-display:swap;src:url('app/static/fonts/plus-jakarta-sans-latin-700-normal.woff2') format('woff2');}}
@font-face{{font-family:'Plus Jakarta Sans';font-weight:800;font-display:swap;src:url('app/static/fonts/plus-jakarta-sans-latin-800-normal.woff2') format('woff2');}}
@font-face{{font-family:'Noto Sans Arabic';font-weight:400;font-display:swap;src:url('app/static/fonts/noto-sans-arabic-arabic-400-normal.woff2') format('woff2');}}
@font-face{{font-family:'Noto Sans Arabic';font-weight:600;font-display:swap;src:url('app/static/fonts/noto-sans-arabic-arabic-600-normal.woff2') format('woff2');}}
html, body, [data-testid="stApp"] {{ background:{OFF}; }}
[data-testid="stApp"], [data-testid="stApp"] p, [data-testid="stApp"] li, [data-testid="stApp"] label,
[data-testid="stApp"] input, [data-testid="stApp"] textarea, [data-testid="stApp"] button {{ font-family:'Inter','Noto Sans Arabic',sans-serif; color:{DARK}; }}
h1,h2,h3,h4,.rr-h {{ font-family:'Plus Jakarta Sans','Noto Sans Arabic',sans-serif !important; font-weight:700; color:{DARK}; }}
header[data-testid="stHeader"], [data-testid="stToolbar"], [data-testid="stDecoration"], footer, #MainMenu,
[data-testid="stSidebar"], [data-testid="stSidebarCollapsedControl"], [data-testid="collapsedControl"] {{ display:none !important; }}
[data-testid="stMainBlockContainer"] {{ max-width:{maxw}; padding:0 16px 120px 16px !important; }}
[data-testid="stMain"] {{ padding-top:0; }}
{"" if wide else '[data-testid="stHorizontalBlock"]:not(.st-key-rr_bottomnav) { flex-wrap:nowrap !important; gap:12px !important; } [data-testid="stColumn"] { min-width:0 !important; width:auto !important; flex:1 1 0 !important; }'}
.ur, .ur * {{ font-family:'Noto Sans Arabic',sans-serif !important; direction:rtl; }}

/* header */
.rr-header {{ background:{NAVY}; color:#fff; margin:0 -16px 6px -16px; padding:26px 20px 24px; border-radius:0 0 28px 28px;
  display:flex; align-items:center; justify-content:space-between; gap:12px; position:relative; overflow:hidden; }}
.rr-header .tt {{ font-family:'Plus Jakarta Sans','Noto Sans Arabic',sans-serif; font-weight:700; font-size:23px; color:#fff; line-height:1.2; }}
.rr-header .sub {{ color:#94A3B8; font-size:13px; margin-top:3px; }}
.rr-sos {{ background:{RED}; color:#fff !important; border-radius:999px; padding:8px 13px; font-weight:700; font-size:13px;
  display:inline-flex; gap:6px; align-items:center; text-decoration:none !important; white-space:nowrap; box-shadow:0 6px 14px rgba(220,38,38,.35); }}
.rr-iconbtn {{ width:38px; height:38px; border-radius:12px; background:rgba(255,255,255,.1); display:flex; align-items:center; justify-content:center; }}

/* cards & bits */
.rr-card {{ background:#fff; border-radius:18px; border:1px solid #EEF2F7; box-shadow:0 1px 3px rgba(15,23,42,.06); }}
.rr-badge {{ display:inline-flex; align-items:center; gap:5px; padding:3px 9px; border-radius:999px; font-size:11px; font-weight:700; white-space:nowrap; }}
.rr-badge .dot {{ width:6px; height:6px; border-radius:3px; display:inline-block; }}
.rr-muted {{ color:{SLATE}; }}
.rr-section {{ display:flex; justify-content:space-between; align-items:center; margin:10px 0 2px; }}
.rr-section .rr-h {{ font-size:17px; }}
.rr-ico {{ border-radius:14px; display:flex; align-items:center; justify-content:center; flex:none; }}
.rr-src {{ display:flex; gap:6px; align-items:center; margin-top:10px; padding:8px 10px; background:{OFF}; border-radius:10px; font-size:12px; color:{SLATE}; }}
.rr-src b {{ color:{DARK}; }}
.rr-danger {{ display:flex; gap:8px; align-items:center; background:#FEE2E2; color:{RED}; padding:9px 12px; border-radius:12px; font-weight:700; font-size:13.5px; text-decoration:none !important; margin-bottom:8px; }}

/* clickable card overlay: a transparent button / page link stretched over an HTML card */
[class*="st-key-rrcard_"] {{ position:relative; gap:0 !important; }}
[class*="st-key-rrcard_"] > [data-testid="stElementContainer"]:has(.stButton),
[class*="st-key-rrcard_"] > [data-testid="stElementContainer"]:has(.stPageLink) {{ position:absolute !important; inset:0; z-index:4; width:100% !important; height:100%; }}
[class*="st-key-rrcard_"] .stButton, [class*="st-key-rrcard_"] .stButton button,
[class*="st-key-rrcard_"] .stPageLink, [class*="st-key-rrcard_"] .stPageLink > div, [class*="st-key-rrcard_"] .stPageLink a {{
  width:100% !important; height:100% !important; opacity:0; cursor:pointer; }}
[class*="st-key-rrcard_"]:hover .rr-card {{ border-color:#FDBA74; box-shadow:0 6px 18px rgba(15,23,42,.08); }}

/* bottom navigation */
.st-key-rr_bottomnav {{ position:fixed !important; bottom:0; left:50%; transform:translateX(-50%); width:min(540px,100vw) !important;
  background:#fff; border-top:1px solid #E2E8F0; z-index:999; padding:8px 4px 12px !important; flex-wrap:nowrap !important;
  justify-content:space-around; box-shadow:0 -6px 24px rgba(15,23,42,.06); gap:0 !important; }}
.st-key-rr_bottomnav > div {{ flex:1 1 0 !important; min-width:0 !important; width:auto !important; }}
.st-key-rr_bottomnav [data-testid="stElementContainer"] {{ width:100% !important; }}
.st-key-rr_bottomnav a[data-testid="stPageLink-NavLink"] {{ flex-direction:column; gap:3px; padding:4px 0 !important; margin:0 !important;
  background:transparent !important; justify-content:center; align-items:center; width:100%; }}
.st-key-rr_bottomnav a [data-testid="stIconMaterial"] {{ font-size:25px !important; color:{SLATE} !important; }}
.st-key-rr_bottomnav a p {{ font-size:11px !important; font-weight:600; color:{SLATE} !important; margin:0; white-space:nowrap; }}
[class*="st-key-navi_"][class*="_on"] a [data-testid="stIconMaterial"], [class*="st-key-navi_"][class*="_on"] a p {{ color:{ORANGE} !important; }}
[class*="st-key-navi_ask"] a > span:first-child {{ width:54px; height:54px; border-radius:18px; background:{ORANGE}; display:flex;
  align-items:center; justify-content:center; margin-top:-30px; box-shadow:0 8px 18px rgba(249,115,22,.45); }}
[class*="st-key-navi_ask"] a > span:first-child [data-testid="stIconMaterial"] {{ color:#fff !important; font-size:28px !important; }}

/* inputs & widgets */
[data-testid="stTextInput"] input, [data-baseweb="select"] > div, [data-testid="stTextArea"] textarea {{ border-radius:14px !important; }}
[data-testid="stTextInput"] [data-baseweb="input"], [data-baseweb="select"] > div {{ border-radius:14px !important; background:#fff; border-color:#E2E8F0 !important; }}
.stButton button[kind="primary"], [data-testid="stFormSubmitButton"] button, .stDownloadButton button[kind="primary"] {{
  background:{ORANGE} !important; border:none !important; border-radius:14px !important; height:50px; font-weight:600 !important; color:#fff !important; }}
[data-testid="stFormSubmitButton"] button p {{ color:#fff !important; font-weight:600; }}
.stButton button[kind="primary"] p, .stDownloadButton button[kind="primary"] p {{ color:#fff !important; font-weight:600; font-size:15px; }}
.stButton button[kind="secondary"], .stDownloadButton button[kind="secondary"] {{ border-radius:14px !important; border-color:#E2E8F0 !important; height:46px; background:#fff; }}
button[data-variant="pills"] {{ border-radius:999px !important; background:#fff; border:1px solid #E2E8F0 !important; }}
button[data-variant="pills"] p {{ font-weight:600; font-size:13px; }}
button[data-variant="pills"][aria-checked="true"] {{ background:{NAVY} !important; border-color:{NAVY} !important; }}
button[data-variant="pills"][aria-checked="true"] p {{ color:#fff !important; }}
[data-testid="stWidgetLabel"] p {{ font-weight:600; font-size:13.5px; color:{SLATE}; }}
[data-testid="stExpander"] details {{ background:#fff; border-radius:16px !important; border:1px solid #EEF2F7 !important; }}
[data-testid="stExpander"] summary p {{ font-weight:600; font-size:14.5px; }}
[data-testid="stCheckbox"] label p {{ font-size:14.5px; }}
[data-testid="stPopover"] button {{ border-radius:999px !important; }}

/* chat */
[data-testid="stChatMessage"] {{ background:transparent; padding:4px 0; gap:8px; }}
[data-testid="stChatMessage"]:has([data-testid="stChatMessageAvatarUser"]) {{ flex-direction:row-reverse; }}
[data-testid="stChatMessage"]:has([data-testid="stChatMessageAvatarUser"]) [data-testid="stChatMessageContent"] {{
  background:{NAVY}; border-radius:18px 6px 18px 18px; padding:11px 14px; max-width:82%; flex:0 1 auto; }}
[data-testid="stChatMessage"]:has([data-testid="stChatMessageAvatarUser"]) [data-testid="stChatMessageContent"] p {{ color:#fff !important; }}
[data-testid="stChatMessage"]:has([data-testid="stChatMessageAvatarUser"]) [data-testid="stChatMessageAvatarUser"] {{ display:none; }}
[data-testid="stChatMessage"]:has([data-testid="stChatMessageAvatarAssistant"]) [data-testid="stChatMessageContent"],
[data-testid="stChatMessage"]:has(img) [data-testid="stChatMessageContent"] {{
  background:#fff; border:1px solid #EEF2F7; border-radius:6px 18px 18px 18px; padding:12px 14px; box-shadow:0 1px 3px rgba(15,23,42,.06); }}
[data-testid="stBottom"] {{ background:transparent; }}
[data-testid="stBottom"] > div {{ background:transparent; }}
[data-testid="stBottomBlockContainer"] {{ max-width:540px; padding:10px 16px 96px !important; background:linear-gradient(180deg, rgba(248,250,252,0) 0%, {OFF} 30%); }}
[data-testid="stChatInput"] {{ border-radius:16px !important; border:1px solid #E2E8F0; background:#fff; }}
[data-testid="stChatInputSubmitButton"] {{ background:{ORANGE} !important; border-radius:12px !important; color:#fff !important; }}
.st-key-followups {{ padding-left:44px; gap:8px !important; }}
.st-key-followups_start {{ gap:8px !important; }}
.st-key-followups_start .stButton button, .st-key-followups .stButton button {{ border-radius:999px !important; height:auto !important; min-height:38px; padding:6px 14px !important;
  background:#FFF7ED !important; border:1px solid #FED7AA !important; text-align:left; }}
.st-key-followups_start .stButton button p, .st-key-followups .stButton button p {{ font-size:13.5px; font-weight:600; color:#9A3412 !important; font-family:'Inter','Noto Sans Arabic',sans-serif; }}
.st-key-followups_start .stButton button:hover, .st-key-followups .stButton button:hover {{ background:#FFEDD5 !important; border-color:{ORANGE} !important; }}
[class*="st-key-rtl_"] {{ direction:rtl; text-align:right; }}
[class*="st-key-rtl_"] p, [class*="st-key-rtl_"] li {{ font-family:'Noto Sans Arabic',sans-serif !important; font-size:15.5px; line-height:1.9; }}
</style>""", unsafe_allow_html=True)


# ---------------------------------------------------------------- layout pieces
def sos_html():
    return f'<a class="rr-sos" href="tel:1122">{icon("phone", 14, "#fff", 2.5)}SOS</a>'


def header(title, sub=None, right=None, deco=None):
    deco_html = f'<div style="position:absolute;right:-30px;top:-10px;opacity:.10">{icon(deco, 170, "#fff", 1.5)}</div>' if deco else ""
    sub_html = f'<div class="sub">{sub}</div>' if sub else ""
    cls = "ur" if lang() == "ur" else ""
    st.markdown(f'''<div class="rr-header">{deco_html}<div style="position:relative" class="{cls}"><div class="tt">{title}</div>{sub_html}</div>
<div style="position:relative">{right if right is not None else sos_html()}</div></div>''', unsafe_allow_html=True)


NAV = [("home", "views/home.py", ":material/home:"), ("guide", "views/guide.py", ":material/menu_book:"),
       ("ask", "views/ask_ai.py", ":material/auto_awesome:"), ("checklist", "views/checklist.py", ":material/checklist:"),
       ("contacts", "views/contacts.py", ":material/call:")]


def bottom_nav(active):
    with st.container(horizontal=True, key="rr_bottomnav"):
        for key, page, ic in NAV:
            with st.container(key=f"navi_{key}_{'on' if key == active else 'off'}"):
                st.page_link(page, label=t(key), icon=ic)


def section(title, right_html=""):
    st.markdown(f'<div class="rr-section"><div class="rr-h">{title}</div>{right_html}</div>', unsafe_allow_html=True)


def card_link(key, html_str, page, query_params=None):
    """An HTML card that opens another page when tapped."""
    with st.container(key=f"rrcard_{key}"):
        st.markdown(html_str, unsafe_allow_html=True)
        st.page_link(page, label="Open", query_params=query_params)


def card_button(key, html_str):
    """An HTML card that behaves like a button. Returns True when tapped."""
    with st.container(key=f"rrcard_{key}"):
        st.markdown(html_str, unsafe_allow_html=True)
        return st.button("Open", key=f"btn_{key}")


def logo_mark(size=96, radius=30, icon_size=54):
    return (f'<div style="width:{size}px;height:{size}px;border-radius:{radius}px;background:{ORANGE};display:flex;'
            f'align-items:center;justify-content:center;box-shadow:0 18px 40px rgba(249,115,22,.40)">'
            f'{icon("shield-plus", icon_size, "#fff")}</div>')


def time_ago(ts):
    import datetime as dt
    if not ts:
        return ""
    if isinstance(ts, str):
        try:
            ts = dt.datetime.fromisoformat(ts)
        except ValueError:
            return ""
    mins = int((dt.datetime.utcnow() - ts).total_seconds() // 60)
    if mins < 60:
        return f"{max(mins, 1)} min ago"
    if mins < 60 * 24:
        return f"{mins // 60} hr ago"
    return f"{mins // (60 * 24)} days ago"

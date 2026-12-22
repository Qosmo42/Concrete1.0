import json
import datetime as dt
import collections

import pandas as pd
import streamlit as st

from reliefready import ui, db, llm, docs_loader, seed_data, rag
from reliefready.ui import icon, esc, badge

ui.inject_css(wide=True)
S = st.session_state
NAVY, ORANGE, SLATE, OFF = ui.NAVY, ui.ORANGE, ui.SLATE, ui.OFF
PASSWORD = db._secret("ADMIN_PASSWORD", "reliefready-admin")
DIS_NAME = lambda k: seed_data.DISASTER_BY_KEY.get(k, {"name": "General"})["name"]

# ====================================================================== login
if not S.get("is_admin"):
    st.markdown('<style>[data-testid="stMainBlockContainer"] { max-width:460px !important; padding-top:70px !important; }</style>',
                unsafe_allow_html=True)
    st.markdown(
        f'<div style="text-align:center"><div style="display:inline-block">{ui.logo_mark(76, 24, 42)}</div>'
        f'<div class="rr-h" style="font-size:28px;margin-top:16px">Relief<span style="color:{ORANGE}">Ready</span> Admin</div>'
        f'<div class="rr-muted" style="font-size:14px;margin:4px 0 22px">Manage official sources, contacts, FAQs and alerts</div></div>',
        unsafe_allow_html=True)
    with st.form("login"):
        pw = st.text_input("Admin password", type="password")
        if st.form_submit_button("Log in", use_container_width=True):
            if pw == PASSWORD:
                S.is_admin = True
                st.rerun()
            st.error("Wrong password.")
    if PASSWORD == "reliefready-admin":
        st.caption("Default password: reliefready-admin. Change ADMIN_PASSWORD in .streamlit/secrets.toml before sharing the app.")
    st.page_link("views/home.py", label="Back to app", icon=":material/arrow_back:")
    st.stop()

# ====================================================================== styles
st.markdown(f"""<style>
[data-testid="stMainBlockContainer"] {{ max-width:100% !important; width:100% !important; padding:26px 34px 50px 284px !important; }}
.st-key-adm_side {{ position:fixed !important; left:0; top:0; bottom:0; width:250px !important; background:{NAVY}; z-index:1000;
  padding:24px 16px !important; overflow-y:auto; gap:4px !important; }}
.st-key-adm_side [data-testid="stElementContainer"] {{ width:100% !important; }}
.st-key-adm_side .stButton button {{ width:100% !important; justify-content:flex-start; background:transparent !important; border:none !important;
  height:44px; border-radius:12px !important; padding:0 14px !important; }}
.st-key-adm_side .stButton button > div {{ justify-content:flex-start !important; width:100%; }}
.st-key-adm_side .stButton button p {{ color:#CBD5E1 !important; font-weight:600; font-size:14.5px; }}
.st-key-adm_side .stButton button [data-testid="stIconMaterial"] {{ color:#94A3B8 !important; font-size:21px; }}
.st-key-adm_side .stButton button:hover {{ background:rgba(255,255,255,.07) !important; }}
[class*="st-key-admnav_"][class*="_on"] .stButton button {{ background:{ORANGE} !important; }}
[class*="st-key-admnav_"][class*="_on"] .stButton button p, [class*="st-key-admnav_"][class*="_on"] .stButton button [data-testid="stIconMaterial"] {{ color:#fff !important; }}
.st-key-adm_side a[data-testid="stPageLink-NavLink"] {{ background:transparent !important; padding:10px 14px !important; }}
.st-key-adm_side a p, .st-key-adm_side a [data-testid="stIconMaterial"] {{ color:#CBD5E1 !important; font-weight:600; }}
.adm-stat .v {{ font-family:'Plus Jakarta Sans',sans-serif; font-weight:700; font-size:32px; margin-top:6px; color:{ui.DARK}; }}
.adm-table {{ width:100%; border-collapse:collapse; font-size:14px; }}
.adm-table th {{ text-align:left; color:{SLATE}; font-size:12px; font-weight:600; letter-spacing:.4px; padding:10px 8px; border-bottom:1px solid #EEF2F7; }}
.adm-table td {{ padding:12px 8px; border-bottom:1px solid #F1F5F9; vertical-align:middle; }}
.adm-table, .adm-table th, .adm-table td, .adm-table tr {{ border-left:none !important; border-right:none !important; border-top:none !important; background:transparent !important; }}
.adm-table tr:last-child td {{ border-bottom:none; }}
.st-key-dropzone [data-testid="stFileUploader"] section {{ border:2px dashed #CBD5E1 !important; border-radius:18px !important; background:#fff !important; padding:22px !important; }}
.st-key-adm_upbtn .stButton button {{ height:46px; }}
[data-testid="stDataFrame"], [data-testid="stDataEditor"] {{ border-radius:14px; overflow:hidden; border:1px solid #EEF2F7; }}
</style>""", unsafe_allow_html=True)

SECTIONS = [("dashboard", "Dashboard", ":material/dashboard:"), ("documents", "Documents", ":material/description:"),
            ("contacts", "Contacts", ":material/call:"), ("faqs", "FAQs", ":material/help:"),
            ("disasters", "Disasters", ":material/menu_book:"), ("alerts", "Alerts", ":material/notifications:"),
            ("analytics", "Analytics", ":material/bar_chart:"), ("ai", "AI Settings", ":material/auto_awesome:")]
S.setdefault("adm_section", "dashboard")

# ====================================================================== sidebar
with st.container(key="adm_side"):
    st.markdown(f'''<div style="display:flex;gap:10px;align-items:center;padding:0 8px 22px">{ui.logo_mark(40, 12, 22)}
    <div style="font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:21px;color:#fff">Relief<span style="color:{ORANGE}">Ready</span></div></div>''',
                unsafe_allow_html=True)
    for key, label, ic in SECTIONS:
        with st.container(key=f"admnav_{key}_{'on' if S.adm_section == key else 'off'}"):
            if st.button(label, icon=ic, key=f"nav_{key}"):
                S.adm_section = key
                st.rerun()
    st.markdown('<div style="height:28px"></div>', unsafe_allow_html=True)
    st.page_link("views/home.py", label="Open app", icon=":material/smartphone:")
    with st.container(key="admnav_logout_off"):
        if st.button("Log out", icon=":material/logout:", key="nav_logout"):
            S.is_admin = False
            st.rerun()

sec = S.adm_section
titles = {"dashboard": ("Admin Dashboard", "Manage official sources and monitor the assistant"),
          "documents": ("Documents", "Official sources used by the AI assistant"),
          "contacts": ("Emergency Contacts", "Helplines shown in the app"),
          "faqs": ("FAQs", "Quick answers shown in the app"),
          "disasters": ("Disasters", "The 15 disasters covered by ReliefReady"),
          "alerts": ("Alerts & Notices", "Publish official advisories to app users"),
          "analytics": ("Analytics", "How people use the assistant"),
          "ai": ("AI Settings", "Connect an AI model for natural answers and Urdu replies")}

# ====================================================================== top bar
t1, t2, t3, t4 = st.columns([3.1, 2.1, 1.35, 0.35], vertical_alignment="center")
with t1:
    st.markdown(f'<div class="rr-h" style="font-size:28px;line-height:1.15">{titles[sec][0]}</div>'
                f'<div class="rr-muted" style="font-size:14.5px;margin-top:2px">{titles[sec][1]}</div>', unsafe_allow_html=True)
with t2:
    search = st.text_input("Search", placeholder="🔍  Search documents…", label_visibility="collapsed", key="adm_search")
with t3:
    with st.container(key="adm_upbtn"):
        if st.button("Upload document", icon=":material/upload:", type="primary", use_container_width=True):
            S.adm_section = "documents"
            st.rerun()
with t4:
    st.markdown(f'<div style="width:44px;height:44px;border-radius:22px;background:{NAVY};color:#fff;display:flex;align-items:center;'
                f'justify-content:center;font-weight:700;font-size:15px">AD</div>', unsafe_allow_html=True)
if S.get("flash"):
    st.success(S.pop("flash"))
st.write("")


# ====================================================================== helpers
def stat_card(ic, label, value, color, note, note_color=None):
    return f'''<div class="rr-card adm-stat" style="padding:20px 20px 18px"><div style="display:flex;justify-content:space-between;align-items:center">
    <span class="rr-muted" style="font-size:14px;font-weight:600">{label}</span>
    <div class="rr-ico" style="width:40px;height:40px;border-radius:12px;background:{color}1A">{icon(ic, 21, color)}</div></div>
    <div class="v">{value}</div><div style="font-size:13px;font-weight:600;color:{note_color or ui.GREEN};margin-top:2px">{note}</div></div>'''


def doc_status_badge(status):
    kind = {"approved": "safe", "pending": "moderate", "archived": "critical"}.get(status, "info")
    label = {"approved": "Approved", "pending": "Pending review", "archived": "Archived"}.get(status, status)
    return badge(kind, label)


def short_auth(a):
    a = (a or "").split(" (")[0]
    return "ReliefReady guide" if a.startswith("ReliefReady") else a[:30]


def filter_docs(docs):
    if search:
        q = search.lower()
        docs = [d for d in docs if q in (d["title"] or "").lower() or q in (d["authority"] or "").lower()
                or q in DIS_NAME(d["disaster"]).lower() or q in (d["content"] or "").lower()]
    return docs


def save_upload(f, title, authority, disaster, region, status):
    try:
        text = docs_loader.extract_text(f)
    except Exception as e:
        st.error(f"Could not read the file: {e}")
        return False
    if not text or len(text.strip()) < 50:
        st.error("No readable text found. Scanned PDFs need OCR before upload.")
        return False
    db.add(db.documents, title=title or f.name.rsplit(".", 1)[0], filename=f.name, authority=authority or "Uploaded document",
           disaster=disaster, region=region or "Nationwide", language="English", status=status,
           source_type="upload", content=text, created_at=dt.datetime.utcnow())
    st.success(f"Indexed '{title or f.name}' ({len(text):,} characters)." if status == "approved"
               else "Saved as pending review. Approve it to make it available to the assistant.")
    return True


DIS_KEYS = ["general"] + [d["key"] for d in seed_data.DISASTERS]
qs_all = db.fetch(db.questions, order_by=db.questions.c.created_at.desc())

# ====================================================================== DASHBOARD
if sec == "dashboard":
    s = db.stats()
    if s["yesterday"]:
        ch = round(100 * (s["today"] - s["yesterday"]) / s["yesterday"])
        q_note, q_col = f"{'+' if ch >= 0 else ''}{ch}% vs yesterday", (ui.GREEN if ch >= 0 else ui.RED)
    else:
        q_note, q_col = f"{s['questions']:,} all time", SLATE
    c = st.columns(4)
    c[0].markdown(stat_card("file-text", "Indexed documents", s["docs"], ui.BLUE, f"{s['pending']} pending review",
                            ui.AMBER if s["pending"] else ui.GREEN), unsafe_allow_html=True)
    c[1].markdown(stat_card("message-circle", "Questions today", f"{s['today']:,}", ORANGE, q_note, q_col), unsafe_allow_html=True)
    c[2].markdown(stat_card("triangle-alert", "Unanswered", f"{s['unanswered']}%", ui.RED, "no official source found", SLATE), unsafe_allow_html=True)
    c[3].markdown(stat_card("circle-check-big", "Helpful answers", f"{s['helpful']}%" if s["helpful"] is not None else "–",
                            ui.GREEN, "from user ratings", SLATE), unsafe_allow_html=True)
    st.write("")

    left, right = st.columns([1.75, 1], gap="medium")
    with left:
        docs = filter_docs(db.fetch(db.documents, order_by=db.documents.c.created_at.desc()))
        rows = "".join(f'''<tr><td><div style="display:flex;gap:10px;align-items:center">{icon("file-text", 18, ui.BLUE)}<b>{esc(d["title"])}</b></div></td>
            <td>{esc(short_auth(d["authority"]))}</td><td>{esc(DIS_NAME(d["disaster"]))}</td><td>{esc(", ".join((d["region"] or "").split(",")[:2]))}</td>
            <td>{doc_status_badge(d["status"])}</td></tr>''' for d in docs[:8])
        st.markdown(f'''<div class="rr-card" style="padding:20px 22px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <div class="rr-h" style="font-size:18px">Source documents</div><span class="rr-muted" style="font-size:13px">{len(docs)} {"matching" if search else "total"}</span></div>
        <table class="adm-table"><tr><th>DOCUMENT</th><th>AUTHORITY</th><th>DISASTER</th><th>REGION</th><th>STATUS</th></tr>{rows or '<tr><td colspan=5 class="rr-muted">No documents match your search.</td></tr>'}</table></div>''',
                    unsafe_allow_html=True)
        if st.button("Manage all documents →", key="to_docs"):
            S.adm_section = "documents"
            st.rerun()
    with right:
        topics = collections.Counter((rag.detect_disaster(q["question"]) or "general") for q in qs_all)
        total = sum(topics.values())
        bars = ""
        for i, (k, n) in enumerate(topics.most_common(5)):
            p = round(100 * n / total)
            bars += f'''<div style="margin-bottom:13px"><div style="display:flex;justify-content:space-between;font-size:14px;margin-bottom:6px">
            <span style="font-weight:500">{esc(DIS_NAME(k))}</span><span class="rr-muted">{p}%</span></div>
            <div style="height:9px;border-radius:5px;background:#F1F5F9"><div style="height:9px;border-radius:5px;width:{max(p, 3)}%;background:{ORANGE if i == 0 else NAVY}"></div></div></div>'''
        st.markdown(f'''<div class="rr-card" style="padding:20px 22px"><div class="rr-h" style="font-size:18px;margin-bottom:14px">Top questions</div>
        {bars or '<div class="rr-muted" style="font-size:14px">No questions yet. Ask something in the app to see topics here.</div>'}</div>''',
                    unsafe_allow_html=True)
        st.write("")
        with st.container(key="dropzone"):
            f = st.file_uploader("Drop PDF, DOCX or TXT · auto-indexed", type=["pdf", "docx", "txt", "md"], key=f"quick_up_{S.get('qu_n', 0)}")
            if f:
                dz1, dz2 = st.columns(2)
                qd = dz1.selectbox("Disaster", DIS_KEYS, format_func=DIS_NAME, key="quick_dis")
                qa = dz2.text_input("Authority", placeholder="NDMA / PDMA / PMD", key="quick_auth")
                if st.button("Index document", type="primary", use_container_width=True, key="quick_go"):
                    if save_upload(f, "", qa, qd, "Nationwide", "approved"):
                        S.qu_n = S.get("qu_n", 0) + 1
                        S.flash = f"Indexed '{f.name}'. The assistant can use it now."
                        st.rerun()

    st.write("")
    unans = [q for q in qs_all if not q["answered"]]
    hd1, hd2 = st.columns([4, 1])
    hd1.markdown('<div class="rr-h" style="font-size:18px">Unanswered questions</div>', unsafe_allow_html=True)
    if unans:
        cols = st.columns(3)
        for i, q in enumerate(unans[:3]):
            with cols[i]:
                st.markdown(f'''<div class="rr-card" style="padding:14px 16px;display:flex;gap:12px;align-items:center;min-height:74px">{icon("circle-help", 20, ui.AMBER)}
                <div><div style="font-weight:600;font-size:14px">{esc(q["question"][:90])}</div>
                <div class="rr-muted" style="font-size:12px;margin-top:2px">{q["created_at"]:%d %b %H:%M} · {"Urdu" if q["language"] == "ur" else "English"}</div></div></div>''',
                            unsafe_allow_html=True)
                if st.button("Add to FAQ", key=f"tofaq_{q['id']}", icon=":material/add:"):
                    S.faq_prefill = q["question"]
                    S.adm_section = "faqs"
                    st.rerun()
    else:
        st.markdown('<div class="rr-card rr-muted" style="padding:16px;font-size:14px">Great, every question so far was answered from an official source.</div>',
                    unsafe_allow_html=True)

# ====================================================================== DOCUMENTS
elif sec == "documents":
    up, lst = st.columns([1, 2.1], gap="large")
    with up:
        st.markdown('<div class="rr-h" style="font-size:18px;margin-bottom:8px">Upload official document</div>', unsafe_allow_html=True)
        with st.form("upload", clear_on_submit=True):
            f = st.file_uploader("PDF, DOCX, TXT or MD", type=["pdf", "docx", "txt", "md"])
            title = st.text_input("Title", placeholder="e.g. Monsoon Contingency Plan 2026")
            authority = st.text_input("Authority", placeholder="e.g. NDMA, PDMA Sindh, PMD")
            disaster = st.selectbox("Disaster", DIS_KEYS, format_func=DIS_NAME)
            region = st.text_input("Region", value="Nationwide")
            status = st.radio("Status", ["approved", "pending"], horizontal=True, help="Only approved documents are used by the AI.")
            if st.form_submit_button("Upload and index", use_container_width=True):
                if not f:
                    st.error("Choose a file first.")
                else:
                    save_upload(f, title, authority, disaster, region, status)
        st.caption("Tip: built-in guides live in data/knowledge_base/. New .md / .txt files placed there load automatically on the next start.")
    with lst:
        docs = filter_docs(db.fetch(db.documents, order_by=db.documents.c.id))
        h1, h2 = st.columns([1.3, 2])
        h1.markdown(f'<div class="rr-h" style="font-size:18px">Source documents <span class="rr-muted" style="font-size:14px;font-weight:500">({len(docs)})</span></div>',
                    unsafe_allow_html=True)
        with h2:
            filt = st.pills("Show", ["All", "Approved", "Pending", "Archived"], default="All", label_visibility="collapsed")
        for d in docs:
            if filt and filt != "All" and d["status"] != filt.lower():
                continue
            with st.container(border=True):
                a, b = st.columns([4, 1.5], vertical_alignment="center")
                with a:
                    st.markdown(f'''<div style="display:flex;gap:10px;align-items:center">{icon("file-text", 19, ui.BLUE)}
                    <b style="font-size:14.5px">{esc(d["title"])}</b>{doc_status_badge(d["status"])}</div>
                    <div class="rr-muted" style="font-size:12.5px;margin:3px 0 0 29px">{esc(short_auth(d["authority"]))} · {esc(DIS_NAME(d["disaster"]))} · {esc(d["region"])} ·
                    {"built-in" if d["source_type"] == "builtin" else "uploaded"} · {len(d["content"] or ""):,} chars</div>''', unsafe_allow_html=True)
                with b:
                    x, y, z = st.columns(3)
                    if d["status"] != "approved":
                        if x.button("", icon=":material/check_circle:", key=f"ap_{d['id']}", help="Approve (use in AI answers)"):
                            db.change(db.documents, d["id"], status="approved"); st.rerun()
                    elif x.button("", icon=":material/archive:", key=f"ar_{d['id']}", help="Archive (hide from AI)"):
                        db.change(db.documents, d["id"], status="archived"); st.rerun()
                    with y.popover("", icon=":material/visibility:", help="Read document"):
                        st.markdown(f"**{d['title']}**")
                        st.markdown((d["content"] or "")[:8000])
                    if z.button("", icon=":material/delete:", key=f"del_{d['id']}", help="Delete"):
                        db.remove(db.documents, d["id"]); st.rerun()

# ====================================================================== CONTACTS
elif sec == "contacts":
    st.caption("Edit cells directly, add rows at the bottom, or select rows and press Delete. Leave Province empty for national numbers. Then press Save.")
    rows = db.fetch(db.contacts, order_by=db.contacts.c.id)
    df = pd.DataFrame(rows, columns=["name", "number", "category", "province", "description", "verified", "verified_on"])
    df["verified"] = df["verified"].fillna(0).astype(bool)
    ed = st.data_editor(df, num_rows="dynamic", use_container_width=True, hide_index=True, key="ed_contacts", height=460,
                        column_config={"name": "Name", "number": "Number", "description": "Description",
                                       "category": st.column_config.SelectboxColumn("Category", options=["Rescue", "Medical", "Police", "Authority", "Utility", "Welfare"]),
                                       "province": st.column_config.SelectboxColumn("Province", options=[""] + list(seed_data.PROVINCES)),
                                       "verified": st.column_config.CheckboxColumn("Verified"), "verified_on": "Verified on"})
    if st.button("Save contacts", type="primary", icon=":material/save:"):
        clean = []
        for r in ed.fillna("").to_dict("records"):
            if str(r["name"]).strip() and str(r["number"]).strip():
                r["verified"] = 1 if r["verified"] else 0
                clean.append(r)
        db.replace_all(db.contacts, clean)
        st.success(f"Saved {len(clean)} contacts.")

# ====================================================================== FAQS
elif sec == "faqs":
    left, right = st.columns([1, 2], gap="large")
    with left:
        st.markdown('<div class="rr-h" style="font-size:18px;margin-bottom:8px">Add a FAQ</div>', unsafe_allow_html=True)
        with st.form("faq_add", clear_on_submit=True):
            q = st.text_area("Question", value=S.pop("faq_prefill", ""), height=80)
            a = st.text_area("Answer", height=140, placeholder="Write the answer from an official source")
            cat = st.selectbox("Category", ["General", "Floods", "Heat", "Earthquake", "Smog", "Storms", "Winter"])
            src = st.text_input("Source", placeholder="e.g. NDMA Flood Guidelines")
            if st.form_submit_button("Add FAQ", use_container_width=True):
                if q.strip() and a.strip():
                    db.add(db.faqs, question=q.strip(), answer=a.strip(), category=cat, source=src)
                    st.success("FAQ added.")
                else:
                    st.error("Question and answer are required.")
    with right:
        st.markdown('<div class="rr-h" style="font-size:18px;margin-bottom:8px">All FAQs</div>', unsafe_allow_html=True)
        rows = db.fetch(db.faqs, order_by=db.faqs.c.id)
        df = pd.DataFrame(rows, columns=["question", "answer", "category", "source"])
        ed = st.data_editor(df, num_rows="dynamic", use_container_width=True, hide_index=True, key="ed_faqs", height=460,
                            column_config={"question": "Question", "answer": st.column_config.TextColumn("Answer", width="large"),
                                           "category": "Category", "source": "Source"})
        if st.button("Save FAQs", type="primary", icon=":material/save:"):
            clean = [r for r in ed.fillna("").to_dict("records") if str(r["question"]).strip() and str(r["answer"]).strip()]
            db.replace_all(db.faqs, clean)
            st.success(f"Saved {len(clean)} FAQs.")

# ====================================================================== DISASTERS
elif sec == "disasters":
    docs = db.fetch(db.documents, db.documents.c.status == "approved")
    counts = collections.Counter(d["disaster"] for d in docs)
    cols = st.columns(3)
    for i, d in enumerate(seed_data.DISASTERS):
        with cols[i % 3]:
            st.markdown(f'''<div class="rr-card" style="padding:16px;margin-bottom:12px;min-height:150px">
            <div style="display:flex;gap:12px;align-items:center"><div class="rr-ico" style="width:44px;height:44px;background:#FFEDD5">{icon(d["icon"], 23, ORANGE)}</div>
            <div><div class="rr-h" style="font-size:16px">{esc(d["name"])} <span style="font-family:'Noto Sans Arabic',sans-serif;font-size:13px;color:{SLATE};font-weight:400">{d["ur"]}</span></div>
            <div class="rr-muted" style="font-size:12.5px">{esc(d["season"])}</div></div></div>
            <div style="font-size:13px;margin-top:10px">{esc(d["desc"])}</div>
            <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">{badge("info", f"{counts.get(d['key'], 0)} document(s)")}
            {badge("safe", f"{len(d['checklist'])} checklist items")}</div>
            <div class="rr-muted" style="font-size:12px;margin-top:8px;display:flex;gap:4px;align-items:center">{icon("map-pin", 12, SLATE)}{esc(d["areas"])}</div></div>''',
                        unsafe_allow_html=True)
    st.caption("Disaster names, areas and checklists are defined in reliefready/seed_data.py. Add documents for a disaster in Documents.")

# ====================================================================== ALERTS
elif sec == "alerts":
    a, b = st.columns([1, 2], gap="large")
    with a:
        st.markdown('<div class="rr-h" style="font-size:18px;margin-bottom:8px">Publish an alert</div>', unsafe_allow_html=True)
        with st.form("alert", clear_on_submit=True):
            level = st.selectbox("Level", ["critical", "high", "moderate", "info", "safe"],
                                 format_func=lambda x: {"critical": "Critical emergency", "high": "High risk", "moderate": "Moderate risk",
                                                        "info": "General information", "safe": "Safe / all clear"}[x])
            title = st.text_input("Title", placeholder="e.g. Heavy rainfall expected tonight")
            place = st.text_input("Place", placeholder="e.g. Lahore")
            prov = st.selectbox("Province (empty = national)", [""] + list(seed_data.PROVINCES))
            source = st.text_input("Official source", placeholder="e.g. PMD, NDMA, PDMA Punjab")
            if st.form_submit_button("Publish", use_container_width=True):
                if title and source:
                    db.add(db.alerts, level=level, title=title, place=place, province=prov, source=source,
                           is_demo=0, active=1, created_at=dt.datetime.utcnow())
                    st.success("Alert published. App users see it on the Home and Alerts screens.")
                else:
                    st.error("Title and official source are required.")
    with b:
        alerts = db.fetch(db.alerts, order_by=db.alerts.c.created_at.desc())
        st.markdown(f'<div class="rr-h" style="font-size:18px;margin-bottom:8px">Published alerts ({len(alerts)})</div>', unsafe_allow_html=True)
        if not alerts:
            st.markdown('<div class="rr-card rr-muted" style="padding:18px;font-size:14px">No alerts yet. Publish only official advisories from NDMA, PDMA or PMD.</div>',
                        unsafe_allow_html=True)
        for r in alerts:
            c = ui.STATUS.get(r["level"], ui.STATUS["info"])[0]
            with st.container(border=True):
                x, y = st.columns([6, 1.2], vertical_alignment="center")
                x.markdown(f'''<div style="border-left:4px solid {c};padding-left:12px">{badge(r["level"])} {"" if r["active"] else "<i class='rr-muted'>(hidden)</i>"}
                <div style="font-weight:600;font-size:14.5px;margin-top:4px">{esc(r["title"])}</div>
                <div class="rr-muted" style="font-size:12.5px">{esc(r["place"])} · {esc(r["province"] or "National")} · {esc(r["source"])} · {ui.time_ago(r["created_at"])}</div></div>''',
                           unsafe_allow_html=True)
                p, q = y.columns(2)
                if p.button("", icon=":material/visibility_off:" if r["active"] else ":material/visibility:", key=f"tog_{r['id']}", help="Hide / show"):
                    db.change(db.alerts, r["id"], active=0 if r["active"] else 1); st.rerun()
                if q.button("", icon=":material/delete:", key=f"dela_{r['id']}", help="Delete"):
                    db.remove(db.alerts, r["id"]); st.rerun()

# ====================================================================== ANALYTICS
elif sec == "analytics":
    if not qs_all:
        st.info("No questions yet. Ask a few questions in the app and come back.")
    else:
        df = pd.DataFrame(qs_all)
        df["day"] = pd.to_datetime(df["created_at"]).dt.date
        k = st.columns(4)
        k[0].markdown(stat_card("message-circle", "Total questions", f"{len(df):,}", ORANGE, "all time", SLATE), unsafe_allow_html=True)
        k[1].markdown(stat_card("globe", "Asked in Urdu", f"{round(100 * (df['language'] == 'ur').mean())}%", ui.BLUE, "of all questions", SLATE), unsafe_allow_html=True)
        k[2].markdown(stat_card("circle-check-big", "Answered", f"{round(100 * df['answered'].mean())}%", ui.GREEN, "from official sources", SLATE), unsafe_allow_html=True)
        rated = df["rating"].dropna()
        k[3].markdown(stat_card("badge-check", "Ratings", f"{len(rated)}", ui.AMBER, f"{round(100 * rated.mean()) if len(rated) else 0}% helpful", SLATE), unsafe_allow_html=True)
        st.write("")
        g1, g2 = st.columns(2, gap="medium")
        with g1:
            st.markdown('<div class="rr-h" style="font-size:17px">Questions per day</div>', unsafe_allow_html=True)
            st.bar_chart(df.groupby("day").size().rename("Questions"), color=ORANGE, height=260)
        with g2:
            st.markdown('<div class="rr-h" style="font-size:17px">Questions by disaster</div>', unsafe_allow_html=True)
            top = collections.Counter(DIS_NAME(rag.detect_disaster(q) or "general") for q in df["question"])
            st.bar_chart(pd.Series(dict(top.most_common(8)), name="Questions"), color=NAVY, height=260, horizontal=True)
        st.markdown('<div class="rr-h" style="font-size:17px;margin-top:8px">All questions</div>', unsafe_allow_html=True)
        view = pd.DataFrame([{"Time": q["created_at"], "Question": q["question"], "Language": "Urdu" if q["language"] == "ur" else "English",
                              "Answered": "Yes" if q["answered"] else "No", "Rating": {1: "👍", 0: "👎"}.get(q["rating"], ""),
                              "Sources": ", ".join(json.loads(q["sources"] or "[]"))} for q in qs_all])
        st.dataframe(view, use_container_width=True, hide_index=True, height=380)
        st.download_button("Download CSV", view.to_csv(index=False).encode("utf-8"), "reliefready_questions.csv", icon=":material/download:")

# ====================================================================== AI SETTINGS
elif sec == "ai":
    cfg = llm.config()
    saved = llm.load_settings()
    st.markdown(f'''<div class="rr-card" style="padding:18px 20px;display:flex;gap:14px;align-items:center;border-left:5px solid {ui.GREEN if cfg else ui.AMBER}">
    <div class="rr-ico" style="width:46px;height:46px;background:{'#DCFCE7' if cfg else '#FEF3C7'}">{icon("sparkles" if cfg else "info", 24, ui.GREEN if cfg else ui.AMBER)}</div>
    <div><div class="rr-h" style="font-size:17px">{"AI mode is ON" if cfg else "Offline mode (no AI key)"}</div>
    <div class="rr-muted" style="font-size:13.5px">{f"Connected to {cfg['provider'].title()} · model {esc(cfg['model'])}. Answers are written by the AI from your approved documents, with full Urdu replies and smart follow-up questions." if cfg else "The assistant still works: it finds the right official guidance and shows its steps with sources. Add a free API key below for natural answers and Urdu replies."}</div></div></div>''',
                unsafe_allow_html=True)
    st.write("")
    left, right = st.columns([1.2, 1], gap="large")
    with left:
        st.markdown('<div class="rr-h" style="font-size:18px;margin-bottom:8px">Connect an AI model</div>', unsafe_allow_html=True)
        provs = list(llm.PROVIDERS)
        prov = st.radio("Provider", provs, horizontal=True, index=provs.index(saved.get("provider", "gemini")) if saved.get("provider") in provs else 0,
                        format_func=lambda p: {"gemini": "Google Gemini", "groq": "Groq", "openai": "OpenAI"}[p])
        key = st.text_input("API key", type="password", value=saved.get("key", "") if saved.get("provider") == prov else "",
                            placeholder="Paste your API key here")
        model = st.text_input("Model (optional)", value=saved.get("model", ""), placeholder=f"Default: {llm.PROVIDERS[prov][1][0]}")
        b1, b2, b3 = st.columns(3)
        if b1.button("Test connection", icon=":material/wifi_tethering:", use_container_width=True):
            if not key:
                st.error("Paste an API key first.")
            else:
                with st.spinner("Contacting the AI service..."):
                    try:
                        m, reply = llm.test_connection(prov, key.strip(), model.strip())
                        st.success(f"Connected. Model {m} replied: \"{reply[:40]}\"")
                    except Exception as e:
                        st.error(f"Connection failed: {str(e)[:300]}")
        if b2.button("Save", type="primary", icon=":material/save:", use_container_width=True):
            if key:
                llm.save_settings(prov, key.strip(), model.strip())
                st.success("Saved. AI mode is now on for everyone using this app.")
                st.rerun()
            else:
                st.error("Paste an API key first.")
        if saved and b3.button("Remove key", icon=":material/delete:", use_container_width=True):
            llm.clear_settings()
            st.rerun()
    with right:
        st.markdown(f'''<div class="rr-card" style="padding:18px 20px">
        <div class="rr-h" style="font-size:16px;margin-bottom:8px">Get a free API key</div>
        <div style="font-size:14px;line-height:1.7">
        1. <b>Google Gemini</b>: <a href="{llm.KEY_LINKS['gemini']}" target="_blank">aistudio.google.com/apikey</a><br>
        2. <b>Groq</b>: <a href="{llm.KEY_LINKS['groq']}" target="_blank">console.groq.com/keys</a><br>
        3. <b>OpenAI</b> (paid): <a href="{llm.KEY_LINKS['openai']}" target="_blank">platform.openai.com/api-keys</a></div>
        <div class="rr-muted" style="font-size:12.5px;margin-top:12px">The key is saved on this computer in <code>.streamlit/ai_settings.json</code>, which is never uploaded to GitHub.
        On Streamlit Cloud, add <code>LLM_PROVIDER</code> and <code>LLM_API_KEY</code> under App settings → Secrets instead.</div></div>''',
                    unsafe_allow_html=True)

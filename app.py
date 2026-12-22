import subprocess
import sys
import pandas as pd
import streamlit as st

from config import load_config, env_exists, BASE_DIR
from db import init_db, list_internships, upsert_internship, update_status, get_applied_today_count, get_recent_logs
from matcher import score_internship, draft_cover_note
from adapters.internshala import InternshalaAdapter
from adapters.linkedin import LinkedInAdapter
from apply_worker import run_apply_queue

st.set_page_config(page_title="Internship Assistant", page_icon="💼", layout="wide")
init_db()
cfg = load_config()

st.title("💼 Personal Internship Assistant")
st.caption("Local human-in-the-loop workflow: discover daily, approve interactively, apply safely.")

if not env_exists():
    st.info("Running with defaults from `profile.template.txt`. Run `setup.bat` once (or rename it to `.env`) to customize locally.")

tab_review, tab_queue, tab_tracker, tab_setup = st.tabs(
    ["📋 Daily Shortlist", "🚀 Apply Queue", "📊 Application Tracker", "⚙️ Profile & Setup"]
)

with tab_review:
    col_a, col_b, col_c, col_d = st.columns([2, 2, 2, 2])
    with col_a:
        if st.button("Scan Internshala", use_container_width=True):
            with st.spinner("Scanning Internshala..."):
                try:
                    found = InternshalaAdapter().discover(cfg)
                    added = 0
                    for item in found:
                        item["match_score"] = score_internship(item, cfg)
                        item["cover_note"] = draft_cover_note(item, cfg)
                        if upsert_internship(item):
                            added += 1
                    st.success(f"Found {len(found)} listings, added {added} new.")
                except Exception as exc:
                    st.error(f"Scan failed: {exc}")
    with col_b:
        if st.button("Scan LinkedIn", use_container_width=True):
            with st.spinner("Scanning LinkedIn..."):
                try:
                    found = LinkedInAdapter().discover(cfg)
                    added = 0
                    for item in found:
                        item["match_score"] = score_internship(item, cfg)
                        item["cover_note"] = draft_cover_note(item, cfg)
                        if upsert_internship(item):
                            added += 1
                    st.success(f"Found {len(found)} listings, added {added} new.")
                except Exception as exc:
                    st.error(f"Scan failed: {exc}")
    with col_c:
        if st.button("Load Sample Demo Data", use_container_width=True):
            samples = [
                {
                    "source": "internshala",
                    "title": "Python & Data Science Intern",
                    "company": "Demo Analytics Pvt Ltd",
                    "location": "Work From Home",
                    "stipend": "₹12,000 /month",
                    "duration": "3 months",
                    "url": "demo://internship/python-data-1",
                    "summary": "Build Python scripts, SQL reports, Pandas pipelines, and Matplotlib visuals.",
                },
                {
                    "source": "linkedin",
                    "title": "Generative AI / Flask Intern",
                    "company": "Demo Tech Labs",
                    "location": "Noida, India",
                    "stipend": "₹20,000 /month",
                    "duration": "6 months",
                    "url": "demo://internship/ai-flask-2",
                    "summary": "Develop Flask webhooks, integrate Gemini API, and manage MySQL databases.",
                },
            ]
            added = 0
            for item in samples:
                item["match_score"] = score_internship(item, cfg)
                item["cover_note"] = draft_cover_note(item, cfg)
                if upsert_internship(item):
                    added += 1
            st.info(f"Loaded {added} sample internships for testing.")
    with col_d:
        min_score = st.slider("Min Match Score", 0, 100, 0)

    pending = [x for x in list_internships(statuses=["pending"]) if x["match_score"] >= min_score]
    st.subheader(f"Pending Approval ({len(pending)})")

    if not pending:
        st.info("No pending internships right now. Click a Scan button or Load Sample Demo Data.")
    for item in pending:
        with st.container(border=True):
            top_l, top_r = st.columns([4, 1])
            with top_l:
                st.markdown(f"**{item['title']}** — {item['company']} (`{item['source']}`)")
                if item["url"].startswith("demo://"):
                    st.caption(f"📍 {item['location'] or 'N/A'}  |  💰 {item['stipend'] or 'N/A'}  |  *(Demo listing)*")
                else:
                    st.caption(f"📍 {item['location'] or 'N/A'}  |  💰 {item['stipend'] or 'N/A'}  |  🔗 [Open Posting]({item['url']})")
            with top_r:
                st.metric("Match", f"{item['match_score']}%")
            note = st.text_area(
                "Cover Note Draft",
                value=item["cover_note"],
                key=f"note_{item['id']}",
                height=90,
            )
            btn_approve, btn_skip, _ = st.columns([1, 1, 4])
            with btn_approve:
                if st.button("✅ Approve", key=f"approve_{item['id']}", use_container_width=True):
                    update_status(item["id"], "approved", cover_note=note)
                    st.rerun()
            with btn_skip:
                if st.button("⏭️ Skip", key=f"skip_{item['id']}", use_container_width=True):
                    update_status(item["id"], "skipped")
                    st.rerun()

with tab_queue:
    approved = list_internships(statuses=["approved"])
    applied_today = get_applied_today_count()
    c1, c2 = st.columns(2)
    c1.metric("Approved & Waiting", len(approved))
    c2.metric("Applied Today / Cap", f"{applied_today} / {cfg.max_daily_applications}")

    dry_run = st.checkbox("Dry Run (test queue without opening live application pages)", value=True)
    if st.button("Run Apply Worker", disabled=(len(approved) == 0), type="primary"):
        log_box = st.empty()
        messages = []
        def _cb(msg: str) -> None:
            messages.append(msg)
            log_box.code("\n".join(messages))
        stats = run_apply_queue(cfg, dry_run=dry_run, progress_cb=_cb)
        st.success(f"Done — Applied: {stats['applied']}, Needs Manual Review: {stats['needs_manual']}, Failed: {stats['failed']}")
        st.rerun()

    if approved:
        st.dataframe(
            pd.DataFrame(approved)[["id", "source", "title", "company", "location", "match_score", "url"]],
            use_container_width=True,
            hide_index=True,
        )

with tab_tracker:
    all_rows = list_internships()
    if all_rows:
        df = pd.DataFrame(all_rows)
        st.dataframe(
            df[["id", "source", "title", "company", "status", "match_score", "stipend", "applied_at", "notes"]],
            use_container_width=True,
            hide_index=True,
        )
        csv = df.to_csv(index=False).encode("utf-8")
        st.download_button("Download Tracker CSV", csv, "internship_tracker.csv", "text/csv")
    else:
        st.info("No records tracked yet.")

    st.subheader("Recent Activity Log")
    logs = get_recent_logs(20)
    if logs:
        st.dataframe(pd.DataFrame(logs), use_container_width=True, hide_index=True)

with tab_setup:
    st.subheader("Configuration Status")
    resume_file = BASE_DIR / cfg.resume_path
    st.write(f"- **Name:** {cfg.full_name or '*(not set)*'}")
    st.write(f"- **College / Degree:** {cfg.college} — {cfg.degree}")
    st.write(f"- **SGPA:** {cfg.sgpa or '*(not set)*'}  |  **Expected Graduation:** {cfg.graduation_year or '*(update in .env)*'}")
    st.write(f"- **Target roles:** {', '.join(cfg.target_roles) or '*(not set)*'}")
    st.write(f"- **Resume file (`{cfg.resume_path}`):** {'Found ✅' if resume_file.exists() else 'Missing ⚠️ (drop your PDF here)'}")
    st.write(f"- **`.env` file present:** {'Yes ✅' if env_exists() else 'No (run setup.bat to create from profile.template.txt)'}")

    st.divider()
    st.subheader("One-Time Browser Login (Recommended)")
    st.write("Click below to open a visible Chromium window backed by `browser_profile/`. Log in once to LinkedIn and Internshala, then press Enter in the terminal to save your session locally.")
    if st.button("Launch Login Browser"):
        subprocess.Popen(
            [sys.executable, "-c", "from apply_worker import open_login_browser; open_login_browser()"],
            cwd=str(BASE_DIR),
        )
        st.info("Login browser launching in a new window.")

"""Streamlit enterprise HR portal — all business data stays behind FastAPI."""

from __future__ import annotations

import html
from typing import Any

import streamlit as st

from hr_assistant.frontend.client import api_get, api_post
from hr_assistant.frontend.navigation import (
    can_view_page,
    format_display_value,
    nav_for_role,
    pretty_label,
)


_NAVY_THEME_CSS = """
<style>
:root {
  --deccan-navy: #0f1d3a;
  --deccan-navy-mid: #162a52;
  --deccan-blue: #1d4ed8;
  --deccan-blue-hover: #1e40af;
  --deccan-blue-soft: #eff6ff;
  --deccan-slate: #475569;
  --deccan-border: #dbe3ef;
  --deccan-bg: #f4f7fb;
  --deccan-card: #ffffff;
}
html, body, [class*="css"], [data-testid="stAppViewContainer"] {
  font-family: Inter, "Segoe UI", system-ui, -apple-system, sans-serif;
  color: #0f172a;
}
.stApp { background: var(--deccan-bg); }
[data-testid="stHeader"] { background: rgba(244, 247, 251, 0.9); }
[data-testid="stMainBlockContainer"] { max-width: 1420px; padding-top: 1.8rem; padding-bottom: 3rem; }
[data-testid="stSidebar"] {
  background: linear-gradient(180deg, #0f1d3a 0%, #162a52 100%);
  border-right: 1px solid #243b6b;
}
[data-testid="stSidebar"] [data-testid="stMarkdownContainer"] p,
[data-testid="stSidebar"] label,
[data-testid="stSidebar"] [data-testid="stCaptionContainer"] {
  color: #cbd5e1;
}
[data-testid="stSidebar"] [role="radio"] { border-radius: 0.65rem; padding: 0.35rem 0.5rem; }
[data-testid="stSidebar"] [role="radio"][aria-checked="true"] {
  background: #1e3a6e;
  box-shadow: inset 3px 0 0 #60a5fa;
}
[data-testid="stSidebar"] [role="radio"][aria-checked="true"] p { color: #ffffff !important; font-weight: 700; }
.deccan-brand { display: flex; align-items: center; gap: 0.75rem; padding: 0.25rem 0.25rem 1.25rem; }
.deccan-badge {
  width: 2.5rem; height: 2.5rem; border-radius: 0.75rem; display: grid; place-items: center;
  background: linear-gradient(135deg, #3b82f6, #1d4ed8); color: #ffffff; font-weight: 800;
}
.deccan-title { color: #ffffff; font-weight: 700; font-size: 1rem; }
.deccan-sub { color: #93c5fd; font-size: 0.74rem; }
.eyebrow { text-transform: uppercase; letter-spacing: 0.1em; font-size: 0.7rem; font-weight: 700; color: var(--deccan-blue); }
.hero-banner {
  background: linear-gradient(120deg, #0f1d3a 0%, #1b3a73 60%, #2563eb 100%);
  color: #ffffff; border-radius: 1rem; padding: 1.75rem 2rem; margin-bottom: 1.25rem;
}
.hero-banner .eyebrow { color: #bfdbfe; }
.hero-banner h1 { color: #ffffff; margin: 0.25rem 0 0.5rem; font-size: clamp(1.6rem, 2.8vw, 2.3rem); }
.hero-banner p { color: #dbeafe; margin: 0; max-width: 56rem; }
.role-pill {
  display: inline-block; margin-top: 0.85rem; padding: 0.25rem 0.75rem; border-radius: 999px;
  background: rgba(255, 255, 255, 0.16); border: 1px solid rgba(255, 255, 255, 0.25);
  color: #ffffff; font-size: 0.75rem; font-weight: 700;
}
.page-header { margin-bottom: 1.2rem; }
.page-header h1 { color: var(--deccan-navy); margin: 0.2rem 0 0.3rem; font-size: 1.9rem; }
.page-header p { color: var(--deccan-slate); margin: 0; }
.identity-box {
  padding: 0.85rem; border-radius: 0.75rem; background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(147, 197, 253, 0.25); margin-bottom: 0.65rem;
}
.identity-box .name { color: #ffffff; font-weight: 700; }
.identity-box .meta { color: #bfdbfe; font-size: 0.78rem; margin-top: 0.15rem; }
.payslip-hero {
  background: linear-gradient(120deg, #0f1d3a, #1d4ed8); color: #ffffff;
  border-radius: 0.9rem; padding: 1.25rem 1.5rem; margin-bottom: 1rem;
}
.payslip-hero .val { font-size: 2rem; font-weight: 800; }
@media (max-width: 760px) {
  [data-testid="stMainBlockContainer"] { padding: 1rem 0.85rem 2rem; }
  .hero-banner { padding: 1.25rem; }
}
</style>
"""


def _clear_session() -> None:
    for key in (
        "token",
        "user",
        "messages",
        "selected_page",
        "pending_question",
        "profile_cache",
        "handbook_status_cache",
    ):
        st.session_state.pop(key, None)


def _handle_api_failure(error: str | None, status_code: int) -> None:
    if status_code == 401:
        _clear_session()
        st.warning(error or "Your session expired. Please sign in again.")
        st.rerun()
    elif error:
        st.error(error)


def _navigate(page: str) -> None:
    st.session_state.selected_page = page


def _page_header(title: str, subtitle: str) -> None:
    st.markdown(
        f'<div class="page-header"><div class="eyebrow">Deccan Financial Services · HR Portal</div>'
        f"<h1>{html.escape(title)}</h1><p>{html.escape(subtitle)}</p></div>",
        unsafe_allow_html=True,
    )


def _render_login() -> None:
    st.markdown(
        '<div class="hero-banner">'
        '<div class="eyebrow">Enterprise HR Assistant · CrewAI Edition</div>'
        "<h1>Deccan Financial Services People Portal</h1>"
        "<p>Sign in with a server-mapped persona to access authorized HR records, handbook guidance, and CrewAI assistance.</p>"
        "</div>",
        unsafe_allow_html=True,
    )

    left, right = st.columns([1.2, 0.8], gap="large")
    with left:
        st.subheader("Sign in to your workspace")
        st.warning("Development demo authentication is active. Roles and permissions are resolved strictly by the backend.")

        health, health_err, _ = api_get("/health")
        if health is not None:
            st.success(f"Backend connected ({health.get('service', 'api')} v{health.get('version', '')})")
        else:
            st.error(health_err or "Backend is unavailable.")

        personas_payload, err, _ = api_get("/auth/demo/personas")
        if err:
            st.info(err)
            return

        personas = (personas_payload or {}).get("personas", [])
        if not personas:
            st.info("No active demo identities were returned by the API.")
            return

        labels = {
            f"{item['username']}  ·  {item['role']}": item["username"]
            for item in personas
        }
        chosen = st.selectbox("Select demo identity", list(labels.keys()), key="login_persona_select")
        if st.button("Sign in securely", type="primary", use_container_width=True):
            data, login_err, _ = api_post("/auth/demo", {"username": labels[chosen]})
            if login_err or not data:
                st.error(login_err or "Sign-in failed.")
                return
            st.session_state.token = data["token"]
            st.session_state.user = data["user"]
            st.session_state.messages = []
            st.session_state.selected_page = "Dashboard"
            st.rerun()

    with right:
        with st.container(border=True):
            st.markdown("#### Security & Governance")
            st.markdown(
                "- **Server-side identity:** Roles are never accepted from chat messages or client state.\n"
                "- **Authorization preflight:** Denied queries stop before CrewAI or database execution.\n"
                "- **Tier-filtered RAG:** Handbook retrieval filters `ALL`, `MGR`, and `HR` tiers in ChromaDB."
            )


def _render_sidebar(user: dict[str, Any]) -> str:
    role = str(user.get("role", ""))
    st.sidebar.markdown(
        '<div class="deccan-brand"><div class="deccan-badge">D</div>'
        '<div><div class="deccan-title">Deccan Enterprise</div>'
        '<div class="deccan-sub">CrewAI HR Portal</div></div></div>',
        unsafe_allow_html=True,
    )
    nav = nav_for_role(role)
    page_names = [name for name, _ in nav]
    if st.session_state.get("selected_page") not in page_names:
        st.session_state.selected_page = "Dashboard"
    labels = {name: f"{icon}  {name}" for name, icon in nav}
    selected = st.sidebar.radio(
        "Navigation",
        page_names,
        format_func=lambda item: labels[item],
        label_visibility="collapsed",
        key="selected_page",
    )
    st.sidebar.divider()
    username = html.escape(str(user.get("username", "")))
    emp_id = html.escape(str(user.get("employee_id", "")))
    safe_role = html.escape(role.replace("_", " "))
    st.sidebar.markdown(
        f'<div class="identity-box"><div class="name">{username}</div>'
        f'<div class="meta">{emp_id} · {safe_role}</div></div>',
        unsafe_allow_html=True,
    )
    st.sidebar.button("Sign out", use_container_width=True, on_click=_clear_session)
    return selected


def _render_handbook_status_banner(token: str) -> dict[str, Any] | None:
    status_data, err, code = api_get("/handbook/status", token=token)
    if err:
        _handle_api_failure(err, code)
        return None
    if status_data:
        if status_data.get("indexed"):
            st.success(
                f"Handbook index ready · Collection `{status_data.get('active_collection')}` "
                f"({status_data.get('chunk_count', 0)} chunks)"
            )
        else:
            st.warning(
                "Handbook vector index is not built yet (`OPENAI_API_KEY` / ChromaDB ingestion pending). "
                "Catalog browsing remains available; semantic search is disabled until ingested via CLI."
            )
    return status_data


def _render_dashboard(user: dict[str, Any], token: str) -> None:
    role = str(user.get("role", ""))
    display_name = html.escape(str(user.get("username", "User")).split(".")[0].title())
    st.markdown(
        f'<div class="hero-banner">'
        f'<div class="eyebrow">Authenticated Workspace</div>'
        f"<h1>Welcome back, {display_name}</h1>"
        f"<p>Access your permitted HR services, policy handbook, and CrewAI multi-agent HR assistant.</p>"
        f'<div class="role-pill">{html.escape(role.replace("_", " "))} · {html.escape(str(user.get("access_tier", "")))} Tier</div>'
        f"</div>",
        unsafe_allow_html=True,
    )
    _render_handbook_status_banner(token)

    cards: list[tuple[str, str, str]] = [
        ("AI HR Assistant", "Ask policy or authorized HR data questions with citation validation.", "AI HR Assistant"),
        ("My Profile", "View your server-authorized employee profile fields.", "My Profile"),
        ("HR Handbook", "Browse authorized chapters or search policy sections.", "HR Handbook"),
        ("My Leave", "Review your leave balances and permitted history.", "My Leave"),
        ("My Payslip", "View your own latest payslip details.", "My Payslip"),
        ("Employee Directory", "Search safe public employee directory fields.", "Employee Directory"),
    ]
    if role == "MANAGER":
        cards.append(("Team Reports", "Review direct-report leave, training, and team directory.", "Team Reports"))
    elif role == "HR_ADMIN":
        cards.append(("HR Operations", "View authorized org-wide training compliance and ratings.", "HR Operations"))

    cols = st.columns(2, gap="medium")
    for idx, (title, desc, target_page) in enumerate(cards):
        with cols[idx % 2]:
            with st.container(border=True):
                st.markdown(f"#### {title}")
                st.caption(desc)
                st.button("Open", key=f"dash_open_{idx}", use_container_width=True, on_click=_navigate, args=(target_page,))


def _render_sources(sources: list[dict[str, Any]]) -> None:
    if not sources:
        return
    st.markdown("**Verified Sources & Citations**")
    for idx, src in enumerate(sources, start=1):
        if src.get("kind") == "handbook" or "policy_id" in src:
            label = (
                f"{src.get('document_title', 'Employee Handbook')} v{src.get('document_version', '7.0')} · "
                f"Ch {src.get('chapter_number', '?')} {src.get('chapter_title', '')} · "
                f"{src.get('policy_id', '')} · PDF p. {src.get('page_number', '?')}"
            )
            with st.expander(label, expanded=False):
                if src.get("printed_page_number"):
                    st.caption(f"Printed page: {src['printed_page_number']} · Access tier: {src.get('access_tier', '')}")
                if src.get("excerpt"):
                    st.write(str(src["excerpt"]))
        elif src.get("kind") == "database" or "tables" in src:
            tables = ", ".join(str(t) for t in src.get("tables", []))
            periods = ", ".join(str(p) for p in src.get("record_period", [])) or "N/A"
            with st.expander(f"Database reference {idx} · {tables}", expanded=False):
                st.caption(f"Source: {src.get('source', '')} · Scope: {src.get('scope', '')} · Period: {periods}")


def _render_assistant(user: dict[str, Any], token: str) -> None:
    _page_header("AI HR Assistant", "Multi-agent CrewAI assistant protected by server-side preflight and evidence validation.")
    _render_handbook_status_banner(token)

    role = str(user.get("role", ""))
    suggestions = {
        "EMPLOYEE": ["What is the annual leave policy?", "What is my current leave balance?", "What is my latest payslip?"],
        "MANAGER": ["Show pending leave applications for my direct reports.", "What is my current leave balance?"],
        "HR_ADMIN": ["What is the annual leave policy?", "Show HR training compliance records."],
        "PAYROLL_ADMIN": ["What is my latest payslip?", "What is the payroll policy?"],
    }.get(role, ["What is the annual leave policy?"])

    st.caption("SUGGESTED PROMPTS")
    s_cols = st.columns(len(suggestions))
    for i, prompt_text in enumerate(suggestions):
        if s_cols[i].button(prompt_text, key=f"suggest_{i}", use_container_width=True):
            st.session_state.pending_question = prompt_text

    messages = st.session_state.setdefault("messages", [])
    for msg in messages:
        with st.chat_message(msg["role"]):
            if msg["role"] == "assistant":
                if not msg.get("allowed", True):
                    st.warning(msg["content"])
                else:
                    st.markdown(msg["content"])
                _render_sources(msg.get("sources", []))
            else:
                st.markdown(msg["content"])

    typed = st.chat_input("Ask an HR policy or authorized HR data question")
    question = st.session_state.pop("pending_question", None) or typed
    if question:
        messages.append({"role": "user", "content": question})
        with st.chat_message("user"):
            st.markdown(question)
        with st.chat_message("assistant"):
            with st.spinner("Running authorization preflight and CrewAI agents…"):
                data, err, code = api_post("/chat", {"question": question}, token=token)
            if err or not data:
                _handle_api_failure(err, code)
                answer_text = err or "Unable to complete request."
                messages.append({"role": "assistant", "content": answer_text, "allowed": False, "sources": []})
            else:
                allowed = bool(data.get("allowed", False))
                answer_text = str(data.get("answer") or "No verified response available.")
                sources = data.get("sources") if isinstance(data.get("sources"), list) else []
                if allowed:
                    st.markdown(answer_text)
                else:
                    st.warning(answer_text)
                _render_sources(sources)
                messages.append({"role": "assistant", "content": answer_text, "allowed": allowed, "sources": sources})


def _render_profile(token: str) -> None:
    _page_header("My Profile", "Your profile fields returned by the server-side authorization layer.")
    profile, err, code = api_get("/profile", token=token)
    if err:
        _handle_api_failure(err, code)
        return
    if not profile:
        st.info("Profile information is unavailable.")
        return

    cols = st.columns(3, gap="medium")
    for idx, (key, value) in enumerate(profile.items()):
        with cols[idx % 3]:
            with st.container(border=True):
                st.caption(pretty_label(str(key)))
                st.markdown(f"**{html.escape(format_display_value(value))}**")


def _render_handbook(token: str) -> None:
    _page_header("HR Handbook", "Browse authorized chapters or search policy sections with verified page citations.")
    status_data = _render_handbook_status_banner(token)
    indexed = bool(status_data and status_data.get("indexed"))

    with st.container(border=True):
        st.subheader("Search or Lookup Policy")
        col1, col2, col3 = st.columns([2.2, 1.2, 0.8])
        q_text = col1.text_input("Semantic search query", placeholder="e.g., annual leave carry forward")
        pid_text = col2.text_input("Exact Policy ID", placeholder="e.g., DFS-LV-7.1")
        ch_text = col3.text_input("Chapter (opt.)", placeholder="e.g., 07")

        if st.button("Search Handbook", type="primary", disabled=not (q_text.strip() or pid_text.strip())):
            params: dict[str, Any] = {"q": q_text.strip()}
            if pid_text.strip():
                params["policy_id"] = pid_text.strip()
            if ch_text.strip():
                params["chapter"] = ch_text.strip()
            if not indexed:
                st.info("Semantic/vector retrieval is unavailable until the handbook is ingested with OpenAI embeddings.")
            else:
                res, err, code = api_get("/handbook/search", token=token, params=params)
                if err:
                    _handle_api_failure(err, code)
                else:
                    hits = (res or {}).get("results", [])
                    if not hits:
                        st.info("No authorized handbook sections matched your query.")
                    for idx, item in enumerate(hits, start=1):
                        meta = item.get("metadata", {})
                        with st.container(border=True):
                            st.caption(
                                f"Result {idx} · {meta.get('document_title', '')} v{meta.get('document_version', '')} · "
                                f"Chapter {meta.get('chapter_number', '')} ({meta.get('chapter_title', '')}) · "
                                f"{meta.get('policy_id', '')} · PDF p. {meta.get('page_number', '')} · Tier {meta.get('access_tier', '')}"
                            )
                            st.write(str(item.get("text", "")))

    catalog, err, code = api_get("/handbook/catalog", token=token)
    if err:
        _handle_api_failure(err, code)
        return
    if catalog:
        st.subheader(
            f"{catalog.get('title', 'Employee Handbook')} · v{catalog.get('version', '7.0')} "
            f"(Effective {catalog.get('effective_date', '')})"
        )
        st.caption(f"Authorized tiers for your role: {', '.join(catalog.get('authorized_tiers', []))}")
        sections = catalog.get("sections", [])
        if sections:
            st.dataframe(sections, use_container_width=True, hide_index=True)


def _render_leave(role: str, token: str) -> None:
    _page_header("My Leave", "Authenticated leave balances and permitted application history.")
    balances_payload, err, code = api_get("/leave/balances", token=token)
    if err:
        _handle_api_failure(err, code)
    else:
        balances = (balances_payload or {}).get("records", [])
        st.subheader("Leave Balances")
        if balances:
            st.dataframe(balances, use_container_width=True, hide_index=True)
        else:
            st.info("No leave balance records found.")

    st.subheader("Leave History")
    if role == "PAYROLL_ADMIN":
        st.info("Leave application history is restricted for PAYROLL_ADMIN by database access rules.")
        return
    history_payload, h_err, h_code = api_get("/leave/history", token=token)
    if h_err:
        _handle_api_failure(h_err, h_code)
    else:
        records = (history_payload or {}).get("records", [])
        if records:
            st.dataframe(records, use_container_width=True, hide_index=True)
        else:
            st.info("No leave application records found.")


def _render_payslip(token: str) -> None:
    _page_header("My Payslip", "Strictly scoped to your authenticated employee ID.")
    payload, err, code = api_get("/payslip", token=token)
    if err:
        _handle_api_failure(err, code)
        return
    record = (payload or {}).get("record")
    if not record:
        st.info("No payslip record is available for this account.")
        return

    st.markdown(
        f'<div class="payslip-hero"><div>Net Pay (Period {html.escape(str(record.get("pay_period", "")))})</div>'
        f'<div class="val">{html.escape(format_display_value(record.get("net_pay")))}</div>'
        f'<div>Status: {html.escape(str(record.get("payment_status", "")))} · '
        f'Payment Date: {html.escape(format_display_value(record.get("payment_date")))}</div></div>',
        unsafe_allow_html=True,
    )
    cols = st.columns(3, gap="medium")
    for idx, (k, v) in enumerate(record.items()):
        with cols[idx % 3]:
            with st.container(border=True):
                st.caption(pretty_label(str(k)))
                st.markdown(f"**{html.escape(format_display_value(v))}**")
    st.caption("Amounts reflect raw database values without an assumed currency symbol.")


def _render_directory(role: str, token: str) -> None:
    _page_header("Employee Directory", "Search safe public directory fields (`v_employee_directory`).")
    q = st.text_input("Search by employee name", placeholder="Enter full or partial name")
    if q.strip():
        data, err, code = api_get("/directory", token=token, params={"q": q.strip()})
        if err:
            _handle_api_failure(err, code)
        else:
            rows = (data or {}).get("records", [])
            if rows:
                st.dataframe(rows, use_container_width=True, hide_index=True)
            else:
                st.info("No matching employees found.")

    if role in {"HR_ADMIN", "MANAGER"}:
        with st.container(border=True):
            st.subheader("Authorized Employee Profile Lookup")
            emp_id = st.text_input("Employee ID (e.g., DFS1072)", key="dir_emp_lookup")
            if st.button("Lookup Profile", disabled=not emp_id.strip()):
                prof, p_err, p_code = api_get(f"/employees/{emp_id.strip().upper()}", token=token)
                if p_err:
                    _handle_api_failure(p_err, p_code)
                elif prof and prof.get("record"):
                    st.json(prof["record"])
                else:
                    st.info("Employee profile not found.")


def _render_team_reports(token: str) -> None:
    _page_header("Team Reports", "Manager-only view of authorized direct reports (payroll excluded).")
    tab1, tab2, tab3, tab4 = st.tabs(["Direct Reports", "Pending Leave", "Team Leave Balances", "Team Training"])
    with tab1:
        res, err, code = api_get("/manager/direct-reports", token=token)
        if err:
            _handle_api_failure(err, code)
        else:
            st.dataframe((res or {}).get("records", []), use_container_width=True, hide_index=True)
    with tab2:
        res, err, code = api_get("/manager/pending-leave", token=token)
        if err:
            _handle_api_failure(err, code)
        else:
            st.dataframe((res or {}).get("records", []), use_container_width=True, hide_index=True)
    with tab3:
        res, err, code = api_get("/manager/leave-balances", token=token)
        if err:
            _handle_api_failure(err, code)
        else:
            st.dataframe((res or {}).get("records", []), use_container_width=True, hide_index=True)
    with tab4:
        res, err, code = api_get("/manager/training", token=token)
        if err:
            _handle_api_failure(err, code)
        else:
            st.dataframe((res or {}).get("records", []), use_container_width=True, hide_index=True)


def _render_hr_operations(token: str) -> None:
    _page_header("HR Operations", "HR Admin authorized read-only training and performance records.")
    tab1, tab2 = st.tabs(["Training Compliance", "Performance Ratings"])
    with tab1:
        res, err, code = api_get("/hr-admin/training", token=token)
        if err:
            _handle_api_failure(err, code)
        else:
            st.dataframe((res or {}).get("records", []), use_container_width=True, hide_index=True)
    with tab2:
        res, err, code = api_get("/hr-admin/performance", token=token)
        if err:
            _handle_api_failure(err, code)
        else:
            st.dataframe((res or {}).get("records", []), use_container_width=True, hide_index=True)


def main() -> None:
    st.set_page_config(
        page_title="Deccan Enterprise HR — CrewAI",
        page_icon="🏢",
        layout="wide",
        initial_sidebar_state="expanded",
    )
    st.markdown(_NAVY_THEME_CSS, unsafe_allow_html=True)

    if "token" not in st.session_state or "user" not in st.session_state:
        _render_login()
        return

    user = st.session_state["user"]
    token = st.session_state["token"]
    role = str(user.get("role", ""))

    page = _render_sidebar(user)
    if not can_view_page(role, page):
        st.error("Access denied for this workspace page.")
        return

    if page == "Dashboard":
        _render_dashboard(user, token)
    elif page == "AI HR Assistant":
        _render_assistant(user, token)
    elif page == "My Profile":
        _render_profile(token)
    elif page == "HR Handbook":
        _render_handbook(token)
    elif page == "My Leave":
        _render_leave(role, token)
    elif page == "My Payslip":
        _render_payslip(token)
    elif page == "Employee Directory":
        _render_directory(role, token)
    elif page == "Team Reports" and role == "MANAGER":
        _render_team_reports(token)
    elif page == "HR Operations" and role == "HR_ADMIN":
        _render_hr_operations(token)


if __name__ == "__main__":
    main()

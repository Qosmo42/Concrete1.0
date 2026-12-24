"""Permanent, explicitly shared Notion sources, and the read-only review of one project inside them.

The owner shares ONE Projects source and ONE Tasks source with the Deciplain connection, once, and registers
them here with an owner-signed record. Notion gives new rows the access of the source they are in, so later
projects and tasks need no further connection. Nothing is registered by default, and pilot or test sources
are refused.

A project page written elsewhere (for example by another AI) can be used when Deciplain can already read it:
it is reviewed in place, and only after the owner approves does Deciplain add a row for it to the Projects
source, linking back to the original. A page Deciplain cannot read is reported with the exact one-time step
the owner needs to take. Nothing here widens access.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import hashlib
import json
import os
from pathlib import Path
import re
from typing import Any, Dict, List, Optional, Sequence, Tuple

from integration.live_project_auth import compute_workspace_contract_sha256
from integration.notion_integration import (
    MAX_PROJECT_TASKS,
    NotionApiClient,
    NotionApiError,
    NotionBinding,
    NotionStateStore,
    TEST_RECORD_MARKER,
    _plain,
    fetch_page_body_text,
    normalize_notion_id,
    page_parent_data_source,
    page_relation_ids,
    page_select,
    page_title,
)
from integration.project_approval import (
    ProjectApproval,
    ProjectApprovalError,
    ProjectApprovalStore,
    brief_task_identity,
    build_envelope,
    plan_execution_permission,
    canonical_sha256,
    detect_reserved_actions,
)
from integration.project_store import ProjectStateStore, utc_now_iso
from integration.project_verifier import ProjectVerificationContract
from integration.work_backlog import MAX_TITLE_CHARS, WorkBacklog, compute_work_item_content_hash, sanitize_intake_text
from integration.role_names import ARCHITECT

SOURCES_PROOF_ACTION = "configure_notion_sources"
SOURCES_FILE = "notion_sources.json"
MAX_BRIEF_CHARS = 24_000
MAX_BRIEF_SUBPAGES = 20
MAX_BLOCKS = 300

_PILOT_RE = re.compile(r"\b(pilot|p1|p2|test|sandbox)\b", re.IGNORECASE)


# ============================================================================ access errors


def access_error(exc: NotionApiError, *, what: str, ref: str) -> ProjectApprovalError:
    """Turns a Notion refusal into the one precise thing the owner can do about it."""
    if exc.status == 401:
        return ProjectApprovalError("NOTION_TOKEN_REJECTED", "Notion rejected Deciplain's token. Run `operator_cli notion connect` with a current token.", http_status=502)
    if exc.status in (403, 404):
        return ProjectApprovalError(
            "NOTION_ACCESS_REQUIRED",
            f"Deciplain cannot read {what} ({ref}). Open it in Notion, choose ••• → Connections, and add your Deciplain connection once. "
            "To avoid this for future projects, create them inside the shared Projects source.",
            http_status=403,
        )
    return ProjectApprovalError("NOTION_UNAVAILABLE", f"Notion could not be read ({what}): HTTP {exc.status or 'no response'}. Nothing was changed; try again.", http_status=502)


# ============================================================================ signed registry


@dataclass
class NotionSources:
    projects_data_source_id: str
    tasks_data_source_id: str
    owner_user_ids: List[str]
    approval_property: str = "Deciplain"
    project_relation_property: str = "Project"
    depends_on_property: str = ""
    status_property: str = "Deciplain Status"
    evidence_property: str = "Deciplain Evidence"
    native_status_property: str = "Status"
    native_status_type: str = "status"
    native_in_progress_value: str = "In progress"
    native_done_value: str = "Done"
    created_by: str = ""
    created_at_utc: str = ""

    def binding(self, *, project_id: str, notion_project_page_id: str, created_by: str) -> NotionBinding:
        b = NotionBinding(
            project_id=project_id, data_source_id=self.tasks_data_source_id, notion_project_page_id=notion_project_page_id,
            owner_user_ids=list(self.owner_user_ids), approval_property=self.approval_property,
            project_relation_property=self.project_relation_property, depends_on_property=self.depends_on_property,
            status_property=self.status_property, evidence_property=self.evidence_property,
            native_status_property=self.native_status_property, native_status_type=self.native_status_type,
            native_in_progress_value=self.native_in_progress_value, native_done_value=self.native_done_value, created_by=created_by,
        )
        b.validate()
        return b

    def validate(self) -> None:
        self.projects_data_source_id = normalize_notion_id(self.projects_data_source_id)
        if self.projects_data_source_id == normalize_notion_id(self.tasks_data_source_id):
            raise ValueError("NOTION_SOURCES_INVALID: Projects and Tasks must be two different data sources.")
        b = self.binding(project_id="sources", notion_project_page_id=self.projects_data_source_id, created_by="")
        self.tasks_data_source_id, self.owner_user_ids = b.data_source_id, b.owner_user_ids


def verify_sources_with_notion(client: NotionApiClient, sources: NotionSources) -> Dict[str, Any]:
    """Read-only check of access, schema and the Tasks → Projects relation. Raises with every problem found."""
    sources.validate()
    found: Dict[str, Dict[str, Any]] = {}
    for label, dsid in (("Projects", sources.projects_data_source_id), ("Tasks", sources.tasks_data_source_id)):
        try:
            found[label] = client.retrieve_data_source(dsid)
        except NotionApiError as exc:
            raise access_error(exc, what=f"the {label} source", ref=dsid) from exc
        title = _plain(found[label].get("title"))
        if _PILOT_RE.search(title) or TEST_RECORD_MARKER.lower() in title.lower():
            raise ProjectApprovalError("PILOT_SOURCE_REFUSED", f"'{title}' looks like a pilot or test source. Register your permanent {label} source instead.")
    props = found["Tasks"].get("properties") or {}
    expect = {
        sources.approval_property: ("select",), sources.project_relation_property: ("relation",), sources.status_property: ("select",),
        sources.evidence_property: ("rich_text",), sources.native_status_property: ("status", "select"),
    }
    if sources.depends_on_property:
        expect[sources.depends_on_property] = ("relation",)
    problems = [f"Tasks property '{n}' must be {'/'.join(t)} (found {(props.get(n) or {}).get('type') or 'missing'})"
                for n, t in expect.items() if (props.get(n) or {}).get("type") not in t]
    rel = (props.get(sources.project_relation_property) or {}).get("relation") or {}
    if rel.get("data_source_id") and normalize_notion_id(rel["data_source_id"]) != sources.projects_data_source_id:
        problems.append(f"Tasks property '{sources.project_relation_property}' points to a different source than the Projects source")
    if problems:
        raise ProjectApprovalError("NOTION_SCHEMA_MISMATCH", "; ".join(problems))
    sources.native_status_type = props[sources.native_status_property]["type"]
    bot = normalize_notion_id(str(client.get_self().get("id") or ""))
    if bot in sources.owner_user_ids:
        raise ProjectApprovalError("OWNER_IS_BOT", "The Deciplain connection itself cannot be registered as the owner.")
    return {"projects_title": _plain(found["Projects"].get("title")), "tasks_title": _plain(found["Tasks"].get("title"))}


def save_notion_sources(state_root: Path, sources: NotionSources, *, proof: Any, boundary: Any) -> Path:
    sources.created_by = boundary.verify_proof(proof, expected_action=SOURCES_PROOF_ACTION, expected_target_id="notion_sources")
    sources.validate()
    sources.created_at_utc = utc_now_iso()
    doc = asdict(sources)
    path = Path(state_root) / SOURCES_FILE
    tmp = path.with_suffix(".json.tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump({"sources": doc, "hmac_sha256": boundary.sign_grant_payload({"kind": SOURCES_FILE, **doc})}, fh, indent=2, sort_keys=True)
    os.replace(tmp, path)
    return path


def load_notion_sources(state_root: Path, *, boundary: Any) -> Optional[NotionSources]:
    path = Path(state_root) / SOURCES_FILE
    if not path.exists():
        return None
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        doc, sig = raw["sources"], raw["hmac_sha256"]
        ok = boundary is not None and boundary.verify_grant_signature({"kind": SOURCES_FILE, **doc}, sig)
        sources = NotionSources(**doc)
    except (ValueError, KeyError, TypeError) as exc:
        raise ProjectApprovalError("NOTION_SOURCES_INVALID", "The registered Notion sources file is damaged. Register the sources again.") from exc
    if not ok:
        raise ProjectApprovalError("NOTION_SOURCES_INVALID", "The registered Notion sources were not signed by the local owner key. Register them again.", http_status=403)
    return sources


def discover_projects(client: NotionApiClient, sources: NotionSources, *, max_results: int = 100) -> List[Dict[str, Any]]:
    try:
        pages = client.query_data_source(sources.projects_data_source_id, max_results=max_results)
    except NotionApiError as exc:
        raise access_error(exc, what="the Projects source", ref=sources.projects_data_source_id) from exc
    return [
        {"page_id": normalize_notion_id(str(p["id"])), "title": page_title(p) or "(untitled)", "url": str(p.get("url") or ""),
         "last_edited_time": str(p.get("last_edited_time") or "")}
        for p in pages if not (p.get("in_trash") or p.get("archived") or p.get("is_archived"))
    ]


# ============================================================================ project review (read-only)


@dataclass
class ProjectReview:
    snapshot: Dict[str, Any]
    brief_text: str
    binding: Optional[NotionBinding] = None  # the binding already in force, if any
    warnings: List[str] = field(default_factory=list)

    @property
    def digest(self) -> str:
        return canonical_sha256(self.snapshot)


def _is_gone(page: Dict[str, Any]) -> bool:
    return bool(page.get("in_trash") or page.get("archived") or page.get("is_archived"))


def _read_brief(client: NotionApiClient, page_id: str, title: str, warnings: List[str]) -> Tuple[str, List[Dict[str, Any]]]:
    """Project page text plus its direct child pages. Anything not read is reported, never silently dropped."""
    parts: List[str] = []
    pages: List[Dict[str, Any]] = []
    queue: List[Tuple[str, str, bool]] = [(page_id, title, True)]
    for pid, name, is_root in queue:
        try:
            blocks = client.list_block_children(pid, max_blocks=MAX_BLOCKS + 1)
        except NotionApiError as exc:
            if is_root:
                raise access_error(exc, what="the project page", ref=pid) from exc
            if exc.status not in (403, 404):
                raise access_error(exc, what=f"the sub-page '{name}'", ref=pid) from exc
            warnings.append(f"Sub-page '{name}' could not be read and is not part of this approval.")
            pages.append({"page_id": pid, "title": name, "sha256": "", "readable": False})
            continue
        if len(blocks) > MAX_BLOCKS:
            warnings.append(f"'{name}' is very long; only its first {MAX_BLOCKS} blocks were read.")
        text, _ = sanitize_intake_text(fetch_page_body_text(client, pid, top_blocks=blocks[:MAX_BLOCKS]), max_chars=10_000_000)
        pages.append({"page_id": pid, "title": name, "sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(), "readable": True})
        if text:
            parts.append(text if is_root else f"## Sub-page: {name}\n{text}")
        if is_root:
            subs = [b for b in blocks if b.get("type") == "child_page"]
            queue += [(normalize_notion_id(b["id"]), str((b.get("child_page") or {}).get("title") or "(untitled)"), False) for b in subs[:MAX_BRIEF_SUBPAGES]]
            if len(subs) > MAX_BRIEF_SUBPAGES:
                warnings.append(f"Only the first {MAX_BRIEF_SUBPAGES} of {len(subs)} sub-pages were read.")
        elif any(b.get("type") == "child_page" for b in blocks):
            warnings.append(f"Sub-pages of '{name}' were not read.")
        if any(b.get("type") == "child_database" for b in blocks):
            warnings.append(f"A database inside '{name}' was not imported. Put its tasks in the shared Tasks source to include them.")
    brief, truncated = sanitize_intake_text("\n\n".join(parts), max_chars=MAX_BRIEF_CHARS)
    if truncated:
        warnings.append(f"The project text is longer than {MAX_BRIEF_CHARS} characters; {ARCHITECT} receives the first part only.")
    return brief, pages


def project_text_changed(client: NotionApiClient, approval: ProjectApproval) -> str:
    """Why the project page is no longer the version the owner approved, or ''. Reads only."""
    snap = approval.snapshot
    brief_id = snap["notion"]["brief_page_id"]
    page = client.retrieve_page(brief_id)
    if _is_gone(page):
        return "the project page is archived or in the trash"
    title, _ = sanitize_intake_text(page_title(page), max_chars=MAX_TITLE_CHARS)
    _brief, pages = _read_brief(client, brief_id, snap["notion"]["title"], [])
    if (title.replace("\n", " ").strip() or "(untitled project)") != snap["notion"]["title"] or pages != snap["brief"]["pages"]:
        return "the project page was edited after the owner approved it"
    return ""


def _review_task(client: NotionApiClient, page: Dict[str, Any], binding: NotionBinding, warnings: List[str]) -> Dict[str, Any]:
    pid = normalize_notion_id(str(page["id"]))
    raw_title = page_title(page)
    title, _ = sanitize_intake_text(raw_title, max_chars=MAX_TITLE_CHARS)
    title = title.replace("\n", " ").strip() or "(untitled task)"
    _h, approval_value = page_select(page, binding.approval_property)
    _n, native = page_select(page, binding.native_status_property)
    try:
        body, cut = sanitize_intake_text(fetch_page_body_text(client, pid))
    except NotionApiError as exc:
        raise access_error(exc, what=f"the task '{title}'", ref=pid) from exc
    deps = page_relation_ids(page, binding.depends_on_property)[1] if binding.depends_on_property else []
    reserved = detect_reserved_actions(f"{title}\n{body}")
    if TEST_RECORD_MARKER.lower() in raw_title.lower():
        state = "TEST_RECORD"
    elif approval_value == binding.hold_value:
        state = "OWNER_HOLD"
    elif native == binding.native_done_value:
        state = "ALREADY_DONE"
    elif not body:
        state = "NO_INSTRUCTIONS"
    elif reserved:
        state = "NEEDS_SEPARATE_APPROVAL"
    else:
        state = "INCLUDED"
        if cut:
            warnings.append(f"The instructions of '{title}' are too long; {ARCHITECT} receives the first part only.")
    return {"page_id": pid, "title": title, "state": state, "approval_value": approval_value, "reserved_actions": reserved,
            "content_sha256": compute_work_item_content_hash(title=title, objective_text=body, depends_on_refs=deps)}


def _unverified_dependency_warnings(
    store: ProjectStateStore, project_id: str, rows: List[Dict[str, Any]], tasks: List[Dict[str, Any]], binding: NotionBinding
) -> List[str]:
    """Names approved tasks that will wait because the work before them is not (going to be) verified by Deciplain."""
    if not binding.depends_on_property:
        return []
    by_id, backlog, out = {t["page_id"]: t for t in tasks}, WorkBacklog(store), []
    for row in rows:
        task = by_id.get(normalize_notion_id(str(row["id"])))
        if task is None or task["state"] != "INCLUDED":
            continue
        for ref in page_relation_ids(row, binding.depends_on_property)[1]:
            before = by_id.get(ref)
            done = backlog.latest_for_ref(project_id, "notion", ref)
            if (before is not None and before["state"] == "INCLUDED") or (done is not None and done["status"] == "COMPLETED_VERIFIED"):
                continue
            if before is not None and before["state"] == "ALREADY_DONE":
                out.append(
                    f"'{task['title']}' will wait: '{before['title']}' is marked Done in Notion, but Deciplain has not verified it. "
                    "To let Deciplain do and verify it, set its Status back and review the project again."
                )
            else:
                out.append(f"'{task['title']}' will wait: it depends on '{before['title'] if before else 'a task outside this project'}', which this approval does not cover.")
    return out


def review_notion_project(
    *,
    client: NotionApiClient,
    store: ProjectStateStore,
    project_id: str,
    workspace_dir: Path,
    sources: Optional[NotionSources],
    boundary: Any,
    project_ref: str,
    read_only_workspace: bool = False,
) -> ProjectReview:
    """Reads one Notion project and fixes exactly what an approval would cover. Writes nothing to Notion."""
    ws = Path(workspace_dir).expanduser().resolve()
    contract_sha = compute_workspace_contract_sha256(ws)
    if not contract_sha:
        raise ProjectApprovalError("VERIFICATION_CONTRACT_REQUIRED", "This workspace has no verification contract yet, so there is no boundary to approve. Set the folders Deciplain may change under Project Controls first.")
    try:
        contract = ProjectVerificationContract.from_json_file(ws / "verification_contract.json")
    except (ValueError, OSError) as exc:
        raise ProjectApprovalError("VERIFICATION_CONTRACT_INVALID", f"The workspace's verification contract cannot be used: {exc}"[:400]) from exc
    nstate = NotionStateStore(store)
    binding = nstate.load_active_binding(project_id, boundary=boundary)
    if binding is None and sources is None:
        raise ProjectApprovalError("NOTION_SOURCES_NOT_REGISTERED", "No shared Notion sources are registered yet. Run `operator_cli notion sources set` once with your Projects and Tasks sources.")
    try:
        ref = normalize_notion_id(project_ref)
    except ValueError as exc:
        raise ProjectApprovalError("NOTION_LINK_INVALID", "This is not a complete Notion link. In Notion, use ••• → Copy link on the project page.", http_status=400) from exc

    # A page imported earlier and the row created for it are the same project.
    brief_id, row_id = ref, ""
    for d in ProjectApprovalStore(store).list_decisions(project_id):
        try:
            prior = json.loads(d["decision_json"])
        except ValueError:
            continue
        if boundary is None or not boundary.verify_grant_signature(prior, d["decision_hmac"]):
            continue
        pair = (prior["snapshot"]["notion"]["brief_page_id"], prior["notion_project_page_id"])
        if ref in pair:
            brief_id, row_id = pair
    try:
        page = client.retrieve_page(brief_id)
    except NotionApiError as exc:
        raise access_error(exc, what="this project page", ref=brief_id) from exc
    if _is_gone(page):
        raise ProjectApprovalError("NOTION_PROJECT_ARCHIVED", "This Notion project is archived or in the trash.")
    parent = page_parent_data_source(page)
    if parent and parent in {sources.tasks_data_source_id if sources else "", binding.data_source_id if binding else ""}:
        raise ProjectApprovalError("NOT_A_PROJECT", "This link is a task. Use the link of the project it belongs to.", http_status=400)
    if not row_id and (
        (sources is not None and parent == sources.projects_data_source_id) or (binding is not None and binding.notion_project_page_id == brief_id)
    ):
        row_id = brief_id
    if binding is not None and binding.notion_project_page_id != row_id:
        raise ProjectApprovalError("PROJECT_ALREADY_CONNECTED", "This Deciplain project is already connected to a different Notion project. Use a separate Deciplain project for this one.")
    if not row_id and sources is None:
        raise ProjectApprovalError("NOTION_SOURCES_NOT_REGISTERED", "This page is outside the connected sources, and no shared Projects source is registered to add it to.")

    warnings: List[str] = []
    title, _ = sanitize_intake_text(page_title(page), max_chars=MAX_TITLE_CHARS)
    title = title.replace("\n", " ").strip() or "(untitled project)"
    brief, brief_pages = _read_brief(client, brief_id, title, warnings)
    tasks: List[Dict[str, Any]] = []
    effective = binding
    if row_id:
        effective = binding or sources.binding(project_id=project_id, notion_project_page_id=row_id, created_by="")  # type: ignore[union-attr]
        try:
            rows = client.query_data_source(
                effective.data_source_id, max_results=MAX_PROJECT_TASKS + 1,
                filter_obj={"and": [{"property": effective.project_relation_property, "relation": {"contains": row_id}}]},
            )
        except NotionApiError as exc:
            raise access_error(exc, what="the Tasks source", ref=effective.data_source_id) from exc
        if len(rows) > MAX_PROJECT_TASKS:
            raise ProjectApprovalError("NOTION_PROJECT_TOO_LARGE", f"This project has more than {MAX_PROJECT_TASKS} tasks; split it before approving.")
        own = {v for k, v in nstate.created_pages(project_id).items() if k.startswith("task:")}
        tasks = sorted(
            (_review_task(client, r, effective, warnings) for r in rows if normalize_notion_id(str(r["id"])) not in own and not _is_gone(r)),
            key=lambda t: t["page_id"],
        )
        warnings.extend(_unverified_dependency_warnings(store, project_id, rows, tasks, effective))
    # Once the project page itself became a task, a later approval keeps it, even if task rows exist by then.
    earlier_brief = any(t["kind"] == "BRIEF" and t["task_ref"] == f"brief:{brief_id}" for t in ProjectApprovalStore(store).list_deciplain_tasks(project_id))
    as_task = not tasks or (earlier_brief and bool(brief))
    if as_task and not brief:
        raise ProjectApprovalError("NOTION_PROJECT_EMPTY", "This project has no readable text and no tasks, so there is nothing to approve.")
    reserved = detect_reserved_actions(brief) if as_task else []
    if reserved:
        warnings.append("The project text mentions actions this approval does not allow: " + ", ".join(reserved) + ". Deciplain will not do them.")
    execution = plan_execution_permission(
        store=store, boundary=boundary, project_id=project_id, workspace_dir=ws, read_only_workspace=read_only_workspace,
    )
    if execution["replaces_revoked"]:
        warnings.append("You revoked this project's permissions earlier. Approving allows work again.")
    snapshot = {
        "schema": 1,
        "project_id": project_id,
        "workspace_path": str(ws),
        "contract_sha256": contract_sha,
        "envelope": build_envelope(contract=contract, execution=execution),
        "notion": {
            "brief_page_id": brief_id, "project_page_id": row_id, "title": title, "url": str(page.get("url") or ""),
            "tasks_data_source_id": effective.data_source_id if effective else sources.tasks_data_source_id,  # type: ignore[union-attr]
            "import_required": not row_id,
        },
        "brief": {
            "sha256": hashlib.sha256(brief.encode("utf-8")).hexdigest(), "pages": brief_pages, "as_task": as_task,
            "task_content_sha256": brief_task_identity(brief_page_id=brief_id, title=title, brief_text=brief)[3] if as_task else "",
        },
        "tasks": tasks,
    }
    return ProjectReview(snapshot=snapshot, brief_text=brief, binding=binding, warnings=warnings)


def connect_approved_project(
    *, client: NotionApiClient, store: ProjectStateStore, project_id: str, review: ProjectReview, sources: Optional[NotionSources], now: float,
) -> str:
    """After the owner's confirmation: the Projects row id, creating the row once for a page that lives elsewhere."""
    n = review.snapshot["notion"]
    if not n["import_required"]:
        return str(n["project_page_id"])
    assert sources is not None
    try:
        return NotionStateStore(store).create_page_once(
            project_id, client, data_source_id=sources.projects_data_source_id, title=n["title"], effect_key=f"project:{n['brief_page_id']}", now=now,
            paragraphs=[f"Original project page: {n['url'] or n['brief_page_id']}", "Added by Deciplain after the owner approved the project in Deciplain Chat. The original page stays the source of the project text."],
        )
    except NotionApiError as exc:
        raise access_error(exc, what="the Projects source (adding a row)", ref=sources.projects_data_source_id) from exc


def find_other_project_using(page_ids: Sequence[str], *, databases: Sequence[Tuple[str, Path]]) -> Optional[str]:
    """Project id of another Deciplain project already tied to this Notion project (databases opened read-only)."""
    import sqlite3

    wanted = {p for p in page_ids if p}
    for other_id, db in databases:
        if not Path(db).exists():
            continue
        conn = sqlite3.connect(f"{Path(db).resolve().as_uri()}?mode=ro", uri=True, timeout=5.0)
        try:
            for table, column in (("notion_bindings", "binding_json"), ("project_approvals", "decision_json")):
                if conn.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", (table,)).fetchone() is None:
                    continue
                for (raw,) in conn.execute(f"SELECT {column} FROM {table} WHERE status = 'ACTIVE'").fetchall():
                    doc = json.loads(raw)
                    if {doc.get("notion_project_page_id"), ((doc.get("snapshot") or {}).get("notion") or {}).get("brief_page_id")} & wanted:
                        return other_id
        finally:
            conn.close()
    return None

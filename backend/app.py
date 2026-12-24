from __future__ import annotations

import json
import math
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query, UploadFile, File, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pymongo import MongoClient, ASCENDING, DESCENDING
from pymongo.errors import PyMongoError

from dataset_service import ensure_layout, stage_zip, activate
from config import settings
from email_service import send_feedback_confirmation, send_status_update
from rag_service import rag_store, answer_portfolio_query

ROOT = settings.ROOT_DIR
DATA = settings.DATA_DIR
_client: MongoClient | None = None
_database = None

app = FastAPI(title="Product Feedback Lifecycle Tracker")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def now() -> str:
    return datetime.now(timezone.utc).isoformat()

def get_db():
    """Return the configured MongoDB database; never silently fall back to SQLite."""
    global _client, _database
    if _database is None:
        if not settings.MONGODB_URI:
            raise RuntimeError("MONGODB_URI is not configured. Add your MongoDB Atlas connection string to backend/.env or the project .env.")
        _client = MongoClient(settings.MONGODB_URI, serverSelectionTimeoutMS=10000)
        _client.admin.command("ping")
        _database = _client[settings.MONGODB_DATABASE]
        _ensure_indexes(_database)
    return _database

def _ensure_indexes(database):
    database.accounts.create_index([("id", ASCENDING)], unique=True, name="account_id_unique")
    database.accounts.create_index([("name", ASCENDING)])
    database.feedback.create_index([("id", ASCENDING)], unique=True, name="feedback_id_unique")
    database.feedback.create_index([("account_id", ASCENDING), ("updated_at", DESCENDING)])
    database.feedback.create_index([("status", ASCENDING), ("priority", ASCENDING)])
    database.tasks.create_index([("id", ASCENDING)], unique=True, sparse=True)
    database.meeting_notes.create_index([("id", ASCENDING)], unique=True, sparse=True)
    database.feature_requests.create_index([("source_id", ASCENDING)], unique=True, sparse=True)
    database.lifecycle_events.create_index([("feedback_id", ASCENDING), ("timestamp", ASCENDING)])
    database.dataset_versions.create_index([("version", ASCENDING)], unique=True)
    database.dataset_versions.create_index([("file_hash", ASCENDING)], unique=True, sparse=True)

def toks(s: str):
    aliases = {"video": "feed", "drops": "disconnects", "windy": "winds", "conditions": "winds", "intermittently": "disconnects"}
    return {aliases.get(w, w) for w in re.findall(r"[a-z]{3,}", (s or "").lower())}

def cosine_similarity(a, b):
    x, y = toks(a), toks(b)
    return len(x & y) / math.sqrt(len(x) * len(y)) if x and y else 0

def classify_text(s: str):
    z = (s or "").lower()
    has = lambda *terms: any(x in z for x in terms)
    typ = "Bug" if has("disconnect", "crash", "error", "fail", "slow", "broken", "bug") else "Feature Request" if has("request", "need", "bulk", "feature", "export") else "Question" if has("how", "question", "cost") else "Support"
    sev = "High" if typ == "Bug" and has("disconnect", "crash", "fail", "broken") else "Medium"
    area = "Camera" if has("camera", "feed", "video") else "Dashboard" if has("dashboard") else "Fleet" if has("drone", "dock", "fleet") else "Platform"
    return {"type": typ, "category": typ, "product_area": area, "severity": sev, "urgency": "High" if sev == "High" else "Medium", "sentiment": "Negative" if has("disconnect", "fail", "error", "slow", "broken") else "Neutral", "suggested_team": "Engineering" if typ == "Bug" else "Product" if typ == "Feature Request" else "Customer Success", "summary": (s or "")[:180]}

def priority_recommendation(mentions, accounts, revenue, severity, urgency, sentiment, tier):
    score = min(20, mentions * 2) + min(20, accounts * 2) + min(25, int(revenue / 10000)) + {"High": 22, "Medium": 10}.get(severity, 3) + {"High": 12, "Medium": 6}.get(urgency, 1) + (8 if sentiment == "Negative" else 0) + (8 if str(tier).lower() == "enterprise" else 0)
    priority = "P0" if score >= 65 else "P1" if score >= 42 else "P2" if score >= 20 else "P3"
    return priority, [f"+ {mentions} customer mentions", f"+ {accounts} affected accounts", f"+ ${revenue:,.0f} estimated revenue impact", f"+ {severity} severity ({tier or 'standard'} tier)"]

def _find_file(name: str) -> Path | None:
    for directory in [DATA / "active", DATA, Path(__file__).resolve().parent / "data" / "active", Path(__file__).resolve().parent / "data"]:
        candidate = directory / name
        if candidate.exists():
            return candidate
    return None

def _parse_table(name: str) -> list[dict]:
    path = _find_file(name)
    if not path:
        return []
    lines = [line for line in path.read_text(encoding="utf-8", errors="replace").splitlines() if line.startswith("|")]
    if len(lines) < 3:
        return []
    headers = [re.sub(r"[^a-z0-9]+", "_", value.strip().lower()).strip("_") for value in lines[0].strip("|").split("|")]
    result = []
    for line in lines[2:]:
        values = [value.strip() for value in line.strip("|").split("|")]
        if len(values) == len(headers):
            result.append(dict(zip(headers, values)))
    return result

def parse_accounts():
    result = _parse_table("accounts.md")
    for item in result:
        try: item["arr"] = float(str(item.get("arr", "$0")).replace("$", "").replace(",", ""))
        except (TypeError, ValueError): item["arr"] = 0.0
    return result

def parse_issues(): return _parse_table("issues.md")
def parse_tasks(): return _parse_table("tasks.md")

def parse_feature_requests():
    result = _parse_table("feature_requests.md")
    for item in result:
        try: item["est_revenue_impact"] = float(str(item.get("est_revenue_impact", "$0")).replace("$", "").replace(",", ""))
        except (TypeError, ValueError): item["est_revenue_impact"] = 0.0
        try: item["mentions"] = int(item.get("mentions", 1))
        except (TypeError, ValueError): item["mentions"] = 1
    return result

def parse_meeting_notes():
    path = _find_file("meeting_notes.md")
    if not path: return []
    notes = []
    for section in path.read_text(encoding="utf-8", errors="replace").split("## ")[1:]:
        lines = [line.strip() for line in section.splitlines() if line.strip()]
        if not lines: continue
        header = lines[0]
        note_id, account = header.split(":", 1) if ":" in header else (header, "")
        notes.append({
            "id": note_id.strip(), "account_name": account.strip(),
            "topic": next((line.replace("**Topic:**", "").strip() for line in lines if "**Topic:**" in line), ""),
            "attendees": next((line.replace("**Attendees:**", "").strip() for line in lines if "**Attendees:**" in line), ""),
            "date": next((line.replace("**Date:**", "").strip() for line in lines if "**Date:**" in line), ""),
            "content": "\n".join(lines[1:])
        })
    return notes

def _format_feedback(item: dict | None):
    if not item: return None
    result = dict(item)
    result.pop("_id", None)
    result["statusHistory"] = result.get("status_history") or []
    return result

def _account_by_id(database, account_id):
    return database.accounts.find_one({"id": account_id}, {"_id": 0}) if account_id else None

def _account_name_map(accounts):
    return {str(a.get("name", "")).strip().lower(): a.get("id") for a in accounts if a.get("name")}

@app.on_event("startup")
def startup():
    ensure_layout()
    # Establish the connection and indexes before accepting requests.
    get_db()
    try:
        ingest()
    except Exception as exc:
        print("Initial MongoDB dataset ingestion:", exc)

@app.get("/api/health")
def health():
    try:
        database = get_db()
        database.command("ping")
        return {"status": "ok", "database": "mongodb", "database_name": settings.MONGODB_DATABASE}
    except Exception as exc:
        raise HTTPException(503, f"MongoDB unavailable: {exc}")

@app.post("/api/admin/ingest")
def ingest():
    database = get_db()
    accounts_data, issues_data = parse_accounts(), parse_issues()
    tasks_data, notes_data = parse_tasks(), parse_meeting_notes()
    features_data = parse_feature_requests()
    account_map = _account_name_map(accounts_data)
    imported_at = now()
    dataset_version = settings.DATASET_VERSION or "manual-" + datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")

    # Replace only dataset-owned collections. User-created feedback and lifecycle history survive.
    for collection_name in ("accounts", "issues", "tasks", "meeting_notes", "feature_requests"):
        database[collection_name].delete_many({"record_origin": "dataset"})
    database.feedback.delete_many({"record_origin": "dataset"})
    for item in accounts_data:
        database.accounts.replace_one({"id": item.get("id")}, {**item, "record_origin": "dataset", "imported_at": imported_at}, upsert=True)
    for issue in issues_data:
        source_id = issue.get("id")
        if source_id:
            database.issues.replace_one({"id": source_id}, {**issue, "record_origin": "dataset", "dataset_version": dataset_version}, upsert=True)
    status_map = {"Open": "Triaged", "In Progress": "Development", "Closed": "Closed"}
    for issue in issues_data:
        account_name = issue.get("account", "").strip()
        title = issue.get("title", "")
        classification = classify_text(title)
        category = issue.get("category", "Support")
        status = status_map.get(issue.get("status", "Open"), issue.get("status", "Triaged"))
        priority = "P0" if category == "Bug" and any(term in title.lower() for term in ("disconnect", "drop")) else "P1" if category == "Bug" else "P2" if category == "Feature Request" else "P3"
        feedback_doc = {
            "id": issue.get("id") or f"ISS-{len(database.feedback.distinct('id')) + 1:04d}",
            "account_id": account_map.get(account_name.lower()),
            "customer_name": account_name or "Customer", "customer_email": None,
            "source": "Customer Ticket", "title": title, "description": issue.get("description") or title,
            "type": category, "category": category, "product_area": classification["product_area"],
            "severity": classification["severity"], "urgency": classification["urgency"],
            "sentiment": classification["sentiment"], "priority": priority, "status": status,
            "assigned_team": classification["suggested_team"], "summary": classification["summary"],
            "status_history": [{"status": status, "changedAt": imported_at, "note": f"Imported from dataset ticket for {account_name or 'customer'}", "changedBy": "System Ingestion"}],
            "record_origin": "dataset", "dataset_version": dataset_version,
            "created_at": imported_at, "updated_at": imported_at
        }
        database.feedback.replace_one({"id": feedback_doc["id"], "record_origin": "dataset"}, feedback_doc, upsert=True)
    for task in tasks_data:
        task_id = task.get("id")
        if task_id:
            database.tasks.replace_one({"id": task_id}, {**task, "record_origin": "dataset", "dataset_version": dataset_version}, upsert=True)
    for note in notes_data:
        database.meeting_notes.replace_one({"id": note.get("id")}, {**note, "record_origin": "dataset", "dataset_version": dataset_version}, upsert=True)
    for index, feature in enumerate(features_data):
        source_id = feature.get("id") or f"feature-{index + 1}"
        database.feature_requests.replace_one({"source_id": source_id}, {**feature, "source_id": source_id, "record_origin": "dataset", "dataset_version": dataset_version}, upsert=True)

    counts = {"accounts": len(accounts_data), "issues": len(issues_data), "tasks": len(tasks_data), "meeting_notes": len(notes_data), "feature_requests": len(features_data)}
    database.dataset_versions.update_many({"status": "active"}, {"$set": {"status": "archived"}})
    database.dataset_versions.update_one({"version": dataset_version}, {"$set": {"version": dataset_version, "imported_at": imported_at, "status": "active", "record_counts": counts}}, upsert=True)
    try:
        vectors = rag_store.index_portfolio(accounts_data, issues_data, tasks_data, notes_data, features_data)
    except Exception as exc:
        print("RAG index error:", exc)
        vectors = 0
    return {"status": "success", "database": "mongodb", "dataset_version": dataset_version, "counts": {**counts, "vector_chunks": vectors}}

class FeedbackIn(BaseModel):
    account_id: str | None = None
    customer_name: str | None = "Customer"
    customer_email: str | None = None
    source: str = "Customer Portal"
    title: str
    description: str
    note: str | None = None

class StatusUpdateIn(BaseModel):
    status: str
    note: str | None = None
    changed_by: str | None = "Product Team"

@app.post("/api/feedback")
def create_feedback(item: FeedbackIn, bg: BackgroundTasks):
    database = get_db()
    account = _account_by_id(database, item.account_id) or {"name": item.customer_name or "Unassigned", "revenue": 0, "arr": 0, "tier": "starter"}
    classification = classify_text(item.title + " " + item.description)
    priority, reasons = priority_recommendation(1, 1 if item.account_id else 0, float(account.get("arr", account.get("revenue", 0)) or 0), classification["severity"], classification["urgency"], classification["sentiment"], account.get("tier"))
    next_num = database.feedback.count_documents({}) + 1
    feedback_id = f"FDB-{next_num:04d}"
    timestamp = now()
    history = [
        {"status": "Submitted", "changedAt": timestamp, "note": item.note or "Feedback submitted by customer.", "changedBy": item.customer_name or "Customer"},
        {"status": "Triaged", "changedAt": timestamp, "note": f"AI classified as {classification['type']} and routed to {classification['suggested_team']}.", "changedBy": "AI Triage Engine"}
    ]
    doc = {"id": feedback_id, "account_id": item.account_id, "customer_name": item.customer_name or account.get("name", "Customer"), "customer_email": item.customer_email, "source": item.source, "title": item.title, "description": item.description, **classification, "priority": priority, "status": "Triaged", "assigned_team": classification["suggested_team"], "status_history": history, "record_origin": "user", "created_at": timestamp, "updated_at": timestamp}
    database.feedback.insert_one(doc)
    database.lifecycle_events.insert_one({"feedback_id": feedback_id, "previous_status": "Submitted", "new_status": "Triaged", "changed_by": "AI Triage", "comment": "Classification and routing completed", "timestamp": timestamp})
    if item.customer_email:
        bg.add_task(send_feedback_confirmation, customer_email=item.customer_email, customer_name=item.customer_name or "Valued Customer", feedback_id=feedback_id, title=item.title, status="Triaged", summary=classification["summary"])
    return {"id": feedback_id, "title": item.title, "status": "Triaged", "customer_name": item.customer_name, "customer_email": item.customer_email, "classification": classification, "priority": {"value": priority, "reasons": reasons}, "statusHistory": history}

@app.get("/api/feedback/{feedback_id}")
def get_feedback_by_id(feedback_id: str):
    database = get_db()
    item = database.feedback.find_one({"id": feedback_id}, {"_id": 0})
    if not item: raise HTTPException(404, f"Feedback item {feedback_id} not found")
    account = _account_by_id(database, item.get("account_id"))
    item["account_name"] = account.get("name") if account else item.get("customer_name")
    return _format_feedback(item)

@app.post("/api/feedback/{feedback_id}/status")
def update_feedback_status(feedback_id: str, update: StatusUpdateIn, bg: BackgroundTasks):
    database = get_db()
    item = database.feedback.find_one({"id": feedback_id})
    if not item: raise HTTPException(404, f"Feedback item {feedback_id} not found")
    old_status, new_status, timestamp = item.get("status"), update.status.strip(), now()
    history = list(item.get("status_history") or [])
    history.append({"status": new_status, "changedAt": timestamp, "note": update.note or f"Status updated to {new_status}", "changedBy": update.changed_by or "Product Team"})
    database.feedback.update_one({"id": feedback_id}, {"$set": {"status": new_status, "status_history": history, "updated_at": timestamp}})
    database.lifecycle_events.insert_one({"feedback_id": feedback_id, "previous_status": old_status, "new_status": new_status, "changed_by": update.changed_by or "Product Team", "comment": update.note or "", "timestamp": timestamp})
    if item.get("customer_email"):
        bg.add_task(send_status_update, customer_email=item["customer_email"], customer_name=item.get("customer_name") or "Valued Customer", feedback_id=feedback_id, title=item.get("title", ""), old_status=old_status, new_status=new_status, note=update.note or "", changed_at=timestamp)
    updated = database.feedback.find_one({"id": feedback_id}, {"_id": 0})
    account = _account_by_id(database, updated.get("account_id"))
    updated["account_name"] = account.get("name") if account else updated.get("customer_name")
    return _format_feedback(updated)

@app.get("/api/feedback")
def get_feedback(q: str = "", status: str | None = None, priority: str | None = None, limit: int = Query(500, ge=1, le=1000)):
    database = get_db()
    query = {}
    if status: query["status"] = status
    if priority: query["priority"] = priority
    items = list(database.feedback.find(query, {"_id": 0}).sort([("updated_at", DESCENDING)]).limit(limit))
    account_names = {a["id"]: a.get("name") for a in database.accounts.find({}, {"id": 1, "name": 1})}
    results = []
    for item in items:
        item["account_name"] = account_names.get(item.get("account_id"), item.get("customer_name"))
        if not q or q.lower() in json.dumps(item, default=str).lower():
            results.append(_format_feedback(item))
    return results

@app.get("/api/accounts")
def get_accounts():
    database = get_db()
    result = []
    for account in database.accounts.find({}, {"_id": 0}).sort([("arr", DESCENDING), ("name", ASCENDING)]):
        name, account_id = account.get("name", ""), account.get("id")
        account["open_feedback_count"] = database.feedback.count_documents({"account_id": account_id, "status": {"$ne": "Closed"}})
        account["active_tasks_count"] = database.tasks.count_documents({"account": {"$regex": f"^{re.escape(name)}$", "$options": "i"}, "status": {"$ne": "Completed"}})
        account["meeting_notes_count"] = database.meeting_notes.count_documents({"account_name": {"$regex": f"^{re.escape(name)}$", "$options": "i"}})
        result.append(account)
    return result

@app.get("/api/accounts/{account_id}/details")
def get_account_details(account_id: str):
    database = get_db()
    account = _account_by_id(database, account_id)
    if not account: raise HTTPException(404, "Account not found")
    feedback = list(database.feedback.find({"account_id": account_id}, {"_id": 0}).sort("updated_at", DESCENDING))
    name_regex = {"$regex": f"^{re.escape(account.get('name', ''))}$", "$options": "i"}
    tasks = list(database.tasks.find({"account": name_regex}, {"_id": 0}).sort("status", ASCENDING))
    notes = list(database.meeting_notes.find({"account_name": name_regex}, {"_id": 0}).sort("date", DESCENDING))
    return {"account": account, "feedback": [_format_feedback(x) for x in feedback], "tasks": tasks, "meeting_notes": notes}

@app.get("/api/dashboard")
def dashboard():
    database = get_db()
    feedback = list(database.feedback.find({}, {"_id": 0}))
    statuses = ["Submitted", "Triaged", "Product Review", "Development", "QA", "Released", "Customer Notified", "Closed"]
    cards = {
        "total_feedback": len(feedback),
        "open_issues": sum(1 for x in feedback if x.get("status") != "Closed"),
        "in_progress": sum(1 for x in feedback if x.get("status") in {"Development", "QA", "In Progress"}),
        "closed": sum(1 for x in feedback if x.get("status") in {"Closed", "Done", "Released"}),
        "high_priority": sum(1 for x in feedback if x.get("priority") in {"P0", "P1"}),
        "feature_requests": database.feature_requests.count_documents({}),
        "potential_duplicates": 0,
        "customers_affected": len({x.get("account_id") for x in feedback if x.get("account_id")})
    }
    pipeline = [{"status": status, "count": sum(1 for x in feedback if x.get("status") == status)} for status in statuses]
    high_risk = [_format_feedback(x) for x in database.feedback.find({"priority": {"$in": ["P0", "P1"]}, "status": {"$ne": "Closed"}}, {"_id": 0}).limit(6)]
    return {"cards": cards, "pipeline": pipeline, "high_risk": high_risk}

@app.post("/api/dataset/upload")
async def upload_dataset(file: UploadFile = File(...)):
    if not file.filename.lower().endswith(".zip"):
        raise HTTPException(400, "Upload a .zip dataset archive")
    ensure_layout()
    incoming = DATA / "incoming"
    incoming.mkdir(parents=True, exist_ok=True)
    destination = incoming / Path(file.filename).name
    content = await file.read()
    destination.write_bytes(content)
    result = stage_zip(destination)
    if result.errors:
        raise HTTPException(422, {"errors": result.errors, "counts": result.counts})
    if result.changed and result.version:
        activate(result.version)
        settings.DATASET_VERSION = result.version
        imported = ingest()
        return {"changed": True, "version": result.version, "validation": result.counts, "import": imported}
    return {"changed": False, "message": "Dataset is unchanged or was not activated"}

@app.post("/api/dataset/reload")
def reload_dataset():
    result = ingest()
    return {"changed": True, "counts": result["counts"], "message": "Dataset successfully reloaded into MongoDB and the AI retrieval index."}

class ChatQueryIn(BaseModel):
    message: str
    account_id: str | None = None

@app.post("/api/chat")
def chat_endpoint(query: ChatQueryIn):
    if not rag_store.is_indexed:
        ingest()
    return answer_portfolio_query(query.message, query.account_id)

@app.get("/api/rag/status")
def rag_status():
    return {"is_indexed": rag_store.is_indexed, "total_chunks": len(rag_store.chunks), "provider": "gemini-1.5" if settings.GEMINI_API_KEY else "openai" if settings.OPENAI_API_KEY else "rag-local-vector-engine"}

@app.get("/api/dataset/status")
def dataset_status():
    database = get_db()
    active = database.dataset_versions.find_one({"status": "active"}, {"_id": 0}, sort=[("imported_at", DESCENDING)])
    return {"database": "mongodb", "database_name": settings.MONGODB_DATABASE, "active_dataset": active, "collections": {name: database[name].count_documents({}) for name in ("accounts", "feedback", "tasks", "meeting_notes", "feature_requests")}}


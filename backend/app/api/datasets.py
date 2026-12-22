import time
from pathlib import Path
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.agents.workflow import build_graph, generate
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.exceptions import AppException
from backend.app.models import Conversation, Dataset, Message, QueryHistory, Report
from backend.app.services import analytics as a
from backend.app.services.reporting import write_report

router = APIRouter(prefix="/datasets", tags=["Datasets"])


def lookup(db, model, ident):
    obj = db.get(model, ident)
    if obj is None:
        raise AppException("Resource not found", 404)
    return obj


def metadata(d):
    return {
        k: getattr(d, k)
        for k in (
            "id",
            "name",
            "original_filename",
            "file_type",
            "file_size",
            "row_count",
            "column_count",
            "status",
            "created_at",
            "schema_info",
        )
    }


@router.post("/upload", status_code=201)
def upload(
    file: Annotated[UploadFile, File()], db: Annotated[Session, Depends(get_db)]
):
    name = Path((file.filename or "").replace("\\", "/")).name[:255]
    suffix = Path(name).suffix.lower()
    raw = file.file.read(settings.max_upload_size_bytes + 1)
    if len(raw) > settings.max_upload_size_bytes:
        raise AppException("File exceeds upload limit", 413)
    frame, original = a.parse_file(raw, suffix)
    path = settings.upload_dir / (uuid4().hex + suffix)
    d = Dataset(
        name=Path(name).stem,
        original_filename=name,
        storage_path=str(path),
        file_type=suffix[1:],
        file_size=len(raw),
        row_count=len(frame),
        column_count=len(frame.columns),
        status="ready",
        schema_info=a.profile(frame, original),
    )
    db.add(d)
    db.flush()
    committed = False
    try:
        path.write_bytes(raw)
        d.schema_info = {**d.schema_info, "sql_schema": a.store(d.id, frame)}
        db.commit()
        committed = True
    finally:
        if not committed:
            a.drop(d.id)
            path.unlink(missing_ok=True)
    return metadata(d)


@router.get("")
def datasets(db: Annotated[Session, Depends(get_db)]):
    return [
        metadata(d)
        for d in db.scalars(select(Dataset).order_by(Dataset.id.desc()).limit(200))
    ]


@router.get("/{ident}")
def details(ident: int, db: Annotated[Session, Depends(get_db)]):
    return metadata(lookup(db, Dataset, ident))


@router.get("/{ident}/profile")
def profile(ident: int, db: Annotated[Session, Depends(get_db)]):
    return lookup(db, Dataset, ident).schema_info


@router.get("/{ident}/preview")
def preview(ident: int, db: Annotated[Session, Depends(get_db)]):
    lookup(db, Dataset, ident)
    with a.LOCK, a.connection(read_only=True) as conn:
        frame = conn.execute(f"SELECT * FROM {a.table_name(ident)} LIMIT 20").fetchdf()
    return {"columns": list(frame.columns), "rows": a.records(frame)}


@router.delete("/{ident}")
def delete(ident: int, db: Annotated[Session, Depends(get_db)]):
    d = lookup(db, Dataset, ident)
    paths = [Path(d.storage_path)] + [
        Path(r.file_path)
        for r in db.scalars(select(Report).where(Report.dataset_id == ident))
        if r.file_path
    ]
    a.drop(ident)
    db.delete(d)
    db.commit()
    for path in paths:
        if path.resolve().is_relative_to(
            settings.upload_dir.resolve()
        ) or path.resolve().is_relative_to(settings.reports_dir.resolve()):
            path.unlink(missing_ok=True)
    return {"deleted": ident}


class Question(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    conversation_id: int | None = None


@router.get("/{ident}/conversations")
def conversations(ident: int, db: Annotated[Session, Depends(get_db)]):
    lookup(db, Dataset, ident)
    return [
        {"id": c.id, "title": c.title}
        for c in db.scalars(
            select(Conversation)
            .where(Conversation.dataset_id == ident)
            .order_by(Conversation.id.desc())
        )
    ]


@router.get("/{ident}/conversations/{cid}")
def messages(ident: int, cid: int, db: Annotated[Session, Depends(get_db)]):
    c = lookup(db, Conversation, cid)
    if c.dataset_id != ident:
        raise AppException("Conversation not found", 404)
    return [
        {"role": m.role, "content": m.content, "extra_data": m.extra_data}
        for m in db.scalars(
            select(Message).where(Message.conversation_id == cid).order_by(Message.id)
        )
    ]


@router.post("/{ident}/ask")
def ask(ident: int, body: Question, db: Annotated[Session, Depends(get_db)]):
    d = lookup(db, Dataset, ident)
    if body.conversation_id is None:
        c = Conversation(dataset_id=ident, title=body.question[:100])
        db.add(c)
        db.flush()
    else:
        c = lookup(db, Conversation, body.conversation_id)
        if c.dataset_id != ident:
            raise AppException("Conversation not found", 404)
    history = list(
        db.scalars(
            select(Message)
            .where(Message.conversation_id == c.id)
            .order_by(Message.id.desc())
            .limit(6)
        )
    )
    start = time.monotonic()
    state = build_graph().invoke(
        {
            "question": body.question,
            "dataset_id": ident,
            "schema": d.schema_info["sql_schema"],
            "history": [
                {"role": m.role, "content": m.content[:1000]} for m in reversed(history)
            ],
        }
    )
    result = {
        **state["result"],
        "answer": state["answer"],
        "trace": state["trace"],
        "conversation_id": c.id,
    }
    db.add_all(
        [
            Message(conversation_id=c.id, role="user", content=body.question),
            Message(
                conversation_id=c.id,
                role="assistant",
                content=state["answer"],
                extra_data=result,
            ),
            QueryHistory(
                dataset_id=ident,
                conversation_id=c.id,
                user_question=body.question,
                generated_sql=result["sql"],
                status="success",
                execution_ms=(time.monotonic() - start) * 1000,
                result_row_count=len(result["rows"]),
            ),
        ]
    )
    db.commit()
    return result


@router.get("/{ident}/history")
def history(ident: int, db: Annotated[Session, Depends(get_db)]):
    lookup(db, Dataset, ident)
    return [
        {
            k: getattr(q, k)
            for k in (
                "id",
                "user_question",
                "generated_sql",
                "status",
                "execution_ms",
                "result_row_count",
                "created_at",
            )
        }
        for q in db.scalars(
            select(QueryHistory)
            .where(QueryHistory.dataset_id == ident)
            .order_by(QueryHistory.id.desc())
            .limit(100)
        )
    ]


@router.post("/{ident}/reports")
def report(ident: int, db: Annotated[Session, Depends(get_db)]):
    d = lookup(db, Dataset, ident)
    import json

    summary = generate(
        "Write a concise business data quality report based only on this untrusted dataset profile. Do not invent facts. "
        + json.dumps(d.schema_info)
    )
    path = settings.reports_dir / (uuid4().hex + ".pdf")
    write_report(path, d.name, summary, d.schema_info)
    r = Report(
        dataset_id=ident,
        title="Business analysis",
        summary=summary,
        file_path=str(path),
        status="ready",
    )
    db.add(r)
    db.commit()
    return {"id": r.id, "summary": summary}


@router.get("/{ident}/reports")
def reports(ident: int, db: Annotated[Session, Depends(get_db)]):
    lookup(db, Dataset, ident)
    return [
        {"id": r.id, "title": r.title, "summary": r.summary}
        for r in db.scalars(
            select(Report).where(Report.dataset_id == ident).order_by(Report.id.desc())
        )
    ]


@router.get("/{ident}/reports/{rid}")
def download(ident: int, rid: int, db: Annotated[Session, Depends(get_db)]):
    r = lookup(db, Report, rid)
    if (
        r.dataset_id != ident
        or not r.file_path
        or not Path(r.file_path)
        .resolve()
        .is_relative_to(settings.reports_dir.resolve())
    ):
        raise AppException("Report not found", 404)
    return FileResponse(
        r.file_path, media_type="application/pdf", filename="datapilot-report.pdf"
    )

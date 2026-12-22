"""Database layer.

By default ReliefReady uses a SQLite file inside the project
(data/reliefready.db), so the database travels with the code when you push
to GitHub or copy the folder. It is created and filled automatically on
first run.

To use a shared online database instead (for example free PostgreSQL on
Supabase or Neon), set DATABASE_URL in .streamlit/secrets.toml or as an
environment variable. No code changes are needed.
"""
import os
import pathlib
import datetime as dt

import streamlit as st
from sqlalchemy import (create_engine, MetaData, Table, Column, Integer, String, Text,
                        DateTime, select, insert, update, delete, func)

from . import seed_data

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
KB_DIR = DATA_DIR / "knowledge_base"
DEFAULT_DB = DATA_DIR / "reliefready.db"

metadata = MetaData()

documents = Table("documents", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("title", String(300), nullable=False),
    Column("filename", String(300)),
    Column("authority", String(200)),
    Column("disaster", String(60)),
    Column("region", String(200)),
    Column("language", String(20), default="English"),
    Column("status", String(30), default="approved"),      # approved | pending | archived
    Column("source_type", String(20), default="builtin"),  # builtin | upload
    Column("content", Text),
    Column("created_at", DateTime, default=dt.datetime.utcnow),
)

contacts = Table("contacts", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("name", String(200), nullable=False),
    Column("number", String(60), nullable=False),
    Column("category", String(60)),
    Column("province", String(80)),        # empty = national
    Column("description", String(300)),
    Column("verified", Integer, default=0),
    Column("verified_on", String(40)),
)

faqs = Table("faqs", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("question", Text, nullable=False),
    Column("answer", Text, nullable=False),
    Column("category", String(60)),
    Column("source", String(300)),
)

alerts = Table("alerts", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("level", String(20)),           # critical | high | moderate | info | safe
    Column("title", String(300)),
    Column("place", String(200)),
    Column("province", String(80)),        # empty = national
    Column("source", String(200)),
    Column("is_demo", Integer, default=0),
    Column("active", Integer, default=1),
    Column("created_at", DateTime, default=dt.datetime.utcnow),
)

questions = Table("questions", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("created_at", DateTime, default=dt.datetime.utcnow),
    Column("question", Text),
    Column("language", String(10)),
    Column("answered", Integer, default=1),
    Column("sources", Text),
    Column("rating", Integer),             # 1 helpful, 0 not helpful
)


def _secret(name, default=None):
    try:
        if name in st.secrets:
            return st.secrets[name]
    except Exception:
        pass
    return os.environ.get(name, default)


@st.cache_resource(show_spinner=False)
def get_engine():
    url = _secret("DATABASE_URL")
    if url:
        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql://", 1)
        engine = create_engine(url, pool_pre_ping=True)
    else:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        engine = create_engine(f"sqlite:///{DEFAULT_DB}", connect_args={"check_same_thread": False})
    metadata.create_all(engine)
    _seed(engine)
    sync_builtin_documents(engine)
    return engine


def _seed(engine):
    today = dt.date.today().isoformat()
    with engine.begin() as c:
        if c.execute(select(func.count()).select_from(contacts)).scalar() == 0:
            c.execute(insert(contacts), [
                dict(name=n, number=num, category=cat, province=prov or "", description=d,
                     verified=v, verified_on="2026-12-20" if v else "")
                for n, num, cat, prov, d, v in seed_data.CONTACTS])
        if c.execute(select(func.count()).select_from(faqs)).scalar() == 0:
            c.execute(insert(faqs), [dict(question=q, answer=a, category=cat, source=s)
                                     for q, a, cat, s in seed_data.FAQS])
        # Older versions shipped sample "demo" alerts: remove them.
        c.execute(delete(alerts).where(alerts.c.is_demo == 1))


def parse_markdown_doc(text):
    """Split a knowledge-base markdown file into (front_matter_dict, body)."""
    meta = {}
    body = text
    if text.startswith("---"):
        parts = text.split("---", 2)
        if len(parts) == 3:
            for line in parts[1].strip().splitlines():
                if ":" in line:
                    k, v = line.split(":", 1)
                    meta[k.strip()] = v.strip()
            body = parts[2].strip()
    return meta, body


def sync_builtin_documents(engine):
    """Load every file in data/knowledge_base that is not in the database yet."""
    if not KB_DIR.exists():
        return
    with engine.begin() as c:
        existing = {r[0] for r in c.execute(select(documents.c.filename).where(documents.c.source_type == "builtin"))}
        rows = []
        for f in sorted(KB_DIR.glob("*.md")) + sorted(KB_DIR.glob("*.txt")):
            if f.name in existing:
                continue
            meta, body = parse_markdown_doc(f.read_text(encoding="utf-8"))
            rows.append(dict(title=meta.get("title", f.stem.replace("_", " ").title()), filename=f.name,
                             authority=meta.get("authority", "ReliefReady knowledge base"),
                             disaster=meta.get("disaster", "general"), region=meta.get("region", "Nationwide"),
                             language="English", status="approved", source_type="builtin", content=body,
                             created_at=dt.datetime.utcnow()))
        if rows:
            c.execute(insert(documents), rows)


# ---------------------------------------------------------------- helpers
def fetch(table, *where, order_by=None):
    eng = get_engine()
    q = select(table)
    for w in where:
        q = q.where(w)
    if order_by is not None:
        q = q.order_by(order_by)
    with eng.connect() as c:
        return [dict(r._mapping) for r in c.execute(q)]


def add(table, **values):
    with get_engine().begin() as c:
        res = c.execute(insert(table).values(**values))
        return res.inserted_primary_key[0] if res.inserted_primary_key else None


def change(table, row_id, **values):
    with get_engine().begin() as c:
        c.execute(update(table).where(table.c.id == row_id).values(**values))


def remove(table, row_id):
    with get_engine().begin() as c:
        c.execute(delete(table).where(table.c.id == row_id))


def replace_all(table, rows):
    """Replace a small table's rows (used by the admin editors)."""
    with get_engine().begin() as c:
        c.execute(delete(table))
        if rows:
            c.execute(insert(table), rows)


def docs_signature():
    """Changes whenever approved documents change, so the search index rebuilds."""
    with get_engine().connect() as c:
        r = c.execute(select(func.count(), func.max(documents.c.id), func.sum(documents.c.id))
                      .where(documents.c.status == "approved")).one()
    return f"{r[0]}-{r[1]}-{r[2]}"


def stats():
    with get_engine().connect() as c:
        n_docs = c.execute(select(func.count()).select_from(documents).where(documents.c.status == "approved")).scalar()
        n_pending = c.execute(select(func.count()).select_from(documents).where(documents.c.status == "pending")).scalar()
        n_q = c.execute(select(func.count()).select_from(questions)).scalar()
        n_unans = c.execute(select(func.count()).select_from(questions).where(questions.c.answered == 0)).scalar()
        n_rated = c.execute(select(func.count()).select_from(questions).where(questions.c.rating.is_not(None))).scalar()
        n_good = c.execute(select(func.count()).select_from(questions).where(questions.c.rating == 1)).scalar()
        today = dt.datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
        n_today = c.execute(select(func.count()).select_from(questions).where(questions.c.created_at >= today)).scalar()
        n_yday = c.execute(select(func.count()).select_from(questions).where(
            questions.c.created_at >= today - dt.timedelta(days=1), questions.c.created_at < today)).scalar()
        n_alerts = c.execute(select(func.count()).select_from(alerts).where(alerts.c.active == 1)).scalar()
        n_contacts = c.execute(select(func.count()).select_from(contacts)).scalar()
    return dict(docs=n_docs, pending=n_pending, questions=n_q, today=n_today, yesterday=n_yday,
                alerts=n_alerts, contacts=n_contacts,
                unanswered=round(100 * n_unans / n_q) if n_q else 0,
                helpful=round(100 * n_good / n_rated) if n_rated else None)

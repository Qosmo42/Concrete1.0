"""Lexical retrieval over published curriculum passages using SQLite FTS5 (BM25).

Why FTS5 and not embeddings (for now): zero extra services, no model download,
works offline, handles French accents and Arabic via unicode61 + remove_diacritics.
The trade-off is no semantic matching (synonyms, paraphrases). The interface below
(`index_*`, `search`) is deliberately small so a vector backend can replace it.
"""
from dataclasses import asdict, dataclass

from sqlalchemy import text as sql

from ..extensions import db
from ..models import Chunk, Document, Lesson
from .chunking import split_text
from .text import fold, keywords

# A query is "covered" when the retrieved passages contain at least this share of
# its keywords. Below it, we tell the student the knowledge base is insufficient.
MIN_COVERAGE = 0.5


def ensure_fts() -> None:
    db.session.execute(sql(
        "CREATE VIRTUAL TABLE IF NOT EXISTS chunk_fts USING fts5("
        "text, chunk_id UNINDEXED, tokenize='unicode61 remove_diacritics 2')"
    ))
    db.session.commit()


def _insert(chunks: list[Chunk]) -> None:
    db.session.flush()
    for c in chunks:
        db.session.execute(sql("INSERT INTO chunk_fts(text, chunk_id) VALUES (:t, :id)"),
                           {"t": fold(c.text), "id": c.id})


def _delete(chunk_ids: list[int]) -> None:
    for cid in chunk_ids:
        db.session.execute(sql("DELETE FROM chunk_fts WHERE chunk_id = :id"), {"id": cid})


def index_document_pages(document: Document, pages) -> int:
    remove_document(document)
    chunks = []
    for page in pages:
        for i, passage in enumerate(split_text(page.text)):
            chunks.append(Chunk(document_id=document.id, page=page.number, position=i, text=passage))
    db.session.add_all(chunks)
    _insert(chunks)
    return len(chunks)


def remove_document(document: Document) -> None:
    ids = [c.id for c in Chunk.query.filter_by(document_id=document.id).all()]
    _delete(ids)
    Chunk.query.filter_by(document_id=document.id).delete()


def index_lesson(lesson: Lesson) -> int:
    remove_lesson(lesson)
    body = "\n\n".join(p for p in (lesson.summary, lesson.content) if p and p.strip())
    if not body:
        # A title alone is not course content: indexing it would let the assistant "cite"
        # a lesson that teaches nothing. Lessons can get their text from linked PDFs instead.
        return 0
    chunks = [Chunk(lesson_id=lesson.id, position=i, text=t)
              for i, t in enumerate(split_text(f"{lesson.title}\n\n{body}"))]
    db.session.add_all(chunks)
    _insert(chunks)
    return len(chunks)


def remove_lesson(lesson: Lesson) -> None:
    ids = [c.id for c in Chunk.query.filter_by(lesson_id=lesson.id).all()]
    _delete(ids)
    Chunk.query.filter_by(lesson_id=lesson.id).delete()


@dataclass
class Source:
    label: str           # "S1", "S2", ... used for in-answer citations
    chunk_id: int
    title: str
    kind: str            # "document" | "lesson"
    ref_id: int
    page: int | None
    verified: bool
    excerpt: str
    score: float
    origin: str = "staff"   # "ai_draft" = built-in library written by AI, shown as such

    def to_dict(self):
        return asdict(self)


@dataclass
class RetrievalResult:
    sources: list[Source]
    query_terms: list[str]
    coverage: float

    @property
    def sufficient(self) -> bool:
        return bool(self.sources) and self.coverage >= MIN_COVERAGE


def _chunk_subject(chunk: Chunk) -> str | None:
    """v11: subject of a passage (lesson → chapter → subject; document → its subject tag)."""
    from .subjects import subject_of
    if chunk.document_id:
        return chunk.document.subject_slug if chunk.document else None
    lesson = db.session.get(Lesson, chunk.lesson_id) if chunk.lesson_id else None
    return subject_of(lesson) or "svt"


def search(query: str, top_k: int = 6, lesson_id: int | None = None, subject: str | None = None) -> RetrievalResult:
    terms = keywords(query)
    if not terms:
        return RetrievalResult([], [], 0.0)

    # Quote every term (FTS5 syntax safety) and OR them; BM25 ranks multi-term hits higher.
    match = " OR ".join('"' + t.replace('"', "") + '"' for t in terms)
    rows = db.session.execute(sql(
        "SELECT chunk_id, bm25(chunk_fts) AS score FROM chunk_fts "
        "WHERE chunk_fts MATCH :q ORDER BY score LIMIT :lim"
    ), {"q": match, "lim": top_k * 5}).all()

    sources: list[Source] = []
    for chunk_id, score in rows:
        chunk = db.session.get(Chunk, chunk_id)
        source = _visible_source(chunk, score)
        if source is None:
            continue
        if lesson_id and not _belongs_to_lesson(chunk, lesson_id):
            continue
        if subject and _chunk_subject(chunk) != subject:
            continue
        source.label = f"S{len(sources) + 1}"
        sources.append(source)
        if len(sources) >= top_k:
            break

    found = set()
    for s in sources:
        folded = fold(db.session.get(Chunk, s.chunk_id).text)
        found.update(t for t in terms if t in folded)
    coverage = len(found) / len(terms)
    return RetrievalResult(sources, terms, round(coverage, 2))


def lesson_passages(lesson_id: int, limit: int = 8) -> RetrievalResult:
    """All visible passages of one lesson, in reading order (lesson text, then linked PDFs).

    Used for lesson-scoped requests such as "summarise this lesson", where keyword search
    would only match the passages that happen to repeat the lesson title.
    """
    lesson_chunks = Chunk.query.filter_by(lesson_id=lesson_id).order_by(Chunk.position).all()
    doc_chunks = (Chunk.query.join(Document, Chunk.document_id == Document.id)
                  .filter(Document.lesson_id == lesson_id)
                  .order_by(Document.id, Chunk.page, Chunk.position).all())
    sources: list[Source] = []
    for chunk in lesson_chunks + doc_chunks:
        source = _visible_source(chunk, 0.0)
        if source is None:
            continue
        source.label = f"S{len(sources) + 1}"
        sources.append(source)
        if len(sources) >= limit:
            break
    return RetrievalResult(sources, [], 1.0 if sources else 0.0)


def lesson_index_report(lesson: Lesson) -> dict:
    """What the assistant can actually read for a lesson (for the admin screen)."""
    chunks = Chunk.query.filter_by(lesson_id=lesson.id).order_by(Chunk.position).all()
    docs = Document.query.filter_by(lesson_id=lesson.id).all()
    return {
        "lesson_chunks": len(chunks),
        "lesson_chars": sum(len(c.text) for c in chunks),
        "documents": [{"id": d.id, "title": d.title, "status": d.status, "published": d.published,
                       "verified": d.verified, "chunk_count": len(d.chunks)} for d in docs],
        "usable": bool(chunks) or any(d.status == "ready" and d.published for d in docs),
    }


def _belongs_to_lesson(chunk: Chunk, lesson_id: int) -> bool:
    return chunk.lesson_id == lesson_id or (chunk.document and chunk.document.lesson_id == lesson_id)


def _visible_source(chunk: Chunk | None, score: float) -> Source | None:
    """Only published material is ever shown to students or sent to the model."""
    if chunk is None:
        return None
    excerpt = chunk.text if len(chunk.text) <= 1200 else chunk.text[:1200] + "…"
    if chunk.document_id:
        doc = chunk.document
        if not (doc and doc.published and doc.status == "ready"):
            return None
        return Source("", chunk.id, doc.title, "document", doc.id, chunk.page, doc.verified, excerpt, score)
    lesson = db.session.get(Lesson, chunk.lesson_id) if chunk.lesson_id else None
    if not (lesson and lesson.published):
        return None
    return Source("", chunk.id, lesson.title, "lesson", lesson.id, None, lesson.verified, excerpt, score,
                  lesson.origin or "staff")

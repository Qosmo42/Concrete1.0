import base64
import io
import math
import re
import time
from typing import Any

import psycopg
from docx import Document as DocxDocument
from pypdf import PdfReader

from .gateway import DATABASE_URL, ProviderGateway


def parse_document_bytes(filename: str, content_b64: str) -> str:
    raw = base64.b64decode(content_b64)
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else "txt"
    if ext == "pdf":
        reader = PdfReader(io.BytesIO(raw))
        if getattr(reader, "is_encrypted", False):
            try:
                reader.decrypt("")
            except Exception as exc:
                raise ValueError("PDF 文件受密码保护，无法直接提取文本") from exc
        pages = [(page.extract_text() or "").replace("\x00", "") for page in reader.pages]
        return "\n\n".join(p.strip() for p in pages if p.strip())
    if ext == "docx":
        doc = DocxDocument(io.BytesIO(raw))
        paras = [
            p.text.replace("\x00", "").strip()
            for p in doc.paragraphs
            if p.text and p.text.replace("\x00", "").strip()
        ]
        return "\n\n".join(paras)
    # md, txt, json, csv, html fallback
    try:
        return raw.decode("utf-8").replace("\x00", "")
    except UnicodeDecodeError:
        return raw.decode("gb18030", errors="ignore").replace("\x00", "")


def _format_chunk_with_heading(heading: str, body: str) -> str:
    trimmed = body.strip()
    if not heading:
        return trimmed
    prefix = f"【{heading}】"
    if trimmed.startswith(prefix):
        return trimmed
    return f"{prefix}\n{trimmed}"


def _split_long_piece(text: str, max_len: int, overlap: int) -> list[str]:
    cleaned = text.strip()
    if not cleaned:
        return []
    if len(cleaned) <= max_len:
        return [cleaned]

    safe_overlap = max(0, min(overlap, max_len // 2))
    pieces: list[str] = []
    start = 0
    n = len(cleaned)
    while start < n:
        end = min(n, start + max_len)
        if end < n:
            # Prefer snapping to sentence punctuation near the end of window
            window_floor = start + max(int(max_len * 0.65), 60)
            snap = -1
            for idx in range(end - 1, window_floor - 1, -1):
                if cleaned[idx] in "。！？；.!?\n":
                    snap = idx + 1
                    break
            if snap > start:
                end = snap
        piece = cleaned[start:end].strip()
        if piece:
            pieces.append(piece)
        if end >= n:
            break
        next_start = max(start + 1, end - safe_overlap)
        start = next_start
    return pieces


def split_programmatic_chunks(
    text: str,
    strategy: str = "heading_paragraph",
    max_len: int = 460,
    overlap: int = 60,
    delimiter: str = "\n\n",
) -> list[dict[str, Any]]:
    cleaned = text.replace("\x00", "").replace("\r\n", "\n").strip()
    if not cleaned:
        return []

    max_len = max(120, min(4000, int(max_len or 460)))
    overlap = max(0, min(max_len // 2, int(overlap if overlap is not None else 60)))

    if strategy == "none":
        return [
            {
                "chunkIndex": 1,
                "sectionTitle": "",
                "content": cleaned,
                "charCount": len(cleaned),
            }
        ]

    if strategy == "fixed_window":
        raw_pieces = _split_long_piece(cleaned, max_len, overlap)
        return [
            {
                "chunkIndex": i + 1,
                "sectionTitle": "",
                "content": p,
                "charCount": len(p),
            }
            for i, p in enumerate(raw_pieces)
        ]

    if strategy == "delimiter":
        unescaped_delim = (
            (delimiter or "\n\n")
            .replace("\\r\\n", "\n")
            .replace("\\n", "\n")
            .replace("\\t", "\t")
        )
        if not unescaped_delim:
            unescaped_delim = "\n\n"
        parts = [p.strip() for p in cleaned.split(unescaped_delim) if p.strip()]
        chunks: list[dict[str, Any]] = []
        idx = 1
        for part in parts:
            for sub in _split_long_piece(part, max_len, overlap):
                chunks.append(
                    {
                        "chunkIndex": idx,
                        "sectionTitle": "",
                        "content": sub,
                        "charCount": len(sub),
                    }
                )
                idx += 1
        return chunks or [
            {"chunkIndex": 1, "sectionTitle": "", "content": cleaned[:max_len], "charCount": len(cleaned[:max_len])}
        ]

    # Default: heading_paragraph (Markdown heading + paragraph adaptive packing, ignoring # inside code fences)
    sections: list[tuple[str, str]] = []
    current_heading = ""
    current_lines: list[str] = []
    in_fence = False

    for line in cleaned.split("\n"):
        stripped = line.strip()
        if stripped.startswith("```") or stripped.startswith("~~~"):
            in_fence = not in_fence
            current_lines.append(line)
            continue
        if not in_fence and re.match(r"^#{1,4}\s+.+", stripped):
            if current_lines:
                sections.append((current_heading, "\n".join(current_lines).strip()))
                current_lines = []
            current_heading = re.sub(r"^#{1,4}\s+", "", stripped)
        else:
            current_lines.append(line)
    if current_lines:
        sections.append((current_heading, "\n".join(current_lines).strip()))

    chunks = []
    idx = 1
    for heading, body in sections:
        if not body:
            if heading:
                content = f"【{heading}】"
                chunks.append(
                    {"chunkIndex": idx, "sectionTitle": heading, "content": content, "charCount": len(content)}
                )
                idx += 1
            continue
        paragraphs = [p.strip() for p in re.split(r"\n{2,}", body) if p.strip()]
        buf = ""
        for para in paragraphs:
            candidate = f"{buf}\n\n{para}".strip() if buf else para
            if len(candidate) <= max_len:
                buf = candidate
                continue
            if buf:
                content = _format_chunk_with_heading(heading, buf)
                chunks.append(
                    {"chunkIndex": idx, "sectionTitle": heading, "content": content, "charCount": len(content)}
                )
                idx += 1
                buf = ""
            if len(para) <= max_len:
                buf = para
            else:
                for piece in _split_long_piece(para, max_len, overlap):
                    content = _format_chunk_with_heading(heading, piece)
                    chunks.append(
                        {"chunkIndex": idx, "sectionTitle": heading, "content": content, "charCount": len(content)}
                    )
                    idx += 1
        if buf:
            content = _format_chunk_with_heading(heading, buf)
            chunks.append(
                {"chunkIndex": idx, "sectionTitle": heading, "content": content, "charCount": len(content)}
            )
            idx += 1

    return chunks or [
        {"chunkIndex": 1, "sectionTitle": "", "content": cleaned[:max_len], "charCount": len(cleaned[:max_len])}
    ]


def split_semantic_chunks(text: str, max_len: int = 460, overlap: int = 60) -> list[dict[str, Any]]:
    return split_programmatic_chunks(
        text=text,
        strategy="heading_paragraph",
        max_len=max_len,
        overlap=overlap,
    )


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na <= 1e-12 or nb <= 1e-12:
        return 0.0
    return max(-1.0, min(1.0, dot / (na * nb)))


def _split_into_atomic_units(body: str, max_unit_len: int) -> list[str]:
    """Split section body into sentence/clause units while keeping fenced code blocks intact."""
    blocks: list[str] = []
    pos = 0
    for m in re.finditer(r"```[\s\S]*?```", body):
        before = body[pos : m.start()].strip()
        if before:
            blocks.append(before)
        code_block = m.group(0).strip()
        if code_block:
            blocks.append(code_block)
        pos = m.end()
    tail = body[pos:].strip()
    if tail:
        blocks.append(tail)

    raw_units: list[str] = []
    for blk in blocks:
        if blk.startswith("```"):
            raw_units.extend(_split_long_piece(blk, max_unit_len, 40))
            continue
        paras = [p.strip() for p in re.split(r"\n{2,}", blk) if p.strip()]
        for para in paras:
            # Split paragraph by sentence endings or line breaks
            sents = [
                s.strip()
                for s in re.split(r"(?<=[。！？；!?;])\s*|\n+", para)
                if s and s.strip()
            ]
            for s in sents:
                if len(s) > max_unit_len:
                    raw_units.extend(_split_long_piece(s, max_unit_len, 40))
                else:
                    raw_units.append(s)

    # Merge tiny fragments (< 20 chars, e.g. list headers or short labels) into adjacent sentence
    merged: list[str] = []
    carry = ""
    for u in raw_units:
        candidate = f"{carry}\n{u}".strip() if carry else u
        if len(candidate) < 22:
            carry = candidate
        else:
            merged.append(candidate)
            carry = ""
    if carry:
        if merged and len(merged[-1]) + 1 + len(carry) <= max_unit_len:
            merged[-1] = f"{merged[-1]}\n{carry}"
        else:
            merged.append(carry)
    return merged


async def split_model_semantic_chunks(
    gateway: ProviderGateway,
    tenant_id: str,
    text: str,
    site_id: str | None = None,
    max_len: int = 520,
    min_len: int = 80,
    semantic_threshold: float = 0.72,
) -> dict[str, Any]:
    """Embedding-driven semantic boundary chunking: uses the configured Embedding Model
    to detect semantic topic transitions between adjacent sentence windows."""
    start_ts = time.perf_counter()
    cleaned = text.replace("\x00", "").replace("\r\n", "\n").strip()
    runtime = gateway.resolver.get_active_embedding_runtime(tenant_id, site_id)
    if not runtime.get("configured"):
        return {
            "ok": False,
            "configured": False,
            "code": "EMBEDDING_NOT_CONFIGURED",
            "error": "尚未配置向量化模型，请先完成向量化模型配置后再执行模型切片",
            "chunks": [],
        }

    if not cleaned:
        return {
            "ok": True,
            "configured": True,
            "embeddingModel": f"{runtime.get('providerName')}:{runtime.get('model')}",
            "chunks": [],
            "latencyMs": 0,
        }

    max_len = max(160, min(4000, int(max_len or 520)))
    min_len = max(40, min(max_len // 2, int(min_len or 80)))
    semantic_threshold = max(0.35, min(0.95, float(semantic_threshold or 0.72)))

    # Parse top-level Markdown headings as structural anchors (ignoring # inside fenced code blocks)
    sections: list[tuple[str, list[str]]] = []
    current_heading = ""
    current_lines: list[str] = []
    in_fence = False
    for line in cleaned.split("\n"):
        stripped = line.strip()
        if stripped.startswith("```") or stripped.startswith("~~~"):
            in_fence = not in_fence
            current_lines.append(line)
            continue
        if not in_fence and re.match(r"^#{1,3}\s+.+", stripped):
            if current_lines:
                units = _split_into_atomic_units("\n".join(current_lines).strip(), max_len)
                if units:
                    sections.append((current_heading, units))
                current_lines = []
            current_heading = re.sub(r"^#{1,3}\s+", "", stripped)
        else:
            current_lines.append(line)
    if current_lines:
        units = _split_into_atomic_units("\n".join(current_lines).strip(), max_len)
        if units:
            sections.append((current_heading, units))

    if not sections:
        sections = [("", [cleaned[:max_len]])]

    # Cap total atomic units for very large documents by coalescing short adjacent sentences
    total_raw_units = sum(len(u_list) for _, u_list in sections)
    if total_raw_units > 200:
        target_unit_floor = min(max_len // 2, max(120, len(cleaned) // 180))
        coalesced_sections: list[tuple[str, list[str]]] = []
        for heading, units in sections:
            packed: list[str] = []
            buf = ""
            for u in units:
                cand = f"{buf}\n{u}".strip() if buf else u
                if buf and len(cand) > max_len:
                    packed.append(buf)
                    buf = u
                elif len(cand) < target_unit_floor:
                    buf = cand
                else:
                    packed.append(cand)
                    buf = ""
            if buf:
                if packed and len(packed[-1]) + 1 + len(buf) <= max_len:
                    packed[-1] = f"{packed[-1]}\n{buf}"
                else:
                    packed.append(buf)
            if packed:
                coalesced_sections.append((heading, packed))
        if coalesced_sections:
            sections = coalesced_sections

    # Embed each atomic sentence/unit cleanly (no cross-boundary bleeding!)
    flat_units: list[str] = []
    section_ranges: list[tuple[str, list[str], int, int]] = []
    for heading, units in sections:
        s_idx = len(flat_units)
        for u in units:
            flat_units.append(u[:480])
        e_idx = len(flat_units)
        section_ranges.append((heading, units, s_idx, e_idx))

    # Batch embed atomic units (cap per call to 32)
    all_vectors: list[list[float]] = []
    embed_model_name: str | None = None
    orig_dim = 0
    for b_start in range(0, len(flat_units), 32):
        sub_units = flat_units[b_start : b_start + 32]
        res = await gateway.embed_texts(tenant_id, sub_units, site_id=site_id)
        if not res or not res.get("vectors") or len(res["vectors"]) != len(sub_units):
            return {
                "ok": False,
                "configured": True,
                "code": "EMBEDDING_CALL_FAILED",
                "error": "调用向量化模型失败，请检查向量化模型的 API Key、Base URL 与模型名称是否有效",
                "chunks": [],
            }
        all_vectors.extend(res["vectors"])
        embed_model_name = res.get("model")
        orig_dim = int(res.get("origDim") or 0)

    def _blend_vec(v_main: list[float], v_ctx: list[float] | None, ctx_weight: float = 0.25) -> list[float]:
        if not v_ctx or len(v_main) != len(v_ctx):
            return v_main
        w_main = 1.0 - ctx_weight
        return [a * w_main + b * ctx_weight for a, b in zip(v_main, v_ctx)]

    # Compute boundary cosine similarity strictly separating left (<= i) vs right (>= i+1)
    all_adj_sims: list[float] = []
    section_sims_list: list[tuple[str, list[str], list[float]]] = []
    for heading, units, s_idx, e_idx in section_ranges:
        vecs = all_vectors[s_idx:e_idx]
        sims: list[float] = []
        for i in range(len(vecs) - 1):
            left_vec = _blend_vec(vecs[i], vecs[i - 1] if i > 0 else None, 0.25)
            right_vec = _blend_vec(vecs[i + 1], vecs[i + 2] if i + 2 < len(vecs) else None, 0.25)
            sims.append(_cosine_similarity(left_vec, right_vec))
        all_adj_sims.extend(sims)
        section_sims_list.append((heading, units, sims))

    effective_threshold = semantic_threshold
    if len(all_adj_sims) >= 4:
        sorted_sims = sorted(all_adj_sims)
        # Map user threshold [0.45..0.90] to quantile [0.15..0.65] for cross-model calibration
        q_ratio = max(0.12, min(0.68, (semantic_threshold - 0.40) / 0.55 * 0.56 + 0.12))
        q_idx = min(len(sorted_sims) - 1, max(0, int(len(sorted_sims) * q_ratio)))
        quantile_sim = sorted_sims[q_idx]
        effective_threshold = round(semantic_threshold * 0.52 + quantile_sim * 0.48, 4)

    chunks: list[dict[str, Any]] = []
    chunk_idx = 1
    for heading, units, sims in section_sims_list:
        buf_units: list[str] = []
        buf_sims: list[float] = []

        def flush_buf() -> None:
            nonlocal chunk_idx, buf_units, buf_sims
            if not buf_units:
                return
            joined = "\n".join(buf_units).strip()
            if joined:
                content = _format_chunk_with_heading(heading, joined)
                cohesion = round(sum(buf_sims) / len(buf_sims), 2) if buf_sims else 0.92
                chunks.append(
                    {
                        "chunkIndex": chunk_idx,
                        "sectionTitle": heading,
                        "content": content,
                        "charCount": len(content),
                        "semanticScore": max(0.35, min(0.99, cohesion)),
                    }
                )
                chunk_idx += 1
            buf_units = []
            buf_sims = []

        for i, unit in enumerate(units):
            current_text = "\n".join(buf_units)
            candidate_len = (len(current_text) + 1 + len(unit)) if current_text else len(unit)
            if buf_units and candidate_len > max_len:
                flush_buf()

            buf_units.append(unit)
            current_len = len("\n".join(buf_units))

            if i < len(sims):
                next_sim = sims[i]
                if current_len >= min_len and next_sim < effective_threshold:
                    flush_buf()
                else:
                    buf_sims.append(next_sim)

        flush_buf()

    latency_ms = int((time.perf_counter() - start_ts) * 1000)
    return {
        "ok": True,
        "configured": True,
        "embeddingModel": embed_model_name,
        "origDim": orig_dim,
        "effectiveThreshold": effective_threshold,
        "latencyMs": latency_ms,
        "chunks": chunks,
    }


_CN_STOP_BIGRAMS = {
    "请问", "什么", "哪些", "怎么", "如何", "可以", "能否", "是否", "一下", "我们",
    "你们", "他们", "这个", "那个", "这些", "那些", "需要", "想要",
    "了解", "咨询", "或者", "以及", "关于", "的话", "就是", "还是",
}


def _tokenize(text: str) -> list[str]:
    runs = re.findall(r"[A-Za-z0-9_\-\.]+|[\u4e00-\u9fff]{2,}", text.lower())
    seen: list[str] = []
    for run in runs:
        if re.match(r"^[a-z0-9_\-\.]+$", run):
            if len(run) >= 2 and run not in seen:
                seen.append(run)
        else:
            # For Chinese text without spaces, emit 2-char bigrams (skipping trivial stopwords)
            # so queries like "产品有哪些版本和报价" match "版本", "报价", "产品" accurately.
            if len(run) <= 4 and run not in _CN_STOP_BIGRAMS and run not in seen:
                seen.append(run)
            for i in range(len(run) - 1):
                bg = run[i : i + 2]
                if bg not in _CN_STOP_BIGRAMS and bg not in seen:
                    seen.append(bg)
    return seen[:24]


def _vector_literal(vec: list[float]) -> str:
    return "[" + ",".join(f"{x:.6f}" for x in vec) + "]"


async def hybrid_search_chunks(
    gateway: ProviderGateway,
    tenant_id: str,
    query: str,
    site_id: str | None = None,
    audience: str | None = None,
    top_k: int = 5,
    include_published_faqs: bool = True,
) -> tuple[list[dict[str, Any]], str]:
    tokens = _tokenize(query)
    q_lower = query.lower()

    # Try vector embedding if embedding route is configured
    embed_res = await gateway.embed_texts(tenant_id, [query], site_id=site_id)
    query_vec: list[float] | None = None
    embed_model: str | None = None
    if embed_res and embed_res.get("vectors"):
        query_vec = embed_res["vectors"][0]
        embed_model = embed_res.get("model")

    where_base = ["kc.tenant_id = %s"]
    filter_params: list[Any] = [tenant_id]
    if site_id:
        where_base.append("(%s::uuid = ANY(kc.site_ids) OR cardinality(kc.site_ids) = 0)")
        filter_params.append(site_id)
    if audience == "public":
        where_base.append("kc.audience = 'public'")
    where_sql = " AND ".join(where_base)

    candidates: dict[str, dict[str, Any]] = {}
    vec_rank_map: dict[str, int] = {}
    vec_sim_map: dict[str, float] = {}
    used_vector = False

    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            # 1. Vector HNSW Top-20 (strictly scoped to matching embedding_model)
            if query_vec and embed_model:
                vec_lit = _vector_literal(query_vec)
                cur.execute(
                    f"""
                    SELECT
                        kc.id::text, kc.source_id::text, ks.title, kc.site_ids::text[],
                        kc.audience, kc.content,
                        GREATEST(0.0, 1.0 - (kc.embedding <=> %s::vector)) AS vec_sim
                    FROM knowledge_chunks kc
                    JOIN knowledge_sources ks ON ks.id = kc.source_id
                    WHERE {where_sql}
                      AND kc.embedding IS NOT NULL
                      AND kc.embedding_model = %s
                    ORDER BY kc.embedding <=> %s::vector ASC
                    LIMIT 20
                    """,
                    [vec_lit, *filter_params, embed_model, vec_lit],
                )
                vec_rows = cur.fetchall()
                if vec_rows:
                    used_vector = True
                    for rank, r in enumerate(vec_rows, start=1):
                        cid = r[0]
                        vec_rank_map[cid] = rank
                        vec_sim_map[cid] = float(r[6] or 0.0)
                        candidates[cid] = {
                            "chunkId": cid,
                            "sourceId": r[1],
                            "sourceTitle": r[2] or "",
                            "sourceType": "knowledge",
                            "siteIds": r[3] or [],
                            "audience": r[4],
                            "content": r[5] or "",
                            "bm25Raw": 0.0,
                            "trgmRaw": 0.0,
                        }

            # 2. BM25 + pg_trgm + Chinese-bigram candidate boost Top-60
            token_patterns = [f"%{t}%" for t in tokens[:10]]
            cur.execute(
                f"""
                SELECT
                    kc.id::text, kc.source_id::text, ks.title, kc.site_ids::text[],
                    kc.audience, kc.content,
                    COALESCE(ts_rank(kc.tsv, plainto_tsquery('simple', %s)), 0) AS bm25,
                    COALESCE(similarity(kc.content, %s), 0) AS trgm
                FROM knowledge_chunks kc
                JOIN knowledge_sources ks ON ks.id = kc.source_id
                WHERE {where_sql}
                ORDER BY
                    (COALESCE(ts_rank(kc.tsv, plainto_tsquery('simple', %s)), 0) * 2.0 +
                     COALESCE(similarity(kc.content, %s), 0) +
                     CASE WHEN cardinality(%s::text[]) > 0
                               AND (ks.title || ' ' || kc.content) ILIKE ANY(%s::text[])
                          THEN 0.35 ELSE 0.0 END) DESC,
                    kc.created_at DESC
                LIMIT 60
                """,
                [query, query, *filter_params, query, query, token_patterns, token_patterns],
            )
            lex_rows = cur.fetchall()
            for r in lex_rows:
                cid = r[0]
                if cid not in candidates:
                    candidates[cid] = {
                        "chunkId": cid,
                        "sourceId": r[1],
                        "sourceTitle": r[2] or "",
                        "sourceType": "knowledge",
                        "siteIds": r[3] or [],
                        "audience": r[4],
                        "content": r[5] or "",
                        "bm25Raw": float(r[6] or 0.0),
                        "trgmRaw": float(r[7] or 0.0),
                    }
                else:
                    candidates[cid]["bm25Raw"] = float(r[6] or 0.0)
                    candidates[cid]["trgmRaw"] = float(r[7] or 0.0)

            # 3. Published FAQ documents direct retrieval (covers published FAQs not yet synced into knowledge_chunks)
            if include_published_faqs:
                existing_kb_source_ids = {
                    c["sourceId"] for c in candidates.values() if c.get("sourceId")
                }
                faq_where = ["fd.tenant_id = %s", "fd.status = 'published'"]
                faq_params: list[Any] = [tenant_id]
                if site_id:
                    faq_where.append("(fd.site_id = %s::uuid OR fd.site_id IS NULL)")
                    faq_params.append(site_id)
                if audience == "public":
                    faq_where.append("fd.audience = 'public'")
                faq_where_sql = " AND ".join(faq_where)
                try:
                    cur.execute(
                        f"""
                        SELECT
                            fd.id::text, fd.question, fd.answer_md, fd.category,
                            fd.site_id::text, fd.audience, fd.knowledge_source_id::text,
                            COALESCE(similarity(fd.question || ' ' || fd.answer_md, %s), 0) AS trgm
                        FROM faq_documents fd
                        WHERE {faq_where_sql}
                        ORDER BY
                            (COALESCE(similarity(fd.question || ' ' || fd.answer_md, %s), 0) +
                             CASE WHEN cardinality(%s::text[]) > 0
                                       AND (fd.question || ' ' || fd.answer_md) ILIKE ANY(%s::text[])
                                  THEN 0.45 ELSE 0.0 END) DESC,
                            fd.question_hit_count DESC
                        LIMIT 20
                        """,
                        [query, *faq_params, query, token_patterns, token_patterns],
                    )
                    for fr in cur.fetchall():
                        ks_id = fr[6]
                        if ks_id and ks_id in existing_kb_source_ids:
                            continue
                        fid = f"faq:{fr[0]}"
                        question_txt = str(fr[1] or "").strip()
                        answer_txt = str(fr[2] or "").strip()
                        content_txt = f"问：{question_txt}\n答：{answer_txt[:900]}"
                        candidates[fid] = {
                            "chunkId": fid,
                            "sourceId": fr[0],
                            "sourceTitle": f"FAQ·{question_txt[:42]}",
                            "sourceType": "faq",
                            "siteIds": [fr[4]] if fr[4] else [],
                            "audience": fr[5] or "public",
                            "content": content_txt,
                            "bm25Raw": 0.0,
                            "trgmRaw": float(fr[7] or 0.0),
                        }
                except Exception:
                    # Roll back failed sub-query so connection exits cleanly
                    try:
                        conn.rollback()
                    except Exception:
                        pass

    # Compute lexical scores & RRF fusion (Chinese-bigram friendly saturating match + content/title boost)
    lex_list = []
    for cid, c in candidates.items():
        title_lower = c["sourceTitle"].lower()
        content_lower = c["content"].lower()
        haystack = f"{title_lower} {content_lower}"
        kw_hits = sum(1 for t in tokens if t in haystack)
        content_hits = sum(1 for t in tokens if t in content_lower)
        title_hits = sum(1 for t in tokens if t in title_lower)
        # For Chinese sliding bigrams, cross-word pairs naturally miss; normalize against effective signal count
        effective_denom = max(1.0, min(float(len(tokens)), max(2.5, len(tokens) * 0.45)))
        # Keep content hits dominant over title-only hits so sibling chunks rank by body relevance
        capped_title_hits = min(title_hits * 0.35, effective_denom * 0.35)
        weighted_hits = content_hits * 1.15 + capped_title_hits
        kw_ratio = min(1.0, weighted_hits / effective_denom)
        exact_bonus = 0.25 if q_lower in haystack else 0.0
        bm25_score = min(0.98, max(0.15, c["bm25Raw"] * 4.0 + kw_ratio * 0.78 + exact_bonus))
        trgm_score = min(
            0.98,
            max(0.15, c["trgmRaw"] * 1.8 + kw_ratio * 0.68 + (0.18 if content_hits > 0 else (0.10 if kw_hits > 0 else 0.04))),
        )
        c["bm25Score"] = round(bm25_score, 2)
        c["kwHits"] = kw_hits
        c["trgmScore"] = round(trgm_score, 2)
        lex_list.append((cid, bm25_score * 0.58 + trgm_score * 0.42))

    lex_list.sort(key=lambda x: x[1], reverse=True)
    lex_rank_map = {cid: idx for idx, (cid, _) in enumerate(lex_list, start=1)}

    scored: list[dict[str, Any]] = []
    for cid, c in candidates.items():
        bm25_s = c["bm25Score"]
        if used_vector and cid in vec_sim_map:
            vec_s = round(max(0.15, min(0.99, vec_sim_map[cid])), 2)
            rrf = (1.0 / (60 + vec_rank_map[cid])) + (1.0 / (60 + lex_rank_map.get(cid, 60)))
            fused = min(0.99, round(vec_s * 0.58 + bm25_s * 0.30 + min(0.12, rrf * 4.0), 2))
        else:
            vec_s = c["trgmScore"]
            fused = min(0.98, round(bm25_s * 0.48 + vec_s * 0.52, 2))
            if c["kwHits"] == 0 and c["trgmRaw"] < 0.04 and c["bm25Raw"] == 0:
                fused = min(fused, 0.41)

        scored.append(
            {
                "chunkId": cid,
                "sourceId": c["sourceId"],
                "sourceTitle": c["sourceTitle"],
                "sourceType": c.get("sourceType", "knowledge"),
                "siteIds": c["siteIds"],
                "audience": c["audience"],
                "content": c["content"],
                "score": round(max(0.22, fused), 2),
                "bm25Score": bm25_s,
                "vectorScore": vec_s,
            }
        )

    scored.sort(key=lambda x: x["score"], reverse=True)
    top_candidates = scored[: max(top_k, 12)]

    # Optional Rerank pass
    engine_label = "pgvector+bm25" if used_vector else "bm25+trgm-fallback"
    reranked = await gateway.rerank(
        tenant_id=tenant_id,
        query=query,
        documents=[c["content"] for c in top_candidates],
        top_n=top_k,
        site_id=site_id,
    )
    if reranked:
        reordered: list[dict[str, Any]] = []
        for idx, rel in reranked:
            if 0 <= idx < len(top_candidates):
                item = dict(top_candidates[idx])
                item["score"] = round(max(0.25, min(0.99, rel)), 2)
                reordered.append(item)
        if reordered:
            return reordered[:top_k], f"{engine_label}+rerank"

    return top_candidates[:top_k], engine_label


async def find_duplicate_chunk(
    gateway: ProviderGateway,
    tenant_id: str,
    question_text: str,
) -> tuple[str | None, float]:
    hits, _ = await hybrid_search_chunks(
        gateway=gateway,
        tenant_id=tenant_id,
        query=question_text,
        top_k=1,
        include_published_faqs=False,
    )
    if not hits:
        return None, 0.0
    return hits[0]["chunkId"], float(hits[0]["score"])

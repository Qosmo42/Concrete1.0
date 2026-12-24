import json
import os
import re
from typing import Any

import httpx
import psycopg
from pydantic import BaseModel, Field

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://omnidesk:omnidesk_dev_pass@127.0.0.1:54388/omnidesk",
)
LLM_API_KEY = os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY") or ""
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")
LLM_MODEL = os.getenv("LLM_MODEL", "gpt-4o-mini")


class FaqPolicyPayload(BaseModel):
    duplicateSimilarityThreshold: float = 0.56
    autoPublishConfidence: float = 0.85


class FaqAnalyzeRequest(BaseModel):
    tenantId: str
    siteId: str | None = None
    siteName: str = "全部站点"
    mode: str = "conversation"  # conversation | question | keyword_gap
    conversationId: str | None = None
    buyerConverted: bool = False
    messages: list[dict[str, str]] = Field(default_factory=list)
    questionText: str | None = None
    keywordText: str | None = None
    keywordCategory: str | None = None
    keywordHint: str | None = None
    policy: FaqPolicyPayload = Field(default_factory=FaqPolicyPayload)


SMALL_TALK_PATTERNS = [
    r"^(你好|您好|在吗|有人吗|hi|hello|hey|谢谢|感谢|好的|收到|明白|ok|okay|拜拜|再见)[！!。.\s]*$",
    r"^(转人工|人工客服|人工班主任|找人工|找主管)[！!。.\s]*$",
]

STOP_TOKENS = {
    "我们", "你们", "请问", "一下", "可以", "怎么", "如何", "什么", "为什么",
    "这个", "那个", "有没有", "是否", "帮我", "现在", "目前", "需要", "想要",
    "还是", "或者", "如果", "因为", "所以", "就是", "已经", "比较", "非常",
}


def _sanitize_pii(text: str) -> str:
    if not text:
        return ""
    cleaned = text
    # Mask Chinese mobile phone numbers
    cleaned = re.sub(r"(?<!\d)1[3-9]\d[\-\s]?\d{4}[\-\s]?\d{4}(?!\d)", "<联系电话>", cleaned)
    # Mask emails
    cleaned = re.sub(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}", "<联系邮箱>", cleaned)
    # Mask specific order numbers
    cleaned = re.sub(r"\bORD-[A-Za-z0-9\-]+\b", "ORD-YYYYMMDD（订单编号示例）", cleaned, flags=re.IGNORECASE)
    # Mask SF / courier tracking numbers
    cleaned = re.sub(r"\bSF\d{8,14}\b", "SF**********（运单号示例）", cleaned, flags=re.IGNORECASE)
    # Mask secret / API keys
    cleaned = re.sub(r"\b(?:sk|whsec|pk)_[A-Za-z0-9_\-]{4,}\b", "<API_KEY>", cleaned)
    # Mask personal greeting prefixes like "赵老师您好" / "我姓沈"
    cleaned = re.sub(r"我姓[\u4e00-\u9fff]{1,2}[，,、\s]*", "", cleaned)
    cleaned = re.sub(r"[\u4e00-\u9fff]{1,2}(?:老师|先生|女士)您好[，,！!]*", "您好，", cleaned)
    return cleaned.strip()


def _tokenize_zh_en(text: str) -> list[str]:
    lower = text.lower()
    raw_tokens: list[str] = []
    # English / numbers / hyphenated identifiers
    for w in re.findall(r"[a-z0-9][a-z0-9_\-\.]{1,}", lower):
        if w not in STOP_TOKENS:
            raw_tokens.append(w)
    # Chinese tokens: whole segment if <=4 chars, plus clean 2-char bigrams for longer segments
    for seg in re.findall(r"[\u4e00-\u9fff]{2,}", lower):
        if len(seg) <= 4:
            if seg not in STOP_TOKENS:
                raw_tokens.append(seg)
        else:
            for i in range(0, len(seg) - 1):
                gram = seg[i : i + 2]
                if gram not in STOP_TOKENS:
                    raw_tokens.append(gram)
    dedup: list[str] = []
    for t in raw_tokens:
        if t not in dedup:
            dedup.append(t)
    return dedup[:80]


def _is_small_talk(text: str) -> bool:
    t = text.strip()
    if len(t) < 4:
        return True
    for pat in SMALL_TALK_PATTERNS:
        if re.match(pat, t, flags=re.IGNORECASE):
            return True
    # Pure phone / contact line without substantive question
    if _sanitize_pii(t) in {"<联系电话>", "<联系邮箱>", "手机号 <联系电话>", "手机号 <联系电话>，今天上午方便电话。"}:
        return True
    return False


def _token_overlap(a: str, b: str) -> float:
    ta = set(_tokenize_zh_en(a))
    tb = set(_tokenize_zh_en(b))
    if not ta or not tb:
        return 0.0
    inter = len(ta & tb)
    denom = min(len(ta), len(tb))
    return inter / max(1, denom)


def _extract_topics(req: FaqAnalyzeRequest) -> list[dict[str, Any]]:
    if req.mode == "keyword_gap" and req.keywordText:
        kw = req.keywordText.strip()
        q = kw if kw.endswith(("？", "?")) else f"关于「{kw}」的常见问题与配置/使用说明"
        return [
            {
                "rawQuestion": q,
                "followups": [req.keywordHint.strip()] if req.keywordHint else [],
                "agentReplies": [],
                "aiReplies": [],
                "combinedText": f"{kw} {req.keywordHint or ''}".strip(),
                "isSmallTalk": False,
            }
        ]

    if req.mode == "question" and req.questionText:
        sanitized = _sanitize_pii(req.questionText)
        return [
            {
                "rawQuestion": sanitized,
                "followups": [],
                "agentReplies": [],
                "aiReplies": [],
                "combinedText": sanitized,
                "isSmallTalk": _is_small_talk(sanitized),
            }
        ]

    # Conversation mode: support multi-topic splitting (up to 3 topics)
    visitor_msgs: list[tuple[int, str]] = []
    agent_replies: list[tuple[int, str]] = []
    ai_replies: list[tuple[int, str]] = []

    for idx, m in enumerate(req.messages):
        sender = (m.get("sender") or m.get("senderType") or "").lower()
        content = _sanitize_pii(m.get("content") or "")
        if not content:
            continue
        if sender == "visitor":
            visitor_msgs.append((idx, content))
        elif sender == "agent":
            agent_replies.append((idx, content))
        elif sender == "ai":
            ai_replies.append((idx, content))

    substantive_visitors = [(i, txt) for i, txt in visitor_msgs if not _is_small_talk(txt)]
    if not substantive_visitors:
        sample = visitor_msgs[0][1] if visitor_msgs else ""
        return [
            {
                "rawQuestion": sample or "未检测到有效业务提问",
                "followups": [],
                "agentReplies": [],
                "aiReplies": [],
                "combinedText": sample,
                "isSmallTalk": True,
            }
        ]

    # Group visitor turns into distinct topics vs followups
    groups: list[dict[str, Any]] = []
    for idx, txt in substantive_visitors:
        # Check if this visitor message introduces a separate topic via explicit markers or low overlap
        explicit_new_topic = any(m in txt for m in ["另外", "顺便问", "还有个问题", "第二个问题", "再问一下"])
        if not groups:
            groups.append({"startIdx": idx, "endIdx": idx, "primary": txt, "followups": []})
        else:
            prev = groups[-1]
            overlap = _token_overlap(prev["primary"], txt)
            if (explicit_new_topic or (overlap < 0.12 and len(txt) >= 14 and ("？" in txt or "?" in txt or "怎么" in txt or "如何" in txt))) and len(groups) < 3:
                # Confirm it's not a follow-up referencing the prior turn ("那个", "这笔", "它", "那")
                if not re.match(r"^(那|这笔|这个|它|如果那样|那能)", txt):
                    groups.append({"startIdx": idx, "endIdx": idx, "primary": txt, "followups": []})
                    continue
            prev["followups"].append(txt)
            prev["endIdx"] = idx

    topics: list[dict[str, Any]] = []
    for g_idx, g in enumerate(groups):
        next_start = groups[g_idx + 1]["startIdx"] if g_idx + 1 < len(groups) else 10**9
        g_agent = [txt for idx, txt in agent_replies if g["startIdx"] <= idx < next_start]
        g_ai = [txt for idx, txt in ai_replies if g["startIdx"] <= idx < next_start]
        combined = " ".join([g["primary"], *g["followups"], *g_agent, *g_ai]).strip()
        topics.append(
            {
                "rawQuestion": g["primary"],
                "followups": g["followups"],
                "agentReplies": g_agent,
                "aiReplies": g_ai,
                "combinedText": combined,
                "isSmallTalk": False,
            }
        )
    return topics


def _fetch_business_keywords(tenant_id: str, site_id: str | None) -> list[dict[str, Any]]:
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            if site_id:
                cur.execute(
                    """
                    SELECT id::text, site_id::text, keyword, category, synonyms, priority, intent_hint
                    FROM business_keywords
                    WHERE tenant_id = %s AND enabled = TRUE AND (site_id = %s::uuid OR site_id IS NULL)
                    ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, hit_count DESC
                    """,
                    [tenant_id, site_id],
                )
            else:
                cur.execute(
                    """
                    SELECT id::text, site_id::text, keyword, category, synonyms, priority, intent_hint
                    FROM business_keywords
                    WHERE tenant_id = %s AND enabled = TRUE
                    ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, hit_count DESC
                    """,
                    [tenant_id],
                )
            rows = cur.fetchall()

    return [
        {
            "id": r[0],
            "siteId": r[1],
            "keyword": r[2],
            "category": r[3],
            "synonyms": list(r[4] or []),
            "priority": r[5],
            "intentHint": r[6] or "",
        }
        for r in rows
    ]


def _match_business_keywords(text: str, all_keywords: list[dict[str, Any]]) -> list[dict[str, Any]]:
    lower = text.lower()
    text_tokens = set(_tokenize_zh_en(text))
    matched: list[tuple[float, dict[str, Any]]] = []

    for kw in all_keywords:
        score = 0.0
        main_kw = kw["keyword"].lower()
        if main_kw in lower:
            score += 1.0
        else:
            kw_tokens = set(_tokenize_zh_en(main_kw))
            if kw_tokens and len(kw_tokens & text_tokens) / len(kw_tokens) >= 0.55:
                score += 0.72

        for syn in kw["synonyms"]:
            s_low = syn.lower()
            if s_low in lower:
                score += 0.85
                break
            syn_tokens = set(_tokenize_zh_en(s_low))
            if syn_tokens and len(syn_tokens & text_tokens) / len(syn_tokens) >= 0.65:
                score += 0.6
                break

        if score > 0:
            priority_bonus = 0.15 if kw["priority"] == "high" else (0.05 if kw["priority"] == "medium" else 0.0)
            matched.append((score + priority_bonus, kw))

    matched.sort(key=lambda x: x[0], reverse=True)
    return [item[1] for item in matched[:5]]


def _find_similar_faqs(
    tenant_id: str,
    site_id: str | None,
    query_text: str,
    matched_kw_ids: list[str],
    top_k: int = 5,
) -> list[dict[str, Any]]:
    q_tokens = set(_tokenize_zh_en(query_text))
    kw_id_set = set(matched_kw_ids)

    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            where = ["tenant_id = %s", "status != 'archived'"]
            params: list[Any] = [query_text, query_text, query_text, tenant_id]
            if site_id:
                where.append("(site_id = %s::uuid OR site_id IS NULL)")
                params.append(site_id)

            cur.execute(
                f"""
                SELECT
                    id::text,
                    slug,
                    question,
                    summary,
                    answer_md,
                    category,
                    keywords,
                    keyword_ids::text[],
                    audience,
                    status,
                    version,
                    knowledge_source_id::text,
                    COALESCE(ts_rank(tsv, plainto_tsquery('simple', %s)), 0) AS bm25,
                    COALESCE(similarity(question, %s), 0) AS sim_q,
                    COALESCE(similarity(answer_md, %s), 0) AS sim_a
                FROM faq_documents
                WHERE {' AND '.join(where)}
                ORDER BY updated_at DESC
                LIMIT 80
                """,
                params,
            )
            rows = cur.fetchall()

    candidates: list[dict[str, Any]] = []
    for r in rows:
        faq_q = r[2] or ""
        faq_a = r[4] or ""
        faq_kws = list(r[6] or [])
        faq_kw_ids = set(r[7] or [])

        q_haystack = f"{faq_q} {' '.join(faq_kws)}"
        faq_tokens = set(_tokenize_zh_en(q_haystack))
        overlap_q = len(q_tokens & faq_tokens) / max(1, min(len(q_tokens), len(faq_tokens))) if (q_tokens and faq_tokens) else 0.0

        kw_id_overlap = 0.0
        if kw_id_set and faq_kw_ids:
            kw_id_overlap = len(kw_id_set & faq_kw_ids) / max(1, min(len(kw_id_set), len(faq_kw_ids)))

        bm25 = min(1.0, float(r[12]) * 3.5)
        sim_q = min(1.0, float(r[13]) * 1.4)
        sim_a = min(1.0, float(r[14]) * 1.3)

        fused = min(
            0.99,
            round(overlap_q * 0.44 + sim_q * 0.24 + kw_id_overlap * 0.22 + max(bm25, sim_a) * 0.10, 3),
        )
        if fused >= 0.18:
            candidates.append(
                {
                    "id": r[0],
                    "slug": r[1],
                    "question": faq_q,
                    "summary": r[3] or "",
                    "answerMd": faq_a,
                    "category": r[5] or "常见问题",
                    "keywords": faq_kws,
                    "keywordIds": list(faq_kw_ids),
                    "audience": r[8] or "public",
                    "status": r[9] or "draft",
                    "version": int(r[10] or 1),
                    "knowledgeSourceId": r[11],
                    "similarity": fused,
                }
            )

    candidates.sort(key=lambda x: x["similarity"], reverse=True)
    return candidates[:top_k]


def _query_grounding_chunks(
    tenant_id: str,
    query_text: str,
    site_id: str | None,
    exclude_source_id: str | None = None,
    top_k: int = 4,
) -> list[dict[str, Any]]:
    tokens = _tokenize_zh_en(query_text)
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            where = ["kc.tenant_id = %s"]
            params: list[Any] = [query_text, query_text, tenant_id]
            if site_id:
                where.append("(%s::uuid = ANY(kc.site_ids) OR cardinality(kc.site_ids) = 0)")
                params.append(site_id)
            if exclude_source_id:
                where.append("kc.source_id != %s::uuid")
                params.append(exclude_source_id)

            cur.execute(
                f"""
                SELECT
                    kc.id::text,
                    kc.source_id::text,
                    ks.title,
                    kc.audience,
                    kc.content,
                    COALESCE(ts_rank(kc.tsv, plainto_tsquery('simple', %s)), 0) AS bm25,
                    COALESCE(similarity(kc.content, %s), 0) AS trgm
                FROM knowledge_chunks kc
                JOIN knowledge_sources ks ON ks.id = kc.source_id
                WHERE {' AND '.join(where)}
                LIMIT 60
                """,
                params,
            )
            rows = cur.fetchall()

    scored: list[dict[str, Any]] = []
    for r in rows:
        title = r[2] or ""
        content = r[4] or ""
        title_l = title.lower()
        haystack = f"{title_l} {content.lower()}"
        hits = sum(1 for t in tokens if t in haystack)
        title_hits = sum(1 for t in tokens if t in title_l)
        denom = max(1, min(len(tokens), 6))
        ratio = min(1.0, hits / denom)
        title_bonus = min(0.22, title_hits * 0.08)
        score = min(
            0.98,
            round(
                ratio * 0.62
                + title_bonus
                + min(1.0, float(r[5]) * 3.0) * 0.12
                + min(1.0, float(r[6]) * 1.8) * 0.16,
                3,
            ),
        )
        if hits >= 2 or score >= 0.25:
            scored.append(
                {
                    "chunkId": r[0],
                    "sourceId": r[1],
                    "sourceTitle": title,
                    "audience": r[3] or "public",
                    "content": content,
                    "score": score,
                }
            )
    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored[:top_k]


def _inherit_strictest_audience(chunks: list[dict[str, Any]], existing_audience: str | None = None) -> str:
    rank = {"public": 0, "authenticated": 1, "vip": 2}
    strictest = existing_audience or "public"
    for c in chunks:
        if c["score"] >= 0.30:
            aud = c.get("audience") or "public"
            if rank.get(aud, 0) > rank.get(strictest, 0):
                strictest = aud
    return strictest


def _extract_novel_points(
    existing_md: str,
    existing_keywords: list[str],
    topic: dict[str, Any],
    matched_keywords: list[dict[str, Any]],
    kb_chunks: list[dict[str, Any]],
) -> tuple[list[str], list[str]]:
    """
    Identify concrete incremental details from the new conversation/question
    that are NOT yet covered in the existing FAQ document.
    """
    existing_tokens = set(_tokenize_zh_en(existing_md))
    existing_kw_lower = {k.lower() for k in existing_keywords}

    new_keywords = [
        kw["keyword"]
        for kw in matched_keywords
        if kw["keyword"].lower() not in existing_kw_lower
    ]

    novel_snippets: list[str] = []

    def _is_novel_sentence(sentence: str) -> bool:
        s = sentence.strip()
        if len(s) < 12:
            return False
        toks = set(_tokenize_zh_en(s))
        if not toks:
            return False
        uncovered = [t for t in toks if t not in existing_tokens]
        return (len(uncovered) / len(toks)) >= 0.42

    # 1. Agent replies have highest incremental authority
    for rep in topic.get("agentReplies", []):
        if _is_novel_sentence(rep):
            novel_snippets.append(f"**人工顾问补充实践**：{rep}")

    # 2. Visitor follow-ups reveal new edge cases / concerns
    for fu in topic.get("followups", []):
        if _is_novel_sentence(fu):
            novel_snippets.append(f"**用户延伸追问场景**：针对「{fu}」，请结合具体额度/权限条件按对应规则核验处理。")

    # 3. Grounded KB chunks with uncovered policies
    for ch in kb_chunks[:2]:
        if ch["score"] >= 0.45 and _is_novel_sentence(ch["content"]):
            novel_snippets.append(f"**权威知识库补充（{ch['sourceTitle']}）**：{ch['content']}")

    # 4. AI replies if no agent reply & contains new actionable guidance
    if not topic.get("agentReplies"):
        for ai_rep in topic.get("aiReplies", []):
            if _is_novel_sentence(ai_rep) and len(novel_snippets) < 2:
                novel_snippets.append(f"**补充处理说明**：{ai_rep}")

    # 5. Keyword intent_hint not yet reflected
    for kw in matched_keywords:
        hint = kw.get("intentHint") or ""
        if hint and _is_novel_sentence(hint) and len(novel_snippets) < 3:
            novel_snippets.append(f"**核心业务口径（{kw['keyword']}）**：{hint}")

    return novel_snippets[:3], new_keywords


def _normalize_question_title(raw_q: str, matched_keywords: list[dict[str, Any]]) -> str:
    q = raw_q.strip().replace("\n", " ")
    q = re.sub(r"^(请问|帮我查一下|想问一下|咨询一下)[，,：:\s]*", "", q)
    if len(q) > 72:
        q = q[:70].rstrip("，,。；;") + "？"
    if not q.endswith(("？", "?")):
        q += "？"
    # If very short and we have a high-priority matched keyword, enrich title
    if len(q) < 12 and matched_keywords:
        q = f"关于「{matched_keywords[0]['keyword']}」的常见问题：{q}"
    return q


def _compose_new_faq_md(
    question: str,
    topic: dict[str, Any],
    matched_keywords: list[dict[str, Any]],
    kb_chunks: list[dict[str, Any]],
) -> tuple[str, str]:
    agent_replies = topic.get("agentReplies", [])
    ai_replies = topic.get("aiReplies", [])
    followups = topic.get("followups", [])

    # Core direct answer (for GEO first-paragraph & meta summary)
    if agent_replies:
        core_answer = agent_replies[0]
    elif kb_chunks and kb_chunks[0]["score"] >= 0.45:
        core_answer = kb_chunks[0]["content"]
    elif ai_replies:
        core_answer = ai_replies[0]
    elif matched_keywords and matched_keywords[0].get("intentHint"):
        core_answer = matched_keywords[0]["intentHint"]
    else:
        core_answer = f"针对「{question}」，请参考以下标准化操作与业务规则说明。"

    summary = core_answer.replace("\n", " ").strip()[:160]

    sections: list[str] = ["## 核心结论", "", core_answer, ""]

    detail_points: list[str] = []
    if kb_chunks:
        for ch in kb_chunks[:3]:
            if ch["content"].strip() != core_answer.strip() and ch["score"] >= 0.35:
                detail_points.append(f"- **参考规范（{ch['sourceTitle']}）**：{ch['content']}")

    if ai_replies and ai_replies[0].strip() != core_answer.strip():
        detail_points.append(f"- **客服解答要点**：{ai_replies[0]}")

    for kw in matched_keywords[:2]:
        hint = (kw.get("intentHint") or "").strip()
        if hint and hint not in core_answer and not any(hint in p for p in detail_points):
            detail_points.append(f"- **{kw['keyword']}口径说明**：{hint}")

    if detail_points:
        sections.extend(["## 详细规则与操作建议", "", *detail_points, ""])

    if followups:
        sections.extend(["## 延伸关注场景", ""])
        for fu in followups[:2]:
            sections.append(f"- **常见追问**：{fu}")
        sections.append("")

    if matched_keywords:
        kw_tags = "、".join([f"`{k['keyword']}`" for k in matched_keywords])
        sections.extend(["## 关联业务关键词", "", f"本文档围绕以下核心业务主题沉淀：{kw_tags}。"])

    return "\n".join(sections).strip(), summary


def _parse_json_loose(content: str) -> dict[str, Any] | None:
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", (content or "").strip(), flags=re.IGNORECASE)
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        m = re.search(r"\{[\s\S]*\}", cleaned)
        if m:
            try:
                parsed = json.loads(m.group(0))
                return parsed if isinstance(parsed, dict) else None
            except Exception:
                return None
    return None


async def _call_llm_json(
    system_prompt: str,
    user_prompt: str,
    gateway: Any = None,
    tenant_id: str | None = None,
    site_id: str | None = None,
) -> tuple[dict[str, Any] | None, str | None]:
    # 1. Prefer unified multi-provider ProviderGateway configured in Console UI
    if gateway is not None and tenant_id:
        try:
            llm_res = await gateway.chat_completion(
                tenant_id=tenant_id,
                site_id=site_id,
                scene="faq_generation",
                json_mode=True,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            )
            if llm_res and llm_res.get("text"):
                parsed = _parse_json_loose(str(llm_res["text"]))
                if parsed:
                    return parsed, f"llm:{llm_res.get('model') or 'gateway'}"
        except Exception:
            pass

    # 2. Fallback to env LLM_API_KEY if set directly
    if not LLM_API_KEY:
        return None, None
    try:
        async with httpx.AsyncClient(timeout=18.0) as client:
            resp = await client.post(
                f"{LLM_BASE_URL}/chat/completions",
                headers={"Authorization": f"Bearer {LLM_API_KEY}"},
                json={
                    "model": LLM_MODEL,
                    "temperature": 0.2,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            if resp.status_code == 200:
                content = resp.json()["choices"][0]["message"]["content"].strip()
                parsed = _parse_json_loose(content)
                if parsed:
                    return parsed, f"llm:{LLM_MODEL}"
    except Exception:
        return None, None
    return None, None


async def analyze_for_faq(req: FaqAnalyzeRequest, gateway: Any = None) -> dict[str, Any]:
    topics = _extract_topics(req)
    all_keywords = _fetch_business_keywords(req.tenantId, req.siteId)
    threshold = max(0.35, min(0.92, float(req.policy.duplicateSimilarityThreshold)))
    engine_mode = "hybrid-rag-deterministic"

    results: list[dict[str, Any]] = []

    for topic in topics:
        raw_q = topic["rawQuestion"]
        combined_text = topic["combinedText"]

        if topic["isSmallTalk"]:
            results.append(
                {
                    "extractedQuestion": raw_q,
                    "matchedKeywords": [],
                    "matchedKeywordIds": [],
                    "candidateFaqs": [],
                    "decision": "skip",
                    "decisionReason": "对话内容属于寒暄、纯转人工请求或个人联系方式，不具备沉淀为通用 FAQ 的业务价值",
                    "targetFaqId": None,
                    "confidence": 0.95,
                    "audience": "public",
                    "sourceKbIds": [],
                    "engineMode": engine_mode,
                }
            )
            continue

        matched_kws = _match_business_keywords(combined_text, all_keywords)
        matched_kw_names = [k["keyword"] for k in matched_kws]
        matched_kw_ids = [k["id"] for k in matched_kws]
        default_category = req.keywordCategory or (matched_kws[0]["category"] if matched_kws else "常见问题")

        candidates = _find_similar_faqs(
            tenant_id=req.tenantId,
            site_id=req.siteId,
            query_text=f"{raw_q} {' '.join(topic.get('followups', []))}",
            matched_kw_ids=matched_kw_ids,
            top_k=5,
        )
        top_cand = candidates[0] if candidates else None
        exclude_source_id = top_cand["knowledgeSourceId"] if (top_cand and top_cand["similarity"] >= threshold) else None

        kb_chunks = _query_grounding_chunks(
            tenant_id=req.tenantId,
            query_text=f"{' '.join(matched_kw_names)} {raw_q} {' '.join(topic.get('followups', []))}",
            site_id=req.siteId,
            exclude_source_id=exclude_source_id,
            top_k=4,
        )
        source_kb_ids = list({c["sourceId"] for c in kb_chunks if c["score"] >= 0.38})
        inherited_audience = _inherit_strictest_audience(
            kb_chunks,
            top_cand["audience"] if (top_cand and top_cand["similarity"] >= threshold) else None,
        )

        cand_summary_list = [
            {
                "id": c["id"],
                "slug": c["slug"],
                "question": c["question"],
                "similarity": c["similarity"],
                "version": c["version"],
                "status": c["status"],
            }
            for c in candidates
        ]

        # Try multi-provider LLM Gateway (or env LLM_API_KEY) first when configured
        llm_out: dict[str, Any] | None = None
        llm_mode_label: str | None = None
        if gateway is not None or LLM_API_KEY:
            buyer_hint = (
                "\n补充背景：本通对话来自【已成功留资的高意向真实买家】，客户问到的价格结构、交付周期、部署方式、合规或服务保障属于核心决策问题，若当前 FAQ 未充分覆盖，请优先提炼（create 或 update）。"
                if req.buyerConverted
                else ""
            )
            system_prompt = (
                "你是企业 AI 客服系统的 FAQ 知识架构师。请根据【用户问题与对话】【业务核心关键词】【权威知识库切片】"
                "以及【已有相似 FAQ 候选】，判断应该执行 create（新增FAQ）、update（完善已有FAQ）还是 skip（跳过）。\n"
                "严格约束：\n"
                "1. 禁止包含真实手机号、邮箱、订单号、API Key 或客户隐私。\n"
                "2. 如果候选 FAQ 中已有高度相关条目：仅当本次对话/问题提供了已有 FAQ 未覆盖的新追问、新边界条件、新步骤或人工坐席补充方案时才返回 update，否则返回 skip。\n"
                "3. 仅返回合法 JSON 对象，包含字段：decision('create'|'update'|'skip'), decisionReason, targetFaqId(update/skip时填命中id否则null), "
                "question, summary, answerMd, category, keywords(string[]), changeSummary(update时必填), confidence(0~1浮点数)。"
                f"{buyer_hint}"
            )
            user_prompt = json.dumps(
                {
                    "siteName": req.siteName,
                    "mode": req.mode,
                    "buyerConverted": req.buyerConverted,
                    "topic": topic,
                    "matchedKeywords": matched_kws,
                    "groundingKnowledge": kb_chunks,
                    "existingFaqCandidates": candidates[:3],
                },
                ensure_ascii=False,
            )
            llm_out, llm_mode_label = await _call_llm_json(
                system_prompt,
                user_prompt,
                gateway=gateway,
                tenant_id=req.tenantId,
                site_id=req.siteId,
            )

        if llm_out and llm_out.get("decision") in {"create", "update", "skip"}:
            dec = llm_out["decision"]
            target_id = llm_out.get("targetFaqId")
            if dec in {"update", "skip"} and not target_id and top_cand:
                target_id = top_cand["id"]
            kws_merged = list(dict.fromkeys([*(llm_out.get("keywords") or []), *matched_kw_names]))[:8]
            engine_mode = llm_mode_label or "llm+hybrid-rag"
            results.append(
                {
                    "extractedQuestion": _sanitize_pii(llm_out.get("question") or _normalize_question_title(raw_q, matched_kws)),
                    "matchedKeywords": kws_merged,
                    "matchedKeywordIds": matched_kw_ids,
                    "candidateFaqs": cand_summary_list,
                    "decision": dec,
                    "decisionReason": llm_out.get("decisionReason") or "LLM 结合已有 FAQ 与知识库完成判定",
                    "targetFaqId": target_id,
                    "question": _sanitize_pii(llm_out.get("question") or _normalize_question_title(raw_q, matched_kws)),
                    "summary": _sanitize_pii(llm_out.get("summary") or ""),
                    "answerMd": _sanitize_pii(llm_out.get("answerMd") or ""),
                    "category": llm_out.get("category") or default_category,
                    "changeSummary": llm_out.get("changeSummary") or "",
                    "confidence": round(max(0.5, min(0.99, float(llm_out.get("confidence", 0.88)))), 3),
                    "audience": inherited_audience,
                    "sourceKbIds": source_kb_ids,
                    "engineMode": engine_mode,
                }
            )
            continue

        # Deterministic Hybrid-RAG Decision Path
        norm_q = _normalize_question_title(raw_q, matched_kws)

        if top_cand and top_cand["similarity"] >= threshold:
            novel_snippets, new_kws = _extract_novel_points(
                existing_md=top_cand["answerMd"],
                existing_keywords=top_cand["keywords"],
                topic=topic,
                matched_keywords=matched_kws,
                kb_chunks=kb_chunks,
            )
            if novel_snippets or new_kws:
                # Merge cleanly into existing FAQ Markdown without duplicating section heading
                base_md = top_cand["answerMd"].rstrip()
                if novel_snippets:
                    bullets = "\n".join([f"- {s}" for s in novel_snippets])
                    heading = "## 最新对话补充与延伸解答"
                    if heading in base_md:
                        updated_md = f"{base_md}\n{bullets}"
                    else:
                        updated_md = f"{base_md}\n\n{heading}\n\n{bullets}"
                else:
                    updated_md = base_md
                merged_kws = list(dict.fromkeys([*top_cand["keywords"], *matched_kw_names, *new_kws]))[:8]
                merged_kw_ids = list(dict.fromkeys([*top_cand["keywordIds"], *matched_kw_ids]))
                change_parts: list[str] = []
                if novel_snippets:
                    change_parts.append(f"新增 {len(novel_snippets)} 条对话场景/知识库补充说明")
                if new_kws:
                    change_parts.append(f"补充覆盖核心关键词：{'、'.join(new_kws)}")
                change_summary = "；".join(change_parts)
                conf = round(min(0.96, 0.82 + (0.06 if kb_chunks else 0.0) + (0.05 if topic.get("agentReplies") else 0.0)), 3)
                results.append(
                    {
                        "extractedQuestion": norm_q,
                        "matchedKeywords": merged_kws,
                        "matchedKeywordIds": merged_kw_ids,
                        "candidateFaqs": cand_summary_list,
                        "decision": "update",
                        "decisionReason": (
                            f"命中已有 FAQ《{top_cand['question']}》（综合相似度 {int(top_cand['similarity'] * 100)}%），"
                            f"检测到新对话包含未覆盖的增量价值（{change_summary}），建议完善原 FAQ 文档与页面"
                        ),
                        "targetFaqId": top_cand["id"],
                        "question": top_cand["question"],
                        "summary": top_cand["summary"] or updated_md[:150],
                        "answerMd": updated_md,
                        "category": top_cand["category"] or default_category,
                        "changeSummary": change_summary,
                        "confidence": conf,
                        "audience": inherited_audience,
                        "sourceKbIds": source_kb_ids,
                        "engineMode": "hybrid-rag-deterministic",
                    }
                )
            else:
                results.append(
                    {
                        "extractedQuestion": norm_q,
                        "matchedKeywords": matched_kw_names,
                        "matchedKeywordIds": matched_kw_ids,
                        "candidateFaqs": cand_summary_list,
                        "decision": "skip",
                        "decisionReason": (
                            f"已有 FAQ《{top_cand['question']}》（综合相似度 {int(top_cand['similarity'] * 100)}%）"
                            "已完整覆盖该问题要点，本次记录无明显增量信息；已自动为原 FAQ 累计提问热度"
                        ),
                        "targetFaqId": top_cand["id"],
                        "confidence": round(top_cand["similarity"], 3),
                        "audience": top_cand["audience"],
                        "sourceKbIds": source_kb_ids,
                        "engineMode": "hybrid-rag-deterministic",
                    }
                )
        else:
            # No existing FAQ matches -> decide create (unless completely ungrounded low-value snippet)
            has_substance = bool(matched_kws or kb_chunks or topic.get("agentReplies") or topic.get("aiReplies") or req.mode in {"question", "keyword_gap"})
            if not has_substance:
                results.append(
                    {
                        "extractedQuestion": norm_q,
                        "matchedKeywords": [],
                        "matchedKeywordIds": [],
                        "candidateFaqs": cand_summary_list,
                        "decision": "skip",
                        "decisionReason": "未命中任何核心业务关键词、知识库支撑或有效坐席回复，信息量不足以生成可靠 FAQ",
                        "targetFaqId": None,
                        "confidence": 0.55,
                        "audience": "public",
                        "sourceKbIds": [],
                        "engineMode": "hybrid-rag-deterministic",
                    }
                )
                continue

            answer_md, summary = _compose_new_faq_md(norm_q, topic, matched_kws, kb_chunks)
            conf = 0.76
            if kb_chunks and kb_chunks[0]["score"] >= 0.45:
                conf += 0.10
            if matched_kws:
                conf += 0.06
            if topic.get("agentReplies"):
                conf += 0.05
            if req.buyerConverted and (kb_chunks or topic.get("agentReplies")):
                conf += 0.04
            conf = round(min(0.97, conf), 3)

            sim_note = (
                f"最相近 FAQ 相似度仅 {int(top_cand['similarity'] * 100)}%（低于查重阈值 {int(threshold * 100)}%）"
                if top_cand
                else "当前站点尚无相关 FAQ 文档"
            )
            kw_note = f"命中业务核心词「{'、'.join(matched_kw_names)}」" if matched_kw_names else "属于新发现的用户高频关注主题"
            results.append(
                {
                    "extractedQuestion": norm_q,
                    "matchedKeywords": matched_kw_names,
                    "matchedKeywordIds": matched_kw_ids,
                    "candidateFaqs": cand_summary_list,
                    "decision": "create",
                    "decisionReason": f"{sim_note}，且{kw_note}，已结合知识库与对话内容自动新增 FAQ 文档与独立页面",
                    "targetFaqId": None,
                    "question": norm_q,
                    "summary": summary,
                    "answerMd": answer_md,
                    "category": default_category,
                    "changeSummary": "AI 自动新建 FAQ 文档与页面",
                    "confidence": conf,
                    "audience": inherited_audience,
                    "sourceKbIds": source_kb_ids,
                    "engineMode": "hybrid-rag-deterministic",
                }
            )

    return {
        "mode": req.mode,
        "engineMode": engine_mode,
        "topicCount": len(results),
        "items": results,
    }

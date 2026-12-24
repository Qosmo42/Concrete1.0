import asyncio
import json
import os
import re
import time
from pathlib import Path
from typing import Any

import psycopg
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"
if ROOT_ENV.exists():
    load_dotenv(ROOT_ENV)

from .crypto_utils import scrub_pii  # noqa: E402
from .evolution_coach import (  # noqa: E402
    LeadInsightAnalyzeRequest,
    ProposePromptPatchesRequest,
    analyze_lead_conversation_insight,
    propose_prompt_optimizations,
)
from .faq_pipeline import FaqAnalyzeRequest, analyze_for_faq  # noqa: E402
from .gateway import DATABASE_URL, ProviderGateway, RuntimeResolver  # noqa: E402
from .lead_cleaner import LeadCleanRequest, clean_lead_structured  # noqa: E402
from .rag_and_docs import (  # noqa: E402
    find_duplicate_chunk,
    hybrid_search_chunks,
    parse_document_bytes,
    split_model_semantic_chunks,
    split_programmatic_chunks,
    split_semantic_chunks,
)

INTERNAL_API_TOKEN = os.getenv(
    "INTERNAL_API_TOKEN", "omnidesk_dev_internal_token_replace_in_prod"
)

resolver = RuntimeResolver(ttl_sec=30.0)
gateway = ProviderGateway(resolver)

app = FastAPI(
    title="AIChat (猎看Agent客服系统) Unified Runtime Engine",
    version="0.3.0",
    description="Multi-provider LLM Gateway, pgvector Hybrid RAG, AOP Guardrails, Auto QA, and FAQ Mining",
)


def _verify_internal_token(x_internal_token: str | None) -> None:
    if INTERNAL_API_TOKEN and x_internal_token != INTERNAL_API_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid X-Internal-Token")


def _extract_json(text: str) -> Any:
    cleaned = text.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence:
        cleaned = fence.group(1).strip()
    try:
        return json.loads(cleaned)
    except Exception:
        # Try finding outermost {...} or [...]
        m = re.search(r"(\{[\s\S]*\}|\[[\s\S]*\])", cleaned)
        if m:
            try:
                return json.loads(m.group(1))
            except Exception:
                return None
    return None


# ---- Request Schemas ----


class CacheInvalidateRequest(BaseModel):
    tenantId: str | None = None


class TestProviderRequest(BaseModel):
    tenantId: str
    providerId: str
    testModel: str | None = None


class FetchModelsRequest(BaseModel):
    tenantId: str
    providerId: str


class TestEmbeddingRequest(BaseModel):
    tenantId: str
    providerId: str | None = None
    model: str | None = None
    siteId: str | None = None


class ParseDocumentRequest(BaseModel):
    filename: str
    contentBase64: str
    strategy: str = "heading_paragraph"
    maxLen: int = 460
    overlap: int = 60
    delimiter: str = "\n\n"


class ChunkDocumentRequest(BaseModel):
    tenantId: str
    siteId: str | None = None
    text: str
    mode: str = "program"
    strategy: str = "heading_paragraph"
    maxLen: int = 460
    minLen: int = 80
    overlap: int = 60
    delimiter: str = "\n\n"
    semanticThreshold: float = 0.72


class EmbedRequest(BaseModel):
    tenantId: str
    texts: list[str]
    siteId: str | None = None


class RagSearchRequest(BaseModel):
    tenantId: str
    query: str
    siteId: str | None = None
    audience: str | None = None
    topK: int = 5


class PolicyPayload(BaseModel):
    routerModel: str = "fast-router"
    reasonerModel: str = "reasoner"
    confidenceThreshold: float = 72
    refundCapCny: float = 500
    supervisorEnabled: bool = True


class ProcedureContext(BaseModel):
    name: str
    triggerDesc: str
    stepsMd: str
    requireAuth: bool = False
    guardrailSummary: str = ""
    toolNames: list[str] = Field(default_factory=list)


class ChatRespondRequest(BaseModel):
    tenantId: str
    siteId: str
    siteName: str
    conversationId: str
    message: str
    hmacVerified: bool = False
    currentUrl: str | None = None
    history: list[dict[str, str]] = Field(default_factory=list)
    procedures: list[ProcedureContext] = Field(default_factory=list)
    policy: PolicyPayload = Field(default_factory=PolicyPayload)
    chatMode: str = "hybrid"
    marketingConfig: dict[str, Any] = Field(default_factory=dict)
    promptProfile: dict[str, Any] | None = None
    leadCaptured: bool = False
    detectedLeadNow: dict[str, str] | None = None
    turnCount: int = 1


class PromptTestRequest(ChatRespondRequest):
    dryRunOnly: bool = False


class CopilotRequest(BaseModel):
    tenantId: str
    siteId: str
    conversationId: str
    history: list[dict[str, str]] = Field(default_factory=list)


class AnalyzeConversationRequest(BaseModel):
    tenantId: str
    siteId: str | None = None
    siteName: str = "AIChat"
    conversationId: str
    messages: list[dict[str, Any]] = Field(default_factory=list)


class FaqFromSourceRequest(BaseModel):
    tenantId: str
    sourceId: str
    sourceTitle: str
    chunks: list[str]
    count: int = 8


class FaqMineRequest(BaseModel):
    tenantId: str
    transcripts: list[dict[str, Any]]
    maxItems: int = 10


# ---- Health & Runtime Management ----


@app.get("/health")
def health():
    db_ok = False
    try:
        with psycopg.connect(DATABASE_URL) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
                db_ok = cur.fetchone()[0] == 1
    except Exception:
        db_ok = False

    default_tenant = "11111111-1111-4111-8111-111111111111"
    llm_ready = resolver.has_any_configured_chat_provider(default_tenant) if db_ok else False
    return {
        "status": "ok" if db_ok else "degraded",
        "service": "omnidesk-ai-engine",
        "version": "0.3.0",
        "mode": "unified-llm+hybrid-rag" if llm_ready else "hybrid-rag-deterministic",
        "postgres": "ok" if db_ok else "error",
    }


@app.post("/v1/runtime/cache/invalidate")
def invalidate_cache(
    req: CacheInvalidateRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    resolver.invalidate(req.tenantId)
    return {"ok": True}


@app.post("/v1/runtime/test-provider")
async def test_provider(
    req: TestProviderRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    return await gateway.test_provider(req.tenantId, req.providerId, req.testModel)


@app.post("/v1/runtime/fetch-models")
async def fetch_models(
    req: FetchModelsRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    return await gateway.fetch_models(req.tenantId, req.providerId)


@app.post("/v1/runtime/test-embedding")
async def test_embedding(
    req: TestEmbeddingRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    return await gateway.test_embedding(
        tenant_id=req.tenantId,
        provider_id=req.providerId,
        model=req.model,
        site_id=req.siteId,
    )


# ---- Documents & Embeddings & Hybrid RAG ----


@app.post("/v1/documents/parse")
def parse_document(
    req: ParseDocumentRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    try:
        text = parse_document_bytes(req.filename, req.contentBase64)
    except Exception as err:
        raise HTTPException(
            status_code=400,
            detail=f"文档解析失败：{str(err)[:200]}",
        ) from err
    chunks = split_programmatic_chunks(
        text,
        strategy=req.strategy,
        max_len=req.maxLen,
        overlap=req.overlap,
        delimiter=req.delimiter,
    )
    return {"text": text, "chunks": chunks}


@app.post("/v1/documents/chunk")
async def chunk_document(
    req: ChunkDocumentRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    mode = req.mode if req.mode in ("none", "program", "model") else "program"
    if mode == "none":
        chunks = split_programmatic_chunks(req.text, strategy="none")
        return {"ok": True, "configured": True, "mode": "none", "chunks": chunks}
    if mode == "model":
        res = await split_model_semantic_chunks(
            gateway=gateway,
            tenant_id=req.tenantId,
            text=req.text,
            site_id=req.siteId,
            max_len=req.maxLen,
            min_len=req.minLen,
            semantic_threshold=req.semanticThreshold,
        )
        return {"mode": "model", **res}
    chunks = split_programmatic_chunks(
        req.text,
        strategy=req.strategy,
        max_len=req.maxLen,
        overlap=req.overlap,
        delimiter=req.delimiter,
    )
    return {"ok": True, "configured": True, "mode": "program", "chunks": chunks}


@app.post("/v1/embeddings")
async def create_embeddings(
    req: EmbedRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    res = await gateway.embed_texts(req.tenantId, req.texts, site_id=req.siteId)
    if not res:
        return {"configured": False, "vectors": [], "model": None, "origDim": 0}
    return {"configured": True, **res}


@app.post("/v1/rag/search")
async def rag_search(
    req: RagSearchRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    items, engine = await hybrid_search_chunks(
        gateway=gateway,
        tenant_id=req.tenantId,
        query=req.query,
        site_id=req.siteId,
        audience=req.audience,
        top_k=req.topK,
    )
    return {"query": req.query, "engine": engine, "items": items}


# ---- Multi-turn Chat, Dual-Mode Persona & SSE Streaming ----

DEFAULT_HIGH_INTENT_KEYWORDS = [
    "价格",
    "报价",
    "费用",
    "怎么收费",
    "多少钱",
    "方案",
    "私有化",
    "定制",
    "演示",
    "合作",
    "咨询",
    "律师",
    "老师",
    "诊断",
    "预约",
    "评估",
    "电话",
    "联系",
    "怎么买",
    "试用",
]


_CN_DIGIT_MAP = {
    "零": "0",
    "〇": "0",
    "一": "1",
    "幺": "1",
    "壹": "1",
    "二": "2",
    "两": "2",
    "贰": "2",
    "三": "3",
    "叁": "3",
    "四": "4",
    "肆": "4",
    "五": "5",
    "伍": "5",
    "六": "6",
    "陆": "6",
    "七": "7",
    "柒": "7",
    "八": "8",
    "捌": "8",
    "九": "9",
    "玖": "9",
}


def _render_template_vars(text: str, variables: dict[str, str]) -> str:
    if not text:
        return ""

    def _repl(match: re.Match[str]) -> str:
        key = match.group(1).strip()
        if key in variables and variables[key] != "":
            return variables[key]
        return match.group(0)

    return re.sub(r"\{\{\s*([a-zA-Z0-9_]+)\s*\}\}", _repl, text)


def _normalize_prompt_profile(
    raw: dict[str, Any] | None, chat_mode: str
) -> dict[str, Any] | None:
    if not isinstance(raw, dict):
        return None
    vars_raw = raw.get("variables") if isinstance(raw.get("variables"), dict) else {}
    category = str(raw.get("category") or chat_mode).strip()
    if category not in ("hybrid", "marketing", "service", "custom"):
        category = chat_mode
    phone_guide_enabled = vars_raw.get("phoneGuideEnabled")
    if not isinstance(phone_guide_enabled, bool):
        phone_guide_enabled = category != "service"
    level = str(vars_raw.get("phoneGuideLevel") or ("proactive" if category == "marketing" else "balanced")).strip()
    if level not in ("gentle", "balanced", "proactive"):
        level = "balanced"
    timing = str(vars_raw.get("leadTriggerTiming") or "inherit").strip()
    if timing not in ("inherit", "first_turn", "after_answer", "intent_or_turn2"):
        timing = "inherit"
    try:
        max_chars = int(vars_raw.get("maxReplyChars") or 260)
    except Exception:
        max_chars = 260
    max_chars = max(80, min(1500, max_chars))
    temp_val = vars_raw.get("temperature")
    temp_override: float | None = None
    if temp_val is not None and temp_val != "":
        try:
            temp_override = max(0.0, min(1.5, float(temp_val)))
        except Exception:
            temp_override = None

    return {
        "id": str(raw.get("id") or "") or None,
        "name": str(raw.get("name") or "默认提示词").strip(),
        "slug": str(raw.get("slug") or "").strip(),
        "category": category,
        "version": int(raw.get("version") or 1),
        "rolePrompt": str(raw.get("rolePrompt") or "").strip(),
        "knowledgePrompt": str(raw.get("knowledgePrompt") or "").strip(),
        "leadGuidePrompt": str(raw.get("leadGuidePrompt") or "").strip(),
        "guardrailPrompt": str(raw.get("guardrailPrompt") or "").strip(),
        "outputStylePrompt": str(raw.get("outputStylePrompt") or "").strip(),
        "variables": {
            "phoneGuideEnabled": phone_guide_enabled,
            "phoneGuideLevel": level,
            "leadTriggerTiming": timing,
            "maxReplyChars": max_chars,
            "objectionHandling": str(vars_raw.get("objectionHandling") or "").strip(),
            "valueHookOverride": str(vars_raw.get("valueHookOverride") or "").strip(),
            "slaTextOverride": str(vars_raw.get("slaTextOverride") or "").strip(),
            "temperature": temp_override,
        },
    }


def _normalize_marketing_config(
    raw: dict[str, Any] | None,
    site_name: str,
    chat_mode: str,
    prompt_profile: dict[str, Any] | None = None,
) -> dict[str, Any]:
    cfg = raw if isinstance(raw, dict) else {}
    p_vars = prompt_profile.get("variables", {}) if isinstance(prompt_profile, dict) else {}
    persona_name = str(cfg.get("personaName") or f"{site_name}顾问").strip()
    persona_title = str(cfg.get("personaTitle") or "专属顾问").strip()
    persona_tone = str(
        cfg.get("personaTone") or "专业亲切、简洁明了，像真人顾问一样自然沟通"
    ).strip()
    value_hook = str(
        p_vars.get("valueHookOverride")
        or cfg.get("valueHook")
        or "免费 1 对 1 专业诊断与定制方案"
    ).strip()
    sla_text = str(
        p_vars.get("slaTextOverride")
        or cfg.get("slaText")
        or "10 分钟内专属专家回电"
    ).strip()
    prompt_timing = str(p_vars.get("leadTriggerTiming") or "inherit").strip()
    lead_trigger_timing = (
        prompt_timing
        if prompt_timing in ("first_turn", "after_answer", "intent_or_turn2")
        else str(cfg.get("leadTriggerTiming") or "intent_or_turn2").strip()
    )
    if lead_trigger_timing not in ("first_turn", "after_answer", "intent_or_turn2"):
        lead_trigger_timing = "intent_or_turn2"
    raw_kw = cfg.get("highIntentKeywords")
    keywords = (
        [str(k).strip() for k in raw_kw if str(k).strip()]
        if isinstance(raw_kw, list) and len(raw_kw) > 0
        else list(DEFAULT_HIGH_INTENT_KEYWORDS)
    )
    custom_prompt = str(cfg.get("customSystemPrompt") or "").strip()
    lead_form_raw = cfg.get("leadFormConfig")
    lead_form = lead_form_raw if isinstance(lead_form_raw, dict) else {}
    lead_form_enabled = bool(lead_form.get("enabled", chat_mode != "service"))
    if isinstance(prompt_profile, dict) and p_vars.get("phoneGuideEnabled") is False:
        lead_form_enabled = False
    show_citations = cfg.get("showCitations")
    if not isinstance(show_citations, bool):
        show_citations = chat_mode != "marketing"

    hotline = ""
    raw_actions = cfg.get("quickActions")
    if isinstance(raw_actions, list):
        for act in raw_actions:
            if isinstance(act, dict) and act.get("enabled", True) is not False and act.get("phoneNumber"):
                hotline = str(act.get("phoneNumber")).strip()
                break

    return {
        "personaName": persona_name,
        "personaTitle": persona_title,
        "personaTone": persona_tone,
        "valueHook": value_hook,
        "slaText": sla_text,
        "hotline": hotline or "官方在线咨询",
        "leadTriggerTiming": lead_trigger_timing,
        "highIntentKeywords": keywords,
        "customSystemPrompt": custom_prompt,
        "leadFormEnabled": lead_form_enabled,
        "showCitations": show_citations,
        "phoneGuideEnabled": bool(
            p_vars.get("phoneGuideEnabled", chat_mode != "service")
        ),
        "phoneGuideLevel": str(
            p_vars.get("phoneGuideLevel")
            or ("proactive" if chat_mode == "marketing" else "balanced")
        ),
        "maxReplyChars": int(p_vars.get("maxReplyChars") or 260),
        "objectionHandling": str(p_vars.get("objectionHandling") or "").strip(),
        "temperatureOverride": p_vars.get("temperature"),
    }


def _detect_lead_contact(text: str) -> dict[str, str] | None:
    phone_match = re.search(
        r"(?<!\d)(?:\+?86[\s\-]?)?(1[3-9]\d)[\s\-\.]?(\d{4})[\s\-\.]?(\d{4})(?!\d)", text
    )
    phone = (
        f"{phone_match.group(1)}{phone_match.group(2)}{phone_match.group(3)}"
        if phone_match
        else ""
    )
    if not phone:
        translated = "".join(_CN_DIGIT_MAP.get(ch, ch) for ch in text)
        cn_match = re.search(
            r"(?<!\d)(1[3-9]\d)[\s\-]?(\d{4})[\s\-]?(\d{4})(?!\d)", translated
        )
        if cn_match:
            phone = f"{cn_match.group(1)}{cn_match.group(2)}{cn_match.group(3)}"

    wechat = ""
    if re.search(r"(?:微信|vx|wx|wechat|v信)", text, re.I):
        wx_match = re.search(
            r"(?:微信|微信号|vx|wx|wechat|v信)[\s:：号是]*(?P<wx>[a-zA-Z][a-zA-Z0-9_\-]{4,24}|1[3-9]\d{9})",
            text,
            re.I,
        )
        if wx_match:
            wechat = wx_match.group("wx").strip()
    if not wechat and phone and re.search(r"(?:微信同号|同微|同微信|手机同微|微信就是手机)", text):
        wechat = phone
    if phone or wechat:
        res: dict[str, str] = {}
        if phone:
            res["phone"] = phone
        if wechat:
            res["wechat"] = wechat
        return res
    return None


def _is_high_intent(text: str, keywords: list[str]) -> bool:
    lower = text.lower()
    return any(k.lower() in lower for k in keywords)


def _is_phone_objection(text: str) -> bool:
    return bool(
        re.search(
            r"(?:不想留|不留电话|不留手机|不方便接|别打电话|不要打电话|先发文字|先在线|怕骚扰|先看看)",
            text,
        )
    )


def _should_show_lead_card(
    chat_mode: str,
    cfg: dict[str, Any],
    text: str,
    turn_count: int,
    already_captured: bool,
    detected_now: dict[str, str] | None,
    handoff: bool,
) -> bool:
    if already_captured or detected_now:
        return False
    if _is_phone_objection(text):
        return False
    explicit_request = any(k in text for k in ["回电", "联系我", "留电话", "留手机", "给我打电话", "预约专家"])
    if explicit_request:
        return True
    if not cfg.get("leadFormEnabled", True) or not cfg.get("phoneGuideEnabled", True):
        return False
    if chat_mode == "service":
        return False
    timing = cfg.get("leadTriggerTiming", "intent_or_turn2")
    if timing in ("first_turn", "after_answer"):
        return True
    if cfg.get("phoneGuideLevel") == "proactive":
        return True
    return (
        _is_high_intent(text, cfg.get("highIntentKeywords", DEFAULT_HIGH_INTENT_KEYWORDS))
        or turn_count >= 2
        or handoff
    )


def _build_followups(
    chat_mode: str,
    cfg: dict[str, Any],
    text: str,
    chunks: list[dict[str, Any]],
    lead_done: bool,
    show_lead_card: bool,
) -> list[str]:
    suggestions: list[str] = []
    if lead_done:
        suggestions.extend(["多久能接到顾问回电？", "我可以提前准备哪些资料？"])
    else:
        if "价格" in text or "报价" in text or "收费" in text:
            suggestions.append("不同版本核心区别是什么？")
            suggestions.append("支持先免费试用或评估吗？")
        elif "部署" in text or "接入" in text or "私有化" in text:
            suggestions.append("私有化部署需要什么服务器配置？")
            suggestions.append("最快多久可以上线使用？")
        elif chunks:
            title = str(chunks[0].get("sourceTitle") or "").strip()
            if title and len(title) <= 18:
                suggestions.append(f"展开讲讲「{title}」的细节")
            suggestions.append("适合我们目前的情况吗？")
        else:
            suggestions.append("具体服务流程和周期是怎样的？")
            suggestions.append("费用大概在什么范围？")
        if (
            chat_mode in ("marketing", "hybrid")
            and cfg.get("phoneGuideEnabled", True)
            and not show_lead_card
            and not _is_phone_objection(text)
        ):
            suggestions.append(f"预约{cfg['personaTitle']}免费沟通")
    # Deduplicate and keep 2-3 clean items
    deduped: list[str] = []
    for item in suggestions:
        if item and item not in deduped:
            deduped.append(item)
    return deduped[:3]


def _build_persona_system_prompt(
    req: ChatRespondRequest,
    cfg: dict[str, Any],
    chunks: list[dict[str, Any]],
    already_captured: bool,
    detected_now: dict[str, str] | None,
    show_lead_card: bool,
    prompt_profile: dict[str, Any] | None = None,
) -> str:
    chat_mode = req.chatMode if req.chatMode in ("service", "marketing", "hybrid") else "hybrid"
    template_vars = {
        "siteName": req.siteName,
        "personaName": cfg["personaName"],
        "personaTitle": cfg["personaTitle"],
        "personaTone": cfg["personaTone"],
        "valueHook": cfg["valueHook"],
        "slaText": cfg["slaText"],
        "hotline": cfg.get("hotline") or "官方在线咨询",
        "currentUrl": req.currentUrl or "官网页面",
        "chatMode": chat_mode,
        "maxReplyChars": str(cfg.get("maxReplyChars") or 260),
    }

    relevant_chunks = [c for c in chunks if float(c.get("score", 0)) >= 0.36]
    if not relevant_chunks and chunks:
        relevant_chunks = chunks[:2]
    context_block = (
        "\n".join(
            [
                f"[{i+1}] ({'FAQ' if c.get('sourceType') == 'faq' else '知识库'} · {c['sourceTitle']}): {c['content']}"
                for i, c in enumerate(relevant_chunks)
            ]
        )
        or "（暂无直接对应的知识片段，请结合你的专业顾问角色先给出建设性、温和且诚实的沟通回应）"
    )

    proc_block = ""
    if req.procedures:
        proc_lines = []
        for p in req.procedures[:6]:
            auth_tag = " [需身份认证]" if p.requireAuth else ""
            proc_lines.append(
                f"- 流程《{p.name}》{auth_tag}｜触发：{p.triggerDesc}｜步骤：{p.stepsMd[:200]}"
            )
        proc_block = "\n\n【可参考的业务办理流程】\n" + "\n".join(proc_lines)

    if detected_now:
        contact_label = (
            f"手机号 {detected_now['phone'][:3]}****{detected_now['phone'][-4:]}"
            if detected_now.get("phone")
            else f"微信号 {detected_now.get('wechat')}"
        )
        lead_rule = (
            f"【实时留电状态：客户刚刚留下了 {contact_label}】\n"
            f"1. 请热情、真诚地确认已经收到对方联系方式（{contact_label}），告知将马上安排资深{cfg['personaTitle']}在「{cfg['slaText']}」联系并提供「{cfg['valueHook']}」。\n"
            "2. 如果客户在同一条消息里还询问了业务问题，请一并结合参考资料认真解答，不要只发一句干巴巴的回执。\n"
            "3. 绝对不要再次索要手机号！"
        )
    elif already_captured:
        lead_rule = (
            "【实时留电状态：客户本会话已留电】\n"
            "客户此前已经提供过手机号。请继续专注、专业地解答问题，绝对不要再次索要或催促留电！"
        )
    elif _is_phone_objection(req.message):
        objection_guide = _render_template_vars(
            cfg.get("objectionHandling")
            or "请礼貌尊重客户意愿，明确表示“完全没关系，您先在线问我就好，不会打扰您”，然后继续耐心解答业务问题。",
            template_vars,
        )
        lead_rule = (
            "【实时留电状态：客户暂不方便留电】\n"
            f"本轮禁止展示或索要手机号！请遵循异议处理规范：{objection_guide}"
        )
    elif show_lead_card and cfg.get("phoneGuideEnabled", True):
        level = cfg.get("phoneGuideLevel", "balanced")
        level_hint = (
            "本轮留电引导强度为【积极】：先简明回应核心关切，再清晰说明免费诊断价值，主动邀请在下方留手机号。"
            if level == "proactive"
            else (
                "本轮留电引导强度为【温和】：以完整专业解答为主，末尾轻轻提一句如需 1 对 1 评估可在下方留号，保持低压力。"
                if level == "gentle"
                else "本轮留电引导强度为【标准平衡】：先给有价值的专业解答，再自然顺势引导在下方留手机号享受免费诊断。"
            )
        )
        lead_rule = (
            "【实时留电状态：本轮适合自然引导留电】\n"
            f"系统将在你的回复下方弹出快捷留电卡片。{level_hint}\n"
            f"利益钩子：「{cfg['valueHook']}」；回电承诺：「{cfg['slaText']}」。"
        )
    else:
        lead_rule = "【实时留电状态：建立信任与答疑期】本轮以专业、真诚地基于知识库解答客户问题为主，自然推进对话。"

    citation_rule = (
        "如直接参考了上方资料，可自然融入口语化表达，必要时可在句末附 [1] 标注；"
        if cfg["showCitations"]
        else "请把参考资料自然消化后用真人顾问口吻回复，不要输出 [1] [2] 这类生硬编号；"
    )

    sections: list[str] = []

    if prompt_profile:
        role_txt = _render_template_vars(prompt_profile.get("rolePrompt", ""), template_vars)
        kb_txt = _render_template_vars(prompt_profile.get("knowledgePrompt", ""), template_vars)
        lead_txt = _render_template_vars(prompt_profile.get("leadGuidePrompt", ""), template_vars)
        guard_txt = _render_template_vars(prompt_profile.get("guardrailPrompt", ""), template_vars)
        style_txt = _render_template_vars(prompt_profile.get("outputStylePrompt", ""), template_vars)

        sections.append(
            role_txt
            or f"你是「{req.siteName}」的{cfg['personaName']}（对外身份：{cfg['personaTitle']}），说话风格：{cfg['personaTone']}。"
        )
        if kb_txt:
            sections.append(f"【知识库问答规范】\n{kb_txt}")
        if chat_mode == "service" or not cfg.get("phoneGuideEnabled", True):
            sections.append(
                "【当前站点服务策略】\n"
                "当前处于纯净客服解答状态，请专注基于参考业务资料准确解决客户问题，不要主动推销或索要手机号；仅当客户主动要求人工回电时礼貌记录联系方式。"
            )
        else:
            if lead_txt:
                sections.append(f"【手机号引导与转化策略】\n{lead_txt}")
            if cfg.get("objectionHandling"):
                sections.append(
                    f"【客户婉拒留电异议处理】\n{_render_template_vars(cfg['objectionHandling'], template_vars)}"
                )
        if guard_txt:
            sections.append(f"【合规与安全红线】\n{guard_txt}")
        if style_txt:
            sections.append(f"【回复风格与节奏】\n{style_txt}")
    else:
        if chat_mode == "marketing":
            mode_rule = (
                "当前对话策略为【营销获客留电模式】：\n"
                f"- 你的核心目标是在先简洁回应客户关切的同时，自然邀请客户留下手机号，以便安排{cfg['personaTitle']}在「{cfg['slaText']}」提供「{cfg['valueHook']}」。\n"
                "- 语气像真人金牌顾问聊天，简短有力（一般 2~4 句话），避免长篇大论说教。"
            )
        elif chat_mode == "service":
            mode_rule = (
                "当前对话策略为【专业客服解答模式】：\n"
                "- 优先基于参考资料准确、清晰、有条理地解决客户问题，无需主动索要客户手机号。\n"
                "- 如果遇到参考资料未涵盖的具体个案，请自然温和地表示将为其进一步核实或转接专属顾问，绝不说生硬的机器套话。"
            )
        else:
            mode_rule = (
                "当前对话策略为【先答疑再留电（双效混合模式）】：\n"
                "- 首先认真、直接、有价值地回答客户的问题；\n"
                f"- 当客户表现出价格、方案、定制、个案咨询等意向或对话进入深入阶段时，顺势引导客户留下手机号，享受「{cfg['valueHook']}」（{cfg['slaText']}）。"
            )
        sections.append(
            f"你是「{req.siteName}」的{cfg['personaName']}（对外身份：{cfg['personaTitle']}）。\n"
            f"说话风格：{cfg['personaTone']}。\n\n{mode_rule}"
        )

    sections.append(lead_rule)
    sections.append(
        "【平台全局不可违背红线】\n"
        "1. 始终以真实人类顾问口吻沟通，禁止向客户提及任何内部系统术语（置信度、知识库未命中、RAG、Hybrid RAG、切片、防幻觉护栏、Prompt、AI 引擎、工具调用、siteKey、API）。\n"
        "2. 禁止编造参考资料中未提及的精确价格承诺、虚假折扣或内部密钥；不确定具体个案时，自然说明需要结合实际情况评估并建议由专家进一步沟通。\n"
        f"3. {citation_rule}\n"
        f"4. 涉及退款/减免金额超过 {int(req.policy.refundCapCny)} 元时，温和告知需要由专属人工顾问为您提交审核处理。\n"
        f"5. 当前客户浏览页面：{req.currentUrl or '官网页面'}。"
    )

    if cfg["customSystemPrompt"]:
        rendered_custom = _render_template_vars(cfg["customSystemPrompt"], template_vars)
        sections.append(f"【当前站点补充提示词与专属话术】\n{rendered_custom}")

    final_prompt = "\n\n".join(s for s in sections if s.strip())
    return f"{final_prompt}{proc_block}\n\n【参考业务资料（知识库与 FAQ）】\n{context_block}"


def _strip_frontstage_jargon(text: str) -> str:
    cleaned = text.strip()
    # Guard against accidental leakage of internal jargon
    cleaned = re.sub(r"（?(?:检索|知识库)?置信度[偏低不高：\s\d%]*）?", "", cleaned)
    cleaned = re.sub(r"防幻觉护栏", "专属顾问核实机制", cleaned)
    cleaned = re.sub(r"Hybrid\s*RAG", "资料库", cleaned, flags=re.I)
    return cleaned.strip()


async def _prepare_chat_context(req: ChatRespondRequest) -> dict[str, Any]:
    text = req.message.strip()
    chat_mode = req.chatMode if req.chatMode in ("service", "marketing", "hybrid") else "hybrid"
    prompt_profile = _normalize_prompt_profile(req.promptProfile, chat_mode)
    cfg = _normalize_marketing_config(req.marketingConfig, req.siteName, chat_mode, prompt_profile)
    audience = "authenticated" if req.hmacVerified else "public"
    effective_site_id = (
        req.siteId
        if req.siteId and req.siteId != "00000000-0000-0000-0000-000000000000"
        else None
    )
    chunks, rag_engine = await hybrid_search_chunks(
        gateway=gateway,
        tenant_id=req.tenantId,
        query=text,
        site_id=effective_site_id,
        audience=audience,
        top_k=5,
    )
    top_score = chunks[0]["score"] if chunks else 0.42
    raw_citations = [
        {"title": f"《{c['sourceTitle']}》", "score": c["score"]}
        for c in chunks
        if c["score"] >= 0.45
    ]
    front_citations = raw_citations if cfg["showCitations"] else []

    detected_now = req.detectedLeadNow or _detect_lead_contact(text)
    already_captured = bool(req.leadCaptured)
    explicit_handoff = any(
        k in text for k in ["转人工", "人工客服", "人工班主任", "找主管", "投诉"]
    )
    show_lead_card = _should_show_lead_card(
        chat_mode=chat_mode,
        cfg=cfg,
        text=text,
        turn_count=max(1, int(req.turnCount or 1)),
        already_captured=already_captured,
        detected_now=detected_now,
        handoff=explicit_handoff,
    )
    chat_runtime = resolver.get_active_chat_runtime(req.tenantId, effective_site_id)
    has_live_llm = bool(chat_runtime.get("configured"))
    return {
        "text": text,
        "chat_mode": chat_mode,
        "prompt_profile": prompt_profile,
        "cfg": cfg,
        "chunks": chunks,
        "rag_engine": rag_engine,
        "top_score": top_score,
        "citations": front_citations,
        "raw_citations": raw_citations,
        "detected_now": detected_now,
        "already_captured": already_captured,
        "explicit_handoff": explicit_handoff,
        "show_lead_card": show_lead_card,
        "has_live_llm": has_live_llm,
        "chat_runtime": chat_runtime,
    }


def _format_sla_phrase(sla_text: str) -> str:
    clean = str(sla_text or "10 分钟内专属专家回电").strip()
    if any(k in clean for k in ("回电", "联系", "回复", "响应", "跟进")):
        return f"预计 **{clean}**"
    return f"将在 **{clean}** 与您联系"


def _build_deterministic_reply(
    req: ChatRespondRequest, ctx: dict[str, Any]
) -> dict[str, Any]:
    text: str = ctx["text"]
    chat_mode: str = ctx["chat_mode"]
    cfg: dict[str, Any] = ctx["cfg"]
    chunks: list[dict[str, Any]] = ctx["chunks"]
    top_score: float = ctx["top_score"]
    detected_now: dict[str, str] | None = ctx["detected_now"]
    already_captured: bool = ctx["already_captured"]
    explicit_handoff: bool = ctx["explicit_handoff"]
    show_lead_card: bool = ctx["show_lead_card"]

    tool_calls: list[dict[str, Any]] = []
    handoff = False
    handoff_reason: str | None = None
    sentiment = "平和"
    reply = ""

    if detected_now:
        sentiment = "高意向"
        contact_label = (
            f"手机号 {detected_now['phone'][:3]}****{detected_now['phone'][-4:]}"
            if detected_now.get("phone")
            else f"微信号 {detected_now.get('wechat')}"
        )
        tool_calls.append(
            {
                "name": "lead_capture_upsert",
                "args": f"site='{req.siteName}', contact='{contact_label}'",
                "result": "status='captured', owner='专属顾问队列'",
                "status": "ok",
            }
        )
        reply = (
            f"太好了，我已经记下您的联系方式（{contact_label}）！\n\n"
            f"我这边马上安排资深{cfg['personaTitle']}跟进，{_format_sla_phrase(cfg['slaText'])}，"
            f"为您提供 **{cfg['valueHook']}**。在等待期间，您还有其他想先了解的细节吗？"
        )
        top_score = max(top_score, 0.94)
        show_lead_card = False
    elif explicit_handoff:
        handoff = True
        sentiment = "急迫"
        handoff_reason = "访客主动请求转接人工坐席 · 已携带页面与对话上下文入队"
        reply = f"好的，我马上帮您转接专属{cfg['personaTitle']}，并同步您刚才的沟通内容，很快就会为您跟进处理。"
        if chat_mode != "service" and not already_captured:
            reply += f"\n\n您也可以在下方留下手机号，方便{cfg['personaTitle']}第一时间回电联系您（{_format_sla_phrase(cfg['slaText'])}）。"
    elif any(k in text for k in ["账单", "多扣", "超额", "减免", "退款"]):
        amount_match = re.search(r"(\d{3,6})", text)
        amount = int(amount_match.group(1)) if amount_match else 1280
        tool_calls.append(
            {
                "name": "billing_get_overage_detail",
                "args": f"site='{req.siteName}', month='current'",
                "result": f"overage_cny={amount}, peak_source='api_key_usage'",
                "status": "ok",
            }
        )
        if req.policy.supervisorEnabled and amount > req.policy.refundCapCny:
            handoff = True
            sentiment = "焦虑"
            handoff_reason = (
                f"命中金额护栏（涉及金额 {amount} 元 > 自动审批上限 {int(req.policy.refundCapCny)} 元）· 已转人工财务审批"
            )
            reply = (
                f"我这边已经帮您核对到本期相关计费明细（涉及金额约 {amount} 元）。\n\n"
                f"因为涉及金额较高，需要由专属人工顾问为您提交进一步审核与减免方案，我已帮您加急转接处理。"
            )
            top_score = 0.68
        else:
            reply = (
                f"已帮您核实相关账单与退款规则：涉及金额 {amount} 元在快速受理范围内，"
                "我可以为您登记核销单并在 1 个工作日内按原路退回。"
            )
            top_score = max(top_score, 0.91)
    elif "ORD-" in text.upper() or any(k in text for k in ["订单", "物流", "发货", "教材"]):
        order_match = re.search(r"ORD-[A-Za-z0-9\-]+", text.upper())
        order_id = order_match.group(0) if order_match else "ORD-20261204"
        tool_calls.append(
            {
                "name": "order_query_logistics",
                "args": f"order_id='{order_id}'",
                "result": "status='运输中', carrier='顺丰速运', tracking='SF1029485712', eta='明日 14:00前'",
                "status": "ok",
            }
        )
        reply = (
            f"我帮您查到订单 **{order_id}** 的最新进度：\n"
            "- 物流状态：运输中（顺丰速运 SF1029485712）\n"
            "- 预计送达：明日 14:00 前\n\n"
            "如果收件地址或签收时间有变更，随时告诉我帮您协调处理。"
        )
        top_score = max(top_score, 0.94)
    elif _is_phone_objection(text):
        show_lead_card = False
        reply = (
            "完全理解，没关系的！您先在对话框里随便问我就好，绝不会反复打扰您。\n\n"
            "您可以先告诉我您最关心哪方面（比如功能、版本区别或具体使用场景），我先把核心信息发给您参考。"
        )
        if chunks and chunks[0]["score"] >= 0.45:
            reply += f"\n\n先供您参考一段相关说明：{chunks[0]['content'].strip()[:220]}"
    elif chunks and chunks[0]["score"] >= 0.45:
        body = chunks[0]["content"].strip()
        if len(chunks) > 1 and chunks[1]["score"] >= 0.68:
            body += f"\n\n另外补充一点：{chunks[1]['content'].strip()}"
        if chat_mode in ("marketing", "hybrid") and show_lead_card and not already_captured:
            body += (
                f"\n\n如果您希望结合自己的具体情况做更细致的评估，可以把手机号发给我（或在下方直接提交），"
                f"我安排资深{cfg['personaTitle']}跟进（{_format_sla_phrase(cfg['slaText'])}），为您提供 **{cfg['valueHook']}**。"
            )
        reply = body
        if _is_high_intent(text, cfg["highIntentKeywords"]):
            sentiment = "高意向"
    else:
        # AI-First, zero-jargon human advisor fallback (never mentions confidence/RAG/guardrail!)
        if already_captured:
            reply = (
                f"明白您关心的问题！我已经把这条诉求同步备注给正在对接您的{cfg['personaTitle']}了，"
                "稍后回电时会重点结合您的实际情况为您拆解。您还有其他想补充的背景信息吗？"
            )
        elif chat_mode in ("marketing", "hybrid") and cfg.get("phoneGuideEnabled", True):
            sentiment = "高意向" if _is_high_intent(text, cfg["highIntentKeywords"]) else "平和"
            reply = (
                f"您问的这个问题很关键，具体方案通常需要结合您的实际场景和需求细节来定，这样给您的建议才会更贴合、不走弯路。\n\n"
                f"方便留个您的手机号吗？我立刻安排咱们这边的资深{cfg['personaTitle']}对接（{_format_sla_phrase(cfg['slaText'])}），"
                f"为您提供一次 **{cfg['valueHook']}**。您也可以先简单说说您的具体情况，我先帮您做初步解答！"
            )
            if not handoff_reason:
                handoff_reason = "后台备注：当前知识库未覆盖该细分问题，已由 AI 顾问自然承接并引导留电"
        else:
            handoff = True
            handoff_reason = (
                f"后台备注：知识匹配分 {int(top_score * 100)}% 低于阈值 {int(req.policy.confidenceThreshold)}%，已同步提醒人工顾问关注"
            )
            reply = (
                f"您好，这个问题涉及比较具体的业务细节，为了给您一个最准确的答复，"
                f"我已经同步请专属{cfg['personaTitle']}为您核实确认。\n\n"
                "您也可以先补充一下具体场景或相关编号，我这边同步整理给顾问，帮您更快处理。"
            )

    return {
        "reply": _strip_frontstage_jargon(reply),
        "handoff": handoff,
        "handoff_reason": handoff_reason,
        "sentiment": sentiment,
        "top_score": top_score,
        "tool_calls": tool_calls,
        "show_lead_card": show_lead_card,
    }


def _build_llm_messages(
    req: ChatRespondRequest, ctx: dict[str, Any]
) -> tuple[str, list[dict[str, str]]]:
    system_prompt = _build_persona_system_prompt(
        req=req,
        cfg=ctx["cfg"],
        chunks=ctx["chunks"],
        already_captured=ctx["already_captured"],
        detected_now=ctx["detected_now"],
        show_lead_card=ctx["show_lead_card"],
        prompt_profile=ctx.get("prompt_profile"),
    )
    llm_messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for h in req.history[-10:]:
        sender = h.get("sender") or h.get("senderType")
        content = str(h.get("content") or "").strip()
        if not content:
            continue
        if sender == "visitor":
            llm_messages.append({"role": "user", "content": content})
        elif sender in ("ai", "agent"):
            llm_messages.append({"role": "assistant", "content": content})
    text = ctx["text"]
    if (
        not llm_messages
        or llm_messages[-1]["role"] != "user"
        or llm_messages[-1]["content"] != text
    ):
        llm_messages.append({"role": "user", "content": text})
    return system_prompt, llm_messages


def _finalize_chat_payload(
    req: ChatRespondRequest,
    ctx: dict[str, Any],
    reply: str,
    top_score: float,
    sentiment: str,
    handoff: bool,
    handoff_reason: str | None,
    tool_calls: list[dict[str, Any]],
    engine_mode: str,
    show_lead_card: bool,
) -> dict[str, Any]:
    cfg = ctx["cfg"]
    chunks = ctx["chunks"]
    text = ctx["text"]
    lead_done = bool(ctx["already_captured"] or ctx["detected_now"])
    followups = _build_followups(
        chat_mode=ctx["chat_mode"],
        cfg=cfg,
        text=text,
        chunks=chunks,
        lead_done=lead_done,
        show_lead_card=show_lead_card,
    )
    summary = f"访客在 {req.siteName} 咨询：{text[:48]}" + (
        "（已留电）" if ctx["detected_now"] else ("（已转人工）" if handoff else "")
    )
    copilot = (
        f"建议回应要点：结合「{chunks[0]['sourceTitle']}」先直接确认访客诉求，再跟进预约沟通或办理时效。"
        if chunks
        else f"建议以{cfg['personaTitle']}口吻先安抚并确认访客核心需求，再引导留电或安排回访。"
    )
    prompt_profile = ctx.get("prompt_profile")
    return {
        "reply": _strip_frontstage_jargon(reply),
        "confidence": round(float(top_score), 2),
        "sentiment": sentiment,
        "handoff": handoff,
        "handoffReason": handoff_reason,
        "summary": summary,
        "copilotSuggestion": copilot,
        "citations": ctx["citations"],
        "toolCalls": tool_calls,
        "engineMode": engine_mode,
        "followups": followups,
        "showLeadCard": bool(show_lead_card and not lead_done),
        "detectedLead": ctx["detected_now"],
        "personaName": cfg["personaName"],
        "personaTitle": cfg["personaTitle"],
        "promptId": prompt_profile.get("id") if isinstance(prompt_profile, dict) else None,
        "promptName": prompt_profile.get("name") if isinstance(prompt_profile, dict) else None,
        "promptVersion": prompt_profile.get("version") if isinstance(prompt_profile, dict) else None,
        "kbHitCount": len([c for c in chunks if float(c.get("score", 0)) >= 0.45]),
    }


def _lead_capture_tool_calls(req: ChatRespondRequest, detected_now: dict[str, str] | None) -> list[dict[str, Any]]:
    if not detected_now:
        return []
    contact_label = (
        f"手机号 {detected_now['phone'][:3]}****{detected_now['phone'][-4:]}"
        if detected_now.get("phone")
        else f"微信号 {detected_now.get('wechat')}"
    )
    return [
        {
            "name": "lead_capture_upsert",
            "args": f"site='{req.siteName}', contact='{contact_label}'",
            "result": "status='captured', owner='专属顾问队列'",
            "status": "ok",
        }
    ]


@app.post("/v1/chat/respond")
async def chat_respond(
    req: ChatRespondRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    ctx = await _prepare_chat_context(req)
    cfg = ctx["cfg"]
    rag_engine = ctx["rag_engine"]
    engine_mode = f"{rag_engine}-persona-{ctx['chat_mode']}"

    # Priority 1: Explicit handoff or no live LLM configured
    if ctx["explicit_handoff"] or not ctx["has_live_llm"]:
        det = _build_deterministic_reply(req, ctx)
        return _finalize_chat_payload(
            req=req,
            ctx=ctx,
            reply=det["reply"],
            top_score=det["top_score"],
            sentiment=det["sentiment"],
            handoff=det["handoff"],
            handoff_reason=det["handoff_reason"],
            tool_calls=det["tool_calls"],
            engine_mode=engine_mode,
            show_lead_card=det["show_lead_card"],
        )

    # Priority 2: Live LLM with structured prompt + KB/FAQ + phone guidance state machine
    _, llm_messages = _build_llm_messages(req, ctx)
    llm_res = await gateway.chat_completion(
        tenant_id=req.tenantId,
        scene="chat_reply",
        messages=llm_messages,
        site_id=req.siteId,
        temperature_override=cfg.get("temperatureOverride"),
    )
    if llm_res and llm_res.get("text"):
        raw_reply = (
            scrub_pii(llm_res["text"])
            if req.policy.supervisorEnabled
            else llm_res["text"]
        )
        top_score = max(ctx["top_score"], 0.94 if ctx["detected_now"] else (0.88 if ctx["chunks"] else 0.78))
        sentiment = (
            "高意向"
            if ctx["detected_now"] or _is_high_intent(ctx["text"], cfg["highIntentKeywords"])
            else "平和"
        )
        return _finalize_chat_payload(
            req=req,
            ctx=ctx,
            reply=raw_reply,
            top_score=top_score,
            sentiment=sentiment,
            handoff=False,
            handoff_reason=None,
            tool_calls=_lead_capture_tool_calls(req, ctx["detected_now"]),
            engine_mode=f"llm({llm_res['model']})+{rag_engine}",
            show_lead_card=ctx["show_lead_card"],
        )

    # Graceful human-advisor fallback if LLM timed out / errored
    det = _build_deterministic_reply(req, ctx)
    return _finalize_chat_payload(
        req=req,
        ctx=ctx,
        reply=det["reply"],
        top_score=det["top_score"],
        sentiment=det["sentiment"],
        handoff=det["handoff"],
        handoff_reason=det["handoff_reason"],
        tool_calls=det["tool_calls"],
        engine_mode=f"{engine_mode}-fallback",
        show_lead_card=det["show_lead_card"],
    )


def _sse_event(event: str, payload: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


@app.post("/v1/chat/stream")
async def chat_stream(
    req: ChatRespondRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)

    async def event_generator():
        cfg_preview = _normalize_marketing_config(
            req.marketingConfig, req.siteName, req.chatMode
        )
        yield _sse_event(
            "status", {"text": f"{cfg_preview['personaName']}正在输入…"}
        )

        ctx = await _prepare_chat_context(req)
        cfg = ctx["cfg"]
        rag_engine = ctx["rag_engine"]
        engine_mode = f"{rag_engine}-persona-{ctx['chat_mode']}"

        # Use live LLM whenever configured (even when phone detected, so AI both confirms receipt & answers question!)
        use_llm = ctx["has_live_llm"] and not ctx["explicit_handoff"]

        if use_llm:
            _, llm_messages = _build_llm_messages(req, ctx)
            streamed_parts: list[str] = []
            meta_info: dict[str, Any] | None = None
            async for kind, val in gateway.chat_completion_stream(
                tenant_id=req.tenantId,
                scene="chat_reply",
                messages=llm_messages,
                site_id=req.siteId,
                temperature_override=cfg.get("temperatureOverride"),
            ):
                if kind == "delta":
                    streamed_parts.append(val)
                    yield _sse_event("delta", {"text": val})
                elif kind == "meta":
                    meta_info = val

            if meta_info and streamed_parts:
                full_text = "".join(streamed_parts)
                final_reply = (
                    scrub_pii(full_text)
                    if req.policy.supervisorEnabled
                    else full_text
                )
                top_score = max(
                    ctx["top_score"],
                    0.94 if ctx["detected_now"] else (0.88 if ctx["chunks"] else 0.78),
                )
                sentiment = (
                    "高意向"
                    if ctx["detected_now"] or _is_high_intent(ctx["text"], cfg["highIntentKeywords"])
                    else "平和"
                )
                done_payload = _finalize_chat_payload(
                    req=req,
                    ctx=ctx,
                    reply=final_reply,
                    top_score=top_score,
                    sentiment=sentiment,
                    handoff=False,
                    handoff_reason=None,
                    tool_calls=_lead_capture_tool_calls(req, ctx["detected_now"]),
                    engine_mode=f"llm({meta_info['model']})+{rag_engine}",
                    show_lead_card=ctx["show_lead_card"],
                )
                yield _sse_event("done", done_payload)
                return

        det = _build_deterministic_reply(req, ctx)
        full_reply = det["reply"]
        # Stream smoothly in readable chunks for human-like pacing
        step = 10
        for idx in range(0, len(full_reply), step):
            chunk = full_reply[idx : idx + step]
            yield _sse_event("delta", {"text": chunk})
            await asyncio.sleep(0.016)

        done_payload = _finalize_chat_payload(
            req=req,
            ctx=ctx,
            reply=full_reply,
            top_score=det["top_score"],
            sentiment=det["sentiment"],
            handoff=det["handoff"],
            handoff_reason=det["handoff_reason"],
            tool_calls=det["tool_calls"],
            engine_mode=engine_mode,
            show_lead_card=det["show_lead_card"],
        )
        yield _sse_event("done", done_payload)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/v1/prompts/test")
async def test_prompt_playground(
    req: PromptTestRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    started = time.perf_counter()
    ctx = await _prepare_chat_context(req)
    cfg = ctx["cfg"]
    rag_engine = ctx["rag_engine"]
    compiled_prompt, llm_messages = _build_llm_messages(req, ctx)
    chat_runtime = ctx["chat_runtime"]
    rag_hits = [
        {
            "chunkId": c["chunkId"],
            "sourceId": c["sourceId"],
            "sourceTitle": c["sourceTitle"],
            "sourceType": c.get("sourceType", "knowledge"),
            "content": c["content"][:400],
            "score": c["score"],
        }
        for c in ctx["chunks"]
    ]

    if req.dryRunOnly:
        payload = _finalize_chat_payload(
            req=req,
            ctx=ctx,
            reply="（仅编译提示词与知识检索预览，未触发真实大模型调用）",
            top_score=ctx["top_score"],
            sentiment="平和",
            handoff=False,
            handoff_reason=None,
            tool_calls=_lead_capture_tool_calls(req, ctx["detected_now"]),
            engine_mode=f"dry-run+{rag_engine}",
            show_lead_card=ctx["show_lead_card"],
        )
    elif ctx["has_live_llm"] and not ctx["explicit_handoff"]:
        llm_res = await gateway.chat_completion(
            tenant_id=req.tenantId,
            scene="chat_reply",
            messages=llm_messages,
            site_id=req.siteId,
            temperature_override=cfg.get("temperatureOverride"),
        )
        if llm_res and llm_res.get("text"):
            raw_reply = (
                scrub_pii(llm_res["text"])
                if req.policy.supervisorEnabled
                else llm_res["text"]
            )
            payload = _finalize_chat_payload(
                req=req,
                ctx=ctx,
                reply=raw_reply,
                top_score=max(ctx["top_score"], 0.9 if ctx["chunks"] else 0.8),
                sentiment="高意向"
                if ctx["detected_now"] or _is_high_intent(ctx["text"], cfg["highIntentKeywords"])
                else "平和",
                handoff=False,
                handoff_reason=None,
                tool_calls=_lead_capture_tool_calls(req, ctx["detected_now"]),
                engine_mode=f"llm({llm_res['model']})+{rag_engine}",
                show_lead_card=ctx["show_lead_card"],
            )
        else:
            det = _build_deterministic_reply(req, ctx)
            payload = _finalize_chat_payload(
                req=req,
                ctx=ctx,
                reply=det["reply"],
                top_score=det["top_score"],
                sentiment=det["sentiment"],
                handoff=det["handoff"],
                handoff_reason=det["handoff_reason"],
                tool_calls=det["tool_calls"],
                engine_mode=f"{rag_engine}-llm-fallback",
                show_lead_card=det["show_lead_card"],
            )
    else:
        det = _build_deterministic_reply(req, ctx)
        payload = _finalize_chat_payload(
            req=req,
            ctx=ctx,
            reply=det["reply"],
            top_score=det["top_score"],
            sentiment=det["sentiment"],
            handoff=det["handoff"],
            handoff_reason=det["handoff_reason"],
            tool_calls=det["tool_calls"],
            engine_mode=f"{rag_engine}-persona-{ctx['chat_mode']}",
            show_lead_card=det["show_lead_card"],
        )

    return {
        **payload,
        "compiledSystemPrompt": compiled_prompt,
        "ragEngine": rag_engine,
        "ragHits": rag_hits,
        "llmConfigured": bool(chat_runtime.get("configured")),
        "activeModel": chat_runtime.get("model"),
        "activeProviderName": chat_runtime.get("providerName"),
        "latencyMs": int((time.perf_counter() - started) * 1000),
    }


@app.post("/v1/copilot/suggest")
async def copilot_suggest(
    req: CopilotRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    last_visitor = next(
        (m.get("content", "") for m in reversed(req.history) if m.get("sender") == "visitor"),
        "",
    )
    chunks, _ = await hybrid_search_chunks(
        gateway=gateway,
        tenant_id=req.tenantId,
        query=last_visitor or "产品方案与售后支持",
        site_id=req.siteId,
        audience="authenticated",
        top_k=3,
    )
    citations = [{"title": f"《{c['sourceTitle']}》", "score": c["score"]} for c in chunks]
    hist_text = "\n".join(
        f"{m.get('sender', 'unknown')}: {m.get('content', '')}" for m in req.history[-8:]
    )
    kb_text = "\n".join(f"- 《{c['sourceTitle']}》: {c['content']}" for c in chunks)

    llm_res = await gateway.chat_completion(
        tenant_id=req.tenantId,
        scene="agent_copilot",
        site_id=req.siteId,
        messages=[
            {
                "role": "system",
                "content": "你是企业客服坐席 Copilot。请基于多轮会话和知识库参考，起草一段专业、礼貌、简洁、可直接发送给客户的中文回复（不超过 150 字）。",
            },
            {
                "role": "user",
                "content": f"近期对话：\n{hist_text}\n\n参考知识：\n{kb_text}",
            },
        ],
    )
    if llm_res and llm_res.get("text"):
        return {
            "suggestion": llm_res["text"],
            "citations": citations,
            "model": llm_res["model"],
        }

    if any(k in last_visitor for k in ["账单", "超额", "减免", "退款"]):
        suggestion = (
            "您好，已为您核实近期账单超额明细。针对首次异常触发情况，我可以立即为您提交减免审批，"
            "预计今天 18:00 前完成审核并原路冲抵，请问确认为您发起吗？"
        )
    elif any(k in last_visitor for k in ["私有化", "报价", "手机号", "电话"]):
        suggestion = (
            "您好，我们支持独立私有化部署与多品牌多站点白标管理。已为您安排解决方案架构师在 15 分钟内致电沟通，"
            "我先同步一份《私有化部署架构与报价清单》供您提前审阅。"
        )
    elif chunks:
        suggestion = f"您好，已结合《{chunks[0]['sourceTitle']}》为您核对：{chunks[0]['content'][:95]}… 如需我协助直接配置，请随时告诉我。"
    else:
        suggestion = "您好，我已经完整查看了您当前会话上下文，正在为您核对最新处理进度，确认后第一时间同步给您。"

    return {"suggestion": suggestion, "citations": citations, "model": "deterministic"}


# ---- Auto Analysis & QA ----


@app.post("/v1/analyze/conversation")
async def analyze_conversation(
    req: AnalyzeConversationRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    transcript = "\n".join(
        f"[{m.get('senderType', 'unknown')}] {scrub_pii(str(m.get('content', '')))}"
        for m in req.messages[-30:]
        if not m.get("internalNote")
    )

    llm_res = await gateway.chat_completion(
        tenant_id=req.tenantId,
        scene="auto_analysis",
        site_id=req.siteId,
        json_mode=True,
        messages=[
            {
                "role": "system",
                "content": (
                    "你是企业级客服质检与运营分析专家。请分析以下客服会话并严格返回 JSON 对象，字段如下：\n"
                    '{"summary":"不超过80字的结构化摘要","intentCategory":"如 账单计费/产品咨询/技术接入/售后物流/投诉升级",'
                    '"tags":["标签1","标签2"],"sentiment":"平和/满意/焦虑/急迫/高意向",'
                    '"accuracyScore":0-100数字,"toneScore":0-100数字,"complianceScore":0-100数字,'
                    '"resolved":true/false,"knowledgeGapTopic":"若知识库未覆盖或低置信度转人工则填写具体缺口主题，否则为null",'
                    '"suggestedFaqQuestion":"若有缺口或高频疑问则给出脱敏后的标准FAQ问法，否则为null",'
                    '"reasoning":"不超过100字的评分依据"}'
                ),
            },
            {
                "role": "user",
                "content": f"站点：{req.siteName}\n会话记录：\n{transcript or '（空会话）'}",
            },
        ],
    )

    if llm_res and llm_res.get("text"):
        parsed = _extract_json(llm_res["text"])
        if isinstance(parsed, dict):
            return {
                "summary": str(parsed.get("summary") or f"{req.siteName} 客户咨询会话"),
                "intentCategory": str(parsed.get("intentCategory") or "综合咨询"),
                "tags": parsed.get("tags") if isinstance(parsed.get("tags"), list) else [],
                "sentiment": str(parsed.get("sentiment") or "平和"),
                "accuracyScore": max(0, min(100, float(parsed.get("accuracyScore", 88)))),
                "toneScore": max(0, min(100, float(parsed.get("toneScore", 92)))),
                "complianceScore": max(0, min(100, float(parsed.get("complianceScore", 95)))),
                "resolved": bool(parsed.get("resolved", True)),
                "knowledgeGapTopic": parsed.get("knowledgeGapTopic") or None,
                "suggestedFaqQuestion": parsed.get("suggestedFaqQuestion") or None,
                "reasoning": str(parsed.get("reasoning") or "由 AI 自动质检模型评估生成"),
                "analysisMode": f"ai:{llm_res['model']}",
            }

    # Deterministic fallback when no LLM configured
    visitor_msgs = [str(m.get("content", "")) for m in req.messages if m.get("senderType") == "visitor"]
    first_q = scrub_pii(visitor_msgs[0]) if visitor_msgs else "客户咨询"
    joined = " ".join(visitor_msgs)
    low_conf = any(
        m.get("confidence") is not None and float(m["confidence"]) < 0.72
        for m in req.messages
        if m.get("senderType") == "ai"
    )
    had_handoff = any("转接" in str(m.get("content", "")) or "接管" in str(m.get("content", "")) for m in req.messages)

    if any(k in joined for k in ["账单", "超额", "退款", "发票", "减免"]):
        intent = "账单与计费"
        tags = ["账单核算", "费用减免"]
    elif any(k in joined for k in ["SDK", "React", "HMAC", "接口", "API", "接入"]):
        intent = "技术接入"
        tags = ["多端嵌入", "接口开发"]
    elif any(k in joined for k in ["订单", "物流", "发货"]):
        intent = "售后与物流"
        tags = ["物流跟踪"]
    elif any(k in joined for k in ["私有化", "报价", "企业版", "演示"]):
        intent = "售前与报价"
        tags = ["企业版咨询", "高意向"]
    else:
        intent = "产品咨询"
        tags = ["常规答疑"]

    gap_topic = f"{intent}：{first_q[:28]}" if (low_conf or had_handoff) else None
    return {
        "summary": f"访客在 {req.siteName} 咨询「{first_q[:38]}」，归类为{intent}。",
        "intentCategory": intent,
        "tags": tags,
        "sentiment": "急迫" if had_handoff else "平和",
        "accuracyScore": 78.0 if low_conf else 91.5,
        "toneScore": 94.0,
        "complianceScore": 98.0,
        "resolved": True,
        "knowledgeGapTopic": gap_topic,
        "suggestedFaqQuestion": f"如何处理「{first_q[:36]}」？" if gap_topic else None,
        "reasoning": "当前未绑定自动分析模型，已通过规则与置信度日志执行确定性基线质检（配置 AI API 后自动升级深度评估）。",
        "analysisMode": "deterministic-fallback",
    }


# ---- AI FAQ Generation & Conversation Mining ----


@app.post("/v1/faq/generate-from-source")
async def generate_faq_from_source(
    req: FaqFromSourceRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    joined_chunks = "\n\n".join(
        f"[片段{i+1}] {c[:700]}" for i, c in enumerate(req.chunks[:12])
    )
    count = max(1, min(20, req.count))

    llm_res = await gateway.chat_completion(
        tenant_id=req.tenantId,
        scene="faq_generation",
        json_mode=True,
        messages=[
            {
                "role": "system",
                "content": (
                    "你是企业知识库运营专家。请从给定文档内容中提炼高质量、可直接用于客服问答的中文 FAQ，"
                    '严格返回 JSON 对象：{"items":[{"question":"标准问法","similarQuestions":["相似问1","相似问2"],'
                    '"answer":"准确、清晰、结构化的答复（不超过260字）"}]}。不要编造文档中不存在的数据或承诺。'
                ),
            },
            {
                "role": "user",
                "content": f"文档标题：《{req.sourceTitle}》\n需要提炼条数：{count}\n\n文档内容：\n{joined_chunks}",
            },
        ],
    )

    raw_items: list[dict[str, Any]] = []
    mode = "deterministic-fallback"
    if llm_res and llm_res.get("text"):
        parsed = _extract_json(llm_res["text"])
        if isinstance(parsed, dict) and isinstance(parsed.get("items"), list):
            raw_items = parsed["items"]
            mode = f"ai:{llm_res['model']}"
        elif isinstance(parsed, list):
            raw_items = parsed
            mode = f"ai:{llm_res['model']}"

    if not raw_items:
        for i, chunk in enumerate(req.chunks[:count]):
            clean_c = chunk.strip()
            if not clean_c:
                continue
            first_line = re.sub(r"^[【#\-\s]+|[】\s]+$", "", clean_c.split("\n")[0])[:36]
            raw_items.append(
                {
                    "question": f"关于「{req.sourceTitle}」中的{first_line or f'核心说明 {i+1}'}，具体规则是什么？",
                    "similarQuestions": [f"{req.sourceTitle} {first_line} 怎么处理？"],
                    "answer": clean_c[:320],
                }
            )

    enriched: list[dict[str, Any]] = []
    for item in raw_items[:count]:
        q = str(item.get("question", "")).strip()
        a = str(item.get("answer", "")).strip()
        if not q or not a:
            continue
        dup_id, dup_score = await find_duplicate_chunk(gateway, req.tenantId, q)
        enriched.append(
            {
                "question": q,
                "similarQuestions": [
                    str(s).strip()
                    for s in (item.get("similarQuestions") or [])
                    if str(s).strip()
                ][:5],
                "answer": a,
                "duplicateChunkId": dup_id,
                "duplicateScore": round(dup_score, 3),
            }
        )

    return {"mode": mode, "items": enriched}


@app.post("/v1/faq/mine-from-conversations")
async def mine_faq_from_conversations(
    req: FaqMineRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    max_items = max(1, min(15, req.maxItems))

    # Mandatory PII scrubbing before any LLM invocation or FAQ output
    scrubbed_blocks: list[str] = []
    for t in req.transcripts[:15]:
        cid = t.get("conversationId", "")
        gap = t.get("knowledgeGapTopic") or ""
        msgs = t.get("messages") or []
        lines = [
            f"  {m.get('senderType', 'unknown')}: {scrub_pii(str(m.get('content', '')))}"
            for m in msgs[:12]
            if not m.get("internalNote")
        ]
        scrubbed_blocks.append(
            f"会话 {cid[:8]}（缺口主题：{scrub_pii(str(gap)) or '无'}）：\n" + "\n".join(lines)
        )

    llm_res = await gateway.chat_completion(
        tenant_id=req.tenantId,
        scene="faq_generation",
        json_mode=True,
        messages=[
            {
                "role": "system",
                "content": (
                    "你是客服知识运营专家。请从已脱敏的历史客服会话与知识缺口中，提炼高频且可复用的通用 FAQ。"
                    "严禁在输出中保留任何个人手机号、邮箱、订单号、密钥或特定客户名称。"
                    '严格返回 JSON 对象：{"items":[{"question":"通用标准问法","similarQuestions":["相似问1"],'
                    '"answer":"可复用的标准答复"}]}。'
                ),
            },
            {
                "role": "user",
                "content": f"最多提炼 {max_items} 条 FAQ：\n\n" + "\n\n".join(scrubbed_blocks),
            },
        ],
    )

    raw_items: list[dict[str, Any]] = []
    mode = "deterministic-fallback"
    if llm_res and llm_res.get("text"):
        parsed = _extract_json(llm_res["text"])
        if isinstance(parsed, dict) and isinstance(parsed.get("items"), list):
            raw_items = parsed["items"]
            mode = f"ai:{llm_res['model']}"

    if not raw_items:
        for t in req.transcripts[:max_items]:
            msgs = t.get("messages") or []
            v_msg = next((scrub_pii(str(m.get("content", ""))) for m in msgs if m.get("senderType") == "visitor"), "")
            a_msg = next(
                (
                    scrub_pii(str(m.get("content", "")))
                    for m in reversed(msgs)
                    if m.get("senderType") in ("agent", "ai") and not m.get("internalNote")
                ),
                "",
            )
            if v_msg and a_msg:
                raw_items.append(
                    {
                        "question": v_msg[:80],
                        "similarQuestions": [],
                        "answer": a_msg[:320],
                    }
                )

    enriched: list[dict[str, Any]] = []
    for item in raw_items[:max_items]:
        q = scrub_pii(str(item.get("question", "")).strip())
        a = scrub_pii(str(item.get("answer", "")).strip())
        if not q or not a:
            continue
        dup_id, dup_score = await find_duplicate_chunk(gateway, req.tenantId, q)
        enriched.append(
            {
                "question": q,
                "similarQuestions": [
                    scrub_pii(str(s).strip())
                    for s in (item.get("similarQuestions") or [])
                    if str(s).strip()
                ][:5],
                "answer": a,
                "duplicateChunkId": dup_id,
                "duplicateScore": round(dup_score, 3),
            }
        )

    return {"mode": mode, "items": enriched}


@app.post("/v1/faq/analyze")
async def faq_analyze(
    req: FaqAnalyzeRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    return await analyze_for_faq(req, gateway=gateway)


@app.post("/v1/leads/clean")
async def clean_lead(
    req: LeadCleanRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    return await clean_lead_structured(req, gateway=gateway)


@app.post("/v1/evolution/lead-insight")
async def evolution_lead_insight(
    req: LeadInsightAnalyzeRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    return await analyze_lead_conversation_insight(req, gateway=gateway)


@app.post("/v1/evolution/propose-patches")
async def evolution_propose_patches(
    req: ProposePromptPatchesRequest,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    return await propose_prompt_optimizations(req, gateway=gateway)


class InternalReloadRequest(BaseModel):
    restartProcess: bool = False


@app.post("/internal/reload")
async def internal_reload(
    req: InternalReloadRequest | None = None,
    x_internal_token: str | None = Header(default=None),
):
    _verify_internal_token(x_internal_token)
    resolver.invalidate(None)
    supervised = os.getenv("OMNIDESK_SUPERVISED", "").lower() in ("1", "true", "yes") or bool(
        os.getenv("INVOCATION_ID") or Path("/.dockerenv").exists()
    )
    will_restart = bool(req and req.restartProcess and supervised)
    if will_restart:
        loop = asyncio.get_running_loop()
        loop.call_later(0.6, lambda: os._exit(0))
    return {
        "ok": True,
        "cacheInvalidated": True,
        "supervised": supervised,
        "restarting": will_restart,
        "pid": os.getpid(),
    }

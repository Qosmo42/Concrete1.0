import hashlib
import json
import re
from typing import Any

from pydantic import BaseModel, Field

from .crypto_utils import scrub_pii
from .gateway import ProviderGateway

OBJECTION_RE = re.compile(
    r"(?:不想留|不留电话|不留手机|不方便接|不方便留|别打电话|不要打电话|先发文字|先在线|怕骚扰|先看看|暂不留|太贵|预算有限|对比一下|再考虑)",
    re.IGNORECASE,
)

PHONE_OR_WX_RE = re.compile(
    r"(?:(?<!\d)(?:\+?86[\s\-.]?)?1[3-9]\d[\s\-.]?\d{4}[\s\-.]?\d{4}(?!\d)|一[三四五六七八九][零〇一二两三四五六七八九]{9}|(?:微信|微信号|加微|v信|wechat|vx|wx)\s*(?:号)?\s*[:：是为\s]*[a-zA-Z0-9_\-]{5,32}|\[手机号\])",
    re.IGNORECASE,
)

WX_RAW_RE = re.compile(
    r"((?:微信|微信号|加微|v信|wechat|vx|wx)\s*(?:号)?\s*[:：是为]?\s*)[a-zA-Z0-9_\-]{5,32}",
    re.IGNORECASE,
)

LEAD_RECEIPT_RE = re.compile(r"^已收到您的联系方式[（(]")
EXTERNAL_URL_RE = re.compile(r"https?://[^\s\"'<>）)]+", re.IGNORECASE)

NAME_INTRO_RE = re.compile(r"(?:我姓|我叫|我是)[\u4e00-\u9fff]{1,3}")
SALUTATION_RE = re.compile(r"[\u4e00-\u9fff]{1,2}(?:总|先生|女士|老师|经理|律师)(?=您好|你好|，|,)")

GUARDRAIL_FORBIDDEN_RE = re.compile(
    r"(?:100%\s*(?:胜诉|包过|成功|退款|有效)|包赢|包过承诺|保过|绝对没有风险|全网最低价)",
    re.IGNORECASE,
)

FIELD_MAX_LENGTHS: dict[tuple[str, str], int] = {
    ("agent_prompt", "objectionHandling"): 1500,
    ("agent_prompt", "outputStylePrompt"): 4000,
    ("agent_prompt", "rolePrompt"): 6000,
    ("agent_prompt", "knowledgePrompt"): 6000,
    ("agent_prompt", "leadGuidePrompt"): 6000,
    ("agent_prompt", "leadTriggerTiming"): 32,
    ("site_marketing", "valueHook"): 200,
    ("site_marketing", "highIntentKeywords"): 1600,
    ("site_marketing", "leadTriggerTiming"): 32,
}

HOOK_CANDIDATE_PATTERNS = [
    re.compile(r"免费[^，。！？\n]{2,18}(?:方案|诊断|评估|清单|报价|测算|试听|模板|资料|演示)"),
    re.compile(r"1\s*对\s*1[^，。！？\n]{2,16}(?:顾问|专家|律师|老师|诊断|评估|解答)"),
    re.compile(r"(?:发送|发您|整理)一份[^，。！？\n]{2,18}(?:报价|对比|方案|案例|清单|手册)"),
]

ALLOWED_AGENT_PROMPT_FIELDS = {
    "leadGuidePrompt",
    "objectionHandling",
    "knowledgePrompt",
    "outputStylePrompt",
    "rolePrompt",
    "leadTriggerTiming",
}

ALLOWED_SITE_MARKETING_FIELDS = {
    "valueHook",
    "highIntentKeywords",
    "leadTriggerTiming",
}


class LeadInsightMetaPayload(BaseModel):
    captureChannel: str = "inline_card"
    intentLevel: str = "B"
    leadScore: int = 70
    intentSummary: str = ""
    leadObjectionHit: bool = False
    visitorTurnCount: int = 1
    resolvedBy: str | None = None


class LeadInsightAnalyzeRequest(BaseModel):
    tenantId: str
    siteId: str | None = None
    siteName: str = "AIChat"
    conversationId: str
    messages: list[dict[str, Any]] = Field(default_factory=list)
    leadMeta: LeadInsightMetaPayload = Field(default_factory=LeadInsightMetaPayload)
    currentValueHook: str = ""


class ProposePromptPatchesRequest(BaseModel):
    tenantId: str
    siteId: str | None = None
    siteName: str = "AIChat"
    chatMode: str = "hybrid"
    currentPrompt: dict[str, Any] = Field(default_factory=dict)
    currentMarketing: dict[str, Any] = Field(default_factory=dict)
    positiveInsights: list[dict[str, Any]] = Field(default_factory=list)
    negativeSamples: list[dict[str, Any]] = Field(default_factory=list)
    rejectedFingerprints: list[str] = Field(default_factory=list)
    maxProposals: int = 2


def sanitize_evolution_text(text: str | None) -> str:
    if not text:
        return ""
    cleaned = scrub_pii(str(text))
    cleaned = WX_RAW_RE.sub(r"\1[微信号]", cleaned)
    cleaned = NAME_INTRO_RE.sub("客户", cleaned)
    cleaned = SALUTATION_RE.sub("您", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def _extract_json_obj(text: str) -> dict[str, Any] | None:
    cleaned = text.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence:
        cleaned = fence.group(1).strip()
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        m = re.search(r"(\{[\s\S]*\})", cleaned)
        if m:
            try:
                parsed = json.loads(m.group(1))
                return parsed if isinstance(parsed, dict) else None
            except Exception:
                return None
    return None


def _violates_guardrail_lock(text: str, baseline_text: str = "") -> bool:
    if not text:
        return False
    if GUARDRAIL_FORBIDDEN_RE.search(text):
        return True
    # Must never contain raw unmasked 11-digit mobile numbers (including spaced/dotted/+86 or Chinese numerals)
    if re.search(r"(?<!\d)(?:\+?86[\s\-.]?)?1[3-9]\d[\s\-.]?\d{4}[\s\-.]?\d{4}(?!\d)", text):
        return True
    if re.search(r"一[三四五六七八九][零〇一二两三四五六七八九]{9}", text):
        return True
    # Block unauthorized external URL injection not present in baseline field value
    baseline_urls = set(EXTERNAL_URL_RE.findall(baseline_text or ""))
    for u in EXTERNAL_URL_RE.findall(text):
        if u not in baseline_urls:
            return True
    return False


def _exceeds_field_limit(target_scope: str, target_field: str, value: str) -> bool:
    max_len = FIELD_MAX_LENGTHS.get((target_scope, target_field), 4000)
    if len(value) > max_len:
        return True
    if target_scope == "site_marketing" and target_field == "highIntentKeywords":
        kws = [k.strip() for k in re.split(r"[、,，\n;；]+", value) if k.strip()]
        if not kws or len(kws) > 40 or any(len(k) > 40 for k in kws):
            return True
    return False


def _scrub_sample_dict(d: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in d.items():
        if isinstance(v, str):
            out[k] = sanitize_evolution_text(v)
        elif isinstance(v, list):
            out[k] = [sanitize_evolution_text(x) if isinstance(x, str) else x for x in v]
        else:
            out[k] = v
    return out


def _build_fingerprint(site_id: str | None, target_scope: str, target_field: str, topic_key: str) -> str:
    norm_topic = re.sub(r"[^a-zA-Z0-9\u4e00-\u9fff]+", "", (topic_key or "default").lower())[:28] or "general"
    digest = hashlib.sha1(f"{site_id or 'global'}:{target_scope}:{target_field}:{norm_topic}".encode("utf-8")).hexdigest()[:12]
    return f"{target_scope}:{target_field}:{digest}"


def _deterministic_lead_insight(req: LeadInsightAnalyzeRequest) -> dict[str, Any]:
    norm_msgs: list[dict[str, Any]] = []
    visitor_turns = 0
    conversion_msg_idx = -1

    for idx, m in enumerate(req.messages):
        sender = str(m.get("sender") or m.get("senderType") or "").lower()
        if sender not in ("visitor", "ai", "agent"):
            continue
        raw_content = str(m.get("content") or "").strip()
        if not raw_content:
            continue
        is_lead_receipt = bool(LEAD_RECEIPT_RE.search(raw_content) or m.get("isLeadReceipt"))
        has_contact = bool(PHONE_OR_WX_RE.search(raw_content))
        clean_content = sanitize_evolution_text(raw_content)
        if sender == "visitor":
            visitor_turns += 1
            if has_contact and conversion_msg_idx < 0:
                conversion_msg_idx = len(norm_msgs)
        elif is_lead_receipt and conversion_msg_idx < 0:
            conversion_msg_idx = len(norm_msgs)
        norm_msgs.append(
            {
                "idx": idx,
                "sender": sender,
                "content": clean_content,
                "hasContact": has_contact,
                "isLeadReceipt": is_lead_receipt,
                "visitorTurnNo": visitor_turns if sender == "visitor" else max(1, visitor_turns),
                "leadCardShown": bool(m.get("leadCardShown")),
            }
        )

    effective_turns = max(visitor_turns, req.leadMeta.visitorTurnCount, 1)
    first_visitor_has_contact = bool(
        norm_msgs
        and next((m for m in norm_msgs if m["sender"] == "visitor"), {}).get("hasContact")
    )

    # Winning utterance candidates: exclude post-submission inline lead receipt confirmations
    prior_replies = [
        m
        for i, m in enumerate(norm_msgs)
        if m["sender"] in ("agent", "ai")
        and not m["isLeadReceipt"]
        and (conversion_msg_idx < 0 or i < conversion_msg_idx)
    ]
    if not prior_replies:
        prior_replies = [
            m for m in norm_msgs if m["sender"] in ("agent", "ai") and not m["isLeadReceipt"]
        ]

    has_human_agent = any(m["sender"] == "agent" for m in prior_replies) or (
        conversion_msg_idx < 0 and any(m["sender"] == "agent" for m in norm_msgs)
    )

    if has_human_agent:
        attribution_type = "human_closer_win"
    elif effective_turns <= 1 and (
        first_visitor_has_contact
        or not prior_replies
        or req.leadMeta.captureChannel in ("standalone_bar", "quick_button")
    ):
        attribution_type = "spontaneous_high_intent"
    else:
        attribution_type = "agent_persuaded"

    # Determine conversion turn & key utterances
    pivot_idx = conversion_msg_idx if conversion_msg_idx >= 0 else len(norm_msgs) - 1
    converted_at_turn = (
        norm_msgs[pivot_idx]["visitorTurnNo"]
        if 0 <= pivot_idx < len(norm_msgs)
        else effective_turns
    )

    human_replies = [m for m in prior_replies if m["sender"] == "agent"]
    chosen_reply = (human_replies[-1] if human_replies else (prior_replies[-1] if prior_replies else None))
    winning_utterance = (chosen_reply["content"][:280] if chosen_reply else "")

    # Visitor trigger quote: substantive visitor question/objection before conversion
    visitor_candidates = [
        m
        for i, m in enumerate(norm_msgs)
        if m["sender"] == "visitor"
        and len(m["content"]) >= 5
        and m["content"] not in ("[手机号]", "手机号 [手机号]")
    ]
    objection_msgs = [m for m in visitor_candidates if OBJECTION_RE.search(m["content"])]
    chosen_visitor = (
        objection_msgs[-1]
        if objection_msgs
        else (visitor_candidates[0] if visitor_candidates else None)
    )
    visitor_trigger_quote = chosen_visitor["content"][:220] if chosen_visitor else ""

    buyer_core_intent = sanitize_evolution_text(req.leadMeta.intentSummary)[:160]
    if not buyer_core_intent:
        buyer_core_intent = visitor_trigger_quote[:140] or f"咨询「{req.siteName}」业务方案与报价"

    # Detect effective hook mentioned in replies
    effective_hook = ""
    all_reply_text = " ".join(m["content"] for m in prior_replies)
    for pat in HOOK_CANDIDATE_PATTERNS:
        found = pat.search(all_reply_text)
        if found:
            effective_hook = found.group(0).strip()
            break
    if not effective_hook and attribution_type != "spontaneous_high_intent":
        effective_hook = sanitize_evolution_text(req.currentValueHook)[:80]

    objection_resolved = ""
    if objection_msgs or req.leadMeta.leadObjectionHit:
        raw_obj = objection_msgs[-1]["content"][:80] if objection_msgs else "访客初期对直接留电话存在顾虑"
        objection_resolved = f"化解顾虑（{raw_obj}）后成功转化"

    tactic_tags: list[str] = []
    if attribution_type == "human_closer_win":
        tactic_tags.append("真人坐席接管促单")
    elif attribution_type == "spontaneous_high_intent":
        tactic_tags.append("首轮高意向直留")
    else:
        tactic_tags.append("先答疑后顺势邀号")

    if objection_resolved:
        tactic_tags.append("异议降压反转")
    if effective_hook:
        tactic_tags.append("具体价值钩子")
    if chosen_reply and len(chosen_reply["content"]) <= 180:
        tactic_tags.append("短句精炼沟通")
    if chosen_reply and ("？" in chosen_reply["content"] or "?" in chosen_reply["content"]):
        tactic_tags.append("轻量追问互动")

    if attribution_type == "human_closer_win":
        takeaway = "人工坐席介入后通过针对性答疑与明确跟进承诺促成留资，建议将该坐席应答句式沉淀至 AI 引导话术。"
    elif attribution_type == "spontaneous_high_intent":
        takeaway = "访客带明确采购意向首轮直留联系方式，建议将其核心问题沉淀至高优 FAQ，无需据此大幅改动引导话术。"
    elif objection_resolved:
        takeaway = "访客初期存在顾虑，AI 通过不施压的专业解答建立信任后成功反转拿号，适合提炼至异议安抚模板。"
    else:
        takeaway = f"在第 {converted_at_turn} 轮结合专业解答与「{effective_hook or '专属回访评估'}」价值钩子自然促成留资。"

    return {
        "attributionType": attribution_type,
        "buyerCoreIntent": buyer_core_intent,
        "convertedAtTurn": max(1, int(converted_at_turn)),
        "winningUtterance": winning_utterance,
        "visitorTriggerQuote": visitor_trigger_quote,
        "effectiveHook": effective_hook,
        "objectionResolved": objection_resolved,
        "tacticTags": tactic_tags[:5],
        "coachingTakeaway": takeaway,
        "confidence": 0.82 if attribution_type != "spontaneous_high_intent" else 0.90,
        "engineMode": "hybrid-deterministic",
    }


async def analyze_lead_conversation_insight(
    req: LeadInsightAnalyzeRequest,
    gateway: ProviderGateway,
) -> dict[str, Any]:
    baseline = _deterministic_lead_insight(req)
    if not req.messages:
        return baseline

    sanitized_lines: list[str] = []
    window_msgs = req.messages[-28:]
    start_offset = max(0, len(req.messages) - len(window_msgs))
    for idx, m in enumerate(window_msgs):
        sender = str(m.get("sender") or m.get("senderType") or "visitor").lower()
        if sender not in ("visitor", "ai", "agent"):
            continue
        raw_c = str(m.get("content") or "").strip()
        is_receipt = bool(LEAD_RECEIPT_RE.search(raw_c) or m.get("isLeadReceipt"))
        role_label = "访客" if sender == "visitor" else ("人工坐席" if sender == "agent" else "AI顾问")
        card_tag = " [已弹留资卡]" if m.get("leadCardShown") else ""
        receipt_tag = " [留资提交后系统回执-非促单话术]" if is_receipt else ""
        sanitized_lines.append(
            f"#{start_offset + idx + 1} {role_label}{card_tag}{receipt_tag}: {sanitize_evolution_text(raw_c)}"
        )

    if not sanitized_lines:
        return baseline

    system_prompt = (
        "你是企业级获客对话智能分析师（借鉴 Cresta Winning Behaviors 与 Gong 成交归因方法论）。\n"
        "请分析这通【已成功留资】的客户对话记录，识别真正促成留资的制胜因素，并严格防范幸存者偏差。\n"
        "归因分类 attributionType 必须三选一：\n"
        "- 'human_closer_win'：对话中有【人工坐席】参与应答并促成客户留资（极高学习价值）；\n"
        "- 'agent_persuaded'：纯 AI 接待，经过有效答疑、抛出利益钩子或化解顾虑后促成留资；\n"
        "- 'spontaneous_high_intent'：访客首轮刚开口就直接主动留下手机号/微信号，并非被话术说服（防幸存者偏差）。\n"
        "严格要求：\n"
        "1. 输出的所有字段严禁出现任何真实手机号、微信号、人名、邮箱，必须保持脱敏。\n"
        "2. 仅输出合法 JSON 对象，字段如下：\n"
        "{\n"
        '  "attributionType": "human_closer_win" | "agent_persuaded" | "spontaneous_high_intent",\n'
        '  "buyerCoreIntent": "客户真实核心业务诉求（40字内）",\n'
        '  "convertedAtTurn": 整数(第几轮访客发言前后达成留资),\n'
        '  "winningUtterance": "最关键的一句 AI 或人工坐席促单/破冰/安抚原话摘录（180字内，若首轮自发直留可填首轮确认语）",\n'
        '  "visitorTriggerQuote": "留资前访客最具代表性的业务提问或顾虑原话（120字内，供后续沙盒回测使用）",\n'
        '  "effectiveHook": "实际打动客户的利益钩子（如免费报价测算表/1对1律师评估，35字内，无则空串）",\n'
        '  "objectionResolved": "成功化解的客户顾虑（如怕电话骚扰/价格顾虑，60字内，无则空串）",\n'
        '  "tacticTags": ["2~4个简短制胜策略标签，每个8字内"],\n'
        '  "coachingTakeaway": "一句话总结本通对话可供 AI 提示词借鉴的实战经验（100字内）",\n'
        '  "confidence": 0.65~0.98 浮点数\n'
        "}"
    )

    user_prompt = json.dumps(
        {
            "siteName": req.siteName,
            "captureChannel": req.leadMeta.captureChannel,
            "intentLevel": req.leadMeta.intentLevel,
            "leadScore": req.leadMeta.leadScore,
            "leadObjectionHit": req.leadMeta.leadObjectionHit,
            "currentValueHook": sanitize_evolution_text(req.currentValueHook),
            "baselineAttributionHint": baseline["attributionType"],
            "transcript": sanitized_lines,
        },
        ensure_ascii=False,
    )

    llm_res = None
    parsed = None
    for scene_name in ("auto_analysis", "chat_reply"):
        cand_res = await gateway.chat_completion(
            tenant_id=req.tenantId,
            scene=scene_name,
            site_id=req.siteId,
            json_mode=True,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        )
        if cand_res and cand_res.get("text"):
            cand_parsed = _extract_json_obj(cand_res["text"])
            if cand_parsed:
                llm_res = cand_res
                parsed = cand_parsed
                break

    if not llm_res or not parsed:
        return baseline

    attr = str(parsed.get("attributionType") or "").strip()
    if attr not in ("human_closer_win", "agent_persuaded", "spontaneous_high_intent"):
        attr = baseline["attributionType"]
    # Bidirectional provenance guardrails:
    # 1) If human agent actually participated before conversion, keep human_closer_win
    # 2) If NO human agent participated, never allow LLM hallucination of human_closer_win
    # 3) If baseline detected 1-turn spontaneous drop without persuasion, keep spontaneous_high_intent
    if baseline["attributionType"] == "human_closer_win":
        attr = "human_closer_win"
    elif attr == "human_closer_win":
        attr = baseline["attributionType"]
    if baseline["attributionType"] == "spontaneous_high_intent":
        attr = "spontaneous_high_intent"

    raw_win = sanitize_evolution_text(parsed.get("winningUtterance"))[:280]
    if not raw_win or LEAD_RECEIPT_RE.search(raw_win):
        raw_win = baseline["winningUtterance"]

    tags_raw = parsed.get("tacticTags")
    tags = (
        [sanitize_evolution_text(str(t))[:16] for t in tags_raw if str(t).strip()][:5]
        if isinstance(tags_raw, list)
        else baseline["tacticTags"]
    ) or baseline["tacticTags"]

    try:
        turn_no = max(1, min(50, int(parsed.get("convertedAtTurn", baseline["convertedAtTurn"]))))
    except Exception:
        turn_no = baseline["convertedAtTurn"]

    try:
        conf = round(max(0.55, min(0.99, float(parsed.get("confidence", 0.88)))), 3)
    except Exception:
        conf = 0.88

    return {
        "attributionType": attr,
        "buyerCoreIntent": sanitize_evolution_text(parsed.get("buyerCoreIntent"))[:160] or baseline["buyerCoreIntent"],
        "convertedAtTurn": turn_no,
        "winningUtterance": raw_win,
        "visitorTriggerQuote": sanitize_evolution_text(parsed.get("visitorTriggerQuote"))[:220] or baseline["visitorTriggerQuote"],
        "effectiveHook": sanitize_evolution_text(parsed.get("effectiveHook"))[:80] or baseline["effectiveHook"],
        "objectionResolved": sanitize_evolution_text(parsed.get("objectionResolved"))[:120] or baseline["objectionResolved"],
        "tacticTags": tags,
        "coachingTakeaway": sanitize_evolution_text(parsed.get("coachingTakeaway"))[:200] or baseline["coachingTakeaway"],
        "confidence": conf,
        "engineMode": f"ai:{llm_res.get('model', 'llm')}",
    }


def _get_current_field_value(
    target_scope: str,
    target_field: str,
    current_prompt: dict[str, Any],
    current_marketing: dict[str, Any],
) -> str:
    if target_scope == "agent_prompt":
        variables = current_prompt.get("variables") or {}
        if target_field == "objectionHandling":
            return str(variables.get("objectionHandling") or "").strip()
        if target_field == "leadTriggerTiming":
            return str(variables.get("leadTriggerTiming") or "inherit").strip()
        return str(current_prompt.get(target_field) or "").strip()

    if target_field == "highIntentKeywords":
        kws = current_marketing.get("highIntentKeywords") or []
        return "、".join(str(k).strip() for k in kws if str(k).strip())
    return str(current_marketing.get(target_field) or "").strip()


def _deterministic_proposals(req: ProposePromptPatchesRequest) -> list[dict[str, Any]]:
    proposals: list[dict[str, Any]] = []
    rejected = set(req.rejectedFingerprints or [])
    positives = [
        p
        for p in req.positiveInsights
        if p.get("attributionType") != "spontaneous_high_intent" or len(req.positiveInsights) == 1
    ]
    negatives = req.negativeSamples or []

    sample_quote = next(
        (
            sanitize_evolution_text(p.get("visitorTriggerQuote") or p.get("buyerCoreIntent"))
            for p in positives
            if (p.get("visitorTriggerQuote") or p.get("buyerCoreIntent"))
        ),
        "",
    ) or next(
        (
            sanitize_evolution_text(n.get("lastVisitorMessage"))
            for n in negatives
            if n.get("lastVisitorMessage")
        ),
        "请问你们具体怎么收费？能先在线发个方案大概了解下吗？",
    )

    # Proposal Candidate 1: Objection handling / low-friction turnaround
    has_obj_signal = any(p.get("objectionResolved") for p in positives) or any(
        n.get("unconvertedReason") == "objection" for n in negatives
    )
    if has_obj_signal:
        before_obj = _get_current_field_value(
            "agent_prompt", "objectionHandling", req.currentPrompt, req.currentMarketing
        )
        winning_rebuttal = next(
            (
                sanitize_evolution_text(p.get("winningUtterance"))
                for p in positives
                if p.get("objectionResolved") and p.get("winningUtterance")
            ),
            "",
        )
        snippet = (
            "当客户顾虑留电话或表示“先在线了解”时，采用「共情降压 → 给微证据/区间测算 → 轻量可选承接」三步法："
            "先明确承诺“完全理解，我们先在对话框里帮您把核心费用/方案梳理清楚，绝不强行打扰”；"
            "紧接着主动追问 1 个低门槛需求维度推进对话，仅在客户需要发送完整测算表或案例资料时提示留手机号或微信号均可。"
        )
        if winning_rebuttal and len(winning_rebuttal) >= 16:
            snippet += f"\n实战验证高转化表达参考：「{winning_rebuttal[:120]}」"

        suggested_obj = f"{before_obj}\n{snippet}".strip() if before_obj and snippet not in before_obj else snippet
        fp = _build_fingerprint(req.siteId, "agent_prompt", "objectionHandling", "low_friction_rebuttal")
        if (
            fp not in rejected
            and suggested_obj != before_obj
            and not _violates_guardrail_lock(suggested_obj, before_obj)
            and not _exceeds_field_limit("agent_prompt", "objectionHandling", suggested_obj)
        ):
            proposals.append(
                {
                    "targetScope": "agent_prompt",
                    "targetField": "objectionHandling",
                    "patchMode": "append_snippet" if before_obj else "replace_section",
                    "title": "强化访客婉拒留电时的「共情降压 + 微承诺」反转话术",
                    "diagnosisSummary": (
                        f"对比近期 {len(positives)} 通留资对话与 {len(negatives)} 通未留资样本发现："
                        "访客表达“先看看/怕骚扰”后，直接停止引导或生硬重申留电均易流失；"
                        "先给区间判断并用“线上先测算、需要完整资料再留微信或电话”承接的会话留资反转率显著更高。"
                    ),
                    "expectedImpact": "降低「婉拒留电」类会话跳出率，提升多轮信任反转留资",
                    "beforeValue": before_obj,
                    "suggestedValue": suggested_obj,
                    "snippetOnly": snippet,
                    "replayTestMessage": "我先在线了解一下大概报价就行，暂时不太方便留手机号。",
                    "fingerprint": fp,
                    "confidence": 0.86,
                    "engineMode": "hybrid-deterministic",
                }
            )

    # Proposal Candidate 2: Lead guide prompt with proven value hook / human closer pattern
    before_lead = _get_current_field_value(
        "agent_prompt", "leadGuidePrompt", req.currentPrompt, req.currentMarketing
    )
    proven_hooks = [
        sanitize_evolution_text(p.get("effectiveHook"))
        for p in positives
        if p.get("effectiveHook")
    ]
    top_hook = proven_hooks[0] if proven_hooks else str(req.currentMarketing.get("valueHook") or "专属方案测算清单")
    human_win = next((p for p in positives if p.get("attributionType") == "human_closer_win"), None)
    lead_snippet = (
        f"【实战验证促单准则】回答报价、部署或定制问题时，先给出 2 点具体专业结论建立信任，"
        f"结尾采用「二选一轻追问 + 具体交付物钩子（如：{top_hook}）」自然过渡邀号，"
        "避免在未解决客户当前疑问前空泛索要联系方式。"
    )
    if human_win and human_win.get("winningUtterance"):
        lead_snippet += f"\n人工坐席成交示范参考：「{sanitize_evolution_text(human_win['winningUtterance'])[:120]}」"

    suggested_lead = f"{before_lead}\n\n{lead_snippet}".strip() if before_lead else lead_snippet
    fp_lead = _build_fingerprint(req.siteId, "agent_prompt", "leadGuidePrompt", f"hook_{top_hook[:12]}")
    if (
        len(proposals) < req.maxProposals
        and fp_lead not in rejected
        and lead_snippet not in before_lead
        and not _violates_guardrail_lock(suggested_lead, before_lead)
        and not _exceeds_field_limit("agent_prompt", "leadGuidePrompt", suggested_lead)
    ):
        proposals.append(
            {
                "targetScope": "agent_prompt",
                "targetField": "leadGuidePrompt",
                "patchMode": "append_snippet",
                "title": "在留电引导指令中注入实战验证的「结论先行 + 具体交付物钩子」范式",
                "diagnosisSummary": (
                    f"从站点「{req.siteName}」成功留资会话中提炼发现，打动客户留号的关键触点集中在具体可感知的「{top_hook}」，"
                    "而仅弹留资卡却缺乏具体权益铺垫的会话更容易出现「弹卡未填」。"
                ),
                "expectedImpact": "提升留资卡提交转化率与第 2~3 轮自然留号率",
                "beforeValue": before_lead,
                "suggestedValue": suggested_lead,
                "snippetOnly": lead_snippet,
                "replayTestMessage": sample_quote,
                "fingerprint": fp_lead,
                "confidence": 0.85,
                "engineMode": "hybrid-deterministic",
            }
        )

    # Proposal Candidate 3: Site valueHook upgrade if proven hook differs meaningfully
    cur_site_hook = _get_current_field_value(
        "site_marketing", "valueHook", req.currentPrompt, req.currentMarketing
    )
    if (
        len(proposals) < req.maxProposals
        and proven_hooks
        and proven_hooks[0]
        and proven_hooks[0] != cur_site_hook
        and len(proven_hooks[0]) >= 6
    ):
        fp_hook = _build_fingerprint(req.siteId, "site_marketing", "valueHook", proven_hooks[0])
        if (
            fp_hook not in rejected
            and not _violates_guardrail_lock(proven_hooks[0], cur_site_hook)
            and not _exceeds_field_limit("site_marketing", "valueHook", proven_hooks[0])
        ):
            proposals.append(
                {
                    "targetScope": "site_marketing",
                    "targetField": "valueHook",
                    "patchMode": "update_value",
                    "title": f"将站点留电核心利益钩子升级为实测高转化的「{proven_hooks[0]}」",
                    "diagnosisSummary": (
                        f"当前站点配置的通用钩子为「{cur_site_hook or '未设置'}」，但真实留资对话中促成客户留号的利益点为「{proven_hooks[0]}」。"
                    ),
                    "expectedImpact": "直接强化站点留电卡片与 {{valueHook}} 变量吸引力",
                    "beforeValue": cur_site_hook,
                    "suggestedValue": proven_hooks[0],
                    "snippetOnly": proven_hooks[0],
                    "replayTestMessage": sample_quote,
                    "fingerprint": fp_hook,
                    "confidence": 0.84,
                    "engineMode": "hybrid-deterministic",
                }
            )

    return proposals[: max(1, min(3, req.maxProposals))]


async def propose_prompt_optimizations(
    req: ProposePromptPatchesRequest,
    gateway: ProviderGateway,
) -> dict[str, Any]:
    max_items = max(1, min(3, int(req.maxProposals or 2)))
    rejected = set(req.rejectedFingerprints or [])
    baseline_list = _deterministic_proposals(req)

    if not req.positiveInsights and not req.negativeSamples:
        return {"engineMode": "hybrid-deterministic", "items": []}

    variables = req.currentPrompt.get("variables") or {}
    system_prompt = (
        "你是世界级 AI 客服与获客增长提示词架构师（融合 Intercom Fin Guidance、Decagon Duet 局部补丁与 Cresta 销冠话术提炼方法论）。\n"
        "请对比该站点的【成功留资对话制胜洞察（正样本）】与【聊完未留资流失样本（负样本）】，结合【当前生效提示词与站点营销配置】，"
        f"生成 1 到 {max_items} 条高价值、可由管理员一键审阅采纳的【字段级局部优化提案】。\n"
        "核心铁律：\n"
        "1. 事实归 FAQ，策略归话术！绝对不要把具体临时价格数字、客户隐私（手机号/微信/人名）写进提示词。\n"
        "2. 护栏红线锁定：严禁修改 guardrailPrompt，严禁生成任何“100%包过/胜诉/虚假折扣”或高压骚扰逼单话术，必须遵守当前 guardrailPrompt。\n"
        "3. 拒绝破坏性整篇重写：对提示词文本字段优先采用在原有规则基础上融合或追加精炼高转化示范（保留原有 `{{siteName}}` / `{{valueHook}}` / `{{slaText}}` / `{{personaTitle}}` 等模板变量！）。\n"
        "4. targetScope 与 targetField 只能从以下合法组合中选择：\n"
        "   - targetScope='agent_prompt' 时，targetField 只能是 'leadGuidePrompt' | 'objectionHandling' | 'knowledgePrompt' | 'outputStylePrompt' | 'rolePrompt' | 'leadTriggerTiming'\n"
        "     （当 targetField='leadTriggerTiming' 时，suggestedValue 只能是 'first_turn' | 'after_answer' | 'intent_or_turn2'）\n"
        "   - targetScope='site_marketing' 时，targetField 只能是 'valueHook' | 'highIntentKeywords' | 'leadTriggerTiming'\n"
        "     （当 targetField='highIntentKeywords' 时，suggestedValue 用顿号「、」分隔完整关键词列表）\n"
        "5. 仅输出合法 JSON 对象：\n"
        "{\n"
        '  "proposals": [\n'
        "    {\n"
        '      "targetScope": "agent_prompt" | "site_marketing",\n'
        '      "targetField": "合法字段名",\n'
        '      "patchMode": "append_snippet" | "replace_section" | "update_value",\n'
        '      "topicKey": "简短英文或中文主题标识用于去重",\n'
        '      "title": "简明扼要的提案标题（32字内）",\n'
        '      "diagnosisSummary": "正反样本对比归因依据：从留资样本与未留资样本对比中发现了什么规律（160字内）",\n'
        '      "expectedImpact": "预期改善指标（45字内）",\n'
        '      "suggestedValue": "采纳后该字段可直接落库的完整新文本（保留原有核心约束与 {{变量}}）",\n'
        '      "snippetOnly": "本次核心新增或改动的那段精华话术摘要（160字内）",\n'
        '      "replayTestMessage": "用于沙盒 A/B 对比回测的 1 句真实代表性访客提问或顾虑（脱敏）",\n'
        '      "confidence": 0.70~0.96 浮点数\n'
        "    }\n"
        "  ]\n"
        "}"
    )

    scrubbed_positives = [_scrub_sample_dict(p) for p in req.positiveInsights[:8] if isinstance(p, dict)]
    scrubbed_negatives = [_scrub_sample_dict(n) for n in req.negativeSamples[:6] if isinstance(n, dict)]

    user_prompt = json.dumps(
        {
            "siteName": req.siteName,
            "chatMode": req.chatMode,
            "currentPrompt": {
                "name": req.currentPrompt.get("name"),
                "category": req.currentPrompt.get("category"),
                "rolePrompt": req.currentPrompt.get("rolePrompt"),
                "knowledgePrompt": req.currentPrompt.get("knowledgePrompt"),
                "leadGuidePrompt": req.currentPrompt.get("leadGuidePrompt"),
                "guardrailPrompt_READONLY_MUST_RESPECT": req.currentPrompt.get("guardrailPrompt"),
                "outputStylePrompt": req.currentPrompt.get("outputStylePrompt"),
                "objectionHandling": variables.get("objectionHandling"),
                "leadTriggerTiming": variables.get("leadTriggerTiming"),
            },
            "currentSiteMarketing": {
                "valueHook": req.currentMarketing.get("valueHook"),
                "slaText": req.currentMarketing.get("slaText"),
                "leadTriggerTiming": req.currentMarketing.get("leadTriggerTiming"),
                "highIntentKeywords": req.currentMarketing.get("highIntentKeywords"),
            },
            "convertedWinningInsights": scrubbed_positives,
            "unconvertedDropoffSamples": scrubbed_negatives,
        },
        ensure_ascii=False,
    )

    llm_res = None
    raw_items = None
    for scene_name in ("auto_analysis", "chat_reply"):
        cand_res = await gateway.chat_completion(
            tenant_id=req.tenantId,
            scene=scene_name,
            site_id=req.siteId,
            json_mode=True,
            max_tokens_override=2800,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        )
        if cand_res and cand_res.get("text"):
            cand_parsed = _extract_json_obj(cand_res["text"])
            cand_items = cand_parsed.get("proposals") if isinstance(cand_parsed, dict) else None
            if isinstance(cand_items, list) and cand_items:
                llm_res = cand_res
                raw_items = cand_items
                break

    if not llm_res or not isinstance(raw_items, list) or not raw_items:
        return {"engineMode": "hybrid-deterministic", "items": baseline_list}

    engine_mode = f"ai:{llm_res.get('model', 'llm')}"
    valid_items: list[dict[str, Any]] = []
    seen_targets: set[str] = set()

    for item in raw_items:
        if not isinstance(item, dict):
            continue
        scope = str(item.get("targetScope") or "").strip()
        field = str(item.get("targetField") or "").strip()
        if scope == "agent_prompt" and field not in ALLOWED_AGENT_PROMPT_FIELDS:
            continue
        if scope == "site_marketing" and field not in ALLOWED_SITE_MARKETING_FIELDS:
            continue
        if scope not in ("agent_prompt", "site_marketing"):
            continue
        if f"{scope}:{field}" in seen_targets:
            continue

        before_val = _get_current_field_value(scope, field, req.currentPrompt, req.currentMarketing)
        suggested_val = sanitize_evolution_text(item.get("suggestedValue")) if field == "valueHook" else str(item.get("suggestedValue") or "").strip()
        # Scrub PII while preserving newlines & {{templateVariables}} for multi-line prompt sections
        suggested_val = WX_RAW_RE.sub(r"\1[微信号]", scrub_pii(suggested_val)).strip()
        if not suggested_val or suggested_val == before_val:
            continue
        if _violates_guardrail_lock(suggested_val, before_val):
            continue
        if _exceeds_field_limit(scope, field, suggested_val):
            continue
        if field == "leadTriggerTiming" and suggested_val not in ("first_turn", "after_answer", "intent_or_turn2"):
            continue

        patch_mode = str(item.get("patchMode") or "replace_section").strip()
        if patch_mode not in ("append_snippet", "replace_section", "update_value"):
            patch_mode = "update_value" if scope == "site_marketing" else "replace_section"

        topic_key = str(item.get("topicKey") or item.get("title") or field)
        fp = _build_fingerprint(req.siteId, scope, field, topic_key)
        if fp in rejected:
            continue

        replay_msg = sanitize_evolution_text(item.get("replayTestMessage"))[:240]
        if not replay_msg:
            replay_msg = baseline_list[0]["replayTestMessage"] if baseline_list else "请问这套方案具体怎么收费？"

        try:
            conf = round(max(0.60, min(0.98, float(item.get("confidence", 0.86)))), 3)
        except Exception:
            conf = 0.86

        seen_targets.add(f"{scope}:{field}")
        valid_items.append(
            {
                "targetScope": scope,
                "targetField": field,
                "patchMode": patch_mode,
                "title": sanitize_evolution_text(item.get("title"))[:80] or f"优化 {field} 转化策略",
                "diagnosisSummary": sanitize_evolution_text(item.get("diagnosisSummary"))[:360],
                "expectedImpact": sanitize_evolution_text(item.get("expectedImpact"))[:100] or "提升高意向访客留资转化率",
                "beforeValue": before_val,
                "suggestedValue": suggested_val,
                "snippetOnly": WX_RAW_RE.sub(r"\1[微信号]", scrub_pii(str(item.get("snippetOnly") or ""))).strip()[:300],
                "replayTestMessage": replay_msg,
                "fingerprint": fp,
                "confidence": conf,
                "engineMode": engine_mode,
            }
        )
        if len(valid_items) >= max_items:
            break

    if not valid_items:
        return {"engineMode": "hybrid-deterministic", "items": baseline_list}

    return {"engineMode": engine_mode, "items": valid_items}

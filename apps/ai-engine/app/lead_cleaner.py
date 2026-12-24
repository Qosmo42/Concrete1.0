import json
import re
from typing import Any

from pydantic import BaseModel, Field

from .gateway import ProviderGateway


CN_DIGIT_MAP = str.maketrans(
    {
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
)

MAJOR_CITIES = [
    "北京", "上海", "广州", "深圳", "杭州", "成都", "重庆", "武汉", "南京", "苏州",
    "西安", "天津", "长沙", "郑州", "东莞", "佛山", "宁波", "青岛", "合肥", "无锡",
    "厦门", "福州", "济南", "沈阳", "大连", "昆明", "哈尔滨", "长春", "石家庄", "太原",
    "南昌", "南宁", "贵阳", "海口", "兰州", "银川", "西宁", "呼和浩特", "乌鲁木齐",
    "珠海", "中山", "惠州", "温州", "嘉兴", "绍兴", "常州", "南通", "徐州", "泉州",
    "香港", "澳门", "台北",
]

HIGH_INTENT_WORDS = [
    "报价", "价格", "多少钱", "费用", "私有化", "定制", "演示", "合作", "合同",
    "紧急", "尽快", "今天", "本周", "安排", "回电", "联系", "方案", "部署", "购买",
    "律师", "起诉", "赔偿", "立案", "报名", "试听", "预约",
]

SPAM_PATTERNS = [
    r"^1(\d)\1{9}$",  # 11111111111, 13333333333
    r"^1234567890\d$",
    r"^13800000000$",
]


class LeadCustomFieldDef(BaseModel):
    key: str
    label: str
    type: str = "text"
    options: list[str] = Field(default_factory=list)
    required: bool = False
    extractionHint: str | None = None


class LeadCleanRequest(BaseModel):
    tenantId: str
    siteId: str | None = None
    siteName: str = "AIChat"
    rawText: str = ""
    rawForm: dict[str, Any] = Field(default_factory=dict)
    messages: list[dict[str, Any]] = Field(default_factory=list)
    existingLead: dict[str, Any] = Field(default_factory=dict)
    customFieldDefs: list[LeadCustomFieldDef] = Field(default_factory=list)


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


def _normalize_phone_str(raw: str | None) -> str:
    if not raw:
        return ""
    s = str(raw).strip()
    if s.startswith("wx:"):
        return ""
    # Replace spoken Chinese digits when sequence looks phone-like
    translated = s.translate(CN_DIGIT_MAP)
    digits = re.sub(r"[\s\-+()（）\.]", "", translated)
    if digits.startswith("0086"):
        digits = digits[4:]
    elif digits.startswith("86") and len(digits) == 13:
        digits = digits[2:]
    if re.fullmatch(r"1[3-9]\d{9}", digits):
        return digits
    m = re.search(r"(?<!\d)(1[3-9]\d{9})(?!\d)", digits)
    if m:
        return m.group(1)
    return ""


def _extract_phone_from_text(text: str) -> str:
    if not text:
        return ""
    # Try direct ASCII pattern with optional spaces/dashes
    m = re.search(r"(?<!\d)(?:\+?86[\s\-]?)?(1[3-9]\d)[\s\-\.]?(\d{4})[\s\-\.]?(\d{4})(?!\d)", text)
    if m:
        return f"{m.group(1)}{m.group(2)}{m.group(3)}"
    # Try Chinese spoken digits
    cn_seq = re.findall(r"[零〇一幺壹二两贰三叁四肆五伍六陆七柒八捌九玖0-9\s\-]{11,18}", text)
    for seq in cn_seq:
        p = _normalize_phone_str(seq)
        if p:
            return p
    return ""


def _mentions_same_wechat(text: str) -> bool:
    return bool(
        re.search(
            r"(微信同号|同微|同微信|手机同微|手机微信同号|微信就是手机|微信也是这个号|加我微信就行|同v|v同号)",
            text,
            re.I,
        )
    )


def _clean_wechat(raw: str | None, phone: str, full_text: str) -> str:
    val = str(raw or "").strip()
    if val:
        if _mentions_same_wechat(val) and phone:
            return phone
        val = re.sub(r"^(?:微信|微信号|vx|wx|wechat|v信)[\s:：号是]*", "", val, flags=re.I).strip()
        val = val.split()[0] if " " in val and len(val.split()[0]) >= 5 else val
        if re.fullmatch(r"[a-zA-Z0-9_\-]{5,32}", val):
            return val
    # Try extracting from full text
    if re.search(r"(?:微信|vx|wx|wechat|v信)", full_text, re.I):
        m = re.search(
            r"(?:微信|微信号|vx|wx|wechat|v信)[\s:：号是]*([a-zA-Z][a-zA-Z0-9_\-]{4,24}|1[3-9]\d{9})",
            full_text,
            re.I,
        )
        if m:
            return m.group(1).strip()
    if phone and _mentions_same_wechat(full_text):
        return phone
    return ""


def _extract_email(raw: str | None, full_text: str) -> str:
    for candidate in (str(raw or ""), full_text):
        m = re.search(r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}", candidate)
        if m:
            return m.group(0).lower()
    return ""


def _extract_name(raw: str | None, full_text: str) -> str:
    if raw and str(raw).strip():
        return str(raw).strip()[:40]
    invalid_words = (
        "律师", "老师", "顾问", "专家", "经理", "客服", "人工", "公司", "科技",
        "集团", "我们", "这边", "企业", "客户", "访客", *MAJOR_CITIES,
    )
    patterns = [
        r"(?:联系人|姓名|称呼|我叫|鄙姓)[\s:：]*([\u4e00-\u9fa5]{1,4}(?:先生|女士|总|经理|老师|律师|博士)?)",
        r"我姓([\u4e00-\u9fa5])",
        r"([\u4e00-\u9fa5]{1,2}(?:先生|女士|总))",
    ]
    for idx, pat in enumerate(patterns):
        m = re.search(pat, full_text)
        if m:
            found = m.group(1).strip()
            if idx == 1:
                return f"{found}先生/女士"
            if found not in invalid_words and not any(c in found for c in ("公司", "科技", "咨询", "部署", "想要", "了解")):
                return found[:30]
    return ""


def _extract_company(raw: str | None, full_text: str) -> str:
    if raw and str(raw).strip():
        return str(raw).strip()[:80]
    m = re.search(
        r"(?:公司|企业|机构|单位)[\s:：是叫为]*([\u4e00-\u9fa5A-Za-z0-9（）()]{2,26}(?:有限公司|科技|集团|律所|事务所|工作室|教育|医疗|学院|平台|商贸|信息|网络))",
        full_text,
    )
    if m:
        val = re.sub(r"^(?:我是|我们是|来自|属于|在)", "", m.group(1).strip())
        return val[:80]
    m2 = re.search(
        r"([\u4e00-\u9fa5A-Za-z0-9]{2,18}(?:科技有限公司|有限公司|律师事务所|集团|工作室))",
        full_text,
    )
    if m2:
        val = re.sub(r"^(?:我是|我们是|来自|属于|在)", "", m2.group(1).strip())
        return val[:80]
    return ""


def _extract_city(raw: str | None, full_text: str) -> str:
    if raw and str(raw).strip():
        return str(raw).strip()[:30]
    for city in MAJOR_CITIES:
        if city in full_text:
            return city
    return ""


def _extract_budget(raw: str | None, full_text: str) -> str:
    if raw and str(raw).strip():
        return str(raw).strip()[:50]
    m = re.search(
        r"(?:预算|标的|金额|大概|费用)[^\d]{0,6}(\d+(?:\.\d+)?(?:\s*[-~到至]\s*\d+(?:\.\d+)?)?\s*(?:万|w|W|k|K|千|元|块))",
        full_text,
    )
    if m:
        return m.group(1).replace(" ", "")[:50]
    m2 = re.search(r"(\d+(?:\.\d+)?\s*[-~到至]\s*\d+(?:\.\d+)?\s*(?:万|w|W|k|K|元))", full_text)
    if m2:
        return m2.group(1).replace(" ", "")[:50]
    return ""


def _is_suspected_spam(phone: str, wechat: str, full_text: str) -> bool:
    if phone:
        for pat in SPAM_PATTERNS:
            if re.fullmatch(pat, phone):
                return True
    stripped = re.sub(r"[\s\d\W]+", "", full_text.lower())
    if not phone and not wechat:
        return True
    if stripped in ("test", "testing", "asdf", "aaa", "测试", "随便测试"):
        return True
    return False


def _deterministic_clean(req: LeadCleanRequest) -> dict[str, Any]:
    form = req.rawForm if isinstance(req.rawForm, dict) else {}
    existing = req.existingLead if isinstance(req.existingLead, dict) else {}
    form_custom = (
        form.get("customFields") if isinstance(form.get("customFields"), dict) else {}
    )
    existing_custom = (
        existing.get("customFields") if isinstance(existing.get("customFields"), dict) else {}
    )

    visitor_lines = [
        str(m.get("content", "")).strip()
        for m in req.messages
        if not m.get("internalNote") and m.get("senderType", m.get("sender")) == "visitor"
    ]
    form_text_parts = []
    for k, v in form.items():
        if k == "customFields" and isinstance(v, dict):
            for ck, cv in v.items():
                if cv not in (None, ""):
                    form_text_parts.append(f"{ck}: {cv}")
        elif v not in (None, ""):
            form_text_parts.append(f"{k}: {v}")

    combined_text = "\n".join(
        p for p in [req.rawText.strip(), "\n".join(form_text_parts), "\n".join(visitor_lines)] if p
    )

    phone = (
        _normalize_phone_str(form.get("phone"))
        or _extract_phone_from_text(req.rawText)
        or _extract_phone_from_text("\n".join(visitor_lines))
        or _normalize_phone_str(existing.get("phone"))
    )
    wechat = (
        _clean_wechat(form.get("wechat"), phone, combined_text)
        or _clean_wechat(existing.get("wechat"), phone, combined_text)
    )
    email = _extract_email(form.get("email") or existing.get("email"), combined_text)
    name = _extract_name(form.get("name") or existing.get("name"), combined_text)
    company = _extract_company(form.get("company") or existing.get("company"), combined_text)
    city = _extract_city(form.get("city") or existing.get("city"), combined_text)
    budget = _extract_budget(form.get("budget") or existing.get("budget"), combined_text)

    custom_fields: dict[str, str] = {}
    for k, v in existing_custom.items():
        if v not in (None, ""):
            custom_fields[str(k)] = str(v).strip()
    for k, v in form_custom.items():
        if v not in (None, ""):
            custom_fields[str(k)] = str(v).strip()
    for fdef in req.customFieldDefs:
        if fdef.key in custom_fields and custom_fields[fdef.key]:
            continue
        if fdef.key in form and form[fdef.key] not in (None, ""):
            custom_fields[fdef.key] = str(form[fdef.key]).strip()
            continue
        if fdef.label in form and form[fdef.label] not in (None, ""):
            custom_fields[fdef.key] = str(form[fdef.label]).strip()
            continue
        # Match select options directly in combined text
        for opt in fdef.options:
            if opt and opt in combined_text:
                custom_fields[fdef.key] = opt
                break

    tags: list[str] = []
    if any(k in combined_text for k in ["私有化", "离线", "本地部署"]):
        tags.append("私有化部署")
    if any(k in combined_text for k in ["报价", "价格", "多少钱", "收费", "预算"]):
        tags.append("询价意向")
    if any(k in combined_text for k in ["演示", "试用", "评估", "诊断"]):
        tags.append("预约演示/诊断")
    if any(k in combined_text for k in ["律师", "离婚", "劳动", "合同", "赔偿", "纠纷"]):
        tags.append("法律咨询")
    if any(k in combined_text for k in ["课程", "升学", "提分", "试听", "报名"]):
        tags.append("教育培训")
    if any(k in combined_text for k in ["紧急", "尽快", "今天", "马上", "这周"]):
        tags.append("急需跟进")
    if company:
        tags.append("企业客户")
    if not tags:
        tags.append("潜在线索")

    intent_hits = sum(1 for w in HIGH_INTENT_WORDS if w in combined_text)
    score = 50
    if phone:
        score += 18
    if wechat:
        score += 6
    if name:
        score += 5
    if company:
        score += 8
    if budget:
        score += 8
    score += min(15, intent_hits * 5)
    score = max(10, min(98, score))

    spam = _is_suspected_spam(phone, wechat, combined_text)
    if spam:
        score = min(score, 20)
        intent_level = "C"
        clean_status = "invalid"
    else:
        intent_level = "A" if score >= 78 else ("B" if score >= 55 else "C")
        clean_status = "cleaned" if (phone or wechat) else "needs_review"

    def _strip_contact_noise(s: str) -> str:
        s = re.sub(r"(?:手机|电话|联系方式|微信|vx|wx)[\s:：号是]*(?:(?:\+?86[\s\-]?)?[零〇一幺壹二两贰三叁四肆五伍六陆七柒八捌九玖0-9\s\-\.]{10,18}|[a-zA-Z][a-zA-Z0-9_\-]{4,24})", "", s, flags=re.I)
        s = re.sub(r"(?<!\d)(?:\+?86[\s\-]?)?1[3-9]\d[\s\-\.]?\d{4}[\s\-\.]?\d{4}(?!\d)", "", s)
        s = re.sub(r"(微信同号|同微|同微信|手机同微|手机微信同号)", "", s, flags=re.I)
        s = re.sub(r"[，,、；;\s]{2,}", "，", s).strip("，,、；; ")
        return s

    raw_intent = str(form.get("intentSummary") or "").strip()
    if raw_intent and not raw_intent.startswith("通过"):
        intent_summary = _strip_contact_noise(raw_intent)[:120] or raw_intent[:120]
    elif visitor_lines:
        clean_lines = [_strip_contact_noise(ln) for ln in visitor_lines]
        meaningful = [ln for ln in clean_lines if len(ln) >= 4]
        joined_q = "；".join(meaningful[:3])
        intent_summary = (
            f"咨询需求：{joined_q[:100]}" if joined_q else f"在「{req.siteName}」主动提交联系方式等待顾问回访"
        )
    elif req.rawText.strip():
        clean_raw = _strip_contact_noise(req.rawText)
        intent_summary = clean_raw[:110] or f"通过文本解析录入「{req.siteName}」线索"
    else:
        intent_summary = str(existing.get("intentSummary") or f"在「{req.siteName}」留资等待跟进")[:120]

    notes_parts: list[str] = []
    if phone:
        notes_parts.append("手机号已规范为 11 位标准格式")
    if wechat and phone and wechat == phone and _mentions_same_wechat(combined_text):
        notes_parts.append("识别「微信同号」并自动回填微信号")
    elif wechat:
        notes_parts.append("已提取规范微信号")
    if company or city or budget:
        found_meta = [x for x in [company and "公司", city and "城市", budget and "预算"] if x]
        notes_parts.append(f"自动补全{'/'.join(found_meta)}字段")
    if custom_fields:
        notes_parts.append(f"映射 {len(custom_fields)} 项站点自定义字段")
    if spam:
        notes_parts.append("检测到疑似测试/无效联系方式，建议人工复核")

    return {
        "phone": phone,
        "wechat": wechat,
        "name": name,
        "company": company,
        "email": email,
        "city": city,
        "budget": budget,
        "intentSummary": intent_summary,
        "intentLevel": intent_level,
        "leadScore": score,
        "tags": tags[:5],
        "customFields": custom_fields,
        "cleanStatus": clean_status,
        "confidence": 0.76 if not spam else 0.45,
        "cleanNotes": "；".join(notes_parts) if notes_parts else "规则引擎基础清洗完成",
        "cleanMode": "deterministic-rules",
    }


async def clean_lead_structured(
    req: LeadCleanRequest, gateway: ProviderGateway
) -> dict[str, Any]:
    baseline = _deterministic_clean(req)

    # Build transcript & raw payload for LLM
    transcript_lines: list[str] = []
    for m in req.messages[-24:]:
        if m.get("internalNote"):
            continue
        role = m.get("senderType") or m.get("sender") or "unknown"
        content = str(m.get("content") or "").strip()
        if content:
            transcript_lines.append(f"[{role}] {content}")

    custom_schema_lines: list[str] = []
    for fdef in req.customFieldDefs:
        opt_part = f"（可选值：{', '.join(fdef.options)}）" if fdef.options else ""
        hint_part = f"｜提取提示：{fdef.extractionHint}" if fdef.extractionHint else ""
        custom_schema_lines.append(f"- {fdef.key}（{fdef.label}，类型 {fdef.type}）{opt_part}{hint_part}")

    schema_block = (
        "\n站点自定义业务字段（需尽量从表单和对话中提取并填入 customFields）：\n"
        + "\n".join(custom_schema_lines)
        if custom_schema_lines
        else "\n站点自定义业务字段：无（如有明确额外业务键值可适度补充，否则返回 {}）"
    )

    system_prompt = (
        "你是企业级 CRM 线索数据治理与结构化清洗专家。\n"
        "请综合分析【客户原始表单】、【自由文本】、【多轮客服对话记录】与【已有线索字段】，"
        "输出严格、干净、可直接入库的标准 JSON 对象（不要输出任何额外解释）：\n"
        "{\n"
        '  "phone": "清洗后的 11 位中国大陆手机号（去除+86/空格/横杠，将中文数字转为阿拉伯数字；无则空字符串）",\n'
        '  "wechat": "规范后的微信号（若客户明确说微信同号/同微/手机就是微信，直接填入标准化手机号；无则空字符串）",\n'
        '  "name": "干净的客户称呼或姓名（如 张先生 / 沈清岚；无则空字符串）",\n'
        '  "company": "公司/企业/机构名称（无则空字符串）",\n'
        '  "email": "标准小写邮箱（无则空字符串）",\n'
        '  "city": "所在城市或地区（如 深圳 / 北京；无则空字符串）",\n'
        '  "budget": "预算或规模表述（如 5-10万 / 50人团队；无则空字符串）",\n'
        '  "intentSummary": "不超过80字的结构化需求摘要：概括客户核心诉求、业务场景和期望下一步（不要原样粘贴手机号或闲聊）",\n'
        '  "intentLevel": "A 或 B 或 C（A=高意向/明确询价/紧急需求，B=中意向/正常咨询，C=低意向/仅试探或无效）",\n'
        '  "leadScore": 0到100之间的整数评分,\n'
        '  "tags": ["2到4个精炼业务标签"],\n'
        '  "customFields": {"自定义字段key": "清洗后的值"},\n'
        '  "cleanStatus": "cleaned 或 needs_review 或 invalid（明显乱填/全同数字测试号/纯测试无需求标为 invalid；联系方式缺失或有歧义标为 needs_review；其余标 cleaned）",\n'
        '  "confidence": 0.0到1.0之间的清洗置信度,\n'
        '  "cleanNotes": "不超过60字的中文清洗说明，写清本次AI标准化或补全了哪些关键信息"\n'
        "}\n"
        "严格要求：\n"
        "1. 绝不编造不存在的手机号、微信号、公司或预算；\n"
        "2. 保留已有线索中有效且不冲突的字段，新信息更完整时进行升级融合；\n"
        "3. customFields 中仅填写有明确依据的字段。"
    )

    user_content = (
        f"所属站点：{req.siteName}\n"
        f"{schema_block}\n\n"
        f"【原始表单 JSON】：\n{json.dumps(req.rawForm or {}, ensure_ascii=False)}\n\n"
        f"【原始补充文本】：\n{req.rawText.strip() or '（无）'}\n\n"
        f"【已有线索档案】：\n{json.dumps(req.existingLead or {}, ensure_ascii=False)}\n\n"
        f"【关联对话记录】：\n{chr(10).join(transcript_lines) if transcript_lines else '（无关联对话）'}"
    )

    llm_res: dict[str, Any] | None = None
    for scene_name in ("lead_extraction", "auto_analysis", "chat_reply"):
        llm_res = await gateway.chat_completion(
            tenant_id=req.tenantId,
            scene=scene_name,
            site_id=req.siteId,
            json_mode=True,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content},
            ],
        )
        if llm_res and llm_res.get("text"):
            break

    if not llm_res or not llm_res.get("text"):
        return baseline

    parsed = _extract_json_obj(llm_res["text"])
    if not parsed:
        return baseline

    # Merge & strictly post-validate LLM output against deterministic guardrails
    phone = _normalize_phone_str(parsed.get("phone")) or baseline["phone"]
    raw_llm_wx = str(parsed.get("wechat") or "").strip()
    wechat = raw_llm_wx if re.fullmatch(r"[a-zA-Z0-9_\-]{5,32}", raw_llm_wx) else baseline["wechat"]
    if not wechat and phone and _mentions_same_wechat(user_content):
        wechat = phone

    name = str(parsed.get("name") or "").strip()[:60] or baseline["name"]
    company = str(parsed.get("company") or "").strip()[:100] or baseline["company"]
    email_raw = str(parsed.get("email") or "").strip().lower()
    email = (
        email_raw
        if re.fullmatch(r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}", email_raw)
        else baseline["email"]
    )
    city = str(parsed.get("city") or "").strip()[:40] or baseline["city"]
    budget = str(parsed.get("budget") or "").strip()[:60] or baseline["budget"]
    intent_summary = str(parsed.get("intentSummary") or "").strip()[:240] or baseline["intentSummary"]

    raw_level = str(parsed.get("intentLevel") or "").strip().upper()
    intent_level = raw_level if raw_level in ("A", "B", "C") else baseline["intentLevel"]

    try:
        lead_score = int(round(float(parsed.get("leadScore", baseline["leadScore"]))))
        lead_score = max(0, min(100, lead_score))
    except Exception:
        lead_score = baseline["leadScore"]

    raw_tags = parsed.get("tags")
    if isinstance(raw_tags, list):
        tags = [str(t).strip()[:20] for t in raw_tags if str(t).strip()][:5]
    else:
        tags = baseline["tags"]
    if not tags:
        tags = baseline["tags"]

    merged_custom: dict[str, str] = dict(baseline["customFields"])
    if isinstance(parsed.get("customFields"), dict):
        for k, v in parsed["customFields"].items():
            key_s = str(k).strip()[:40]
            val_s = str(v).strip()[:160] if v is not None else ""
            if key_s and val_s:
                merged_custom[key_s] = val_s

    raw_status = str(parsed.get("cleanStatus") or "").strip()
    clean_status = (
        raw_status
        if raw_status in ("cleaned", "needs_review", "invalid")
        else baseline["cleanStatus"]
    )
    if not phone and not wechat and clean_status == "cleaned":
        clean_status = "needs_review"

    try:
        confidence = round(max(0.0, min(1.0, float(parsed.get("confidence", 0.9)))), 3)
    except Exception:
        confidence = 0.88

    clean_notes = str(parsed.get("cleanNotes") or "").strip()[:200] or baseline["cleanNotes"]

    return {
        "phone": phone,
        "wechat": wechat,
        "name": name,
        "company": company,
        "email": email,
        "city": city,
        "budget": budget,
        "intentSummary": intent_summary,
        "intentLevel": intent_level,
        "leadScore": lead_score,
        "tags": tags,
        "customFields": merged_custom,
        "cleanStatus": clean_status,
        "confidence": confidence,
        "cleanNotes": clean_notes,
        "cleanMode": f"ai:{llm_res['model']}",
    }

import asyncio
import json
import re
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncGenerator, Dict, List, Optional

import uvicorn
import curl_cffi.requests as _curl_requests
from fastapi import FastAPI, Header, HTTPException, Request

# 修复新版 curl-cffi 对本地代理端口触发 SSRF 重定向拦截的问题
_orig_async_session_init = _curl_requests.AsyncSession.__init__


def _patched_async_session_init(self, *args, **kwargs):
    kwargs["allow_redirects"] = True
    return _orig_async_session_init(self, *args, **kwargs)


_curl_requests.AsyncSession.__init__ = _patched_async_session_init
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from gemini_webapi import GeminiClient
from gemini_webapi.constants import Model


# 仅保留 _fetch_user_status() 以发现网页端真实模型列表，跳过容易触发 401 死锁的冗余 RPC
async def _init_rpc_models_only(self, *args, **kwargs):
    try:
        await self._fetch_user_status()
    except Exception as e:
        logger.warning(f"[Pool] 获取账号模型列表跳过: {e}")


async def _noop_rpc(self, *args, **kwargs):
    return None


GeminiClient._init_rpc = _init_rpc_models_only
GeminiClient._sync_activity = _noop_rpc
GeminiClient.start_activity_watchdog = _noop_rpc
from loguru import logger
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent
CONFIG_PATH = BASE_DIR / "config.json"
ACCOUNTS_PATH = BASE_DIR / "accounts.json"


def load_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


CONFIG: Dict[str, Any] = load_json(
    CONFIG_PATH,
    {
        "host": "127.0.0.1",
        "port": 8099,
        "api_key": "",
        "default_proxy": "",
        "temporary_chat": True,
        "cooldown_seconds": 60,
    },
)

WEB_MODELS: List[Dict[str, Any]] = [
    {"id": "gemini-neon-low", "target": "gemini-neon", "thinking": False, "effort": "low"},
    {"id": "gemini-neon-medium", "target": "gemini-neon", "thinking": True, "effort": "medium"},
    {"id": "gemini-neon-high", "target": "gemini-neon", "thinking": True, "effort": "high"},
    {"id": "gemini-helium-low", "target": "gemini-氦", "thinking": False, "effort": "low"},
    {"id": "gemini-helium-medium", "target": "gemini-氦", "thinking": True, "effort": "medium"},
    {"id": "gemini-helium-high", "target": "gemini-氦", "thinking": True, "effort": "high"},
    {"id": "gemini-auto-low", "target": "gemini-自动", "thinking": False, "effort": "low"},
    {"id": "gemini-auto-medium", "target": "gemini-自动", "thinking": True, "effort": "medium"},
    {"id": "gemini-auto-high", "target": "gemini-自动", "thinking": True, "effort": "high"},
]

MODEL_MAP: Dict[str, Dict[str, Any]] = {m["id"]: m for m in WEB_MODELS}

_ELICITATIONS_RE = re.compile(r"<ElicitationsGroup\b[^>]*?(?:/>|>.*?</ElicitationsGroup>)", re.DOTALL | re.IGNORECASE)


def clean_web_text(text: str) -> str:
    if not text:
        return ""
    return _ELICITATIONS_RE.sub("", text).rstrip()


def parse_cookie_str(cookie_str: str) -> Dict[str, str]:
    raw = (cookie_str or "").strip()
    if raw.lower().startswith("cookie:"):
        raw = raw[7:].strip()
    result: Dict[str, str] = {}
    for part in raw.split(";"):
        part = part.strip()
        if "=" not in part:
            continue
        k, v = part.split("=", 1)
        k = k.strip()
        v = v.strip()
        if k and v:
            result[k] = v
    return result


class AccountSlot:
    def __init__(
        self,
        name: str,
        secure_1psid: str,
        secure_1psidts: str,
        proxy: Optional[str],
        cookie_str: str = "",
    ):
        self.name = name
        self.extra_cookies = parse_cookie_str(cookie_str)
        self.secure_1psid = secure_1psid or self.extra_cookies.get("__Secure-1PSID", "")
        self.secure_1psidts = secure_1psidts or self.extra_cookies.get("__Secure-1PSIDTS", "") or None
        self.proxy = proxy or None
        self.client: Optional[GeminiClient] = None
        self.ready: bool = False
        self.cooldown_until: float = 0.0
        self.last_error: str = ""
        self.request_count: int = 0

    async def init_client(self) -> bool:
        try:
            self.client = GeminiClient(
                secure_1psid=self.secure_1psid,
                secure_1psidts=self.secure_1psidts,
                proxy=self.proxy,
            )
            if self.extra_cookies:
                for k, v in self.extra_cookies.items():
                    self.client._cookies.set(k, v, domain=".google.com", secure=True)
            await asyncio.wait_for(
                self.client.init(
                    timeout=30,
                    auto_close=False,
                    auto_refresh=True,
                    refresh_interval=600,
                    verbose=False,
                ),
                timeout=35,
            )
            self.ready = True
            self.last_error = ""
            logger.info(f"[Pool] 账号 {self.name} 初始化成功 (proxy={self.proxy or 'direct'})")
            return True
        except Exception as e:
            self.ready = False
            self.last_error = str(e)
            logger.error(f"[Pool] 账号 {self.name} 初始化失败: {e}")
            return False

    def is_available(self) -> bool:
        return self.ready and self.client is not None and time.time() >= self.cooldown_until

    def mark_cooldown(self, seconds: int, err: str) -> None:
        self.cooldown_until = time.time() + seconds
        self.last_error = err
        logger.warning(f"[Pool] 账号 {self.name} 进入冷却 {seconds}s，原因: {err}")


class AccountPool:
    def __init__(self) -> None:
        self.slots: List[AccountSlot] = []
        self._cursor: int = 0
        self._lock = asyncio.Lock()

    async def load_and_init(self) -> None:
        raw_accounts = load_json(ACCOUNTS_PATH, [])
        default_proxy = CONFIG.get("default_proxy", "")
        self.slots.clear()

        for idx, item in enumerate(raw_accounts):
            if not item.get("enabled", True):
                continue
            cookie_str = (item.get("cookie_str") or "").strip()
            psid = (item.get("secure_1psid") or "").strip()
            if not cookie_str and (not psid or "粘贴到这里" in psid):
                continue
            psidts = (item.get("secure_1psidts") or "").strip()
            proxy = (item.get("proxy") or default_proxy or "").strip()
            name = item.get("name") or f"account-{idx + 1}"
            self.slots.append(AccountSlot(name, psid, psidts, proxy, cookie_str=cookie_str))

        if not self.slots:
            logger.warning("[Pool] accounts.json 暂无有效 Cookie，服务已就绪，填入 Cookie 后重启或调用 /admin/reload 即可使用。")
            return

        await asyncio.gather(*(slot.init_client() for slot in self.slots))

    async def close_all(self) -> None:
        for slot in self.slots:
            if slot.client is not None:
                try:
                    await slot.client.close()
                except Exception:
                    pass

    async def acquire_candidates(self) -> List[AccountSlot]:
        async with self._lock:
            if not self.slots:
                return []
            n = len(self.slots)
            ordered = [self.slots[(self._cursor + i) % n] for i in range(n)]
            self._cursor = (self._cursor + 1) % n
            available = [s for s in ordered if s.is_available()]
            if available:
                return available
            # 若全在冷却期，按冷却结束时间排序兜底尝试
            return sorted(self.slots, key=lambda s: s.cooldown_until)


POOL = AccountPool()


@asynccontextmanager
async def lifespan(app: FastAPI):
    await POOL.load_and_init()
    yield
    await POOL.close_all()


app = FastAPI(title="Gemini Web2API Pool", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatMessage(BaseModel):
    role: str
    content: Any


class ChatCompletionRequest(BaseModel):
    model: str = "gemini-neon"
    messages: List[ChatMessage]
    stream: bool = False
    temperature: Optional[float] = None
    max_tokens: Optional[int] = None
    reasoning_effort: Optional[str] = None


def verify_api_key(authorization: Optional[str]) -> None:
    expected = (CONFIG.get("api_key") or "").strip()
    if not expected:
        return
    token = ""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    if token != expected:
        raise HTTPException(status_code=401, detail="Invalid API Key")


def extract_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, dict) and item.get("type") == "text":
                parts.append(item.get("text", ""))
        return "\n".join(parts)
    return str(content)


def build_prompt(messages: List[ChatMessage]) -> str:
    if not messages:
        return ""

    # 若只有单条消息，直接原样发送，不加任何包装（最利好填表/总结等单次指令插件）
    if len(messages) == 1:
        return extract_text(messages[0].content)

    system_blocks: List[str] = []
    history_msgs: List[tuple[str, str]] = []

    for msg in messages:
        role = msg.role.lower().strip()
        text = extract_text(msg.content).strip()
        if not text:
            continue
        if role == "system":
            system_blocks.append(text)
        else:
            history_msgs.append((role, text))

    # 如果除了 system 之外没有其他消息，直接拼 system
    if not history_msgs:
        return "\n\n".join(system_blocks)

    # 判断最后一条是否是 assistant prefill
    prefill = ""
    if history_msgs and history_msgs[-1][0] == "assistant":
        prefill = history_msgs.pop()[1]

    last_user = ""
    if history_msgs and history_msgs[-1][0] != "assistant":
        last_user = history_msgs.pop()[1]

    sections: List[str] = []
    if system_blocks:
        sections.append(
            "<instructions>\n"
            "Strictly read and obey ALL rules, worldbook entries, character cards, formatting tags, and constraints below. Do not ignore any detail:\n\n"
            + "\n\n".join(system_blocks)
            + "\n</instructions>"
        )

    if history_msgs:
        hist_lines = []
        for r, t in history_msgs:
            tag = "Assistant" if r == "assistant" else "User"
            hist_lines.append(f"<{tag}>\n{t}\n</{tag}>")
        sections.append("<history>\n" + "\n".join(hist_lines) + "\n</history>")

    if last_user:
        sections.append(last_user)

    if prefill:
        sections.append(f"Continue directly from this exact prefix (do not repeat the prefix, just output the continuation):\n{prefill}")

    return "\n\n".join(sections)


def resolve_model_spec(model_name: str) -> tuple[str, bool, str]:
    key = (model_name or "").strip().lower()
    if key in MODEL_MAP:
        spec = MODEL_MAP[key]
        return spec["target"], bool(spec["thinking"]), spec.get("effort", "low")
    if "high" in key:
        return ("gemini-氦" if "helium" in key else "gemini-neon"), True, "high"
    if "thinking" in key or "middle" in key or "medium" in key:
        return ("gemini-氦" if "helium" in key else "gemini-neon"), True, "medium"
    if "helium" in key or "flash" in key or "氦" in key:
        return "gemini-氦", False, "low"
    if "auto" in key or "自动" in key:
        return "gemini-自动", False, "low"
    return "gemini-neon", False, "low"


@app.get("/health")
async def health():
    now = time.time()
    return {
        "status": "ok",
        "total_accounts": len(POOL.slots),
        "available_accounts": sum(1 for s in POOL.slots if s.is_available()),
        "accounts": [
            {
                "name": s.name,
                "ready": s.ready,
                "available": s.is_available(),
                "cooldown_remaining": max(0, int(s.cooldown_until - now)),
                "requests": s.request_count,
                "last_error": s.last_error,
            }
            for s in POOL.slots
        ],
    }


@app.post("/admin/reload")
async def reload_accounts(authorization: Optional[str] = Header(default=None)):
    verify_api_key(authorization)
    await POOL.close_all()
    await POOL.load_and_init()
    return await health()


@app.get("/v1/models")
async def list_models(authorization: Optional[str] = Header(default=None)):
    verify_api_key(authorization)
    created = int(time.time())
    return {
        "object": "list",
        "data": [
            {"id": m["id"], "object": "model", "created": created, "owned_by": "google-web"}
            for m in WEB_MODELS
        ],
    }


@app.post("/v1/chat/completions")
async def chat_completions(
    req: ChatCompletionRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
):
    verify_api_key(authorization)
    candidates = await POOL.acquire_candidates()
    if not candidates:
        raise HTTPException(
            status_code=503,
            detail="accounts.json 中尚未配置有效 Cookie，请填入 __Secure-1PSID 后重启或调用 /admin/reload。",
        )

    prompt = build_prompt(req.messages)
    target_model, extended_thinking, effort_level = resolve_model_spec(req.model)
    if req.reasoning_effort:
        effort = req.reasoning_effort.strip().lower()
        if effort in ("high", "max", "xhigh"):
            extended_thinking = True
        elif effort in ("medium", "middle"):
            extended_thinking = True
        elif effort in ("low", "minimal", "none", "off"):
            extended_thinking = False
    temporary = bool(CONFIG.get("temporary_chat", True))
    cooldown_sec = int(CONFIG.get("cooldown_seconds", 60))
    completion_id = f"chatcmpl-{uuid.uuid4().hex[:24]}"
    created = int(time.time())

    if req.stream:
        async def event_generator() -> AsyncGenerator[str, None]:
            last_err = "Unknown error"
            for slot in candidates:
                if await request.is_disconnected():
                    return
                if not slot.ready or slot.client is None:
                    await slot.init_client()
                if not slot.ready or slot.client is None:
                    last_err = slot.last_error or "Client not ready"
                    continue
                try:
                    slot.request_count += 1
                    first_chunk = {
                        "id": completion_id,
                        "object": "chat.completion.chunk",
                        "created": created,
                        "model": req.model,
                        "choices": [{"index": 0, "delta": {"role": "assistant"}, "finish_reason": None}],
                    }
                    yield f"data: {json.dumps(first_chunk, ensure_ascii=False)}\n\n"

                    async for chunk in slot.client.generate_content_stream(
                        prompt,
                        model=target_model,
                        temporary=temporary,
                        extended_thinking=extended_thinking,
                    ):
                        if await request.is_disconnected():
                            return

                        delta_text = clean_web_text(chunk.text_delta or "")
                        if delta_text:
                            payload = {
                                "id": completion_id,
                                "object": "chat.completion.chunk",
                                "created": created,
                                "model": req.model,
                                "choices": [
                                    {"index": 0, "delta": {"content": delta_text}, "finish_reason": None}
                                ],
                            }
                            yield f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"

                    end_payload = {
                        "id": completion_id,
                        "object": "chat.completion.chunk",
                        "created": created,
                        "model": req.model,
                        "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
                    }
                    yield f"data: {json.dumps(end_payload, ensure_ascii=False)}\n\n"
                    yield "data: [DONE]\n\n"
                    return
                except Exception as e:
                    last_err = str(e)
                    slot.mark_cooldown(cooldown_sec, last_err)
                    continue

            err_chunk = {
                "error": {"message": f"所有账号均调用失败: {last_err}", "type": "server_error"}
            }
            yield f"data: {json.dumps(err_chunk, ensure_ascii=False)}\n\n"
            yield "data: [DONE]\n\n"

        return StreamingResponse(event_generator(), media_type="text/event-stream")

    # 非流式响应
    last_err = "Unknown error"
    for slot in candidates:
        if not slot.ready or slot.client is None:
            await slot.init_client()
        if not slot.ready or slot.client is None:
            last_err = slot.last_error or "Client not ready"
            continue
        try:
            slot.request_count += 1
            resp = await slot.client.generate_content(
                prompt,
                model=target_model,
                temporary=temporary,
                extended_thinking=extended_thinking,
            )
            content = clean_web_text(resp.text or "")
            return JSONResponse(
                content={
                    "id": completion_id,
                    "object": "chat.completion",
                    "created": created,
                    "model": req.model,
                    "choices": [
                        {
                            "index": 0,
                            "message": {"role": "assistant", "content": content},
                            "finish_reason": "stop",
                        }
                    ],
                    "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
                }
            )
        except Exception as e:
            last_err = str(e)
            slot.mark_cooldown(cooldown_sec, last_err)
            continue

    raise HTTPException(status_code=502, detail=f"所有账号均调用失败: {last_err}")


if __name__ == "__main__":
    uvicorn.run(
        "server:app",
        host=CONFIG.get("host", "127.0.0.1"),
        port=int(CONFIG.get("port", 8099)),
        reload=False,
    )

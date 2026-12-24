import asyncio
import json
import math
import os
import time
from collections.abc import AsyncGenerator
from dataclasses import dataclass
from typing import Any

import httpx
import psycopg

from .crypto_utils import decrypt_secret

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://omnidesk:omnidesk_dev_pass@127.0.0.1:54388/omnidesk",
)
ENV_LLM_API_KEY = os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY") or ""
ENV_LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")
ENV_LLM_MODEL = os.getenv("LLM_MODEL", "gpt-4o-mini")


@dataclass
class ProviderConfig:
    id: str
    name: str
    provider_type: str
    base_url: str
    api_key: str
    extra_headers: dict[str, str]
    timeout_ms: int
    max_retries: int
    enabled: bool
    models: list[dict[str, Any]] | None = None
    health_status: str = "untested"


@dataclass
class SceneRouteConfig:
    scene: str
    site_id: str | None
    primary_provider: ProviderConfig | None
    primary_model: str | None
    fallback_provider: ProviderConfig | None
    fallback_model: str | None
    temperature: float
    max_tokens: int
    timeout_ms: int
    daily_token_limit: int | None
    enabled: bool


class RuntimeResolver:
    """Loads & caches tenant AI providers and scene routes from PostgreSQL with 30s TTL."""

    def __init__(self, ttl_sec: float = 30.0):
        self.ttl_sec = ttl_sec
        self._cache: dict[str, tuple[float, dict[str, ProviderConfig], list[dict[str, Any]]]] = {}

    def invalidate(self, tenant_id: str | None = None) -> None:
        if tenant_id:
            self._cache.pop(tenant_id, None)
        else:
            self._cache.clear()

    def _load_tenant(self, tenant_id: str) -> tuple[dict[str, ProviderConfig], list[dict[str, Any]]]:
        now = time.monotonic()
        cached = self._cache.get(tenant_id)
        if cached and (now - cached[0]) < self.ttl_sec:
            return cached[1], cached[2]

        providers: dict[str, ProviderConfig] = {}
        routes: list[dict[str, Any]] = []
        try:
            with psycopg.connect(DATABASE_URL) as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT id::text, name, provider_type, base_url, api_key_enc,
                               extra_headers_enc, timeout_ms, max_retries, enabled,
                               models_json, health_status
                        FROM ai_providers
                        WHERE tenant_id = %s
                        ORDER BY CASE WHEN health_status = 'healthy' THEN 0 ELSE 1 END, created_at ASC
                        """,
                        [tenant_id],
                    )
                    for row in cur.fetchall():
                        extra_headers: dict[str, str] = {}
                        if row[5]:
                            try:
                                extra_headers = json.loads(decrypt_secret(row[5]) or "{}")
                            except Exception:
                                extra_headers = {}
                        try:
                            api_key = decrypt_secret(row[4])
                        except Exception:
                            api_key = ""
                        raw_models = row[9] if isinstance(row[9], list) else []
                        providers[row[0]] = ProviderConfig(
                            id=row[0],
                            name=row[1],
                            provider_type=row[2],
                            base_url=(row[3] or "").rstrip("/"),
                            api_key=api_key,
                            extra_headers=extra_headers,
                            timeout_ms=int(row[6] or 20000),
                            max_retries=int(row[7] or 1),
                            enabled=bool(row[8]),
                            models=raw_models,
                            health_status=str(row[10] or "untested"),
                        )

                    cur.execute(
                        """
                        SELECT scene, site_id::text, primary_provider_id::text, primary_model,
                               fallback_provider_id::text, fallback_model,
                               temperature, max_tokens, timeout_ms, daily_token_limit, enabled
                        FROM ai_scene_routes
                        WHERE tenant_id = %s
                        """,
                        [tenant_id],
                    )
                    for r in cur.fetchall():
                        routes.append(
                            {
                                "scene": r[0],
                                "site_id": r[1],
                                "primary_provider_id": r[2],
                                "primary_model": r[3],
                                "fallback_provider_id": r[4],
                                "fallback_model": r[5],
                                "temperature": float(r[6] if r[6] is not None else 0.2),
                                "max_tokens": int(r[7] or 1024),
                                "timeout_ms": int(r[8] or 20000),
                                "daily_token_limit": int(r[9]) if r[9] is not None else None,
                                "enabled": bool(r[10]),
                            }
                        )
        except Exception:
            return providers, routes

        self._cache[tenant_id] = (now, providers, routes)
        return providers, routes

    def get_provider(self, tenant_id: str, provider_id: str) -> ProviderConfig | None:
        providers, _ = self._load_tenant(tenant_id)
        return providers.get(provider_id)

    def _is_provider_callable(self, p: ProviderConfig | None) -> bool:
        if not p or not p.enabled or not p.base_url:
            return False
        if p.provider_type in ("anthropic", "gemini") and not p.api_key:
            return False
        return True

    def _pick_auto_chat_provider(
        self, providers: dict[str, ProviderConfig]
    ) -> tuple[ProviderConfig, str] | None:
        ordered = sorted(
            providers.values(),
            key=lambda p: (0 if p.health_status == "healthy" else 1),
        )
        for p in ordered:
            if not self._is_provider_callable(p):
                continue
            models = p.models or []
            chosen = next(
                (
                    str(m.get("id", "")).strip()
                    for m in models
                    if isinstance(m, dict)
                    and str(m.get("id", "")).strip()
                    and "chat" in (
                        m.get("capabilities")
                        if isinstance(m.get("capabilities"), list) and len(m.get("capabilities")) > 0
                        else ["chat"]
                    )
                ),
                "",
            )
            if chosen:
                return (p, chosen)
        return None

    def resolve_chat_attempts(
        self, tenant_id: str, scene: str, site_id: str | None = None
    ) -> tuple[SceneRouteConfig, list[tuple[ProviderConfig, str, bool]]]:
        route = self.resolve_route(tenant_id, scene, site_id)
        if not route.enabled:
            return route, []

        attempts: list[tuple[ProviderConfig, str, bool]] = []
        if self._is_provider_callable(route.primary_provider) and route.primary_model:
            attempts.append((route.primary_provider, route.primary_model, False))  # type: ignore[arg-type]
        if self._is_provider_callable(route.fallback_provider) and route.fallback_model:
            attempts.append((route.fallback_provider, route.fallback_model, True))  # type: ignore[arg-type]

        # Smart fallback: if admin configured an enabled AI provider with chat models
        # but hasn't manually wired this scene route yet, use it automatically!
        if not attempts and scene in (
            "chat_reply",
            "intent_router",
            "agent_copilot",
            "auto_analysis",
            "faq_generation",
            "lead_extraction",
        ):
            providers, _ = self._load_tenant(tenant_id)
            auto_pick = self._pick_auto_chat_provider(providers)
            if auto_pick:
                attempts.append((auto_pick[0], auto_pick[1], False))

        # Env fallback if no DB provider bound
        if not attempts and ENV_LLM_API_KEY:
            env_prov = ProviderConfig(
                id="env",
                name="ENV_DEFAULT",
                provider_type="openai_compatible",
                base_url=ENV_LLM_BASE_URL,
                api_key=ENV_LLM_API_KEY,
                extra_headers={},
                timeout_ms=20000,
                max_retries=1,
                enabled=True,
            )
            attempts.append((env_prov, ENV_LLM_MODEL, False))

        return route, attempts

    def has_any_configured_chat_provider(
        self, tenant_id: str, site_id: str | None = None
    ) -> bool:
        _, attempts = self.resolve_chat_attempts(tenant_id, "chat_reply", site_id)
        return len(attempts) > 0

    def get_active_chat_runtime(
        self, tenant_id: str, site_id: str | None = None
    ) -> dict[str, Any]:
        _, attempts = self.resolve_chat_attempts(tenant_id, "chat_reply", site_id)
        if not attempts:
            return {"configured": False, "providerName": None, "model": None}
        p, model, _ = attempts[0]
        return {"configured": True, "providerName": p.name, "model": model}

    def get_active_embedding_runtime(
        self, tenant_id: str, site_id: str | None = None
    ) -> dict[str, Any]:
        route = self.resolve_route(tenant_id, "embedding", site_id)
        if not route.enabled:
            return {"configured": False, "providerId": None, "providerName": None, "model": None}
        if self._is_provider_callable(route.primary_provider) and route.primary_model:
            return {
                "configured": True,
                "providerId": route.primary_provider.id,  # type: ignore[union-attr]
                "providerName": route.primary_provider.name,  # type: ignore[union-attr]
                "model": route.primary_model,
            }
        if self._is_provider_callable(route.fallback_provider) and route.fallback_model:
            return {
                "configured": True,
                "providerId": route.fallback_provider.id,  # type: ignore[union-attr]
                "providerName": route.fallback_provider.name,  # type: ignore[union-attr]
                "model": route.fallback_model,
            }
        return {"configured": False, "providerId": None, "providerName": None, "model": None}

    def resolve_route(
        self, tenant_id: str, scene: str, site_id: str | None = None
    ) -> SceneRouteConfig:
        providers, routes = self._load_tenant(tenant_id)
        chosen: dict[str, Any] | None = None
        if site_id:
            site_override = next(
                (r for r in routes if r["scene"] == scene and r["site_id"] == site_id),
                None,
            )
            # Use site override if explicitly disabled OR actually bound to a provider+model;
            # otherwise fall through to tenant global default route.
            if site_override and (
                not site_override["enabled"]
                or (site_override["primary_provider_id"] and site_override["primary_model"])
            ):
                chosen = site_override
        if not chosen:
            chosen = next(
                (r for r in routes if r["scene"] == scene and r["site_id"] is None),
                None,
            )

        if chosen and not chosen["enabled"]:
            return SceneRouteConfig(
                scene=scene,
                site_id=chosen["site_id"],
                primary_provider=None,
                primary_model=None,
                fallback_provider=None,
                fallback_model=None,
                temperature=chosen["temperature"],
                max_tokens=chosen["max_tokens"],
                timeout_ms=chosen["timeout_ms"],
                daily_token_limit=chosen["daily_token_limit"],
                enabled=False,
            )

        if chosen and chosen["enabled"]:
            p_primary = (
                providers.get(chosen["primary_provider_id"])
                if chosen["primary_provider_id"]
                else None
            )
            if p_primary and not p_primary.enabled:
                p_primary = None
            p_fallback = (
                providers.get(chosen["fallback_provider_id"])
                if chosen["fallback_provider_id"]
                else None
            )
            if p_fallback and not p_fallback.enabled:
                p_fallback = None
            return SceneRouteConfig(
                scene=scene,
                site_id=chosen["site_id"],
                primary_provider=p_primary,
                primary_model=chosen["primary_model"],
                fallback_provider=p_fallback,
                fallback_model=chosen["fallback_model"],
                temperature=chosen["temperature"],
                max_tokens=chosen["max_tokens"],
                timeout_ms=chosen["timeout_ms"],
                daily_token_limit=chosen["daily_token_limit"],
                enabled=True,
            )

        return SceneRouteConfig(
            scene=scene,
            site_id=None,
            primary_provider=None,
            primary_model=None,
            fallback_provider=None,
            fallback_model=None,
            temperature=0.2,
            max_tokens=1024,
            timeout_ms=20000,
            daily_token_limit=None,
            enabled=True,
        )


def normalize_embedding_1536(vec: list[float]) -> tuple[list[float], int]:
    """Adapt any embedding vector to fixed 1536 dims while preserving cosine similarity."""
    orig_dim = len(vec)
    if orig_dim == 0:
        return [], 0
    if orig_dim == 1536:
        return vec, orig_dim
    if orig_dim < 1536:
        norm = math.sqrt(sum(x * x for x in vec)) or 1.0
        unit = [x / norm for x in vec]
        return unit + [0.0] * (1536 - orig_dim), orig_dim
    # > 1536: Matryoshka truncate & L2-normalize
    sliced = vec[:1536]
    norm = math.sqrt(sum(x * x for x in sliced)) or 1.0
    return [x / norm for x in sliced], orig_dim


class ProviderGateway:
    def __init__(self, resolver: RuntimeResolver):
        self.resolver = resolver

    def _log_usage(
        self,
        tenant_id: str,
        site_id: str | None,
        scene: str,
        provider_id: str | None,
        provider_name: str,
        model: str,
        prompt_tokens: int,
        completion_tokens: int,
        latency_ms: int,
        status: str,
        error_code: str | None = None,
    ) -> None:
        try:
            with psycopg.connect(DATABASE_URL) as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO ai_usage_logs (
                            tenant_id, site_id, scene, provider_id, provider_name, model,
                            prompt_tokens, completion_tokens, total_tokens, latency_ms, status, error_code
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        """,
                        [
                            tenant_id,
                            site_id,
                            scene,
                            provider_id,
                            provider_name,
                            model,
                            prompt_tokens,
                            completion_tokens,
                            prompt_tokens + completion_tokens,
                            latency_ms,
                            status,
                            error_code[:240] if error_code else None,
                        ],
                    )
                conn.commit()
        except Exception:
            pass

    def _check_daily_budget(self, tenant_id: str, scene: str, limit: int | None) -> bool:
        if not limit or limit <= 0:
            return True
        try:
            with psycopg.connect(DATABASE_URL) as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT COALESCE(SUM(total_tokens), 0)::bigint
                        FROM ai_usage_logs
                        WHERE tenant_id = %s AND scene = %s AND created_at >= date_trunc('day', NOW())
                        """,
                        [tenant_id, scene],
                    )
                    used = int(cur.fetchone()[0] or 0)
                    return used < limit
        except Exception:
            return True

    async def _call_chat_raw(
        self,
        provider: ProviderConfig,
        model: str,
        messages: list[dict[str, str]],
        temperature: float,
        max_tokens: int,
        timeout_ms: int,
        json_mode: bool = False,
    ) -> tuple[str, int, int]:
        timeout_s = max(3.0, min(90.0, timeout_ms / 1000.0))
        headers = dict(provider.extra_headers)

        if provider.provider_type == "anthropic":
            headers["x-api-key"] = provider.api_key
            headers.setdefault("anthropic-version", "2023-06-01")
            headers["content-type"] = "application/json"
            system_parts = [m["content"] for m in messages if m["role"] == "system"]
            chat_msgs = [
                {"role": m["role"], "content": m["content"]}
                for m in messages
                if m["role"] in ("user", "assistant")
            ]
            body: dict[str, Any] = {
                "model": model,
                "max_tokens": max_tokens,
                "temperature": temperature,
                "messages": chat_msgs or [{"role": "user", "content": "Hello"}],
            }
            if system_parts:
                body["system"] = "\n\n".join(system_parts)
            url = f"{provider.base_url}/messages" if provider.base_url.endswith("/v1") else f"{provider.base_url}/v1/messages"
            async with httpx.AsyncClient(timeout=timeout_s) as client:
                resp = await client.post(url, headers=headers, json=body)
                resp.raise_for_status()
                data = resp.json()
                blocks = data.get("content", [])
                text = "".join(b.get("text", "") for b in blocks if b.get("type") == "text").strip()
                usage = data.get("usage", {})
                return text, int(usage.get("input_tokens", 0)), int(usage.get("output_tokens", 0))

        if provider.provider_type == "gemini":
            headers["content-type"] = "application/json"
            system_parts = [m["content"] for m in messages if m["role"] == "system"]
            contents = []
            for m in messages:
                if m["role"] == "system":
                    continue
                role = "model" if m["role"] == "assistant" else "user"
                contents.append({"role": role, "parts": [{"text": m["content"]}]})
            body = {
                "contents": contents or [{"role": "user", "parts": [{"text": "Hello"}]}],
                "generationConfig": {
                    "temperature": temperature,
                    "maxOutputTokens": max_tokens,
                },
            }
            if json_mode:
                body["generationConfig"]["responseMimeType"] = "application/json"
            if system_parts:
                body["systemInstruction"] = {"parts": [{"text": "\n\n".join(system_parts)}]}
            base = provider.base_url.rstrip("/")
            url = f"{base}/models/{model}:generateContent?key={provider.api_key}"
            async with httpx.AsyncClient(timeout=timeout_s) as client:
                resp = await client.post(url, headers=headers, json=body)
                resp.raise_for_status()
                data = resp.json()
                cands = data.get("candidates", [])
                parts = cands[0].get("content", {}).get("parts", []) if cands else []
                text = "".join(p.get("text", "") for p in parts).strip()
                meta = data.get("usageMetadata", {})
                return (
                    text,
                    int(meta.get("promptTokenCount", 0)),
                    int(meta.get("candidatesTokenCount", 0)),
                )

        # Default: openai_compatible
        if provider.api_key:
            headers["Authorization"] = f"Bearer {provider.api_key}"
        headers["Content-Type"] = "application/json"
        body = {
            "model": model,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "messages": messages,
        }
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        async with httpx.AsyncClient(timeout=timeout_s) as client:
            resp = await client.post(f"{provider.base_url}/chat/completions", headers=headers, json=body)
            resp.raise_for_status()
            data = resp.json()
            text = data["choices"][0]["message"]["content"].strip()
            usage = data.get("usage", {})
            return (
                text,
                int(usage.get("prompt_tokens", 0)),
                int(usage.get("completion_tokens", 0)),
            )

    async def chat_completion(
        self,
        tenant_id: str,
        scene: str,
        messages: list[dict[str, str]],
        site_id: str | None = None,
        json_mode: bool = False,
        temperature_override: float | None = None,
        max_tokens_override: int | None = None,
    ) -> dict[str, Any] | None:
        route, attempts = self.resolver.resolve_chat_attempts(tenant_id, scene, site_id)
        if not route.enabled or not attempts:
            return None

        if not self._check_daily_budget(tenant_id, scene, route.daily_token_limit):
            self._log_usage(
                tenant_id, site_id, scene,
                route.primary_provider.id if route.primary_provider else None,
                route.primary_provider.name if route.primary_provider else "budget",
                route.primary_model or "unknown",
                0, 0, 0, "budget_blocked", "DAILY_TOKEN_LIMIT_EXCEEDED",
            )
            return None

        temp = temperature_override if temperature_override is not None else route.temperature
        max_tok = max_tokens_override if max_tokens_override is not None else route.max_tokens

        for provider, model, is_fallback in attempts:
            max_tries = max(1, 1 + min(3, provider.max_retries))
            for attempt_idx in range(max_tries):
                start = time.perf_counter()
                try:
                    text, pt, ct = await self._call_chat_raw(
                        provider=provider,
                        model=model,
                        messages=messages,
                        temperature=temp,
                        max_tokens=max_tok,
                        timeout_ms=min(route.timeout_ms, provider.timeout_ms),
                        json_mode=json_mode,
                    )
                    latency_ms = int((time.perf_counter() - start) * 1000)
                    self._log_usage(
                        tenant_id,
                        site_id,
                        scene,
                        None if provider.id == "env" else provider.id,
                        provider.name,
                        model,
                        pt,
                        ct,
                        latency_ms,
                        "fallback_ok" if is_fallback else "ok",
                    )
                    return {
                        "text": text,
                        "model": model,
                        "providerName": provider.name,
                        "fallbackUsed": is_fallback,
                        "latencyMs": latency_ms,
                        "promptTokens": pt,
                        "completionTokens": ct,
                    }
                except Exception as err:
                    latency_ms = int((time.perf_counter() - start) * 1000)
                    is_last_try = attempt_idx >= max_tries - 1
                    if is_last_try:
                        self._log_usage(
                            tenant_id,
                            site_id,
                            scene,
                            None if provider.id == "env" else provider.id,
                            provider.name,
                            model,
                            0,
                            0,
                            latency_ms,
                            "error",
                            f"{type(err).__name__}: {str(err)[:180]}",
                        )
                    else:
                        await asyncio.sleep(0.4 * (attempt_idx + 1))
                        continue
        return None

    async def chat_completion_stream(
        self,
        tenant_id: str,
        scene: str,
        messages: list[dict[str, str]],
        site_id: str | None = None,
        temperature_override: float | None = None,
        max_tokens_override: int | None = None,
    ) -> AsyncGenerator[tuple[str, Any], None]:
        """Yield ('delta', text_chunk) events followed by ('meta', {...}) if an LLM provider succeeds."""
        route, attempts = self.resolver.resolve_chat_attempts(tenant_id, scene, site_id)
        if not route.enabled or not attempts:
            return
        if not self._check_daily_budget(tenant_id, scene, route.daily_token_limit):
            self._log_usage(
                tenant_id,
                site_id,
                scene,
                route.primary_provider.id if route.primary_provider else None,
                route.primary_provider.name if route.primary_provider else "budget",
                route.primary_model or "unknown",
                0,
                0,
                0,
                "budget_blocked",
                "DAILY_TOKEN_LIMIT_EXCEEDED",
            )
            return

        temp = temperature_override if temperature_override is not None else route.temperature
        max_tok = max_tokens_override if max_tokens_override is not None else route.max_tokens

        for provider, model, is_fallback in attempts:
            start = time.perf_counter()
            timeout_s = max(5.0, min(90.0, min(route.timeout_ms, provider.timeout_ms) / 1000.0))
            if provider.provider_type == "openai_compatible":
                headers = dict(provider.extra_headers)
                if provider.api_key:
                    headers["Authorization"] = f"Bearer {provider.api_key}"
                headers["Content-Type"] = "application/json"
                body = {
                    "model": model,
                    "temperature": temp,
                    "max_tokens": max_tok,
                    "messages": messages,
                    "stream": True,
                }
                emitted_any = False
                full_chunks: list[str] = []
                try:
                    async with httpx.AsyncClient(timeout=timeout_s) as client:
                        async with client.stream(
                            "POST",
                            f"{provider.base_url}/chat/completions",
                            headers=headers,
                            json=body,
                        ) as resp:
                            resp.raise_for_status()
                            async for line in resp.aiter_lines():
                                if not line or not line.startswith("data:"):
                                    continue
                                payload = line[5:].strip()
                                if payload == "[DONE]":
                                    break
                                try:
                                    obj = json.loads(payload)
                                except Exception:
                                    continue
                                choices = obj.get("choices") or []
                                if not choices:
                                    continue
                                delta = choices[0].get("delta") or {}
                                piece = delta.get("content")
                                if piece:
                                    emitted_any = True
                                    full_chunks.append(piece)
                                    yield ("delta", piece)
                    if emitted_any:
                        full_text = "".join(full_chunks)
                        latency_ms = int((time.perf_counter() - start) * 1000)
                        est_ct = max(1, len(full_text) // 2)
                        self._log_usage(
                            tenant_id,
                            site_id,
                            scene,
                            None if provider.id == "env" else provider.id,
                            provider.name,
                            model,
                            0,
                            est_ct,
                            latency_ms,
                            "fallback_ok" if is_fallback else "ok",
                        )
                        yield (
                            "meta",
                            {
                                "text": full_text,
                                "model": model,
                                "providerName": provider.name,
                                "fallbackUsed": is_fallback,
                                "latencyMs": latency_ms,
                            },
                        )
                        return
                except Exception as err:
                    latency_ms = int((time.perf_counter() - start) * 1000)
                    self._log_usage(
                        tenant_id,
                        site_id,
                        scene,
                        None if provider.id == "env" else provider.id,
                        provider.name,
                        model,
                        0,
                        0,
                        latency_ms,
                        "error",
                        f"{type(err).__name__}: {str(err)[:180]}",
                    )
                    if emitted_any:
                        yield (
                            "meta",
                            {
                                "text": "".join(full_chunks),
                                "model": model,
                                "providerName": provider.name,
                                "fallbackUsed": is_fallback,
                                "latencyMs": latency_ms,
                            },
                        )
                        return
                    continue
            else:
                try:
                    text, pt, ct = await self._call_chat_raw(
                        provider=provider,
                        model=model,
                        messages=messages,
                        temperature=temp,
                        max_tokens=max_tok,
                        timeout_ms=min(route.timeout_ms, provider.timeout_ms),
                        json_mode=False,
                    )
                    if text:
                        for i in range(0, len(text), 12):
                            yield ("delta", text[i : i + 12])
                            await asyncio.sleep(0.014)
                        latency_ms = int((time.perf_counter() - start) * 1000)
                        self._log_usage(
                            tenant_id,
                            site_id,
                            scene,
                            None if provider.id == "env" else provider.id,
                            provider.name,
                            model,
                            pt,
                            ct,
                            latency_ms,
                            "fallback_ok" if is_fallback else "ok",
                        )
                        yield (
                            "meta",
                            {
                                "text": text,
                                "model": model,
                                "providerName": provider.name,
                                "fallbackUsed": is_fallback,
                                "latencyMs": latency_ms,
                            },
                        )
                        return
                except Exception as err:
                    latency_ms = int((time.perf_counter() - start) * 1000)
                    self._log_usage(
                        tenant_id,
                        site_id,
                        scene,
                        None if provider.id == "env" else provider.id,
                        provider.name,
                        model,
                        0,
                        0,
                        latency_ms,
                        "error",
                        f"{type(err).__name__}: {str(err)[:180]}",
                    )
                    continue

    async def _call_embedding_raw(
        self,
        provider: ProviderConfig,
        model: str,
        texts: list[str],
        timeout_ms: int = 20000,
    ) -> tuple[list[list[float]], int, int]:
        timeout_s = max(5.0, min(60.0, timeout_ms / 1000.0))
        headers = dict(provider.extra_headers)
        vectors: list[list[float]] = []
        prompt_tokens = 0
        orig_dim = 0

        if provider.provider_type == "anthropic":
            raise ValueError("Anthropic 原生协议暂不提供 Embeddings 向量接口，请选用 OpenAI 兼容或 Gemini 向量化模型")

        if provider.provider_type == "gemini":
            headers["content-type"] = "application/json"
            async with httpx.AsyncClient(timeout=timeout_s) as client:
                for t in texts:
                    url = f"{provider.base_url}/models/{model}:embedContent?key={provider.api_key}"
                    resp = await client.post(
                        url,
                        headers=headers,
                        json={
                            "model": f"models/{model}",
                            "content": {"parts": [{"text": t}]},
                            "outputDimensionality": 1536,
                        },
                    )
                    resp.raise_for_status()
                    raw_vec = resp.json().get("embedding", {}).get("values", [])
                    norm_vec, orig_dim = normalize_embedding_1536([float(x) for x in raw_vec])
                    vectors.append(norm_vec)
        else:
            if provider.api_key:
                headers["Authorization"] = f"Bearer {provider.api_key}"
            headers["Content-Type"] = "application/json"
            # Batch in chunks of <= 10 for DashScope / OpenAI / Ollama / SiliconFlow compatibility
            async with httpx.AsyncClient(timeout=timeout_s) as client:
                for b_start in range(0, len(texts), 10):
                    sub_texts = texts[b_start : b_start + 10]
                    payload: dict[str, Any] = {"model": model, "input": sub_texts}
                    if any(
                        k in model.lower()
                        for k in ("text-embedding-3", "text-embedding-v3", "text-embedding-v4", "embedding-3")
                    ):
                        payload["dimensions"] = 1536
                    resp = await client.post(
                        f"{provider.base_url}/embeddings", headers=headers, json=payload
                    )
                    if resp.status_code == 400 and "dimensions" in payload:
                        payload.pop("dimensions", None)
                        resp = await client.post(
                            f"{provider.base_url}/embeddings", headers=headers, json=payload
                        )
                    resp.raise_for_status()
                    data = resp.json()
                    items = sorted(data.get("data", []), key=lambda x: x.get("index", 0))
                    for item in items:
                        norm_vec, orig_dim = normalize_embedding_1536(
                            [float(x) for x in item.get("embedding", [])]
                        )
                        vectors.append(norm_vec)
                    prompt_tokens += int(data.get("usage", {}).get("prompt_tokens", 0))

        return vectors, orig_dim, prompt_tokens

    async def embed_texts(
        self,
        tenant_id: str,
        texts: list[str],
        site_id: str | None = None,
    ) -> dict[str, Any] | None:
        if not texts:
            return {"vectors": [], "model": None, "origDim": 0}
        route = self.resolver.resolve_route(tenant_id, "embedding", site_id)
        if not route.enabled:
            return None

        attempts: list[tuple[ProviderConfig, str, bool]] = []
        if self.resolver._is_provider_callable(route.primary_provider) and route.primary_model:
            attempts.append((route.primary_provider, route.primary_model, False))  # type: ignore[arg-type]
        if self.resolver._is_provider_callable(route.fallback_provider) and route.fallback_model:
            attempts.append((route.fallback_provider, route.fallback_model, True))  # type: ignore[arg-type]

        if not attempts:
            return None

        for provider, model, is_fallback in attempts:
            start = time.perf_counter()
            try:
                vectors, orig_dim, prompt_tokens = await self._call_embedding_raw(
                    provider=provider,
                    model=model,
                    texts=texts,
                    timeout_ms=min(route.timeout_ms, provider.timeout_ms),
                )
                latency_ms = int((time.perf_counter() - start) * 1000)
                self._log_usage(
                    tenant_id,
                    site_id,
                    "embedding",
                    provider.id,
                    provider.name,
                    model,
                    prompt_tokens,
                    0,
                    latency_ms,
                    "fallback_ok" if is_fallback else "ok",
                )
                return {
                    "vectors": vectors,
                    "model": f"{provider.name}:{model}",
                    "rawModel": model,
                    "origDim": orig_dim,
                    "latencyMs": latency_ms,
                }
            except Exception as err:
                latency_ms = int((time.perf_counter() - start) * 1000)
                self._log_usage(
                    tenant_id,
                    site_id,
                    "embedding",
                    provider.id,
                    provider.name,
                    model,
                    0,
                    0,
                    latency_ms,
                    "error",
                    f"{type(err).__name__}: {str(err)[:180]}",
                )
                continue
        return None

    async def test_embedding(
        self,
        tenant_id: str,
        provider_id: str | None = None,
        model: str | None = None,
        site_id: str | None = None,
    ) -> dict[str, Any]:
        self.resolver.invalidate(tenant_id)
        probe_texts = ["知识库语义切片与向量检索连通性验证"]
        if provider_id and model:
            provider = self.resolver.get_provider(tenant_id, provider_id)
            if not provider:
                return {"ok": False, "error": "未找到对应的 AI 供应商配置"}
            start = time.perf_counter()
            try:
                vectors, orig_dim, _ = await self._call_embedding_raw(
                    provider=provider,
                    model=model,
                    texts=probe_texts,
                    timeout_ms=min(20000, provider.timeout_ms),
                )
                latency_ms = int((time.perf_counter() - start) * 1000)
                if not vectors or len(vectors[0]) != 1536:
                    return {
                        "ok": False,
                        "latencyMs": latency_ms,
                        "error": "接口未返回有效的嵌入向量数据",
                    }
                return {
                    "ok": True,
                    "latencyMs": latency_ms,
                    "providerId": provider.id,
                    "providerName": provider.name,
                    "model": model,
                    "fullModel": f"{provider.name}:{model}",
                    "origDim": orig_dim,
                    "normalizedDim": len(vectors[0]),
                }
            except httpx.HTTPStatusError as http_err:
                latency_ms = int((time.perf_counter() - start) * 1000)
                body_preview = (http_err.response.text or "").strip()[:200]
                return {
                    "ok": False,
                    "latencyMs": latency_ms,
                    "error": f"HTTP {http_err.response.status_code}: {body_preview or str(http_err)[:180]}",
                }
            except Exception as err:
                latency_ms = int((time.perf_counter() - start) * 1000)
                return {
                    "ok": False,
                    "latencyMs": latency_ms,
                    "error": f"{type(err).__name__}: {str(err)[:240]}",
                }

        runtime = self.resolver.get_active_embedding_runtime(tenant_id, site_id)
        if not runtime.get("configured"):
            return {"ok": False, "configured": False, "error": "尚未配置向量化模型"}
        return await self.test_embedding(
            tenant_id=tenant_id,
            provider_id=runtime.get("providerId"),
            model=runtime.get("model"),
            site_id=site_id,
        )

    async def rerank(
        self,
        tenant_id: str,
        query: str,
        documents: list[str],
        top_n: int = 5,
        site_id: str | None = None,
    ) -> list[tuple[int, float]] | None:
        if not documents:
            return None
        route = self.resolver.resolve_route(tenant_id, "rerank", site_id)
        if not route.enabled or not route.primary_provider or not route.primary_model:
            return None

        provider = route.primary_provider
        model = route.primary_model
        start = time.perf_counter()
        try:
            headers = dict(provider.extra_headers)
            if provider.api_key:
                headers["Authorization"] = f"Bearer {provider.api_key}"
            headers["Content-Type"] = "application/json"
            async with httpx.AsyncClient(timeout=max(4.0, route.timeout_ms / 1000.0)) as client:
                resp = await client.post(
                    f"{provider.base_url}/rerank",
                    headers=headers,
                    json={"model": model, "query": query, "documents": documents, "top_n": top_n},
                )
                resp.raise_for_status()
                data = resp.json()
                results = data.get("results", [])
                ranked = [
                    (int(item["index"]), float(item.get("relevance_score", item.get("score", 0.5))))
                    for item in results
                    if "index" in item
                ]
                latency_ms = int((time.perf_counter() - start) * 1000)
                self._log_usage(tenant_id, site_id, "rerank", provider.id, provider.name, model, 0, 0, latency_ms, "ok")
                return ranked
        except Exception as err:
            latency_ms = int((time.perf_counter() - start) * 1000)
            self._log_usage(
                tenant_id, site_id, "rerank", provider.id, provider.name, model,
                0, 0, latency_ms, "error", f"{type(err).__name__}: {str(err)[:180]}",
            )
            return None

    async def test_provider(self, tenant_id: str, provider_id: str, test_model: str | None = None) -> dict[str, Any]:
        self.resolver.invalidate(tenant_id)
        provider = self.resolver.get_provider(tenant_id, provider_id)
        if not provider:
            return {"ok": False, "error": "Provider not found"}

        start = time.perf_counter()
        try:
            if test_model:
                model_meta = next(
                    (
                        m
                        for m in (provider.models or [])
                        if isinstance(m, dict) and str(m.get("id", "")).strip() == test_model
                    ),
                    None,
                )
                caps = (
                    model_meta.get("capabilities")
                    if isinstance(model_meta, dict) and isinstance(model_meta.get("capabilities"), list)
                    else []
                )
                is_embed_only = ("embedding" in caps and "chat" not in caps) or (
                    not caps and ("embed" in test_model.lower() or "bge-" in test_model.lower())
                )
                if is_embed_only:
                    vectors, orig_dim, pt = await self._call_embedding_raw(
                        provider=provider,
                        model=test_model,
                        texts=["Embedding connectivity check"],
                        timeout_ms=min(15000, provider.timeout_ms),
                    )
                    latency_ms = int((time.perf_counter() - start) * 1000)
                    return {
                        "ok": bool(vectors and len(vectors[0]) == 1536),
                        "latencyMs": latency_ms,
                        "sample": f"向量输出正常（原始 {orig_dim} 维 → 标准 1536 维）",
                        "tokens": pt,
                    }

                text, pt, ct = await self._call_chat_raw(
                    provider=provider,
                    model=test_model,
                    messages=[{"role": "user", "content": "Reply with OK."}],
                    temperature=0.0,
                    max_tokens=16,
                    timeout_ms=min(15000, provider.timeout_ms),
                )
                latency_ms = int((time.perf_counter() - start) * 1000)
                return {
                    "ok": True,
                    "latencyMs": latency_ms,
                    "sample": text[:80],
                    "tokens": pt + ct,
                }
            # Otherwise probe models list endpoint
            models = await self.fetch_models(tenant_id, provider_id)
            latency_ms = int((time.perf_counter() - start) * 1000)
            if models.get("ok"):
                return {
                    "ok": True,
                    "latencyMs": latency_ms,
                    "modelCount": len(models.get("models", [])),
                    "sample": f"成功连通并发现 {len(models.get('models', []))} 个模型",
                }
            return {"ok": False, "latencyMs": latency_ms, "error": models.get("error", "Probe failed")}
        except Exception as err:
            latency_ms = int((time.perf_counter() - start) * 1000)
            return {"ok": False, "latencyMs": latency_ms, "error": f"{type(err).__name__}: {str(err)[:260]}"}

    async def fetch_models(self, tenant_id: str, provider_id: str) -> dict[str, Any]:
        self.resolver.invalidate(tenant_id)
        provider = self.resolver.get_provider(tenant_id, provider_id)
        if not provider:
            return {"ok": False, "models": [], "error": "Provider not found"}
        headers = dict(provider.extra_headers)
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                if provider.provider_type == "gemini":
                    resp = await client.get(f"{provider.base_url}/models?key={provider.api_key}", headers=headers)
                    resp.raise_for_status()
                    raw = resp.json().get("models", [])
                    models = []
                    for m in raw:
                        mid = str(m.get("name", "")).replace("models/", "")
                        if not mid:
                            continue
                        caps = ["embedding"] if "embed" in mid.lower() else ["chat"]
                        models.append({"id": mid, "label": m.get("displayName") or mid, "capabilities": caps})
                    return {"ok": True, "models": models[:80]}

                if provider.provider_type == "anthropic":
                    headers["x-api-key"] = provider.api_key
                    headers.setdefault("anthropic-version", "2023-06-01")
                    url = f"{provider.base_url}/models" if provider.base_url.endswith("/v1") else f"{provider.base_url}/v1/models"
                    resp = await client.get(url, headers=headers)
                    resp.raise_for_status()
                    raw = resp.json().get("data", [])
                    models = [
                        {"id": m["id"], "label": m.get("display_name") or m["id"], "capabilities": ["chat"]}
                        for m in raw
                        if m.get("id")
                    ]
                    return {"ok": True, "models": models[:80]}

                # openai_compatible
                if provider.api_key:
                    headers["Authorization"] = f"Bearer {provider.api_key}"
                resp = await client.get(f"{provider.base_url}/models", headers=headers)
                resp.raise_for_status()
                raw = resp.json().get("data", [])
                models = []
                for m in raw:
                    mid = str(m.get("id", ""))
                    if not mid:
                        continue
                    low = mid.lower()
                    if "rerank" in low:
                        caps = ["rerank"]
                    elif "embed" in low or "bge-" in low:
                        caps = ["embedding"]
                    else:
                        caps = ["chat"]
                    models.append({"id": mid, "label": mid, "capabilities": caps})
                models.sort(key=lambda x: x["id"])
                return {"ok": True, "models": models[:120]}
        except Exception as err:
            return {"ok": False, "models": [], "error": f"{type(err).__name__}: {str(err)[:260]}"}

"""Streaming DeepSeek turns and their OpenAI-compatible conversation history."""

import base64
import json
from collections import deque
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any, Protocol

from openai import AsyncOpenAI

from phone_agent.config import Settings

DeltaCallback = Callable[[str], Awaitable[None]]
Message = dict[str, Any]


@dataclass(frozen=True)
class ToolCall:
    id: str
    name: str
    arguments: str

    def wire(self) -> Message:
        return {
            "id": self.id,
            "type": "function",
            "function": {"name": self.name, "arguments": self.arguments},
        }


@dataclass(frozen=True)
class ModelTurn:
    reasoning_content: str
    content: str
    tool_calls: list[ToolCall]
    finish_reason: str


class ModelClient(Protocol):
    async def complete(
        self,
        messages: list[Message],
        tools: list[Message],
        *,
        on_reasoning_delta: DeltaCallback | None = None,
        on_content_delta: DeltaCallback | None = None,
    ) -> ModelTurn: ...


@dataclass
class _PartialCall:
    id: str = ""
    name: str = ""
    arguments: list[str] = field(default_factory=list)

    def build(self) -> ToolCall:
        if not self.id or not self.name:
            raise ValueError("Incomplete tool call from DeepSeek")
        return ToolCall(self.id, self.name, "".join(self.arguments))


class DeepSeekClient:
    def __init__(self, settings: Settings):
        if not settings.deepseek_api_key:
            raise ValueError("DEEPSEEK_API_KEY is required to run missions")
        self.client = AsyncOpenAI(
            api_key=settings.deepseek_api_key,
            base_url=settings.deepseek_base_url,
            max_retries=0,
        )
        self.model = settings.deepseek_model
        self.effort = settings.deepseek_reasoning_effort

    async def close(self) -> None:
        await self.client.close()

    async def complete(
        self,
        messages: list[Message],
        tools: list[Message],
        *,
        on_reasoning_delta: DeltaCallback | None = None,
        on_content_delta: DeltaCallback | None = None,
    ) -> ModelTurn:
        thinking = self.effort != "none"
        stream = await self.client.chat.completions.create(
            model=self.model,
            messages=messages,
            tools=tools,
            stream=True,
            extra_body={"thinking": {"type": "enabled" if thinking else "disabled"}},
            **({"reasoning_effort": self.effort} if thinking else {}),
        )
        reasoning, content = [], []
        calls: dict[int, _PartialCall] = {}
        finish = None
        async with stream:
            async for chunk in stream:
                if not chunk.choices:  # Usage-only chunk.
                    continue
                choice = chunk.choices[0]
                delta = choice.delta
                if text := getattr(delta, "reasoning_content", None):
                    reasoning.append(text)
                    if on_reasoning_delta:
                        await on_reasoning_delta(text)
                if delta.content:
                    content.append(delta.content)
                    if on_content_delta:
                        await on_content_delta(delta.content)
                for tc in delta.tool_calls or ():
                    call = calls.setdefault(tc.index, _PartialCall())
                    if tc.id:
                        call.id += tc.id
                    if tc.function:
                        call.name += tc.function.name or ""
                        if tc.function.arguments:
                            call.arguments.append(tc.function.arguments)
                if choice.finish_reason:
                    finish = choice.finish_reason
        if not finish:
            raise ValueError("DeepSeek stream ended without a finish reason")
        assembled = [calls[index].build() for index in sorted(calls)]
        if len({call.id for call in assembled}) != len(assembled):
            raise ValueError("Duplicate tool call ID from DeepSeek")
        return ModelTurn("".join(reasoning), "".join(content), assembled, finish)


class ConversationBuilder:
    def __init__(self, system_prompt: str, visual_history_window: int = 3):
        self.messages: list[Message] = [{"role": "system", "content": system_prompt}]
        self.window = visual_history_window
        self._visuals: deque[tuple[list[Message], str]] = deque()

    def user(self, text: str) -> None:
        self.messages.append({"role": "user", "content": text})

    def observation(self, text: str, tree_hash: str, image: bytes | None) -> None:
        parts: list[Message] = [{"type": "text", "text": text}]
        if image is not None:
            b64 = base64.b64encode(image).decode("ascii")
            parts.append(
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{b64}"},
                }
            )
        self.messages.append({"role": "user", "content": parts})
        self._visuals.append((parts, tree_hash))
        if len(self._visuals) > self.window:
            previous, screen = self._visuals.popleft()
            if len(previous) > 1:
                previous[1] = {
                    "type": "text",
                    "text": f"[previous screenshot omitted · tree_hash={screen}]",
                }

    def assistant(self, turn: ModelTurn) -> None:
        message: Message = {"role": "assistant", "content": turn.content}
        if turn.tool_calls:
            message["reasoning_content"] = turn.reasoning_content
            message["tool_calls"] = [call.wire() for call in turn.tool_calls]
        self.messages.append(message)

    def tool(self, call: ToolCall, result: object) -> None:
        self.messages.append(
            {
                "role": "tool",
                "tool_call_id": call.id,
                "content": json.dumps(
                    result, ensure_ascii=False, separators=(",", ":")
                ),
            }
        )

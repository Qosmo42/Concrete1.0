"""Request / response models. Pydantic validates every field before our code runs."""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=50)
    temperature: float = Field(0.3, ge=0.0, le=2.0, description="0 = greedy decoding")
    top_k: Optional[int] = Field(20, ge=1, le=1000, description="null = sample from the full vocabulary")
    max_new_tokens: int = Field(160, ge=1, le=512)
    use_tools: bool = True
    seed: Optional[int] = Field(None, ge=0)

    @field_validator("messages")
    @classmethod
    def last_is_user(cls, v: list[ChatMessage]) -> list[ChatMessage]:
        if v[-1].role != "user":
            raise ValueError("the last message must come from the user")
        return v


class ChatResponse(BaseModel):
    reply: str
    steps: list[dict[str, Any]]
    generations: list[dict[str, Any]]
    usage: dict[str, Any]


class ModelOverrides(BaseModel):
    n_layer: Optional[int] = Field(None, ge=1, le=16)
    n_head: Optional[int] = Field(None, ge=1, le=16)
    n_embd: Optional[int] = Field(None, ge=16, le=1024)
    block_size: Optional[int] = Field(None, ge=32, le=1024)
    dropout: Optional[float] = Field(None, ge=0.0, le=0.9)


class TrainRequest(BaseModel):
    max_steps: int = Field(2000, ge=10, le=50_000)
    batch_size: int = Field(32, ge=1, le=256)
    learning_rate: float = Field(1e-3, gt=0, le=0.1)
    warmup_steps: Optional[int] = Field(None, ge=0, le=10_000, description="default: min(100, max_steps // 10)")
    eval_interval: int = Field(100, ge=5, le=10_000)
    device: Literal["auto", "mps", "cuda", "cpu"] = "auto"
    regenerate_data: bool = False
    retrain_tokenizer: bool = False
    model: ModelOverrides = Field(default_factory=ModelOverrides)

    @model_validator(mode="after")
    def check(self) -> "TrainRequest":
        n_embd = self.model.n_embd or 256
        n_head = self.model.n_head or 4
        if n_embd % n_head:
            raise ValueError(f"model.n_embd ({n_embd}) must be divisible by model.n_head ({n_head})")
        if self.warmup_steps is None:
            self.warmup_steps = min(100, self.max_steps // 10)
        if self.warmup_steps >= self.max_steps:
            raise ValueError("warmup_steps must be smaller than max_steps")
        return self

    def to_overrides(self) -> dict[str, Any]:
        train = self.model_dump(include={"max_steps", "batch_size", "learning_rate", "warmup_steps",
                                         "eval_interval", "device"})
        model = {k: v for k, v in self.model.model_dump().items() if v is not None}
        return {"train": train, "model": model}

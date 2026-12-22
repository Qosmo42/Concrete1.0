"""Pydantic v2 request contracts for the DropWise API."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from sim.cost_model import CostParams


class GenerateRequest(BaseModel):
    seed: int = Field(default=42, ge=1, le=999999)
    n_orders: int = Field(default=1000, ge=100, le=1500)
    n_riders: int = Field(default=28, ge=10, le=45)
    weather: Literal["clear", "rain", "heavy_rain"] | None = None


class OptimiseRequest(BaseModel):
    cost_params: CostParams = Field(default_factory=CostParams)
    risk_threshold: float = Field(default=0.30, ge=0.05, le=0.90)
    use_rider_preferences: bool = True
    fairness_mode: bool = False
    vrp_time_limit_ms: int = Field(default=1400, ge=400, le=5000)


class RecalculateRequest(BaseModel):
    cost_params: CostParams
    risk_threshold: float = Field(default=0.30, ge=0.05, le=0.90)


class DisruptionRequest(BaseModel):
    kind: Literal["rider_absent", "breakdown", "order_surge", "road_blockage"]
    count: int = Field(default=2, ge=1, le=10)
    surge_orders: int = Field(default=120, ge=20, le=300)
    blocked_pincode: str | None = Field(default="560047")
    rider_id: str | None = None


class AddressSuggestRequest(BaseModel):
    order_id: str


class SimulateRequest(BaseModel):
    cost_params: CostParams = Field(default_factory=CostParams)
    risk_threshold: float = Field(default=0.30, ge=0.05, le=0.90)
    n_days: int = Field(default=7, ge=3, le=14)
    start_seed: int = Field(default=500, ge=1, le=99999)


class CopilotRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=500)

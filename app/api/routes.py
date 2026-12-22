"""HTTP API routes (all under ``/api``)."""

from __future__ import annotations

import secrets
import time
from typing import Annotated, Any

from fastapi import APIRouter, Body, Query, Response

from app import config
from app import trips as trips_mod
from app.adapters import replay
from app.adapters.errors import UnknownScenario, UnknownTripInput
from app.api.errors import ApiError
from app.api.honesty import honesty_rows
from app.engine import ENGINE_VERSION
from app.store import MemoryStore, Store, get_store

router = APIRouter(prefix="/api")


def _authorize(trip: dict[str, Any], token: str | None) -> None:
    """Demo trips are public; user trips require the exact capability token."""
    if trip.get("isDemo"):
        return
    expected = trip.get("token") or ""
    if not isinstance(token, str) or not token or not secrets.compare_digest(token, str(expected)):
        raise ApiError(403, "BAD_TOKEN", "A valid trip token is required.")


def _load_authorized(store: Store, trip_id: str, token: str | None) -> dict[str, Any]:
    trip = store.get_trip(trip_id)
    if trip is None:
        raise ApiError(404, "NOT_FOUND", "Trip not found.")
    _authorize(trip, token)
    return trip


@router.get("/health")
def health() -> dict[str, Any]:
    store = get_store()
    return {
        "ok": True,
        "env": config.env_name(),
        "store": "memory" if isinstance(store, MemoryStore) else "dynamo",
        "engineVersion": ENGINE_VERSION,
    }


@router.get("/meta")
def meta() -> dict[str, Any]:
    return {
        "region": config.aws_region(),
        "fogSeason": config.DEFAULT_FOG_SEASON,
        "presets": replay.preset_summaries(),
        "honesty": honesty_rows(),
    }


@router.get("/demo")
def demo() -> dict[str, Any]:
    store = get_store()
    presets = trips_mod.ensure_demo_trips(store, time.time())
    return {"presets": presets, "honesty": honesty_rows()}


TokenQuery = Annotated[str | None, Query()]
OptionalBody = Annotated[Any, Body()]


@router.post("/trips", status_code=201)
def create_trip(payload: OptionalBody = None) -> dict[str, Any]:
    store = get_store()
    try:
        created = trips_mod.create_live_trip(store, payload, time.time())
    except UnknownTripInput as exc:
        raise ApiError(422, exc.code, exc.message, field=exc.field) from exc
    trip = created["trip"]
    return {"id": trip["id"], "token": trip["token"]}


@router.get("/trips/{trip_id}")
def get_trip(trip_id: str, token: TokenQuery = None) -> dict[str, Any]:
    store = get_store()
    trip = _load_authorized(store, trip_id, token)
    latest = store.get_latest_decision(trip_id)
    if latest is None:
        raise ApiError(404, "NOT_FOUND", "No decision is available for this trip yet.")
    return {
        "trip": trips_mod.trip_public(trip),
        "decision": latest,
        "timeline": trips_mod.timeline_events(store, trip_id),
    }


@router.delete("/trips/{trip_id}", status_code=204)
def delete_trip(trip_id: str, token: TokenQuery = None) -> Response:
    store = get_store()
    trip = store.get_trip(trip_id)
    if trip is None:
        return Response(status_code=204)
    if trip.get("isDemo"):
        raise ApiError(403, "DEMO_TRIP", "Demo trips cannot be deleted.")
    _authorize(trip, token)
    store.delete_trip(trip_id)
    return Response(status_code=204)


@router.get("/trips/{trip_id}/decision")
def get_decision(trip_id: str, token: TokenQuery = None) -> dict[str, Any]:
    store = get_store()
    _load_authorized(store, trip_id, token)
    latest = store.get_latest_decision(trip_id)
    if latest is None:
        raise ApiError(404, "NOT_FOUND", "No decision is available for this trip yet.")
    return latest


@router.get("/trips/{trip_id}/timeline")
def get_timeline(trip_id: str, token: TokenQuery = None) -> dict[str, Any]:
    store = get_store()
    _load_authorized(store, trip_id, token)
    return {"events": trips_mod.timeline_events(store, trip_id)}


@router.post("/trips/{trip_id}/replay")
def replay_trip(
    trip_id: str,
    token: TokenQuery = None,
    payload: OptionalBody = None,
) -> dict[str, Any]:
    store = get_store()
    trip = _load_authorized(store, trip_id, token)

    if payload is None:
        body: dict[str, Any] = {}
    elif isinstance(payload, dict):
        body = payload
    else:
        raise ApiError(
            422,
            "INVALID_BODY",
            'Send a JSON object like {"scenario": "fog-morning-ndls"}.',
            field="body",
        )

    speed = body.get("speed", 1)
    if speed is None:
        speed = 1
    valid_speed = (
        not isinstance(speed, bool)
        and isinstance(speed, (int, float))
        and float(speed).is_integer()
        and int(speed) in (1, 2, 4)
    )
    if not valid_speed:
        raise ApiError(422, "INVALID_SPEED", "speed must be 1, 2 or 4.", field="speed")

    scenario_raw = body.get("scenario")
    if scenario_raw is None or scenario_raw == "":
        scenario_raw = trip.get("scenarioId") or "fog-morning-ndls"
    if not isinstance(scenario_raw, str):
        raise ApiError(
            422,
            "UNKNOWN_SCENARIO",
            "scenario must be a scenario id or alias.",
            field="scenario",
        )
    canonical = replay.resolve_scenario_id(scenario_raw)
    if canonical is None:
        shown = scenario_raw if len(scenario_raw) <= 40 else scenario_raw[:40] + "…"
        raise ApiError(
            422,
            "UNKNOWN_SCENARIO",
            (
                f"Unknown scenario: {shown}. Try fog-morning-ndls, tight-change-howrah, "
                "last-train-home, stale-feed or both-legs-late."
            ),
            field="scenario",
        )

    try:
        seeded = trips_mod.seed_replay_trip(
            store,
            trip_id=trip_id,
            token=str(trip.get("token") or ""),
            scenario_id=canonical,
            now=time.time(),
            is_demo=bool(trip.get("isDemo")),
            existing=trip,
            speed=int(speed),
        )
    except UnknownScenario as exc:  # pragma: no cover - resolved above
        raise ApiError(422, "UNKNOWN_SCENARIO", str(exc), field="scenario") from exc

    replay_run = seeded["replay"]
    new_trip = seeded["trip"]
    events = replay.replay_events_public(replay_run)
    return {
        "id": trip_id,
        "scenario": canonical,
        "label": new_trip.get("label"),
        "title": new_trip.get("title"),
        "events": events,
        "decision": events[0]["decision"] if events else None,
    }


__all__ = ["router"]

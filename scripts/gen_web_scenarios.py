"""Generate ``web-next/lib/api/generated-scenarios.json`` from the Python engine.

Run from the repository root::

    uv run python scripts/gen_web_scenarios.py

What it does
------------
1. Loads the five canonical scenarios through ``app.fixtures`` (via
   ``app.adapters.replay``) — the same fixtures the golden tests and the API use.
2. Replays every timeline event through ``app.adapters.replay.scenario_replay``
   (the production port of the golden runner: ``app.engine.evaluate`` +
   ``advance_memory``, injected time, no wall clock).
3. Asserts each replay reproduces the fixture's golden ``expected`` states and
   times exactly, and that no fresh WATCH entry happens with ``pLow < 0.40``
   (below the AT_RISK gate): a WATCH tick under 0.40 is only valid as hysteresis
   persistence from a previous WATCH in the 0.40–0.50 band (today: the stale cap
   in ``stale-feed``), never as a new entry.
4. Writes the preset list (ids, titles and blurbs from
   ``app.adapters.replay.preset_summaries()`` — the exact list ``/api/meta``
   returns) and every tick's canonical Decision JSON verbatim, plus a ``trip``
   block derived from the replay snapshot/decision (no hand-edited numbers or
   states).

``atSec`` in the generated timeline is the tick's wall-clock epoch seconds
(the web demo formats it in IST); ``offsetSec`` is the fixture's
seconds-since-``startAt``. The output is deterministic: running the script twice
produces identical bytes.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from app import fixtures
from app.adapters import replay
from app.engine import is_finite_num

OUT_PATH = REPO_ROOT / "web-next" / "lib" / "api" / "generated-scenarios.json"

WATCH_PLOW_FLOOR = 0.40
WATCH_PLOW_CEIL = 0.50


def _num(value: Any) -> int | float | None:
    """Finite number -> int when integral, else float; anything else -> None."""
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)) and math.isfinite(value):
        return int(value) if float(value).is_integer() else value
    return None


def _priors_for(replay_run: Any) -> dict[str, Any]:
    """Platform-change prior for a replay trip (fixture station, else inline station).

    Mirrors ``app.trips._replay_priors``: only priors backed by the replay's
    station fixture / scenario station are carried, never invented numbers.
    """
    station_code = replay_run.change_station
    params = fixtures.station_params(station_code) if station_code else None
    if params is not None:
        return {"platformChange": {"minutes": _num(params.chg), "basis": "inferred"}}
    station = replay_run.station
    if station is not None and is_finite_num(station.chg):
        return {"platformChange": {"minutes": _num(station.chg), "basis": "inferred"}}
    return {}


def _legs_for_tick(
    base_legs: list[dict[str, Any]], snapshot: Any
) -> list[dict[str, Any]]:
    """Trip legs for one tick: fixture leg metadata + that tick's snapshot values."""
    legs: list[dict[str, Any]] = []
    for base in base_legs:
        leg: dict[str, Any] = {
            "trainNo": base["trainNo"],
            "name": base.get("name"),
            "from": base.get("from") or "",
            "to": base.get("to") or "",
        }
        for key in ("departureDate", "departureTime", "arrivalDate", "arrivalTime"):
            if base.get(key):
                leg[key] = base[key]
        legs.append(leg)

    leg1, leg2 = snapshot.leg1, snapshot.leg2
    if leg1.platform is not None and leg1.platform.platform is not None:
        legs[0]["platform"] = _num(leg1.platform.platform)
        legs[0]["platformTentative"] = bool(leg1.platform.tentative)
    if is_finite_num(leg1.delay_min):
        legs[0]["delayMin"] = _num(leg1.delay_min)
    if leg2.platform is not None and leg2.platform.platform is not None:
        legs[1]["platform"] = _num(leg2.platform.platform)
        legs[1]["platformTentative"] = bool(leg2.platform.tentative)
    if is_finite_num(leg2.dep_delay_min):
        legs[1]["delayMin"] = _num(leg2.dep_delay_min)
    return legs


def _trip_for_tick(
    replay_run: Any,
    tick: Any,
    base_legs: list[dict[str, Any]],
    priors: dict[str, Any],
) -> dict[str, Any]:
    """Presentation trip metadata for one tick, derived from the replay snapshot/decision."""
    snapshot = tick.snapshot
    decision = tick.decision
    leg2_platform = snapshot.leg2.platform
    change_platform = (
        _num(leg2_platform.platform) if leg2_platform is not None else None
    )
    change_tentative = bool(leg2_platform.tentative) if leg2_platform is not None else False
    return {
        "changeStation": replay_run.change_station,
        "changeStationName": replay_run.change_station_name,
        "changePlatform": change_platform,
        "changePlatformTentative": change_tentative,
        "walkSec": _num(decision.parts.walk),
        "lastService": len(replay_run.scenario.next_services or []) == 0,
        "legs": _legs_for_tick(base_legs, snapshot),
        "priors": priors,
    }


def _collapse_states(states: list[str]) -> list[str]:
    collapsed: list[str] = []
    for state in states:
        if not collapsed or collapsed[-1] != state:
            collapsed.append(state)
    return collapsed


def _age_words(seconds: float) -> str:
    if seconds < 60:
        return f"{round(seconds)} s"
    return f"{round(seconds / 60)} min"


def _check_hysteresis(scenario_id: str, ticks: list[Any]) -> None:
    """A WATCH tick below the 0.40 AT_RISK gate may only persist from a WATCH entry in [0.40, 0.50)."""
    previous_state: str | None = None
    watch_entry_low: float | None = None
    for tick in ticks:
        decision = tick.decision
        p_low = float(decision.p_low)
        if decision.state == "WATCH":
            if previous_state != "WATCH":
                if p_low < WATCH_PLOW_FLOOR:
                    raise SystemExit(
                        f"{scenario_id} seq {tick.seq}: fresh WATCH entry with pLow {p_low:.4f} "
                        f"< {WATCH_PLOW_FLOOR:.2f} (not allowed by hysteresis)"
                    )
                watch_entry_low = p_low
            elif p_low < WATCH_PLOW_FLOOR:
                rule_ids = {item.rule_id for item in decision.explain} | {
                    reason.rule_id for reason in decision.reasons
                }
                if watch_entry_low is None or not (
                    WATCH_PLOW_FLOOR <= watch_entry_low < WATCH_PLOW_CEIL
                ):
                    raise SystemExit(
                        f"{scenario_id} seq {tick.seq}: WATCH with pLow {p_low:.4f} is not a "
                        "hysteresis hold from a 0.40-0.50 WATCH entry"
                    )
                if "WATCH_ENTER" in rule_ids or "STALE_CAP_WATCH" not in rule_ids:
                    raise SystemExit(
                        f"{scenario_id} seq {tick.seq}: WATCH with pLow {p_low:.4f} must be a "
                        "stale-capped hold, not a fresh entry"
                    )
        else:
            watch_entry_low = None
        previous_state = decision.state


def build_payload() -> dict[str, Any]:
    summaries = {item["id"]: item for item in replay.preset_summaries()}
    presets: list[dict[str, Any]] = []

    for scenario_id in replay.PRESET_IDS:
        replay_run = replay.scenario_replay(scenario_id)
        scenario = replay_run.scenario
        summary = summaries.get(scenario_id)
        if summary is None:
            raise SystemExit(f"preset_summaries() is missing canonical scenario {scenario_id}")

        ticks = replay_run.ticks
        expected_states = [str(exp.state) for exp in scenario.expected]
        actual_states = [str(tick.decision.state) for tick in ticks]
        if actual_states != expected_states:
            raise SystemExit(
                f"{scenario_id}: engine states {actual_states} != fixture expected {expected_states}"
            )
        expected_times = [float(exp.at_sec) for exp in scenario.expected]
        actual_times = [float(tick.at_sec) for tick in ticks]
        if actual_times != expected_times:
            raise SystemExit(
                f"{scenario_id}: engine tick times {actual_times} != fixture expected {expected_times}"
            )
        _check_hysteresis(scenario_id, ticks)

        base_legs = replay.scenario_legs_public(replay_run)
        priors = _priors_for(replay_run)
        timeline: list[dict[str, Any]] = []
        for tick in ticks:
            decision_json = tick.decision.model_dump(by_alias=True, mode="json")
            timeline.append(
                {
                    "seq": tick.seq,
                    "offsetSec": _num(tick.at_sec),
                    "atSec": _num(tick.at),
                    "decision": decision_json,
                    "trip": _trip_for_tick(replay_run, tick, base_legs, priors),
                }
            )

        first = ticks[0].decision
        collapsed = _collapse_states(actual_states)
        data_age_hint = (
            f"Feed {_age_words(float(first.parts.stale_sec))} old at start · "
            f"{len(ticks)} updates · {' → '.join(collapsed)}"
        )
        presets.append(
            {
                "id": scenario.id,
                "title": summary["title"],
                "blurb": summary["blurb"],
                "label": str(scenario.label),
                "dataAgeHint": data_age_hint,
                "statePath": collapsed,
                "states": actual_states,
                "expectedStates": expected_states,
                "timeline": timeline,
            }
        )

    return {
        "_generated": {
            "generator": "scripts/gen_web_scenarios.py",
            "command": "uv run python scripts/gen_web_scenarios.py",
            "source": (
                "fixtures/scenarios/*.json via app.fixtures.py and app/adapters/replay.py "
                "(app.engine.evaluate); preset titles/blurbs from app/adapters/replay.py:"
                "preset_summaries() (what /api/meta returns)"
            ),
            "note": (
                "Do not edit by hand. Each tick's decision is the engine's canonical Decision "
                "JSON verbatim; trip is presentation metadata derived from the replay snapshot."
            ),
        },
        "presets": presets,
    }


def main() -> int:
    payload = build_payload()
    text = json.dumps(payload, indent=2, ensure_ascii=False) + "\n"
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(text, encoding="utf-8", newline="\n")
    try:
        shown_path = OUT_PATH.relative_to(REPO_ROOT).as_posix()
    except ValueError:  # pragma: no cover - OUT_PATH is always under REPO_ROOT
        shown_path = str(OUT_PATH)
    ticks_total = sum(len(preset["timeline"]) for preset in payload["presets"])
    print(f"wrote {shown_path}: {len(payload['presets'])} presets, {ticks_total} ticks")
    for preset in payload["presets"]:
        print(
            f"  {preset['id']} [{preset['label']}]: {len(preset['timeline'])} ticks, "
            f"{' -> '.join(preset['statePath'])}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

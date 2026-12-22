import copy
import re

import pytest
from conftest import T0, make_snapshot

from app import alerts
from app import trips as trips_mod
from app.adapters import replay
from app.engine import (
    clamp01,
    evaluate,
    format_ist_clock,
    reach_by_time,
    round_half_up,
)
from app.store import MemoryStore

NUM_RE = re.compile(r"\d+(?:\.\d+)?")
ALERT_STATES = ("WATCH", "AT_RISK", "MISSED")


def _tokens(text):
    return NUM_RE.findall(text)


def _pct(value):
    return int(round_half_up(clamp01(float(value)) * 100))


def _allowed_tokens(trip, decision):
    """Independent allow-list built from decision + trip fields only."""
    tokens = {"1", "2", "90"}  # "Leg-1", "leg 2", "90% worst case" template wording

    def add(value):
        tokens.update(_tokens(str(value)))

    parts = decision.parts
    add(format_ist_clock(parts.arr_est))
    add(format_ist_clock(parts.dep_est))
    add(format_ist_clock(reach_by_time(parts.dep_est)))
    add(_pct(decision.p_make))
    add(_pct(decision.p_low))
    add(int(round_half_up(abs(decision.slack_sec) / 60)))
    add(int(round_half_up(parts.walk / 60)))
    add(int(round_half_up(parts.stale_sec / 60)))
    legs = trip.get("legs") or []
    for leg in legs:
        add(leg.get("trainNo") or "")

    def platform_text(value):
        if isinstance(value, float) and value.is_integer():
            return str(int(value))
        return str(value)

    if legs and legs[0].get("platform") is not None:
        add(platform_text(legs[0]["platform"]))
    change_platform = trip.get("changePlatform")
    if change_platform is None and len(legs) > 1:
        change_platform = legs[1].get("platform")
    if change_platform is not None:
        add(platform_text(change_platform))
    for alt in decision.alternatives:
        add(alt.train_no)
        add(format_ist_clock(alt.dep))
        if alt.platform is not None:
            add(platform_text(alt.platform))
    if decision.next_service is not None:
        service = decision.next_service
        add(service.train_no)
        add(format_ist_clock(service.dep))
        if service.platform is not None:
            add(platform_text(service.platform))
    for key in ("tripId", "id", "token"):
        add(trip.get(key) or "")
    return tokens


def _seeded_trips():
    store = MemoryStore()
    trips_mod.ensure_demo_trips(store, T0)
    out = []
    for preset in trips_mod.DEMO_PRESETS:
        trip = store.get_trip(preset["tripId"])
        rep = replay.scenario_replay(preset["scenarioId"])
        out.append((trip, rep))
    return out


def _trips_for_alert_scenarios():
    found = []
    for trip, rep in _seeded_trips():
        for tick in rep.ticks:
            if tick.decision.state not in ALERT_STATES:
                continue
            live_trip = copy.deepcopy(trip)
            trips_mod.apply_snapshot_to_trip(live_trip, tick.snapshot)
            found.append((rep.scenario.id, tick, live_trip))
    return found


@pytest.mark.parametrize("manage_url", ["", "https://fogmode.example"])
def test_every_number_in_alert_is_derivable_from_decision_and_trip(monkeypatch, manage_url):
    if manage_url:
        monkeypatch.setenv("PUBLIC_WEB_URL", manage_url)
    else:
        monkeypatch.delenv("PUBLIC_WEB_URL", raising=False)

    checked = 0
    for scenario_id, tick, trip in _trips_for_alert_scenarios():
        alert = alerts.build_alert(trip, tick.decision, tick.at)
        subject, body = alert["subject"], alert["body"]
        assert len(subject) <= 100
        assert "\n" not in subject
        combined = subject + "\n" + body
        assert "you will miss" not in combined.lower()
        found = _tokens(combined)
        allowed = _allowed_tokens(trip, tick.decision)
        offending = sorted(set(found) - allowed)
        assert not offending, f"{scenario_id} @{tick.at_sec}: {offending} in {subject!r} / {body!r}"
        # The production allow-list is also a superset.
        assert set(found) <= alerts.allowed_alert_number_tokens(trip, tick.decision)
        checked += 1
    assert checked >= 15


def test_alert_wording_matches_copy_deck_for_an_at_risk_decision(monkeypatch):
    monkeypatch.delenv("PUBLIC_WEB_URL", raising=False)
    _, tick, trip = next(
        item for item in _trips_for_alert_scenarios()
        if item[0] == "fog-morning-ndls" and item[1].decision.state == "AT_RISK"
        and item[1].at_sec == 240
    )
    decision = tick.decision
    stale_decision = decision.model_copy(
        update={"parts": decision.parts.model_copy(update={"stale_sec": 360})}
    )
    alert = alerts.build_alert(trip, stale_decision, tick.at)
    subject, body = alert["subject"], alert["body"]
    p_make = _pct(decision.p_make)
    p_low = _pct(decision.p_low)

    assert subject == "Fog Mode: connection at risk · NDLS · Leg-1 data 6 min old"
    lines = body.split("\n")
    assert lines[0] == (
        "Your first train 12952 is running late. Expected arrival 06:20; next departure 06:50; "
        "platform change ~31 min (3 → 12)."
    )
    assert lines[1] == (
        f"Slack -1 min (probability you make it {p_make}%, 90% worst case {p_low}%), "
        "so the 12002 connection is at risk, not confirmed missed."
    )
    assert lines[2] == "Next services: 12004 07:45, 12006 08:20, 12008 09:00."
    assert lines[3] == "Leg-1 data 6 min old; leg 2 is timetable."
    assert lines[4] == "If you're on platform 12 by 06:48 IST, you make it."
    assert "Manage:" not in body
    assert "you will miss" not in body.lower()


def test_next_service_platform_chips_only_when_platform_present():
    _, tick, trip = next(
        item for item in _trips_for_alert_scenarios()
        if item[0] == "fog-morning-ndls" and item[1].decision.state == "AT_RISK"
        and item[1].at_sec == 240
    )
    base = tick.decision
    # Alternatives with known / tentative / unknown platforms.
    alts = [
        base.alternatives[0].model_copy(update={"platform": 12}),
        base.alternatives[1].model_copy(update={"platform": 9, "platform_tentative": True}),
        base.alternatives[2].model_copy(update={"platform": None, "platform_tentative": None}),
    ]
    decision = base.model_copy(update={"alternatives": alts})
    body = alerts.build_alert(trip, decision, tick.at)["body"]
    next_line = next(line for line in body.split("\n") if line.startswith("Next services:"))
    assert next_line == "Next services: 12004 07:45 (PF 12), 12006 08:20 (PF 9*), 12008 09:00."

    no_platform = [
        alt.model_copy(update={"platform": None, "platform_tentative": None}) for alt in base.alternatives
    ]
    decision = base.model_copy(update={"alternatives": no_platform})
    body = alerts.build_alert(trip, decision, tick.at)["body"]
    next_line = next(line for line in body.split("\n") if line.startswith("Next services:"))
    assert next_line == "Next services: 12004 07:45, 12006 08:20, 12008 09:00."
    assert "PF" not in next_line

    no_alternatives = base.model_copy(update={"alternatives": [], "next_service": None})
    body = alerts.build_alert(trip, no_alternatives, tick.at)["body"]
    assert "No later service is listed." in body


def test_counterfactual_uses_reach_by_minus_120s_and_omits_unknown_platform():
    _, tick, trip = next(
        item for item in _trips_for_alert_scenarios()
        if item[0] == "fog-morning-ndls" and item[1].decision.state == "AT_RISK"
        and item[1].at_sec == 240
    )
    decision = tick.decision
    reach_clock = format_ist_clock(decision.parts.dep_est - 120)
    assert reach_clock == format_ist_clock(reach_by_time(decision.parts.dep_est))

    # Observed platform -> platform clause present.
    observed_trip = copy.deepcopy(trip)
    observed_trip["changePlatform"] = 12
    observed_trip["changePlatformTentative"] = False
    body = alerts.build_alert(observed_trip, decision, tick.at)["body"]
    assert f"If you're on platform 12 by {reach_clock} IST, you make it." in body

    # Unknown platform -> omit platform clause.
    unknown_trip = copy.deepcopy(trip)
    unknown_trip["changePlatform"] = None
    unknown_trip["changePlatformTentative"] = False
    unknown_trip["legs"][1]["platform"] = None
    unknown_trip["legs"][1]["platformTentative"] = False
    body = alerts.build_alert(unknown_trip, decision, tick.at)["body"]
    assert f"If you're at the station by {reach_clock} IST, you make it." in body
    assert "platform 12" not in body
    assert "(platform unknown)" in body

    # Tentative platform -> shown with * in the change estimate, no platform clause in the close.
    tentative_trip = copy.deepcopy(trip)
    tentative_trip["changePlatform"] = 9
    tentative_trip["changePlatformTentative"] = True
    body = alerts.build_alert(tentative_trip, decision, tick.at)["body"]
    assert "(3 → 9*)" in body
    assert f"If you're at the station by {reach_clock} IST, you make it." in body

    # Tentative without an observed leg-1 platform uses the "to platform 9* tentative" wording.
    tri_trip = copy.deepcopy(tentative_trip)
    tri_trip["legs"][0]["platform"] = None
    body = alerts.build_alert(tri_trip, decision, tick.at)["body"]
    assert "(to platform 9* tentative)" in body


def test_missed_alert_uses_past_tense_needed_by_line():
    _, tick, trip = next(
        item for item in _trips_for_alert_scenarios()
        if item[0] == "fog-morning-ndls" and item[1].decision.state == "MISSED"
    )
    decision = tick.decision
    body = alerts.build_alert(trip, decision, tick.at)["body"]
    dep_clock = format_ist_clock(decision.parts.dep_est)
    reach_clock = format_ist_clock(reach_by_time(decision.parts.dep_est))
    assert "has likely left; take the next service if you can." in body
    assert f"12002 left at {dep_clock}; you'd have needed platform 12 by {reach_clock} IST." in body
    assert "If you're on platform" not in body

    unknown_trip = copy.deepcopy(trip)
    unknown_trip["changePlatform"] = None
    unknown_trip["legs"][1]["platform"] = None
    body = alerts.build_alert(unknown_trip, decision, tick.at)["body"]
    assert f"you'd have needed to be at the station by {reach_clock} IST." in body


def test_manage_link_is_included_only_when_public_web_url_is_set(monkeypatch):
    _, tick, trip = next(
        item for item in _trips_for_alert_scenarios()
        if item[0] == "fog-morning-ndls" and item[1].decision.state == "AT_RISK"
        and item[1].at_sec == 240
    )
    monkeypatch.delenv("PUBLIC_WEB_URL", raising=False)
    assert "Manage:" not in alerts.build_alert(trip, tick.decision, tick.at)["body"]

    monkeypatch.setenv("PUBLIC_WEB_URL", "https://fogmode.example/")
    body = alerts.build_alert(trip, tick.decision, tick.at)["body"]
    assert body.split("\n")[-1] == (
        f"Manage: https://fogmode.example/t/{trip['tripId']}?token={trip['token']}"
    )


def test_watch_wording_is_tight_but_doable_not_missed():
    base = evaluate(make_snapshot(), T0, None)
    decision = base.model_copy(update={"state": "WATCH"})
    trip = {
        "tripId": "trip-x",
        "token": "tok",
        "changeStation": "NDLS",
        "legs": [
            {"trainNo": "12952", "schedArr": base.parts.arr_est - 600, "platform": 3},
            {"trainNo": "12002", "platform": 12, "type": "observed"},
        ],
        "changePlatform": 12,
        "changePlatformTentative": False,
    }
    alert = alerts.build_alert(trip, decision, T0)
    assert alert["subject"].startswith("Fog Mode: connection is tight · NDLS · ")
    assert "tight, but doable" in alert["body"]
    assert "at risk" not in alert["body"]
    assert "leg 2 is observed." in alert["body"]

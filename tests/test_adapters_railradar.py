import copy
import json

import httpx
import pytest
from conftest import T0

from app.adapters.errors import AdapterUnavailable
from app.adapters.railradar import (
    RailRadarClient,
    parse_station_live,
    parse_train_live,
    parse_trains_between,
)
from app.engine import parse_ist_iso

LIVE_PAYLOAD = {
    "success": True,
    "data": {
        "trainNumber": "12952",
        "lastUpdatedAt": "2026-12-20T05:48:00+05:30",
        "delayMinutes": 16,
        "isLive": True,
        "startDate": "2026-12-19",
        "route": [
            {
                "seq": 1,
                "stationCode": "GZB",
                "scheduledArrival": "2026-12-20T05:35:00+05:30",
                "actualArrival": "2026-12-20T05:51:00+05:30",
                "delayArrival": 16,
                "delayDeparture": 16,
                "platform": "3",
                "status": "departed",
                "provenance": "observed",
            },
            {
                "seq": 2,
                "stationCode": "NDLS",
                "scheduledArrival": "2026-12-20T06:10:00+05:30",
                "actualArrival": "2026-12-20T06:26:00+05:30",
                "delayArrival": 16,
                "delayDeparture": 18,
                "platform": "9*",
                "status": "upcoming",
                "provenance": "observed",
            },
        ],
        "exceptions": [],
    },
    "meta": {
        "traceId": "t1",
        "timestamp": "2026-12-20T05:48:05+05:30",
        "executionTime": 20,
        "source": "hybrid",
    },
}

STATION_PAYLOAD = {
    "success": True,
    "data": {
        "lastUpdatedAt": "2026-12-20T05:49:00+05:30",
        "trains": [
            {
                "train": {"number": "12952", "name": "Punjab Mail"},
                "stop": {"arrival": "06:10", "departure": "06:15", "platform": "9*"},
                "live": {
                    "type": "upcoming",
                    "startDate": "2026-12-19",
                    "delayMinutes": 16,
                    "expectedArrivalTime": "2026-12-20T06:26:00+05:30",
                    "expectedDepartureTime": "2026-12-20T06:31:00+05:30",
                },
            },
            {
                "train": "12002",
                "stop": {"platform": 12},
                "live": {"type": "scheduled"},
            },
        ],
    },
    "meta": {"timestamp": "2026-12-20T05:49:02+05:30"},
}

BETWEEN_PAYLOAD = {
    "success": True,
    "data": {
        "trains": [
            {
                "train": {"number": "12004", "name": "Shatabdi", "type": "SHT", "runDays": "Daily"},
                "from": {"departure": "07:45", "day": 1, "sequence": 2},
                "to": {"arrival": "15:20", "day": 1, "sequence": 4},
            }
        ]
    },
    "meta": {},
}


def test_parse_train_live_maps_delay_platform_and_expected_times():
    obs = parse_train_live(LIVE_PAYLOAD, train_no="12952", station="NDLS")
    assert obs.train_no == "12952"
    assert obs.source == "railradar"
    assert obs.delay_min == 16
    assert obs.dep_delay_min == 18
    assert obs.platform == 9
    assert obs.platform_tentative is True
    assert obs.type == "observed"
    assert obs.start_date == "2026-12-19"
    assert obs.observed_at == parse_ist_iso("2026-12-20T05:48:00+05:30")
    assert obs.exp_arr == parse_ist_iso("2026-12-20T06:26:00+05:30")
    assert obs.flags == []
    assert obs.status == "upcoming"


def test_parse_train_live_without_station_falls_back_to_top_level_delay():
    obs = parse_train_live(LIVE_PAYLOAD, train_no="12952")
    assert obs.delay_min == 16
    assert obs.dep_delay_min == 16
    assert obs.platform is None
    assert obs.exp_arr is None


def test_parse_train_live_maps_cancellation_exceptions_to_status_and_flags():
    payload = copy.deepcopy(LIVE_PAYLOAD)
    payload["data"]["exceptions"] = [{"type": "cancelled", "message": "Train cancelled"}]
    obs = parse_train_live(payload, train_no="12952", station="GZB")
    assert obs.status == "cancelled"
    assert obs.flags == ["cancelled"]
    assert obs.platform == 3
    assert obs.platform_tentative is False


def test_parse_station_live_and_trains_between():
    board = parse_station_live(STATION_PAYLOAD, "ndls")
    assert board["station"] == "NDLS"
    assert board["observedAt"] == parse_ist_iso("2026-12-20T05:49:00+05:30")
    assert [t["trainNo"] for t in board["trains"]] == ["12952", "12002"]
    assert board["trains"][0]["platform"] == 9
    assert board["trains"][0]["platformTentative"] is True
    assert board["trains"][0]["liveType"] == "upcoming"
    assert board["trains"][0]["delayMinutes"] == 16
    assert board["trains"][1]["platform"] == 12
    assert board["trains"][1]["liveType"] == "scheduled"

    between = parse_trains_between(BETWEEN_PAYLOAD)
    assert between == [
        {
            "trainNo": "12004",
            "name": "Shatabdi",
            "type": "SHT",
            "fromDeparture": "07:45",
            "toArrival": "15:20",
            "runDays": "Daily",
            "runningDaysBitmap": None,
        }
    ]


def _handler(requests, *, payload=None, status=200, body=None, exc=None):
    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if exc is not None:
            raise exc
        if body is not None:
            return httpx.Response(status, content=body)
        return httpx.Response(status, json=payload)

    return handle


def test_client_fetches_live_train_with_auth_header_and_caches():
    requests = []
    client = RailRadarClient(
        key="TESTKEY-123",
        base_url="https://api.example.test",
        transport=httpx.MockTransport(_handler(requests, payload=LIVE_PAYLOAD)),
        now_fn=lambda: T0,
    )
    obs = client.fetch_train_live("12952", station="NDLS", date="2026-12-19")
    assert obs.delay_min == 16
    assert len(requests) == 1
    request = requests[0]
    assert request.url.host == "api.example.test"
    assert request.url.path == "/v1/trains/12952/live"
    assert request.url.params["date"] == "2026-12-19"
    assert request.headers["Authorization"] == "Bearer TESTKEY-123"
    assert "TESTKEY-123" not in json.dumps(obs.model_dump(by_alias=True, mode="json"))
    assert "TESTKEY-123" not in str(obs)

    # Second identical call is served from the TTL cache (no budget / HTTP call).
    again = client.fetch_train_live("12952", station="NDLS", date="2026-12-19")
    assert again.delay_min == 16
    assert len(requests) == 1
    assert client.http_requests == 1


def test_client_missing_key_raises_without_http_call():
    requests = []
    client = RailRadarClient(
        key="",
        base_url="https://api.example.test",
        transport=httpx.MockTransport(_handler(requests, payload=LIVE_PAYLOAD)),
    )
    with pytest.raises(AdapterUnavailable) as info:
        client.fetch_train_live("12952")
    assert info.value.reason == "no_key"
    assert requests == []


@pytest.mark.parametrize(
    ("status", "body", "exc", "reason"),
    [
        (500, None, None, "http_500"),
        (403, None, None, "http_403"),
        (200, b"not json", None, "malformed_json"),
        (200, None, httpx.ReadTimeout("slow"), "timeout"),
        (200, None, httpx.ConnectError("down"), "http_error"),
    ],
)
def test_client_maps_failures_to_adapter_unavailable(status, body, exc, reason):
    requests = []
    client = RailRadarClient(
        key="k",
        base_url="https://api.example.test",
        transport=httpx.MockTransport(
            _handler(requests, payload=LIVE_PAYLOAD if body is None and exc is None else None,
                     status=status, body=body, exc=exc)
        ),
        now_fn=lambda: T0,
    )
    with pytest.raises(AdapterUnavailable) as info:
        client.fetch_train_live("12952")
    assert info.value.reason == reason


def test_client_rejects_unsuccessful_envelope():
    requests = []
    client = RailRadarClient(
        key="k",
        base_url="https://api.example.test",
        transport=httpx.MockTransport(
            _handler(requests, payload={"success": False, "error": {"code": "UNAUTHORIZED"}})
        ),
        now_fn=lambda: T0,
    )
    with pytest.raises(AdapterUnavailable) as info:
        client.fetch_train_live("12952")
    assert info.value.reason == "upstream_error"


def test_client_cache_ttl_expiry_and_daily_budget_guard():
    requests = []
    clock = {"now": T0}
    client = RailRadarClient(
        key="k",
        base_url="https://api.example.test",
        daily_budget=1,
        cache_ttl_sec=60,
        transport=httpx.MockTransport(_handler(requests, payload=LIVE_PAYLOAD)),
        now_fn=lambda: clock["now"],
    )
    client.fetch_train_live("12952")
    assert len(requests) == 1

    # Distinct call exceeds the daily budget before any HTTP request is made.
    with pytest.raises(AdapterUnavailable) as info:
        client.fetch_train_live("12002")
    assert info.value.reason == "daily_budget_exhausted"
    assert len(requests) == 1

    # Next IST day resets the budget.
    clock["now"] = T0 + 86400
    client.fetch_train_live("12002")
    assert len(requests) == 2


def test_client_cache_expires_after_ttl():
    requests = []
    clock = {"now": T0}
    client = RailRadarClient(
        key="k",
        base_url="https://api.example.test",
        cache_ttl_sec=60,
        transport=httpx.MockTransport(_handler(requests, payload=LIVE_PAYLOAD)),
        now_fn=lambda: clock["now"],
    )
    client.fetch_train_live("12952")
    clock["now"] = T0 + 61
    client.fetch_train_live("12952")
    assert len(requests) == 2


def test_client_station_and_between_endpoints():
    requests = []

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if "/stations/" in request.url.path:
            return httpx.Response(200, json=STATION_PAYLOAD)
        if "/between/" in request.url.path:
            return httpx.Response(200, json=BETWEEN_PAYLOAD)
        return httpx.Response(404, json={"success": False})

    client = RailRadarClient(
        key="k",
        base_url="https://api.example.test",
        transport=httpx.MockTransport(handle),
        now_fn=lambda: T0,
    )
    board = client.fetch_station_live("NDLS", hours=6)
    assert board["station"] == "NDLS"
    assert requests[-1].url.path == "/v1/stations/NDLS/live"
    assert requests[-1].url.params["hours"] == "6"

    between = client.fetch_trains_between("NDLS", "BPL")
    assert between[0]["trainNo"] == "12004"
    assert requests[-1].url.path == "/v1/trains/between/NDLS/BPL"

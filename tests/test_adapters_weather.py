import httpx
import pytest

from app.adapters import weather
from app.engine import ist_to_epoch, parse_ist_iso


def _hourly_payload(*, visibility=6000.0, temp=9.2, dew=6.6):
    times = [f"2026-12-20T{hour:02d}:00" for hour in range(24)]
    return {
        "latitude": 28.5562,
        "longitude": 77.1,
        "timezone": "Asia/Kolkata",
        "hourly": {
            "time": times,
            "visibility": [visibility] * 24,
            "temperature_2m": [temp] * 24,
            "dew_point_2m": [dew] * 24,
            "relative_humidity_2m": [80] * 24,
            "weather_code": [45] * 24,
        },
    }


def _transport(requests, payload=None, *, status=200, exc=None, raw=None):
    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if exc is not None:
            raise exc
        if raw is not None:
            return httpx.Response(status, content=raw)
        return httpx.Response(status, json=payload)

    return httpx.MockTransport(handle)


def test_fetch_fog_observation_maps_nearest_ist_hour_from_station_code():
    requests = []
    hourly = _hourly_payload(visibility=450.0, temp=7.0, dew=6.5)
    # Make 06:00 distinct so the nearest-hour pick is observable.
    hourly["hourly"]["visibility"][6] = 450.0
    hourly["hourly"]["visibility"][5] = 9000.0
    now = parse_ist_iso("2026-12-20T06:20:00+05:30")

    obs = weather.fetch_fog_observation(
        "NDLS", now, transport=_transport(requests, payload=hourly)
    )
    assert obs is not None
    assert obs.airport == "VIDP"
    assert obs.visibility_m == 450.0
    assert obs.temp_c == 7.0
    assert obs.dew_point_c == 6.5
    assert obs.observed_at == ist_to_epoch(2026, 12, 20, 6, 0)
    assert "VIDP" in (obs.source or "")
    assert "Open-Meteo" in (obs.source or "")

    assert len(requests) == 1
    request = requests[0]
    assert request.url.host == "api.open-meteo.com"
    assert request.url.path == "/v1/forecast"
    assert float(request.url.params["latitude"]) == pytest.approx(28.5562)
    assert float(request.url.params["longitude"]) == pytest.approx(77.1)
    assert request.url.params["forecast_days"] == "1"
    assert request.url.params["timezone"] == "Asia/Kolkata"
    assert "visibility" in request.url.params["hourly"]
    assert "dew_point_2m" in request.url.params["hourly"]
    assert "Authorization" not in request.headers


def test_fetch_fog_observation_picks_hour_after_midday_and_airport_code():
    requests = []
    hourly = _hourly_payload(visibility=7000.0)
    hourly["hourly"]["visibility"][13] = 1200.0
    now = parse_ist_iso("2026-12-20T12:40:00+05:30")
    obs = weather.fetch_fog_observation("VILK", now, transport=_transport(requests, payload=hourly))
    assert obs is not None
    assert obs.airport == "VILK"
    assert obs.visibility_m == 1200.0
    assert obs.observed_at == ist_to_epoch(2026, 12, 20, 13, 0)


def test_fetch_fog_observation_resolves_all_mapped_stations():
    assert weather.resolve_airport("NDLS") == "VIDP"
    assert weather.resolve_airport("LKO") == "VILK"
    assert weather.resolve_airport("PNBE") == "VEPT"
    assert weather.resolve_airport("ASR") == "VIAR"
    assert weather.resolve_airport("VIDP") == "VIDP"
    assert weather.resolve_airport("HWH") is None
    assert weather.resolve_airport("") is None
    assert weather.resolve_airport(None) is None


def test_unmapped_station_returns_none_without_network():
    requests = []
    obs = weather.fetch_fog_observation(
        "HWH", 1_800_000_000.0, transport=_transport(requests, payload=_hourly_payload())
    )
    assert obs is None
    assert requests == []


@pytest.mark.parametrize(
    "kwargs",
    [
        {"status": 500, "payload": None},
        {"exc": httpx.ReadTimeout("slow")},
        {"exc": httpx.ConnectError("down")},
        {"raw": b"not json"},
        {"payload": {"hourly": None}},
        {"payload": {"hourly": {"time": ["2026-12-20T06:00"], "visibility": [None],
                                "temperature_2m": [7.0], "dew_point_2m": [6.5]}}},
    ],
)
def test_fetch_fog_observation_failures_degrade_to_none(kwargs):
    requests = []
    obs = weather.fetch_fog_observation(
        "NDLS",
        parse_ist_iso("2026-12-20T06:20:00+05:30"),
        transport=_transport(requests, **kwargs),
    )
    assert obs is None


def test_parse_open_meteo_handles_empty_or_malformed_payloads():
    assert weather.parse_open_meteo(None, airport="VIDP", now=0.0) is None
    assert weather.parse_open_meteo({}, airport="VIDP", now=0.0) is None
    bad = {"hourly": {"time": ["garbage"], "visibility": [1], "temperature_2m": [1],
                      "dew_point_2m": [1]}}
    assert weather.parse_open_meteo(bad, airport="VIDP", now=0.0) is None

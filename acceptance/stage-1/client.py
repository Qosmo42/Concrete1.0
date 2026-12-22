import itertools
import json
import time
from dataclasses import dataclass
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import ProxyHandler, Request, build_opener


TOKENS = {
    "feed": "acceptance-feed-initial",
    "scanner": "acceptance-scanner-initial",
    "ops": "acceptance-ops-initial",
    "red": "acceptance-red-initial",
    "blue": "acceptance-blue-initial",
}
AUTO_KEY = object()


def equal(actual, expected, label):
    # Preserve JSON type distinctions (Python otherwise compares True and 1 equally).
    if json.dumps(actual, sort_keys=True) != json.dumps(expected, sort_keys=True):
        raise AssertionError(f"{label}. Expected {str(expected)[:280]}, got {str(actual)[:280]}")


def require(condition, label):
    if not condition:
        raise AssertionError(label)


def item(package, version):
    return {"package": package, "version": version}


def deployment(deployment_id, team_id="red", criticality=2, windows=(0, 1, 2, 3, 4, 5, 6)):
    return dict(deployment_id=deployment_id, team_id=team_id, criticality=criticality, windows=list(windows))


def fixture(deployments=None):
    if deployments is None:
        deployments = [deployment("Edge:West", windows=(0, 3)), deployment("edge.East", "blue", 5)]
    return {
        "teams": [{"team_id": name, "token": TOKENS[name]} for name in ("red", "blue")],
        "deployments": deployments,
        **{f"{caller}_token": TOKENS[caller] for caller in ("feed", "scanner", "ops")},
    }


def advisory(advisory_id, package, severity, day, ranges=None, likelihood=313):
    if ranges is None:
        ranges = [{"introduced": None, "fixed": "2.0.0"}]
    return dict(advisory_id=advisory_id, package=package, severity=severity,
                day=day, likelihood=likelihood, ranges=ranges)


def advisory_record(body, exploited_day=None):
    return {**{key: value for key, value in body.items() if key != "day"},
            "published_day": body["day"], "exploited_day": exploited_day}


@dataclass(frozen=True)
class Response:
    status: int
    body: object
    duration: float

    @property
    def result(self):
        return self.status, self.body


class Client:
    def __init__(self, url, timed=False):
        self.url = url.rstrip("/")
        self.timed = timed
        self.keys = itertools.count()
        self.requests = 0
        self.metrics_lock = Lock()
        self.max_standard = 0.0
        self.max_transfer = 0.0

    def request(self, method, path, *, caller=None, token=None, body=None, raw=None,
                query=None, key=AUTO_KEY, timing=True):
        headers = {}
        if caller is not None:
            headers["Authorization"] = "Bearer " + TOKENS[caller]
        if token is not None:
            headers["Authorization"] = "Bearer " + token
        if method == "POST" and not path.startswith("/_test/"):
            if key is AUTO_KEY:
                key = f"probe-{next(self.keys)}"
            if key is not None:
                headers["Idempotency-Key"] = key
        if body is not None or raw is not None:
            headers["Content-Type"] = "application/json"
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        url = self.url + path
        if query:
            url += "?" + urlencode(query)
        request = Request(url, data=data, headers=headers, method=method)
        transfer = method == "POST" and path in ("/_test/reset", "/_test/import")
        deadline = 10 if transfer else 1
        with self.metrics_lock:
            self.requests += 1
        started = time.monotonic()
        try:
            try:
                stream = build_opener(ProxyHandler({})).open(request, timeout=deadline if self.timed else 10)
            except HTTPError as error:
                stream = error
            with stream:
                status = stream.code
                data = stream.read()
        except (OSError, URLError) as error:
            raise AssertionError(f"{method} {path} transport failed ({type(error).__name__})") from error
        elapsed = time.monotonic() - started
        if self.timed and timing:
            field = "max_transfer" if transfer else "max_standard"
            with self.metrics_lock:
                setattr(self, field, max(getattr(self, field), elapsed))
            require(elapsed <= deadline, f"{method} {path} took {elapsed:.3f}s (limit {deadline}s)")
        if not data:
            payload = None
        else:
            try:
                payload = json.loads(data)
            except (ValueError, UnicodeError) as error:
                if path != "/health":
                    raise AssertionError(f"{method} {path} returned non-JSON data") from error
                payload = data
        return Response(status, payload, elapsed)

    def expect(self, method, path, *, status=200, expected=None, code=None, **kwargs):
        response = self.request(method, path, **kwargs)
        label = f"{method} {path}"
        equal(response.status, status, f"{label} status")
        if code is not None:
            require(isinstance(response.body, dict), f"{label} must return a JSON object")
            equal(list(response.body), ["error"], f"{label} error envelope")
            error = response.body["error"]
            require(isinstance(error, dict), f"{label} error must be an object")
            equal(sorted(error), ["code", "message"], f"{label} error fields")
            equal(error["code"], code, f"{label} error code")
            require(isinstance(error["message"], str) and error["message"], f"{label} error message")
        elif expected is not None:
            equal(response.body, expected, f"{label} body")
        if status == 204:
            equal(response.body, None, f"{label} 204 body")
        return response

    def invalid(self, method, path, **kwargs):
        return self.expect(method, path, status=422, code="validation_failed", **kwargs)

    def reset(self, deployments=None):
        self.expect("POST", "/_test/reset", body=fixture(deployments), status=204)

    def release(self, package, version, day=0, **kwargs):
        body = {**item(package, version), "day": day}
        return self.expect("POST", "/releases", caller="feed", body=body,
                           expected={"release": body}, status=201, **kwargs)

    def publish(self, body, **kwargs):
        return self.expect("POST", "/advisories", caller="feed", body=body,
                           expected={"advisory": advisory_record(body)}, status=201, **kwargs)

    def scan(self, deployment_id, day, packages, **kwargs):
        return self.expect("POST", f"/deployments/{deployment_id}/scans", caller="scanner",
                           body=dict(day=day, packages=packages), **kwargs)

    def exposures(self, *, caller="ops", **query):
        return self.expect("GET", "/exposures", caller=caller, query=query).body

    def summary(self, day, count=0, overdue=0, exploited=0, risk=0):
        self.expect("GET", "/summary", caller="ops", expected={
            "day": day, "open_exposures": count, "overdue": overdue,
            "exploited_open": exploited, "risk": risk,
        })


def await_healthy(client, timeout=60, started=None):
    if started is None:
        started = time.monotonic()
    while time.monotonic() - started < timeout:
        try:
            response = client.request("GET", "/health", timing=False)
        except AssertionError:
            time.sleep(0.1)
            continue
        if response.status == 200 and time.monotonic() - started <= timeout:
            return time.monotonic() - started
        time.sleep(0.1)
    raise AssertionError(f"service did not respond healthy within {timeout}s")

"""Stage 1 domain operations on the fleet state owned by the request layer."""

import re
from functools import lru_cache


_ID = re.compile(r"[A-Za-z0-9_.:-]{1,64}")
_PACKAGE = re.compile(r"[a-z0-9][a-z0-9-]{0,63}")
_COMPONENT = r"(?:0|[1-9][0-9]{0,8})"
_VERSION = re.compile(rf"{_COMPONENT}\.{_COMPONENT}\.{_COMPONENT}")
_LIMIT = re.compile(r"0*([1-9][0-9]{0,2})")


class Error(Exception):
    def __init__(self, status, code):
        super().__init__(code)
        self.status = status
        self.code = code


def _require(condition):
    if not condition:
        raise Error(422, "validation_failed")


def _fields(value, required, optional=()):
    _require(isinstance(value, dict))
    _require(required <= value.keys() <= required.union(optional))


def _integer(value, minimum, maximum=None):
    return type(value) is int and value >= minimum and (maximum is None or value <= maximum)


def _matches(pattern, value):
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def _validate_package_version(record):
    _require(_matches(_PACKAGE, record["package"]))
    _require(_matches(_VERSION, record["version"]))


def _validate_advisory(body):
    _fields(body, {"day", "advisory_id", "package", "ranges", "severity", "likelihood"})
    _require(_matches(_ID, body["advisory_id"]))
    _require(_matches(_PACKAGE, body["package"]))
    _require(_integer(body["severity"], 0, 100))
    _require(_integer(body["likelihood"], 0, 1000))
    ranges = body["ranges"]
    _require(isinstance(ranges, list) and 1 <= len(ranges) <= 10)
    for interval in ranges:
        _fields(interval, {"introduced", "fixed"})
        introduced, fixed = interval["introduced"], interval["fixed"]
        _require(introduced is None or _matches(_VERSION, introduced))
        _require(fixed is None or _matches(_VERSION, fixed))
        if introduced is not None and fixed is not None:
            _require(version_key(introduced) < version_key(fixed))


def _validate_scan(body):
    _fields(body, {"day", "packages"})
    packages = body["packages"]
    _require(isinstance(packages, list))
    names = set()
    for entry in packages:
        _fields(entry, {"package", "version"})
        _validate_package_version(entry)
        _require(entry["package"] not in names)
        names.add(entry["package"])


def _validate_change(body):
    _fields(body, {"day"}, {"criticality", "windows"})
    _require(len(body) > 1)
    if "criticality" in body:
        _require(_integer(body["criticality"], 1, 5))
    if "windows" in body:
        windows = body["windows"]
        _require(isinstance(windows, list) and 1 <= len(windows) <= 7)
        _require(all(_integer(window, 0, 6) for window in windows))
        _require(len(set(windows)) == len(windows))


def _page_parameters(query):
    match = _LIMIT.fullmatch(query.get("limit", "100"))
    _require(match is not None)
    limit = int(match[1])
    _require(limit <= 500)
    cursor = None
    if "after" in query:
        deployment_id, sep, advisory_id = query["after"].partition("/")
        _require(sep and _matches(_ID, deployment_id) and _matches(_ID, advisory_id))
        cursor = deployment_id, advisory_id
    return limit, cursor


def validate(method, path, body, query):
    """Check request fields before replay or any domain state lookup."""
    if method == "GET":
        if path == "/exposures":
            _page_parameters(query)
        return

    _require(isinstance(body, dict) and _integer(body.get("day"), 0))
    if path == "/releases":
        _fields(body, {"package", "version", "day"})
        _validate_package_version(body)
    elif path == "/advisories":
        _validate_advisory(body)
    elif path.endswith("/exploited"):
        _fields(body, {"day"})
    elif path.endswith("/scans"):
        _validate_scan(body)
    elif path.endswith("/changes"):
        _validate_change(body)
    else:
        raise Error(404, "not_found")


@lru_cache(maxsize=4096)
def version_key(version):
    """Compare validated versions by their numeric components."""
    return tuple(map(int, version.split(".")))


def is_affected(version, ranges):
    current = version_key(version)
    for interval in ranges:
        introduced, fixed = interval["introduced"], interval["fixed"]
        if ((introduced is None or version_key(introduced) <= current)
                and (fixed is None or current < version_key(fixed))):
            return True
    return False


def fix_by_day(opened_day, severity):
    if severity >= 90:
        return opened_day + 7
    if severity >= 70:
        return opened_day + 30
    if severity >= 40:
        return opened_day + 90
    return opened_day + 180


def _deployment(state, deployment_id, team_id):
    deployment = state.get("deployments", {}).get(deployment_id)
    if deployment is None or (team_id is not None and deployment["team_id"] != team_id):
        raise Error(404, "not_found")
    return deployment


def _advisory(state, advisory_id):
    advisory = state.get("advisories", {}).get(advisory_id)
    if advisory is None:
        raise Error(404, "not_found")
    return advisory


def _release(state, body):
    package, version = body["package"], body["version"]
    if version in state.get("releases", {}).get(package, {}):
        raise Error(409, "already_released")
    state.setdefault("releases", {}).setdefault(package, {})[version] = body["day"]
    return 201, {"release": body.copy()}


def _publish_advisory(state, body):
    advisory_id, package, day = body["advisory_id"], body["package"], body["day"]
    if advisory_id in state.get("advisories", {}):
        raise Error(409, "already_exists")

    ranges = [interval.copy() for interval in body["ranges"]]
    advisory = {
        "advisory_id": advisory_id, "package": package, "ranges": ranges,
        "severity": body["severity"], "likelihood": body["likelihood"],
        "published_day": day, "exploited_day": None,
    }
    state.setdefault("advisories", {})[advisory_id] = advisory
    exposures = state.setdefault("exposures", {})
    for deployment_id, deployment in state.get("deployments", {}).items():
        for installed in deployment.get("packages", []):
            if installed["package"] == package:
                if is_affected(installed["version"], ranges):
                    exposures[deployment_id] = {**exposures.get(deployment_id, {}), advisory_id: day}
                break
    return 201, {"advisory": advisory}


def _flag_exploited(state, advisory_id, day):
    advisory = _advisory(state, advisory_id)
    if advisory["exploited_day"] is not None:
        raise Error(409, "already_exploited")
    updated = {**advisory, "exploited_day": day}
    state["advisories"][advisory_id] = updated
    return 200, {"advisory": updated}


def _scan(state, deployment, body):
    versions = {entry["package"]: entry["version"] for entry in body["packages"]}
    releases = state.get("releases", {})
    for package, version in versions.items():
        if version not in releases.get(package, {}):
            raise Error(409, "unknown_release")

    deployment_id, day = deployment["deployment_id"], body["day"]
    exposures = state.get("exposures", {})
    previous = exposures.get(deployment_id, {})
    current = {}
    for advisory_id, advisory in state.get("advisories", {}).items():
        version = versions.get(advisory["package"])
        if version is not None and is_affected(version, advisory["ranges"]):
            current[advisory_id] = previous.get(advisory_id, day)

    updated = {
        **deployment,
        "packages": [{"package": package, "version": versions[package]} for package in sorted(versions)],
        "last_scan_day": day,
    }
    state["deployments"][deployment_id] = updated
    if current:
        state.setdefault("exposures", {})[deployment_id] = current
    else:
        exposures.pop(deployment_id, None)
    return 200, {"deployment": updated}


def _change(state, deployment, body):
    updated = deployment.copy()
    if "criticality" in body:
        updated["criticality"] = body["criticality"]
    if "windows" in body:
        updated["windows"] = body["windows"].copy()
    state["deployments"][deployment["deployment_id"]] = updated
    return 200, {"deployment": updated}


def _exposure_page(state, query, team_id):
    limit, after = _page_parameters(query)
    exposures = state.get("exposures", {})
    deployments = state.get("deployments", {})
    advisories = state.get("advisories", {})
    day = state.get("day", 0)
    if "deployment_id" in query:
        deployment_id = query["deployment_id"]
        _deployment(state, deployment_id, team_id)
        deployment_ids = [deployment_id]
    else:
        deployment_ids = sorted(exposures)

    page = []
    for deployment_id in deployment_ids:
        if after is not None and deployment_id < after[0]:
            continue
        deployment = deployments[deployment_id]
        if team_id is not None and deployment["team_id"] != team_id:
            continue
        versions = {entry["package"]: entry["version"] for entry in deployment.get("packages", [])}
        opened = exposures.get(deployment_id, {})
        for advisory_id in sorted(opened):
            if after is not None and (deployment_id, advisory_id) <= after:
                continue
            if len(page) == limit:
                return {"exposures": page, "has_more": True}
            advisory = advisories[advisory_id]
            package = advisory["package"]
            opened_day = opened[advisory_id]
            fix_by = fix_by_day(opened_day, advisory["severity"])
            page.append({
                "deployment_id": deployment_id, "advisory_id": advisory_id,
                "package": package, "version": versions[package], "opened_day": opened_day,
                "fix_by": fix_by, "exploited": advisory["exploited_day"] is not None,
                "overdue": day > fix_by,
            })
    return {"exposures": page, "has_more": False}


def _summary(state):
    day = state.get("day", 0)
    deployments = state.get("deployments", {})
    advisory_weights = {}
    for advisory_id, advisory in state.get("advisories", {}).items():
        severity = advisory["severity"]
        exploited_day = advisory["exploited_day"]
        exploited = exploited_day is not None and exploited_day <= day
        advisory_weights[advisory_id] = (
            severity * (10 if exploited else 1), day - fix_by_day(0, severity), exploited,
        )

    open_exposures = overdue = exploited_open = risk = 0
    for deployment_id, opened in state.get("exposures", {}).items():
        open_exposures += len(opened)
        deployment_risk = 0
        for advisory_id, opened_day in opened.items():
            weight, timely_opening, exploited = advisory_weights[advisory_id]
            is_overdue = opened_day < timely_opening
            overdue += is_overdue
            exploited_open += exploited
            deployment_risk += weight * (5 if is_overdue else 1)
        risk += deployments[deployment_id]["criticality"] * deployment_risk
    return {
        "day": day, "open_exposures": open_exposures, "overdue": overdue,
        "exploited_open": exploited_open, "risk": risk,
    }


def execute(state, method, path, body, query, team_id):
    """Execute a validated request. The caller serializes writes and advances the day."""
    if method == "GET":
        if path == "/exposures":
            return 200, _exposure_page(state, query, team_id)
        if path == "/summary":
            return 200, _summary(state)
        if path.startswith("/deployments/"):
            record = _deployment(state, path.split("/")[2], team_id)
            return 200, {"deployment": {"packages": [], "last_scan_day": None, **record}}
        if path.startswith("/advisories/"):
            return 200, {"advisory": _advisory(state, path.split("/")[2])}
    elif method == "POST":
        if path == "/releases":
            return _release(state, body)
        if path == "/advisories":
            return _publish_advisory(state, body)
        if path.endswith("/exploited"):
            return _flag_exploited(state, path.split("/")[2], body["day"])
        if path.endswith("/scans"):
            return _scan(state, _deployment(state, path.split("/")[2], team_id), body)
        if path.endswith("/changes"):
            return _change(state, _deployment(state, path.split("/")[2], team_id), body)
    raise Error(404, "not_found")

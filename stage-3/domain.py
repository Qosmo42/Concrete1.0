"""Fleet domain operations and end-of-day reads."""

import re
from bisect import bisect_right
from operator import itemgetter

import versions


_ID = re.compile(r"[A-Za-z0-9_.:-]{1,64}")
_PACKAGE = re.compile(r"[a-z0-9][a-z0-9-]{0,63}")
_LIMIT = re.compile(r"0*([1-9][0-9]{0,2})")
_DAY = re.compile(r"[0-9]+")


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


def _package_identity(record):
    return record.get("ecosystem", "plain"), record["package"]


def _validate_ecosystem(ecosystem):
    _require(isinstance(ecosystem, str) and ecosystem in versions.ECOSYSTEMS)


def _validate_version(ecosystem, text):
    try:
        return versions.key(ecosystem, text)
    except ValueError:
        raise Error(422, "validation_failed") from None


def _validate_package_version(record):
    ecosystem, _ = _package_identity(record)
    _require(_matches(_PACKAGE, record["package"]))
    _validate_version(ecosystem, record["version"])


def _validate_range(ecosystem, interval):
    _fields(interval, {"introduced", "fixed"})
    introduced, fixed = interval["introduced"], interval["fixed"]
    lower = None if introduced is None else _validate_version(ecosystem, introduced)
    upper = None if fixed is None else _validate_version(ecosystem, fixed)
    if lower is not None and upper is not None:
        _require(lower < upper)


def _validate_release(body):
    _fields(body, {"package", "version", "day"}, {"ecosystem", "requires"})
    _validate_package_version(body)
    ecosystem, package = _package_identity(body)
    requirements = body.get("requires", [])
    _require(isinstance(requirements, list) and len(requirements) <= 10)
    seen = {package}
    for requirement in requirements:
        _fields(requirement, {"package", "range"})
        name = requirement["package"]
        _require(_matches(_PACKAGE, name) and name not in seen)
        _validate_range(ecosystem, requirement["range"])
        seen.add(name)


def _validate_advisory(body):
    _fields(body, {"day", "advisory_id", "package", "ranges", "severity", "likelihood"}, {"ecosystem"})
    _require(_matches(_ID, body["advisory_id"]))
    _require(_matches(_PACKAGE, body["package"]))
    ecosystem, _ = _package_identity(body)
    _validate_ecosystem(ecosystem)
    _require(_integer(body["severity"], 0, 100))
    _require(_integer(body["likelihood"], 0, 1000))
    ranges = body["ranges"]
    _require(isinstance(ranges, list) and 1 <= len(ranges) <= 10)
    for interval in ranges:
        _validate_range(ecosystem, interval)


def _validate_scan(body):
    _fields(body, {"day", "packages"})
    packages = body["packages"]
    _require(isinstance(packages, list))
    seen = set()
    for entry in packages:
        _fields(entry, {"package", "version"}, {"ecosystem"})
        _validate_package_version(entry)
        package = _package_identity(entry)
        _require(package not in seen)
        seen.add(package)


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
    if "ecosystem" in query:
        _validate_ecosystem(query["ecosystem"])
    return limit, cursor


def _as_of_parameter(query):
    text = query.get("as_of")
    if text is None:
        return None
    _require(_matches(_DAY, text))
    try:
        return int(text.lstrip("0") or "0")
    except ValueError:
        raise Error(422, "validation_failed") from None


def validate(method, path, body, query):
    """Check request fields before replay or any domain state lookup."""
    if method == "GET":
        if path == "/exposures":
            _page_parameters(query)
        if path in {"/exposures", "/summary"} or path.startswith("/deployments/"):
            _as_of_parameter(query)
        return

    _require(isinstance(body, dict) and _integer(body.get("day"), 0))
    if path == "/releases":
        _validate_release(body)
    elif path == "/yanks":
        _fields(body, {"package", "version", "day"}, {"ecosystem"})
        _validate_package_version(body)
    elif path == "/advisories":
        _validate_advisory(body)
    elif path == "/freezes":
        _fields(body, {"deployment_id", "from", "until", "day"})
        _require(_matches(_ID, body["deployment_id"]))
        _require(_integer(body["from"], body["day"]))
        _require(_integer(body["until"], body["from"]))
    elif path.endswith("/exploited"):
        _fields(body, {"day"})
    elif path.endswith("/scans"):
        _validate_scan(body)
    elif path.endswith("/changes"):
        _validate_change(body)
    else:
        raise Error(404, "not_found")


def is_affected(ecosystem, version, ranges):
    current = versions.key(ecosystem, version)
    for interval in ranges:
        introduced, fixed = interval["introduced"], interval["fixed"]
        if ((introduced is None or versions.key(ecosystem, introduced) <= current)
                and (fixed is None or current < versions.key(ecosystem, fixed))):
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


def initialize_history(state, floor=0):
    """Seed end-of-day reads from a reset or from the Stage 2 import boundary."""
    state["_history"] = {
        "floor": floor,
        "deployments": {
            deployment_id: [(floor, deployment)]
            for deployment_id, deployment in state.get("deployments", {}).items()
        },
        "exposures": {
            deployment_id: {advisory_id: [opened] for advisory_id, opened in exposures.items()}
            for deployment_id, exposures in state.get("exposures", {}).items()
        },
    }
    state.pop("_summary_cache", None)


def _record_deployment(state, deployment, day):
    history = state.get("_history")
    if history is None:
        return
    records = history["deployments"][deployment["deployment_id"]]
    if day == records[-1][0]:
        records[-1] = (day, deployment)
    else:
        records.append((day, deployment))


def _record_exposure(state, deployment_id, advisory_id, day, opened):
    history = state.get("_history")
    if history is None:
        return
    histories = history["exposures"].setdefault(deployment_id, {})
    changes = histories.setdefault(advisory_id, [])
    # Dates alternate between opening and closing. Keep only the day's final state.
    while changes and changes[-1] == day:
        changes.pop()
    was_open = len(changes) % 2 == 1
    if was_open != opened:
        changes.append(day)
    elif opened:
        # A close and reopen on this day changes the opening date.
        changes.extend((day, day))
    if not changes:
        del histories[advisory_id]


def _read_day(state, query):
    day = _as_of_parameter(query)
    current_day = state.get("day", 0)
    if day is None:
        return current_day
    _require(state.get("_history", {}).get("floor", 0) <= day <= current_day)
    return day


def _deployment_at(state, deployment, day):
    if day == state.get("day", 0):
        return deployment
    records = state["_history"]["deployments"][deployment["deployment_id"]]
    return records[bisect_right(records, day, key=itemgetter(0)) - 1][1]


def _exposures_at(state, day):
    if day == state.get("day", 0):
        return state.get("exposures", {})
    return state["_history"]["exposures"]


def _openings_at(exposures, day, historical):
    if not historical:
        yield from exposures.items()
        return
    for advisory_id, changes in exposures.items():
        index = bisect_right(changes, day)
        if index % 2:
            yield advisory_id, changes[index - 1]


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


def _released_spelling(releases, package, version):
    released = releases.get(package, {})
    if version in released:
        return version
    ecosystem, _ = package
    wanted = versions.key(ecosystem, version)
    for spelling in released:
        if versions.key(ecosystem, spelling) == wanted:
            return spelling
    return None


def _release(state, body):
    package, version = _package_identity(body), body["version"]
    if _released_spelling(state.get("releases", {}), package, version) is not None:
        raise Error(409, "already_released")
    requirements = [
        {"package": requirement["package"], "range": requirement["range"].copy()}
        for requirement in body.get("requires", [])
    ]
    state.setdefault("releases", {}).setdefault(package, {})[version] = body["day"]
    if requirements:
        state.setdefault("requires", {})[(*package, version)] = requirements
    return 201, {"release": {**body, "ecosystem": package[0], "requires": requirements}}


def _yank(state, body):
    package = _package_identity(body)
    released = _released_spelling(state.get("releases", {}), package, body["version"])
    if released is None:
        raise Error(409, "unknown_release")
    release = (*package, released)
    if release in state.get("yanked", ()):
        raise Error(409, "already_yanked")
    state.setdefault("yanked", set()).add(release)
    return 200, {"yank": {**body, "ecosystem": package[0], "version": released}}


def _freeze(state, body, team_id):
    deployment_id = body["deployment_id"]
    _deployment(state, deployment_id, team_id)
    state.setdefault("freezes", {}).setdefault(deployment_id, []).append((body["from"], body["until"]))
    return 201, {"freeze": body.copy()}


def _publish_advisory(state, body):
    advisory_id, day = body["advisory_id"], body["day"]
    if advisory_id in state.get("advisories", {}):
        raise Error(409, "already_exists")

    ecosystem, package = _package_identity(body)
    ranges = [interval.copy() for interval in body["ranges"]]
    advisory = {
        "advisory_id": advisory_id, "ecosystem": ecosystem, "package": package, "ranges": ranges,
        "severity": body["severity"], "likelihood": body["likelihood"],
        "published_day": day, "exploited_day": None,
    }
    state.setdefault("advisories", {})[advisory_id] = advisory
    exposures = state.setdefault("exposures", {})
    for deployment_id, deployment in state.get("deployments", {}).items():
        for installed in deployment.get("packages", []):
            if _package_identity(installed) == (ecosystem, package):
                if is_affected(ecosystem, installed["version"], ranges):
                    exposures.setdefault(deployment_id, {})[advisory_id] = day
                    _record_exposure(state, deployment_id, advisory_id, day, opened=True)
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
    installed = {_package_identity(entry): entry["version"] for entry in body["packages"]}
    releases = state.get("releases", {})
    for package, version in installed.items():
        if _released_spelling(releases, package, version) is None:
            raise Error(409, "unknown_release")

    deployment_id, day = deployment["deployment_id"], body["day"]
    exposures = state.get("exposures", {})
    previous = exposures.get(deployment_id, {})
    current = {}
    for advisory_id, advisory in state.get("advisories", {}).items():
        package = _package_identity(advisory)
        version = installed.get(package)
        if version is not None and is_affected(package[0], version, advisory["ranges"]):
            current[advisory_id] = previous.get(advisory_id, day)

    updated = {
        **deployment,
        "packages": [
            {"ecosystem": ecosystem, "package": package, "version": installed[ecosystem, package]}
            for ecosystem, package in sorted(installed)
        ],
        "last_scan_day": day,
    }
    state["deployments"][deployment_id] = updated
    _record_deployment(state, updated, day)
    if "_history" in state:
        for advisory_id in previous.keys() - current.keys():
            _record_exposure(state, deployment_id, advisory_id, day, opened=False)
        for advisory_id in current.keys() - previous.keys():
            _record_exposure(state, deployment_id, advisory_id, day, opened=True)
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
    _record_deployment(state, updated, body["day"])
    return 200, {"deployment": updated}


def _top_level_paths(state, installed):
    requirements = state.get("requires", {})
    paths = {package: [] for package in installed}
    if not requirements:
        return {package: [package[1]] for package in installed}

    edges = {}
    top_level = set(installed)
    releases = state.get("releases", {})
    for package, version in installed.items():
        spelling = _released_spelling(releases, package, version)
        targets = [
            (package[0], requirement["package"])
            for requirement in requirements.get((*package, spelling), ())
            if (package[0], requirement["package"]) in installed
        ]
        edges[package] = targets
        top_level.difference_update(targets)

    # Each root traverses all its running dependencies once, even through cycles.
    for root in sorted(top_level):
        pending = [root]
        reached = {root}
        while pending:
            package = pending.pop()
            paths[package].append(root[1])
            for target in edges[package]:
                if target not in reached:
                    reached.add(target)
                    pending.append(target)
    return paths


def _exposure_page(state, query, team_id, day):
    limit, after = _page_parameters(query)
    ecosystem_filter = query.get("ecosystem")
    exposures = _exposures_at(state, day)
    deployments = state.get("deployments", {})
    advisories = state.get("advisories", {})
    historical = day != state.get("day", 0)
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
        opened = exposures.get(deployment_id, {})
        if historical:
            opened = dict(_openings_at(opened, day, historical))
        if not opened:
            continue
        deployment = _deployment_at(state, deployment, day)
        installed = {_package_identity(entry): entry["version"] for entry in deployment.get("packages", [])}
        via = None
        for advisory_id in sorted(opened):
            if after is not None and (deployment_id, advisory_id) <= after:
                continue
            advisory = advisories[advisory_id]
            ecosystem, package = _package_identity(advisory)
            if ecosystem_filter is not None and ecosystem != ecosystem_filter:
                continue
            if len(page) == limit:
                return {"exposures": page, "has_more": True}
            if via is None:
                via = _top_level_paths(state, installed)
            opened_day = opened[advisory_id]
            fix_by = fix_by_day(opened_day, advisory["severity"])
            exploited_day = advisory["exploited_day"]
            page.append({
                "deployment_id": deployment_id, "advisory_id": advisory_id,
                "ecosystem": ecosystem, "package": package, "version": installed[ecosystem, package],
                "via": via[ecosystem, package], "opened_day": opened_day,
                "fix_by": fix_by, "exploited": exploited_day is not None and exploited_day <= day,
                "overdue": day > fix_by,
            })
    return {"exposures": page, "has_more": False}


def _summary(state, day):
    # The request lock covers this derived cache. The journal saves only events.
    cache = state.setdefault("_summary_cache", {})
    if day in cache:
        return cache[day].copy()
    deployments = state.get("deployments", {})
    historical = day != state.get("day", 0)
    advisory_weights = {}
    for advisory_id, advisory in state.get("advisories", {}).items():
        severity = advisory["severity"]
        exploited_day = advisory["exploited_day"]
        exploited = exploited_day is not None and exploited_day <= day
        advisory_weights[advisory_id] = (
            severity * (10 if exploited else 1), day - fix_by_day(0, severity), exploited,
        )

    open_exposures = overdue = exploited_open = risk = 0
    for deployment_id, opened in _exposures_at(state, day).items():
        deployment_risk = 0
        for advisory_id, opened_day in _openings_at(opened, day, historical):
            open_exposures += 1
            weight, timely_opening, exploited = advisory_weights[advisory_id]
            is_overdue = opened_day < timely_opening
            overdue += is_overdue
            exploited_open += exploited
            deployment_risk += weight * (5 if is_overdue else 1)
        deployment = _deployment_at(state, deployments[deployment_id], day)
        risk += deployment["criticality"] * deployment_risk
    summary = {
        "day": day, "open_exposures": open_exposures, "overdue": overdue,
        "exploited_open": exploited_open, "risk": risk,
    }
    if len(cache) >= 256:
        del cache[next(iter(cache))]
    cache[day] = summary
    return summary.copy()


def _write(state, path, body, team_id):
    if path == "/releases":
        return _release(state, body)
    if path == "/advisories":
        return _publish_advisory(state, body)
    if path == "/yanks":
        return _yank(state, body)
    if path == "/freezes":
        return _freeze(state, body, team_id)
    if path.endswith("/exploited"):
        return _flag_exploited(state, path.split("/")[2], body["day"])
    if path.endswith("/scans"):
        return _scan(state, _deployment(state, path.split("/")[2], team_id), body)
    if path.endswith("/changes"):
        return _change(state, _deployment(state, path.split("/")[2], team_id), body)
    raise Error(404, "not_found")


def execute(state, method, path, body, query, team_id):
    """Execute a validated request. The caller serializes writes and advances the day."""
    if method == "GET":
        if path == "/exposures":
            return 200, _exposure_page(state, query, team_id, _read_day(state, query))
        if path == "/summary":
            return 200, _summary(state, _read_day(state, query))
        if path.startswith("/deployments/"):
            record = _deployment(state, path.split("/")[2], team_id)
            record = _deployment_at(state, record, _read_day(state, query))
            return 200, {"deployment": {"packages": [], "last_scan_day": None, **record}}
        if path.startswith("/advisories/"):
            return 200, {"advisory": _advisory(state, path.split("/")[2])}
    elif method == "POST":
        response = _write(state, path, body, team_id)
        cache = state.get("_summary_cache")
        if cache is not None:
            cache.pop(body["day"], None)
        return response
    raise Error(404, "not_found")

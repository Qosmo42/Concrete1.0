"""Fleet domain operations and end-of-day reads."""

import re
from bisect import bisect_left, bisect_right, insort_right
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
    _validate_ranges(ecosystem, body["ranges"])


def _validate_ranges(ecosystem, ranges):
    _require(isinstance(ranges, list) and 1 <= len(ranges) <= 10)
    for interval in ranges:
        _validate_range(ecosystem, interval)


def validate_amendment(body, ecosystem):
    """Check amendment version bounds in the target advisory's ecosystem."""
    if "ranges" in body:
        _validate_ranges(ecosystem, body["ranges"])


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


def _day_parameter(query, name):
    text = query.get(name)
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
            _day_parameter(query, "as_of")
        if path in {"/exposures", "/summary"} and "known" in query:
            _require("as_of" in query)
            _day_parameter(query, "known")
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
    elif path == "/acceptances":
        _fields(body, {"day", "deployment_id", "advisory_id", "until"})
        _require(_matches(_ID, body["deployment_id"]) and _matches(_ID, body["advisory_id"]))
        _require(_integer(body["until"], body["day"]))
    elif path.endswith("/amendments"):
        _fields(body, {"day"}, {"ranges", "severity"})
        _require(len(body) > 1)
        if "severity" in body:
            _require(_integer(body["severity"], 0, 100))
        if "ranges" in body:
            ranges = body["ranges"]
            _require(isinstance(ranges, list) and 1 <= len(ranges) <= 10)
            for interval in ranges:
                _fields(interval, {"introduced", "fixed"})
                _require(all(value is None or isinstance(value, str) for value in interval.values()))
    elif path.endswith("/withdrawal"):
        _fields(body, {"day"})
    elif path.endswith("/exploited"):
        _fields(body, {"day"}, {"since"})
        _require(_integer(body.get("since", body["day"]), 0, body["day"]))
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


def _configuration(deployment):
    return {
        field: deployment[field]
        for field in ("deployment_id", "team_id", "criticality", "windows")
    }


def initialize_history(state, floor=0):
    """Initialize a replay from reset, or mark a boundary after replay."""
    if "_history" in state:
        set_history_cutoffs(state, as_of_floor=floor)
        return

    state["_history"] = {
        "as_of_floor": floor,
        "known_floor": floor,
        "order": 0,
        "deployments": {
            deployment_id: [(floor, _configuration(deployment))]
            for deployment_id, deployment in state.get("deployments", {}).items()
        },
        "scans": {},
        "advisories": {},
        "flags": {},
        "exposures": {},
    }
    state.pop("_summary_cache", None)


def set_history_cutoffs(state, *, as_of_floor=None, known_floor=None):
    """Set migration floors while retaining the effective and observed event histories."""
    history = state["_history"]
    if as_of_floor is not None:
        history["as_of_floor"] = as_of_floor
    if known_floor is not None:
        history["known_floor"] = known_floor


def _next_order(history):
    history["order"] += 1
    return history["order"]


def _record_deployment(state, deployment, day):
    records = state["_history"]["deployments"][deployment["deployment_id"]]
    entry = day, _configuration(deployment)
    if day == records[-1][0]:
        records[-1] = entry
    else:
        records.append(entry)


def _record_exposure(histories, advisory_id, day, opened):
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


def _read_days(state, query):
    day = _day_parameter(query, "as_of")
    known = _day_parameter(query, "known")
    current_day = state.get("day", 0)
    if day is None:
        _require(known is None)
        return current_day, None
    history = state["_history"]
    _require(history["as_of_floor"] <= day <= current_day)
    if known is not None:
        _require(max(day, history["known_floor"]) <= known <= current_day)
    return day, known


def _visible_scan(scans, day, known):
    index = bisect_right(scans, day, key=itemgetter(0))
    while index:
        index -= 1
        if known is None or scans[index][2] <= known:
            return scans[index]
    return None


def _packages(installed):
    return [
        {"ecosystem": ecosystem, "package": package, "version": installed[ecosystem, package]}
        for ecosystem, package in sorted(installed)
    ]


def _configuration_at(state, deployment, day):
    if day == state.get("day", 0):
        return deployment
    records = state["_history"]["deployments"][deployment["deployment_id"]]
    return records[bisect_right(records, day, key=itemgetter(0)) - 1][1]


def _deployment_at(state, deployment, day, known=None):
    if day == state.get("day", 0):
        return deployment
    deployment_id = deployment["deployment_id"]
    history = state["_history"]
    record = _configuration_at(state, deployment, day)
    scan = _visible_scan(history["scans"].get(deployment_id, ()), day, known)
    if scan is None:
        return {**record, "packages": [], "last_scan_day": None}
    return {**record, "packages": _packages(scan[3]), "last_scan_day": scan[0]}


def _openings_at(exposures, day):
    for advisory_id, changes in exposures.items():
        index = bisect_right(changes, day)
        if index % 2:
            yield advisory_id, changes[index - 1]


def _advisory_at(state, advisory_id, day):
    if day == state.get("day", 0):
        return state["advisories"][advisory_id]
    records = state["_history"]["advisories"][advisory_id]
    index = bisect_right(records, day, key=itemgetter(0))
    return records[index - 1][2] if index else None


def _is_exploited(state, advisory_id, day, known):
    since = state["advisories"][advisory_id]["exploited_day"]
    if since is None or since > day:
        return False
    return known is None or state["_history"]["flags"][advisory_id] <= known


def _covered(advisory, version):
    return (version is not None and advisory["withdrawn_day"] is None
            and is_affected(advisory["ecosystem"], version, advisory["ranges"]))


def _reproject(state, deployment_id, start, end, known=None):
    """Replay only affected effective days, seeded from the corrected preceding day."""
    history = state["_history"]
    timelines = {}
    for advisory_id, changes in history["exposures"].get(deployment_id, {}).items():
        earlier = bisect_left(changes, start)
        if earlier:
            timelines[advisory_id] = changes[:earlier]
    open_ids = {advisory_id for advisory_id, changes in timelines.items() if len(changes) % 2}

    scans = history["scans"].get(deployment_id, ())
    prior_scan = _visible_scan(scans, start - 1, known)
    installed = {} if prior_scan is None else prior_scan[3]
    packages = set(installed)
    events = []
    scan_start = bisect_left(scans, start, key=itemgetter(0))
    for day, order, observed, snapshot in scans[scan_start:]:
        if day > end:
            break
        if known is None or observed <= known:
            packages.update(snapshot)
            events.append((day, order, None, snapshot))

    active = {}
    for advisory_id, advisory in state.get("advisories", {}).items():
        package = _package_identity(advisory)
        if package not in packages:
            continue
        revisions = history["advisories"][advisory_id]
        index = bisect_left(revisions, start, key=itemgetter(0))
        if index:
            active.setdefault(package, {})[advisory_id] = revisions[index - 1][2]
        for day, order, revision in revisions[index:]:
            if day > end:
                break
            events.append((day, order, advisory_id, revision))

    def update(advisory_id, advisory, version, day):
        covered = _covered(advisory, version)
        if covered != (advisory_id in open_ids):
            _record_exposure(timelines, advisory_id, day, opened=covered)
            if covered:
                open_ids.add(advisory_id)
            else:
                open_ids.remove(advisory_id)

    # Scan days can go backwards at acceptance. Ties retain acceptance order.
    for day, _, advisory_id, record in sorted(events):
        if advisory_id is None:
            for package in installed.keys() | record.keys():
                version = record.get(package)
                if version != installed.get(package):
                    for active_id, advisory in active.get(package, {}).items():
                        update(active_id, advisory, version, day)
            installed = record
        else:
            package = _package_identity(record)
            active.setdefault(package, {})[advisory_id] = record
            update(advisory_id, record, installed.get(package), day)
    return timelines


def _deployment_openings(state, deployment_id, day, known):
    if day == state.get("day", 0):
        return state.get("exposures", {}).get(deployment_id, {})
    history = state["_history"]
    timelines = history["exposures"].get(deployment_id, {})
    if known is not None:
        for effective, _, observed, _ in history["scans"].get(deployment_id, ()):
            if effective > day:
                break
            if observed > known:
                timelines = _reproject(state, deployment_id, effective, day, known)
                break
    return dict(_openings_at(timelines, day))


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


def accepted_until(state, deployment_id, advisory_id, day):
    """Return the longest acceptance covering day, with inclusive endpoints."""
    periods = state.get("acceptances", {}).get((deployment_id, advisory_id), ())
    return max((until for start, until in periods if start <= day <= until), default=None)


def _accept(state, body, team_id):
    deployment_id, advisory_id = body["deployment_id"], body["advisory_id"]
    _deployment(state, deployment_id, team_id)
    if advisory_id not in state.get("exposures", {}).get(deployment_id, {}):
        raise Error(409, "not_exposed")
    start, until = body["day"], body["until"]
    state.setdefault("acceptances", {}).setdefault((deployment_id, advisory_id), []).append((start, until))
    return 201, {"acceptance": {
        "deployment_id": deployment_id, "advisory_id": advisory_id, "from": start, "until": until,
    }}


def _put_advisory(state, advisory, day):
    advisory_id = advisory["advisory_id"]
    history = state["_history"]
    history["advisories"].setdefault(advisory_id, []).append((day, _next_order(history), advisory))
    state.setdefault("advisories", {})[advisory_id] = advisory

    package = _package_identity(advisory)
    exposures = state.setdefault("exposures", {})
    for deployment_id, deployment in state.get("deployments", {}).items():
        version = next((entry["version"] for entry in deployment.get("packages", [])
                        if _package_identity(entry) == package), None)
        opened = exposures.get(deployment_id, {})
        covered = _covered(advisory, version)
        if covered == (advisory_id in opened):
            continue
        current = opened.copy()
        if covered:
            current[advisory_id] = day
        else:
            del current[advisory_id]
        _set_openings(exposures, deployment_id, current)
        timeline = history["exposures"].setdefault(deployment_id, {})
        _record_exposure(timeline, advisory_id, day, opened=covered)


def _publish_advisory(state, body):
    advisory_id, day = body["advisory_id"], body["day"]
    if advisory_id in state.get("advisories", {}):
        raise Error(409, "already_exists")
    ecosystem, package = _package_identity(body)
    advisory = {
        "advisory_id": advisory_id, "ecosystem": ecosystem, "package": package,
        "ranges": [interval.copy() for interval in body["ranges"]],
        "severity": body["severity"], "likelihood": body["likelihood"],
        "published_day": day, "exploited_day": None, "amended_day": None, "withdrawn_day": None,
    }
    _put_advisory(state, advisory, day)
    return 201, {"advisory": advisory}


def _revise_advisory(state, advisory_id, body, action):
    advisory = _advisory(state, advisory_id)
    if action == "amendments":
        validate_amendment(body, advisory["ecosystem"])
    if advisory["withdrawn_day"] is not None:
        raise Error(409, "withdrawn")

    day = body["day"]
    if action == "exploited":
        since = body.get("since", day)
        if since < advisory["published_day"]:
            raise Error(409, "before_publication")
        if advisory["exploited_day"] is not None:
            raise Error(409, "already_exploited")
        updated = {**advisory, "exploited_day": since}
        state["advisories"][advisory_id] = updated
        state["_history"]["flags"][advisory_id] = day
        return 200, {"advisory": updated}

    if action == "withdrawal":
        updated = {**advisory, "withdrawn_day": day}
    else:
        updated = {**advisory, "amended_day": day}
        if "severity" in body:
            updated["severity"] = body["severity"]
        if "ranges" in body:
            updated["ranges"] = [interval.copy() for interval in body["ranges"]]
    _put_advisory(state, updated, day)
    return 200, {"advisory": updated}


def _set_openings(exposures, deployment_id, opened):
    if opened:
        exposures[deployment_id] = opened
    else:
        exposures.pop(deployment_id, None)


def _scan(state, deployment, body):
    installed = {_package_identity(entry): entry["version"] for entry in body["packages"]}
    releases = state.get("releases", {})
    for package, version in installed.items():
        if _released_spelling(releases, package, version) is None:
            raise Error(409, "unknown_release")

    deployment_id, day = deployment["deployment_id"], body["day"]
    current_day = state.get("day", 0)
    history = state["_history"]
    scans = history["scans"].setdefault(deployment_id, [])
    record = (day, _next_order(history), max(day, current_day), installed)
    exposures = state.setdefault("exposures", {})
    if day < current_day:
        insort_right(scans, record)
        timelines = _reproject(state, deployment_id, day, current_day)
        history["exposures"][deployment_id] = timelines
        current = dict(_openings_at(timelines, current_day))
    else:
        scans.append(record)
        previous = exposures.get(deployment_id, {})
        current = {
            advisory_id: previous.get(advisory_id, day)
            for advisory_id, advisory in state.get("advisories", {}).items()
            if _covered(advisory, installed.get(_package_identity(advisory)))
        }
        timelines = history["exposures"].setdefault(deployment_id, {})
        for advisory_id in previous.keys() - current.keys():
            _record_exposure(timelines, advisory_id, day, opened=False)
        for advisory_id in current.keys() - previous.keys():
            _record_exposure(timelines, advisory_id, day, opened=True)
    _set_openings(exposures, deployment_id, current)
    if scans[-1] is record:
        deployment = {**deployment, "packages": _packages(installed), "last_scan_day": day}
        state["deployments"][deployment_id] = deployment
    return 200, {"deployment": deployment}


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


def _exposure_page(state, query, team_id, day, known):
    limit, after = _page_parameters(query)
    ecosystem_filter = query.get("ecosystem")
    deployments = state.get("deployments", {})
    if "deployment_id" in query:
        deployment_id = query["deployment_id"]
        _deployment(state, deployment_id, team_id)
        deployment_ids = [deployment_id]
    else:
        deployment_ids = sorted(deployments)

    page = []
    for deployment_id in deployment_ids:
        if after is not None and deployment_id < after[0]:
            continue
        deployment = deployments[deployment_id]
        if team_id is not None and deployment["team_id"] != team_id:
            continue
        opened = _deployment_openings(state, deployment_id, day, known)
        if not opened:
            continue
        deployment = _deployment_at(state, deployment, day, known)
        installed = {_package_identity(entry): entry["version"] for entry in deployment.get("packages", [])}
        via = None
        for advisory_id in sorted(opened):
            if after is not None and (deployment_id, advisory_id) <= after:
                continue
            advisory = _advisory_at(state, advisory_id, day)
            ecosystem, package = _package_identity(advisory)
            if ecosystem_filter is not None and ecosystem != ecosystem_filter:
                continue
            if len(page) == limit:
                return {"exposures": page, "has_more": True}
            if via is None:
                via = _top_level_paths(state, installed)
            opened_day = opened[advisory_id]
            fix_by = fix_by_day(opened_day, advisory["severity"])
            accepted = accepted_until(state, deployment_id, advisory_id, day)
            page.append({
                "deployment_id": deployment_id, "advisory_id": advisory_id,
                "ecosystem": ecosystem, "package": package, "version": installed[ecosystem, package],
                "via": via[ecosystem, package], "opened_day": opened_day, "fix_by": fix_by,
                "exploited": _is_exploited(state, advisory_id, day, known),
                "overdue": accepted is None and day > fix_by, "accepted_until": accepted,
            })
    return {"exposures": page, "has_more": False}


def _summary(state, day, known):
    # The request lock covers this derived cache. The journal saves only events.
    cache = state.setdefault("_summary_cache", {})
    key = day, known
    if key in cache:
        return cache[key].copy()

    advisory_weights = {}
    for advisory_id in state.get("advisories", {}):
        advisory = _advisory_at(state, advisory_id, day)
        if advisory is None:
            continue
        severity = advisory["severity"]
        exploited = _is_exploited(state, advisory_id, day, known)
        advisory_weights[advisory_id] = (
            severity * (10 if exploited else 1), day - fix_by_day(0, severity), exploited,
        )

    open_exposures = overdue = exploited_open = risk = 0
    has_acceptances = bool(state.get("acceptances"))
    for deployment_id, deployment in state.get("deployments", {}).items():
        opened = _deployment_openings(state, deployment_id, day, known)
        deployment_risk = 0
        for advisory_id, opened_day in opened.items():
            weight, timely_opening, exploited = advisory_weights[advisory_id]
            open_exposures += 1
            exploited_open += exploited
            if has_acceptances and accepted_until(state, deployment_id, advisory_id, day) is not None:
                continue
            is_overdue = opened_day < timely_opening
            overdue += is_overdue
            deployment_risk += weight * (5 if is_overdue else 1)
        if deployment_risk:
            deployment = _configuration_at(state, deployment, day)
            risk += deployment["criticality"] * deployment_risk
    summary = {
        "day": day, "open_exposures": open_exposures, "overdue": overdue,
        "exploited_open": exploited_open, "risk": risk,
    }
    if len(cache) >= 256:
        del cache[next(iter(cache))]
    cache[key] = summary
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
    if path == "/acceptances":
        return _accept(state, body, team_id)
    if path.startswith("/advisories/"):
        _, _, advisory_id, action = path.split("/")
        return _revise_advisory(state, advisory_id, body, action)
    if path.endswith("/scans"):
        return _scan(state, _deployment(state, path.split("/")[2], team_id), body)
    if path.endswith("/changes"):
        return _change(state, _deployment(state, path.split("/")[2], team_id), body)
    raise Error(404, "not_found")


def execute(state, method, path, body, query, team_id):
    """Execute a validated request. The caller serializes writes and advances the day."""
    if method == "GET":
        if path == "/exposures":
            return 200, _exposure_page(state, query, team_id, *_read_days(state, query))
        if path == "/summary":
            return 200, _summary(state, *_read_days(state, query))
        if path.startswith("/deployments/"):
            record = _deployment(state, path.split("/")[2], team_id)
            day, _ = _read_days(state, {"as_of": query.get("as_of")})
            return 200, {"deployment": _deployment_at(state, record, day)}
        if path.startswith("/advisories/"):
            return 200, {"advisory": _advisory(state, path.split("/")[2])}
    elif method == "POST":
        response = _write(state, path, body, team_id)
        cache = state.get("_summary_cache")
        if cache and path not in {"/releases", "/yanks", "/freezes"}:
            first_changed_day = body.get("since", body["day"])
            observed = max(state.get("day", 0), body["day"])
            for day, known in list(cache):
                if day >= first_changed_day and (known is None or known >= observed):
                    del cache[day, known]
        return response
    raise Error(404, "not_found")

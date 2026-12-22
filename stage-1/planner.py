"""Choose Stage 1 upgrades from the service's reported state."""

from bisect import bisect_left, bisect_right
from functools import lru_cache
from itertools import accumulate


@lru_cache(maxsize=16384)
def _version_key(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in version.split("."))


def _fix_days(severity: int) -> int:
    if severity >= 90:
        return 7
    if severity >= 70:
        return 30
    if severity >= 40:
        return 90
    return 180


def _weight(advisory: dict, opened: int, criticality: int, day: int) -> int:
    severity = advisory["severity"]
    exploited = advisory.get("exploited_day")
    multiplier = 10 if exploited is not None and exploited <= day else 1
    if day > opened + _fix_days(severity):
        multiplier *= 5
    return criticality * severity * multiplier


class _Targets:
    """Released versions and advisory coverage for one package on the plan day."""

    def __init__(self, releases: dict, day: int):
        self.versions = sorted(
            (version for version, released in releases.items() if released <= day),
            key=_version_key,
        )
        self.keys = [_version_key(version) for version in self.versions]
        self.all = (1 << len(self.versions)) - 1
        self.coverage: dict[str, int] = {}
        self.intervals: dict[str, list[tuple[int, int]]] = {}

    def first_newer(self, running: str) -> int:
        return bisect_right(self.keys, _version_key(running))

    def covered(self, advisory_id: str, advisory: dict) -> int:
        if advisory_id not in self.coverage:
            mask = 0
            for affected in advisory["ranges"]:
                introduced, fixed = affected["introduced"], affected["fixed"]
                start = 0 if introduced is None else bisect_left(self.keys, _version_key(introduced))
                stop = len(self.keys) if fixed is None else bisect_left(self.keys, _version_key(fixed))
                mask |= (1 << stop) - (1 << start)
            self.coverage[advisory_id] = mask
        return self.coverage[advisory_id]

    def spans(self, advisory_id: str, advisory: dict) -> list[tuple[int, int]]:
        if advisory_id not in self.intervals:
            mask = self.covered(advisory_id, advisory)
            boundaries = mask ^ (mask << 1)
            points = []
            while boundaries:
                first = boundaries & -boundaries
                points.append(first.bit_length() - 1)
                boundaries ^= first
            self.intervals[advisory_id] = list(zip(points[::2], points[1::2]))
        return self.intervals[advisory_id]

    def newer(self, start: int) -> int:
        return self.all - ((1 << start) - 1)


def _deployment_packages(state: dict, day: int):
    deployments = state.get("deployments", {})
    advisories = state.get("advisories", {})
    for deployment_id, exposures in state.get("exposures", {}).items():
        deployment = deployments.get(deployment_id, {})
        if not exposures or day % 7 not in deployment.get("windows", ()):
            continue
        by_package = {}
        for advisory_id, opened in exposures.items():
            advisory = advisories.get(advisory_id)
            if advisory:
                by_package.setdefault(advisory["package"], []).append(
                    (advisory_id, advisory, opened)
                )
        for row in deployment.get("packages", ()):
            package = row["package"]
            if package in by_package:
                yield deployment_id, deployment, package, row["version"], by_package[package]


def _take(ranked: list, slots: int) -> list[dict]:
    return [
        {"deployment_id": deployment_id, "package": package, "version": version}
        for _, deployment_id, package, version in sorted(ranked)[:slots]
    ]


def _starting_policy(state: dict, day: int, slots: int) -> list[dict]:
    """Implement the ordering and version choice in the specified starting policy."""
    if not slots:
        return []
    releases = state.get("releases", {})
    targets = {}
    ranked = []
    for deployment_id, deployment, package, running, exposures in _deployment_packages(state, day):
        if package not in targets:
            targets[package] = _Targets(releases.get(package, {}), day)
        options = targets[package]
        newer = options.newer(options.first_newer(running))
        best = None
        for advisory_id, advisory, opened in exposures:
            closes = newer & ~options.covered(advisory_id, advisory)
            if closes:
                weight = _weight(advisory, opened, deployment["criticality"], day)
                first = (closes & -closes).bit_length() - 1
                choice = ((-weight, deployment_id, advisory_id), deployment_id, package,
                          options.versions[first])
                if best is None or choice < best:
                    best = choice
        if best is not None:
            ranked.append(best)
    return _take(ranked, slots)


def _range_changes(changes: list[int], spans: list[tuple[int, int]], amount: int) -> None:
    """Add a weight to each covered stretch using its boundary indices."""
    for start, stop in spans:
        changes[start] += amount
        changes[stop] -= amount


def choose(state: dict, day: int, slots: int) -> list[dict]:
    """Choose closing upgrades by total risk removed without modifying state."""
    if not slots:
        return []
    advisories = {}
    risks = {}
    for advisory_id, advisory in state.get("advisories", {}).items():
        advisories.setdefault(advisory["package"], []).append((advisory_id, advisory))
        risks[advisory_id] = (_weight(advisory, day, 1, day), day - _fix_days(advisory["severity"]))

    releases = state.get("releases", {})
    targets = {}
    base_risk = {}
    priorities = []
    for deployment_id, deployment, package, running, exposures in _deployment_packages(state, day):
        if package not in targets:
            targets[package] = _Targets(releases.get(package, {}), day)
        options = targets[package]
        start = options.first_newer(running)
        newer = options.newer(start)
        if not newer:
            continue
        closers = 0
        for advisory_id, advisory, _ in exposures:
            closers |= newer & ~options.covered(advisory_id, advisory)
            if closers == newer:
                break
        if not closers:
            continue

        # A newly opened exposure gets its normal weight. The same normal weight
        # applies to exposures that remain open, with their overdue penalty added below.
        if package not in base_risk:
            changes = [0] * (len(options.versions) + 1)
            for advisory_id, advisory in advisories[package]:
                _range_changes(changes, options.spans(advisory_id, advisory), risks[advisory_id][0])
            base_risk[package] = list(accumulate(changes))

        current = 0
        overdue = [0] * (len(options.versions) + 1)
        for advisory_id, _, opened in exposures:
            normal, overdue_before = risks[advisory_id]
            current += normal
            if opened < overdue_before and normal:
                penalty = 4 * normal
                current += penalty
                _range_changes(overdue, options.intervals[advisory_id], penalty)

        normal_risk = base_risk[package]
        best_risk = None
        best_index = None
        accrued = 0
        for index in range(len(options.versions)):
            accrued += overdue[index]
            if index < start or not (closers & (1 << index)):
                continue
            risk = normal_risk[index] + accrued
            if best_risk is None or risk <= best_risk:
                # The versions are ascending, so an equal-risk tie keeps the newer release.
                best_risk = risk
                best_index = index
        saved = (current - best_risk) * deployment["criticality"]
        priorities.append((-saved, deployment_id, package, options.versions[best_index]))
    return _take(priorities, slots)

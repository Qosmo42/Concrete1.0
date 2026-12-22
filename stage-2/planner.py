"""Choose Stage 2 plans across four ecosystems and shared maintenance slots."""

from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from heapq import heapify, heappop, heappush
from itertools import accumulate

import versions


# The baseline bounds work on very dense fleets while preserving the same slot rules.
_MAX_WEIGHTED_TARGETS = 120_000
_MAX_WEIGHTED_EXPOSURES = 40_000


def _identity(record: dict) -> tuple[str, str]:
    return record.get("ecosystem", "plain"), record["package"]


def _fix_days(severity: int) -> int:
    if severity >= 90:
        return 7
    if severity >= 70:
        return 30
    if severity >= 40:
        return 90
    return 180


def _unit_risks(advisories: dict, day: int) -> dict:
    risks = {}
    for advisory_id, advisory in advisories.items():
        severity = advisory["severity"]
        exploited = advisory.get("exploited_day")
        normal = severity * (10 if exploited is not None and exploited <= day else 1)
        risks[advisory_id] = (normal, day - _fix_days(severity))
    return risks


class _Targets:
    """One package's allowed releases and the advisory ranges they occupy."""

    def __init__(self, identity: tuple[str, str], releases: dict, yanked: set, day: int):
        self.identity = identity
        ecosystem, package = identity
        ordered = sorted(
            (versions.key(ecosystem, text), text)
            for text, released in releases.items()
            if released <= day and (ecosystem, package, text) not in yanked
        )
        self.keys = [key for key, _ in ordered]
        self.texts = [text for _, text in ordered]
        self.all = (1 << len(ordered)) - 1
        self.coverage: dict[str, int] = {}

    def after(self, running: str) -> int:
        start = bisect_right(self.keys, versions.key(self.identity[0], running))
        return self.all - ((1 << start) - 1)

    def covered(self, advisory_id: str, advisory: dict) -> int:
        if advisory_id not in self.coverage:
            ecosystem = self.identity[0]
            mask = 0
            for affected in advisory["ranges"]:
                introduced, fixed = affected["introduced"], affected["fixed"]
                start = 0 if introduced is None else bisect_left(
                    self.keys, versions.key(ecosystem, introduced)
                )
                stop = len(self.keys) if fixed is None else bisect_left(
                    self.keys, versions.key(ecosystem, fixed)
                )
                mask |= (1 << stop) - (1 << start)
            self.coverage[advisory_id] = mask
        return self.coverage[advisory_id]


def _spans(mask: int) -> list[tuple[int, int]]:
    boundaries = mask ^ (mask << 1)
    points = []
    while boundaries:
        first = boundaries & -boundaries
        points.append(first.bit_length() - 1)
        boundaries ^= first
    return list(zip(points[::2], points[1::2]))


def _add_weight(changes: list[int], spans: list[tuple[int, int]], amount: int) -> None:
    for start, stop in spans:
        changes[start] += amount
        changes[stop] -= amount


@dataclass(slots=True)
class _Installed:
    deployment_id: str
    criticality: int
    targets: _Targets
    newer: int
    exposures: list[tuple[str, int]]

    def upgrade(self, target: int) -> dict:
        ecosystem, package = self.targets.identity
        return {"deployment_id": self.deployment_id, "ecosystem": ecosystem,
                "package": package, "version": self.targets.texts[target]}


def _eligible(state: dict, day: int) -> list[_Installed]:
    deployments = state.get("deployments", {})
    advisories = state.get("advisories", {})
    releases = state.get("releases", {})
    yanked = state.get("yanked", set())
    freezes = state.get("freezes", {})
    identities = {advisory_id: _identity(advisory) for advisory_id, advisory in advisories.items()}
    targets = {}
    eligible = []
    weekday = day % 7
    for deployment_id, exposures in state.get("exposures", {}).items():
        deployment = deployments.get(deployment_id, {})
        if not exposures or weekday not in deployment.get("windows", ()):
            continue
        if any(start <= day <= until for start, until in freezes.get(deployment_id, ())):
            continue
        by_package = {}
        for advisory_id, opened in exposures.items():
            identity = identities.get(advisory_id)
            if identity is not None:
                by_package.setdefault(identity, []).append((advisory_id, opened))
        for row in deployment.get("packages", ()):
            identity = _identity(row)
            active = by_package.get(identity)
            if not active:
                continue
            if identity not in targets:
                targets[identity] = _Targets(identity, releases.get(identity, {}), yanked, day)
            options = targets[identity]
            newer = options.after(row["version"])
            if newer:
                eligible.append(_Installed(deployment_id, deployment["criticality"],
                                           options, newer, active))
    return eligible


def _first(mask: int) -> int:
    return (mask & -mask).bit_length() - 1


def _extend_baseline(
    eligible: list[_Installed],
    advisories: dict,
    risks: dict,
    slots: int,
    result: list[dict],
    used: set[int],
    active: dict[tuple[str, str], int],
    spent: int,
) -> None:
    ranked = []
    for index, installed in enumerate(eligible):
        if index in used:
            continue
        best_by_mask = {}
        plain = installed.targets.identity[0] == "plain"
        for advisory_id, opened in installed.exposures:
            closes = installed.newer & ~installed.targets.covered(advisory_id, advisories[advisory_id])
            if not closes:
                continue
            normal, overdue_before = risks[advisory_id]
            weight = normal * (5 if opened < overdue_before else 1) * installed.criticality
            entry = (-weight, installed.deployment_id, advisory_id, index, closes)
            # A plain installation needs only its first ranked exposure and closing target.
            # For a shared package, keep one entry per distinct set of closing versions.
            mask_key = 0 if plain else closes
            previous = best_by_mask.get(mask_key)
            if previous is None or entry < previous:
                best_by_mask[mask_key] = entry
        ranked.extend(best_by_mask.values())

    for _, _, _, index, closes in sorted(ranked):
        if index in used:
            continue
        installed = eligible[index]
        identity = installed.targets.identity
        shared = identity[0] != "plain"
        existing = active.get(identity, 0) if shared else 0
        if spent == slots:
            closes &= existing
            if not closes:
                continue
        target = _first(closes)
        bit = 1 << target
        if not existing & bit:
            spent += 1
            if shared:
                active[identity] = existing | bit
        result.append(installed.upgrade(target))
        used.add(index)


def _starting_policy(state: dict, day: int, slots: int) -> list[dict]:
    """Apply the starting policy through the end of the ranked exposure list."""
    if not slots:
        return []
    advisories = state.get("advisories", {})
    result = []
    _extend_baseline(_eligible(state, day), advisories, _unit_risks(advisories, day), slots,
                     result, set(), {}, 0)
    return result


@dataclass(slots=True)
class _RiskProfile:
    normal: list[int]
    intervals: dict[str, list[tuple[int, int]]]
    representatives: list[int]

    @classmethod
    def build(cls, targets: _Targets, advisories: dict, risks: dict) -> "_RiskProfile":
        changes = [0] * (len(targets.texts) + 1)
        intervals = {}
        boundaries = {len(targets.texts)}
        for advisory_id, advisory in advisories.items():
            spans = _spans(targets.covered(advisory_id, advisory))
            intervals[advisory_id] = spans
            _add_weight(changes, spans, risks[advisory_id][0])
            for start, stop in spans:
                boundaries.update((start, stop))
        # Within each stretch with identical advisory coverage, the latest
        # release serves every deployment that could use one of its earlier releases.
        representatives = [boundary - 1 for boundary in sorted(boundaries) if boundary]
        return cls(list(accumulate(changes)), intervals, representatives)

    def benefits(self, installed: _Installed, risks: dict) -> list[tuple[int, int]]:
        targets = installed.targets
        matches_all = installed.newer
        for advisory_id, _ in installed.exposures:
            matches_all &= targets.coverage[advisory_id]
            if not matches_all:
                break
        closes = installed.newer & ~matches_all
        if not closes:
            return []

        current = 0
        overdue_changes = [0] * (len(targets.texts) + 1)
        for advisory_id, opened in installed.exposures:
            normal, overdue_before = risks[advisory_id]
            current += normal
            if opened < overdue_before and normal:
                penalty = 4 * normal
                current += penalty
                _add_weight(overdue_changes, self.intervals[advisory_id], penalty)
        overdue = list(accumulate(overdue_changes))
        benefits = []
        for index in self.representatives:
            if closes & (1 << index):
                saved = (current - self.normal[index] - overdue[index]) * installed.criticality
                if saved > 0:
                    benefits.append((index, saved))
        return benefits


@dataclass(slots=True)
class _Action:
    identity: tuple[str, str]
    target: int
    deployment_id: str
    value: int
    upgrades: dict[int, int]

    def priority(self) -> tuple:
        return -self.value, -len(self.upgrades), self.identity, -self.target, self.deployment_id


def _prefer_risk_reduction(
    eligible: list[_Installed], advisories: dict, risks: dict, slots: int
) -> tuple[list[dict], set[int], dict, int]:
    by_package = {}
    for advisory_id, advisory in advisories.items():
        by_package.setdefault(_identity(advisory), {})[advisory_id] = advisory
    profiles = {}
    actions = {}
    memberships = []
    for index, installed in enumerate(eligible):
        identity = installed.targets.identity
        if identity not in profiles:
            profiles[identity] = _RiskProfile.build(installed.targets, by_package[identity], risks)
        benefits = profiles[identity].benefits(installed, risks)
        plain = identity[0] == "plain"
        if plain and benefits:
            benefits = [max(benefits, key=lambda row: (row[1], row[0]))]
        keys = []
        for target, saved in benefits:
            deployment_id = installed.deployment_id if plain else ""
            group_key = identity, target, deployment_id
            if group_key not in actions:
                actions[group_key] = _Action(identity, target, deployment_id, 0, {})
            action = actions[group_key]
            action.value += saved
            action.upgrades[index] = saved
            keys.append(group_key)
        memberships.append(keys)

    # Unassigned members determine a group's value. Each placement removes its
    # contribution from competing versions, so a heap entry can only lose priority.
    heap = [(action.priority(), group_key) for group_key, action in actions.items()]
    heapify(heap)
    result, used, active, spent = [], set(), {}, 0
    while heap and spent < slots:
        priority, group_key = heappop(heap)
        action = actions[group_key]
        if not action.upgrades:
            continue
        current = action.priority()
        if priority != current:
            heappush(heap, (current, group_key))
            continue
        del actions[group_key]
        for index in sorted(action.upgrades, key=lambda i: eligible[i].deployment_id):
            result.append(eligible[index].upgrade(action.target))
            used.add(index)
            for other_key in memberships[index]:
                other = actions.get(other_key)
                if other is not None:
                    other.value -= other.upgrades.pop(index)
        spent += 1
        if action.identity[0] != "plain":
            active[action.identity] = active.get(action.identity, 0) | (1 << action.target)
    return result, used, active, spent


def choose(state: dict, day: int, slots: int) -> list[dict]:
    """Spend each slot where it removes the most remaining known risk."""
    if not slots:
        return []
    eligible = _eligible(state, day)
    advisories = state.get("advisories", {})
    risks = _unit_risks(advisories, day)
    exposure_count = sum(len(installed.exposures) for installed in eligible)
    target_count = sum(len(installed.targets.texts) for installed in eligible)
    result, used, active, spent = [], set(), {}, 0
    if exposure_count <= _MAX_WEIGHTED_EXPOSURES and target_count <= _MAX_WEIGHTED_TARGETS:
        result, used, active, spent = _prefer_risk_reduction(eligible, advisories, risks, slots)
    if spent < slots:
        _extend_baseline(eligible, advisories, risks, slots, result, used, active, spent)
    return result

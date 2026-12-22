"""Plan simultaneous dependency-compatible upgrades under shared maintenance slots."""

from bisect import bisect_left, bisect_right
from collections import deque
from dataclasses import dataclass
from fractions import Fraction
from heapq import heapify, heappop, heappush
from itertools import accumulate

import domain
import versions


# The baseline bounds work on very dense fleets while preserving the same slot rules.
_MAX_WEIGHTED_TARGETS = 120_000
_MAX_WEIGHTED_EXPOSURES = 40_000
_MAX_WEIGHTED_REQUIREMENTS = 120_000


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

    def __init__(self, identity: tuple[str, str], releases: dict, yanked: set, day: int,
                 *, boundaries=None, requirements=None):
        self.identity = identity
        ecosystem, package = identity
        ordered = sorted(
            (versions.key(ecosystem, text), text)
            for text, released in releases.items()
            if released <= day and (ecosystem, package, text) not in yanked
        )
        self.boundaries = boundaries
        self.requirements = requirements or {}
        self.running_classes = {}
        if boundaries is not None:
            # Versions inside the same ranges and with the same requirements are
            # interchangeable. The newest can serve every deployment an older one can.
            representatives = {}
            for value, text in ordered:
                representatives[self.behavior(value)] = (value, text)
            ordered = sorted(representatives.values())
        self.keys = [key for key, _ in ordered]
        self.texts = [text for _, text in ordered]
        self.all = (1 << len(ordered)) - 1
        self.coverage: dict[str, int] = {}

    def behavior(self, value):
        return (bisect_right(self.boundaries, value),
                frozenset(self.requirements.get(value, {}).items()))

    def representative_running(self, value):
        if self.boundaries is None:
            return value
        # A running version also determines which upgrade candidates are strictly newer.
        signature = self.behavior(value), bisect_right(self.keys, value)
        return self.running_classes.setdefault(signature, value)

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


def _eligible(state: dict, day: int, package_targets, advisories, accepted) -> list[_Installed]:
    deployments = state.get("deployments", {})
    freezes = state.get("freezes", {})
    identities = {advisory_id: _identity(advisory) for advisory_id, advisory in advisories.items()}
    eligible = []
    weekday = day % 7
    for deployment_id, exposures in state.get("exposures", {}).items():
        deployment = deployments.get(deployment_id, {})
        if not exposures or weekday not in deployment.get("windows", ()):
            continue
        if any(start <= day <= until for start, until in freezes.get(deployment_id, ())):
            continue
        accepted_here = accepted.get(deployment_id, ())
        by_package = {}
        for advisory_id, opened in exposures.items():
            identity = identities.get(advisory_id)
            if identity is not None and advisory_id not in accepted_here:
                by_package.setdefault(identity, []).append((advisory_id, opened))
        for row in deployment.get("packages", ()):
            identity = _identity(row)
            active = by_package.get(identity)
            if not active:
                continue
            options = package_targets(identity)
            newer = options.after(row["version"])
            if newer:
                eligible.append(_Installed(deployment_id, deployment["criticality"],
                                           options, newer, active))
    return eligible


def _first(mask: int) -> int:
    return (mask & -mask).bit_length() - 1


def _ranked(eligible, advisories, risks, dependency_free):
    ranked = []
    for index, installed in enumerate(eligible):
        best_by_mask = {}
        for advisory_id, opened in installed.exposures:
            closes = installed.newer & ~installed.targets.covered(advisory_id, advisories[advisory_id])
            if not closes:
                continue
            normal, overdue_before = risks[advisory_id]
            weight = normal * (5 if opened < overdue_before else 1) * installed.criticality
            entry = (-weight, installed.deployment_id, advisory_id, index, closes)
            # Identical close masks always have identical feasibility for this installation.
            mask_key = 0 if dependency_free and installed.targets.identity[0] == "plain" else closes
            previous = best_by_mask.get(mask_key)
            if previous is None or entry < previous:
                best_by_mask[mask_key] = entry
        ranked.extend(best_by_mask.values())
    return sorted(ranked)


def _bits(mask):
    while mask:
        bit = mask & -mask
        yield bit
        mask ^= bit


def _inside(value, bounds):
    low, high = bounds
    return (low is None or low <= value) and (high is None or value < high)


def _requirements(state):
    result = {}
    for (ecosystem, name, text), wants in state.get("requires", {}).items():
        if wants:
            result.setdefault((ecosystem, name), {})[versions.key(ecosystem, text)] = {
                (ecosystem, want["package"]): tuple(
                    None if bound is None else versions.key(ecosystem, bound)
                    for bound in (want["range"]["introduced"], want["range"]["fixed"])
                )
                for want in wants
            }
    return result


class _Constraints:
    """Binary compatibility between installed packages. Bit zero keeps the scan version."""

    def __init__(self, rows, targets, requirements):
        self.identities = tuple(identity for identity, _ in rows)
        self.positions = {identity: i for i, identity in enumerate(self.identities)}
        self.targets = tuple(targets[identity] for identity in self.identities)
        running = [key for _, key in rows]
        self.domains = [
            1 | ((target.all - ((1 << bisect_right(target.keys, key)) - 1)) << 1)
            for target, key in zip(self.targets, running)
        ]
        self.arcs = []
        self.incident = [[] for _ in rows]
        for source, identity in enumerate(self.identities):
            records = requirements.get(identity)
            if not records:
                continue
            wanted = {}
            for bit in _bits(self.domains[source]):
                key = running[source] if bit == 1 else self.targets[source].keys[bit.bit_length() - 2]
                for other, bounds in records.get(key, {}).items():
                    groups = wanted.setdefault(other, {})
                    groups[bounds] = groups.get(bounds, 0) | bit
            for other, groups in wanted.items():
                if other not in self.positions:
                    for mask in groups.values():
                        self.domains[source] &= ~(mask & ~1)
                    continue
                dest = self.positions[other]
                keys = self.targets[dest].keys
                compatible = []
                no_requirement = self.domains[source]
                for bounds, mask in groups.items():
                    low, high = bounds
                    start = 0 if low is None else bisect_left(keys, low)
                    stop = len(keys) if high is None else bisect_left(keys, high)
                    fits = ((1 << stop) - (1 << start)) << 1
                    if _inside(running[dest], bounds):
                        fits |= 1
                    # Preserve a pre-existing broken edge only if neither endpoint moves.
                    if mask & 1 and not fits & 1:
                        compatible.append((1, fits | 1))
                        mask ^= 1
                    if mask:
                        compatible.append((mask, fits))
                    no_requirement &= ~groups[bounds]
                if no_requirement:
                    compatible.append((no_requirement, -1))
                arc = (source, dest, compatible)
                self.arcs.append(arc)
                self.incident[source].append(arc)
                self.incident[dest].append(arc)

        self.components = {}
        for root in range(len(rows)):
            if root in self.components:
                continue
            members = {root}
            arcs = []
            seen_arcs = set()
            queue = [root]
            for index in queue:
                for arc in self.incident[index]:
                    source, dest, _ = arc
                    if (source, dest) not in seen_arcs:
                        seen_arcs.add((source, dest))
                        arcs.append(arc)
                    peer = dest if index == source else source
                    if peer not in members:
                        queue.append(peer)
                        members.add(peer)
            component = tuple(sorted(members)), tuple(arcs)
            for index in members:
                self.components[index] = component

    def singles(self, position, placed):
        if position in placed:
            return 0
        choices = self.domains[position] & ~1
        for source, dest, groups in self.incident[position]:
            allowed = 0
            if source == position:
                actual = placed.get(dest, 1)
                for left, right in groups:
                    if right & actual:
                        allowed |= left
            else:
                actual = placed.get(source, 1)
                for left, right in groups:
                    if left & actual:
                        allowed |= right
            choices &= allowed
            if not choices:
                break
        return choices >> 1

    def legal(self, placed):
        for source, dest, groups in self.arcs:
            left = placed.get(source, 1)
            right = placed.get(dest, 1)
            if not any(left & x and right & y for x, y in groups):
                return False
        return all(self.domains[index] & bit for index, bit in placed.items())

    def minimum(self, position, closes, placed, paid, remaining):
        """Find a smallest feasible set by splitting only on a violated requirement."""
        members, arcs = self.components[position]
        initial = self.domains.copy()
        free = [1 | (paid.get(identity, 0) << 1) for identity in self.identities]
        for index, bit in placed.items():
            initial[index] = bit
            free[index] |= bit
        initial[position] &= closes << 1
        if not remaining:
            initial = [domain & mask for domain, mask in zip(initial, free)]
        if not initial[position]:
            return ()

        # A separate component cannot help the target, and its committed choices are legal.
        fixed_count = sum(index in placed for index in members)
        best, best_size = (), len(members) + 1
        seen = set()

        def visit(domains, changed):
            nonlocal best, best_size
            queue = deque(changed)
            pending = set(changed)
            while queue:
                index = queue.popleft()
                pending.remove(index)
                for source, dest, groups in self.incident[index]:
                    left, right = domains[source], domains[dest]
                    lhs = rhs = 0
                    for allowed_left, allowed_right in groups:
                        if left & allowed_left and right & allowed_right:
                            lhs |= left & allowed_left
                            rhs |= right & allowed_right
                    if not lhs or not rhs:
                        return
                    for peer, prior, narrowed in ((source, left, lhs), (dest, right, rhs)):
                        if prior != narrowed:
                            domains[peer] = narrowed
                            if peer not in pending:
                                queue.append(peer)
                                pending.add(peer)
            # Every package contributes independently to these lower bounds. Within a
            # deployment no two packages can use the same paid or newly purchased slot.
            if sum(not (domains[i] & free[i]) for i in members) > remaining:
                return
            if sum(not (domains[i] & 1) for i in members) - fixed_count >= best_size:
                return
            signature = tuple(domains[i] for i in members)
            if signature in seen:
                return
            seen.add(signature)
            # Start with cheap choices, leaving packages unchanged when possible.
            values = [1] * len(domains)
            for index in members:
                preferred = (domains[index] & free[index]) or domains[index]
                values[index] = preferred & -preferred
            for source, dest, groups in arcs:
                if any(values[source] & x and values[dest] & y for x, y in groups):
                    continue
                # The rectangles partition the versions of the requiring package.
                # Every feasible assignment must survive in one of these branches.
                for left, right in groups:
                    lhs, rhs = domains[source] & left, domains[dest] & right
                    if lhs and rhs:
                        narrowed = domains.copy()
                        narrowed[source], narrowed[dest] = lhs, rhs
                        visit(narrowed, (source, dest))
                return
            best = tuple((index, values[index].bit_length() - 2) for index in members
                         if values[index] != 1 and index not in placed)
            best_size = len(best)

        visit(initial, members)
        return best


class _Plan:
    def __init__(self, state, day, slots):
        self.day = day
        self.remaining = slots
        self.paid = {}
        self.result = []
        self.chosen = {}
        self.exposures = state.get("exposures", {})
        self.advisories = {
            advisory_id: advisory
            for advisory_id, advisory in state.get("advisories", {}).items()
            if advisory.get("withdrawn_day") is None or day < advisory["withdrawn_day"]
        }
        self.accepted = {}
        for deployment_id, advisory_id in state.get("acceptances", {}):
            if domain.accepted_until(state, deployment_id, advisory_id, day) is not None:
                self.accepted.setdefault(deployment_id, set()).add(advisory_id)
        self.risks = _unit_risks(self.advisories, day)
        self.requirements = _requirements(state)
        self.deployments = state.get("deployments", {})
        self.targets = {}
        self.boundaries = None
        self.releases = state.get("releases", {})
        self.yanked = state.get("yanked", set())
        self.eligible = _eligible(state, day, self.package_targets, self.advisories, self.accepted)
        self.models = {}
        self.by_deployment = {}
        self.singles_cache = {}
        self.bundles_cache = {}

    def package_targets(self, identity):
        if identity not in self.targets:
            boundaries = None if self.boundaries is None else self.boundaries.get(identity, ())
            self.targets[identity] = _Targets(
                identity, self.releases.get(identity, {}), self.yanked, self.day,
                boundaries=boundaries, requirements=self.requirements.get(identity),
            )
        return self.targets[identity]

    def compact_targets(self, state):
        limits = {}
        for advisory in self.advisories.values():
            identity = _identity(advisory)
            bounds = limits.setdefault(identity, set())
            for affected in advisory["ranges"]:
                bounds.update(versions.key(identity[0], text) for text in affected.values()
                              if text is not None)
        for records in self.requirements.values():
            for needs in records.values():
                for identity, bounds in needs.items():
                    limits.setdefault(identity, set()).update(bound for bound in bounds if bound is not None)
        self.boundaries = {identity: sorted(bounds) for identity, bounds in limits.items()}
        self.targets.clear()
        self.eligible = _eligible(state, self.day, self.package_targets, self.advisories, self.accepted)

    def constraints(self, deployment_id):
        if not self.requirements:
            return None
        if deployment_id not in self.by_deployment:
            rows = sorted((_identity(row), row["version"])
                          for row in self.deployments[deployment_id]["packages"])
            if not any(identity in self.requirements for identity, _ in rows):
                self.by_deployment[deployment_id] = None
            else:
                signature = tuple(
                    (identity, self.package_targets(identity).representative_running(versions.key(identity[0], text)))
                    for identity, text in rows
                )
                if signature not in self.models:
                    self.models[signature] = _Constraints(signature, self.targets, self.requirements)
                self.by_deployment[deployment_id] = self.models[signature]
        return self.by_deployment[deployment_id]

    def picked(self, deployment_id, identity):
        return identity in self.chosen.get(deployment_id, {})

    def placed(self, deployment_id, model):
        return {model.positions[identity]: 2 << target
                for identity, target in self.chosen.get(deployment_id, {}).items()}

    def single(self, row):
        identity = row.targets.identity
        if self.picked(row.deployment_id, identity):
            return 0
        model = self.constraints(row.deployment_id)
        if model is None:
            return row.newer
        cache = self.singles_cache.setdefault(row.deployment_id, {})
        if identity not in cache:
            cache[identity] = model.singles(model.positions[identity],
                                            self.placed(row.deployment_id, model))
        return cache[identity]

    def bundle(self, row, closes):
        model = self.constraints(row.deployment_id)
        if model is None:
            return ()
        position = model.positions[row.targets.identity]
        placed = self.placed(row.deployment_id, model)
        paid = tuple(self.paid.get(identity, 0) for identity in model.identities)
        key = (model, position, closes, tuple(sorted(placed.items())), paid, self.remaining)
        if key not in self.bundles_cache:
            self.bundles_cache[key] = model.minimum(position, closes, placed, self.paid, self.remaining)
        found = self.bundles_cache[key]
        return tuple((model.identities[i], target) for i, target in found)

    def add(self, deployment_id, upgrades):
        chosen = self.chosen.setdefault(deployment_id, {})
        self.singles_cache.pop(deployment_id, None)
        for identity, target in upgrades:
            ecosystem, package = identity
            bit = 1 << target
            paid = self.paid.get(identity, 0)
            if not paid & bit:
                self.remaining -= 1
                if ecosystem != "plain":
                    self.paid[identity] = paid | bit
            chosen[identity] = target
            self.result.append({"deployment_id": deployment_id, "ecosystem": ecosystem,
                                "package": package, "version": self.targets[identity].texts[target]})

    def available(self, deployment_id, upgrades):
        chosen = self.chosen.get(deployment_id, {})
        if any(identity in chosen for identity, _ in upgrades):
            return False
        cost = sum(not self.paid.get(identity, 0) & (1 << target) for identity, target in upgrades)
        if cost > self.remaining:
            return False
        model = self.constraints(deployment_id)
        if model is None or not chosen:
            return True
        proposed = self.placed(deployment_id, model)
        proposed.update((model.positions[identity], 2 << target) for identity, target in upgrades)
        return model.legal(proposed)

    def walk(self, ranked):
        while ranked:
            before = len(self.result)
            pending = []
            for entry in ranked:
                row = self.eligible[entry[3]]
                identity = row.targets.identity
                if self.picked(row.deployment_id, identity):
                    continue
                choices = entry[4] & self.single(row)
                if not self.remaining:
                    choices &= self.paid.get(identity, 0)
                if choices:
                    self.add(row.deployment_id, ((identity, _first(choices)),))
                else:
                    pending.append(entry)
            ranked = pending
            if not self.remaining and not self.paid:
                return []
            if len(self.result) != before:
                continue
            if not self.requirements:
                break
            for entry in ranked:
                row = self.eligible[entry[3]]
                bundle = self.bundle(row, entry[4])
                if bundle:
                    self.add(row.deployment_id, bundle)
                    break
            else:
                break
        return ranked

    def finish(self, *, by_deployment=False):
        ranked = _ranked(self.eligible, self.advisories, self.risks, not self.requirements)
        if by_deployment and self.requirements:
            # Resolve each deployment locally. Revisit earlier deployments if buying a
            # shared slot made a different simultaneous set fit their remaining budget.
            groups = {}
            for entry in ranked:
                groups.setdefault(entry[1], []).append(entry)
            while groups:
                occupied = sum(mask.bit_count() for mask in self.paid.values())
                groups = {did: left for did, rows in groups.items() if (left := self.walk(rows))}
                if sum(mask.bit_count() for mask in self.paid.values()) == occupied:
                    break
        else:
            self.walk(ranked)
        return self.result


def _starting_policy(state: dict, day: int, slots: int) -> list[dict]:
    """Repeat the ranked walk and smallest bundles for unaccepted exposures."""
    return _Plan(state, day, slots).finish() if slots else []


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

    def benefits(self, installed: _Installed, risks: dict, allowed: int, accepted) -> list[tuple[int, int]]:
        targets = installed.targets
        matches_all = allowed
        for advisory_id, _ in installed.exposures:
            matches_all &= targets.coverage[advisory_id]
            if not matches_all:
                break
        closes = allowed & ~matches_all
        if not closes:
            return []

        current = 0
        risk_changes = [0] * (len(targets.texts) + 1)
        for advisory_id, opened in installed.exposures:
            normal, overdue_before = risks[advisory_id]
            current += normal
            if opened < overdue_before and normal:
                penalty = 4 * normal
                current += penalty
                _add_weight(risk_changes, self.intervals[advisory_id], penalty)
        for advisory_id in accepted:
            if spans := self.intervals.get(advisory_id):
                _add_weight(risk_changes, spans, -risks[advisory_id][0])
        adjustments = list(accumulate(risk_changes))
        benefits = []
        start = 0
        for end in self.representatives:
            available = closes & ((1 << (end + 1)) - (1 << start))
            if available:
                index = available.bit_length() - 1
                saved = (current - self.normal[index] - adjustments[index]) * installed.criticality
                if saved > 0:
                    benefits.append((index, saved))
            start = end + 1
        return benefits


@dataclass(slots=True)
class _Action:
    upgrades: tuple
    value: int
    deployments: dict[str, int]

    def priority(self, paid) -> tuple:
        cost = sum(not paid.get(identity, 0) & (1 << target)
                   for identity, target in self.upgrades)
        value_per_slot = -self.value if cost <= 1 else Fraction(-self.value, cost)
        return (value_per_slot, -self.value, -len(self.deployments),
                tuple((identity, -target) for identity, target in self.upgrades))


def _prefer_risk_reduction(plan):
    by_package = {}
    for advisory_id, advisory in plan.advisories.items():
        by_package.setdefault(_identity(advisory), {})[advisory_id] = advisory
    profiles = {}
    actions = {}
    memberships = {}

    def offer(deployment_id, upgrades, value):
        if value <= 0:
            return
        standalone = any(identity[0] == "plain" for identity, _ in upgrades)
        group_key = upgrades, deployment_id if standalone else ""
        if group_key not in actions:
            actions[group_key] = _Action(upgrades, 0, {})
        action = actions[group_key]
        previous = action.deployments.get(deployment_id)
        if previous is not None:
            action.value += max(value - previous, 0)
            action.deployments[deployment_id] = max(previous, value)
            return
        action.value += value
        action.deployments[deployment_id] = value
        for identity, _ in upgrades:
            memberships.setdefault((deployment_id, identity), set()).add(group_key)

    def savings(deployment_id, identity, target):
        opened = plan.exposures.get(deployment_id, {})
        accepted = plan.accepted.get(deployment_id, ())
        total = 0
        for advisory_id, advisory in by_package.get(identity, {}).items():
            if advisory_id in accepted:
                continue
            normal, overdue_before = plan.risks[advisory_id]
            was_open = advisory_id in opened
            weight = normal * (5 if was_open and opened[advisory_id] < overdue_before else 1)
            affected = plan.targets[identity].covered(advisory_id, advisory) & (1 << target)
            total += weight * (was_open - bool(affected))
        return total * plan.deployments[deployment_id]["criticality"]

    for installed in plan.eligible:
        identity = installed.targets.identity
        if identity not in profiles:
            profiles[identity] = _RiskProfile.build(installed.targets, by_package[identity], plan.risks)
        allowed = plan.single(installed)
        accepted = plan.accepted.get(installed.deployment_id, ())
        benefits = profiles[identity].benefits(installed, plan.risks, allowed, accepted)
        if identity[0] == "plain" and benefits:
            benefits = [max(benefits, key=lambda row: (row[1], row[0]))]
        for target, saved in benefits:
            offer(installed.deployment_id, ((identity, target),), saved)
        if plan.constraints(installed.deployment_id) is None:
            continue
        masks = {installed.newer & ~installed.targets.coverage[advisory_id]
                 for advisory_id, _ in installed.exposures}
        for closes in sorted(masks):
            if closes and not closes & allowed:
                bundle = plan.bundle(installed, closes)
                if bundle:
                    saved = sum(savings(installed.deployment_id, other, target)
                                for other, target in bundle)
                    offer(installed.deployment_id, bundle, saved)

    heap = [(action.priority(plan.paid), group_key) for group_key, action in actions.items()]
    heapify(heap)
    while heap:
        priority, group_key = heappop(heap)
        action = actions[group_key]
        if not action.deployments:
            continue
        current = action.priority(plan.paid)
        if priority != current:
            heappush(heap, (current, group_key))
            continue
        del actions[group_key]
        for deployment_id in sorted(action.deployments):
            if not plan.available(deployment_id, action.upgrades):
                continue
            plan.add(deployment_id, action.upgrades)
            for identity, _ in action.upgrades:
                for other_key in memberships[(deployment_id, identity)]:
                    other = actions.get(other_key)
                    if other is not None:
                        other.value -= other.deployments.pop(deployment_id, 0)


def choose(state: dict, day: int, slots: int) -> list[dict]:
    """Spend each slot where it removes the most remaining known risk."""
    if not slots:
        return []
    plan = _Plan(state, day, slots)
    exposure_count = sum(len(installed.exposures) for installed in plan.eligible)
    target_count = sum(len(installed.targets.texts) for installed in plan.eligible)
    dense = exposure_count > _MAX_WEIGHTED_EXPOSURES or target_count > _MAX_WEIGHTED_TARGETS
    if not dense and plan.requirements:
        # A single exposed package can constrain all the other packages on its deployment.
        clause_counts = {identity: sum(map(len, records.values()))
                         for identity, records in plan.requirements.items()}
        deployment_ids = {installed.deployment_id for installed in plan.eligible}
        requirement_count = sum(clause_counts.get(_identity(row), 0)
                                for deployment_id in deployment_ids
                                for row in plan.deployments[deployment_id]["packages"])
        dense = requirement_count > _MAX_WEIGHTED_REQUIREMENTS
    if dense and plan.requirements:
        plan.compact_targets(state)
    if not dense:
        _prefer_risk_reduction(plan)
    return plan.finish(by_deployment=dense)

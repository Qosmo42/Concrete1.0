from itertools import product
import re

from stage3_client import deployment, equal, finding, pkg, require, requirement


RUNTIME = ("heron", "runtime")
AGENT = ("heron", "agent")
WORKER = ("heron", "worker")
EXTRA = ("heron", "extra")
ISOLATED = ("heron", "isolated")
ABSENT = ("heron", "absent")
SINGLE = ("plain", "standalone")

# Closed-world input model for this probe. Numbers are version identities for its simple releases.
RELEASES = {
    RUNTIME: {1: [], 2: [(WORKER, 2, 3)], 3: []},
    AGENT: {1: [(RUNTIME, None, 2)], 2: [(RUNTIME, 2, None)]},
    WORKER: {1: [(RUNTIME, None, 2)], 2: [(RUNTIME, 2, 3)]},
    EXTRA: {1: [], 2: [(ABSENT, 1, None)]},
    ISOLATED: {1: [(ABSENT, 1, None)]},
    SINGLE: {1: [], 2: [], 3: []},
}
YANKED = {(SINGLE, 3)}
AFFECTED = {RUNTIME, EXTRA, SINGLE}
FLEET = {
    "Stack.A": {package: 1 for package in (RUNTIME, AGENT, WORKER, EXTRA, ISOLATED)},
    "Stack.B": {package: 1 for package in (RUNTIME, AGENT, WORKER, EXTRA, ISOLATED)},
    "Stack.Off": {package: 1 for package in (RUNTIME, AGENT, WORKER)},
    "Stack.Plain": {SINGLE: 1},
}


def spelling(package, value):
    return f"{value}.0.0" if package[0] == "plain" else str(value)


def identity(ecosystem, value):
    pattern = r"([123])\.0\.0" if ecosystem == "plain" else r"(?:0!)?([123])(?:\.0){0,4}"
    match = re.fullmatch(pattern, value)
    require(match is not None and len(value) <= 64, f"valid newer released version spelling: {value}")
    return int(match[1])


def allowed(name, day):
    return (name != "Stack.Off" or day % 7 == 6) and (name != "Stack.Plain" or day not in (3, 4))


def legal(name, upgrades, day):
    installed = FLEET[name]
    if upgrades and not allowed(name, day):
        return False
    if any(package not in installed or version not in RELEASES[package]
           or version <= installed[package] or (package, version) in YANKED
           for package, version in upgrades.items()):
        return False
    final = {**installed, **upgrades}
    for package, version in final.items():
        for dependency, low, high in RELEASES[package][version]:
            if package not in upgrades and dependency not in upgrades:
                continue
            current = final.get(dependency)
            if current is None or (low is not None and current < low) or (high is not None and current >= high):
                return False
    return True


def slots(name, upgrades):
    return {(package, version, name if package[0] == "plain" else None)
            for package, version in upgrades.items()}


def extensions(name, selected, day):
    """Enumerate allowed supersets of this deployment's existing upgrades."""
    remaining = [package for package in FLEET[name] if package not in selected]
    options = [(None, *RELEASES[package]) for package in remaining]
    for versions in product(*options):
        added = {package: version for package, version in zip(remaining, versions) if version is not None}
        if AFFECTED.intersection(added) and legal(name, {**selected, **added}, day):
            yield added


def check_plan(rows, day, budget):
    selected = {name: {} for name in FLEET}
    for row in rows:
        equal(sorted(row), ["deployment_id", "ecosystem", "package", "version"], "plan upgrade fields")
        name = row["deployment_id"]
        package = (row["ecosystem"], row["package"])
        require(name in FLEET and package in FLEET[name], "upgrade targets a running package")
        require(package not in selected[name], "only one upgrade per installed package")
        selected[name][package] = identity(package[0], row["version"])
    used = set()
    for name, upgrades in selected.items():
        require(legal(name, upgrades, day), f"requirements hold in both directions after {name} upgrades together")
        used.update(slots(name, upgrades))
    require(len(used) <= budget, "shared slots fit the plan budget")
    if len(used) < budget:
        for name, upgrades in selected.items():
            for added in extensions(name, upgrades, day):
                require(len(used | slots(name, added)) > budget,
                        f"spare slots can close another exposure on {name}: {added}")
    return selected


def simultaneous(c):
    c.reset([deployment(name, windows=(6,) if name == "Stack.Off" else range(7)) for name in FLEET])
    for package, releases in RELEASES.items():
        for version, deps in releases.items():
            requires = [requirement(dep[1], spelling(dep, low) if low is not None else None,
                                    spelling(dep, high) if high is not None else None)
                        for dep, low, high in deps]
            c.release(*package, spelling(package, version), requires=requires)
        if package in AFFECTED:
            c.publish(finding(package[0], "Open-" + package[1], package[1], 0, spelling(package, 2)))
    c.expect("POST", "/yanks", caller="feed", body={**pkg(*SINGLE, "3.0.0"), "day": 0})
    for name, packages in FLEET.items():
        entries = [pkg(*package, "0!1.0.0" if package[0] == "heron" else "1.0.0") for package in packages]
        c.scan(name, 0, entries)
    c.freeze("Stack.Plain", 3, 4, 0)

    by_day = {}
    for day, budget in ((1, 0), (2, 2), (3, 3), (4, 4), (5, 5), (6, 6)):
        by_day[day] = check_plan(c.plan(day, budget), day, budget)
    equal(by_day[1], {name: {} for name in FLEET}, "zero slots prevents all upgrades")
    equal(sorted(by_day[2]["Stack.Plain"].items()), [(SINGLE, 2)],
          "a plain slot fits when the simultaneous set does not")
    require(any(RUNTIME in upgrades for upgrades in by_day[3].values()), "a three-group cycle fits at saturation")
    bundle = sorted((package, 2) for package in (RUNTIME, AGENT, WORKER))
    equal([sorted(by_day[4][name].items()) for name in ("Stack.A", "Stack.B")], [bundle, bundle],
          "spare slots require all feasible shared-slot deployment sets")
    equal(sorted(by_day[6]["Stack.Off"].items()), bundle, "the day-6 window admits the third simultaneous bundle")
    for name in FLEET:
        equal([entry["version"] for entry in c.installed(name)["packages"]],
              ["0!1.0.0" if package[0] == "heron" else "1.0.0" for package in sorted(FLEET[name])],
              "plans do not change running versions")

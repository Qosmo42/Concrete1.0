#!/usr/bin/env python3
"""Stage 3 black-box acceptance. Cases reset the supplied disposable services."""

import argparse
import sys
import time
from urllib.parse import urlsplit

from stage3_client import Client, await_healthy, equal, launch, parallel_calls, require
from behavior import inherited_and_auth, plan_cases, risk_boundaries
from dashboard import dashboard
from dependencies import reachability, requirements
from durability import load as fleet_load
from ecosystems import aliases_and_yanks, invalid_versions, version_order
from history import histories, historical_race, history_errors
from planning import simultaneous
from transfer import crash_recovery, migration


class InheritedAuthClient:
    """Adapt the frozen authentication probe's expected release schema."""

    def __init__(self, client):
        self.client = client

    def __getattr__(self, name):
        return getattr(self.client, name)

    def expect(self, method, path, *, expected=None, **kwargs):
        if (method, path) == ("POST", "/releases") and expected is not None:
            expected = {"release": {**expected["release"], "requires": []}}
        return self.client.expect(method, path, expected=expected, **kwargs)


def inherited(c):
    inherited_and_auth(InheritedAuthClient(c))


def load(c):
    fleet_load(c)
    for day in (0, 89):
        count = sum(179 * index // 299 <= day for index in range(300)) * 30 * 6
        c.at(day, count, risk=count * 50)
    oldest = c.exposures(as_of=0, limit=500)
    equal([len(oldest["exposures"]), oldest["has_more"]], [360, False], "all first-day exposures")
    require(all(row["via"] == [row["package"]] for row in oldest["exposures"]),
            "dependency-free packages are their own roots at volume")

    def history_read(index):
        if index % 5 == 0:
            c.at(0, 360, risk=18000)
        elif index % 2 == 0:
            equal(len(c.exposures(as_of=89, limit=500)["exposures"]), 500, "large historical exposure page")
        else:
            dep = c.deployment_at(f"Unit{index:03}", 89)
            equal([len(dep["packages"]), dep["last_scan_day"]], [30, 179 * index // 299],
                  "historical deployment at volume")

    parallel_calls(50, history_read)


CORE = {
    "inherited-and-auth": inherited,
    "aliases-and-yanks": aliases_and_yanks,
    "version-order": version_order,
    "invalid-versions": invalid_versions,
    "risk-boundaries": risk_boundaries,
    "plan-cases": plan_cases,
    "requirements": requirements,
    "reachability": reachability,
    "simultaneous": simultaneous,
    "histories": histories,
    "history-errors": history_errors,
    "historical-race": historical_race,
}
CASES = {**CORE, "load": load, "dashboard": dashboard, "migration": migration,
         "crash-recovery": crash_recovery}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True, help="Base URL of a disposable Stage 3 service.")
    parser.add_argument("--stage1-url", help="Base URL of a separate disposable Stage 1 service.")
    parser.add_argument("--stage2-url", help="Base URL of a separate disposable Stage 2 service.")
    parser.add_argument("--case", action="append", choices=("core", *CASES),
                        help="Select one or more cases. Defaults to core.")
    parser.add_argument("--timed", action="store_true", help="Enforce per-request deadlines.")
    parser.add_argument("--startup-command", help="Trusted command to start Stage 3 and return.")
    parser.add_argument("--crash-restart-command",
                        help="Trusted command to force-stop and restart Stage 3 on retained disk.")
    args = parser.parse_args()
    cases = list(dict.fromkeys(name for choice in args.case or ("core",)
                              for name in (CORE if choice == "core" else (choice,))))
    addresses = []
    for value in filter(None, (args.url, args.stage1_url, args.stage2_url)):
        url = urlsplit(value)
        if url.scheme not in ("http", "https") or not url.netloc or url.query or url.fragment:
            parser.error("service URLs must be valid HTTP or HTTPS base URLs")
        addresses.append(value.rstrip("/").lower())
    if len(set(addresses)) != len(addresses):
        parser.error("Stage 1, Stage 2 and Stage 3 service URLs must be distinct")
    if "migration" in cases and not (args.stage1_url and args.stage2_url):
        parser.error("migration requires --stage1-url and --stage2-url")
    if "crash-recovery" in cases and not args.crash_restart_command:
        parser.error("crash-recovery requires --crash-restart-command")
    if "load" in cases and not args.timed:
        parser.error("load requires --timed")

    c = Client(args.url, timed=args.timed)
    try:
        if args.startup_command:
            started = launch(args.startup_command, 60)
            ready = await_healthy(c, started=started)
            print(f"PASS startup: healthy in {ready:.3f}s", flush=True)
        else:
            await_healthy(c)
    except (AssertionError, OSError, ValueError) as error:
        print(f"FAIL startup: {error}", file=sys.stderr, flush=True)
        return 1

    failures = 0
    for name in cases:
        start = time.monotonic()
        try:
            if name == "migration":
                migration(c, args.stage1_url, args.stage2_url, args.crash_restart_command)
            elif name == "crash-recovery":
                crash_recovery(c, args.crash_restart_command)
            else:
                CASES[name](c)
        except Exception as error:
            failures += 1
            print(f"FAIL {name}: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
        else:
            print(f"PASS {name} ({time.monotonic() - start:.3f}s)", flush=True)
    print(f"{len(cases) - failures} passed, {failures} failed, {c.requests} Stage 3 harness HTTP requests", flush=True)
    if c.timed:
        print(f"Slowest standard request {c.max_standard:.3f}s. Slowest reset/import {c.max_transfer:.3f}s.", flush=True)
    return int(failures > 0)


if __name__ == "__main__":
    sys.exit(main())

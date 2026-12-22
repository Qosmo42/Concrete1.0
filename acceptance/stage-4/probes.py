#!/usr/bin/env python3
"""Stage 4 acceptance. Selected cases reset the supplied disposable services."""

import argparse
import sys
import time
from urllib.parse import urlsplit

from stage4_client import Client, await_healthy, launch
from accepted_risk import acceptances, failed_and_simultaneous
from behavior import inherited_and_auth, plan_cases, risk_boundaries
from dashboard import dashboard
from dependencies import reachability, requirements
from ecosystems import aliases_and_yanks, invalid_versions, version_order
from history import histories, historical_race, history_errors
from planning import simultaneous
from revisions import revisions
from stage4_transfer import crash_recovery, migration
from timeline import late_scan_race, scans_and_knowledge
from volume import load


class InheritedRecords:
    """Apply Stage 4 changes to expectations in the frozen probes."""

    def __init__(self, client):
        self.client = client

    def __getattr__(self, name):
        return getattr(self.client, name)

    def expect(self, method, path, *, expected=None, **kwargs):
        if expected is not None and "release" in expected:
            expected = {"release": {**expected["release"], "requires": []}}
        if expected is not None and "advisory" in expected:
            expected = {"advisory": {**expected["advisory"], "amended_day": None, "withdrawn_day": None}}
        if method == "POST" and path.endswith("/scans") and kwargs.get("code") == "stale_time":
            # The inherited auth fixture's scan is four days late. Its missing
            # release now decides the refusal. The timeline case tests staleness.
            kwargs["code"] = "unknown_release"
        return self.client.expect(method, path, expected=expected, **kwargs)


def inherited(probe):
    def check(c):
        probe(InheritedRecords(c))
    return check


CORE = {
    "inherited-and-auth": inherited(inherited_and_auth),
    "aliases-and-yanks": inherited(aliases_and_yanks),
    "version-order": inherited(version_order),
    "invalid-versions": invalid_versions,
    "risk-boundaries": risk_boundaries,
    "plan-cases": plan_cases,
    "requirements": requirements,
    "reachability": reachability,
    "simultaneous": simultaneous,
    "histories": histories,
    "history-errors": history_errors,
    "historical-race": historical_race,
    "revisions": revisions,
    "scans-and-knowledge": scans_and_knowledge,
    "late-scan-race": late_scan_race,
    "acceptances": acceptances,
    "failed-and-simultaneous": failed_and_simultaneous,
}
CASES = {**CORE, "load": load, "dashboard": dashboard, "migration": migration,
         "crash-recovery": crash_recovery}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True, help="Base URL of a disposable Stage 4 service.")
    for number in (1, 2, 3):
        parser.add_argument(f"--stage{number}-url", help=f"Base URL of a disposable Stage {number} service.")
    parser.add_argument("--case", action="append", choices=("core", *CASES),
                        help="Select one or more cases. Defaults to core.")
    parser.add_argument("--timed", action="store_true", help="Enforce per-request deadlines.")
    parser.add_argument("--startup-command", help="Trusted command to start Stage 4 and return.")
    parser.add_argument("--crash-restart-command",
                        help="Trusted command to force-stop and restart Stage 4 on retained disk.")
    args = parser.parse_args()
    cases = list(dict.fromkeys(name for choice in args.case or ("core",)
                              for name in (CORE if choice == "core" else (choice,))))
    earlier_urls = (args.stage1_url, args.stage2_url, args.stage3_url)
    addresses = []
    for value in filter(None, (args.url, *earlier_urls)):
        url = urlsplit(value)
        if url.scheme not in ("http", "https") or not url.netloc or url.query or url.fragment:
            parser.error("service URLs must be HTTP or HTTPS base URLs")
        addresses.append(value.rstrip("/").lower())
    if len(set(addresses)) != len(addresses):
        parser.error("Stage 1 through 4 service URLs must be distinct")
    if "migration" in cases and not all(earlier_urls):
        parser.error("migration requires --stage1-url, --stage2-url and --stage3-url")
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
                migration(c, *earlier_urls, args.crash_restart_command)
            elif name == "crash-recovery":
                crash_recovery(c, args.crash_restart_command)
            else:
                CASES[name](c)
        except Exception as error:
            failures += 1
            print(f"FAIL {name}: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
        else:
            print(f"PASS {name} ({time.monotonic() - start:.3f}s)", flush=True)
    print(f"{len(cases) - failures} passed, {failures} failed, {c.requests} Stage 4 harness HTTP requests", flush=True)
    if c.timed:
        print(f"Slowest standard request {c.max_standard:.3f}s. Slowest reset/import {c.max_transfer:.3f}s.", flush=True)
    return int(failures > 0)


if __name__ == "__main__":
    sys.exit(main())

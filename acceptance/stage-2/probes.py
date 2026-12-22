#!/usr/bin/env python3
"""Stage 2 black-box acceptance. Selected cases may reset the supplied services."""

import argparse
import sys
import time
from urllib.parse import urlsplit

from behavior import inherited_and_auth, plan_cases, races, risk_boundaries
from common import Client, await_healthy, launch
from dashboard import dashboard
from durability import crash_recovery, load, migration
from ecosystems import aliases_and_yanks, invalid_versions, version_order


CASES = {
    "inherited-and-auth": inherited_and_auth,
    "aliases-and-yanks": aliases_and_yanks,
    "version-order": version_order,
    "invalid-versions": invalid_versions,
    "risk-boundaries": risk_boundaries,
    "plan-cases": plan_cases,
    "races": races,
    "load": load,
    "migration": migration,
    "crash-recovery": crash_recovery,
    "dashboard": dashboard,
}
CORE = tuple(CASES)[:7]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True, help="Base URL of a disposable Stage 2 service.")
    parser.add_argument("--stage1-url", help="Base URL of a separate disposable Stage 1 service for real migration.")
    parser.add_argument("--case", action="append", choices=("core", *CASES),
                        help="Select a case. Repeat to run several. Defaults to core.")
    parser.add_argument("--timed", action="store_true", help="Enforce the 1s request and 10s reset/import deadlines.")
    parser.add_argument("--startup-command", help="Trusted command. Start Stage 2 and return.")
    parser.add_argument("--crash-restart-command",
                        help="Trusted command. Force-stop and restart Stage 2 with its database directory retained.")
    args = parser.parse_args()
    cases = list(dict.fromkeys(name for choice in args.case or ("core",)
                              for name in (CORE if choice == "core" else (choice,))))
    for value in filter(None, (args.url, args.stage1_url)):
        url = urlsplit(value)
        if url.scheme not in ("http", "https") or not url.netloc or url.query or url.fragment:
            parser.error("service URLs must be valid HTTP or HTTPS base URLs")
    if args.stage1_url and args.stage1_url.rstrip("/") == args.url.rstrip("/"):
        parser.error("Stage 1 and Stage 2 service URLs must be distinct")
    if "migration" in cases and not args.stage1_url:
        parser.error("migration requires --stage1-url")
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
                migration(c, args.stage1_url)
            elif name == "crash-recovery":
                crash_recovery(c, args.crash_restart_command, args.stage1_url)
            else:
                CASES[name](c)
        except Exception as error:
            failures += 1
            print(f"FAIL {name}: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
        else:
            print(f"PASS {name} ({time.monotonic() - start:.3f}s)", flush=True)
    print(f"{len(cases) - failures} passed, {failures} failed, {c.requests} Stage 2 harness HTTP requests", flush=True)
    if c.timed:
        print(f"Slowest standard request {c.max_standard:.3f}s. Slowest reset/import {c.max_transfer:.3f}s.", flush=True)
    return int(failures > 0)


if __name__ == "__main__":
    sys.exit(main())

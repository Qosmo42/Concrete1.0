#!/usr/bin/env python3
"""Independent Stage 1 black-box checks. Each selected case may reset the service."""

import argparse
import sys
import time
from urllib.parse import urlsplit

from client import Client, await_healthy
from contract import (
    exposure_lifecycle,
    plan_invariants,
    reset_and_permissions,
    risk_boundaries,
    token_and_replay,
    validation_and_clock,
)
from operations import concurrency, crash_recovery, launch, load, transfer


CASES = {
    "reset-and-permissions": reset_and_permissions,
    "validation-and-clock": validation_and_clock,
    "exposure-lifecycle": exposure_lifecycle,
    "risk-boundaries": risk_boundaries,
    "token-and-replay": token_and_replay,
    "plan-invariants": plan_invariants,
    "transfer": transfer,
    "concurrency": concurrency,
    "load": load,
    "crash-recovery": crash_recovery,
}
CORE = tuple(CASES)[:8]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True, help="Base URL of a disposable Stage 1 service")
    parser.add_argument("--case", action="append", choices=(*CASES, "core"),
                        help="Repeat to select cases. Defaults to core.")
    parser.add_argument("--timed", action="store_true", help="Enforce the 1s per-request and 10s reset/import limits.")
    parser.add_argument("--startup-command", help="Trusted local command that starts the service and returns.")
    parser.add_argument("--crash-restart-command",
                        help="Trusted local command that force-stops and restarts the same service and retains its disk.")
    args = parser.parse_args()
    url = urlsplit(args.url)
    if url.scheme not in ("http", "https") or not url.netloc or url.query or url.fragment:
        parser.error("--url must be an HTTP or HTTPS base URL")
    cases = list(dict.fromkeys(name for choice in args.case or ["core"]
                              for name in (CORE if choice == "core" else (choice,))))
    if "crash-recovery" in cases and not args.crash_restart_command:
        parser.error("crash-recovery requires --crash-restart-command")
    if "load" in cases and not args.timed:
        parser.error("load requires --timed to check the specified request deadlines")

    failures = 0
    client = Client(args.url, timed=args.timed)
    try:
        if args.startup_command:
            started = launch(args.startup_command, 60)
            duration = await_healthy(client, started=started)
            print(f"PASS startup: healthy in {duration:.3f}s", flush=True)
        else:
            await_healthy(client)
    except (AssertionError, OSError, ValueError, TimeoutError) as error:
        print(f"FAIL startup: {error}", file=sys.stderr, flush=True)
        return 1

    for name in cases:
        started = time.monotonic()
        try:
            if name == "crash-recovery":
                crash_recovery(client, args.crash_restart_command)
            else:
                CASES[name](client)
        except Exception as error:
            failures += 1
            print(f"FAIL {name}: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
        else:
            print(f"PASS {name} ({time.monotonic() - started:.3f}s)", flush=True)

    print(f"{len(cases) - failures} passed, {failures} failed, {client.requests} HTTP requests", flush=True)
    if args.timed:
        print(f"Slowest standard request {client.max_standard:.3f}s. "
              f"Slowest reset/import {client.max_transfer:.3f}s.", flush=True)
    return int(failures > 0)


if __name__ == "__main__":
    sys.exit(main())

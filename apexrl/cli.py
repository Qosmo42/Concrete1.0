"""Command-line entry point for APEXRL.

The CLI is the project's front door, so it carries a rule that the rest of the codebase
is built to respect: **a command must never report success it did not achieve.** A
subsystem that does not exist yet says so and exits non-zero, rather than printing a
green tick over an empty implementation. Someone scripting around this tool has to be
able to trust the exit code, and a stub that returns 0 is worse than no stub at all
because it silently converts "not built" into "worked fine".

The three subsystems that genuinely exist are wired for real and used to smoke-test the
project without the game running:

``apexrl config``     load and validate the real configuration bundles
``apexrl mock``       run the deterministic simulator through the racing state machine
``apexrl telemetry``  report the configured endpoint and which decoders are importable

The remaining commands (``train``, ``evaluate``, ``dashboard``) describe what is missing
and exit :data:`EXIT_NOT_IMPLEMENTED`.

Any number printed by ``apexrl mock`` is a *simulation* result. The simulator exists to
validate bookkeeping offline, so reporting it as F1 2021 performance would be a lie, and
every mock path here labels itself as such.
"""

from __future__ import annotations

import argparse
import json
import sys
from typing import Any, Callable, Sequence

import yaml

from apexrl import __version__
from apexrl.utils.config import BUNDLE_FILES, ConfigError, load_config
from apexrl.utils.logging_utils import get_logger, setup_logging
from apexrl.utils.paths import get_paths

#: Everything worked.
EXIT_OK = 0
#: The command ran and failed for a reportable reason (bad config, bad argument value).
EXIT_ERROR = 1
#: argparse's own "the user typed the command wrong" code.
EXIT_USAGE = 2
#: The subsystem this command drives is not implemented.
#:
#: Distinct from ``EXIT_ERROR`` on purpose: a caller must be able to tell "your setup is
#: broken" apart from "this feature does not exist yet", because only one of those is
#: worth retrying after a fix.
EXIT_NOT_IMPLEMENTED = 3

#: Subsystems that are not built yet, and the module each one will live in.
#: Kept as data so ``apexrl --help`` and the commands themselves cannot drift apart.
PENDING_SUBSYSTEMS: dict[str, str] = {
    "train": "apexrl.training",
    "evaluate": "apexrl.analysis",
    "dashboard": "apexrl.dashboard",
}

BANNER = "apexrl"

#: Module-level logger, matching the convention used across the package.
_log = get_logger(__name__)


class _Missing:
    """Sentinel for "this key is absent", distinct from a stored ``None``."""

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return "<missing>"


_MISSING = _Missing()


# --------------------------------------------------------------------- helpers


def _emit(data: Any, as_json: bool, stream=None) -> None:
    """Print a result as JSON or YAML so it can be piped into another tool."""
    stream = stream or sys.stdout
    if as_json:
        print(json.dumps(data, indent=2, sort_keys=True, default=str), file=stream)
    else:
        print(yaml.safe_dump(data, sort_keys=True, default_flow_style=False).rstrip(), file=stream)


def _pending(feature: str, stream=None) -> int:
    """Report an unimplemented subsystem honestly and return its exit code.

    States what is missing, where it will live, and what already works, so the message is
    a status report rather than a dead end.
    """
    stream = stream or sys.stdout
    module = PENDING_SUBSYSTEMS[feature]
    print(f"{BANNER} {feature}: NOT IMPLEMENTED", file=stream)
    print(f"  planned module : {module}", file=stream)
    print("  status         : this command does nothing yet and exits non-zero", file=stream)
    print("  available now  : apexrl config | apexrl mock | apexrl telemetry", file=stream)
    return EXIT_NOT_IMPLEMENTED


# --------------------------------------------------------------------- commands


def cmd_config(args: argparse.Namespace) -> int:
    """Load, validate and print a configuration bundle."""
    log = _log
    bundle = args.bundle

    try:
        config = load_config(bundle, use_defaults=not args.no_defaults)
    except ConfigError as exc:
        print(f"{BANNER} config: {exc}", file=sys.stderr)
        log.error("Configuration bundle %r failed to load: %s", bundle, exc)
        return EXIT_ERROR

    log.info("Loaded configuration bundle %r", bundle)

    if args.key:
        value = config.get_path(args.key, _MISSING)
        if value is _MISSING:
            print(
                f"{BANNER} config: no such key {args.key!r} in bundle {bundle!r}",
                file=sys.stderr,
            )
            return EXIT_ERROR
        print(value)
        return EXIT_OK

    if args.list_bundles:
        _emit(sorted(BUNDLE_FILES), as_json=False)
        return EXIT_OK

    if args.check:
        # validate_config already ran inside load_config; reaching here means it passed.
        print(f"{BANNER} config: bundle {bundle!r} is valid")
        return EXIT_OK

    _emit(config.as_dict(), as_json=args.json)
    return EXIT_OK


def cmd_mock(args: argparse.Namespace) -> int:
    """Run the deterministic simulator through the racing state machine.

    This is the honest end-to-end smoke test: no game, no network, deterministic output.
    """
    from apexrl.mock import MockDriver
    from apexrl.racing.state import RacingState
    from apexrl.tracks import TrackGeometry, make_curvature_provider

    log = _log
    geometry = TrackGeometry.stadium_loop(
        radius_m=args.radius_m,
        straight_m=args.straight_m,
        spacing_m=args.spacing_m,
    )
    provider = make_curvature_provider(geometry)
    state = RacingState(provider=provider)

    frames = MockDriver(geometry, dt_s=args.dt_s).run(args.steps)
    for frame in frames:
        state.update(frame)

    summary = state.summary()
    log.info("Mock run complete: %d frames, %d laps", len(frames), state.records.laps)

    result = {
        "mode": "MOCK - simulated, not F1 2021 telemetry",
        "track": geometry.name,
        "track_length_m": round(geometry.length_m, 3),
        "frames": len(frames),
        "summary": summary,
    }
    if args.json:
        _emit(result, as_json=True)
    else:
        print(f"{BANNER} mock: SIMULATION ONLY - these are not F1 2021 results")
        _emit(result, as_json=False)
    return EXIT_OK


def cmd_telemetry(args: argparse.Namespace) -> int:
    """Report the configured F1 2021 endpoint and which decoders are importable.

    This inspects and reports. It does not open a live session, and says so.
    """
    log = _log
    try:
        config = load_config("f1_2021")
    except ConfigError as exc:
        print(f"{BANNER} telemetry: {exc}", file=sys.stderr)
        return EXIT_ERROR

    # Probed by import rather than asserted, so this reports what is really on disk.
    components = {
        "packets": "apexrl.telemetry.f1_2021.packets",
        "parser": "apexrl.telemetry.f1_2021.parser",
        "synthetic": "apexrl.telemetry.f1_2021.synthetic",
        "udp_receiver": "apexrl.telemetry.udp_receiver",
    }
    available: dict[str, bool] = {}
    for label, module in components.items():
        try:
            __import__(module)
        except Exception:  # noqa: BLE001 - a broken optional component is a fact to report
            available[label] = False
        else:
            available[label] = True

    result = {
        "endpoint": {
            "ip": config.get_path("telemetry.ip"),
            "port": config.get_path("telemetry.port"),
            "send_rate_hz": config.get_path("telemetry.send_rate_hz"),
            "player_car_index": config.get_path("telemetry.player_car_index"),
        },
        "components": available,
        "live_session": "not implemented - this command reports status only",
        "note": (
            "Decoders above can be exercised offline against recorded or synthetic "
            "packets. No live capture, control session or AI engagement is wired up."
        ),
    }
    log.info("Reporting telemetry endpoint %s:%s", result["endpoint"]["ip"], result["endpoint"]["port"])
    _emit(result, as_json=args.json)
    return EXIT_OK


def cmd_train(args: argparse.Namespace) -> int:
    """Training loop - not implemented."""
    return _pending("train")


def cmd_evaluate(args: argparse.Namespace) -> int:
    """Post-lap analysis - not implemented."""
    return _pending("evaluate")


def cmd_dashboard(args: argparse.Namespace) -> int:
    """Live dashboard - not implemented."""
    return _pending("dashboard")


class _Missing:
    """Sentinel for "this key is absent", distinct from a stored ``None``."""

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return "<missing>"


_MISSING = _Missing()


# ----------------------------------------------------------------------- parser


def _add_common_flags(parser: argparse.ArgumentParser) -> None:
    """Add the flags that must work both before *and* after the subcommand.

    ``--json`` reads naturally in either position (``apexrl --json mock`` and
    ``apexrl mock --json``), and argparse does not inherit parent flags into
    subparsers. Re-declaring it here is the fix, but a plain re-declaration is a trap:
    the subparser's default would overwrite a value already parsed from the global
    position, so ``apexrl --json mock`` would silently print YAML. ``SUPPRESS`` means
    "only set the attribute if the user actually passed the flag", which makes the two
    positions agree instead of fighting.
    """
    parser.add_argument(
        "--json",
        action="store_true",
        default=argparse.SUPPRESS,
        help="Emit machine-readable JSON instead of YAML.",
    )


def build_parser() -> argparse.ArgumentParser:
    """Build the argument parser. Kept separate so tests can introspect it."""
    parser = argparse.ArgumentParser(
        prog=BANNER,
        description="APEXRL - self-improving F1 2021 driving research platform.",
        epilog=(
            "Commands marked NOT IMPLEMENTED exit with code "
            f"{EXIT_NOT_IMPLEMENTED}. They never report success."
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--version", action="version", version=f"{BANNER} {__version__}")
    parser.add_argument(
        "--log-level",
        default="INFO",
        choices=["DEBUG", "INFO", "WARNING", "ERROR"],
        help="Console/file log level (default: INFO).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit machine-readable JSON instead of YAML.",
    )

    sub = parser.add_subparsers(dest="command", metavar="<command>")

    # -- config
    p_config = sub.add_parser(
        "config",
        help="Load, validate and print a configuration bundle.",
        description="Load a configuration bundle from config/ and print it.",
    )
    _add_common_flags(p_config)
    p_config.add_argument(
        "bundle",
        nargs="?",
        default="default",
        help="Bundle name (default: default).",
    )
    p_config.add_argument("--key", help="Print a single dotted key, e.g. telemetry.port.")
    p_config.add_argument(
        "--list-bundles", action="store_true", help="List available bundle names and exit."
    )
    p_config.add_argument(
        "--check", action="store_true", help="Validate only; print nothing but the verdict."
    )
    p_config.add_argument(
        "--no-defaults",
        action="store_true",
        help="Fail instead of falling back to built-in defaults when a file is missing.",
    )
    p_config.set_defaults(func=cmd_config)

    # -- mock
    p_mock = sub.add_parser(
        "mock",
        help="Run the deterministic simulator through the racing state machine.",
        description=(
            "Run the offline simulator end to end. Output is SIMULATED and is never "
            "F1 2021 performance."
        ),
    )
    _add_common_flags(p_mock)
    p_mock.add_argument("--steps", type=int, default=4000, help="Frames to simulate (default: 4000).")
    p_mock.add_argument("--dt-s", type=float, default=0.05, dest="dt_s", help="Frame step, seconds.")
    p_mock.add_argument("--radius-m", type=float, default=100.0, dest="radius_m", help="Corner radius.")
    p_mock.add_argument("--straight-m", type=float, default=200.0, dest="straight_m", help="Straight length.")
    p_mock.add_argument("--spacing-m", type=float, default=2.0, dest="spacing_m", help="Geometry sample spacing.")
    p_mock.set_defaults(func=cmd_mock)

    # -- telemetry
    p_tel = sub.add_parser(
        "telemetry",
        help="Report the F1 2021 endpoint and decoder availability.",
        description="Report telemetry configuration and component status. Does not capture live.",
    )
    _add_common_flags(p_tel)
    p_tel.set_defaults(func=cmd_telemetry)

    # -- pending commands, registered so they exist and are discoverable
    for name, help_text in (
        ("train", "Train the driving policy (not implemented)."),
        ("evaluate", "Analyse recorded laps (not implemented)."),
        ("dashboard", "Serve the live telemetry dashboard (not implemented)."),
    ):
        p = sub.add_parser(
            name,
            help=help_text,
            description=(
                f"{help_text} Reports the missing subsystem and exits with code "
                f"{EXIT_NOT_IMPLEMENTED}."
            ),
        )
        _add_common_flags(p)
        p.set_defaults(func={"train": cmd_train, "evaluate": cmd_evaluate, "dashboard": cmd_dashboard}[name])

    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point. Returns the process exit code."""
    parser = build_parser()
    args = parser.parse_args(argv)

    # Logging is set up before any command body runs, so a failure inside a command is
    # still captured. force=True because main() may run several times in one process
    # under test.
    setup_logging(level=args.log_level, force=True)
    log = _log

    if not getattr(args, "func", None):
        parser.print_help()
        return EXIT_USAGE

    paths = get_paths()
    log.debug("Project root: %s", paths.root)

    func: Callable[[argparse.Namespace], int] = args.func
    try:
        return func(args)
    except KeyboardInterrupt:  # pragma: no cover - interactive only
        print("\ninterrupted", file=sys.stderr)
        return 130


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())

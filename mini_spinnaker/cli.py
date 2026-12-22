"""Command line interface for Mini Spinnaker."""

from __future__ import annotations

import argparse
import json
import signal
import sys
import threading
from pathlib import Path

from . import __version__
from .cloud import Cloud
from .config import (
    DEFAULT_DB,
    DEFAULT_HEALTH_DELAY,
    DEFAULT_HOST,
    DEFAULT_POLL_INTERVAL,
    DEFAULT_PORT,
    DEFAULT_WORKERS,
)
from .db import Database
from .errors import ConfigError, MiniSpinnakerError
from .executor import Executor
from .pipelines import normalize_pipeline
from .seed import seed_demo
from .server import MiniSpinnakerServer
from .store import Store


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="mini-spinnaker",
        description="Clean-room local mini continuous-delivery platform",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)

    server = sub.add_parser("server", help="run the API and browser console")
    server.add_argument("--host", default=DEFAULT_HOST)
    server.add_argument("--port", type=int, default=DEFAULT_PORT)
    server.add_argument("--db", default=DEFAULT_DB)
    server.add_argument("--health-delay", type=float, default=DEFAULT_HEALTH_DELAY)
    server.add_argument("--poll-interval", type=float, default=DEFAULT_POLL_INTERVAL)
    server.add_argument("--workers", type=int, default=DEFAULT_WORKERS)
    server.add_argument(
        "--allow-non-loopback",
        action="store_true",
        help="danger: bind a non-loopback address; the service has no authentication",
    )

    seed = sub.add_parser("seed-demo", help="create demo application, resources, and pipelines")
    seed.add_argument("--db", default=DEFAULT_DB)
    seed.add_argument("--app", default="shop")

    validate = sub.add_parser("validate-pipeline", help="validate a pipeline JSON document")
    validate.add_argument("file", nargs="?", help="JSON file (default: stdin)")
    return parser


def _run_server(args: argparse.Namespace) -> int:
    try:
        server = MiniSpinnakerServer(
            host=args.host,
            port=args.port,
            db_path=args.db,
            health_delay=args.health_delay,
            poll_interval=args.poll_interval,
            workers=args.workers,
            allow_non_loopback=args.allow_non_loopback,
        )
    except ConfigError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    print(f"Mini Spinnaker listening on {server.base_url}", flush=True)
    print(f"Database: {args.db}", flush=True)

    stop_requested = threading.Event()

    def request_stop(signum, frame) -> None:
        if stop_requested.is_set():
            return
        stop_requested.set()
        threading.Thread(target=server.shutdown, daemon=True).start()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            signal.signal(sig, request_stop)
        except ValueError:
            pass
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.shutdown()
    return 0


def _run_seed(args: argparse.Namespace) -> int:
    db = Database(args.db)
    store = Store(db)
    cloud = Cloud(store)
    executor = Executor(store, cloud)
    try:
        summary = seed_demo(cloud, executor, app=args.app)
    except MiniSpinnakerError as exc:
        print(f"error: {exc.message}", file=sys.stderr)
        return 1
    finally:
        executor.stop()
        db.close()
    print(f"Seeded demo application '{summary['application']}' in {args.db}")
    print(f"  Load balancer: {summary['loadBalancer']}")
    print(f"  Firewall: {summary['firewall']}")
    for key, info in summary["pipelines"].items():
        extra = ""
        if info.get("webhookToken"):
            extra = f" (webhook: POST /api/v1/webhooks/{info['webhookToken']})"
        print(f"  Pipeline {info['name']}: {info['id']}{extra}")
    return 0


def _run_validate(args: argparse.Namespace) -> int:
    try:
        if args.file:
            raw = Path(args.file).read_text(encoding="utf-8")
        else:
            raw = sys.stdin.read()
        data = json.loads(raw)
    except OSError as exc:
        print(f"error: cannot read pipeline file: {exc}", file=sys.stderr)
        return 1
    except json.JSONDecodeError as exc:
        print(f"error: invalid JSON: {exc}", file=sys.stderr)
        return 1
    try:
        normalized = normalize_pipeline(data, generate_tokens=True)
    except MiniSpinnakerError as exc:
        print(f"error: {exc.message}", file=sys.stderr)
        return 1
    print(json.dumps({"valid": True, **normalized}, indent=2))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)
    if args.command == "server":
        return _run_server(args)
    if args.command == "seed-demo":
        return _run_seed(args)
    if args.command == "validate-pipeline":
        return _run_validate(args)
    parser.print_help()
    return 2


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())

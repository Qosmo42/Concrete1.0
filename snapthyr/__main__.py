"""Snapthyr command line. Invoke with python -m snapthyr --help."""

import argparse
import json
import logging
import os
import sys
import threading
import webbrowser
from contextlib import contextmanager
from pathlib import Path

from .agent.backup import BackupAgent
from .agent.manifest import MAGIC_CATALOG, unpack
from .agent.restore import RestoreEngine
from .agent.scheduler import tick
from .agent.verify import verify_job, verify_sample
from .config import Config
from .runtime import Runtime
from .service import costs, exercise, initialize
from .storage.provision import Provisioner, export_documents


@contextmanager
def single_agent(home):
    """Avoid concurrent writers sharing a catalogue and encryption namespace."""
    home.mkdir(exist_ok=True, parents=True, mode=0o700)
    with (home / "agent.lock").open("a+b") as f:
        f.seek(0)
        try:
            if os.name == "nt":
                import msvcrt

                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise RuntimeError(
                "An agent is running for this workspace. Use the open console or stop it first."
            ) from exc
        yield


def output(value):
    print(json.dumps(value, indent=2, default=str))


def main(argv=None):
    parser = argparse.ArgumentParser(description="Snapthyr backup and recovery agent")
    parser.add_argument("--home", type=Path, help="Separate configuration, keys and catalogue directory")
    sub = parser.add_subparsers(dest="action")
    serve = sub.add_parser("serve", help="Start the console and scheduler")
    serve.add_argument("--port", type=int, default=8371)
    serve.add_argument("--open", action="store_true")
    for k in ["init", "tick", "status", "health", "sync"]:
        sub.add_parser(k)
    add = sub.add_parser("add")
    add.add_argument("name")
    add.add_argument("path", type=Path)
    add.add_argument("--sqlite", action="store_true")
    add.add_argument("--tier", type=int, choices=(1, 2, 3), default=2)
    backup = sub.add_parser("backup")
    backup.add_argument("name")
    backup.add_argument("--kind", choices=("full", "incremental", "differential"))
    verify = sub.add_parser("verify")
    targets = verify.add_mutually_exclusive_group()
    targets.add_argument("--job", type=int)
    targets.add_argument("--latest", action="store_true", help="Check every source's most recent point")
    verify.add_argument("--replica", action="store_true")
    restore = sub.add_parser("restore")
    restore.add_argument("name")
    restore.add_argument("output", type=Path)
    restore.add_argument("--job", type=int)
    restore.add_argument("--at", help="UTC date/time in ISO 8601 format")
    restore.add_argument("--path", action="append")
    restore.add_argument("--replica", action="store_true")
    recover = sub.add_parser("recover-catalog")
    recover.add_argument("output", type=Path)
    recover.add_argument("--replica", action="store_true")
    drill = sub.add_parser("drill")
    drill.add_argument("tier", type=int, choices=(1, 2, 3))
    cost = sub.add_parser("cost")
    cost.add_argument("--gb", type=int, default=10000)
    infra = sub.add_parser("provision")
    infra.add_argument("--apply", action="store_true")
    infra.add_argument("--dry-run", action="store_true")
    infra.add_argument("--export", type=Path)
    dr = sub.add_parser("deploy-dr")
    dr.add_argument("--apply", action="store_true")
    dr.add_argument("--activate", action="store_true")
    args = parser.parse_args(argv or sys.argv[1:] or ["serve"])
    cfg = Config.load(args.home)
    cmd = args.action
    if cfg.backend not in ("local", "aws"):
        parser.error("Select local or aws in config.json")
    if cmd == "cost":
        return output(costs(args.gb))
    if cmd in ("provision", "deploy-dr"):
        if getattr(args, "dry_run", False) and args.apply:
            parser.error("Choose one of --dry-run or --apply")
        if args.apply and (
            "replace-me" in cfg.primary_bucket
            or "replace-me" in cfg.dr_bucket
            or cfg.backend != "aws"
            or cfg.primary_bucket == "dr-backup-primary"
            or cfg.dr_bucket == "dr-backup-replica"
        ):
            parser.error("Configure a dedicated AWS workspace and unique bucket names before applying")
        if cmd == "deploy-dr":
            from .dr.deploy import deploy

            return output(deploy(cfg, args.apply, args.activate))
        if args.export:
            output(export_documents(cfg, args.export))
        return output(Provisioner(cfg, dry_run=not args.apply).run())
    with single_agent(cfg.home_path):
        if cmd == "init":
            if not cfg.config_path.exists():
                cfg.save()
            print(cfg.config_path)
        rt = Runtime(cfg, recovery=cmd == "recover-catalog")
        try:
            if cmd == "recover-catalog":
                store = rt.replica() if args.replica else rt.primary("restore")
                data, ctx = unpack(MAGIC_CATALOG, store.get_object("catalog/latest.cbc"), rt.kms)
                if not data.startswith(b"SQLite format 3\0"):
                    raise ValueError("Unexpected catalogue format")
                with args.output.open("xb") as f:
                    f.write(data)
                return output(ctx)
            initialize(rt)
            if cmd in ("serve", None):
                from waitress import create_server

                from .web import create_app

                app = create_app(rt)
                options = {
                    "host": "127.0.0.1",
                    "threads": 6,
                    "max_request_body_size": 257 * 1024**2,
                }
                try:
                    try:
                        server = create_server(app, port=getattr(args, "port", 8371), **options)
                    except OSError:
                        # Windows and other services can reserve particular ports.
                        server = create_server(app, port=0, **options)
                    url = f"http://127.0.0.1:{server.effective_port}/"
                    print("Snapthyr is available at", url, flush=True)
                    if getattr(args, "open", False):
                        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
                    server.run()
                finally:
                    app.stop_event.set()
                    app.worker.pool.shutdown(wait=True)
            elif cmd == "health":
                from .health import health

                result = health(rt)
                output(result)
                if not result["ok"]:
                    raise SystemExit(1)
            elif cmd == "status":
                output(rt.catalog.stats())
            elif cmd == "add":
                from .service import register

                p = next(p for p in rt.catalog.policies() if p["tier"] == args.tier)
                output(
                    register(
                        rt,
                        dict(
                            name=args.name,
                            kind="sqlite" if args.sqlite else "files",
                            path=str(args.path.resolve()),
                            policy=p["id"],
                        ),
                    )
                )
            elif cmd == "backup":
                output(vars(BackupAgent(rt).run(args.name, args.kind, True)))
                if rt.local:
                    if rt.cloud.process_replication().get("blocked"):
                        raise SystemExit(1)
                if rt.catalog.setting("catalog_copy_error"):
                    raise SystemExit(1)
            elif cmd == "verify":
                if args.latest:
                    results = []
                    for source in rt.catalog.sources():
                        point = rt.catalog.last_job(source["id"])
                        try:
                            if not point:
                                raise ValueError("No retained restore point")
                            checked = verify_job(rt, point["id"], replica_only=args.replica)
                            results.append(
                                {
                                    "source": source["name"],
                                    "job": point["id"],
                                    "healthy": checked.healthy,
                                    **vars(checked),
                                }
                            )
                        except Exception as exc:
                            results.append(
                                {"source": source["name"], "healthy": False, "error": str(exc)}
                            )
                    output(results)
                    if not results or not all(item["healthy"] for item in results):
                        raise SystemExit(1)
                    return
                if args.replica and not args.job:
                    parser.error("Select a job to verify the replica")
                result = (
                    verify_job(rt, args.job, replica_only=args.replica)
                    if args.job
                    else verify_sample(rt, 25)
                )
                output(vars(result))
                if not result.healthy:
                    raise SystemExit(1)
            elif cmd == "restore":
                from .clock import iso, parse_iso

                args.output.mkdir(parents=True, exist_ok=False)
                result = RestoreEngine(rt).restore(
                    args.name,
                    args.output,
                    args.job,
                    at=iso(parse_iso(args.at)) if args.at else None,
                    paths=args.path,
                    replica_only=args.replica,
                )
                output(vars(result))
                if not result.ok:
                    raise SystemExit(1)
            elif cmd == "tick":
                report = tick(rt)
                output(report)
                if (
                    any(j["status"] == "failed" for j in report["backups"])
                    or report["rpo_breaches"]
                    or (report["replication"] and report["replication"].get("blocked"))
                    or any("error" in r for r in report["drills"])
                    or rt.catalog.setting("catalog_copy_error")
                    or (report["verify"] and report["verify"]["failed"])
                ):
                    raise SystemExit(1)
            elif cmd == "sync":
                from .sqlsync import sync_to_sql

                output(sync_to_sql(rt.catalog, cfg.database_url))
            elif cmd == "drill":
                print(exercise(rt, args.tier, "cli"))
        finally:
            rt.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.WARNING)
    main()

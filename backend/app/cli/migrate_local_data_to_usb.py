from __future__ import annotations

import argparse
import json
from collections.abc import Sequence
from pathlib import Path

from app.portable.migration import migrate_local_data
from app.portable.paths import PortablePaths


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="migrate-local-data-to-usb")
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--mount-root", type=Path, required=True)
    parser.add_argument(
        "--destination",
        default="vault/data/audio",
        choices=["vault/data/audio", "vault/state", "vault/backups"],
    )
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--confirm-test-data-only",
        action="store_true",
        help="Required safety confirmation for the current delivery scope.",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    report = migrate_local_data(
        source=args.source,
        paths=PortablePaths(args.mount_root),
        destination=args.destination,
        dry_run=args.dry_run,
        confirmed_test_data_only=args.confirm_test_data_only,
    )
    print(json.dumps(report.as_dict(), ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()

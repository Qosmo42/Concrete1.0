from __future__ import annotations

import argparse
import asyncio
import getpass
import json
from collections.abc import Sequence
from typing import Any
from uuid import NAMESPACE_URL, UUID, uuid5

from pydantic import BaseModel

from app.core.config import Settings, get_settings
from app.db.database import Database
from app.models.enums import Classification
from app.portable.device import WindowsRemovableDeviceProbe
from app.portable.runtime import PortableRuntimeGuard
from app.services.access import AccessContext, ActorRole
from app.services.backup import BackupService


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="knowledge-vault-backup",
        description="Manage encrypted Knowledge Vault backup packages.",
    )
    parser.add_argument("--vault-id", type=UUID, help="Required in dev_local mode")
    parser.add_argument("--actor-id", type=UUID, help="Required in dev_local mode")
    subparsers = parser.add_subparsers(dest="command", required=True)
    subparsers.add_parser("create")
    list_parser = subparsers.add_parser("list")
    list_parser.add_argument("--limit", type=int, default=20, choices=range(1, 101))
    list_parser.add_argument("--cursor")
    for name in ("verify", "restore-preview"):
        action = subparsers.add_parser(name)
        action.add_argument("backup_id", type=UUID)
    restore = subparsers.add_parser("restore")
    restore.add_argument("backup_id", type=UUID)
    restore.add_argument("--preview-token", required=True)
    restore.add_argument("--confirm", action="store_true")
    delete = subparsers.add_parser("delete")
    delete.add_argument("backup_id", type=UUID)
    delete.add_argument("--confirm", action="store_true")
    return parser


def _context(
    args: argparse.Namespace,
    *,
    settings: Settings,
    guard: PortableRuntimeGuard,
) -> AccessContext:
    snapshot = guard.validate_now()
    guard.apply_storage_paths()
    if settings.runtime_mode == "usb_license":
        if snapshot.vault_id is None or snapshot.device_id is None:
            raise SystemExit("licensed USB identity is unavailable")
        vault_id = UUID(snapshot.vault_id)
        actor_id = uuid5(
            NAMESPACE_URL,
            f"knowledge-vault:{snapshot.device_id}:backup-cli",
        )
    else:
        if args.vault_id is None or args.actor_id is None:
            raise SystemExit("--vault-id and --actor-id are required in dev_local mode")
        vault_id = args.vault_id
        actor_id = args.actor_id
    return AccessContext(
        vault_id=vault_id,
        actor_id=actor_id,
        actor_role=ActorRole.OWNER,
        project_id=None,
        classification_ceiling=Classification.L3,
        request_id="backup-cli",
    )


def _password(*, confirm: bool = False) -> str:
    value = getpass.getpass("Backup password: ")
    if len(value) < (12 if confirm else 1):
        raise SystemExit("backup password is too short")
    if confirm and getpass.getpass("Confirm backup password: ") != value:
        raise SystemExit("backup passwords do not match")
    return value


def _jsonable(value: BaseModel) -> dict[str, Any]:
    return value.model_dump(mode="json")


async def _run(args: argparse.Namespace) -> dict[str, Any]:
    settings = get_settings()
    database = Database(settings.database_url)
    guard = PortableRuntimeGuard(
        settings=settings,
        probe=WindowsRemovableDeviceProbe(),
    )
    context = _context(args, settings=settings, guard=guard)
    service = BackupService()
    try:
        async with database.session() as session:
            if args.command == "create":
                result = await service.create(
                    session,
                    database=database,
                    settings=settings,
                    guard=guard,
                    context=context,
                    password=_password(confirm=True),
                )
            elif args.command == "list":
                result = await service.list(
                    session,
                    context=context,
                    limit=args.limit,
                    cursor=args.cursor,
                )
            elif args.command == "verify":
                result = await service.verify(
                    session,
                    context=context,
                    backup_id=args.backup_id,
                    password=_password(),
                    settings=settings,
                    guard=guard,
                )
            elif args.command == "restore-preview":
                result = await service.preview_restore(
                    session,
                    context=context,
                    backup_id=args.backup_id,
                    password=_password(),
                    settings=settings,
                    guard=guard,
                )
            elif args.command == "restore":
                result = await service.restore(
                    session,
                    database=database,
                    context=context,
                    backup_id=args.backup_id,
                    password=_password(),
                    preview_token=args.preview_token,
                    confirmed=args.confirm,
                    settings=settings,
                    guard=guard,
                )
            else:
                result = await service.delete(
                    session,
                    context=context,
                    backup_id=args.backup_id,
                    confirmed=args.confirm,
                    settings=settings,
                    guard=guard,
                )
        return _jsonable(result)
    finally:
        await database.dispose()


def main(argv: Sequence[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    print(json.dumps(asyncio.run(_run(args)), ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()

from __future__ import annotations

import argparse
import asyncio
import getpass
import sys
from collections.abc import Sequence

import sqlalchemy as sa

from app.core.config import get_settings
from app.db.database import Database
from app.models.dev_auth import DevUser
from app.services.dev_auth import hash_password, normalize_username


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="create-dev-user")
    parser.add_argument("--username", required=True)
    parser.add_argument("--role", choices=["owner", "project_member"], default="owner")
    parser.add_argument(
        "--password-stdin",
        action="store_true",
        help="Read one password line from standard input instead of an interactive prompt.",
    )
    return parser


async def create_user(username: str, password: str, role: str) -> str:
    settings = get_settings()
    if settings.runtime_mode != "dev_local" or settings.environment not in {
        "development",
        "test",
    }:
        raise RuntimeError("create-dev-user is available only in dev_local mode")
    normalized = normalize_username(username)
    password_hash = hash_password(password)
    database = Database(settings.database_url, echo=False)
    try:
        async with database.session() as session:
            exists = await session.scalar(
                sa.select(DevUser.id).where(DevUser.username == normalized)
            )
            if exists is not None:
                raise ValueError("development username already exists")
            user = DevUser(
                username=normalized,
                password_hash=password_hash,
                role=role,
                enabled=True,
            )
            session.add(user)
            await session.commit()
            return str(user.id)
    finally:
        await database.dispose()


def main(argv: Sequence[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    if args.password_stdin:
        password = sys.stdin.readline().rstrip("\r\n")
    else:
        password = getpass.getpass("Password: ")
        confirmation = getpass.getpass("Confirm password: ")
        if password != confirmation:
            raise SystemExit("password confirmation does not match")
    # psycopg's asynchronous PostgreSQL driver is incompatible with the
    # default Proactor loop on Windows.  Keep this CLI consistent with the
    # API and worker entry points so local development users can be created
    # on supported Windows installations.
    if sys.platform == "win32":
        with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
            user_id = runner.run(create_user(args.username, password, args.role))
    else:
        user_id = asyncio.run(create_user(args.username, password, args.role))
    print(f"development user created: {user_id}")


if __name__ == "__main__":
    main()

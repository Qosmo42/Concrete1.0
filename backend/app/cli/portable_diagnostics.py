from __future__ import annotations

import argparse
import asyncio
from collections.abc import Sequence

from app.core.config import Settings
from app.portable.diagnostics import run_portable_diagnostics, safe_diagnostic_json
from app.portable.runtime import build_runtime_guard
from app.secrets.providers import SecretProviderError, hydrate_runtime_secrets


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="portable-diagnostics")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--skip-database", action="store_true")
    return parser


async def _run(argv: Sequence[str] | None) -> int:
    args = build_parser().parse_args(argv)
    settings = Settings()
    try:
        hydrate_runtime_secrets(settings)
    except SecretProviderError:
        # Individual configuration checks below report only configured/unconfigured.
        pass
    report = await run_portable_diagnostics(
        settings=settings,
        guard=build_runtime_guard(settings),
        api_host=args.host,
        api_port=args.port,
        check_database=not args.skip_database,
    )
    print(safe_diagnostic_json(report))
    return 0 if report.status == "ok" else 1


def main(argv: Sequence[str] | None = None) -> None:
    raise SystemExit(asyncio.run(_run(argv)))


if __name__ == "__main__":
    main()

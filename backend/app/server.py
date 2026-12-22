from __future__ import annotations

import argparse
from collections.abc import Sequence

import uvicorn

from app.core.event_loop import server_loop_factory


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Run the Knowledge Vault API service")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument(
        "--reload",
        action="store_true",
        help="Reload the API process when source files change (development only)",
    )
    parser.add_argument(
        "--log-level",
        choices=("critical", "error", "warning", "info", "debug", "trace"),
        default="info",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    options: dict[str, object] = {
        "host": args.host,
        "port": args.port,
        "reload": args.reload,
        "workers": 1,
        "log_level": args.log_level,
    }
    loop_factory = server_loop_factory()
    if loop_factory is not None:
        options["loop"] = loop_factory

    # The import string is required by Uvicorn's reload supervisor.  Uvicorn
    # passes the configured loop factory to both the normal and reload child
    # process, while retaining its default loop choice on non-Windows systems.
    uvicorn.run("app.main:app", **options)  # type: ignore[arg-type]


if __name__ == "__main__":
    main()

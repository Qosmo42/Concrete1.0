"""Run the API with ``python -m backend`` (development convenience)."""

from __future__ import annotations

import os

import uvicorn


def main() -> None:
    host = os.environ.get("APIXTRACT_HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", os.environ.get("APIXTRACT_PORT", "8000")))
    uvicorn.run("backend.main:app", host=host, port=port, reload=False, log_level="info")


if __name__ == "__main__":
    main()

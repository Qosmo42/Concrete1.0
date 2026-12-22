"""Run only on loopback. Remote volunteers can use an SSH tunnel."""

import uvicorn
from fastapi import FastAPI

from .routes import create_router

HOST = "127.0.0.1"
PORT = 8765
ORIGIN = f"http://{HOST}:{PORT}"


def local_participant():
    # This example has no accounts. A random per-tab token isolates each trial.
    return "loopback"


def build_app():
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.include_router(create_router(origin=ORIGIN, participant=local_participant))
    return app


if __name__ == "__main__":
    print(f"Keyprint server trial  {ORIGIN}/keyprint/  |  CTRL+C to stop", flush=True)
    uvicorn.run(
        build_app(),
        host=HOST,
        port=PORT,
        access_log=False,
        proxy_headers=False,
        server_header=False,
    )

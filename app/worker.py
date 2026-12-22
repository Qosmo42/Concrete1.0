"""Worker entrypoint: `python -m app.worker`."""
from __future__ import annotations

import functools
import logging
import os
import signal
import threading

from .agent.client import FakeClient, make_client
from .agent.runner import Runner
from .config import Settings
from .db import init_db, make_engine, session_scope
from .notify import Notifier


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    settings = Settings.from_env()
    engine = make_engine(settings.db_path)
    init_db(engine)
    settings.uploads_dir.mkdir(parents=True, exist_ok=True)
    use_real = os.environ.get("USE_REAL_CLAUDE", "1" if not settings.debug else "") in ("1", "true", "yes")
    client = make_client(settings) if use_real else FakeClient([])
    if not use_real:
        logging.warning("DEBUG without USE_REAL_CLAUDE=1: using FakeClient; tasks will fail immediately")
    runner = Runner(client, settings, functools.partial(session_scope, engine), Notifier(settings))
    stop = threading.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: stop.set())
    logging.info("worker started (model=%s)", settings.model)
    runner.loop(stop)
    logging.info("worker stopped")


if __name__ == "__main__":
    main()

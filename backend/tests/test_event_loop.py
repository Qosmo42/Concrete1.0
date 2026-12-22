from __future__ import annotations

import asyncio
import importlib
import sys
from collections.abc import Coroutine
from typing import Any

from uvicorn import Config

from app import server
from app.core.event_loop import server_loop_factory
from app.workers import __main__ as worker_entry


def test_windows_returns_selector_event_loop_factory() -> None:
    factory = server_loop_factory("win32")

    assert factory is not None
    loop = factory()
    try:
        assert isinstance(loop, asyncio.SelectorEventLoop)
    finally:
        loop.close()


def test_non_windows_keeps_uvicorn_default_loop() -> None:
    assert server_loop_factory("linux") is None
    assert server_loop_factory("darwin") is None


def test_repeated_loop_selection_has_no_global_side_effect() -> None:
    original_policy = asyncio.get_event_loop_policy()

    assert server_loop_factory("win32") is server_loop_factory("win32")
    assert asyncio.get_event_loop_policy() is original_policy


def test_api_import_does_not_change_non_windows_policy(monkeypatch: Any) -> None:
    import app.main

    original_policy = asyncio.get_event_loop_policy()
    monkeypatch.setattr(sys, "platform", "linux")

    importlib.reload(app.main)

    assert asyncio.get_event_loop_policy() is original_policy


def test_server_passes_selector_factory_to_uvicorn_on_windows(monkeypatch: Any) -> None:
    captured: dict[str, object] = {}
    monkeypatch.setattr(server, "server_loop_factory", lambda: server_loop_factory("win32"))
    monkeypatch.setattr(
        server.uvicorn,
        "run",
        lambda app, **kwargs: captured.update(app=app, **kwargs),
    )

    server.main([])

    assert captured["app"] == "app.main:app"
    assert captured["workers"] == 1
    loop_factory = captured["loop"]
    assert callable(loop_factory)
    loop = loop_factory()
    try:
        assert isinstance(loop, asyncio.SelectorEventLoop)
    finally:
        loop.close()


def test_uvicorn_config_uses_windows_selector_factory() -> None:
    factory = server_loop_factory("win32")
    assert factory is not None

    config = Config("app.main:app", loop=factory)

    assert config.get_loop_factory() is factory


def test_server_omits_loop_override_off_windows(monkeypatch: Any) -> None:
    captured: dict[str, object] = {}
    monkeypatch.setattr(server, "server_loop_factory", lambda: None)
    monkeypatch.setattr(
        server.uvicorn,
        "run",
        lambda app, **kwargs: captured.update(app=app, **kwargs),
    )

    server.main(["--reload"])

    assert captured["reload"] is True
    assert "loop" not in captured


def test_worker_entry_retains_selector_runner_on_windows(monkeypatch: Any) -> None:
    captured: dict[str, object] = {}

    class RecordingRunner:
        def __init__(self, *, loop_factory: object) -> None:
            captured["loop_factory"] = loop_factory

        def __enter__(self) -> RecordingRunner:
            return self

        def __exit__(self, *args: object) -> None:
            return None

        def run(self, coroutine: Coroutine[Any, Any, Any]) -> None:
            coroutine.close()

    monkeypatch.setattr(worker_entry.sys, "platform", "win32")
    monkeypatch.setattr(worker_entry.asyncio, "Runner", RecordingRunner)

    worker_entry.main()

    assert captured["loop_factory"] is asyncio.SelectorEventLoop

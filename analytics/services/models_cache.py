"""Loads deployed models lazily and caches them in memory."""
from __future__ import annotations

import threading

from django.conf import settings

from ml import customers, forecasting

from . import queries

_cache: dict = {}
_lock = threading.Lock()


def clear():
    with _lock:
        _cache.clear()


def forecaster(name: str):
    key = ("fc", queries.data_version(), name)
    with _lock:
        if key not in _cache:
            _cache[key] = forecasting.load_deployed(name, settings.MODEL_DIR)
        return _cache[key]


def spend_model(name: str):
    key = ("sp", queries.data_version(), name)
    with _lock:
        if key not in _cache:
            _cache[key] = customers.load_spend_model(name, settings.MODEL_DIR)
        return _cache[key]

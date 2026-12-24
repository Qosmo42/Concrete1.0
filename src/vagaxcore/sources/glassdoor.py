"""Glassdoor job source (via optional python-jobspy)."""
from __future__ import annotations

from typing import Any

from vagaxcore.sources.jobspy_boards import fetch_site


def fetch(config: dict[str, Any]) -> list[dict[str, Any]]:
    return fetch_site(config, "glassdoor")

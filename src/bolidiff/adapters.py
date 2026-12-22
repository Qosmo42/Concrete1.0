"""Offline example, local HTTP sandbox, and optional Sarvam import."""

import json
import re
from http.client import HTTPConnection
from pathlib import Path
from urllib.parse import urlsplit


def booking(transcript: str, *, fixed: bool = False) -> dict:
    """Toy agent for a known-month appointment. Only day numerals are supported."""
    days = [
        int(n)
        for n in re.findall(r"(?<!\d)\d{1,2}(?!\d)", transcript)
        if 1 <= int(n) <= 31
    ]
    return {"day": days[-1 if fixed else 0] if days else None}


def local_agent(url: str):
    target = urlsplit(url)
    if (
        target.scheme != "http"
        or target.hostname not in ("127.0.0.1", "localhost", "::1")
        or target.username is not None
        or target.password is not None
        or target.query
        or target.fragment
    ):
        raise ValueError(
            "Use a loopback HTTP sandbox URL with no credentials or query."
        )

    def replay(transcript):
        conn = HTTPConnection(target.hostname, target.port, timeout=30)
        try:
            payload = json.dumps({"transcript": transcript}).encode()
            conn.request(
                "POST",
                target.path or "/",
                payload,
                {"Content-Type": "application/json"},
            )
            response = conn.getresponse()
            if response.status != 200:
                raise ValueError(f"Sandbox returned HTTP {response.status}.")
            data = json.loads(response.read(1_000_000))
            if not isinstance(data, dict) or not isinstance(data.get("state"), dict):
                raise ValueError('Sandbox response must contain a "state" object.')
            return data["state"]
        finally:
            conn.close()

    return replay


def transcribe(audio: Path, key: str) -> dict:
    if not key:
        raise ValueError("Set SARVAM_API_KEY in your environment.")
    try:
        import requests
    except ImportError as exc:
        raise ValueError(
            'Install the providers extra with pip install ".[providers]".'
        ) from exc
    with audio.open("rb") as stream:
        try:
            response = requests.post(
                "https://api.sarvam.ai/speech-to-text",
                headers={"api-subscription-key": key},
                files={"file": ("clip" + audio.suffix, stream)},
                data={
                    "model": "saaras:v4",
                    "mode": "codemix",
                    "timestamp_granularity": "word",
                },
                timeout=60,
                allow_redirects=False,
            )
        except requests.RequestException as exc:
            raise ValueError("Sarvam request failed. Check your connection.") from exc
    if response.status_code != 200:
        raise ValueError(f"Sarvam returned HTTP {response.status_code}.")
    data = response.json()
    if not isinstance(data, dict) or not isinstance(data.get("transcript"), str):
        raise ValueError("Sarvam did not return a transcript.")
    return {"transcript": data["transcript"], "words": data.get("words", [])}

# SPDX-License-Identifier: AGPL-3.0-only
"""Ask a local Glimmer video question. MP4 bytes stay on loopback."""

import argparse
import base64
import json
import sys
import time
from pathlib import Path
import requests
from serve import PORT, T


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("clip", type=Path, help="H.264 CFR MP4 up to 61 seconds and 32 MiB")
    parser.add_argument(
        "question",
        nargs="?",
        help="Use - to read from stdin",
        default="Give a concise chronological description with timestamps. The video is silent. Use visible evidence only.",
    )
    parser.add_argument("--fps", type=float, default=2)
    parser.add_argument("--max-tokens", type=int, default=2048)
    parser.add_argument("--effort", choices=["low", "medium", "high", "xhigh"], default="low")
    parser.add_argument("--port", type=int, default=PORT)
    a = parser.parse_args()
    if not a.clip.is_file() or a.clip.stat().st_size > 32 * 1024**2:
        parser.error("Expected an MP4 file of at most 32 MiB")
    if not 0 < a.fps <= 2 or not 1 <= a.max_tokens <= 262144:
        parser.error("Check fps and max tokens")
    if a.question == "-":
        a.question = sys.stdin.read()
        if not a.question.strip():
            parser.error("Expected a question on stdin")
    video = dict(
        type="video_url",
        video_url={
            "url": "data:video/mp4;base64," + base64.b64encode(a.clip.read_bytes()).decode()
        },
        fps=a.fps,
    )
    body = dict(
        model="",
        messages=[dict(role="user", content=[dict(type="text", text=a.question), video])],
        stream=True,
        stream_options={"include_usage": True},
        reasoning_effort=a.effort,
        max_tokens=a.max_tokens,
        temperature=0,
    )
    t = time.perf_counter()
    print("Processing video on local Glimmer...", file=sys.stderr)
    with requests.Session() as s:
        s.trust_env = False
        token = json.loads((T / "api_tokens.yml").read_text(encoding="utf8"))["api_key"]
        s.headers.update(Authorization="Bearer " + token)
        models = s.get(f"http://127.0.0.1:{a.port}/v1/models", timeout=10, allow_redirects=False)
        models.raise_for_status()
        body["model"] = models.json()["data"][0]["id"]
        with s.post(
            f"http://127.0.0.1:{a.port}/v1/chat/completions",
            json=body,
            stream=True,
            timeout=(5, 600),
            allow_redirects=False,
        ) as r:
            if r.status_code != 200:
                raise SystemExit(f"HTTP {r.status_code}")
            finished = False
            for line in r.iter_lines(chunk_size=128):
                if line == b"data: [DONE]":
                    finished = True
                    break
                if not line.startswith(b"data: "):
                    continue
                item = json.loads(line[6:])
                if item.get("error"):
                    raise SystemExit(str(item["error"])[:500])
                for c in item.get("choices", []):
                    print((c.get("delta") or {}).get("content") or "", end="", flush=True)
                    if c.get("finish_reason") == "length":
                        print("\nOutput limit reached", file=sys.stderr)
            if not finished:
                raise SystemExit("Stream interrupted")
    print()
    print(f"{time.perf_counter() - t:.2f} s total", file=sys.stderr)


if __name__ == "__main__":
    try:
        main()
    except requests.ConnectionError:
        raise SystemExit("Cannot connect. Start glimmer-exl3-cpp.exe first.")

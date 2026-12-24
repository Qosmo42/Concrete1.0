# SPDX-License-Identifier: AGPL-3.0-only
"""Send two reversed synthetic clips and one exact replay to an already running local server."""

import argparse
import base64
import json
import os
import pathlib
import shutil
import subprocess
import tempfile
import time
import requests

ROOT = pathlib.Path(__file__).resolve().parents[1]


def clip(colors):
    folder = os.getenv("GLIMMER_FFMPEG_DIR")
    ffmpeg = (
        str(pathlib.Path(folder) / ("ffmpeg.exe" if os.name == "nt" else "ffmpeg"))
        if folder
        else shutil.which("ffmpeg")
    )
    if not ffmpeg:
        raise RuntimeError("ffmpeg missing")
    with tempfile.TemporaryDirectory() as tmp:
        mp4 = pathlib.Path(tmp) / "colors.mp4"
        args = [ffmpeg, "-v", "error", "-nostdin"]
        for color in colors:
            args += ["-f", "lavfi", "-i", f"color={color}:size=384x224:rate=8:duration=2"]
        subprocess.run(
            args
            + [
                "-filter_complex",
                "[0:v][1:v]concat=n=2:v=1:a=0",
                "-an",
                "-pix_fmt",
                "yuv420p",
                "-c:v",
                "libx264",
                "-movflags",
                "+faststart",
                str(mp4),
            ],
            check=True,
            timeout=30,
        )
        return "data:video/mp4;base64," + base64.b64encode(mp4.read_bytes()).decode()


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--port", type=int, default=8099)
    a = p.parse_args()
    base = f"http://127.0.0.1:{a.port}/v1"
    with requests.Session() as s:
        s.trust_env = False
        key = json.loads((ROOT / ".work/tabby/api_tokens.yml").read_text(encoding="utf8"))[
            "api_key"
        ]
        s.headers.update(Authorization="Bearer " + key)
        r = s.get(base + "/models", timeout=10, allow_redirects=False)
        r.raise_for_status()
        model = r.json()["data"][0]["id"]

        def ask(content):
            start = time.monotonic()
            body = dict(
                model=model,
                messages=[dict(role="user", content=content)],
                temperature=0,
                reasoning_effort="low",
                max_tokens=1024,
                stream=True,
                stream_options={"include_usage": True},
            )
            parts = []
            done = stop = False
            with s.post(
                base + "/chat/completions",
                json=body,
                stream=True,
                timeout=(5, 240),
                allow_redirects=False,
            ) as response:
                response.raise_for_status()
                for line in response.iter_lines(chunk_size=128):
                    if line == b"data: [DONE]":
                        done = True
                        break
                    if not line.startswith(b"data: "):
                        continue
                    event = json.loads(line[6:])
                    if event.get("error"):
                        raise RuntimeError("Backend error")
                    for c in event.get("choices", []):
                        parts.append((c.get("delta") or {}).get("content") or "")
                        stop |= c.get("finish_reason") == "stop"
            answer = "".join(parts).strip()
            print(f"{time.monotonic() - start:.2f}s  {answer[:120]}", flush=True)
            if not (done and stop and answer):
                raise RuntimeError("Incomplete response")
            return answer.lower()

        if "17" not in ask("What is 8 plus 9? Answer with the number only."):
            raise AssertionError("Text check failed")
        forward = ("red", "blue")
        reverse = forward[::-1]
        clips = {pair: clip(pair) for pair in (forward, reverse)}
        for colors in (forward, reverse, forward):
            answer = ask(
                [
                    dict(
                        type="text",
                        text="Name the two full-screen colors in chronological order. Reply with the first and second color names only.",
                    ),
                    dict(type="video_url", video_url={"url": clips[colors]}, fps=2.0),
                ]
            )
            if not 0 <= answer.find(colors[0]) < answer.find(colors[1]):
                raise AssertionError("Incorrect temporal order")
    print("PASS streamed text, both color orders and replay")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Analyze a video file natively with GPT-6.3 Astra using the server video_read tool.

GPT-6.3 Astra inspects timestamp ranges at adaptive frame rates (1/2/4 fps)
together with the audio track, keeping token usage far lower than raw frame dumps.

Usage:
    export OPENAI_API_KEY="sk-..."
    python3 examples/video_understanding.py bug_repro.mp4 "At what exact timestamp does the layout shift occur and why?"
"""

import argparse
import os
import sys
from pathlib import Path

try:
    from openai import OpenAI
except ImportError:
    sys.exit("Install the official SDK first: pip install openai")


def main() -> None:
    parser = argparse.ArgumentParser(description="Native video understanding with GPT-6.3 Astra")
    parser.add_argument("video_path", type=Path, help="Path to local video file (e.g. .mp4)")
    parser.add_argument("prompt", help="Question to ask about the video")
    parser.add_argument("--keep-file", action="store_true", help="Do not delete the uploaded file after inference")
    args = parser.parse_args()

    if not os.getenv("OPENAI_API_KEY"):
        sys.exit("Error: OPENAI_API_KEY is not set.")
    if not args.video_path.is_file():
        sys.exit(f"Error: video file not found: {args.video_path}")

    client = OpenAI()
    with args.video_path.open("rb") as fh:
        uploaded = client.files.create(file=fh, purpose="user_data")

    try:
        response = client.responses.create(
            model="gpt-6.3-astra",
            tools=[{"type": "video_read", "execution": "server"}],
            input=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "input_video_reference",
                            "execution": "server",
                            "file_id": uploaded.id,
                        },
                        {"type": "input_text", "text": args.prompt},
                    ],
                }
            ],
        )
        print(response.output_text)
    finally:
        if not args.keep_file:
            client.files.delete(uploaded.id)


if __name__ == "__main__":
    main()

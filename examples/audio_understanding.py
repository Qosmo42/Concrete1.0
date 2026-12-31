#!/usr/bin/env python3
"""Analyze an audio file natively with GPT-6.3 Astra (no transcription step).

Uploads the audio via OpenAI's Files API (purpose="user_data") and sends it
as an input_audio item to the Responses API.

Usage:
    export OPENAI_API_KEY="sk-..."
    python3 examples/audio_understanding.py sample.mp3 "What interrupted the speaker, and how did their tone change?"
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
    parser = argparse.ArgumentParser(description="Native audio understanding with GPT-6.3 Astra")
    parser.add_argument("audio_path", type=Path, help="Path to local audio file (e.g. .mp3, .wav)")
    parser.add_argument("prompt", help="Question to ask about the audio")
    parser.add_argument("--keep-file", action="store_true", help="Do not delete the uploaded file after inference")
    args = parser.parse_args()

    if not os.getenv("OPENAI_API_KEY"):
        sys.exit("Error: OPENAI_API_KEY is not set.")
    if not args.audio_path.is_file():
        sys.exit(f"Error: audio file not found: {args.audio_path}")

    client = OpenAI()
    with args.audio_path.open("rb") as fh:
        uploaded = client.files.create(file=fh, purpose="user_data")

    try:
        response = client.responses.create(
            model="gpt-6.3-astra",
            input=[
                {
                    "role": "user",
                    "content": [
                        {"type": "input_audio", "file_id": uploaded.id},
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

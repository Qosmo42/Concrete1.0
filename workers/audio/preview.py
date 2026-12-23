"""Sing the same original five-second jingle for every voice, without a song pack."""

import json
import subprocess
import sys

from render import RATE, RUNTIME, sing


def preview(style: int, credit: str, knobs: dict[str, int] | None = None) -> None:
    # せーので歌おう、バカラオケ！ A short rest separates the two phrases.
    notes = []
    start = 18
    for kana, key, length in zip(
        "セエノデウタオウバカラオケ",
        [60, 62, 64, 67, 69, 67, 64, 62, 65, 64, 62, 60, 67],
        [30, 23, 27, 27, 25, 25, 30, 47, 30, 30, 30, 30, 59],
        strict=True,
    ):
        if kana == "バ":
            start += 23
        notes.append(
            dict(start_frame=start, end_frame=start + length, key=key, kana=kana)
        )
        start += length
    vocal = sing(notes, 469, style, knobs)
    subprocess.run(
        [
            str(RUNTIME / "ffmpeg"),
            "-v",
            "error",
            "-f",
            "f32le",
            "-ar",
            str(RATE),
            "-ac",
            "1",
            "-i",
            "-",
            "-metadata",
            f"artist=VOICEVOX:{credit}",
            "-b:a",
            "96k",
            "-f",
            "mp3",
            "-",
        ],
        input=vocal.astype("<f4").tobytes(),
        check=True,
    )


if __name__ == "__main__":
    preview(
        int(sys.argv[1]),
        sys.argv[2],
        json.loads(sys.argv[3]) if len(sys.argv) > 3 else None,
    )

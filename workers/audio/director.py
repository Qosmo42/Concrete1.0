"""Fit candidate readings to the private score, never to model-supplied times."""

import json
import sys
from pathlib import Path

from fit import Note, align, morae

# A conservative singing inventory, with a simple romaji reading aid.
ROMAJI = dict(
    zip(
        "アイウエオカキクケコガギグゲゴサシスセソザジズゼゾタチツテトダヂヅデド"
        "ナニヌネノハヒフヘホバビブベボパピプペポマミムメモヤユヨラリルレロワヲン",
        (
            "a i u e o ka ki ku ke ko ga gi gu ge go sa shi su se so za ji zu ze zo "
            "ta chi tsu te to da ji zu de do na ni nu ne no ha hi fu he ho ba bi bu be bo "
            "pa pi pu pe po ma mi mu me mo ya yu yo ra ri ru re ro wa o n"
        ).split(),
        strict=True,
    )
)
for kana, prefix in zip(
    "キギシジチニヒビピミリ", "ky gy sh j ch ny hy by py my ry".split(), strict=True
):
    for small, vowel in zip("ャュョ", "auo", strict=True):
        ROMAJI[kana + small] = prefix + vowel
ROMAJI.update(
    {
        "ファ": "fa",
        "フィ": "fi",
        "フェ": "fe",
        "フォ": "fo",
        "ティ": "ti",
        "ディ": "di",
        "チェ": "che",
        "シェ": "she",
        "ジェ": "je",
    }
)


def romanize(reading: str) -> str:
    tokens = morae(reading)
    parts = []
    for i, token in enumerate(tokens):
        if token == "ッ":
            if not i or i + 1 == len(tokens) or tokens[i + 1] not in ROMAJI:
                raise ValueError("Invalid stop")
            parts.append(ROMAJI[tokens[i + 1]][0])
        elif token in ROMAJI:
            parts.append(ROMAJI[token])
        else:
            raise ValueError("Unsupported singing kana")
    return "".join(parts)


def fit_line(notes: list[dict], reading: str):
    # VOICEVOX Core 0.17.1 rejects these spellings, but accepts their sounds.
    reading = "".join(morae(reading)).translate(str.maketrans("ヲヂヅ", "オジズ"))
    return align(
        reading, [Note(n["start_frame"], n["end_frame"], n["key"]) for n in notes]
    )


def fitted(notes: list[dict], reading: str) -> list[dict]:
    result = fit_line(notes, reading)
    if result is None:
        raise ValueError("Reading does not fit")
    return [
        dict(start_frame=n.start, end_frame=n.end, key=n.key, kana=kana)
        for n, kana, _ in result[1]
    ]


def check(occurrences: list[list[dict]], reading: str) -> dict:
    try:
        romaji = romanize(reading)
    except ValueError:
        return {
            "reason": "Use basic katakana only, without punctuation or lone small kana"
        }
    costs = []
    for notes in occurrences:
        result = fit_line(notes, reading)
        if result is None:
            maximum = len(notes) + sum(
                n["end_frame"] - n["start_frame"] >= 26 for n in notes
            )
            return {
                "reason": f"{len(morae(reading))} mora; aim for {len(notes)} (maximum {maximum})"
            }
        costs.append(result[0])
    return {"romaji": romaji, "cost": max(costs)}


if __name__ == "__main__":
    lines = json.loads(Path(sys.argv[1]).read_text())["lines"]
    json.dump(
        [
            check([lines[i]["notes"] for i in item["indices"]], item["reading"])
            for item in json.load(sys.stdin)
        ],
        sys.stdout,
    )

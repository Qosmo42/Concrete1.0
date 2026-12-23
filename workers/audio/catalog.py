"""Make self-contained synth-pop chorus packs from public-domain melodies."""

import json
import subprocess
from pathlib import Path

from fit import morae

RATE = 24000
FRAME = 256
ROOT = Path(__file__).resolve().parents[2]
# Each phrase spans eight beats. One letter per half beat; '-' holds the pitch.
bells = [
    (
        "E-E-E---E-E-E---",
        "Jingle bells, jingle bells",
        "スズガナルヨ",
        "Bells are ringing!",
    ),
    ("E-G-C--D-E------", "Jingle all the way", "ソリハドコ", "Where is the sleigh?"),
    (
        "F-F-F--FF-E-E-EE",
        "Oh what fun it is to ride",
        "サンタモシゴトダヨ",
        "Santa is on the clock too.",
    ),
    (
        "E-D-D-E-D---G---",
        "In a one-horse open sleigh",
        "イマハヤスミ",
        "Now it's break time.",
    ),
]
joy = [
    (
        "E-E-F-G-G-F-E-D-",
        "Joyful, joyful, we adore thee",
        "ヨロコビガキタヨ",
        "Joy has arrived!",
    ),
    (
        "C-C-D-E-E--DD---",
        "Hearts unfold like flowers",
        "ハナモワラウヨ",
        "Even flowers laugh.",
    ),
    (
        "E-E-F-G-G-F-E-D-",
        "Joyful, joyful, we adore thee",
        "ヨロコビガキタヨ",
        "Joy has arrived!",
    ),
    (
        "C-C-D-E-D--CC---",
        "Open to the sun above",
        "タイヨウハタダ",
        "Sunshine is free.",
    ),
]
jacques = [
    (
        "C-D-E-C-C-D-E-C-",
        "Are you sleeping, are you sleeping?",
        "ネテルノネテルノ",
        "Are you sleeping? Still sleeping?",
    ),
    (
        "E-F-G---E-F-G---",
        "Brother John, Brother John",
        "ブチョウブチョウ",
        "Boss! Boss!",
    ),
    (
        "GAGFE-C-GAGFE-C-",
        "Morning bells are ringing, morning bells are ringing",
        "カイギダヨネカイギダヨネ",
        "It's a meeting, right? A meeting?",
    ),
    (
        "C-g-C---C-g-C---",
        "Ding dang dong, ding dang dong",
        "グウグウグウ",
        "Snore, snore, snore.",
    ),
]
twinkle = [
    (
        "C-C-G-G-A-A-G---",
        "Twinkle, twinkle, little star",
        "キラキラヒカル",
        "Twinkle, twinkle, shining bright.",
    ),
    (
        "F-F-E-E-D-D-C---",
        "How I wonder what you are",
        "アレワナンダロ",
        "What on earth is that?",
    ),
    (
        "G-G-F-F-E-E-D---",
        "Up above the world so high",
        "ソラノカナタニ",
        "Far beyond the sky,",
    ),
    (
        "G-G-F-F-E-E-D---",
        "Like a diamond in the sky",
        "デンキダイダヨ",
        "an electricity bill!",
    ),
]
songs = {
    "jacques": dict(
        title="Frère Jacques",
        artist="Traditional · Morning mix",
        bpm=124,
        chords="CCCCFCGCCCCCFCGC",
        lines=jacques
        + jacques[:3]
        + [
            (
                "C-g-C---C-g-C---",
                "Ding dang dong, wake up John",
                "クビダクビダ",
                "You're fired! Fired!",
            )
        ],
        alternative=("ヒルヤスミダヒルヤスミダ", "Lunch break! Lunch break!"),
    ),
    "twinkle": dict(
        title="Twinkle, Twinkle, Little Star",
        artist="Traditional · Starlight mix",
        bpm=108,
        chords="CFFCCGCGCFFCCFFC",
        lines=twinkle
        + twinkle[:2]
        + [
            (
                "C-C-G-G-A-A-G---",
                "Twinkle, twinkle, little star",
                "キラキラヒカル",
                "Twinkle, twinkle, shining bright.",
            ),
            (
                "F-F-E-E-D-D-C---",
                "I know now just what you are",
                "デンキオケシテ",
                "Turn off the lights!",
            ),
        ],
        alternative=("ホシモセツデン", "Even stars save power."),
    ),
    "bells": dict(
        title="Jingle Bells",
        artist="J. Pierpont · Disco mix",
        bpm=128,
        chords="CCCCFCDGCCCCFCGC",
        lines=bells
        + bells[:3]
        + [
            (
                "G-G-F-D-C-------",
                "In a one-horse open sleigh tonight",
                "オヤスミネ",
                "Good night!",
            )
        ],
        alternative=("サンタモネボウダヨ", "Santa overslept too."),
    ),
    "joy": dict(
        title="Ode to Joy",
        artist="Beethoven · Synth mix",
        bpm=116,
        chords="CGCGCGGCGCGGCGGC",
        lines=joy
        + [
            (
                "D-D-E-C-D-EFE-C-",
                "Sing the mighty chorus together",
                "ミンナデウタオウヨ",
                "Let's all sing!",
            ),
            (
                "D-EFE-D-C-D-g---",
                "Lift the music to the sky",
                "ソラニトドケテヨ",
                "Deliver it to the sky.",
            ),
        ]
        + joy[2:],
        alternative=("ヨロコビユウリョウ", "Joy costs extra."),
    ),
}
KEYS = dict(C=60, D=62, E=64, F=65, G=67, A=69, g=55)


def frame(beat: float, bpm: int) -> int:
    return round((beat + 1) * 60 / bpm * RATE / FRAME)


def score(song: dict) -> tuple[dict, int]:
    bpm = song["bpm"]
    lines = []
    for i, (pattern, source, ja, en) in enumerate(song["lines"]):
        if len(pattern) != 16:
            raise ValueError(pattern)
        starts = [j for j, key in enumerate(pattern) if key != "-"]
        notes = [
            dict(
                start_frame=frame(i * 8 + j / 2, bpm),
                end_frame=frame(i * 8 + k / 2, bpm) - (3 if k == 16 else 0),
                key=KEYS[pattern[j]],
                kana=kana,
            )
            for j, k, kana in zip(starts, starts[1:] + [16], morae(ja), strict=True)
        ]
        lines.append(dict(notes=notes, source=source, ja=ja, en=en))
    alt, gloss = song["alternative"]
    return dict(
        title=song["title"],
        artist=song["artist"],
        bpm=bpm,
        lines=lines,
        edit=2,
        alternative=dict(ja=alt, reading=alt, en=gloss),
    ), frame(66, bpm)


def export(slug: str, song: dict) -> None:
    import numpy as np
    from scipy.io.wavfile import write

    data, frames = score(song)
    folder = ROOT / "tmp" / "catalog" / slug
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "score.json").write_text(json.dumps(data, ensure_ascii=False))
    bpm = song["bpm"]
    backing = np.zeros((frames * FRAME, 2), dtype=np.float32)
    rng = np.random.default_rng(99)

    def tone(
        start: int, end: int, key: int, volume: float, pan: float = 0, decay: float = 2
    ):
        t = np.arange(end - start) / RATE
        phase = 2 * np.pi * 440 * 2 ** ((key - 69) / 12) * t
        wave = np.sin(phase) + 0.25 * np.sin(phase * 2) + 0.1 * np.sin(phase * 3)
        env = np.minimum(t * 140, 1) * np.minimum(t[::-1] * 45, 1) * np.exp(-decay * t)
        backing[start:end] += (volume * wave * env)[:, None] * [1 - pan, 1 + pan]

    for beat in range(64):
        start = frame(beat, bpm) * FRAME
        root = KEYS[song["chords"][beat // 4]]
        tone(start, frame(beat + 0.8, bpm) * FRAME, root - 24, 0.15)
        for i, interval in enumerate((0, 4 if root != 62 else 3, 7)):
            tone(
                frame(beat + 0.45, bpm) * FRAME,
                frame(beat + 1, bpm) * FRAME,
                root + interval,
                0.042,
                (i - 1) * 0.55,
                5,
            )
        t = np.arange(RATE // 4) / RATE
        drum = (
            0.27
            * np.sin(2 * np.pi * (48 * t + 2 * (1 - np.exp(-55 * t))))
            * np.exp(-16 * t)
        )
        if beat % 2:
            drum += 0.07 * rng.normal(size=len(t)) * np.exp(-23 * t)
        backing[start : start + len(t)] += drum[:, None]
        off = frame(beat + 0.5, bpm) * FRAME
        backing[off : off + len(t)] += (
            0.03 * rng.normal(size=len(t)) * np.exp(-50 * t)
        )[:, None]
    write(folder / "backing.wav", RATE, backing)
    for line in data["lines"]:
        for note in line["notes"]:
            tone(
                note["start_frame"] * FRAME,
                note["end_frame"] * FRAME,
                note["key"] + 12,
                0.18,
                decay=1.4,
            )
    subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "f32le",
            "-ar",
            str(RATE),
            "-ac",
            "2",
            "-i",
            "-",
            "-b:a",
            "160k",
            str(folder / "guide.mp3"),
        ],
        input=backing.tobytes(),
        check=True,
    )


if __name__ == "__main__":
    for slug, song in songs.items():
        export(slug, song)

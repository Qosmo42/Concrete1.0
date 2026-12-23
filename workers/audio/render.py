"""Render a prepared take or sing changed draft phrases on the same clock."""

import argparse
import io
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.io.wavfile import read, write
from scipy.signal import fftconvolve, firwin2, lfilter
from voicevox_core import Note, Score
from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile

from chorus import build_notes, change_line, splice
from director import fitted
from delivery import BANDS, TONE, delivery, dynamics

RUNTIME = Path(__file__).resolve().parents[2] / "tmp/voicevox"
RATE = 24_000
FRAME = 256
# Only this style predicts singing frames. Other s0 voices can decode them.
SCORE_STYLE = 6000


def effects(vocal: np.ndarray, knobs: dict[str, int]) -> np.ndarray:
    """Match the two Web Audio peaking filters and short room in voicePreview.ts."""
    boost = 0.0
    for control, frequency in (("body", 350), ("brightness", 3300)):
        db = (knobs[control] - 50) / 10
        if db == 0:
            continue
        boost += max(0, db)
        gain = 10 ** (db / 40)
        omega = 2 * np.pi * frequency / RATE
        alpha = np.sin(omega) / (2 * 0.75)
        middle = -2 * np.cos(omega)
        vocal = lfilter(
            [1 + alpha * gain, middle, 1 - alpha * gain],
            [1 + alpha / gain, middle, 1 - alpha / gain],
            vocal,
        )
    wet = knobs["reverb"] * 0.0035
    if wet:
        # Diffuse, exponentially decaying reflections with a 20 ms pre-delay.
        t = np.arange(RATE) / RATE
        impulse = np.random.default_rng(7).standard_normal(RATE) * np.exp(-6 * t)
        impulse[t < 0.02] = 0
        impulse /= np.linalg.norm(impulse)
        vocal = vocal + wet * fftconvolve(vocal, impulse)[: len(vocal)]
    return vocal * (10 ** (-boost / 50) / (1 + 0.3 * wet))


def sing(
    notes: list[dict], frames: int, style: int, knobs: dict[str, int] | None = None
) -> np.ndarray:
    score = Score(
        [
            Note(length, kana, key=key)
            for length, kana, key in build_notes(notes, frames)
        ]
    )
    ort = Onnxruntime.load_once(filename=str((RUNTIME / "runtime").resolve()))
    dictionary = OpenJtalk(str(RUNTIME / "open_jtalk_dic_utf_8-1.11"))
    singer = Synthesizer(ort, dictionary, acceleration_mode="CPU", cpu_num_threads=3)
    with VoiceModelFile.open(str(RUNTIME / "s0.vvm")) as model:
        singer.load_voice_model(model)
    query = singer.create_sing_frame_audio_query(score, SCORE_STYLE)
    # Keep local pitch variation while pulling voiced frames toward the MIDI key.
    pitch = np.array(query.f0)
    gain = np.ones(frames)
    settings = knobs or {}
    expression = settings.get("expression", 50)
    tuning = settings.get("tuning", 100 if style == 3012 else 84)
    for note in notes:
        segment = pitch[note["start_frame"] : note["end_frame"]]
        voiced = segment > 0
        if voiced.any():
            target = 440 * 2 ** ((note["key"] - 69) / 12)
            correction = 0.55 + min(84, tuning) * (0.29 / 84)
            segment[voiced] *= (target / np.median(segment[voiced])) ** correction
            segment[:] = delivery(
                segment.tolist(),
                style,
                target,
                tuning=tuning,
                vibrato=settings.get("vibrato"),
                expression=expression,
            )
            gain[note["start_frame"] : note["end_frame"]] = dynamics(
                len(segment), style, expression
            )
    query.f0 = pitch.tolist()
    rate, raw = read(io.BytesIO(singer.frame_synthesis(query, style)))
    if rate != RATE or raw.shape != (frames * FRAME,) or not raw.any():
        raise ValueError("Unexpected VOICEVOX output")
    # Centre the symmetric filter on each sample so lyrics stay on the same clock.
    eq = firwin2(257, BANDS, 10 ** (np.array(TONE[style]) / 20), fs=RATE)
    vocal = np.convolve(raw.astype(float), eq, mode="same")
    # Match the level of sustained vowels, not a single peak or the length of rests.
    rms = np.sqrt(np.mean(vocal.reshape(-1, FRAME) ** 2, axis=1))
    level = np.percentile(rms[rms > rms.max() * 0.1], 80)
    envelope = np.interp(np.arange(len(vocal)), np.arange(frames) * FRAME, gain)
    return np.tanh(vocal * envelope * (0.46 / level)) * 0.58


def replace(
    vocal: np.ndarray,
    notes: list[dict],
    style: int,
    knobs: dict[str, int] | None = None,
) -> np.ndarray:
    # Give the singer silence on either side, then trim to the same frame window.
    start, end = notes[0]["start_frame"], notes[-1]["end_frame"]
    padding = 32
    offset = start - padding
    local = [
        {
            **n,
            "start_frame": n["start_frame"] - offset,
            "end_frame": n["end_frame"] - offset,
        }
        for n in notes
    ]
    phrase = sing(local, end - start + 2 * padding, style, knobs)[
        padding * FRAME : -padding * FRAME
    ]
    # Crossfade inside the line so that the surrounding samples stay identical.
    original = vocal[start * FRAME : end * FRAME]
    ramp = np.linspace(0, 1, FRAME)
    for edge in (slice(0, FRAME), slice(-1, -FRAME - 1, -1)):
        phrase[edge] = phrase[edge] * ramp + original[edge] * (1 - ramp)
    return splice(vocal, phrase, start * FRAME, end * FRAME)


def render(
    folder: Path,
    output: Path,
    alternate: bool,
    cache: Path | None,
    draft: list[str] | None = None,
    style: int = SCORE_STYLE,
    knobs: dict[str, int] | None = None,
) -> None:
    with VoiceModelFile.open(str(RUNTIME / "s0.vvm")) as model:
        credit = next(
            m.name for m in model.metas if any(s.id == style for s in m.styles)
        )
    data = json.loads((folder / "score.json").read_text())
    rate, backing = read(folder / "backing.wav")
    if (
        rate != RATE
        or backing.dtype.kind != "f"
        or backing.ndim != 2
        or backing.shape[1] != 2
        or len(backing) % FRAME
    ):
        raise ValueError("Expected a frame-aligned 24 kHz stereo float WAV")
    output.mkdir(parents=True, exist_ok=True)
    if draft is not None:
        phrases = [
            fitted(line["notes"], reading)
            for line, reading in zip(data["lines"], draft, strict=True)
        ]
        if cache is not None:
            previous = json.loads(cache.with_name("readings.json").read_text())
            vocal = np.load(cache)
            for notes, before, after in zip(phrases, previous, draft, strict=True):
                if before != after:
                    vocal = replace(vocal, notes, style, knobs)
        else:
            vocal = sing(
                [n for notes in phrases for n in notes],
                len(backing) // FRAME,
                style,
                knobs,
            )
        np.save(output / "vocal.npy", vocal)
        (output / "readings.json").write_text(json.dumps(draft))
    elif alternate:
        notes = data["lines"][data["edit"]]["notes"]
        vocal = replace(
            np.load(cache or output / "vocal.npy"),
            change_line(notes, data["alternative"]["reading"]),
            style,
        )
    else:
        notes = [n for line in data["lines"] for n in line["notes"]]
        vocal = sing(notes, len(backing) // FRAME, style)
        np.save(output / "vocal.npy", vocal)

    # Keep the cached stem dry; reapply the room once after any splices.
    if knobs is not None:
        vocal = effects(vocal, knobs)
    # Fixed mix gain: an edit must not change the loudness of other phrases.
    mix = np.tanh(backing + vocal[:, None]) * 0.94
    fade = min(len(mix), RATE)
    mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
    name = "draft" if draft is not None else "alternate" if alternate else "japanese"
    wav = output / f"{name}.wav"
    write(wav, RATE, (mix * 32767).astype("int16"))
    subprocess.run(
        [
            str(RUNTIME / "ffmpeg"),
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(wav),
            "-ar",
            "44100",
            "-b:a",
            "160k",
            "-metadata",
            f"artist=VOICEVOX:{credit}",
            str(output / f"{name}.mp3"),
        ],
        check=True,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--alternate", action="store_true")
    mode.add_argument("--draft", action="store_true")
    parser.add_argument("--out", type=Path)
    parser.add_argument("--knobs", type=json.loads)
    parser.add_argument("--singer", type=int, default=SCORE_STYLE)
    parser.add_argument(
        "--vocal", type=Path, help="Previously accepted vocal for a line edit"
    )
    args = parser.parse_args()
    output = args.out or args.folder
    render(
        args.folder,
        output,
        args.alternate,
        args.vocal,
        json.load(sys.stdin) if args.draft else None,
        args.singer,
        args.knobs,
    )

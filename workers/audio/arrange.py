"""Prepare a private, reviewed MIDI excerpt for the local chorus renderer."""

import hashlib
import json
import os
import re
import subprocess
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory

from mido import MetaMessage, MidiFile, MidiTrack, tick2second

from chorus import build_notes
from director import fitted, romanize

RATE = 24000
FRAME = 256
FPS = RATE / FRAME


class ReviewRequired(ValueError):
    def __init__(self, stage: str, reason: str):
        super().__init__(reason)
        self.stage = stage


@dataclass
class Analysis:
    channel: int
    notes: list[tuple[float, float, int]]
    chorus: tuple[float, float] | None
    backing: MidiFile
    track: int
    seconds: Callable[[float], float]


def analyse(
    midi: MidiFile,
    channel: int | None = None,
    *,
    lead: tuple[int, int] | None = None,
    mute: tuple[tuple[int, int], ...] = (),
) -> Analysis:
    if midi.type == 2 or midi.ticks_per_beat <= 0:
        raise ValueError("Expected a synchronous, beat-based MIDI")

    # Keep track identity through the merge: two parts can share a channel.
    timeline = []
    for track_id, track in enumerate(midi.tracks):
        tick = 0
        for msg in track:
            tick += msg.time
            timeline.append((tick, track_id, msg))
    timeline.sort(key=lambda event: event[0])
    tempos = [(0, 0.0, 500000)]

    def seconds(beat: float) -> float:
        target = beat * midi.ticks_per_beat
        if target < 0:
            raise ValueError("Negative beat")
        tick, elapsed, tempo = next(
            change for change in reversed(tempos) if change[0] <= target
        )
        return elapsed + tick2second(target - tick, midi.ticks_per_beat, tempo)

    lyrics = []
    sections = []
    events = defaultdict(list)
    for tick, track_id, msg in timeline:
        t = seconds(tick / midi.ticks_per_beat)
        if msg.type == "set_tempo":
            tempos.append((tick, t, msg.tempo))
        elif msg.type == "marker":
            sections.append((t, msg.text.strip().lower()))
        elif msg.type == "lyrics" and msg.text.strip():
            lyrics.append(t)
        elif msg.type in ("note_on", "note_off") and msg.channel != 9:
            events[track_id, msg.channel].append((t, msg))

    # Do not infer the melody from track order or a General MIDI instrument.
    # Require a unique lead with onsets aligned to the karaoke syllables.
    if lead is None and channel is not None:
        matches = [part for part in events if part[1] == channel]
        if len(matches) != 1:
            raise ReviewRequired(
                "needs_melody", "Select an unambiguous track and channel"
            )
        lead = matches[0]
    if lead is None:
        candidates = []
        for number, messages in events.items():
            starts = [t for t, m in messages if m.type == "note_on" and m.velocity]
            if len(starts) != len(set(starts)):
                continue
            # Count each syllable and attack at most once.
            hits = 0
            i = 0
            for t in starts:
                while i < len(lyrics) and lyrics[i] < t - 0.06:
                    i += 1
                if i < len(lyrics) and lyrics[i] <= t + 0.06:
                    hits += 1
                    i += 1
            if hits >= 2 and hits > len(starts) / 2 and hits >= len(lyrics) / 2:
                candidates.append(number)
        if len(candidates) != 1:
            raise ReviewRequired("needs_melody", "Select a melody channel explicitly")
        lead = candidates[0]
    if lead not in events:
        raise ReviewRequired("needs_melody", "Missing or percussion-only channel")

    if any(part not in events or part == lead for part in mute):
        raise ReviewRequired("needs_melody", "Check the mute track and channel")

    active = {}
    notes = []
    for t, msg in events[lead]:
        if msg.type == "note_on" and msg.velocity:
            if msg.note in active:
                raise ValueError("Overlapping attacks on the same key")
            active[msg.note] = t
        elif msg.note in active:
            notes.append((active.pop(msg.note), t, msg.note))
    if active:
        raise ValueError("Unterminated lead notes")

    chorus = next(
        (
            (start, stop)
            for (start, label), (stop, _) in zip(sections, sections[1:])
            if re.match(r"^(chorus|refrain)\b", label) and stop > start
        ),
        None,
    )

    # Leave pre-roll and the original tempo map intact for FluidSynth.
    backing = MidiFile(type=0, ticks_per_beat=midi.ticks_per_beat)
    track = MidiTrack()
    backing.tracks.append(track)
    muted = {lead, *mute}
    previous = 0
    for tick, track_id, msg in timeline:
        if msg.type == "set_tempo" or (
            hasattr(msg, "channel") and (track_id, msg.channel) not in muted
        ):
            track.append(msg.copy(time=tick - previous))
            previous = tick
    track.append(MetaMessage("end_of_track", time=timeline[-1][0] - previous))
    return Analysis(lead[1], sorted(notes), chorus, backing, lead[0], seconds)


def lead_notes(
    data: Analysis,
    start: float,
    stop: float,
    *,
    onsets: tuple[float, float] | None = None,
    join_frames: int = 0,
    holds: tuple[int, ...] = (),
) -> list[dict]:
    first, last = onsets if onsets is not None else (start, stop)
    if not start <= first < last <= stop:
        raise ValueError("Lead selection must be inside the excerpt")
    if onsets is None and any(a < start < b for a, b, _ in data.notes):
        raise ValueError("The excerpt starts inside a melody note")
    selected = [(a, b, k) for a, b, k in data.notes if first <= a < last]
    if any(not 0 <= i < len(selected) - 1 for i in holds):
        raise ValueError("A hold requires a following note")
    if not selected or selected[0][0] <= start or selected[-1][1] >= stop:
        raise ValueError("Choose an excerpt with rests around the lead")
    notes = []
    for i, (a, b, key) in enumerate(selected):
        following = selected[i + 1][0] if i + 1 < len(selected) else stop
        # Small legato tails can be trimmed. Chords need a different lead.
        if (
            round((b - start) * FPS) - round((following - start) * FPS) > 5
            or following <= a
        ):
            raise ReviewRequired("needs_melody", "Polyphonic melody channel")
        notes.append(
            dict(
                key=key,
                start_frame=round((a - start) * FPS),
                end_frame=round((min(b, following) - start) * FPS),
            )
        )
    for i, (note, following_note) in enumerate(zip(notes, notes[1:])):
        gap = following_note["start_frame"] - note["end_frame"]
        if gap <= join_frames or i in holds:
            note["end_frame"] = following_note["start_frame"]
    return notes


def fit_lines(notes: list[dict], phrases: list[dict]) -> list[dict]:
    if any(p["count"] <= 0 for p in phrases) or sum(p["count"] for p in phrases) != len(
        notes
    ):
        raise ValueError(f"Expected phrases for {len(notes)} lead notes")
    lines = []
    offset = 0
    for phrase in phrases:
        end = offset + phrase["count"]
        reading = phrase["reading"]
        lines.append(
            dict(
                ja=phrase["ja"],
                en=phrase.get("en", ""),
                romaji=romanize(reading),
                notes=fitted(notes[offset:end], reading),
            )
        )
        offset = end
    return lines


def compile_score(midi: MidiFile, config: dict) -> tuple[Analysis, dict]:
    """Accept the handoff's quarter-note manifest or the first pilots' seconds."""
    data = analyse(
        midi,
        config.get("channel"),
        lead=tuple(config["lead"]) if "lead" in config else None,
        mute=tuple(tuple(pair) for pair in config.get("mute", [])),
    )
    if "phrases" in config:
        start, stop = map(data.seconds, config["window"])
        first, last = map(data.seconds, config["sing"])
        phrases = []
        holds = []
        offset = 0
        for p in config["phrases"]:
            for index in p.get("join_after", []):
                if not 1 <= index <= p["notes"]:
                    raise ValueError("join_after is one-based inside each phrase")
                holds.append(offset + index - 1)
            offset += p["notes"]
            phrases.append({**p, "count": p["notes"], "ja": p.get("ja", p["reading"])})
        notes = lead_notes(
            data, start, stop, onsets=(first, last), join_frames=5, holds=tuple(holds)
        )
    else:
        window = config.get("window", data.chorus)
        if not window:
            raise ReviewRequired(
                "needs_chorus", "No bounded chorus marker; choose a window manually"
            )
        start, stop = window
        phrases = config["lines"]
        notes = lead_notes(
            data,
            start,
            stop,
            onsets=config.get("onsets"),
            join_frames=config.get("join_frames", 0),
            holds=tuple(config.get("holds", ())),
        )
    try:
        lines = fit_lines(notes, phrases)
    except ValueError as error:
        raise ReviewRequired("needs_lyrics", str(error)) from error
    frames = round((stop - start) * FPS)
    build_notes([n for line in lines for n in line["notes"]], frames)
    return data, dict(
        lead=[data.track, data.channel],
        window=[start, stop],
        frames=frames,
        lines=lines,
    )


def render_backing(
    midi: MidiFile, staging: Path, synth: Path, font: Path, start: float, frames: int
) -> None:
    import numpy as np
    from scipy.io.wavfile import write

    mid, raw = staging / "backing.mid", staging / "backing.raw"
    midi.save(mid)
    subprocess.run(
        [
            str(synth),
            "-ni",
            "-q",
            "-r",
            str(RATE),
            "-T",
            "raw",
            "-O",
            "s16",
            "-F",
            str(raw),
            str(font),
            str(mid),
        ],
        check=True,
        timeout=90,
    )
    offset = round(start * RATE)
    backing = (
        np.fromfile(raw, dtype=np.int16)
        .reshape(-1, 2)[offset : offset + frames * FRAME]
        .astype(np.float32)
    )
    if len(backing) != frames * FRAME or np.max(np.abs(backing)) < 5:
        raise ReviewRequired("needs_arrangement", "Short or silent accompaniment")
    backing *= 0.45 / np.max(np.abs(backing))
    fade = np.linspace(0, 1, int(RATE * 0.01))[:, None]
    backing[: len(fade)] *= fade
    backing[-len(fade) :] *= fade[::-1]
    write(staging / "backing.wav", RATE, backing)
    mid.unlink()
    raw.unlink()


def prepare(root: Path, song: dict) -> Path:
    number = f"{song['rank']:03d}"
    midi = root / "midi" / f"{number}.mid"
    plan = (root / "midi" / f"{number}.json").read_bytes()
    config = json.loads(plan)
    if (
        config.get("rank", song["rank"]) != song["rank"]
        or config["title"] != song["title"]
        or config["artist"] != song["artist"]
    ):
        raise ReviewRequired(
            "wrong_version", "Arrangement does not match the catalogue"
        )
    if config.get("midi", midi.name) != midi.name:
        raise ValueError("Use the MIDI filename for this catalogue rank")
    if hashlib.sha256(midi.read_bytes()).hexdigest() != config["sha256"]:
        raise ReviewRequired(
            "wrong_version", "MIDI changed; review the selected chorus again"
        )

    runtime = Path(__file__).resolve().parents[2] / "tmp/voicevox"
    font = Path(os.environ.get("BAKARAOKE_SF2", runtime / "general.sf2")).resolve()
    synth = (
        runtime / "fluidsynth"
        if (runtime / "fluidsynth").is_file()
        else Path("fluidsynth")
    )
    digest = hashlib.sha256(plan)
    for name in ("arrange.py", "fit.py", "director.py", "chorus.py"):
        digest.update(Path(__file__).with_name(name).read_bytes())
    with font.open("rb") as stream:
        digest.update(hashlib.file_digest(stream, "sha256").digest())
    folder = root / "arrangements" / number
    dest = folder / digest.hexdigest()[:16]
    if dest.exists():
        return dest

    if not config.get("phrases") and not config.get("lines"):
        raise ReviewRequired("needs_lyrics", "Add Japanese phrases to the arrangement")
    data, score = compile_score(MidiFile(midi), config)
    start, stop = score["window"]
    if start < 0 or not 15 <= stop - start <= 45:
        raise ValueError("Select a 15–45 second chorus")
    if not any(m.type == "note_on" and m.velocity for m in data.backing):
        raise ReviewRequired("needs_arrangement", "Missing accompaniment")
    score.update(
        title=song["title"],
        artist=song["artist"],
        source=config["source"],
        midi_sha256=config["sha256"],
    )
    folder.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=folder) as tmp:
        staging = Path(tmp)
        render_backing(data.backing, staging, synth, font, start, score["frames"])
        (staging / "manifest.json").write_bytes(plan)
        (staging / "score.json").write_text(
            json.dumps(score, ensure_ascii=False), encoding="utf-8"
        )
        staging.rename(dest)
    return dest

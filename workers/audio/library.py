"""Build prepared parody choruses on disk, without Convex or hosted services."""

import fcntl
import hashlib
import json
import re
import shutil
import subprocess
import sys
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[2]
RENDERER = Path(__file__).with_name("render.py")
RUNTIME = ROOT / "tmp/voicevox"


def lyrics(lines: list[dict]) -> str:
    timed = []
    for line in lines:
        # VOICEVOX uses one frame per 256 samples at 24 kHz.
        ticks = round(line["notes"][0]["start_frame"] * 256 * 100 / 24000)
        minutes, remainder = divmod(ticks, 6000)
        timed.append(
            f"[{minutes:02}:{remainder // 100:02}.{remainder % 100:02}]{line['ja']}\n"
        )
    return "".join(timed)


PILOTS = {3, 4, 5, 15}


def validate_render(folder: Path, pack: Path, score: dict) -> None:
    """Validate the actual mix, not just the success of the singer process."""
    import numpy as np
    from scipy.io.wavfile import read, write

    rate, mix = read(folder / "japanese.wav")
    backing_rate, backing = read(pack / "backing.wav")
    vocal = np.load(folder / "vocal.npy")
    samples = len(vocal)
    if (
        rate != 24000
        or backing_rate != rate
        or mix.shape != (samples, 2)
        or backing.shape != mix.shape
        or samples % 256
        or score.get("frames", samples // 256) * 256 != samples
    ):
        raise ValueError("Stem clock mismatch")
    if (
        not np.isfinite(vocal).all()
        or not np.isfinite(backing).all()
        or not backing.any()
    ):
        raise ValueError("Invalid vocal or backing")
    levels = []
    for line in score["lines"]:
        start = line["notes"][0]["start_frame"] * 256
        end = line["notes"][-1]["end_frame"] * 256
        if not 0 <= start < end <= samples:
            raise ValueError("Caption outside the mix")
        levels.append(float(np.sqrt(np.mean(vocal[start:end] ** 2))))
    if not levels or min(levels) < 0.002:
        raise ValueError("Silent vocal phrase")
    decoded = subprocess.check_output(
        [
            str(RUNTIME / "ffmpeg"),
            "-v",
            "error",
            "-xerror",
            "-i",
            str(folder / "japanese.mp3"),
            "-ar",
            str(rate),
            "-ac",
            "2",
            "-f",
            "f32le",
            "-",
        ],
        timeout=30,
    )
    audio = np.frombuffer(decoded, dtype="<f4").reshape(-1, 2)
    if abs(len(audio) - samples) > 256 or not 0 < np.max(np.abs(audio)) < 1:
        raise ValueError("MP3 duration, level or clipping check failed")
    write(folder / "vocal.wav", rate, vocal.astype(np.float32))
    for name in ("score.json", "manifest.json", "backing.wav"):
        if (pack / name).is_file():
            shutil.copyfile(pack / name, folder / name)
    review = {
        "status": "needs_listen",
        "seconds": samples / rate,
        "lines": len(levels),
        "min_line_rms": min(levels),
        "peak": float(np.max(np.abs(audio))),
        "voice": "VOICEVOX:波音リツ",
        "note": "Check chorus, pickups, vocal bleed, pronunciation and key.",
    }
    (folder / "review.json").write_text(
        json.dumps(review, ensure_ascii=False, indent=2), encoding="utf-8"
    )


def render_revision(pack: Path, runtime_files: tuple[Path, ...]) -> str:
    digest = hashlib.sha256(b"batch-v2")
    files = [pack / "score.json", pack / "backing.wav", *runtime_files]
    if (pack / "manifest.json").is_file():
        files.append(pack / "manifest.json")
    for file in files:
        with file.open("rb") as stream:
            digest.update(hashlib.file_digest(stream, "sha256").digest())
    return digest.hexdigest()[:16]


def pilots_approved(rows: list[dict]) -> bool:
    verified = {
        r["rank"]
        for r in rows
        if r["status"] == "ready" and r.get("review") == "verified"
    }
    return len(verified & PILOTS) >= 2


def build_one(root: Path, song: dict, *, expanded: bool = False) -> dict:
    rank = song["rank"]
    if rank == 2 or song["title"].strip().casefold() in {"bad romance", "bad ramen"}:
        return {"status": "reserved"}
    if not expanded and rank not in PILOTS and rank != 1:
        return {"status": "held", "reason": "Awaiting pilot validation"}
    number = f"{rank:03d}"
    pack = root / "inputs" / number
    if rank != 1 and not pack.exists():
        from arrange import ReviewRequired, prepare

        if not (root / "midi" / f"{number}.mid").is_file():
            return {
                "status": "unavailable",
                "review": "missing_midi",
                "reason": "No permitted local MIDI",
            }
        if not (root / "midi" / f"{number}.json").is_file():
            return {
                "status": "needs_review",
                "review": "needs_chorus",
                "reason": "No reviewed arrangement plan",
            }
        try:
            pack = prepare(root, song)
        except ReviewRequired as error:
            return {"status": "unsuitable", "review": error.stage, "reason": str(error)}
        except (ValueError, EOFError) as error:
            return {"status": "unsuitable", "reason": str(error)}
    score, backing = pack / "score.json", pack / "backing.wav"
    missing = [file.name for file in (score, backing) if not file.is_file()]
    if missing:
        return {"status": "missing", "missing": missing}

    data = json.loads(score.read_bytes())
    if (data["title"], data["artist"]) != (song["title"], song["artist"]):
        raise ValueError("Pack title or artist does not match the catalogue")
    captions = lyrics(data["lines"])
    slug = re.sub("[^a-z0-9]+", "-", song["title"].lower()).strip("-")
    folder = root / f"{number}-{slug}"
    output = folder / render_revision(
        pack,
        (
            RENDERER,
            RENDERER.with_name("chorus.py"),
            RENDERER.with_name("delivery.py"),
            RUNTIME / "s0.vvm",
            RUNTIME / "runtime",
        ),
    )
    if not output.exists():
        folder.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=folder) as temp:
            # Isolate native singer failures and publish only complete versions.
            subprocess.run(
                [sys.executable, str(RENDERER), str(pack), "--out", temp],
                check=True,
                timeout=120,
            )
            (Path(temp) / "japanese.lrc").write_text(captions, encoding="utf-8")
            validate_render(Path(temp), pack, data)
            Path(temp).rename(output)
    required = [
        "japanese.mp3",
        "japanese.wav",
        "japanese.lrc",
        "vocal.npy",
        "vocal.wav",
        "backing.wav",
        "score.json",
        "review.json",
    ]
    if (pack / "manifest.json").is_file():
        required.append("manifest.json")
    if not all((output / name).is_file() for name in required):
        raise ValueError("Incomplete render")
    review = json.loads((output / "review.json").read_text())
    return {
        "status": "ready",
        "review": review["status"],
        "folder": str(output.relative_to(root)),
        "pack": str(pack.relative_to(root)),
    }


def main() -> int:
    songs = json.loads((ROOT / "bakaraoke-500.json").read_bytes())
    library = ROOT / "songs"
    library.mkdir(exist_ok=True)
    # One local publisher at a time; never let an older run replace the index.
    lock = (library / ".render.lock").open("a")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    rows = []
    # Check the current pilot revisions before examining other inputs.
    for song in sorted(songs, key=lambda s: s["rank"] not in PILOTS):
        try:
            result = build_one(library, song, expanded=pilots_approved(rows))
        except (
            OSError,
            ValueError,
            KeyError,
            IndexError,
            TypeError,
            subprocess.SubprocessError,
        ) as error:
            result = {
                "status": "failed",
                "review": "render_failed",
                "reason": str(error),
            }
        rows.append({**song, **result})
    rows.sort(key=lambda row: row["rank"])
    with TemporaryDirectory(dir=library) as temp:
        index = Path(temp) / "index.json"
        index.write_text(
            json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        index.replace(library / "index.json")
    lock.close()
    counts = Counter(row["status"] for row in rows)
    print(
        f"{len(rows)} songs: "
        + ", ".join(f"{count} {state}" for state, count in counts.items())
        + ". See songs/index.json"
    )
    return int(counts["failed"] > 0)


if __name__ == "__main__":
    sys.exit(main())

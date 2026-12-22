"""Bundle real, licensed excerpts into a portable, network-free review page."""

import base64
import io
import json
from importlib.resources import files
from pathlib import Path

from .captions import export, quality, review_page, waveform
from .media import duration_ms, fresh_dir, write_job


def example(info, audio, video=None, *, embed=True):
    """A and B keep their independent cue clocks. Only B is editable."""
    duration = duration_ms(audio)
    for track in ("reference", "cues"):
        quality(info[track], duration)
    if not 0 <= info["focus"] < duration:
        raise ValueError("The review point must be inside the recording.")
    case = dict(info, duration=duration, offset=0, peaks=waveform(io.BytesIO(audio)))
    if embed:
        case["wav"] = "data:audio/wav;base64," + base64.b64encode(audio).decode()
        if video:
            case["movie"] = "data:video/mp4;base64," + base64.b64encode(video).decode()
    return case


def demo_assets(*, english, portable):
    assets = files("cue_direct").joinpath("samples")
    pair, radio = json.loads(assets.joinpath("tracks.json").read_text(encoding="utf-8"))
    wav = assets.joinpath("bridge.wav").read_bytes()
    film = assets.joinpath("bridge.mp4").read_bytes()
    call = assets.joinpath("apollo.wav").read_bytes()
    examples = [example(pair, wav, film, embed=portable), example(radio, call, embed=portable)]
    examples[0]["english"] = english
    return examples, wav, film, call


def checkout_page():
    """Build the static entry point for an extracted source tree."""
    cases, *_ = demo_assets(english=True, portable=False)
    cases[0].update(wav="cue_direct/samples/bridge.wav", movie="cue_direct/samples/bridge.mp4")
    cases[1]["wav"] = "cue_direct/samples/apollo.wav"
    return "<!-- Generated with python -m cue_direct.demo -->\n" + review_page(cases)


def demo(target, *, english=False, portable=False):
    with fresh_dir(target) as job:
        examples, wav, film, call = demo_assets(english=english, portable=portable)
        if portable:
            (job / "standalone.html").write_text(review_page(examples), encoding="utf-8")
        # The Windows WebKit port can stall on inline media. Use files for the normal demo.
        examples[0].update(wav="../blind.wav", movie="../bridge.mp4")
        examples[1]["wav"] = "../apollo.wav"
        (job / "bridge.mp4").write_bytes(film)
        (job / "apollo.wav").write_bytes(call)
        (job / "blind.wav").write_bytes(wav)
        (job / "CREDITS.md").write_bytes(files("cue_direct").joinpath("samples/CREDITS.md").read_bytes())
        meta = write_job(job, wav, "Recorded film dialogue. Precomputed captions. Offline only.", demo=True)
        export(job, {"cues": examples[0]["cues"]}, meta, examples=examples)
    return {
        "demo": "Two recorded examples. The default SRT and WAV use the film. No model call.",
        "open": str((target / "subtitles/review.html").resolve()),
        "portable_html": str((target / "standalone.html").resolve()) if portable else None,
        "srt": str(target / "subtitles/zh-cn.srt"),
        "credits": str(target / "CREDITS.md"),
    }


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    if not (root / "pyproject.toml").is_file():
        raise SystemExit("Run this from a Cue Direct source checkout.")
    (root / "demo.html").write_text(checkout_page(), encoding="utf-8", newline="\n")

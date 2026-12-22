"""Optional word-level transcription via faster-whisper (pip install karaoke-captions[asr])."""

from __future__ import annotations

from .srt import Cue


def transcribe_words(path: str, model_size: str = "small", language: str | None = None):
    """Yield cues with real word timestamps from audio or video."""
    try:
        from faster_whisper import WhisperModel
    except ImportError as e:  # pragma: no cover
        raise SystemExit(
            "Transcription needs the optional ASR extra:\n"
            "  pip install 'karaoke-captions[asr]'\n"
            "(or feed an SRT file instead)"
        ) from e

    model = WhisperModel(model_size, device="auto", compute_type="auto")
    segments, _info = model.transcribe(path, language=language, word_timestamps=True)
    cues: list[Cue] = []
    for seg in segments:
        text = " ".join(w.word.strip() for w in seg.words)
        cues.append(Cue(seg.start, seg.end, text))
    return cues

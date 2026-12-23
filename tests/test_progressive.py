"""Tests for progressive speech-aware chunking, overlap deduplication, and queue recovery."""

from __future__ import annotations

import time
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import soundfile as sf

from audioflow.config import load_config
from audioflow.progressive import ProgressiveSessionWorker, deduplicate_segments
from audioflow.providers import ASRProviderMode, ASRProviderRouter
from audioflow.transcriber import OfflineTranscriber, TranscriptSegment


def test_deduplicate_segments_merges_overlapping_boundary_phrases() -> None:
    segs = [
        TranscriptSegment(0.0, 14.8, "ME", "Good morning team let us review the quarterly", "en"),
        TranscriptSegment(13.8, 22.0, "ME", "review the quarterly engineering timeline today.", "en"),
        TranscriptSegment(14.0, 14.7, "ME", "the quarterly", "en"),
        TranscriptSegment(5.0, 7.0, "SYSTEM AUDIO", "Sounds good to me.", "en"),
    ]
    cleaned = deduplicate_segments(segs, overlap_tolerance_sec=1.5)
    me_texts = " ".join(s.text for s in cleaned if s.source == "ME")
    assert me_texts.count("quarterly") == 1
    assert "engineering timeline today." in me_texts
    assert any(s.source == "SYSTEM AUDIO" and "Sounds good" in s.text for s in cleaned)


def test_progressive_worker_streams_live_and_recovers_missed_spans(tmp_path: Path) -> None:
    cfg = load_config()
    cfg.transcription.progressive_enabled = True
    cfg.transcription.progressive_chunk_seconds = 5.0
    cfg.transcription.progressive_overlap_seconds = 1.0
    cfg.transcription.progressive_max_queue_chunks = 4
    cfg.transcription.vad_pre_gate = False
    cfg.transcription.normalize_low_volume = False

    call_idx = 0

    class _MockWhisperModel:
        def transcribe(self, audio: np.ndarray, **kwargs: object) -> tuple[list[object], object]:
            nonlocal call_idx
            call_idx += 1
            return (
                [SimpleNamespace(start=0.2, end=1.2, text=f"Chunk {call_idx} speech")],
                SimpleNamespace(language="en", language_probability=0.99),
            )

    transcriber = OfflineTranscriber(cfg, model_factory=lambda *a, **kw: _MockWhisperModel())
    router = ASRProviderRouter(cfg, whisper_backend=transcriber)
    router.set_provider_mode(ASRProviderMode.WHISPER_LOCAL)

    live_received: list[TranscriptSegment] = []
    worker = ProgressiveSessionWorker(cfg, router, on_live_segment=live_received.append)

    sr = 16000
    # Feed 11s of PCM audio (triggers two 5s chunks + 1s tail)
    total_samples = sr * 11
    full_audio = np.full(total_samples, 0.05, dtype=np.float32)
    pcm = (full_audio * 32767.0).astype(np.int16).tobytes()
    for off in range(0, len(pcm), sr * 2):
        worker.feed_pcm("ME", pcm[off : off + sr * 2], sr)
        time.sleep(0.02)

    mic_wav = tmp_path / "microphone.wav"
    sys_wav = tmp_path / "system_audio.wav"
    sf.write(str(mic_wav), full_audio, sr, subtype="PCM_16")
    sf.write(str(sys_wav), np.zeros(sr * 11, dtype=np.float32), sr, subtype="PCM_16")

    res = worker.finalize(
        tmp_path,
        mic_wav,
        sys_wav,
        {"session_id": "prog_test", "duration_seconds": 11.0},
    )
    assert res.progressive is True
    assert res.finalization_latency_seconds is not None
    assert len(res.segments) >= 2
    assert len(live_received) >= 1
    assert (tmp_path / "transcript.txt").is_file()
    assert (tmp_path / "transcript.json").is_file()

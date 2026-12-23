"""Progressive buffered speech-aware transcription worker with overlap deduplication."""

from __future__ import annotations

import math
import queue
import re
import threading
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from faster_whisper.vad import VadOptions, get_speech_timestamps
from scipy.signal import resample_poly

from audioflow.audio_diagnostics import analyze_audio_track, diagnose_session_interlocutors
from audioflow.cloud_transcription import assign_speakers_to_cloud_output, run_local_sherpa_diarization
from audioflow.config import AppConfig
from audioflow.providers import ASRProviderRouter
from audioflow.transcriber import (
    TranscriptionResult,
    TranscriptSegment,
    load_audio_16k_mono,
    write_transcript_outputs,
)

_SR = 16000


@dataclass(frozen=True, slots=True)
class ProgressiveStatus:
    """Live progress and backlog metrics for progressive transcription."""

    enabled: bool
    active_provider: str
    is_cloud: bool
    chunks_enqueued: int
    chunks_completed: int
    backlog_chunks: int
    backlog_audio_seconds: float
    dropped_progressive_chunks: int
    is_finalizing: bool
    finalization_progress: float


def _norm_word(word: str) -> str:
    return re.sub(r"[^\w]", "", word.lower())


def deduplicate_segments(
    segments: list[TranscriptSegment],
    overlap_tolerance_sec: float = 1.5,
) -> list[TranscriptSegment]:
    """Deduplicate overlapping boundary phrases across progressive chunks per audio source."""
    if not segments:
        return []

    by_source: dict[str, list[TranscriptSegment]] = {}
    for seg in segments:
        by_source.setdefault(seg.source, []).append(seg)

    cleaned: list[TranscriptSegment] = []
    for source_segs in by_source.values():
        ordered = sorted(source_segs, key=lambda s: (s.start, s.end))
        kept: list[TranscriptSegment] = []
        for seg in ordered:
            text = seg.text.strip()
            if not text:
                continue
            if not kept:
                kept.append(
                    TranscriptSegment(
                        start=seg.start,
                        end=seg.end,
                        source=seg.source,
                        text=text,
                        language=seg.language,
                    )
                )
                continue

            prev = kept[-1]
            curr_raw = text.split()
            curr_norm = [_norm_word(w) for w in curr_raw if _norm_word(w)]
            if curr_norm:
                c_joined = " ".join(curr_norm)
                already_covered = False
                for recent in kept[-4:]:
                    if seg.start < recent.end + 0.25 and seg.end <= recent.end + overlap_tolerance_sec:
                        r_norm = [_norm_word(w) for w in recent.text.split() if _norm_word(w)]
                        if r_norm and len(curr_norm) <= len(r_norm) and c_joined in " ".join(r_norm):
                            already_covered = True
                            break
                if already_covered:
                    continue

            # Only check boundary deduplication when segments are near or overlapping in time
            if seg.start <= prev.end + overlap_tolerance_sec:
                prev_raw = prev.text.split()
                prev_norm = [_norm_word(w) for w in prev_raw if _norm_word(w)]

                if prev_norm and curr_norm:
                    if prev_norm == curr_norm:
                        if seg.end > prev.end:
                            kept[-1] = TranscriptSegment(
                                start=prev.start,
                                end=seg.end,
                                source=prev.source,
                                text=prev.text,
                                language=prev.language,
                            )
                        continue

                    # Exact containment when timestamps overlap
                    if seg.start < prev.end and len(curr_norm) <= len(prev_norm):
                        p_joined = " ".join(prev_norm)
                        if c_joined in p_joined:
                            continue

                    # Suffix-prefix word overlap (k >= 2 words, or 1 word if timestamps overlap tightly)
                    max_k = min(len(prev_norm), len(curr_norm))
                    overlap_k = 0
                    min_k = 1 if seg.start < prev.end - 0.1 else 2
                    for k in range(max_k, min_k - 1, -1):
                        if prev_norm[-k:] == curr_norm[:k]:
                            overlap_k = k
                            break

                    if overlap_k > 0:
                        # Map normalized word count back to raw tokens
                        consumed = 0
                        norm_seen = 0
                        for tok in curr_raw:
                            consumed += 1
                            if _norm_word(tok):
                                norm_seen += 1
                                if norm_seen >= overlap_k:
                                    break
                        remainder = " ".join(curr_raw[consumed:]).lstrip(" ,.;:-").strip()
                        if not remainder:
                            if seg.end > prev.end:
                                kept[-1] = TranscriptSegment(
                                    start=prev.start,
                                    end=seg.end,
                                    source=prev.source,
                                    text=prev.text,
                                    language=prev.language,
                                )
                            continue
                        text = remainder
                        new_start = max(seg.start, prev.end)
                        kept.append(
                            TranscriptSegment(
                                start=round(new_start, 3),
                                end=round(max(new_start + 0.05, seg.end), 3),
                                source=seg.source,
                                text=text,
                                language=seg.language,
                            )
                        )
                        continue

            kept.append(
                TranscriptSegment(
                    start=seg.start,
                    end=seg.end,
                    source=seg.source,
                    text=text,
                    language=seg.language,
                )
            )
        cleaned.extend(kept)

    return sorted(cleaned, key=lambda s: (s.start, s.end, s.source))


@dataclass(slots=True)
class _ChunkJob:
    source: str
    audio_16k: np.ndarray
    chunk_start_sec: float
    new_audio_start_sec: float
    new_audio_end_sec: float


class ProgressiveSessionWorker:
    """Single-worker incremental ASR processor fed from live DualAudioRecorder PCM chunks."""

    def __init__(
        self,
        config: AppConfig,
        router: ASRProviderRouter,
        on_live_segment: Callable[[TranscriptSegment], None] | None = None,
        vad_cut_fn: Callable[[np.ndarray], int | None] | None = None,
        diarization_fn: Callable[[Path, AppConfig], tuple[list[dict[str, Any]], float]] | None = None,
    ) -> None:
        self._config = config
        self._router = router
        self._on_live_segment = on_live_segment
        self._vad_cut_fn = vad_cut_fn
        self._diarization_fn = diarization_fn

        t_cfg = config.transcription
        is_cloud = bool(router.get_active_provider_info().get("is_cloud", False))
        chunk_sec = config.cloud_transcription.live_chunk_seconds if is_cloud else t_cfg.progressive_chunk_seconds
        self._chunk_samples = int(round(chunk_sec * _SR))
        self._overlap_samples = min(
            int(round(t_cfg.progressive_overlap_seconds * _SR)),
            max(0, self._chunk_samples // 4),
        )

        self._started_at = time.perf_counter()
        self._first_segment_latency_seconds: float | None = None

        self._queue: queue.Queue[_ChunkJob | None] = queue.Queue(maxsize=t_cfg.progressive_max_queue_chunks)
        self._buf_lock = threading.Lock()
        self._buffers: dict[str, np.ndarray] = {
            "ME": np.zeros(0, dtype=np.float32),
            "SYSTEM AUDIO": np.zeros(0, dtype=np.float32),
        }
        self._buffer_start_sample: dict[str, int] = {"ME": 0, "SYSTEM AUDIO": 0}
        self._total_samples_seen: dict[str, int] = {"ME": 0, "SYSTEM AUDIO": 0}

        self._state_lock = threading.Lock()
        self._chunks_enqueued = 0
        self._chunks_completed = 0
        self._dropped_chunks = 0
        self._is_finalizing = False
        self._finalization_progress = 0.0
        self._final_enqueue_target = 0

        self._committed_segments: list[TranscriptSegment] = []
        self._missed_spans: list[tuple[str, float, float]] = []
        self._track_stats: dict[str, dict[str, Any]] = {
            "ME": {"languages": [], "load_s": 0.0, "inf_s": 0.0, "gain_db": 0.0},
            "SYSTEM AUDIO": {"languages": [], "load_s": 0.0, "inf_s": 0.0, "gain_db": 0.0},
        }
        self._stopped = False
        self._worker_thread = threading.Thread(
            target=self._worker_loop,
            name="AudioFlowProgressiveASR",
            daemon=True,
        )
        self._worker_thread.start()

    def _find_speech_cut_sample(self, buf: np.ndarray) -> int:
        """Pick a speech-aware silence boundary near the end of buf, else chunk_samples."""
        target = min(buf.size, self._chunk_samples)
        if target < _SR * 4:
            return target
        if self._vad_cut_fn is not None:
            custom = self._vad_cut_fn(buf[:target])
            if custom is not None and _SR <= custom <= target:
                return custom

        search_window = min(target, _SR * 4)
        tail = buf[target - search_window : target]
        try:
            speech = get_speech_timestamps(
                tail,
                VadOptions(
                    threshold=min(self._config.transcription.vad_threshold, 0.4),
                    min_silence_duration_ms=250,
                ),
                sampling_rate=_SR,
            )
            if not speech:
                return target
            last_end = int(speech[-1]["end"])
            # If trailing silence after last speech end is >= 200ms, cut right after speech + 100ms pad
            if tail.size - last_end >= int(0.2 * _SR):
                cut_in_tail = min(tail.size, last_end + int(0.1 * _SR))
                candidate = (target - search_window) + cut_in_tail
                if candidate >= _SR * 3:
                    return candidate
        except Exception:
            pass
        return target

    @staticmethod
    def _resample_int16_to_16k(pcm_bytes: bytes, sample_rate: int) -> np.ndarray:
        if not pcm_bytes:
            return np.zeros(0, dtype=np.float32)
        samples = np.frombuffer(pcm_bytes, dtype=np.int16).astype(np.float32) / 32768.0
        if sample_rate == _SR or samples.size == 0:
            return np.ascontiguousarray(samples, dtype=np.float32)
        divisor = math.gcd(_SR, int(sample_rate))
        up = _SR // divisor
        down = int(sample_rate) // divisor
        return np.ascontiguousarray(resample_poly(samples, up, down).astype(np.float32), dtype=np.float32)

    def feed_pcm(self, source_label: str, pcm_bytes: bytes, sample_rate: int) -> None:
        """Accept live mono INT16 PCM from recorder, buffer, and enqueue speech-aware chunks."""
        if self._stopped or not pcm_bytes:
            return
        audio_16k = self._resample_int16_to_16k(pcm_bytes, sample_rate)
        if audio_16k.size == 0:
            return

        jobs_to_enqueue: list[_ChunkJob] = []
        with self._buf_lock:
            if source_label not in self._buffers:
                return
            buf = np.concatenate([self._buffers[source_label], audio_16k])
            self._total_samples_seen[source_label] += audio_16k.size

            while buf.size >= self._chunk_samples:
                cut = self._find_speech_cut_sample(buf)
                keep_overlap = min(self._overlap_samples, cut // 2)
                chunk_start_sample = self._buffer_start_sample[source_label]
                chunk_audio = np.ascontiguousarray(buf[:cut], dtype=np.float32)
                new_start_sec = chunk_start_sample / _SR
                new_end_sec = (chunk_start_sample + cut) / _SR
                jobs_to_enqueue.append(
                    _ChunkJob(
                        source=source_label,
                        audio_16k=chunk_audio,
                        chunk_start_sec=chunk_start_sample / _SR,
                        new_audio_start_sec=new_start_sec,
                        new_audio_end_sec=new_end_sec,
                    )
                )
                advance = max(1, cut - keep_overlap)
                buf = buf[advance:]
                self._buffer_start_sample[source_label] = chunk_start_sample + advance

            self._buffers[source_label] = buf

        for job in jobs_to_enqueue:
            self._enqueue_nonblocking(job)

    def _enqueue_nonblocking(self, job: _ChunkJob) -> None:
        try:
            self._queue.put_nowait(job)
            with self._state_lock:
                self._chunks_enqueued += 1
        except queue.Full:
            with self._state_lock:
                self._dropped_chunks += 1
                self._missed_spans.append((job.source, job.new_audio_start_sec, job.new_audio_end_sec))

    def _worker_loop(self) -> None:
        while True:
            job = self._queue.get()
            try:
                if job is None:
                    return
                self._process_chunk(job)
            finally:
                self._queue.task_done()

    def _process_chunk(self, job: _ChunkJob) -> None:
        try:
            segs, info = self._router.transcribe_array(
                job.audio_16k,
                job.source,
                time_offset=job.chunk_start_sec,
                track_duration=job.audio_16k.size / _SR,
            )
        except Exception:
            with self._state_lock:
                self._missed_spans.append((job.source, job.new_audio_start_sec, job.new_audio_end_sec))
                self._chunks_completed += 1
            return

        new_live: list[TranscriptSegment] = []
        with self._state_lock:
            stat = self._track_stats[job.source]
            stat["load_s"] += float(info.get("model_load_seconds", 0.0) or 0.0)
            stat["inf_s"] += float(info.get("inference_seconds", 0.0) or 0.0)
            if info.get("gain_applied_db"):
                stat["gain_db"] = max(float(stat["gain_db"]), float(info["gain_applied_db"]))
            lang = info.get("language")
            if lang and lang not in ("none", "unknown"):
                stat["languages"].append(str(lang))

            if segs:
                before_count = len(self._committed_segments)
                merged = deduplicate_segments(
                    [*self._committed_segments, *segs],
                    overlap_tolerance_sec=max(1.5, self._config.transcription.progressive_overlap_seconds + 0.5),
                )
                self._committed_segments = merged
                if len(merged) > before_count:
                    new_live = merged[before_count:]
                    if self._first_segment_latency_seconds is None:
                        self._first_segment_latency_seconds = round(time.perf_counter() - self._started_at, 3)

            self._chunks_completed += 1
            if self._is_finalizing and self._final_enqueue_target > 0:
                self._finalization_progress = min(
                    0.95,
                    self._chunks_completed / float(self._final_enqueue_target),
                )

        if self._on_live_segment is not None:
            for seg in new_live:
                try:
                    self._on_live_segment(seg)
                except Exception:
                    pass

    def get_status(self) -> ProgressiveStatus:
        """Return live backlog, completion count, and provider state."""
        info = self._router.get_active_provider_info()
        with self._state_lock:
            q_size = self._queue.qsize()
            pending_chunks = max(0, self._chunks_enqueued - self._chunks_completed)
            backlog_chunks = max(q_size, pending_chunks)
            backlog_sec = round(backlog_chunks * self._config.transcription.progressive_chunk_seconds, 1)
            return ProgressiveStatus(
                enabled=True,
                active_provider=str(info["effective_provider"]),
                is_cloud=bool(info["is_cloud"]),
                chunks_enqueued=self._chunks_enqueued,
                chunks_completed=self._chunks_completed,
                backlog_chunks=backlog_chunks,
                backlog_audio_seconds=backlog_sec,
                dropped_progressive_chunks=self._dropped_chunks,
                is_finalizing=self._is_finalizing,
                finalization_progress=round(self._finalization_progress, 3),
            )

    def get_live_segments(self) -> list[TranscriptSegment]:
        """Return snapshot of deduplicated segments committed so far."""
        with self._state_lock:
            return list(self._committed_segments)

    def finalize(
        self,
        session_dir: Path,
        mic_wav: Path,
        system_wav: Path,
        metadata: dict[str, Any],
        progress_callback: Callable[[str], None] | None = None,
    ) -> TranscriptionResult:
        """Flush remaining tail audio, drain queue, recover missed spans, and write final transcript."""
        session_dir.mkdir(parents=True, exist_ok=True)
        fin_t0 = time.perf_counter()

        with self._state_lock:
            self._is_finalizing = True
            self._finalization_progress = 0.05

        if progress_callback:
            progress_callback("Finalizing progressive transcription backlog...")

        # Flush remaining buffered audio per track
        tail_jobs: list[_ChunkJob] = []
        with self._buf_lock:
            for source_label in ("ME", "SYSTEM AUDIO"):
                buf = self._buffers[source_label]
                if buf.size > 0:
                    start_sample = self._buffer_start_sample[source_label]
                    tail_jobs.append(
                        _ChunkJob(
                            source=source_label,
                            audio_16k=np.ascontiguousarray(buf, dtype=np.float32),
                            chunk_start_sec=start_sample / _SR,
                            new_audio_start_sec=start_sample / _SR,
                            new_audio_end_sec=(start_sample + buf.size) / _SR,
                        )
                    )
                    self._buffers[source_label] = np.zeros(0, dtype=np.float32)

        for job in tail_jobs:
            # During finalization, block briefly or record missed span if completely full
            try:
                self._queue.put(job, timeout=2.0)
                with self._state_lock:
                    self._chunks_enqueued += 1
            except queue.Full:
                with self._state_lock:
                    self._dropped_chunks += 1
                    self._missed_spans.append((job.source, job.new_audio_start_sec, job.new_audio_end_sec))

        with self._state_lock:
            self._final_enqueue_target = max(1, self._chunks_enqueued)

        self._queue.put(None)
        self._worker_thread.join()

        # Recover any spans dropped due to queue saturation directly from saved WAV/FLAC
        with self._state_lock:
            missed = list(self._missed_spans)
            self._missed_spans.clear()

        mic_audio, mic_dur = load_audio_16k_mono(mic_wav) if mic_wav.is_file() else (np.zeros(0, dtype=np.float32), 0.0)
        sys_audio, sys_dur = load_audio_16k_mono(system_wav) if system_wav.is_file() else (np.zeros(0, dtype=np.float32), 0.0)

        if missed:
            track_arrays = {"ME": mic_audio, "SYSTEM AUDIO": sys_audio}
            for src, s_sec, e_sec in missed:
                arr = track_arrays.get(src)
                if arr is None or arr.size == 0:
                    continue
                s_idx = max(0, int(round(s_sec * _SR)))
                e_idx = min(arr.size, int(round(e_sec * _SR)))
                if e_idx <= s_idx:
                    continue
                segs, info = self._router.transcribe_array(
                    arr[s_idx:e_idx],
                    src,
                    time_offset=s_sec,
                    track_duration=(e_idx - s_idx) / _SR,
                )
                with self._state_lock:
                    self._track_stats[src]["inf_s"] += float(info.get("inference_seconds", 0.0) or 0.0)
                    self._track_stats[src]["load_s"] += float(info.get("model_load_seconds", 0.0) or 0.0)
                    if segs:
                        self._committed_segments.extend(segs)

        with self._state_lock:
            merged = deduplicate_segments(
                self._committed_segments,
                overlap_tolerance_sec=max(1.5, self._config.transcription.progressive_overlap_seconds + 0.5),
            )

        provider_info = self._router.get_active_provider_info()
        used_provider = str(provider_info["effective_provider"])
        used_cloud = bool(provider_info["is_cloud"])

        diar_source = "disabled"
        diar_seconds = 0.0
        t_cfg = self._config.transcription
        if (
            used_cloud
            and t_cfg.diarization_enabled
            and self._config.cloud_transcription.diarization_mode != "disabled"
            and (self._diarization_fn is not None or self._router.upstream_backend.is_available())
            and merged
        ):
            if progress_callback:
                progress_callback("Attributing speakers to Fast Cloud live transcript (Sherpa-ONNX)...")
            diar_fn = self._diarization_fn or (lambda p, c: run_local_sherpa_diarization(p, c))
            mic_non_silent = mic_wav.is_file() and mic_audio.size > 0 and float(np.max(np.abs(mic_audio))) >= t_cfg.silence_peak_threshold
            sys_non_silent = system_wav.is_file() and sys_audio.size > 0 and float(np.max(np.abs(sys_audio))) >= t_cfg.silence_peak_threshold
            mic_diar: list[dict[str, Any]] = []
            sys_diar: list[dict[str, Any]] = []
            try:
                with ThreadPoolExecutor(max_workers=2, thread_name_prefix="AudioFlowProgDiar") as pool:
                    mf = pool.submit(diar_fn, mic_wav, self._config) if mic_non_silent else None
                    sf_fut = pool.submit(diar_fn, system_wav, self._config) if sys_non_silent else None
                    if mf is not None:
                        mic_diar, d_t = mf.result()
                        diar_seconds += d_t
                    if sf_fut is not None:
                        sys_diar, d_t = sf_fut.result()
                        diar_seconds += d_t

                mic_role = "AUDIO" if not system_wav.is_file() else "ME"
                me_segs = [s for s in merged if s.source == "ME"]
                sys_segs = [s for s in merged if s.source == "SYSTEM AUDIO"]
                other_segs = [s for s in merged if s.source not in {"ME", "SYSTEM AUDIO"}]
                if me_segs and mic_diar:
                    me_segs, _ = assign_speakers_to_cloud_output(me_segs, [], mic_diar, mic_role)
                if sys_segs and sys_diar:
                    sys_segs, _ = assign_speakers_to_cloud_output(sys_segs, [], sys_diar, "SYSTEM AUDIO")
                if mic_diar or sys_diar:
                    merged = sorted([*me_segs, *sys_segs, *other_segs], key=lambda s: (s.start, s.end, s.source))
                    diar_source = "sherpa_onnx_finalize"
            except Exception:
                diar_source = "fallback_undiarized"

        with self._state_lock:
            self._committed_segments = merged
            me_stats = dict(self._track_stats["ME"])
            sys_stats = dict(self._track_stats["SYSTEM AUDIO"])
            self._finalization_progress = 1.0

        mic_diag = analyze_audio_track(
            mic_audio,
            track_label="ME",
            silence_peak_threshold=t_cfg.silence_peak_threshold,
            gain_applied_db=float(me_stats["gain_db"]),
        )
        sys_diag = analyze_audio_track(
            sys_audio,
            track_label="SYSTEM AUDIO",
            silence_peak_threshold=t_cfg.silence_peak_threshold,
            gain_applied_db=float(sys_stats["gain_db"]),
        )
        audio_warnings = diagnose_session_interlocutors(
            mic_diag,
            sys_diag,
            selected_loopback_name=metadata.get("loopback_device_name"),
        )
        audio_diagnostics = {"ME": mic_diag.to_dict(), "SYSTEM AUDIO": sys_diag.to_dict()}

        finalization_latency = round(time.perf_counter() - fin_t0, 3)
        model_load_seconds = round(float(me_stats["load_s"]) + float(sys_stats["load_s"]), 3)
        inference_seconds = round(float(me_stats["inf_s"]) + float(sys_stats["inf_s"]), 3)
        audio_duration = max(float(metadata.get("duration_seconds", 0.0) or 0.0), mic_dur, sys_dur)
        total_elapsed = round(model_load_seconds + inference_seconds, 3)
        rtf = round(total_elapsed / max(audio_duration, 0.001), 4)
        inference_rtf = round(inference_seconds / max(audio_duration, 0.001), 4)

        def _dominant_lang(langs: list[str], is_silent: bool) -> str | None:
            if is_silent or not langs:
                return None
            return max(set(langs), key=langs.count)

        detected_languages = {
            "ME": {
                "language": _dominant_lang(me_stats["languages"], mic_diag.is_silent),
                "duration": round(mic_dur, 3),
                "skipped_silence": mic_diag.is_silent,
                "gain_applied_db": float(me_stats["gain_db"]),
                "model_load_seconds": round(float(me_stats["load_s"]), 3),
                "inference_seconds": round(float(me_stats["inf_s"]), 3),
            },
            "SYSTEM AUDIO": {
                "language": _dominant_lang(sys_stats["languages"], sys_diag.is_silent),
                "duration": round(sys_dur, 3),
                "skipped_silence": sys_diag.is_silent,
                "gain_applied_db": float(sys_stats["gain_db"]),
                "model_load_seconds": round(float(sys_stats["load_s"]), 3),
                "inference_seconds": round(float(sys_stats["inf_s"]), 3),
            },
        }
        model_info = {
            "provider": used_provider,
            "requested_mode": provider_info["requested_mode"],
            "model": t_cfg.parakeet_model_dir if used_provider == "parakeet_local" else t_cfg.model_repo_folder,
            "cpu_threads": t_cfg.cpu_threads,
            "progressive": True,
            "progressive_chunk_seconds": round(self._chunk_samples / float(_SR), 2),
            "chunks_processed": self._chunks_completed,
            "dropped_progressive_chunks": self._dropped_chunks,
            "first_segment_latency_seconds": self._first_segment_latency_seconds,
            "diarization_source": diar_source,
            "local_diarization_seconds": round(diar_seconds, 3),
            "offline": not used_cloud,
        }
        if used_cloud:
            model_info["cloud_provider"] = self._config.cloud_transcription.provider

        txt_path = session_dir / "transcript.txt"
        json_path = session_dir / "transcript.json"
        write_transcript_outputs(
            txt_path=txt_path,
            json_path=json_path,
            metadata=metadata,
            segments=merged,
            detected_languages=detected_languages,
            model_info=model_info,
            elapsed=finalization_latency,
            audio_duration=audio_duration,
            rtf=rtf,
            model_load_seconds=model_load_seconds,
            inference_seconds=inference_seconds,
            inference_rtf=inference_rtf,
            provider=used_provider,
            is_cloud=used_cloud,
            progressive=True,
            finalization_latency_seconds=finalization_latency,
            audio_warnings=audio_warnings,
            audio_diagnostics=audio_diagnostics,
        )

        self._router.parakeet_backend._schedule_idle_unload()
        self._router.whisper_backend._schedule_idle_unload()

        return TranscriptionResult(
            segments=merged,
            detected_languages=detected_languages,
            elapsed_seconds=finalization_latency,
            audio_duration_seconds=round(audio_duration, 3),
            real_time_factor=rtf,
            transcript_txt_path=txt_path,
            transcript_json_path=json_path,
            model_info=model_info,
            model_load_seconds=model_load_seconds,
            inference_seconds=inference_seconds,
            inference_rtf=inference_rtf,
            provider=used_provider,
            is_cloud=used_cloud,
            progressive=True,
            finalization_latency_seconds=finalization_latency,
            audio_warnings=audio_warnings,
            audio_diagnostics=audio_diagnostics,
        )

    def abort(self) -> None:
        """Stop worker thread cleanly without finalizing outputs (used on app shutdown)."""
        self._stopped = True
        try:
            self._queue.put_nowait(None)
        except queue.Full:
            pass
        if self._worker_thread.is_alive():
            self._worker_thread.join(timeout=2.0)

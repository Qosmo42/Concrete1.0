"""Per-stream ASR background worker threads combining Silero VAD and Vosk.

One ``AsrStreamWorker`` runs for ``you`` (microphone) and one runs for
``other`` (system audio), ensuring neither stream stalls the other or the UI.
"""

from __future__ import annotations

import logging
import queue
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from occi.asr.engine import Hotword, StreamingAsrEngine
from occi.asr.hotwords import HotwordSessionManager, load_pack_hotwords
from occi.asr.normalizer import HinglishNormalizer
from occi.asr.postprocess import (
    AsrPostProcessor,
    EnglishDomainLexicon,
    default_custom_corrections_path,
)
from occi.asr.sherpa_engine import SherpaOfflineEngine, SherpaStreamingEngine
from occi.asr.two_pass import HinglishHintMonitor, SecondPassCoordinator
from occi.asr.vosk_engine import VoskModelCache, VoskStreamingEngine
from occi.audio.ring_buffer import AudioRingBuffer
from occi.audio.vad import SileroVadModel, VadSegmenter
from occi.config import AppConfig, get_data_dir, resolve_app_path
from occi.events import AudioFrame, Speaker, Utterance
from occi.packs.loader import KnowledgePack
from occi.system.cpu_budget import CpuBudgetScheduler
from occi.system.model_manifest import verify_model_path_against_manifest

_LOGGER = logging.getLogger("occi.asr.worker")


class AsrStreamWorker:
    """Consumes ``AudioFrame``s from one stream, runs VAD + Vosk, and emits ``Utterance``s."""

    def __init__(
        self,
        speaker: Speaker,
        frame_queue: queue.Queue[AudioFrame],
        vad_segmenter: VadSegmenter,
        recognizer: StreamingAsrEngine,
        on_utterance: Callable[[Utterance], None],
        on_error: Callable[[str], None] | None = None,
        *,
        cpu_budget: CpuBudgetScheduler | None = None,
        second_pass: SecondPassCoordinator | None = None,
        turn_ring_seconds: float = 20.0,
        sample_rate: int = 16000,
        recognizer_factory: Callable[[], StreamingAsrEngine] | None = None,
        error_rebuild_threshold: int = 3,
    ) -> None:
        self.speaker = speaker
        self._frame_queue = frame_queue
        self._vad = vad_segmenter
        self._recognizer = recognizer
        self._on_utterance = on_utterance
        self._on_error = on_error
        self._cpu_budget = cpu_budget
        self._second_pass = second_pass
        self._recognizer_factory = recognizer_factory
        self._error_rebuild_threshold = max(1, int(error_rebuild_threshold))
        self._turn_ring = AudioRingBuffer(
            max(1, int(round(turn_ring_seconds * sample_rate)))
        )

        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._last_timestamp_s = 0.0
        self._hw_lock = threading.Lock()
        self._pending_hotwords: list[Hotword] | None = None
        self._active_hotwords: list[Hotword] = []
        self.frame_errors = 0
        self.rebuilds = 0
        self._consecutive_errors = 0

    def set_hotwords(self, hotwords: list[Hotword]) -> None:
        """Schedule a thread-safe hotword update applied between frames."""
        with self._hw_lock:
            self._active_hotwords = list(hotwords)
            self._pending_hotwords = list(hotwords)

    def _apply_pending_hotwords(self) -> None:
        with self._hw_lock:
            hw = self._pending_hotwords
            self._pending_hotwords = None
        if hw is not None:
            self._recognizer.set_hotwords(hw)

    def start(self) -> None:
        """Start the ASR worker thread."""
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(
            target=self._run_loop,
            name=f"occi-asr-{self.speaker}",
            daemon=True,
        )
        self._thread.start()

    def stop(self, timeout: float = 2.0) -> None:
        """Stop the ASR worker thread and flush any pending utterance."""
        self._stop_event.set()
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=timeout)
        self._thread = None

    @property
    def is_alive(self) -> bool:
        """Return True while the ASR worker thread is running."""
        return self._thread is not None and self._thread.is_alive()

    def _safe_process_frame(self, frame: AudioFrame) -> None:
        """Isolate per-frame exceptions and rebuild recognizer on error bursts (D6)."""
        try:
            self._process_frame(frame)
            self._consecutive_errors = 0
        except Exception as exc:
            self.frame_errors += 1
            self._consecutive_errors += 1
            _LOGGER.warning(
                "ASR frame processing failed on '%s' (%s, streak=%d)",
                self.speaker,
                type(exc).__name__,
                self._consecutive_errors,
            )
            if (
                self._consecutive_errors >= self._error_rebuild_threshold
                and self._recognizer_factory is not None
            ):
                try:
                    self._recognizer = self._recognizer_factory()
                    with self._hw_lock:
                        if self._active_hotwords:
                            self._recognizer.set_hotwords(list(self._active_hotwords))
                    self.rebuilds += 1
                    self._consecutive_errors = 0
                    if self._on_error is not None:
                        self._on_error(
                            f"ASR recognizer rebuilt on {self.speaker} after error burst"
                        )
                except Exception as rebuild_exc:
                    _LOGGER.warning(
                        "ASR recognizer rebuild failed on '%s' (%s)",
                        self.speaker,
                        type(rebuild_exc).__name__,
                    )
            elif self._on_error is not None and self._consecutive_errors == 1:
                self._on_error(
                    f"ASR frame error ({self.speaker}): {type(exc).__name__}"
                )

    def _run_loop(self) -> None:
        try:
            while not self._stop_event.is_set():
                try:
                    frame = self._frame_queue.get(timeout=0.1)
                except queue.Empty:
                    continue
                self._safe_process_frame(frame)

            # Drain remaining queued frames quickly on stop.
            while not self._frame_queue.empty():
                try:
                    frame = self._frame_queue.get_nowait()
                except queue.Empty:
                    break
                self._safe_process_frame(frame)

            final_utt = self._recognizer.finalize(self._last_timestamp_s)
            if final_utt is not None:
                self._on_utterance(final_utt)
        except Exception as exc:
            _LOGGER.exception(
                "ASR worker fatal error on '%s' (%s)", self.speaker, type(exc).__name__
            )
            if self._on_error is not None:
                self._on_error(f"ASR error ({self.speaker}): {type(exc).__name__}")

    def _submit_turn_pass2(self, pass1_utt: Utterance) -> None:
        turn_pcm = self._turn_ring.read_last(len(self._turn_ring))
        self._turn_ring.clear()
        if self._second_pass is None or turn_pcm.size == 0:
            turn_pcm.fill(0)
            return
        with self._hw_lock:
            hw = list(self._active_hotwords)
        self._second_pass.submit_turn(pass1_utt, turn_pcm, hw, self._on_utterance)

    def _process_frame(self, frame: AudioFrame) -> None:
        self._apply_pending_hotwords()
        self._last_timestamp_s = frame.timestamp_s
        if self._cpu_budget is not None:
            self._cpu_budget.update_asr_backlog(self.speaker, self._frame_queue.qsize())
        decision = self._vad.process_frame(frame)
        for speech_frame in decision.emit_frames:
            if not speech_frame.is_synthetic_silence:
                self._turn_ring.append(speech_frame.pcm16)
            for utt in self._recognizer.accept_pcm16(
                speech_frame.pcm16,
                speech_frame.timestamp_s,
            ):
                self._on_utterance(utt)
                if utt.is_final:
                    self._submit_turn_pass2(utt)

        if decision.end_of_turn:
            eot_ts = time.perf_counter()
            final_utt = self._recognizer.finalize(
                frame.timestamp_s,
                eot_detected_s=eot_ts,
            )
            if final_utt is not None:
                self._on_utterance(final_utt)
                self._submit_turn_pass2(final_utt)
            else:
                self._turn_ring.clear()


class AsrPipelineManager:
    """Manages shared VAD/Vosk models and starts dual-stream ASR workers."""

    def __init__(
        self,
        config: AppConfig,
        app_dir: Path,
        you_frame_queue: queue.Queue[AudioFrame],
        other_frame_queue: queue.Queue[AudioFrame],
        on_utterance: Callable[[Utterance], None],
        on_error: Callable[[str], None] | None = None,
        cpu_budget: CpuBudgetScheduler | None = None,
    ) -> None:
        self._config = config
        self._app_dir = app_dir
        self._you_queue = you_frame_queue
        self._other_queue = other_frame_queue
        self._on_utterance = on_utterance
        self._on_error = on_error
        self._cpu_budget = cpu_budget or CpuBudgetScheduler()

        self._vad_model: SileroVadModel | None = None
        self._model_cache = VoskModelCache(config.asr, app_dir=app_dir)
        self._normalizer = HinglishNormalizer.from_json_file(
            primary_path=resolve_app_path(config.asr.normalizer_path, app_dir=app_dir),
            custom_path=get_data_dir() / "hinglish_normalizer_custom.json",
        )
        self._lexicon = EnglishDomainLexicon.from_json_file(
            primary_path=resolve_app_path(
                config.asr.english_corrections_path, app_dir=app_dir
            ),
            custom_path=default_custom_corrections_path(),
        )
        self._postprocessor = AsrPostProcessor(
            hinglish_normalizer=self._normalizer,
            english_lexicon=self._lexicon,
            enable_itn=config.asr.itn_enabled,
        )
        self._state_lock = threading.RLock()
        self._generation = 0
        self._active_session_id: str | None = None
        self._active_language: str = config.asr.session_language
        self._workers: list[AsrStreamWorker] = []
        self._running = False
        self._custom_vocab: list[str] | None = None
        self._active_pack: KnowledgePack | None = None
        self._hotword_manager: HotwordSessionManager | None = None
        self._active_hotwords: list[Hotword] = []
        self._second_pass: SecondPassCoordinator | None = None
        self._hint_monitor = HinglishHintMonitor()

    @property
    def is_running(self) -> bool:
        """Return True while ASR workers are active."""
        with self._state_lock:
            return self._running

    @property
    def generation(self) -> int:
        """Monotonic start/stop/switch generation counter (D7)."""
        with self._state_lock:
            return self._generation

    def set_custom_vocab(self, words: list[str] | None) -> None:
        """Set optional pack vocabulary hints for future ASR sessions."""
        self._custom_vocab = words

    def set_active_pack(self, pack: KnowledgePack | None) -> None:
        """Refresh hotword biasing terms when the active knowledge pack changes."""
        self._active_pack = pack
        if pack is None or not self._config.asr.hotwords.enabled:
            self._hotword_manager = None
            self._active_hotwords = []
            return
        base_hw = load_pack_hotwords(
            pack,
            default_boost=self._config.asr.hotwords.default_boost,
            max_entries=self._config.asr.hotwords.max_entries,
        )
        self._hotword_manager = HotwordSessionManager(
            pack,
            base_hotwords=base_hw,
            max_entries=self._config.asr.hotwords.max_entries,
            session_boost=self._config.asr.hotwords.session_boost,
            ttl_seconds=self._config.asr.hotwords.session_boost_ttl_s,
        )
        self._active_hotwords = self._hotword_manager.active_hotwords()
        for worker in self._workers:
            worker.set_hotwords(self._active_hotwords)

    def boost_intent(self, intent: str) -> None:
        """Temporarily boost hotwords linked to ``intent`` for 60 seconds."""
        if (
            not self._config.asr.hotwords.enabled
            or self._hotword_manager is None
            or not intent
            or intent == "other"
        ):
            return
        updated = self._hotword_manager.record_intent(intent)
        self._active_hotwords = updated
        for worker in self._workers:
            worker.set_hotwords(updated)

    def active_hotword_count(self) -> int:
        """Return count of currently active hotwords."""
        return len(self._active_hotwords)

    def should_show_hinglish_hint(self, utt: Utterance) -> bool:
        """Update sliding 60s quality monitor and report if Hindi/Hinglish hint applies."""
        return self._hint_monitor.record_utterance(
            utt,
            session_language=self._config.asr.session_language,
        )

    def runtime_health_stats(
        self,
        *,
        dropped_audio_count: int = 0,
    ) -> dict[str, object]:
        """Return non-PII ASR health summary (drops, Pass-2 hits, conf, hotwords)."""
        p2 = (
            self._second_pass.stats()
            if self._second_pass is not None
            else {
                "pass2_requests": 0,
                "pass2_completed": 0,
                "pass2_skipped": 0,
                "pass2_hit_rate": 0.0,
                "pass2_delay_p95_ms": 0.0,
            }
        )
        return {
            "dropped_audio_count": int(dropped_audio_count),
            "hotword_count": len(self._active_hotwords),
            "avg_confidence_by_stream": self._hint_monitor.avg_confidence_by_stream(),
            "cpu_budget": self._cpu_budget.stats(),
            **p2,
        }

    def _build_second_pass_coordinator(self) -> SecondPassCoordinator | None:
        sp = self._config.asr.second_pass
        if not sp.enabled or sp.engine == "none":
            return None
        if self._config.low_memory_mode and sp.engine == "sherpa_moonshine":
            _LOGGER.warning(
                "Moonshine second-pass requires 8 GB+ profile; skipping in low_memory_mode."
            )
            return None
        if sp.engine not in {"sherpa_moonshine", "sherpa_zipformer"}:
            return None
        default_rel = (
            "models/asr/sherpa-onnx-moonshine-base-en-int8"
            if sp.engine == "sherpa_moonshine"
            else "models/asr/sherpa-indian-en-zipformer-int8"
        )
        model_dir = resolve_app_path(sp.model or default_rel, app_dir=self._app_dir)
        ok, msg = verify_model_path_against_manifest(
            self._app_dir,
            model_dir,
            trust_custom=bool(self._config.llm.trust_custom_model),
        )
        if not ok:
            raise RuntimeError(f"Second-pass ASR manifest check failed: {msg}")
        offline = SherpaOfflineEngine(
            model_dir=model_dir,
            engine_type=sp.engine,
            sample_rate=self._config.audio.sample_rate,
            num_threads=sp.num_threads,
            hotwords_score=self._config.asr.hotwords.default_boost,
        )
        return SecondPassCoordinator(
            offline,
            cpu_budget=self._cpu_budget,
            postprocessor=self._postprocessor,
            sample_rate=self._config.audio.sample_rate,
            is_whisper=False,
        )

    def _verify_and_ensure_vad(self) -> None:
        vad_path = resolve_app_path(self._config.vad.model_path, app_dir=self._app_dir)
        ok, msg = verify_model_path_against_manifest(
            self._app_dir,
            vad_path,
            trust_custom=bool(self._config.llm.trust_custom_model),
        )
        if not ok:
            raise RuntimeError(f"VAD model manifest check failed: {msg}")
        if self._vad_model is None:
            self._vad_model = SileroVadModel(
                model_path=vad_path,
                sample_rate=self._config.audio.sample_rate,
            )

    def preload_models(self, language: str | None = None) -> None:
        """Verify and load the Silero VAD ONNX model and active language's Vosk model (D5)."""
        with self._state_lock:
            active_lang = language or self._config.asr.session_language
            self._verify_and_ensure_vad()
            engine_name, model_ref = self._resolve_first_pass_engine(active_lang)
            if engine_name == "vosk":
                self._model_cache.get_model(active_lang, keep_only_active=True)
            else:
                rel = (
                    "models/asr/sherpa-indian-en-zipformer-int8"
                    if not model_ref or model_ref == "auto"
                    else model_ref
                )
                model_dir = resolve_app_path(rel, app_dir=self._app_dir)
                ok, msg = verify_model_path_against_manifest(
                    self._app_dir,
                    model_dir,
                    trust_custom=bool(self._config.llm.trust_custom_model),
                )
                if not ok:
                    raise RuntimeError(
                        f"First-pass Sherpa manifest check failed: {msg}"
                    )

    def _resolve_first_pass_engine(self, active_lang: str) -> tuple[str, str]:
        fp = self._config.asr.first_pass
        override = fp.language_overrides.get(active_lang, {})
        engine_name = str(override.get("engine") or fp.engine or "vosk")
        model_ref = str(override.get("model") or fp.model or "auto")
        return engine_name, model_ref

    def _build_stream_recognizer(
        self,
        *,
        speaker: Speaker,
        session_id: str,
        active_lang: str,
        vosk_model: Any,
    ) -> StreamingAsrEngine:
        engine_name, model_ref = self._resolve_first_pass_engine(active_lang)
        if engine_name == "sherpa_zipformer":
            if not model_ref or model_ref == "auto":
                model_ref = "models/asr/sherpa-indian-en-zipformer-int8"
            model_dir = resolve_app_path(model_ref, app_dir=self._app_dir)
            ok, msg = verify_model_path_against_manifest(
                self._app_dir,
                model_dir,
                trust_custom=bool(self._config.llm.trust_custom_model),
            )
            if not ok:
                raise RuntimeError(f"Sherpa ASR model manifest check failed: {msg}")
            hw_file: Path | None = None
            if (
                self._config.asr.hotwords.enabled
                and self._active_pack is not None
                and self._active_pack.folder is not None
            ):
                candidate = self._active_pack.folder / "hotwords.txt"
                if candidate.is_file():
                    hw_file = candidate
            return SherpaStreamingEngine(
                model_dir=model_dir,
                speaker=speaker,
                session_id=session_id,
                language=active_lang,
                normalizer=self._postprocessor,
                sample_rate=self._config.audio.sample_rate,
                num_threads=self._config.asr.first_pass.num_threads,
                hotwords_score=self._config.asr.hotwords.default_boost,
                hotwords_file=hw_file,
            )
        return VoskStreamingEngine(
            model=vosk_model,
            speaker=speaker,
            session_id=session_id,
            language=active_lang,
            normalizer=self._postprocessor,
            sample_rate=self._config.audio.sample_rate,
            custom_vocab=self._custom_vocab,
        )

    def _spawn_stream_worker(
        self,
        *,
        speaker: Speaker,
        frame_queue: queue.Queue[AudioFrame],
        session_id: str,
        active_lang: str,
        vosk_model: Any,
        chunk_ms: int,
    ) -> AsrStreamWorker:
        if self._vad_model is None:
            raise RuntimeError(
                "Silero VAD model must be loaded before spawning stream workers."
            )
        vad_session = self._vad_model.create_stream_session()
        segmenter = VadSegmenter(
            scorer=vad_session.score_chunk,
            threshold=self._config.vad.threshold,
            min_silence_ms=self._config.vad.min_silence_ms,
            speech_pad_ms=self._config.vad.speech_pad_ms,
            chunk_ms=chunk_ms,
        )

        def _make_rec() -> StreamingAsrEngine:
            return self._build_stream_recognizer(
                speaker=speaker,
                session_id=session_id,
                active_lang=active_lang,
                vosk_model=vosk_model,
            )

        recognizer = _make_rec()
        worker = AsrStreamWorker(
            speaker=speaker,
            frame_queue=frame_queue,
            vad_segmenter=segmenter,
            recognizer=recognizer,
            on_utterance=self._on_utterance,
            on_error=self._on_error,
            cpu_budget=self._cpu_budget,
            second_pass=self._second_pass,
            turn_ring_seconds=self._config.asr.second_pass.max_turn_seconds,
            sample_rate=self._config.audio.sample_rate,
            recognizer_factory=_make_rec,
        )
        if self._active_hotwords:
            worker.set_hotwords(self._active_hotwords)
        worker.start()
        return worker

    def _chunk_ms(self) -> int:
        return max(
            1,
            int(
                round(
                    self._config.audio.chunk_samples
                    * 1000
                    / self._config.audio.sample_rate
                )
            ),
        )

    def start(self, session_id: str, language: str | None = None) -> int:
        """Start dual-stream VAD + ASR workers under one generation lock (D5, D6, D7)."""
        with self._state_lock:
            if self._running:
                self.stop()
            self._generation += 1
            active_gen = self._generation
            active_lang = language or self._config.asr.session_language
            engine_name, _ = self._resolve_first_pass_engine(active_lang)
            self._verify_and_ensure_vad()
            vosk_model: Any = None
            if engine_name == "vosk":
                vosk_model = self._model_cache.get_model(
                    active_lang, keep_only_active=True
                )
            if self._vad_model is None:
                raise RuntimeError("Silero VAD model failed to preload.")

            chunk_ms = self._chunk_ms()
            self._hint_monitor.reset()
            self._second_pass = self._build_second_pass_coordinator()
            self._workers = [
                self._spawn_stream_worker(
                    speaker=speaker,  # type: ignore[arg-type]
                    frame_queue=q,
                    session_id=session_id,
                    active_lang=active_lang,
                    vosk_model=vosk_model,
                    chunk_ms=chunk_ms,
                )
                for speaker, q in (
                    ("you", self._you_queue),
                    ("other", self._other_queue),
                )
            ]
            self._active_session_id = session_id
            self._active_language = active_lang
            self._running = True
            _LOGGER.info(
                "ASR pipeline started (session=%s, language=%s, gen=%d)",
                session_id,
                active_lang,
                active_gen,
            )
            return active_gen

    def switch_language(self, session_id: str, language: str) -> int:
        """Atomically stop old ASR workers and start new language workers under lock (D7)."""
        with self._state_lock:
            self.stop()
            return self.start(session_id=session_id, language=language)

    def check_health(self) -> int:
        """Supervisor check: respawn any crashed ASR worker while pipeline is running (D6)."""
        restarted = 0
        with self._state_lock:
            if (
                not self._running
                or self._vad_model is None
                or not self._active_session_id
            ):
                return 0
            engine_name, _ = self._resolve_first_pass_engine(self._active_language)
            vosk_model = (
                self._model_cache.get_model(
                    self._active_language, keep_only_active=True
                )
                if engine_name == "vosk"
                else None
            )
            chunk_ms = self._chunk_ms()
            updated: list[AsrStreamWorker] = []
            for worker in self._workers:
                if worker.is_alive:
                    updated.append(worker)
                    continue
                _LOGGER.warning(
                    "ASR supervisor restarting dead worker '%s'", worker.speaker
                )
                q = self._you_queue if worker.speaker == "you" else self._other_queue
                updated.append(
                    self._spawn_stream_worker(
                        speaker=worker.speaker,
                        frame_queue=q,
                        session_id=self._active_session_id,
                        active_lang=self._active_language,
                        vosk_model=vosk_model,
                        chunk_ms=chunk_ms,
                    )
                )
                restarted += 1
            self._workers = updated
        return restarted

    def stop(self) -> None:
        """Stop both ASR worker threads cleanly under the generation lock (D7)."""
        with self._state_lock:
            self._generation += 1
            if not self._running and not self._workers:
                return
            for worker in self._workers:
                worker.stop()
            if self._second_pass is not None:
                self._second_pass.wait_idle(timeout_s=2.0)
            self._workers.clear()
            self._running = False
            self._active_session_id = None
            _LOGGER.info("ASR pipeline stopped.")

    def unload_models(self) -> None:
        """Release cached Vosk models (used when switching modes or shutting down)."""
        self._model_cache.unload_all()


def create_asr_pipeline_or_report(
    config: AppConfig,
    app_dir: Path,
    you_queue: queue.Queue[AudioFrame],
    other_queue: queue.Queue[AudioFrame],
    on_utterance: Callable[[Utterance], None],
    on_error: Callable[[str], None] | None = None,
) -> Any:
    """Create ``AsrPipelineManager`` cleanly."""
    return AsrPipelineManager(
        config=config,
        app_dir=app_dir,
        you_frame_queue=you_queue,
        other_frame_queue=other_queue,
        on_utterance=on_utterance,
        on_error=on_error,
    )

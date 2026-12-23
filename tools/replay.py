"""Full-pipeline offline WAV replay tool writing transcripts and suggestions to JSON.

Feeds ``you.wav`` and/or ``other.wav`` through resampling, Silero VAD, Vosk ASR,
Hinglish normalization, redaction, context tracking, pack retrieval, and the
local LLM / cards-only recommender without requiring live audio hardware.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import uuid
import wave
from collections.abc import Callable
from dataclasses import asdict, replace
from pathlib import Path
from typing import Any

import numpy as np
import psutil

APP_DIR = Path(__file__).resolve().parent.parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from occi.asr.engine import Hotword  # noqa: E402
from occi.asr.hotwords import (  # noqa: E402
    HotwordSessionManager,
    load_pack_hotwords,
)
from occi.asr.normalizer import HinglishNormalizer  # noqa: E402
from occi.asr.postprocess import (  # noqa: E402
    AsrPostProcessor,
    EnglishDomainLexicon,
)
from occi.asr.sherpa_engine import (  # noqa: E402
    SherpaOfflineEngine,
    SherpaStreamingEngine,
)
from occi.asr.vosk_engine import VoskModelCache, VoskStreamingEngine  # noqa: E402
from occi.audio.frontend import AudioFrontend  # noqa: E402
from occi.audio.resample import (  # noqa: E402
    downmix_to_mono,
    float_to_pcm16,
    resample_pcm16,
)
from occi.audio.ring_buffer import AudioRingBuffer  # noqa: E402
from occi.audio.vad import SileroVadModel, VadSegmenter  # noqa: E402
from occi.config import AppConfig, load_config, resolve_app_path  # noqa: E402
from occi.conversation.context import ContextEngine  # noqa: E402
from occi.conversation.redact import redact_sensitive_text  # noqa: E402
from occi.conversation.transcript import TranscriptManager  # noqa: E402
from occi.events import AudioFrame, Speaker, Utterance  # noqa: E402
from occi.intelligence.llm_engine import LocalLlmEngine  # noqa: E402
from occi.intelligence.recommender import LlmBackend, RecommenderService  # noqa: E402
from occi.intelligence.retrieval import KnowledgeRetriever  # noqa: E402
from occi.intelligence.rules import match_pack_rules  # noqa: E402
from occi.intelligence.trigger import (  # noqa: E402
    build_pack_vocabulary,
    evaluate_trigger,
)
from occi.packs.loader import load_all_packs  # noqa: E402
from occi.system.offline_guard import install_offline_guard  # noqa: E402
from occi.system.timing import TimingRecord, summarize_stage_percentiles  # noqa: E402


def _sample_proc_memory_mb() -> dict[str, float]:
    """Return current process memory usage in MB (private, USS, RSS)."""
    proc = psutil.Process(os.getpid())
    try:
        info = proc.memory_full_info()
        private_b = float(getattr(info, "private", info.uss))
        uss_b = float(info.uss)
        rss_b = float(info.rss)
    except Exception:
        info_basic = proc.memory_info()
        rss_b = float(info_basic.rss)
        private_b = float(getattr(info_basic, "private", rss_b))
        uss_b = rss_b
    mb = 1024.0 * 1024.0
    return {
        "private_mb": round(private_b / mb, 2),
        "uss_mb": round(uss_b / mb, 2),
        "rss_mb": round(rss_b / mb, 2),
    }


class _OfflineTurnAdapter:
    """Thin StreamingAsrEngine adapter wrapping an OfflineAsrEngine for eval harness."""

    def __init__(
        self,
        offline_engine: SherpaOfflineEngine,
        speaker: Speaker,
        session_id: str,
        language: str,
        normalizer: HinglishNormalizer,
    ) -> None:
        self._engine = offline_engine
        self._speaker = speaker
        self._session_id = session_id
        self._language = language
        self._normalizer = normalizer
        self._chunks: list[np.ndarray] = []
        self._start_ts: float | None = None
        self._hotwords: list[Hotword] = []

    def accept_pcm16(self, samples: np.ndarray, ts: float) -> list[Utterance]:
        if samples.size > 0:
            if self._start_ts is None:
                self._start_ts = ts
            self._chunks.append(samples.copy())
        return []

    def finalize(
        self, ts: float, eot_detected_s: float | None = None
    ) -> Utterance | None:
        if not self._chunks:
            return None
        pcm = np.concatenate(self._chunks)
        start_s = self._start_ts if self._start_ts is not None else ts
        self._chunks.clear()
        self._start_ts = None
        res = self._engine.decode(pcm, hotwords=self._hotwords or None)
        if not res.text:
            return None
        eot = eot_detected_s if eot_detected_s is not None else time.perf_counter()
        return Utterance(
            id=uuid.uuid4().hex,
            session_id=self._session_id,
            speaker=self._speaker,
            start_time=start_s,
            end_time=ts,
            text=res.text,
            normalized_text=self._normalizer.normalize(res.text),
            language=self._language,
            is_final=True,
            eot_detected_s=eot,
            asr_final_s=time.perf_counter(),
            words=res.words,
            avg_confidence=res.avg_confidence,
            asr_pass=2,
        )

    def set_hotwords(self, hotwords: list[Hotword]) -> None:
        self._hotwords = list(hotwords)

    def reset(self) -> None:
        self._chunks.clear()
        self._start_ts = None


def load_wav_as_frames(
    wav_path: Path,
    speaker: Speaker,
    chunk_samples: int = 512,
    sample_rate: int = 16000,
    trailing_silence_s: float = 1.0,
    pre_resample_fn: Callable[[Any, int], Any] | None = None,
) -> list[AudioFrame]:
    """Read a 16-bit PCM WAV file and split into aligned 512-sample 16 kHz frames."""
    with wave.open(str(wav_path), "rb") as wf:
        channels = wf.getnchannels()
        sample_width = wf.getsampwidth()
        rate = wf.getframerate()
        if sample_width != 2:
            raise ValueError(
                f"{wav_path} must be 16-bit PCM WAV (got {sample_width * 8}-bit)."
            )
        raw = wf.readframes(wf.getnframes())

    pcm = np.frombuffer(raw, dtype=np.int16)
    if pre_resample_fn is not None:
        mono_native = float_to_pcm16(downmix_to_mono(pcm, channels=channels))
        denoised = pre_resample_fn(mono_native, rate)
        mono_16k = resample_pcm16(
            denoised,
            in_rate=rate,
            out_rate=sample_rate,
            in_channels=1,
        )
    else:
        mono_16k = resample_pcm16(
            pcm,
            in_rate=rate,
            out_rate=sample_rate,
            in_channels=channels,
        )
    pad_samples = int(round(trailing_silence_s * sample_rate))
    if pad_samples > 0:
        mono_16k = np.concatenate((mono_16k, np.zeros(pad_samples, dtype=np.int16)))

    frames: list[AudioFrame] = []
    ts = 0.0
    dt = float(chunk_samples) / float(sample_rate)
    for start in range(0, mono_16k.size, chunk_samples):
        chunk = mono_16k[start : start + chunk_samples]
        if chunk.size < chunk_samples:
            padded = np.zeros(chunk_samples, dtype=np.int16)
            padded[: chunk.size] = chunk
            chunk = padded
        frames.append(
            AudioFrame(
                speaker=speaker,
                pcm16=chunk,
                timestamp_s=ts,
                sample_rate=sample_rate,
            )
        )
        ts += dt
    return frames


def run_replay(
    wav_you: Path | None,
    wav_other: Path | None,
    pack_id: str | None = None,
    language: str | None = None,
    config: AppConfig | None = None,
    app_dir: Path = APP_DIR,
    vad_scorer_factory: (
        Callable[[Speaker], Callable[[np.ndarray], float]] | None
    ) = None,
    recognizer_factory: (
        Callable[[Speaker, str, str, HinglishNormalizer], Any] | None
    ) = None,
    llm_backend: LlmBackend | None = None,
    asr_engine: str = "vosk",
    asr_model_dir: Path | None = None,
    hotwords_enabled: bool = False,
    denoise_enabled: bool = False,
    second_pass_enabled: bool = False,
) -> dict[str, Any]:
    """Run WAV files through the full OCCI pipeline and return a structured report dict."""
    if wav_you is None and wav_other is None:
        raise ValueError("Provide at least one WAV file (--you or --other).")

    cfg = config or load_config()
    if asr_model_dir is not None:
        resolved_override = str(asr_model_dir.resolve())
        cfg = cfg.model_copy(deep=True)
        effective_lang = language or cfg.asr.session_language
        if effective_lang == "english":
            cfg.asr.models.english = resolved_override
        else:
            cfg.asr.models.hindi_hinglish = resolved_override
    baseline_mem = _sample_proc_memory_mb()
    active_pack_id = pack_id or cfg.packs.active_pack
    active_lang = language or cfg.asr.session_language
    session_id = f"replay-{uuid.uuid4().hex[:8]}"

    packs_dir = resolve_app_path(cfg.packs.directory, app_dir=app_dir)
    packs = load_all_packs(packs_dir).packs
    if active_pack_id not in packs:
        raise ValueError(f"Pack '{active_pack_id}' not found in {packs_dir}.")
    pack = packs[active_pack_id]

    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)

    hinglish_norm = HinglishNormalizer.from_json_file(
        resolve_app_path(cfg.asr.normalizer_path, app_dir=app_dir)
    )
    lexicon = EnglishDomainLexicon.from_json_file(
        resolve_app_path(cfg.asr.english_corrections_path, app_dir=app_dir)
    )
    normalizer = AsrPostProcessor(
        hinglish_normalizer=hinglish_norm,
        english_lexicon=lexicon,
        enable_itn=cfg.asr.itn_enabled,
    )
    context_engine = ContextEngine(
        competitors=pack.manifest.entities.get("competitors", []),
        products=pack.manifest.entities.get("products", []),
        low_memory_mode=cfg.low_memory_mode,
        llm_summary_enabled=cfg.context.llm_summary_enabled,
    )
    transcript = TranscriptManager()

    owns_llm = llm_backend is None
    llm = (
        llm_backend
        if llm_backend is not None
        else LocalLlmEngine(cfg.llm, app_dir=app_dir)
    )
    if owns_llm and isinstance(llm, LocalLlmEngine):
        llm.load()

    recommender = RecommenderService(
        config=cfg,
        system_prompt_path=app_dir / "prompts" / "copilot_system.txt",
        retriever=retriever,
        context_engine=context_engine,
        llm_engine=llm,
    )
    recommender.set_active_pack(pack)

    # Set up VAD + ASR recognizers per speaker.
    vad_model: SileroVadModel | None = None
    if vad_scorer_factory is None:
        vad_path = resolve_app_path(cfg.vad.model_path, app_dir=app_dir)
        vad_model = SileroVadModel(vad_path, sample_rate=cfg.audio.sample_rate)

    vosk_cache: VoskModelCache | None = None
    vosk_model: Any = None
    use_sherpa = asr_engine in ("sherpa", "sherpa_zipformer")
    use_moonshine = asr_engine == "sherpa_moonshine"
    sherpa_model_dir: Path | None = None
    offline_engine: SherpaOfflineEngine | None = None
    if recognizer_factory is None:
        if use_sherpa:
            sherpa_model_dir = (
                resolve_app_path(str(asr_model_dir), app_dir=app_dir)
                if asr_model_dir is not None
                else resolve_app_path(
                    (
                        cfg.asr.first_pass.model
                        if cfg.asr.first_pass.model not in ("", "auto")
                        else "models/asr/sherpa-indian-en-zipformer-int8"
                    ),
                    app_dir=app_dir,
                )
            )
        elif use_moonshine:
            moon_dir = (
                resolve_app_path(str(asr_model_dir), app_dir=app_dir)
                if asr_model_dir is not None
                else resolve_app_path(
                    "models/asr/sherpa-onnx-moonshine-base-en-int8",
                    app_dir=app_dir,
                )
            )
            offline_engine = SherpaOfflineEngine(
                model_dir=moon_dir,
                engine_type="sherpa_moonshine",
                sample_rate=cfg.audio.sample_rate,
                num_threads=1,
            )
        else:
            vosk_cache = VoskModelCache(cfg.asr, app_dir=app_dir)
            vosk_model = vosk_cache.get_model(active_lang, keep_only_active=True)

    chunk_ms = max(
        1,
        int(round(cfg.audio.chunk_samples * 1000 / cfg.audio.sample_rate)),
    )
    use_hotwords = bool(hotwords_enabled or cfg.asr.hotwords.enabled)
    hotword_mgr: HotwordSessionManager | None = None
    pack_hotwords_file: Path | None = None
    last_hw_sig: tuple[tuple[str, float], ...] | None = None
    if use_hotwords:
        base_hw = load_pack_hotwords(
            pack,
            default_boost=cfg.asr.hotwords.default_boost,
            max_entries=cfg.asr.hotwords.max_entries,
        )
        hotword_mgr = HotwordSessionManager(
            pack,
            base_hotwords=base_hw,
            max_entries=cfg.asr.hotwords.max_entries,
            session_boost=cfg.asr.hotwords.session_boost,
            ttl_seconds=cfg.asr.hotwords.session_boost_ttl_s,
        )
        last_hw_sig = tuple((h.phrase.lower(), round(h.boost, 2)) for h in base_hw)
        if pack.folder is not None and (pack.folder / "hotwords.txt").is_file():
            pack_hotwords_file = pack.folder / "hotwords.txt"

    segmenters: dict[Speaker, VadSegmenter] = {}
    recognizers: dict[Speaker, Any] = {}
    frontends: dict[Speaker, AudioFrontend] = {}
    turn_rings: dict[Speaker, AudioRingBuffer] = {}
    frames_all: list[AudioFrame] = []
    audio_seconds_by_stream: dict[Speaker, float] = {}
    effective_denoise = bool(denoise_enabled or cfg.asr.frontend.denoise)
    effective_second_pass = bool(second_pass_enabled or cfg.asr.second_pass.enabled)
    pass2_engine: SherpaOfflineEngine | None = None
    if effective_second_pass and recognizer_factory is None:
        p2_type = (
            cfg.asr.second_pass.engine
            if cfg.asr.second_pass.engine in {"sherpa_moonshine", "sherpa_zipformer"}
            else ("sherpa_zipformer" if cfg.low_memory_mode else "sherpa_moonshine")
        )
        p2_rel = cfg.asr.second_pass.model or (
            "models/asr/sherpa-onnx-moonshine-base-en-int8"
            if p2_type == "sherpa_moonshine"
            else "models/asr/sherpa-indian-en-zipformer-int8"
        )
        pass2_dir = resolve_app_path(p2_rel, app_dir=app_dir)
        if pass2_dir.is_dir():
            pass2_engine = SherpaOfflineEngine(
                model_dir=pass2_dir,
                engine_type=p2_type,
                sample_rate=cfg.audio.sample_rate,
                num_threads=1,
            )

    for spk, path in (("you", wav_you), ("other", wav_other)):
        if path is None:
            continue
        speaker: Speaker = spk  # type: ignore[assignment]
        turn_rings[speaker] = AudioRingBuffer(
            int(round(cfg.asr.second_pass.max_turn_seconds * cfg.audio.sample_rate))
        )
        frontends[speaker] = AudioFrontend(
            speaker=speaker,
            sample_rate=cfg.audio.sample_rate,
            highpass_enabled=cfg.asr.frontend.highpass_enabled,
            agc_enabled=cfg.asr.frontend.agc_enabled,
            denoise_enabled=effective_denoise,
        )
        with wave.open(str(path), "rb") as wf:
            audio_seconds_by_stream[speaker] = wf.getnframes() / float(
                max(1, wf.getframerate())
            )
        scorer = (
            vad_scorer_factory(speaker)
            if vad_scorer_factory is not None
            else vad_model.create_stream_session().score_chunk  # type: ignore[union-attr]
        )
        segmenters[speaker] = VadSegmenter(
            scorer=scorer,
            threshold=cfg.vad.threshold,
            min_silence_ms=cfg.vad.min_silence_ms,
            speech_pad_ms=cfg.vad.speech_pad_ms,
            chunk_ms=chunk_ms,
        )
        if recognizer_factory is not None:
            recognizers[speaker] = recognizer_factory(
                speaker, session_id, active_lang, normalizer
            )
        elif use_sherpa and sherpa_model_dir is not None:
            recognizers[speaker] = SherpaStreamingEngine(
                model_dir=sherpa_model_dir,
                speaker=speaker,
                session_id=session_id,
                language=active_lang,
                normalizer=normalizer,
                sample_rate=cfg.audio.sample_rate,
                num_threads=cfg.asr.first_pass.num_threads,
                hotwords_score=cfg.asr.hotwords.default_boost,
                hotwords_file=pack_hotwords_file,
            )
        elif use_moonshine and offline_engine is not None:
            recognizers[speaker] = _OfflineTurnAdapter(
                offline_engine=offline_engine,
                speaker=speaker,
                session_id=session_id,
                language=active_lang,
                normalizer=normalizer,
            )
        else:
            recognizers[speaker] = VoskStreamingEngine(
                model=vosk_model,
                speaker=speaker,
                session_id=session_id,
                language=active_lang,
                normalizer=normalizer,
                sample_rate=cfg.audio.sample_rate,
            )
        frames_all.extend(
            load_wav_as_frames(
                path,
                speaker=speaker,
                chunk_samples=cfg.audio.chunk_samples,
                sample_rate=cfg.audio.sample_rate,
                pre_resample_fn=frontends[speaker].process_pre_resample,
            )
        )

    # Sort interleaved frames chronologically by timestamp.
    frames_all.sort(key=lambda f: f.timestamp_s)

    suggestions_out: list[dict[str, Any]] = []
    timing_records: list[TimingRecord] = []
    after_load_mem = _sample_proc_memory_mb()
    peak_mem = dict(after_load_mem)

    def _update_peak_mem() -> None:
        now_mem = _sample_proc_memory_mb()
        for key in ("private_mb", "uss_mb", "rss_mb"):
            peak_mem[key] = max(peak_mem[key], now_mem[key])

    def _on_final(utt: Utterance) -> None:
        safe = transcript.add_utterance(utt)
        context_engine.process_utterance(safe)
        if safe.speaker != "other":
            return
        matches = match_pack_rules(safe.normalized_text, pack.manifest)
        if hotword_mgr is not None and matches:
            nonlocal last_hw_sig
            updated_hw = hotword_mgr.record_intent(matches[0].intent)
            new_sig = tuple((h.phrase.lower(), round(h.boost, 2)) for h in updated_hw)
            if new_sig != last_hw_sig:
                last_hw_sig = new_sig
                for rec_inst in recognizers.values():
                    if hasattr(rec_inst, "set_hotwords"):
                        rec_inst.set_hotwords(updated_hw)
        finals_so_far = transcript.snapshot()[1] or [safe]
        top_cards = retriever.retrieve(
            pack=pack, recent_utterances=finals_so_far, top_k=1
        )
        decision = evaluate_trigger(
            safe,
            matches,
            min_words=cfg.trigger.min_words,
            retrieval_score=top_cards[0].score if top_cards else 0.0,
            retrieval_threshold=cfg.trigger.retrieval_threshold,
            pack_vocabulary=build_pack_vocabulary(pack),
            score_threshold=cfg.trigger.score_threshold,
        )
        if not decision.should_trigger:
            return
        finals = finals_so_far
        captured_card_s: float | None = None

        def _capture_card(_sug: Any, _timings: Any) -> None:
            nonlocal captured_card_s
            captured_card_s = time.perf_counter()

        sug, timings = recommender.generate_suggestion_sync(
            pack=pack,
            recent_utterances=finals,
            trigger_utterance=safe,
            force=False,
            on_card_ready=_capture_card,
        )
        ui_ts = time.perf_counter()
        _update_peak_mem()
        rec = TimingRecord.from_timestamps(
            utterance_id=sug.utterance_id,
            eot_detected_s=timings.eot_detected_s,
            asr_final_s=timings.asr_final_s,
            retrieval_done_s=timings.retrieval_done_s,
            llm_first_token_s=timings.llm_first_token_s,
            llm_complete_s=timings.llm_complete_s,
            ui_shown_s=ui_ts,
            used_cards_only=timings.used_cards_only,
            trigger_start_s=timings.trigger_start_s,
            card_shown_s=(
                captured_card_s
                if captured_card_s is not None
                else getattr(timings, "card_shown_s", None)
            ),
            prompt_tokens=int(getattr(timings, "prompt_tokens", 0)),
            prefill_ms=float(getattr(timings, "prefill_ms", 0.0)),
            llm_skipped=bool(getattr(timings, "llm_skipped", False)),
            cache_hit=bool(getattr(timings, "cache_hit", False)),
            timeout_count=int(getattr(timings, "timeout_count", 0)),
        )
        timing_records.append(rec)
        suggestions_out.append(
            {
                "id": sug.id,
                "utterance_id": sug.utterance_id,
                "trigger_reason": decision.reason,
                "should_suggest": sug.should_suggest,
                "intent": sug.intent,
                "suggested_reply": sug.suggested_reply,
                "reason": sug.reason,
                "strategy": sug.strategy,
                "confidence": sug.confidence,
                "card_ids_used": sug.card_ids_used,
                "has_unverified_numbers": sug.has_unverified_numbers,
                "timings": asdict(rec),
            }
        )

    try:
        last_ts: dict[Speaker, float] = {}
        vad_asr_seconds: dict[Speaker, float] = {spk: 0.0 for spk in segmenters}
        turn_onset_audio_s: dict[Speaker, float | None] = {
            spk: None for spk in segmenters
        }
        turn_onset_proc_s: dict[Speaker, float | None] = {
            spk: None for spk in segmenters
        }
        turn_got_partial: dict[Speaker, bool] = {spk: False for spk in segmenters}
        ttfp_audio_ms: list[float] = []
        ttfp_proc_ms: list[float] = []
        eot_to_final_ms: list[float] = []
        pass2_eot_to_final_ms: list[float] = []

        def _maybe_run_pass2(spk_key: Speaker, p1_utt: Utterance | None) -> None:
            ring = turn_rings[spk_key]
            turn_pcm = ring.read_last(len(ring))
            ring.clear()
            if p1_utt is None or pass2_engine is None or turn_pcm.size == 0:
                turn_pcm.fill(0)
                return
            t_p2 = time.perf_counter()
            try:
                res2 = pass2_engine.decode(turn_pcm)
                if res2.text and res2.text.strip():
                    p2_ms = (time.perf_counter() - t_p2) * 1000.0
                    pass2_eot_to_final_ms.append(round(p2_ms, 2))
                    p2_utt = replace(
                        p1_utt,
                        text=res2.text,
                        normalized_text=normalizer.normalize(res2.text),
                        words=res2.words if res2.words else p1_utt.words,
                        avg_confidence=(
                            res2.avg_confidence
                            if res2.avg_confidence is not None
                            else p1_utt.avg_confidence
                        ),
                        asr_pass=2,
                        asr_final_s=time.perf_counter(),
                    )
                    _on_final(p2_utt)
            finally:
                turn_pcm.fill(0)

        for frame in frames_all:
            spk = frame.speaker
            last_ts[spk] = frame.timestamp_s
            proc_pcm = frontends[spk].process_16k(frame.pcm16)
            if proc_pcm is not frame.pcm16:
                frame = AudioFrame(
                    speaker=spk,
                    pcm16=proc_pcm,
                    timestamp_s=frame.timestamp_s,
                    sample_rate=frame.sample_rate,
                )
            was_in_speech = segmenters[spk].in_speech
            t_proc0 = time.perf_counter()
            dec = segmenters[spk].process_frame(frame)
            if not was_in_speech and dec.in_speech:
                turn_onset_audio_s[spk] = (
                    dec.emit_frames[-1].timestamp_s
                    if dec.emit_frames
                    else frame.timestamp_s
                )
                turn_onset_proc_s[spk] = t_proc0
                turn_got_partial[spk] = False

            emitted_finals: list[Utterance] = []
            for speech_frame in dec.emit_frames:
                if not speech_frame.is_synthetic_silence:
                    turn_rings[spk].append(speech_frame.pcm16)
                for utt in recognizers[spk].accept_pcm16(
                    speech_frame.pcm16,
                    speech_frame.timestamp_s,
                ):
                    if utt.text.strip() and not turn_got_partial[spk]:
                        turn_got_partial[spk] = True
                        if turn_onset_audio_s[spk] is not None:
                            ttfp_audio_ms.append(
                                round(
                                    max(
                                        0.0,
                                        (utt.end_time - turn_onset_audio_s[spk])
                                        * 1000.0,
                                    ),
                                    2,
                                )
                            )
                        if turn_onset_proc_s[spk] is not None:
                            ttfp_proc_ms.append(
                                round(
                                    max(
                                        0.0,
                                        (time.perf_counter() - turn_onset_proc_s[spk])
                                        * 1000.0,
                                    ),
                                    2,
                                )
                            )
                    if utt.is_final:
                        emitted_finals.append(utt)
                        turn_onset_audio_s[spk] = None
                        turn_onset_proc_s[spk] = None
                        turn_got_partial[spk] = False

            fin_utt: Utterance | None = None
            if dec.end_of_turn:
                t_eot = time.perf_counter()
                fin_utt = recognizers[spk].finalize(
                    frame.timestamp_s,
                    eot_detected_s=t_eot,
                )
                if fin_utt is not None:
                    eot_to_final_ms.append(
                        round(max(0.0, (time.perf_counter() - t_eot) * 1000.0), 2)
                    )
                turn_onset_audio_s[spk] = None
                turn_onset_proc_s[spk] = None
                turn_got_partial[spk] = False
            vad_asr_seconds[spk] += time.perf_counter() - t_proc0
            for utt in emitted_finals:
                _on_final(utt)
                _maybe_run_pass2(spk, utt)
            if fin_utt is not None:
                _on_final(fin_utt)
                _maybe_run_pass2(spk, fin_utt)
            elif dec.end_of_turn:
                turn_rings[spk].clear()

        for spk, rec in recognizers.items():
            t_fin0 = time.perf_counter()
            fin = rec.finalize(last_ts.get(spk, 0.0), eot_detected_s=t_fin0)
            vad_asr_seconds[spk] += time.perf_counter() - t_fin0
            if fin is not None:
                eot_to_final_ms.append(
                    round(max(0.0, (time.perf_counter() - t_fin0) * 1000.0), 2)
                )
                _on_final(fin)
                _maybe_run_pass2(spk, fin)
            else:
                turn_rings[spk].clear()

        total_audio_s = sum(audio_seconds_by_stream.values())
        total_proc_s = sum(vad_asr_seconds.values())
        asr_metrics: dict[str, Any] = {
            spk: {
                "audio_seconds": round(audio_seconds_by_stream.get(spk, 0.0), 3),
                "processing_seconds": round(vad_asr_seconds.get(spk, 0.0), 4),
                "rtf": (
                    round(
                        vad_asr_seconds[spk] / audio_seconds_by_stream[spk],
                        4,
                    )
                    if audio_seconds_by_stream.get(spk, 0.0) > 0
                    else 0.0
                ),
            }
            for spk in segmenters
        }
        asr_metrics["total_audio_seconds"] = round(total_audio_s, 3)
        asr_metrics["total_processing_seconds"] = round(total_proc_s, 4)
        asr_metrics["overall_rtf"] = (
            round(total_proc_s / total_audio_s, 4) if total_audio_s > 0 else 0.0
        )

        finals_list = transcript.snapshot()[1]
        _update_peak_mem()
        return {
            "session_id": session_id,
            "pack_id": active_pack_id,
            "language": active_lang,
            "asr_engine": asr_engine,
            "hotwords_enabled": hotwords_enabled,
            "denoise_enabled": denoise_enabled,
            "second_pass_enabled": second_pass_enabled,
            "dropped_audio_count": 0,
            "llm_loaded": bool(llm.is_loaded),
            "memory": {
                "baseline": baseline_mem,
                "after_load": after_load_mem,
                "peak_private_mb": peak_mem["private_mb"],
                "peak_uss_mb": peak_mem["uss_mb"],
                "peak_rss_mb": peak_mem["rss_mb"],
            },
            "asr_metrics": asr_metrics,
            "asr_latency": {
                "pass_1": {
                    "ttfp_audio_ms": ttfp_audio_ms,
                    "ttfp_proc_ms": ttfp_proc_ms,
                    "eot_to_final_ms": eot_to_final_ms,
                },
                "pass_2": {
                    "ttfp_audio_ms": [],
                    "ttfp_proc_ms": [],
                    "eot_to_final_ms": pass2_eot_to_final_ms,
                },
            },
            "transcript": [
                {
                    "id": u.id,
                    "speaker": u.speaker,
                    "start_time": round(u.start_time, 3),
                    "end_time": round(u.end_time, 3),
                    "raw_text": redact_sensitive_text(u.text),
                    "text": u.normalized_text,
                }
                for u in finals_list
            ],
            "suggestions": suggestions_out,
            "context": {
                "topic": context_engine.state.current_topic,
                "summary": context_engine.state.summary,
                "open_issues": [i.to_dict() for i in context_engine.state.open_issues],
            },
            "timing_summary": summarize_stage_percentiles(timing_records),
        }
    finally:
        if owns_llm and isinstance(llm, LocalLlmEngine):
            llm.unload()
        if vosk_cache is not None:
            vosk_cache.unload_all()
        retriever.close()


def main() -> int:
    """CLI entry point for offline WAV replay."""
    parser = argparse.ArgumentParser(
        description="Replay you.wav / other.wav through the full OCCI pipeline."
    )
    parser.add_argument("--you", type=Path, default=None, help="Path to operator WAV")
    parser.add_argument(
        "--other", type=Path, default=None, help="Path to other party WAV"
    )
    parser.add_argument("--pack", type=str, default=None, help="Knowledge pack ID")
    parser.add_argument(
        "--language",
        choices=["english", "hindi_hinglish"],
        default=None,
        help="ASR session language",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("replay_report.json"),
        help="Output JSON report path",
    )
    args = parser.parse_args()

    cfg = load_config()
    install_offline_guard(allow_loopback=cfg.system.allow_loopback)

    report = run_replay(
        wav_you=args.you,
        wav_other=args.other,
        pack_id=args.pack,
        language=args.language,
        config=cfg,
    )
    args.output.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(
        f"Replay complete: {len(report['transcript'])} utterances, "
        f"{len(report['suggestions'])} suggestions -> {args.output}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

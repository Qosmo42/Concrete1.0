"""Offline Vosk speech-to-text engine with shared model caching.

Loads only the active session language's Vosk model once into memory and shares
it across both speaker streams (one ``KaldiRecognizer`` per stream).
"""

from __future__ import annotations

import json
import logging
import threading
import time
import uuid
from pathlib import Path
from typing import Any

import numpy as np
import numpy.typing as npt
import vosk

from occi.asr.confidence import calibrate_words
from occi.asr.engine import Hotword
from occi.config import AsrConfig, resolve_app_path
from occi.events import Speaker, Utterance
from occi.system.model_manifest import verify_model_path_against_manifest

_LOGGER = logging.getLogger("occi.asr.vosk_engine")


class VoskModelCache:
    """Loads and caches one ``vosk.Model`` per active language to minimize RAM."""

    def __init__(self, asr_config: AsrConfig, app_dir: Path) -> None:
        self._config = asr_config
        self._app_dir = app_dir
        self._lock = threading.Lock()
        self._models: dict[str, vosk.Model] = {}
        vosk.SetLogLevel(-1)

    def get_model_path(self, language: str) -> Path:
        """Resolve the configured model directory for ``language``."""
        if language == "english":
            raw = self._config.models.english
        elif language == "hindi_hinglish":
            raw = self._config.models.hindi_hinglish
        else:
            raise ValueError(f"Unsupported session language: {language}")
        return resolve_app_path(raw, app_dir=self._app_dir)

    def get_model(
        self,
        language: str,
        keep_only_active: bool = True,
    ) -> vosk.Model:
        """Load (or return cached) Vosk ``Model`` for ``language``."""
        model_path = self.get_model_path(language)
        if not model_path.is_dir():
            raise FileNotFoundError(f"Vosk model folder not found: {model_path}")
        ok, msg = verify_model_path_against_manifest(self._app_dir, model_path)
        if not ok:
            raise RuntimeError(f"Vosk model manifest check failed: {msg}")

        with self._lock:
            if keep_only_active:
                stale = [lang for lang in self._models if lang != language]
                for lang in stale:
                    del self._models[lang]

            if language not in self._models:
                _LOGGER.info("Loading Vosk model (%s) from %s", language, model_path)
                self._models[language] = vosk.Model(str(model_path))
            return self._models[language]

    def unload_all(self) -> None:
        """Release cached Vosk models from memory."""
        with self._lock:
            self._models.clear()


class VoskStreamRecognizer:
    """Per-stream stateful Vosk recognizer emitting partial and final ``Utterance``s."""

    def __init__(
        self,
        model: Any,
        speaker: Speaker,
        session_id: str,
        language: str,
        normalizer: Any,
        sample_rate: int = 16000,
        custom_vocab: list[str] | None = None,
    ) -> None:
        self.speaker = speaker
        self.session_id = session_id
        self.language = language
        self.normalizer = normalizer
        self.sample_rate = sample_rate

        self._recognizer = self._build_recognizer(model, sample_rate, custom_vocab)
        self._utterance_id: str | None = None
        self._start_time: float | None = None
        self._last_partial: str = ""

    @staticmethod
    def _build_recognizer(
        model: Any,
        sample_rate: int,
        custom_vocab: list[str] | None,
    ) -> Any:
        recognizer = vosk.KaldiRecognizer(model, float(sample_rate))
        set_words = getattr(recognizer, "SetWords", None)
        if callable(set_words):
            set_words(True)
        if custom_vocab:
            # Never call SetGrammar(): Vosk grammars restrict output strictly to the
            # listed words and convert all other speech into [unk]. Hotword biasing
            # belongs in Phase 4 engines that support soft lattice boosting.
            _LOGGER.debug(
                "Ignoring custom_vocab (%d term(s)) for Vosk; SetGrammar is disabled.",
                len(custom_vocab),
            )
        return recognizer

    def accept_pcm16(
        self,
        pcm16: npt.NDArray[np.int16],
        timestamp_s: float,
    ) -> list[Utterance]:
        """Feed 16 kHz mono PCM16 samples and return any partial or final utterances."""
        if pcm16.size == 0:
            return []

        if self._start_time is None:
            self._start_time = timestamp_s
            self._utterance_id = uuid.uuid4().hex

        events: list[Utterance] = []
        raw_bytes = np.asarray(pcm16, dtype=np.int16).tobytes()
        is_final = bool(self._recognizer.AcceptWaveform(raw_bytes))

        if is_final:
            text, words, avg_conf = self._extract_result_details(
                self._recognizer.Result(), "text"
            )
            if text:
                now_s = time.perf_counter()
                events.append(
                    self._make_utterance(
                        text,
                        timestamp_s,
                        is_final=True,
                        eot_detected_s=now_s,
                        asr_final_s=now_s,
                        words=words,
                        avg_confidence=avg_conf,
                    )
                )
            self._reset_turn()
        else:
            partial, words, avg_conf = self._extract_result_details(
                self._recognizer.PartialResult(), "partial"
            )
            if partial and partial != self._last_partial:
                self._last_partial = partial
                events.append(
                    self._make_utterance(
                        partial,
                        timestamp_s,
                        is_final=False,
                        words=words,
                        avg_confidence=avg_conf,
                    )
                )

        return events

    def finalize(
        self,
        timestamp_s: float,
        eot_detected_s: float | None = None,
    ) -> Utterance | None:
        """Flush buffered speech when VAD detects end-of-turn silence."""
        if self._start_time is None and not self._last_partial:
            return None
        eot_ts = eot_detected_s if eot_detected_s is not None else time.perf_counter()
        text, words, avg_conf = self._extract_result_details(
            self._recognizer.FinalResult(), "text"
        )
        utterance = (
            self._make_utterance(
                text,
                timestamp_s,
                is_final=True,
                eot_detected_s=eot_ts,
                asr_final_s=time.perf_counter(),
                words=words,
                avg_confidence=avg_conf,
            )
            if text
            else None
        )
        self._reset_turn()
        return utterance

    def set_hotwords(self, hotwords: list[Hotword]) -> None:
        """No-op: Vosk small models lack true runtime lattice boosting without SetGrammar."""
        _LOGGER.debug(
            "VoskStreamingEngine ignores %d hotwords (SetGrammar disabled).",
            len(hotwords),
        )

    def reset(self) -> None:
        """Reset turn state and clear Vosk recognizer buffers."""
        self._reset_turn()
        reset_fn = getattr(self._recognizer, "Reset", None)
        if callable(reset_fn):
            reset_fn()

    def _reset_turn(self) -> None:
        self._utterance_id = None
        self._start_time = None
        self._last_partial = ""

    def _make_utterance(
        self,
        text: str,
        end_time_s: float,
        is_final: bool,
        eot_detected_s: float | None = None,
        asr_final_s: float | None = None,
        words: list[tuple[str, float, float, float]] | None = None,
        avg_confidence: float | None = None,
    ) -> Utterance:
        normalized = self.normalizer.normalize(text)
        start_s = self._start_time if self._start_time is not None else end_time_s
        utt_id = self._utterance_id or uuid.uuid4().hex
        return Utterance(
            id=utt_id,
            session_id=self.session_id,
            speaker=self.speaker,
            start_time=start_s,
            end_time=end_time_s,
            text=text,
            normalized_text=normalized,
            language=self.language,
            is_final=is_final,
            eot_detected_s=eot_detected_s,
            asr_final_s=asr_final_s,
            words=list(words) if words else [],
            avg_confidence=avg_confidence,
        )

    @staticmethod
    def _extract_result_details(
        json_payload: str,
        key: str,
    ) -> tuple[str, list[tuple[str, float, float, float]], float | None]:
        try:
            data = json.loads(json_payload)
        except (json.JSONDecodeError, TypeError):
            return "", [], None
        value = data.get(key, "")
        text = str(value).strip() if value else ""
        raw_items = data.get("result") or data.get("partial_result") or []
        raw_words: list[tuple[str, float, float, float]] = []
        if isinstance(raw_items, list):
            for entry in raw_items:
                if not isinstance(entry, dict):
                    continue
                word = str(entry.get("word", "")).strip()
                if not word:
                    continue
                raw_words.append(
                    (
                        word,
                        float(entry.get("start", 0.0)),
                        float(entry.get("end", 0.0)),
                        float(entry.get("conf", 1.0)),
                    )
                )
        cal_words, avg_conf = calibrate_words(raw_words, engine="vosk")
        return text, cal_words, avg_conf

    @staticmethod
    def _extract_field(json_payload: str, key: str) -> str:
        text, _w, _c = VoskStreamRecognizer._extract_result_details(json_payload, key)
        return text


class VoskStreamingEngine(VoskStreamRecognizer):
    """StreamingAsrEngine wrapper around ``VoskStreamRecognizer``."""

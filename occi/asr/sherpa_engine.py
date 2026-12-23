"""Pluggable sherpa-onnx streaming (first-pass) and offline (second-pass) engines."""

from __future__ import annotations

import contextlib
import importlib
import logging
import os
import re
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any

import numpy as np
import numpy.typing as npt

from occi.asr.confidence import calibrate_words
from occi.asr.engine import AsrResult, Hotword
from occi.events import Speaker, Utterance

_LOGGER = logging.getLogger("occi.asr.sherpa_engine")
_UNK_RE = re.compile(r"\s*\u2047+\s*")
_MULTISPACE_RE = re.compile(r"\s{2,}")


def _import_sherpa() -> Any:
    """Import ``sherpa_onnx`` lazily so optional installs work offline."""
    try:
        return importlib.import_module("sherpa_onnx")
    except ImportError as exc:
        raise RuntimeError(
            "sherpa-onnx is not installed in this environment. "
            "Install it with 'pip install sherpa-onnx' on a dev machine."
        ) from exc


def clean_decoded_text(text: str) -> tuple[str, int]:
    """Remove replacement ``⁇`` characters cleanly and return ``(clean_text, unk_count)``."""
    if not text:
        return "", 0
    unk_count = text.count("\u2047")
    cleaned = _UNK_RE.sub(" ", text).strip()
    cleaned = _MULTISPACE_RE.sub(" ", cleaned)
    return cleaned, unk_count


def _clamp_prob(val: Any) -> float:
    try:
        p = float(val)
    except (TypeError, ValueError):
        return 0.0
    if not np.isfinite(p):
        return 0.0
    if p < 0.0:
        # Convert negative log-prob if provided instead of linear probability.
        p = float(np.exp(max(-20.0, p)))
    return max(0.0, min(1.0, p))


def group_tokens_to_words(
    tokens: list[str] | None,
    timestamps: list[float] | None,
    probs: list[float] | None,
    turn_start_s: float = 0.0,
) -> tuple[list[tuple[str, float, float, float]], float | None]:
    """Aggregate SentencePiece/BPE token timings and probabilities into word spans."""
    if not tokens:
        if probs:
            clamped = [_clamp_prob(p) for p in probs]
            avg = round(sum(clamped) / len(clamped), 4)
            return [], avg
        return [], None

    words: list[tuple[str, float, float, float]] = []
    cur_chars: list[str] = []
    cur_probs: list[float] = []
    cur_start: float | None = None
    cur_end: float = turn_start_s

    def _flush() -> None:
        if not cur_chars:
            return
        word = "".join(cur_chars).strip()
        if not word:
            return
        avg_p = sum(cur_probs) / len(cur_probs) if cur_probs else 1.0
        st = turn_start_s + (cur_start if cur_start is not None else 0.0)
        en = turn_start_s + cur_end
        words.append((word, round(st, 3), round(max(st, en), 3), round(avg_p, 4)))

    for idx, raw_tok in enumerate(tokens):
        tok = str(raw_tok)
        ts = float(timestamps[idx]) if timestamps and idx < len(timestamps) else cur_end
        prob = _clamp_prob(probs[idx]) if probs and idx < len(probs) else 1.0

        starts_new = tok.startswith("\u2581") or tok.startswith(" ")
        piece = tok.lstrip("\u2581 ")
        if starts_new and cur_chars:
            _flush()
            cur_chars = []
            cur_probs = []
            cur_start = None
        if not piece:
            continue
        if cur_start is None:
            cur_start = ts
        cur_end = ts
        cur_chars.append(piece)
        cur_probs.append(prob)

    _flush()
    if not words:
        return [], None
    avg_conf = round(sum(w[3] for w in words) / len(words), 4)
    return words, avg_conf


def _pick_first_existing(model_dir: Path, patterns: tuple[str, ...]) -> Path | None:
    for pattern in patterns:
        matches = sorted(model_dir.glob(pattern))
        if matches:
            return matches[0]
    return None


def discover_zipformer_files(model_dir: Path) -> dict[str, Path]:
    """Locate encoder/decoder/joiner/tokens (+ optional bpe.vocab) under ``model_dir``."""
    if not model_dir.is_dir():
        raise FileNotFoundError(f"Sherpa transducer folder not found: {model_dir}")
    encoder = _pick_first_existing(model_dir, ("encoder*.int8.onnx", "encoder*.onnx"))
    decoder = _pick_first_existing(model_dir, ("decoder*.int8.onnx", "decoder*.onnx"))
    joiner = _pick_first_existing(model_dir, ("joiner*.int8.onnx", "joiner*.onnx"))
    tokens = _pick_first_existing(model_dir, ("tokens.txt",))
    if encoder is None or decoder is None or joiner is None or tokens is None:
        missing = [
            name
            for name, path in (
                ("encoder", encoder),
                ("decoder", decoder),
                ("joiner", joiner),
                ("tokens", tokens),
            )
            if path is None
        ]
        raise FileNotFoundError(
            f"Missing {missing} in sherpa Zipformer folder: {model_dir}"
        )
    files: dict[str, Path] = {
        "encoder": encoder,
        "decoder": decoder,
        "joiner": joiner,
        "tokens": tokens,
    }
    bpe_vocab = _pick_first_existing(model_dir, ("bpe.vocab",))
    if bpe_vocab is not None:
        files["bpe_vocab"] = bpe_vocab
    return files


def discover_moonshine_files(model_dir: Path) -> dict[str, Path]:
    """Locate Moonshine ONNX files under ``model_dir``."""
    if not model_dir.is_dir():
        raise FileNotFoundError(f"Moonshine model folder not found: {model_dir}")
    pre = _pick_first_existing(model_dir, ("preprocess.onnx", "preprocessor.onnx"))
    enc = _pick_first_existing(model_dir, ("encode*.int8.onnx", "encode*.onnx"))
    uncached = _pick_first_existing(
        model_dir, ("uncached_decode*.int8.onnx", "uncached_decode*.onnx")
    )
    cached = _pick_first_existing(
        model_dir, ("cached_decode*.int8.onnx", "cached_decode*.onnx")
    )
    tokens = _pick_first_existing(model_dir, ("tokens.txt",))
    if (
        pre is None
        or enc is None
        or uncached is None
        or cached is None
        or tokens is None
    ):
        missing = [
            name
            for name, path in (
                ("preprocess", pre),
                ("encode", enc),
                ("uncached_decode", uncached),
                ("cached_decode", cached),
                ("tokens", tokens),
            )
            if path is None
        ]
        raise FileNotFoundError(f"Missing {missing} in Moonshine folder: {model_dir}")
    return {
        "preprocessor": pre,
        "encoder": enc,
        "uncached_decoder": uncached,
        "cached_decoder": cached,
        "tokens": tokens,
    }


def _load_valid_chars(tokens_path: Path | None) -> set[str]:
    if tokens_path is None or not tokens_path.is_file():
        return set("ABCDEFGHIJKLMNOPQRSTUVWXYZ ")
    chars: set[str] = {" "}
    for line in tokens_path.read_text(encoding="utf-8", errors="replace").splitlines():
        tok = line.split()[0] if line.strip() else ""
        if tok in {"<blk>", "<sos/eos>", "<unk>"}:
            continue
        for ch in tok.replace("\u2581", ""):
            chars.add(ch.upper())
    return chars


def _write_temp_hotwords_file(
    hotwords: list[Hotword],
    tokens_path: Path | None = None,
) -> str:
    """Create a transient UTF-8 hotwords file for sherpa-onnx C++ recognizer init."""
    valid_chars = _load_valid_chars(tokens_path)
    lines: list[str] = []
    for hw in hotwords:
        cleaned = " ".join(
            "".join(
                ch if ch in valid_chars else " " for ch in hw.phrase.strip().upper()
            ).split()
        )
        if cleaned:
            lines.append(f"{cleaned} :{hw.boost:.2f}")
    fd, tmp_name = tempfile.mkstemp(prefix="occi_hw_", suffix=".txt")
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.write("\n".join(lines) + ("\n" if lines else ""))
    return tmp_name


class SherpaStreamingEngine:
    """Streaming first-pass recognizer backed by ``sherpa-onnx`` Zipformer transducer."""

    def __init__(
        self,
        model_dir: Path,
        speaker: Speaker,
        session_id: str,
        language: str,
        normalizer: Any,
        *,
        sample_rate: int = 16000,
        num_threads: int = 1,
        hotwords_score: float = 1.5,
        hotwords_file: Path | None = None,
        rule1_min_trailing_silence: float = 2.4,
        rule2_min_trailing_silence: float = 0.8,
        rule3_min_utterance_length: float = 20.0,
    ) -> None:
        self.model_dir = Path(model_dir)
        self.speaker = speaker
        self.session_id = session_id
        self.language = language
        self.normalizer = normalizer
        self.sample_rate = sample_rate
        self.num_threads = max(1, int(num_threads))
        self.hotwords_score = float(hotwords_score)
        self._rule1 = float(rule1_min_trailing_silence)
        self._rule2 = float(rule2_min_trailing_silence)
        self._rule3 = float(rule3_min_utterance_length)

        self._files = discover_zipformer_files(self.model_dir)
        self._hotwords: list[Hotword] = []
        self._static_hotwords_file = (
            str(hotwords_file) if hotwords_file and hotwords_file.is_file() else ""
        )
        self._temp_hotwords_path: str | None = None

        self._recognizer = self._build_recognizer(self._static_hotwords_file)
        self._stream = self._recognizer.create_stream()
        self._start_time: float | None = None
        self._utterance_id: str | None = None
        self._last_partial: str = ""
        self.last_unk_char_count: int = 0

    def _build_recognizer(self, hotwords_path: str) -> Any:
        sherpa = _import_sherpa()
        bpe_vocab = self._files.get("bpe_vocab")
        use_hotwords = bool(hotwords_path and bpe_vocab is not None)
        kwargs: dict[str, Any] = {
            "tokens": str(self._files["tokens"]),
            "encoder": str(self._files["encoder"]),
            "decoder": str(self._files["decoder"]),
            "joiner": str(self._files["joiner"]),
            "num_threads": self.num_threads,
            "sample_rate": int(self.sample_rate),
            "enable_endpoint_detection": True,
            "rule1_min_trailing_silence": self._rule1,
            "rule2_min_trailing_silence": self._rule2,
            "rule3_min_utterance_length": self._rule3,
            "provider": "cpu",
        }
        if use_hotwords:
            kwargs.update(
                {
                    "decoding_method": "modified_beam_search",
                    "max_active_paths": 4,
                    "hotwords_file": hotwords_path,
                    "hotwords_score": self.hotwords_score,
                    "modeling_unit": "bpe",
                    "bpe_vocab": str(bpe_vocab),
                }
            )
        else:
            kwargs["decoding_method"] = "greedy_search"
        return sherpa.OnlineRecognizer.from_transducer(**kwargs)

    def _cleanup_temp_hotwords(self) -> None:
        if self._temp_hotwords_path:
            with contextlib.suppress(OSError):
                Path(self._temp_hotwords_path).unlink(missing_ok=True)
            self._temp_hotwords_path = None

    def set_hotwords(self, hotwords: list[Hotword]) -> None:
        """Apply contextual hotwords via modified beam search when BPE vocab exists."""
        self._hotwords = list(hotwords)
        if "bpe_vocab" not in self._files:
            _LOGGER.debug(
                "No bpe.vocab in %s; skipping transducer hotword rebuild.",
                self.model_dir,
            )
            return
        self._cleanup_temp_hotwords()
        if not hotwords:
            self._recognizer = self._build_recognizer(self._static_hotwords_file)
            self._stream = self._recognizer.create_stream()
            return
        self._temp_hotwords_path = _write_temp_hotwords_file(
            hotwords, tokens_path=self._files.get("tokens")
        )
        try:
            self._recognizer = self._build_recognizer(self._temp_hotwords_path)
            self._stream = self._recognizer.create_stream()
        finally:
            self._cleanup_temp_hotwords()

    def reset(self) -> None:
        """Reset turn state and clear the sherpa stream without unloading ONNX graphs."""
        self._start_time = None
        self._utterance_id = None
        self._last_partial = ""
        self._stream = self._recognizer.create_stream()

    def _decode_ready(self) -> None:
        while self._recognizer.is_ready(self._stream):
            self._recognizer.decode_stream(self._stream)

    def _extract_result(
        self,
    ) -> tuple[str, list[tuple[str, float, float, float]], float | None]:
        res_all = self._recognizer.get_result_all(self._stream)
        raw_text = str(getattr(res_all, "text", "") or "")
        cleaned, unk_cnt = clean_decoded_text(raw_text)
        self.last_unk_char_count = unk_cnt
        tokens = list(getattr(res_all, "tokens", []) or [])
        timestamps = list(getattr(res_all, "timestamps", []) or [])
        probs = list(getattr(res_all, "ys_probs", []) or [])
        start_base = self._start_time or 0.0
        words, _raw_avg = group_tokens_to_words(
            tokens, timestamps, probs, turn_start_s=start_base
        )
        words, avg_conf = calibrate_words(words, engine="sherpa_zipformer")
        return cleaned, words, avg_conf

    def _build_utterance(
        self,
        text: str,
        end_time_s: float,
        *,
        is_final: bool,
        words: list[tuple[str, float, float, float]],
        avg_confidence: float | None,
        eot_detected_s: float | None = None,
        asr_final_s: float | None = None,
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
            words=words,
            avg_confidence=avg_confidence,
            asr_pass=1,
        )

    def accept_pcm16(
        self,
        samples: npt.NDArray[np.int16],
        ts: float,
    ) -> list[Utterance]:
        """Feed 16 kHz mono PCM16 samples and return any partial or endpointed finals."""
        if samples.size == 0:
            return []
        if self._start_time is None:
            self._start_time = ts
            self._utterance_id = uuid.uuid4().hex

        f32 = (np.asarray(samples, dtype=np.float32) / 32768.0).tolist()
        self._stream.accept_waveform(self.sample_rate, f32)
        self._decode_ready()

        text, words, avg_conf = self._extract_result()
        events: list[Utterance] = []
        if self._recognizer.is_endpoint(self._stream):
            if text:
                now_s = time.perf_counter()
                events.append(
                    self._build_utterance(
                        text,
                        ts,
                        is_final=True,
                        words=words,
                        avg_confidence=avg_conf,
                        eot_detected_s=now_s,
                        asr_final_s=now_s,
                    )
                )
            self._recognizer.reset(self._stream)
            self._start_time = None
            self._utterance_id = None
            self._last_partial = ""
        elif text and text != self._last_partial:
            self._last_partial = text
            events.append(
                self._build_utterance(
                    text,
                    ts,
                    is_final=False,
                    words=words,
                    avg_confidence=avg_conf,
                )
            )
        return events

    def finalize(
        self,
        ts: float,
        eot_detected_s: float | None = None,
    ) -> Utterance | None:
        """Flush trailing buffered audio on VAD end-of-turn."""
        if self._start_time is None and not self._last_partial:
            return None
        eot_ts = eot_detected_s if eot_detected_s is not None else time.perf_counter()
        self._stream.input_finished()
        self._decode_ready()
        text, words, avg_conf = self._extract_result()
        utt = (
            self._build_utterance(
                text,
                ts,
                is_final=True,
                words=words,
                avg_confidence=avg_conf,
                eot_detected_s=eot_ts,
                asr_final_s=time.perf_counter(),
            )
            if text
            else None
        )
        self.reset()
        return utt


class SherpaOfflineEngine:
    """Offline second-pass recognizer supporting Moonshine and Zipformer models."""

    def __init__(
        self,
        model_dir: Path,
        engine_type: str = "sherpa_moonshine",
        *,
        sample_rate: int = 16000,
        num_threads: int = 1,
        hotwords_score: float = 1.5,
    ) -> None:
        self.model_dir = Path(model_dir)
        self.engine_type = engine_type
        self.sample_rate = sample_rate
        self.num_threads = max(1, int(num_threads))
        self.hotwords_score = float(hotwords_score)
        self._files = (
            discover_moonshine_files(self.model_dir)
            if engine_type == "sherpa_moonshine"
            else discover_zipformer_files(self.model_dir)
        )
        self._recognizer = self._build_offline_recognizer("")

    def _build_offline_recognizer(self, hotwords_path: str) -> Any:
        sherpa = _import_sherpa()
        if self.engine_type == "sherpa_moonshine":
            return sherpa.OfflineRecognizer.from_moonshine(
                preprocessor=str(self._files["preprocessor"]),
                encoder=str(self._files["encoder"]),
                uncached_decoder=str(self._files["uncached_decoder"]),
                cached_decoder=str(self._files["cached_decoder"]),
                tokens=str(self._files["tokens"]),
                num_threads=self.num_threads,
                decoding_method="greedy_search",
                provider="cpu",
            )
        bpe_vocab = self._files.get("bpe_vocab")
        use_hw = bool(hotwords_path and bpe_vocab is not None)
        kwargs: dict[str, Any] = {
            "encoder": str(self._files["encoder"]),
            "decoder": str(self._files["decoder"]),
            "joiner": str(self._files["joiner"]),
            "tokens": str(self._files["tokens"]),
            "num_threads": self.num_threads,
            "sample_rate": int(self.sample_rate),
            "provider": "cpu",
            "decoding_method": ("modified_beam_search" if use_hw else "greedy_search"),
        }
        if use_hw:
            kwargs.update(
                {
                    "max_active_paths": 4,
                    "hotwords_file": hotwords_path,
                    "hotwords_score": self.hotwords_score,
                    "modeling_unit": "bpe",
                    "bpe_vocab": str(bpe_vocab),
                }
            )
        return sherpa.OfflineRecognizer.from_transducer(**kwargs)

    def decode(
        self,
        pcm16: npt.NDArray[np.int16],
        hotwords: list[Hotword] | None = None,
    ) -> AsrResult:
        """Decode one isolated 16 kHz mono turn with optional transducer hotwords."""
        if pcm16.size == 0:
            return AsrResult(text="")

        recognizer = self._recognizer
        tmp_hw: str | None = None
        if (
            hotwords
            and self.engine_type != "sherpa_moonshine"
            and "bpe_vocab" in self._files
        ):
            tmp_hw = _write_temp_hotwords_file(
                hotwords, tokens_path=self._files.get("tokens")
            )
            recognizer = self._build_offline_recognizer(tmp_hw)

        try:
            stream = recognizer.create_stream()
            f32 = (np.asarray(pcm16, dtype=np.float32) / 32768.0).tolist()
            stream.accept_waveform(self.sample_rate, f32)
            recognizer.decode_stream(stream)
            res = stream.result
            raw_text = str(getattr(res, "text", "") or "")
            cleaned, unk_cnt = clean_decoded_text(raw_text)
            tokens = list(getattr(res, "tokens", []) or [])
            timestamps = list(getattr(res, "timestamps", []) or [])
            probs = list(
                getattr(res, "ys_probs", []) or getattr(res, "probs", []) or []
            )
            words, _raw_avg = group_tokens_to_words(tokens, timestamps, probs)
            words, avg_conf = calibrate_words(words, engine=self.engine_type)
            return AsrResult(
                text=cleaned,
                normalized_text=cleaned,
                words=words,
                avg_confidence=avg_conf,
                raw_metadata={"unk_char_count": unk_cnt},
            )
        finally:
            if tmp_hw:
                with contextlib.suppress(OSError):
                    Path(tmp_hw).unlink(missing_ok=True)

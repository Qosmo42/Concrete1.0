"""
Speech-to-text using faster-whisper (CPU).
"""
import threading
from faster_whisper import WhisperModel
import config

_model = None
_lock = threading.Lock()


def _get_model():
    global _model
    with _lock:                      # preload thread and worker thread must not both load it
        if _model is None:
            print(f"[STT] Loading whisper '{config.WHISPER_MODEL_SIZE}' on {config.WHISPER_DEVICE}...")
            _model = WhisperModel(
                config.WHISPER_MODEL_SIZE,
                device=config.WHISPER_DEVICE,
                compute_type=config.WHISPER_COMPUTE_TYPE,
            )
        return _model


def warm_up():
    _get_model()


def _run(audio):
    model = _get_model()
    segments, _info = model.transcribe(
        audio,
        beam_size=5,
        language=getattr(config, "WHISPER_LANGUAGE", None),   # None = auto-detect
        vad_filter=True,                                       # skips silence/noise -> fewer hallucinations
        vad_parameters={"min_silence_duration_ms": 500},
        condition_on_previous_text=False,
    )
    return " ".join(seg.text.strip() for seg in segments).strip()


def transcribe(audio_path: str) -> str:
    """Transcribe an audio file (wav) to text."""
    return _run(audio_path)


def transcribe_array(audio_array, sample_rate=16000) -> str:
    """Transcribe a mono float32 numpy array at 16 kHz."""
    return _run(audio_array)

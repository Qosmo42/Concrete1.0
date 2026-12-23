# OCCI Architecture Overview

**Version:** `0.2.0` (`pyproject.toml` -> `occi.__version__`)

OCCI (Offline Conversation Copilot) is a 100% offline Windows desktop application structured around isolated worker threads, a spawned LLM inference process, bounded memory buffers, and strict local privacy controls.

## 1. End-to-End Pipeline

```text
Microphone ──► DualAudioCaptureManager ──► Resample (soxr/16kHz) ──► Silero VAD (ONNX) ──► Vosk (You)  ──┐
                                                                                                           ├──► TranscriptManager (DPAPI + Redact) ──► ContextEngine
System Audio ► DualAudioCaptureManager ──► Resample (soxr/16kHz) ──► Silero VAD (ONNX) ──► Vosk (Other) ─┘                                                │
                                                                                                                                                           ▼
                                                                                                                                           RecommenderService (Single-Flight)
                                                                                                                                              ├─ Stage 1 (<10ms): SQLite FTS5 Top Card -> UI
                                                                                                                                              ├─ Policy: Skip strong rule matches / 64-entry LRU cache
                                                                                                                                              └─ Stage 2 (Spawned Process): LlmWorkerController -> Output Validator -> UI
```

## 2. Concurrency & Isolation Model

- **Audio Capture (`occi/audio/capture.py`, `occi/audio/devices.py`):** One capture thread per stream (`you` mic + `other` WASAPI loopback), feeding bounded `queue.Queue(maxsize=128)` queues that drop oldest frames on overflow and recover automatically from device hot-plug events.
- **ASR Workers (`occi/asr/worker.py`, `occi/asr/vosk_engine.py`, `occi/asr/normalizer.py`):** One VAD + Vosk recognizer thread per audio stream using `silero_vad.onnx` via `onnxruntime` and language-specific Vosk models (`vosk-model-small-en-in-0.4` or `vosk-model-small-hi-0.22`).
- **Intelligence Orchestrator (`occi/intelligence/recommender.py`):** Single-flight background thread combining `evaluate_trigger` (`occi/intelligence/trigger.py`), `KnowledgeRetriever` (`occi/intelligence/retrieval.py` via SQLite FTS5 BM25), instant card delivery (`stage="card"`), and `LlmWorkerController` refinement (`stage="ai"`).
- **Isolated LLM Process (`occi/intelligence/llm_worker.py`, `occi/intelligence/llm_engine.py`):** Runs `llama_cpp.Llama` in a `spawn` child process (`BELOW_NORMAL_PRIORITY_CLASS`) so prefill cancellations and timeouts can hard-kill and cleanly respawn once (`AI stopped, cards only` after repeated crashes), keeping the UI and transcript thread insulated from native crashes.
- **Qt UI Thread (`occi/ui/main_window.py`, `occi/ui/suggestion_controller.py`):** Widgets render via batched signals/timers (~10 Hz for audio meters) while `SuggestionPresentationController` manages Stage 1/Stage 2 state and `TimingRecord` CSV logging without mixing UI widgets with timing logic.

## 3. Offline, Privacy & Integrity Safeguards

- **Offline Enforcement (`occi/system/offline_guard.py`, `app.py`):** Installs `sys.addaudithook` alongside monkeypatches on TCP (`connect`/`connect_ex`/`create_connection`), UDP (`sendto`/`sendmsg`), DNS (`getaddrinfo`/`gethostbyname`), `urllib.Request`, and Windows `asyncio` IOCP (`BaseEventLoop` & `IocpProactor`) before any third-party runtime imports. Verified statically by `tools/verify_offline.py` (including dynamic imports).
- **Manifest Verification (`occi/system/model_manifest.py`):** Validates every file's presence and exact size on startup, deferring missing/modified `mtime_ns` SHA-256 hashes to a background thread (`model_verify_cache.json`) while locking Start Listening until complete.
- **Redaction & Encrypted Persistence (`occi/conversation/redact.py`, `occi/storage/db.py`, `occi/storage/crypto.py`):** Redacts Aadhaar (Verhoeff + keyword), PAN, IFSC, bank accounts, email/UPI handles, Luhn/keyword cards, contextual OTP/CVV/PIN codes, mobile numbers, and passwords before storage or prompting. Persisted SQLite WAL rows use Windows DPAPI encryption (`PRAGMA secure_delete=ON` + WAL truncation + `VACUUM` on deletion).

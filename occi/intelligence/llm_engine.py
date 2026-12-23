"""Local GGUF language model wrapper using ``llama-cpp-python`` (CPU only).

Loads the configured GGUF model once, supports token counting, JSON-schema
constrained streaming output, cancellation, timeouts, and clean fallback when
no model file is present (cards-only mode).
"""

from __future__ import annotations

import contextlib
import gc
import json
import logging
import os
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import TYPE_CHECKING, Any

import psutil

from occi.config import LlmConfig, LlmProfileConfig, resolve_app_path
from occi.system.model_manifest import verify_model_path_against_manifest

if TYPE_CHECKING:
    import llama_cpp

_LOGGER = logging.getLogger("occi.intelligence.llm_engine")


def _install_no_think_chat_handler(llama: llama_cpp.Llama, prompt_suffix: str) -> None:
    """Install the </think> prefill handler when the GGUF template uses enable_thinking."""
    if "/no_think" not in prompt_suffix:
        return
    metadata = getattr(llama, "metadata", None)
    if not isinstance(metadata, dict):
        return
    template = str(metadata.get("tokenizer.chat_template", ""))
    if "enable_thinking" not in template or not template:
        return
    import llama_cpp as _llama_cpp

    class _NoThinkJinjaFormatter(_llama_cpp.llama_chat_format.Jinja2ChatFormatter):
        """Wrap GGUF Jinja2 chat template to close Qwen3 thinking blocks cleanly."""

        def __call__(
            self, **kwargs: Any
        ) -> _llama_cpp.llama_chat_format.ChatFormatterResponse:
            resp = super().__call__(**kwargs)
            prompt = resp.prompt
            if not prompt.endswith("</think>\n\n"):
                prompt = f"{prompt}<think>\n\n</think>\n\n"
            return _llama_cpp.llama_chat_format.ChatFormatterResponse(
                prompt=prompt,
                stop=resp.stop,
                stopping_criteria=resp.stopping_criteria,
                added_special=resp.added_special,
            )

    eos_id = llama.token_eos()
    bos_id = llama.token_bos()
    eos_token = llama._model.token_get_text(eos_id) if eos_id != -1 else ""
    bos_token = llama._model.token_get_text(bos_id) if bos_id != -1 else ""
    stop_ids = [eos_id] if eos_id != -1 else None
    llama.chat_handler = _NoThinkJinjaFormatter(
        template=template,
        eos_token=eos_token,
        bos_token=bos_token,
        stop_token_ids=stop_ids,
    ).to_chat_handler()


def resolve_thread_count(configured_threads: int) -> int:
    """Leave one core free for ASR pass-1 when ``configured_threads <= 0``."""
    if configured_threads > 0:
        return configured_threads
    physical = psutil.cpu_count(logical=False)
    if physical and physical > 0:
        return max(1, int(physical) - 1)
    logical = os.cpu_count()
    return max(1, (int(logical) - 1) if logical else 1)


class LocalLlmEngine:
    """Thread-safe wrapper managing a single loaded ``llama_cpp.Llama`` model."""

    def __init__(self, llm_config: LlmConfig, app_dir: Path) -> None:
        self._config = llm_config
        self._app_dir = app_dir
        self._load_lock = threading.Lock()
        self._gen_lock = threading.Lock()
        self._llama: llama_cpp.Llama | None = None
        self._grammar_cache: dict[str, llama_cpp.LlamaGrammar] = {}
        self._loaded_profile_name: str | None = None
        self._load_error: str | None = None
        self._abort_cancel_event: threading.Event | None = None
        self._abort_deadline_s: float | None = None
        self._abort_cb_ref: Any = None

    def _check_abort(self, _data: Any) -> bool:
        if self._abort_cancel_event is not None and self._abort_cancel_event.is_set():
            return True
        return bool(
            self._abort_deadline_s is not None
            and time.monotonic() >= self._abort_deadline_s
        )

    @property
    def is_loaded(self) -> bool:
        """Return True if a GGUF model is loaded and ready for inference."""
        return self._llama is not None

    @property
    def load_error(self) -> str | None:
        """Return the last model load failure reason, or None if healthy."""
        return self._load_error

    @property
    def active_profile(self) -> LlmProfileConfig:
        """Return the currently configured LLM profile settings."""
        return self._config.get_active_profile()

    def resolve_model_path(self) -> Path:
        """Return the resolved path to the active GGUF file."""
        raw = self._config.custom_model_path or self.active_profile.model_path
        return resolve_app_path(raw, app_dir=self._app_dir)

    def load(self) -> bool:
        """Load the configured GGUF model once. Returns False for cards-only mode."""
        profile = self.active_profile
        model_path = self.resolve_model_path()

        with self._load_lock:
            if not model_path.is_file():
                self._llama = None
                self._load_error = f"LLM model file not found: {model_path}"
                _LOGGER.warning(
                    "%s — running in cards-only mode.",
                    self._load_error,
                )
                return False

            manifest_ok, manifest_msg = verify_model_path_against_manifest(
                self._app_dir,
                model_path,
                trust_custom=bool(self._config.trust_custom_model),
            )
            if not manifest_ok:
                self._llama = None
                self._load_error = manifest_msg
                _LOGGER.error(
                    "Refusing unverified LLM model (%s): %s",
                    model_path.name,
                    manifest_msg,
                )
                return False

            n_threads = resolve_thread_count(profile.n_threads)
            try:
                import llama_cpp as _llama_cpp

                _LOGGER.info(
                    "Loading GGUF model '%s' (n_ctx=%d, n_threads=%d, n_batch=%d)",
                    model_path.name,
                    profile.n_ctx,
                    n_threads,
                    profile.n_batch,
                )
                self._llama = _llama_cpp.Llama(
                    model_path=str(model_path),
                    n_ctx=profile.n_ctx,
                    n_threads=n_threads,
                    n_threads_batch=n_threads,
                    n_batch=profile.n_batch,
                    use_mmap=True,
                    use_mlock=False,
                    n_gpu_layers=0,
                    verbose=False,
                )
                self._grammar_cache.clear()
                _install_no_think_chat_handler(self._llama, profile.prompt_suffix)
                ram_cache_cls = getattr(_llama_cpp, "LlamaRAMCache", None)
                set_cache_fn = getattr(self._llama, "set_cache", None)
                if ram_cache_cls is not None and callable(set_cache_fn):
                    with contextlib.suppress(Exception):
                        set_cache_fn(ram_cache_cls(capacity_bytes=32 * 1024 * 1024))
                ctx_wrapper = getattr(self._llama, "_ctx", None)
                ctx_ptr = (
                    getattr(ctx_wrapper, "ctx", None)
                    if ctx_wrapper is not None
                    else None
                )
                if ctx_ptr is not None and hasattr(_llama_cpp, "llama_cpp"):
                    llc = _llama_cpp.llama_cpp
                    abort_cb_type = getattr(llc, "ggml_abort_callback", None)
                    set_abort = getattr(llc, "llama_set_abort_callback", None)
                    if abort_cb_type is not None and set_abort is not None:
                        self._abort_cb_ref = abort_cb_type(self._check_abort)
                        set_abort(ctx_ptr, self._abort_cb_ref, None)
                    self._warm_up_static_prefix()
                self._loaded_profile_name = self._config.resolved_profile_name()
                self._load_error = None
                return True
            except Exception as exc:
                self._llama = None
                self._load_error = (
                    f"Failed to load GGUF model '{model_path.name}': {exc}"
                )
                _LOGGER.exception(self._load_error)
                return False

    def _warm_up_static_prefix(self) -> None:
        """Run one tiny completion on load so the static prompt prefix and threads warm up."""
        llama = self._llama
        if llama is None:
            return
        sys_path = self._app_dir / "prompts" / "copilot_system.txt"
        sys_text = (
            sys_path.read_text(encoding="utf-8")
            if sys_path.is_file()
            else "You are OCCI."
        )
        suffix = self.active_profile.prompt_suffix.strip()
        user_msg = f"Warm up.{(' ' + suffix) if suffix else ''}"
        with contextlib.suppress(Exception):
            llama.create_chat_completion(
                messages=[
                    {"role": "system", "content": sys_text},
                    {"role": "user", "content": user_msg},
                ],
                max_tokens=1,
                temperature=0.0,
                stream=False,
            )

    def unload(self) -> None:
        """Unload the GGUF model from memory."""
        with self._load_lock, self._gen_lock:
            self._grammar_cache.clear()
            self._abort_cancel_event = None
            self._abort_deadline_s = None
            if self._llama is not None:
                import llama_cpp as _llama_cpp

                ctx_wrapper = getattr(self._llama, "_ctx", None)
                ctx_ptr = (
                    getattr(ctx_wrapper, "ctx", None)
                    if ctx_wrapper is not None
                    else None
                )
                if ctx_ptr is not None and hasattr(_llama_cpp, "llama_cpp"):
                    llc = _llama_cpp.llama_cpp
                    abort_cb_type = getattr(llc, "ggml_abort_callback", None)
                    set_abort = getattr(llc, "llama_set_abort_callback", None)
                    if abort_cb_type is not None and set_abort is not None:
                        with contextlib.suppress(Exception):
                            set_abort(ctx_ptr, abort_cb_type(), None)
                self._abort_cb_ref = None
                self._llama = None
                gc.collect()
            self._loaded_profile_name = None

    def count_tokens(self, text: str) -> int:
        """Count tokens using the loaded GGUF tokenizer, or a conservative fallback."""
        if not text:
            return 0
        llama = self._llama
        if llama is None:
            return max(1, (len(text) + 2) // 3)
        try:
            tokens = llama.tokenize(text.encode("utf-8"), add_bos=False)
            return len(tokens)
        except Exception:
            return max(1, (len(text) + 2) // 3)

    def _get_grammar(self, json_schema: dict[str, Any]) -> llama_cpp.LlamaGrammar:
        cache_key = json.dumps(json_schema, sort_keys=True)
        cached = self._grammar_cache.get(cache_key)
        if cached is None:
            import llama_cpp as _llama_cpp

            # Preserve Section 7.3 key order instead of alphabetical sorting so
            # should_suggest, intent, and suggested_reply generate before metadata.
            schema_str = json.dumps(json_schema)
            cached = _llama_cpp.LlamaGrammar.from_json_schema(schema_str, verbose=False)
            self._grammar_cache[cache_key] = cached
        return cached

    @staticmethod
    def _is_complete_json_reply(chunks: list[str]) -> bool:
        joined = "".join(chunks)
        if not (
            ('"reply"' in joined or '"suggested_reply"' in joined)
            and joined.rstrip().endswith("}")
        ):
            return False
        try:
            json.loads(joined)
            return True
        except (ValueError, json.JSONDecodeError):
            return False

    @staticmethod
    def _extract_delta_text(part: Any) -> str:
        choices = part.get("choices", []) if isinstance(part, dict) else []
        if not choices:
            return ""
        delta = choices[0].get("delta", {})
        return delta.get("content", "") if isinstance(delta, dict) else ""

    def generate_json_stream(
        self,
        messages: list[dict[str, str]],
        json_schema: dict[str, Any],
        on_token: Callable[[str], None] | None = None,
        on_first_token: Callable[[], None] | None = None,
        cancel_event: threading.Event | None = None,
    ) -> str:
        """Run streaming JSON-constrained chat completion with cancellation & timeout."""
        llama = self._llama
        if llama is None:
            raise RuntimeError("LLM is not loaded (cards-only mode).")

        profile = self.active_profile
        grammar = self._get_grammar(json_schema)
        deadline = time.monotonic() + self._config.timeout_seconds

        with self._gen_lock:
            if cancel_event is not None and cancel_event.is_set():
                raise InterruptedError("Generation cancelled before start.")
            if time.monotonic() >= deadline:
                raise TimeoutError(
                    f"LLM generation exceeded {self._config.timeout_seconds:.1f}s timeout before start."
                )

            self._abort_cancel_event = cancel_event
            self._abort_deadline_s = deadline
            stream = None
            chunks: list[str] = []
            saw_first = False
            try:
                stream = llama.create_chat_completion(
                    messages=messages,  # type: ignore[arg-type]
                    temperature=profile.temperature,
                    top_p=self._config.top_p,
                    max_tokens=profile.max_tokens,
                    stream=True,
                    grammar=grammar,
                )
                for part in stream:
                    if cancel_event is not None and cancel_event.is_set():
                        raise InterruptedError("Generation cancelled.")
                    if time.monotonic() > deadline:
                        raise TimeoutError(
                            f"LLM generation exceeded {self._config.timeout_seconds:.1f}s timeout."
                        )
                    token_text = self._extract_delta_text(part)
                    if not token_text:
                        continue
                    if not saw_first:
                        saw_first = True
                        if on_first_token is not None:
                            on_first_token()
                    chunks.append(token_text)
                    if on_token is not None:
                        on_token(token_text)
                    if self._is_complete_json_reply(chunks):
                        break
            except Exception as exc:
                if isinstance(exc, (InterruptedError, TimeoutError)):
                    raise
                if cancel_event is not None and cancel_event.is_set():
                    raise InterruptedError(
                        "Generation cancelled during prefill/decode."
                    ) from exc
                if time.monotonic() >= deadline:
                    raise TimeoutError(
                        f"LLM generation exceeded {self._config.timeout_seconds:.1f}s timeout during prefill."
                    ) from exc
                raise
            finally:
                self._abort_cancel_event = None
                self._abort_deadline_s = None
                close_fn = getattr(stream, "close", None)
                if callable(close_fn):
                    with contextlib.suppress(Exception):
                        close_fn()

            return "".join(chunks)

    def generate_summary(
        self,
        turns_text: str,
        previous_summary: str,
        cancel_event: threading.Event | None = None,
    ) -> str | None:
        """Generate a streamed, cancellable <= 120-word rolling summary when idle."""
        llama = self._llama
        if llama is None:
            return None
        # Skip low-priority summary if an interactive suggestion is currently running.
        if not self._gen_lock.acquire(blocking=False):
            return None
        stream = None
        try:
            if cancel_event is not None and cancel_event.is_set():
                return None
            deadline = time.monotonic() + self._config.timeout_seconds
            self._abort_cancel_event = cancel_event
            self._abort_deadline_s = deadline
            suffix = (
                f" {self.active_profile.prompt_suffix.strip()}"
                if self.active_profile.prompt_suffix.strip()
                else ""
            )
            messages = [
                {
                    "role": "system",
                    "content": (
                        "Summarize this call concisely in under 100 words. "
                        "Preserve topic, customer needs, objections, and agreed next steps. "
                        "Never include passwords, OTPs, PINs, or card numbers."
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        f"Previous summary: {previous_summary or 'None'}\n\n"
                        f"Recent turns:\n{turns_text}\n\n"
                        f"Write the updated summary.{suffix}"
                    ),
                },
            ]
            stream = llama.create_chat_completion(
                messages=messages,  # type: ignore[arg-type]
                temperature=0.2,
                top_p=0.9,
                max_tokens=150,
                stream=True,
            )
            chunks: list[str] = []
            for part in stream:
                if cancel_event is not None and cancel_event.is_set():
                    _LOGGER.info("Rolling summary cancelled cleanly for live turn.")
                    return None
                if time.monotonic() > deadline:
                    _LOGGER.warning("Rolling summary exceeded timeout; skipped.")
                    return None
                choices = part.get("choices", []) if isinstance(part, dict) else []
                if not choices:
                    continue
                delta = choices[0].get("delta", {})
                token_text = delta.get("content", "") if isinstance(delta, dict) else ""
                if token_text:
                    chunks.append(token_text)
            text = "".join(chunks).strip()
            return text or None
        except Exception as exc:
            _LOGGER.warning(
                "Rolling summary skipped due to error (%s)", type(exc).__name__
            )
            return None
        finally:
            self._abort_cancel_event = None
            self._abort_deadline_s = None
            close_fn = getattr(stream, "close", None)
            if callable(close_fn):
                with contextlib.suppress(Exception):
                    close_fn()
            self._gen_lock.release()

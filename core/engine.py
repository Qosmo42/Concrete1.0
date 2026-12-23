"""
Assistant engine -- everything that isn't drawing a window.

Threads:
  * audio  : the ONLY owner of the microphone (wake word, commands, yes/no replies, follow-ups)
  * worker : transcribe -> agent (LLM + tools) -> speak
  * health : keeps an eye on Ollama so the UI can show whether the LLM is connected
The UI calls plain methods and reads `engine.events` (queue of (kind, payload)).
"""
import json
import queue
import re
import threading
import time
import traceback

import numpy as np

import config
from core import llm
from core.context import SessionContext
from core.memory import MemoryStore
from core.tts import get_speaker

SAMPLE_RATE = 16000
CHUNK = 1280                      # 80 ms -- the frame size openWakeWord expects
CHUNK_SEC = CHUNK / SAMPLE_RATE

WAIT_FOR_SPEECH_SEC = 6.0
END_SILENCE_SEC = 1.1
MAX_COMMAND_SEC = 20.0
MIN_SPEECH_CHUNKS = 2
MIN_ABS_THRESHOLD = 120.0
FOLLOWUP_JUNK = {"thank you", "thanks", "you", "bye", "okay", "ok", "yeah", "hmm", "uh", "um"}

YES_WORDS = {"yes", "yeah", "yep", "yup", "sure", "ok", "okay", "confirm", "proceed", "affirmative", "haan",
             "ha", "correct", "absolutely", "definitely", "please"}
YES_PHRASES = ("go ahead", "do it", "send it", "go for it", "that's right", "sounds good")
NO_WORDS = {"no", "nope", "nah", "cancel", "stop", "dont", "never", "nahi", "negative", "abort", "wait"}
NO_PHRASES = ("do not", "don't", "never mind", "not now", "hold on")


def parse_yes_no(text):
    t = (text or "").lower()
    if "should i go ahead" in t or "about to" in t:          # that's the assistant's own prompt echoing back
        return None
    words = set(re.findall(r"[a-z']+", t))
    if words & NO_WORDS or any(p in t for p in NO_PHRASES):
        return False
    if words & YES_WORDS or any(p in t for p in YES_PHRASES):
        return True
    return None


class Engine:
    def __init__(self):
        self.events = queue.Queue()
        self.session = SessionContext()
        self.memory = MemoryStore()
        self.speaker = get_speaker()
        self.speaker.on_speaking = self._on_speaking
        self.agent = None
        self.state = "loading"

        self.device = None
        self.wake_enabled = True
        self.followup_enabled = config.FOLLOW_UP_SECONDS > 0
        self.wake_threshold = config.WAKE_WORD_THRESHOLD
        self.mic_sensitivity = 0.65
        self.noise_floor = 150.0

        self._oww = None
        self._llm_ok = None
        self._work_state = "thinking"
        self._stop = threading.Event()
        self._restart_stream = threading.Event()
        self._manual = threading.Event()
        self._busy = threading.Event()
        self._reset_oww = threading.Event()
        self._cancel = threading.Event()
        self._reply_wanted = threading.Event()
        self._reply_q = queue.Queue()
        self._jobs = queue.Queue()
        self._cooldown_until = 0.0
        self._followup_until = 0.0
        self._voice_run = 0
        self._preroll = []
        self._confirm_event = threading.Event()
        self._confirm_answer = False

    # ------------------------------------------------------------------ public
    def start(self):
        for target in (self._audio_loop, self._worker_loop, self._preload, self._health_loop):
            threading.Thread(target=target, daemon=True).start()

    def shutdown(self):
        """Stop everything, including speech and the automation browser."""
        self._stop.set()
        self._cancel.set()
        self._confirm_event.set()
        self.speaker.shutdown()

        def close_browser():
            try:
                from skills.browser_session import quit_driver
                quit_driver()
            except Exception:
                pass
        t = threading.Thread(target=close_browser, daemon=True)
        t.start()
        t.join(2)

    def trigger_voice(self):
        if not self._busy.is_set():
            self._manual.set()

    def submit_text(self, text):
        text = (text or "").strip()
        if not text:
            return
        if self._busy.is_set():
            self.emit("log", "Still busy - press Stop first, or wait.")
            return
        self._busy.set()
        self._followup_until = 0
        self._jobs.put(("text", text))

    def cancel(self):
        """The big Stop button: silences speech and aborts the model/tool chain."""
        self._cancel.set()
        self.speaker.stop()
        self._confirm_answer = False
        self._confirm_event.set()
        self._reply_wanted.clear()
        self.emit("log", "Stopped.")

    def answer_confirm(self, yes):
        self._confirm_answer = bool(yes)
        self._confirm_event.set()

    def set_device(self, label):
        try:
            self.device = int(str(label).split(":")[0])
        except ValueError:
            self.device = None
        self._restart_stream.set()

    def set_wake_enabled(self, enabled):
        self.wake_enabled = bool(enabled)
        if not self._busy.is_set():
            self._set_state(self._idle_state())

    # ---------------------------------------------------------------- plumbing
    def emit(self, kind, payload=None):
        self.events.put((kind, payload))

    def _set_state(self, state):
        self.state = state
        self.emit("state", state)

    def _idle_state(self):
        if time.time() < self._followup_until:
            return "followup"
        return "listening" if (self.wake_enabled and self._oww is not None) else "idle"

    def _on_speaking(self, active):
        if self._busy.is_set() or active:
            self._set_state("speaking" if active else self._work_state)

    def _on_working(self):
        self._work_state = "executing"
        if self.state != "speaking":
            self._set_state("executing")

    # ------------------------------------------------------------ model loading
    def _preload(self):
        self._set_state("loading")
        self._load_wake_model()
        try:
            from core.stt import warm_up
            warm_up()
        except Exception as e:
            self.emit("error", f"Speech-to-text model failed to load: {str(e)[:150]}")
        if not self._busy.is_set():
            self._set_state(self._idle_state())

    def _load_wake_model(self):
        try:
            from openwakeword.model import Model

            def build():
                return Model(wakeword_models=[config.WAKE_WORD_MODEL], inference_framework="onnx")
            try:
                model = build()
            except Exception:
                self.emit("log", "Downloading wake word models (one time only)...")
                from openwakeword import utils as oww_utils
                oww_utils.download_models()
                model = build()
            self._oww = model
            self.emit("log", f'Wake word ready - say "{config.WAKE_WORD_MODEL.replace("_", " ")}".')
        except Exception as e:
            self._oww = None
            self.emit("error", f"Wake word unavailable ({str(e)[:100]}). Use the Speak button instead.")

    def _health_loop(self):
        warmed = False
        while not self._stop.is_set():
            ok, msg = llm.health()
            if ok != self._llm_ok:
                self._llm_ok = ok
                self.emit("llm", (ok, msg))
            if ok and not warmed:
                warmed = True
                try:
                    llm.warm_up()
                    self.emit("log", "Language model loaded and ready.")
                except Exception:
                    pass
            self._stop.wait(10)

    # -------------------------------------------------------------- audio thread
    def _audio_loop(self):
        import sounddevice as sd
        while not self._stop.is_set():
            self._restart_stream.clear()
            try:
                with sd.InputStream(samplerate=SAMPLE_RATE, channels=1, dtype="int16",
                                    blocksize=CHUNK, device=self.device) as stream:
                    self.emit("log", "Microphone opened.")
                    self._listen(stream)
            except Exception as e:
                self.emit("error", f"Microphone problem: {str(e)[:120]}")
                self._stop.wait(3)

    def _listen(self, stream):
        while not self._stop.is_set() and not self._restart_stream.is_set():
            chunk = self._read(stream)
            rms = self._rms(chunk)
            now = time.time()

            if self._busy.is_set():                           # busy: only listen if a yes/no is wanted
                self._manual.clear()
                if self._reply_wanted.is_set():
                    self._reply_wanted.clear()
                    self._flush(stream, 2)
                    self._set_state("recording")
                    self._reply_q.put(self._record(stream, wait=8.0))
                    self._set_state(self._work_state)
                self.emit("level", (rms, 0.0))
                continue

            if rms < self.noise_floor * 2.5 + 50:             # track the room's background noise
                self.noise_floor = max(20.0, self.noise_floor + 0.03 * (rms - self.noise_floor))
            if self._reset_oww.is_set():
                self._reset_oww.clear()
                self._reset_wake_model()

            trigger, preroll, score = None, None, 0.0
            if self._manual.is_set():
                self._manual.clear()
                trigger = "button"
            else:
                if self._followup_until:
                    if now >= self._followup_until:
                        self._followup_until = 0
                        self._voice_run, self._preroll = 0, []
                        self._set_state(self._idle_state())
                    elif now >= self._cooldown_until:
                        if rms > self._speech_threshold():
                            self._voice_run += 1
                            self._preroll.append(chunk)
                            if self._voice_run >= 3:
                                trigger, preroll = "followup", list(self._preroll)
                        else:
                            self._voice_run, self._preroll = 0, []
                if not trigger and self._oww is not None and self.wake_enabled and now >= self._cooldown_until:
                    score = self._wake_score(chunk)
                    if score >= self.wake_threshold:
                        trigger = "wake"

            self.emit("level", (rms, score))
            if trigger:
                self._voice_run, self._preroll = 0, []
                self._handle_trigger(stream, trigger, preroll)

    def _handle_trigger(self, stream, source, preroll=None):
        self._busy.set()
        self._followup_until = 0
        self._work_state = "thinking"
        if source != "followup":
            self.emit("log", "Wake word heard." if source == "wake" else "Listening...")
            self._beep()
            self._flush(stream, 3)
        self._set_state("recording")
        audio = self._record(stream, preroll=preroll)
        if audio is None:
            self.emit("log", "I didn't hear anything - back to listening.")
            self._finish_job(followup=False)
            return
        self._jobs.put(("audio", audio, source))

    def _record(self, stream, wait=WAIT_FOR_SPEECH_SEC, preroll=None):
        """Wait for speech, record until you stop talking. float32 audio, or None."""
        threshold = self._speech_threshold()
        end_chunks = int(END_SILENCE_SEC / CHUNK_SEC)
        frames = list(preroll or [])
        started, silent, speech = bool(frames), 0, len(frames)
        while not self._stop.is_set():
            chunk = self._read(stream)
            rms = self._rms(chunk)
            self.emit("level", (rms, 0.0))
            frames.append(chunk)
            elapsed = len(frames) * CHUNK_SEC
            if rms > threshold:
                started, silent, speech = True, 0, speech + 1
            elif started:
                silent += 1
            if not started and elapsed > wait:
                return None
            if (started and silent >= end_chunks) or elapsed > MAX_COMMAND_SEC:
                break
        if not started or speech < MIN_SPEECH_CHUNKS:
            return None
        return np.concatenate(frames).astype(np.float32) / 32768.0

    def _speech_threshold(self):
        return max(self.noise_floor * (6.0 - 4.5 * self.mic_sensitivity), MIN_ABS_THRESHOLD)

    def _wake_score(self, chunk):
        try:
            pred = self._oww.predict(chunk)
            return float(max(pred.values())) if pred else 0.0
        except Exception as e:
            self.emit("error", f"Wake word model error: {str(e)[:100]}")
            self._oww = None
            return 0.0

    def _reset_wake_model(self):
        if self._oww is None:
            return
        try:
            self._oww.reset()
        except Exception:
            for _ in range(5):
                self._oww.predict(np.zeros(CHUNK, dtype=np.int16))

    def _beep(self):
        if getattr(config, "BEEP_ON_WAKE", True):
            try:
                import winsound
                winsound.Beep(1000, 80)
            except Exception:
                pass

    @staticmethod
    def _read(stream):
        data, _ = stream.read(CHUNK)
        return data[:, 0].copy()

    @staticmethod
    def _rms(chunk):
        return float(np.sqrt(np.mean(chunk.astype(np.float32) ** 2)))

    @staticmethod
    def _flush(stream, n):
        for _ in range(n):
            stream.read(CHUNK)

    def _finish_job(self, followup=True):
        self._cooldown_until = time.time() + 1.5
        self._followup_until = (self._cooldown_until + config.FOLLOW_UP_SECONDS
                                if (followup and self.followup_enabled and config.FOLLOW_UP_SECONDS > 0) else 0)
        self._reset_oww.set()
        self._busy.clear()
        self._set_state(self._idle_state())

    # ------------------------------------------------------------- worker thread
    def _worker_loop(self):
        while not self._stop.is_set():
            try:
                job = self._jobs.get(timeout=0.3)
            except queue.Empty:
                continue
            followup = True
            try:
                if job[0] == "audio":
                    self._work_state = "transcribing"
                    self._set_state("transcribing")
                    text = self._transcribe(job[1])
                    if job[2] == "followup" and text.lower().strip(" .!?,") in FOLLOWUP_JUNK:
                        text = ""
                else:
                    text = job[1]
                if text:
                    self._process(text)
                else:
                    self.emit("log", "I couldn't make out any speech.")
                    followup = False
            except Exception as e:
                traceback.print_exc()
                self.emit("error", llm.friendly_error(e))
            finally:
                self._finish_job(followup)

    def _transcribe(self, audio):
        from core.stt import transcribe_array
        text = transcribe_array(audio).strip()
        return text if len(text) >= 2 else ""

    def _process(self, text):
        self._cancel.clear()
        self.emit("user", text)
        self.emit("turn_start")
        self._work_state = "thinking"
        self._set_state("thinking")
        answer = ""
        try:
            if self.agent is None:
                from core.agent import Agent
                self.agent = Agent(emit=self.emit, say=self.speaker.say, confirm=self._confirm,
                                   should_stop=self._cancel.is_set, session=self.session,
                                   memory=self.memory, on_working=self._on_working)
            answer = self.agent.run(text)
        except llm.Stopped:
            self.emit("assistant_end")
            self.emit("log", "Stopped.")
        except Exception as e:
            traceback.print_exc()
            msg = llm.friendly_error(e)
            self.emit("assistant_end")
            self.emit("error", msg)
            self.speaker.say(msg.split(". ")[0])
        finally:
            self.speaker.wait(90)                      # let the reply finish (Stop ends this instantly)
            self._log_turn(text, answer)

    def _log_turn(self, user, answer):
        try:
            tools = list(self.agent.last_tools) if self.agent else []
            with open(config.ACTIVITY_LOG, "a", encoding="utf-8") as f:
                f.write(json.dumps({"time": time.strftime("%Y-%m-%d %H:%M:%S"), "user": user,
                                    "assistant": answer[:500], "tools": tools}, ensure_ascii=False) + "\n")
        except Exception:
            pass

    # ------------------------------------------------------------- confirmations
    def _confirm(self, prompt):
        """Ask yes/no by voice AND on-screen buttons. Returns 'yes', 'no' or 'timeout'."""
        self._confirm_event.clear()
        self._confirm_answer = False
        self.emit("confirm", prompt)
        self.emit("assistant", prompt)
        self.speaker.say(prompt)
        self.speaker.wait(30)

        for _ in range(3):
            if self._confirm_event.is_set() or self._cancel.is_set():
                break
            while not self._reply_q.empty():
                self._reply_q.get_nowait()
            self._reply_wanted.set()
            audio, t0 = None, time.time()
            while time.time() - t0 < 14 and not self._confirm_event.is_set() and not self._cancel.is_set():
                try:
                    audio = self._reply_q.get(timeout=0.2)
                    break
                except queue.Empty:
                    pass
            self._reply_wanted.clear()
            if self._confirm_event.is_set() or audio is None:
                continue
            try:
                heard = self._transcribe(audio)
            except Exception:
                heard = ""
            verdict = parse_yes_no(heard)
            if verdict is not None:
                self._confirm_answer = verdict
                self._confirm_event.set()
                break
            self.speaker.say("Sorry, was that a yes or a no?")
            self.speaker.wait(10)

        self.emit("confirm_done")
        if not self._confirm_event.is_set():
            return "timeout"
        return "yes" if self._confirm_answer else "no"

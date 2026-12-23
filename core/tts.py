"""
Speech output with a real Stop button.

Speaker queues short chunks (sentences) and speaks them one after another on a
background thread, so the first sentence is heard while the model is still
writing the rest. stop() kills the current speech instantly and drops the queue;
shutdown() makes sure nothing keeps talking after the app closes.
"""
import atexit
import os
import queue
import re
import shutil
import subprocess
import threading

from config import PIPER_MODEL_PATH

NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def sanitize(text):
    """Make text pleasant to hear: no markdown, code, URLs or odd symbols."""
    text = re.sub(r"```.*?```", " ", text, flags=re.S)
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"https?://\S+", " ", text)
    text = re.sub(r"[A-Za-z]:\\[^\s]+", " ", text)                    # windows paths
    text = re.sub(r"[`*_#>|~^]", "", text)
    text = re.sub(r"[^\w\s.,!?;:'\"()%@&+/\-\u0900-\u097F\u0C80-\u0CFF]", " ", text)   # keeps Hindi/Kannada
    return re.sub(r"\s+", " ", text).strip()[:600]


class Speaker:
    def __init__(self):
        self.enabled = True
        self.on_speaking = None            # callback(bool)
        self._q = queue.Queue()
        self._lock = threading.Lock()
        self._gen = 0
        self._pending = 0
        self._idle = threading.Event()
        self._idle.set()
        self._proc = None
        self._cur_gen = 0
        self._active = False
        self._alive = True
        threading.Thread(target=self._run, daemon=True).start()
        atexit.register(self.shutdown)

    # ------------------------------------------------------------------ public
    def say(self, text):
        text = sanitize(text or "")
        if not self.enabled or not text:
            return
        with self._lock:
            self._pending += 1
            self._idle.clear()
            self._q.put((self._gen, text))

    def wait(self, timeout=None):
        return self._idle.wait(timeout)

    def stop(self):
        """Silence everything right now."""
        with self._lock:
            self._gen += 1
            while True:
                try:
                    self._q.get_nowait()
                except queue.Empty:
                    break
                self._pending -= 1
            if self._pending <= 0:
                self._pending = 0
                self._idle.set()
            proc = self._proc
        self._kill(proc)
        self._stop_playback()

    def shutdown(self):
        self._alive = False
        self.stop()

    # ---------------------------------------------------------------- internals
    def _notify(self, active):
        if active != self._active:
            self._active = active
            if self.on_speaking:
                try:
                    self.on_speaking(active)
                except Exception:
                    pass

    def _run(self):
        while self._alive:
            try:
                gen, text = self._q.get(timeout=0.3)
            except queue.Empty:
                continue
            if gen == self._gen:
                self._cur_gen = gen
                self._notify(True)
                try:
                    self._speak(text)
                except Exception as e:
                    print(f"[TTS] {e}")
            with self._lock:
                self._pending -= 1
                done = self._pending <= 0
                if done:
                    self._pending = 0
            if done:
                self._notify(False)
                self._idle.set()

    def _speak(self, text):
        print(f"[TTS] {text}")
        if os.path.exists(PIPER_MODEL_PATH) and self._piper(text):
            return
        if os.name == "nt":
            self._windows(text)
        elif shutil.which("espeak"):
            self._run_proc(["espeak", text])

    def _run_proc(self, cmd, env=None, stdin=None):
        proc = subprocess.Popen(cmd, env=env, stdin=stdin, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL, creationflags=NO_WINDOW)
        self._proc = proc
        if self._gen != self._cur_gen:           # Stop was pressed while we were starting
            proc.kill()
        try:
            proc.communicate(timeout=120)
        except subprocess.TimeoutExpired:
            proc.kill()
        finally:
            self._proc = None
        return proc.returncode == 0

    def _windows(self, text):
        script = ("Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
                  "$s.Rate = 1; $s.Speak($env:ASSISTANT_TTS_TEXT)")
        env = dict(os.environ, ASSISTANT_TTS_TEXT=text)
        self._run_proc(["powershell", "-NoProfile", "-NonInteractive", "-Command", script], env=env)

    def _piper(self, text):
        try:
            import tempfile
            import sounddevice as sd
            import soundfile as sf
            wav = os.path.join(tempfile.gettempdir(), "assistant_tts.wav")
            proc = subprocess.Popen(["piper", "--model", PIPER_MODEL_PATH, "--output_file", wav],
                                    stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                                    stderr=subprocess.DEVNULL, creationflags=NO_WINDOW)
            self._proc = proc
            if self._gen != self._cur_gen:
                proc.kill()
            proc.communicate(text.encode("utf-8"), timeout=60)
            self._proc = None
            if proc.returncode != 0 or self._gen != self._cur_gen:
                return proc.returncode == 0
            data, rate = sf.read(wav)
            sd.play(data, rate)
            sd.wait()
            return True
        except Exception:
            return False

    @staticmethod
    def _kill(proc):
        try:
            if proc is not None and proc.poll() is None:
                proc.kill()
        except Exception:
            pass

    @staticmethod
    def _stop_playback():
        try:
            import sounddevice as sd
            sd.stop()
        except Exception:
            pass


_speaker = None


def get_speaker():
    global _speaker
    if _speaker is None:
        _speaker = Speaker()
    return _speaker

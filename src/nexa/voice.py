"""Conversación local con captura continua y cancelación por turno."""
import asyncio
import json
import os
import re
import sys
import time
from collections import deque
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path

from .desktop import Desktop
from .memory import handle

FRAME_BYTES = 640  # 20 ms de PCM mono s16 a 16 kHz


class Endpoint:
    def __init__(self, pause_ms=600):
        if not 300 <= pause_ms <= 2000:
            raise ValueError("Usa una pausa entre 300 y 2000 ms")
        self.pause = (pause_ms + 19) // 20
        self.preroll = deque(maxlen=15)
        self.frames = []
        self.speech = self.quiet = 0

    def feed(self, frame, voiced):
        """Devuelve inicio de voz y, al terminar el turno, su audio."""
        if not self.frames:
            self.preroll.append(frame)
            self.speech = self.speech + 1 if voiced else 0
            if self.speech < 6:
                return False, None
            self.frames = list(self.preroll)
            self.preroll.clear()
            self.speech = self.quiet = 0
            return True, None
        self.frames.append(frame)
        self.quiet = 0 if voiced else self.quiet + 1
        if self.quiet < self.pause and len(self.frames) < 1500:
            return False, None
        audio = b"".join(self.frames[:len(self.frames) - max(0, self.quiet - 8)])
        self.frames = []
        self.quiet = 0
        return False, audio


@asynccontextmanager
async def process(*cmd, **kwargs):
    proc = await asyncio.create_subprocess_exec(*cmd, **kwargs)
    try:
        yield proc
    finally:
        if proc.returncode is None:
            try:
                proc.terminate()
                await asyncio.wait_for(proc.wait(), .6)
            except TimeoutError:
                proc.kill()
                await proc.wait()
            except ProcessLookupError:
                await proc.wait()


async def echo(stack):
    name = f"nexa_{os.getpid()}"
    config = ("{ library.name = aec/libspa-aec-webrtc "
              f"source.props = {{ node.name = {name}_mic }} "
              f"sink.props = {{ node.name = {name}_out }} }}")
    module = await stack.enter_async_context(process(
        "pw-cli", "-d", "load-module", "libpipewire-module-echo-cancel", config,
        stdout=asyncio.subprocess.DEVNULL))
    for _ in range(30):
        await asyncio.sleep(.1)
        if module.returncode is not None:
            break
        async with process("pw-dump", stdout=asyncio.subprocess.PIPE) as dump:
            raw, _ = await dump.communicate()
        if dump.returncode:
            break
        nodes = {entry.get("info", {}).get("props", {}).get("node.name")
                 for entry in json.loads(raw) if entry["type"] == "PipeWire:Interface:Node"}
        if {name+"_mic", name+"_out"} <= nodes:
            return name+"_mic", name+"_out"
    raise RuntimeError("Falló la cancelación de eco. Con audífonos usa --auriculares.")


def audio_cmd(command, rate, target):
    return [command, "--raw", "--format=s16", "--channels=1", f"--rate={rate}",
            "--latency=40ms", *([f"--target={target}"] if target else []), "-"]


class Dora:
    def __init__(self):
        from kokoro_onnx import Kokoro
        self.engine = Kokoro("models/kokoro-v1.0.int8.onnx", "models/voices-v1.0.bin")

    def pcm(self, text):
        audio, rate = self.engine.create(text, voice="ef_dora", lang="es-419", speed=1.0)
        if rate != 24000:
            raise ValueError("Frecuencia inesperada de Kokoro")
        return (audio.clip(-1, 1) * 32767).astype("<i2").tobytes()


def use_dora(args):
    return not args.piper and Path("models/.dora").is_file()


class Speech:
    def __init__(self, args):
        from faster_whisper import WhisperModel
        try:
            from piper_tts import PiperVoice
        except ModuleNotFoundError as error:
            if error.name != "piper_tts":
                raise
            from piper import PiperVoice
        import numpy as np
        import webrtcvad

        self.tool_mode = getattr(args, "solo_herramientas", False)
        self.np = np
        self.vad = webrtcvad.Vad(2)
        self.asr = WhisperModel(args.whisper, device="cpu", compute_type="int8",
                                cpu_threads=4, local_files_only=True)
        if use_dora(args):
            self.tts = Dora()
            self.sample_rate = 24000
        else:
            self.tts = PiperVoice.load(args.piper or "models/es_AR-daniela-high.onnx")
            self.sample_rate = self.tts.config.sample_rate
        self.target = None

    def voiced(self, frame):
        samples = self.np.frombuffer(frame, dtype="<i2").astype("float32")
        return self.vad.is_speech(frame, 16000) and self.np.mean(samples*samples) > 80**2

    def recognize(self, audio):
        samples = self.np.frombuffer(audio, dtype="<i2").astype("float32") / 32768
        prompt = ("NEXA. Escritorio, archivos, navegador, consola, terminal, batería, memoria "
                  "RAM, disco, almacenamiento, sonido, volumen, porcentaje, reloj. "
                  "Consultar, revisar, lanzar, abrir, ajustar.") if self.tool_mode else None
        segments, _ = self.asr.transcribe(
            samples, language="es", beam_size=3 if self.tool_mode else 1,
            initial_prompt=prompt, condition_on_previous_text=False)
        return "".join(s.text for s in segments).strip()

    def synthesize(self, text):
        if isinstance(self.tts, Dora):
            return self.tts.pcm(text)
        return b"".join(c.audio_int16_bytes for c in self.tts.synthesize(text))


async def synthesize(speech, phrases_in, audio_out):
    while (phrase := await phrases_in.get()) is not None:
        pcm = await asyncio.to_thread(speech.synthesize, phrase)
        if pcm:
            await audio_out.put(pcm)
    await audio_out.put(None)


async def play(speech, queue, start):
    first = True
    while (pcm := await queue.get()) is not None:
        cmd = audio_cmd("pw-play", speech.sample_rate, speech.target)
        async with process(*cmd, stdin=asyncio.subprocess.PIPE) as player:
            if first:
                print(f"envío_audio_ms={(time.monotonic()-start)*1000:.0f}", file=sys.stderr)
                first = False
            await player.communicate(pcm)
            if player.returncode:
                raise RuntimeError("PipeWire no pudo reproducir la respuesta")


async def tokens(http, engine, messages):
    data = dict(model=engine.model or "local", messages=messages, stream=True)
    if engine.llama:
        path = "/v1/chat/completions"
        data.update(max_tokens=256)
    else:
        path = "/api/chat"
        data.update(think=False, keep_alive="2m", options=dict(num_ctx=2048, num_predict=256))
    async with http.stream("POST", path, json=data) as response:
        response.raise_for_status()
        async for line in response.aiter_lines():
            if engine.llama:
                if not line.startswith("data:"):
                    continue
                line = line[5:].strip()
                if line == "[DONE]":
                    return
            if not line:
                continue
            obj = json.loads(line)
            if obj.get("error"):
                raise RuntimeError(obj["error"])
            if engine.llama:
                if obj.get("choices"):
                    yield obj["choices"][0]["delta"].get("content") or ""
            else:
                yield obj.get("message", {}).get("content", "")
                if obj.get("done"):
                    return
    raise RuntimeError("El servidor cerró la respuesta antes de terminar")


async def phrases(stream, queue):
    full = pending = ""
    async for token in stream:
        full += token
        pending += token
        if (re.search(r"[.!?…]\s*$", pending) or
                (len(pending) >= 72 and re.search(r"[,;:]\s*$", pending)) or
                (len(pending) >= 150 and " " in token)):
            if pending.strip():
                await queue.put(pending.strip())
            pending = ""
    if pending.strip():
        await queue.put(pending.strip())
    if not full.strip():
        raise RuntimeError("El motor devolvió una respuesta vacía")
    return full


class Call:
    def __init__(self, db, engine, system, http, speech):
        self.db, self.engine, self.http, self.speech = db, engine, http, speech
        self.system = dict(role="system", content=system +
                           " Estás en una llamada. Habla en frases cortas sin markdown.")
        self.desktop = Desktop()
        self.history = []
        self.finished = asyncio.Event()
        self.current = None

    async def interrupt(self):
        if self.current is not None:
            self.current.cancel()
            await asyncio.gather(self.current, return_exceptions=True)
            self.current = None

    async def frame(self, endpoint, frame):
        began, audio = endpoint.feed(frame, self.speech.voiced(frame))
        if began:
            await self.interrupt()
        if audio:
            self.current = asyncio.create_task(self.respond(audio))

    async def respond(self, audio):
        start = time.monotonic()
        try:
            text = await asyncio.to_thread(self.speech.recognize, audio)
            command = text.casefold().strip(" ¡!¿?.,")
            if command in {"terminar llamada", "termina la llamada", "fin de la llamada",
                           "cuelga", "nexa, cuelga"}:
                self.finished.set()
                return
            if command in {"para", "detente", "silencio"}:
                self.desktop.cancel()
                return
            if not command:
                return
            prepared = self.desktop.prepare(self.db, text)
            answer = await asyncio.to_thread(self.desktop.dispatch, text, prepared)
            tool = answer is not None
            if not tool:
                answer = handle(self.db, text)
            if answer is None and self.engine is None:
                answer = "Solo tengo activadas las herramientas y la memoria. Di «herramientas»."
            queue = asyncio.Queue()
            user = dict(role="user", content=text)
            async with asyncio.TaskGroup() as group:
                audio_out = asyncio.Queue(maxsize=2)
                group.create_task(synthesize(self.speech, queue, audio_out))
                group.create_task(play(self.speech, audio_out, start))
                if answer is None:
                    messages = [self.system, *self.history, user]
                    answer = await phrases(tokens(self.http, self.engine, messages), queue)
                    remember = True
                else:
                    if not tool:
                        self.history.clear()
                    await queue.put(answer)
                    remember = False
                await queue.put(None)
            if remember:
                self.history.extend([user, dict(role="assistant", content=answer)])
                del self.history[:-8]
        except ExceptionGroup as errors:
            for error in errors.exceptions:
                print(f"Error de respuesta: {error}", file=sys.stderr)
        except Exception as error:
            print(f"Error de turno: {error}", file=sys.stderr)


async def run(args, db, engine, system):
    import httpx

    endpoint = Endpoint(args.pausa_ms)
    async with AsyncExitStack() as stack:
        http = None
        if engine is not None:
            http = await stack.enter_async_context(httpx.AsyncClient(
                base_url=engine.base, timeout=60, trust_env=False, follow_redirects=False))
            try:
                if not engine.llama:
                    response = await http.get("/api/tags")
                    response.raise_for_status()
                    names = [m["name"] for m in response.json()["models"]]
                    engine.select_model(names)
                else:
                    (await http.get("/health")).raise_for_status()
            except httpx.HTTPError as error:
                raise RuntimeError(f"Revisa el servidor en {engine.base}. {error}") from error
        print("Preparando voz local…", flush=True)
        speech = Speech(args)
        session = Call(db, engine, system, http, speech)
        mic = None
        if not args.auriculares:
            mic, speech.target = await echo(stack)
        recorder = await stack.enter_async_context(process(
            *audio_cmd("pw-record", 16000, mic), stdout=asyncio.subprocess.PIPE))
        print("Micrófono activo. Habla cuando quieras. Di «terminar llamada» o pulsa Ctrl+C.",
              flush=True)
        try:
            while not session.finished.is_set():
                frame = await asyncio.wait_for(recorder.stdout.readexactly(FRAME_BYTES), 4)
                await session.frame(endpoint, frame)
        except (asyncio.IncompleteReadError, TimeoutError) as error:
            raise RuntimeError("No llega audio del micrófono. Revisa PipeWire.") from error
        finally:
            if recorder.returncode is None:
                try:
                    recorder.terminate()
                except ProcessLookupError:
                    pass
            await session.interrupt()
            if engine is not None and not engine.llama:
                try:
                    result = await http.post("/api/generate", timeout=2,
                                             json=dict(model=engine.model, keep_alive=0))
                    result.raise_for_status()
                except httpx.HTTPError as error:
                    print(f"No se confirmó la descarga de memoria de Ollama: {error}",
                          file=sys.stderr)


def call(args, db, engine, system):
    if not Path(args.whisper).is_dir() or (not use_dora(args) and not Path(
            args.piper or "models/es_AR-daniela-high.onnx").is_file()):
        raise ValueError("Faltan modelos locales. Ejecuta ./scripts/voz instalar")
    asyncio.run(run(args, db, engine, system))

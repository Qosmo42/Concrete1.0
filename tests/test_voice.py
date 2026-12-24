import asyncio
import socket
import sys
import unittest
from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import patch

from nexa.inference import Local
from nexa.memory import connect, get
from nexa.voice import Call, Endpoint, phrases, process, tokens


class Detector(unittest.TestCase):
    def test_turns(self):
        detector = Endpoint(600)
        for _ in range(10):
            for _ in range(5):
                self.assertEqual(detector.feed(b"x", True), (False, None))
            detector.feed(b".", False)
        for i in range(6):
            self.assertEqual(detector.feed(b"a", True), (i == 5, None))
        for _ in range(29):
            self.assertEqual(detector.feed(b".", False), (False, None))
        detector.feed(b"b", True)
        for _ in range(29):
            self.assertIsNone(detector.feed(b".", False)[1])
        self.assertTrue(detector.feed(b".", False)[1].endswith(b"b" + b"."*8))

    def test_limit(self):
        detector = Endpoint()
        for _ in range(1499):
            self.assertIsNone(detector.feed(b"x", True)[1])
        self.assertEqual(len(detector.feed(b"x", True)[1]), 1500)
        with self.assertRaises(ValueError):
            Endpoint(20)


class Server:
    def __init__(self, lines):
        self.lines = lines
        self.closed = asyncio.Event()
        self.resume = asyncio.Event()

    @asynccontextmanager
    async def stream(self, method, path, json):
        try:
            yield self
        finally:
            self.closed.set()

    def raise_for_status(self):
        pass

    async def aiter_lines(self):
        for line in self.lines:
            if line is None:
                await self.resume.wait()
            else:
                yield line


class Voice(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        # Si la sandbox bloquea la señal entre hilos, limitar la espera solo en este bucle.
        a, b = socket.socketpair()
        with a, b:
            try:
                a.send(b"x")
            except PermissionError:
                selector = asyncio.get_running_loop()._selector
                select = selector.select
                selector.select = lambda timeout=None: select(
                    .01 if timeout is None else min(.01, timeout))

        db = connect(":memory:")
        self.addCleanup(db.close)
        self.server = Server(['{"message":{"content":"Hola."}}', None,
                              '{"message":{"content":" Otra frase."},"done":true}'])
        speech = SimpleNamespace(recognize=bytes.decode, voiced=bool,
                                 synthesize=str.encode, target=None,
                                 sample_rate=22050)
        self.session = Call(db, Local("modelo"), "perfil", self.server, speech)
        self.addAsyncCleanup(self.session.interrupt)

    async def test_barge_in(self):
        playing = asyncio.Event()
        stopped = asyncio.Event()
        played = []

        async def block(data):
            played.append(data)
            playing.set()
            await asyncio.Event().wait()

        @asynccontextmanager
        async def player(*args, **kwargs):
            try:
                yield SimpleNamespace(communicate=block)
            finally:
                stopped.set()

        with patch("nexa.voice.process", player):
            self.session.current = asyncio.create_task(self.session.respond(b"hola"))
            await asyncio.wait_for(playing.wait(), 2)
            self.assertFalse(self.server.closed.is_set())
            detector = Endpoint()
            for _ in range(6):
                await self.session.frame(detector, b"voz")
            self.assertTrue(stopped.is_set())
            self.assertTrue(self.server.closed.is_set())
            self.assertEqual(played, [b"Hola."])
            self.assertEqual(self.session.history, [])

    async def test_conversation(self):
        spoken = []

        async def listen(speech, queue, start):
            while (pcm := await queue.get()) is not None:
                spoken.append(pcm.decode())

        self.server.resume.set()
        with patch("nexa.voice.play", listen):
            await self.session.respond(b"hola")
            self.assertEqual(spoken, ["Hola.", "Otra frase."])
            self.assertEqual(self.session.history[-1]["content"], "Hola. Otra frase.")
            await self.session.respond(
                "Recuerda que estoy desarrollando una aplicación llamada Kipu.".encode())
            self.assertEqual(get(self.session.db, "app"), "Kipu")
            self.assertFalse(self.session.history)
            await self.session.respond(b"Terminar llamada.")
            self.assertTrue(self.session.finished.is_set())

    async def test_voice_tools_offline(self):
        self.session.engine = None
        self.session.http = None
        played = []

        async def listen(speech, queue, start):
            while (pcm := await queue.get()) is not None:
                played.append(pcm.decode())

        with patch("nexa.voice.play", listen), patch("nexa.desktop.execute") as execute:
            await self.session.respond(b"Lanza una terminal")
            self.assertIn("confirmo", played[-1])
            await self.session.respond(b"cancelar")
            self.assertEqual(played[-1], "Cancelado.")
            await self.session.respond(b"hola")
            self.assertIn("herramientas", played[-1])
            execute.assert_not_called()

    async def test_teaching(self):
        spoken = []

        async def listen(speech, queue, start):
            while (pcm := await queue.get()) is not None:
                spoken.append(pcm.decode())

        with patch("nexa.voice.play", listen), patch("nexa.desktop.execute") as execute:
            for s in ("Aprende que prepara mi oficina significa abrir la terminal y el navegador",
                      "Autorizo entrenar.", "Activar intención.", "Prepara mi oficina.", "Cancelar."):
                await self.session.respond(s.encode())
            self.assertIn("Activé", spoken[2])
            self.assertIn("terminal y navegador", spoken[3])
            self.assertEqual(spoken[-1], "Cancelado.")
            execute.assert_not_called()
            self.assertFalse(self.server.closed.is_set())
            self.assertEqual(self.session.history, [])

    async def test_llama(self):
        server = Server(['data: {"choices":[{"delta":{"content":"Hola"}}]}', "data: [DONE]"])
        queue = asyncio.Queue()
        self.assertEqual(await phrases(tokens(server, Local(llama=True), []), queue), "Hola")
        self.assertEqual(queue.get_nowait(), "Hola")

    async def test_failed_generation(self):
        with self.assertRaises(RuntimeError):
            await phrases(tokens(Server([]), Local(), []), asyncio.Queue())

    async def test_process_cleanup(self):
        async with process(sys.executable, "-c", "import time; time.sleep(10)") as child:
            self.assertIsNone(child.returncode)
        self.assertIsNotNone(child.returncode)


class ModelSelection(unittest.TestCase):
    def test_empty_server(self):
        with self.assertRaisesRegex(ValueError, "ollama pull qwen3.5:2b"):
            Local().select_model([])

    def test_available(self):
        engine = Local()
        engine.select_model(["qwen3.5:4b", "qwen3.5:2b"])
        self.assertEqual(engine.model, "qwen3.5:2b")

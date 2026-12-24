import sqlite3
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import Mock, patch

from experiments.tiny import run, split
from nexa.__main__ import speak, turn
from nexa.inference import Local, NoRedirect
from nexa.memory import connect, get, handle, transfer


class Tests(unittest.TestCase):
    def test_processes(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)/"test.sqlite"

            def chat(*lines):
                p = subprocess.run([sys.executable, "-m", "nexa", "--db", path],
                                   input="\n".join((*lines, "/salir")), text=True,
                                   capture_output=True, check=True,
                                   env=dict(os.environ, PYTHONPATH="src"))
                self.assertEqual(p.stderr.count("texto_ms="), len(lines))
                return p.stdout

            query = "¿Cómo se llama la aplicación que estoy desarrollando?"
            for i in range(10):
                name = "Kipu" if i == 0 else f"Kipu{i}"
                self.assertIn("Guardé", chat(
                    f"Recuerda que estoy desarrollando una aplicación llamada {name}."))
                self.assertIn(f"Se llama {name}.", chat(query))
                self.assertIn("Actualicé", chat(
                    f"Corrige ese recuerdo, ahora se llama {name} Finance."))
                with closing(connect(path)) as db:
                    self.assertEqual(db.execute("SELECT value FROM memory").fetchall(),
                                     [(name+" Finance",)])
                self.assertIn("Eliminé", chat("Olvida el nombre de mi aplicación."))
                self.assertIn("No tengo", chat(query))
                self.assertNotIn(name.encode(), path.read_bytes())

    def test_conflict(self):
        with closing(connect(":memory:")) as db:
            handle(db, "/guardar app Kipu")
            handle(db, "/guardar app Otra")
            handle(db, "/preferencia estilo breve")
            self.assertIn("varias", handle(db, "Corrige ese recuerdo, ahora se llama Otra."))
            self.assertEqual(get(db, "app"), "Kipu")
            self.assertIn("No tengo", handle(db, "/corregir xyz algo"))
            self.assertEqual(handle(db, "/ver estilo"), "breve")

    def test_chat(self):
        engine = Mock()
        engine.reply.return_value = "/olvidar app"
        history = []
        with closing(connect(":memory:")) as db:
            turn(db, engine, "estilo", history, "/guardar app Kipu")
            turn(db, engine, "estilo", history, "hola")
            self.assertEqual(get(db, "app"), "Kipu")
            self.assertNotIn("Kipu", str(engine.reply.call_args))
            self.assertEqual(len(history), 2)
            turn(db, engine, "estilo", history, "/olvidar app")
            self.assertFalse(history)

    def test_adapters(self):
        engine = Local()
        engine.request = Mock(side_effect=[{"models": [{"name": "qwen3.5:2b"}]},
                                           {"message": {"content": "Hola"}}])
        self.assertEqual(engine.reply([]), "Hola")
        self.assertEqual(engine.request.call_args.args[1]["keep_alive"], 0)
        engine = Local(llama=True)
        engine.request = Mock(return_value={"choices": [{"message": {"content": "Hola"}}]})
        self.assertEqual(engine.reply([]), "Hola")

    def test_experiment(self):
        self.assertEqual(len(set().union(*split(11))), 8000)
        a = run(11, 1, True, False)
        b = run(11, 1, True, False)
        for key in ("copy_after", "reverse_after", "copy_before"):
            self.assertEqual(a[key], b[key])
            self.assertGreaterEqual(a[key], .9)

    def test_torch(self):
        try:
            import torch
        except ModuleNotFoundError as e:
            if e.name != "torch":
                raise
            self.skipTest("Falta PyTorch")
        from nexa.core import Nano, mini
        with torch.device("meta"):
            self.assertEqual(sum(p.numel() for p in Nano().parameters()), 13767552)
        net = mini()
        self.assertEqual(sum(p.numel() for p in net.parameters()), 21056)
        a = net(torch.tensor([[1, 2, 3]]), 2)
        b = net(torch.tensor([[1, 2, 4]]), 2)
        torch.testing.assert_close(a[:, :2], b[:, :2])
        a.sum().backward()
        self.assertTrue(all(torch.isfinite(p.grad).all() for p in net.parameters()))

    def test_backup(self):
        with tempfile.TemporaryDirectory() as d, closing(connect(":memory:")) as db:
            path = Path(d)/"mem.json"
            handle(db, "/guardar uno primer valor")
            handle(db, "/guardar dos segundo")
            self.assertEqual(transfer(db, path), 2)
            handle(db, "/olvidar uno")
            with self.assertRaises(sqlite3.IntegrityError):
                transfer(db, path, True)
            self.assertIsNone(get(db, "uno"))
            handle(db, "/olvidar dos")
            self.assertEqual(transfer(db, path, True), 2)
            self.assertEqual(get(db, "uno"), "primer valor")

    def test_redirect(self):
        with self.assertRaises(ValueError):
            NoRedirect().redirect_request(None, None, 307, "", {}, "https://example.org")

    @patch("nexa.__main__.subprocess.run")
    def test_voice_commands(self, command):
        speak("voz.onnx", "Hola")
        create, play = command.call_args_list
        self.assertEqual(create.kwargs["input"], "Hola")
        self.assertEqual(play.args[0], ["pw-play", create.args[0][-1]])
        self.assertFalse(create.args[0][-1].parent.exists())

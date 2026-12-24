import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, call, patch

from nexa.__main__ import turn
from nexa.desktop import Desktop
from nexa.incremental import fit
from nexa.memory import connect

TEACH = "Aprende que abre mi entorno de trabajo significa abrir la terminal y el navegador"
SECOND = "Aprende que prepara mi biblioteca significa abrir archivos"


class IncrementalTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name)/"skills.sqlite"
        self.reopen()
        self.engine = Mock()
        self.engine.reply.return_value = "charla"

    def reopen(self):
        self.db = connect(self.path)
        self.addCleanup(self.db.close)
        self.desktop = Desktop()

    def ask(self, s):
        return turn(self.db, self.engine, "", [], s, self.desktop)

    def teach(self, request=TEACH):
        self.assertIn("autorizo entrenar", self.ask(request))
        self.assertIn("Candidata", self.ask("autorizo entrenar"))
        self.assertIn("Activé", self.ask("activar intención"))

    @patch("nexa.desktop.execute", return_value="ok")
    def test_lifecycle(self, run):
        self.teach()
        self.db.close()
        self.reopen()
        self.assertIn("terminal y navegador", self.ask("¿Puedes abrir mi entorno de trabajo?"))
        run.assert_not_called()
        self.assertEqual(self.ask("confirmo"), "ok ok")
        self.assertEqual(run.call_args_list, [call("terminal", None), call("navegador", None)])
        self.ask("confirmo")
        self.assertEqual(run.call_count, 2)
        self.engine.reply.assert_not_called()

    @patch("nexa.incremental.fit")
    def test_consent(self, train):
        self.ask(TEACH)
        self.ask("confirmo")
        self.ask("autorizo entrenar")
        train.assert_not_called()
        self.assertNotIn("entorno", self.ask("mis intenciones"))
        self.assertNotIn(b"entorno", self.path.read_bytes())

    def test_discard_candidate(self):
        self.ask(TEACH)
        self.ask("autorizo entrenar")
        self.ask("cancelar")
        self.assertIn("No hay", self.ask("activar intención"))
        self.assertNotIn(b"entorno", self.path.read_bytes())

    def test_timeout(self):
        with patch("nexa.incremental.time.monotonic", return_value=0):
            self.ask(TEACH)
        with patch("nexa.incremental.time.monotonic", return_value=61):
            self.assertIn("No hay", self.ask("autorizo entrenar"))

    def test_retain_and_undo(self):
        self.teach()
        self.teach(SECOND)
        self.assertIn("confirmo", self.ask("abre mi entorno de trabajo"))
        self.assertIn("confirmo", self.ask("prepara mi biblioteca"))
        self.ask("deshacer aprendizaje")
        self.assertIn("restauré", self.ask("confirmo deshacer"))
        self.db.close()
        self.reopen()
        self.assertIn("confirmo", self.ask("abre mi entorno de trabajo"))
        self.assertEqual(self.ask("prepara mi biblioteca"), "charla")
        self.assertNotIn(b"biblioteca", self.path.read_bytes())

    @patch("nexa.desktop.execute")
    def test_fail_closed(self, execute):
        for s in ("Aprende que modo oficina significa ejecutar ls",
                  "Aprende que abre la terminal significa abrir archivos",
                  "Aprende que modo oficina significa abrir la terminal; ls"):
            self.assertNotIn("autorizo entrenar", self.ask(s))
        self.teach()
        self.assertIn("asignada", self.ask(TEACH))
        for s in ("no abras mi entorno de trabajo", "abre mi entorno",
                  "abre mi entorno de trabajo y borra todo"):
            self.ask(s)
            self.ask("confirmo")
        self.ask("abre mi entorno de trabajo")
        self.desktop.policy["confirmar"].remove("navegador")
        self.assertIn("deshabilitada", self.ask("confirmo"))
        self.assertIn("deshabilitada", self.ask("abre mi entorno de trabajo"))
        execute.assert_not_called()

    def test_base_control(self):
        self.ask("Aprende que habla de la batería significa abrir archivos")
        with patch("nexa.incremental.evaluate", side_effect=ValueError("regresión")):
            self.assertIn("Descarté", self.ask("autorizo entrenar"))
        self.assertIn("No hay", self.ask("activar intención"))

    def test_replay_changes_weights(self):
        a = fit("abre mi entorno de trabajo", ("archivos",))
        b = fit("abre mi entorno de trabajo", ("archivos",), replay=False)
        self.assertNotEqual(a.weights, b.weights)

    def test_stale_version(self):
        self.ask(TEACH)
        self.ask("autorizo entrenar")
        other = Desktop()
        for phrase in (SECOND, "autorizo entrenar", "activar intención"):
            turn(self.db, None, "", [], phrase, other)
        self.assertIn("No hay", self.ask("activar intención"))

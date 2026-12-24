import unittest
from contextlib import closing
from unittest.mock import Mock, patch

from experiments.evaluate_intents import evaluate
from nexa.__main__ import turn
from nexa.desktop import Desktop, PERCENTAGES, parse
from nexa.intents import propose, weights
from nexa.memory import connect


class IntentTests(unittest.TestCase):
    def test_evaluation(self):
        result = evaluate(weights())
        self.assertEqual(result["integrado"]["total"], 75)
        self.assertEqual(result["integrado"]["incorrectas"], [])
        self.assertGreater(result["integrado"]["correctas"], result["reglas"]["correctas"])

    def test_model_used(self):
        self.assertIsNone(parse("lanza una terminal"))
        with patch("nexa.intents.predict", return_value=("terminal", .1)):
            self.assertIsNone(propose("lanza una terminal", PERCENTAGES))
        with patch("nexa.intents.predict", return_value=("archivos", 1.)):
            self.assertIsNone(propose("lanza una terminal", PERCENTAGES))

    @patch("nexa.desktop.execute", return_value="Listo")
    def test_permissions(self, execute):
        desktop = Desktop()
        self.assertIn("confirmo", desktop.handle("Lanza una terminal"))
        execute.assert_not_called()
        desktop.policy["confirmar"] = []
        self.assertIn("deshabilitada", desktop.handle("confirmo"))
        self.assertIn("deshabilitada", desktop.handle("Lanza una terminal"))
        desktop.policy["consultas"] = []
        self.assertIn("deshabilitada", desktop.handle("Cómo anda la batería"))
        execute.assert_not_called()

    @patch("nexa.desktop.execute", return_value="Listo")
    def test_no_engine(self, execute):
        with closing(connect(":memory:")) as db:
            desktop = Desktop()
            def ask(text):
                return turn(db, None, "", [], text, desktop)
            self.assertIn("herramientas", ask("Cuéntame una historia"))
            self.assertIn("24", ask("Cambia el sonido al veinticuatro por ciento"))
            execute.assert_not_called()
            self.assertEqual(ask("Confirmo"), "Listo")
            execute.assert_called_once_with("ajustar_volumen", 24)

    def test_no_generated_commands(self):
        with closing(connect(":memory:")) as db:
            desktop = Desktop()
            engine = Mock()
            engine.reply.return_value = "Lanza una terminal"
            turn(db, engine, "", [], "hola", desktop)
            self.assertIsNone(desktop.pending)

    def test_reject(self):
        for s in ("no quiero abrir una terminal", "lanza una terminal; ls",
                  "cambia el sonido al 101", "ajusta el volumen al 30 y 40",
                  "lanza terminal y navegador", "cambia el sonido al 0", "confirmo"):
            self.assertIsNone(propose(s, PERCENTAGES), s)

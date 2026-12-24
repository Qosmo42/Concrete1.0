import unittest
from unittest.mock import Mock, patch

from nexa.desktop import Desktop
from nexa.voice import Dora


class DesktopTests(unittest.TestCase):
    def setUp(self):
        self.desktop = Desktop()

    @patch("nexa.desktop.run")
    def test_confirm(self, run):
        ask = self.desktop.handle
        self.assertIn("confirmo", ask("Nexa, abre el navegador, por favor."))
        run.assert_not_called()
        ask("Sí, confirmo.")
        run.assert_called_once_with("/usr/share/omarchy/bin/omarchy-launch-browser")
        ask("confirmo")
        self.assertEqual(run.call_count, 1)

    @patch("nexa.desktop.run")
    def test_cancel_and_expiration(self, run):
        ask = self.desktop.handle
        ask("abre la terminal")
        ask("cancelar")
        ask("confirmo")
        with patch("nexa.desktop.time.monotonic", return_value=1):
            ask("abre archivos")
        with patch("nexa.desktop.time.monotonic", return_value=22):
            ask("confirmo")
        ask("abre archivos")
        ask("otro tema")
        ask("confirmo")
        run.assert_not_called()

    @patch("nexa.desktop.run")
    def test_reject(self, run):
        for request in ("Abre navegador; ls", "abre la terminal con comandos",
                        "pon el volumen al 110%", "ejecuta algo"):
            self.desktop.handle(request)
            self.desktop.handle("confirmo")
        self.desktop.policy = {}
        self.assertIn("deshabilitada", self.desktop.handle("abre la terminal"))
        self.assertIn("deshabilitada", self.desktop.handle("qué hora es"))
        run.assert_not_called()

    @patch("nexa.desktop.run")
    def test_volume(self, run):
        self.desktop.handle("Pon el volumen al 40 por ciento.")
        self.desktop.handle("confirmo")
        run.assert_called_once_with("/usr/bin/wpctl", "set-volume", "@DEFAULT_AUDIO_SINK@", "40%")

    def test_voice(self):
        voice = Dora.__new__(Dora)
        voice.engine = Mock()
        voice.engine.create.return_value = (Mock(), 16000)
        with self.assertRaises(ValueError):
            voice.pcm("Prueba")
        voice.engine.create.assert_called_once_with("Prueba", voice="ef_dora",
                                                    lang="es-419", speed=1.0)

    def test_spoken_volume(self):
        for word, expected in (("veintidós", 22), ("cuarenta", 40), ("treinta y cinco", 35)):
            self.desktop.handle(f"Pon el volumen al {word} por ciento.")
            self.assertEqual(self.desktop.pending[1], expected)

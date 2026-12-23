import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import fan


class SessionTest(unittest.TestCase):
    def test_live_settings(self):
        stream = io.BytesIO(bytes(256))
        with tempfile.TemporaryDirectory() as directory:
            sensor = Path(directory) / "temp"
            sensor.write_text("88000")
            with patch("fan.select.select", return_value=([0], [], [])), \
                    patch("fan.os.read", side_effect=[b"75 85\n", b"80 90\n", b"89 95\n", b""]), \
                    patch("builtins.print") as emit:
                fan.gui_session(stream, [sensor], 0)
                self.assertEqual([call.args[1] for call in emit.call_args_list], [1, 1, 0])
        self.assertEqual(stream.getvalue(), bytes(256))

    def test_releases(self):
        for end in (b"", b"85 75\n", b"broken", None):
            stream = io.BytesIO(bytes(256))
            signals = [([0], [], []), ([0] if end is not None else [], [], [])]
            with patch("fan.select.select", side_effect=signals), \
                    patch("fan.os.read", side_effect=[b"75 85\n", end]), \
                    patch("fan.temperature", return_value=90), patch("builtins.print") as emit:
                if end == b"":
                    fan.gui_session(stream, [], 0)
                else:
                    with self.assertRaises(RuntimeError if end is None else ValueError):
                        fan.gui_session(stream, [], 0)
                self.assertEqual(emit.call_args.args[1], 1)
                self.assertEqual(stream.getvalue(), bytes(256))


@unittest.skipUnless(os.getenv("DISPLAY") or os.getenv("WAYLAND_DISPLAY"), "GUI unavailable")
class PanelTest(unittest.TestCase):
    def test_buttons(self):
        import app
        import subprocess
        import time
        with tempfile.TemporaryDirectory() as directory, patch.object(app, "CONFIG", Path(directory)/"settings"):
            win = app.Gtk.OffscreenWindow()
            panel = app.Panel(win)
            panel.sliders["high"][0].set_value(90)
            self.assertEqual(app.preferences(), (75, 90))
            panel.reset()
            self.assertEqual(app.preferences(), (75, 85))
            proc = subprocess.Popen(["/usr/bin/python", "-I", "-c",
                'import sys;print("READY",flush=True);assert input()=="!75 85 0 0";'
                'print("CURVE 17 4250 4000 90 66",flush=True);sys.stdin.read()'],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0)
            with patch.object(app.subprocess, "Popen", return_value=proc), patch.object(app.GLib, "timeout_add"):
                panel.button.clicked()
                for _ in range(100):
                    time.sleep(.01)
                    panel.poll()
                    if panel.values[1].get_text() == "4250":
                        break
                self.assertEqual(panel.badge.get_text(), "1  最大   /   2  最大")
                panel.button.clicked()
                proc.wait(timeout=2)
                self.assertFalse(panel.poll())
                self.assertIsNone(panel.proc)
            win.destroy()


class CurveTest(unittest.TestCase):
    def test_thresholds(self):
        mode = 0
        sequence = []
        for temp in (64, 65, 71, 72, 71, 70, 69, 63, 62):
            mode = fan.curve_mode([0, 0], mode, temp, 65, 65, 72)
            sequence.append(mode)
        self.assertEqual(sequence, [0, 34, 34, 17, 17, 17, 34, 34, 0])

    def test_manual_and_override(self):
        for (a,b), expected in [((1,2), 32), ((2,3),18), ((3,2),33), ((4,0),32)]:
            self.assertEqual(fan.curve_mode((a,b),0,68,65,65,72), expected)
            self.assertEqual(fan.curve_mode((a,b),0,90,65,65,72), 17)
            self.assertEqual(fan.curve_mode((a,b),0,68,80,65,72), 17)
        self.assertEqual(fan.curve_mode((2,3),0,68,None,65,72), 16)

    def test_transition_and_disconnect(self):
        stream = io.BytesIO(bytes(256))
        with patch("fan.select.select", return_value=([0], [], [])), \
                patch("fan.os.read", side_effect=[b"65 72 0 0\n", b"65 72 1 2\n", b"65 72 1 2\n", b""]), \
                patch("fan.temperature", side_effect=[68,69,91]), patch("fan.gpu_temp",return_value=60), \
                patch("builtins.print") as emit:
            fan.gui_session(stream, [], 0)
            self.assertEqual([call.args[1] for call in emit.call_args_list], [34,32,17])
        self.assertEqual(stream.getvalue(), bytes(256))

    def test_mid_abort(self):
        buf = bytearray(256)
        buf[46] = buf[53] = 60
        stream = io.BytesIO(buf)
        with patch("fan.temperature", side_effect=[75,75,75,75,92]), \
                patch("fan.gpu_temp",return_value=60), patch("fan.time.sleep"), \
                patch("builtins.print"), self.assertRaises(RuntimeError):
            fan.check_mid(stream, [])
        self.assertEqual(stream.getvalue(), buf)

    def test_unknown_modes(self):
        stream = io.BytesIO(bytes(256))
        for mode in (3, 19, 255, -1):
            with self.assertRaises(ValueError):
                fan.write_mode(stream,mode)
        self.assertEqual(stream.getvalue(), bytes(256))

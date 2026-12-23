import argparse
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import fan


class Controller(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.control = root / "pwm1_enable"
        self.control.write_text("2")
        self.sensor = root / "temp1_input"
        self.sensor.write_text("90000")
        self.args = argparse.Namespace(command="watch", high=85, low=75, dry_run=False)

    def run_controller(self):
        fan.run(self.control, [self.sensor], self.args)

    def test_thresholds(self):
        mode = 2
        observed = []
        for temp in [84, 85, 80, 75, 78]:
            mode = fan.decide(mode, temp, 85, 75)
            observed.append(mode)
        self.assertEqual(observed, [2, 0, 0, 2, 2])

    def test_sensor_failure(self):
        def disconnect(_):
            self.assertEqual(fan.mode(self.control), 0)
            self.sensor.unlink()
        with patch("fan.time.sleep", disconnect), self.assertRaises(FileNotFoundError):
            self.run_controller()
        self.assertEqual(fan.mode(self.control), 2)

    def test_interrupt(self):
        with patch("fan.time.sleep", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
            self.run_controller()
        self.assertEqual(fan.mode(self.control), 2)

    def test_boost(self):
        self.args.command = "boost"
        self.args.seconds = 1
        with patch("fan.time.monotonic", side_effect=[0, 0, 1]), patch("fan.time.sleep") as sleep:
            sleep.side_effect = lambda _: self.assertEqual(fan.mode(self.control), 0)
            self.run_controller()
            sleep.assert_called_once_with(1)
        self.assertEqual(fan.mode(self.control), 2)

    def test_dry(self):
        self.args.dry_run = True
        with patch("fan.set_mode") as write, patch("fan.time.sleep", side_effect=KeyboardInterrupt):
            with self.assertRaises(KeyboardInterrupt):
                self.run_controller()
            write.assert_not_called()

    def test_unknown_mode(self):
        self.control.write_text("1")
        with self.assertRaises(RuntimeError):
            self.run_controller()
        self.assertEqual(self.control.read_text(), "1")

    def test_failed_max_request(self):
        with patch("fan.set_mode", side_effect=[OSError(), None]) as write:
            with self.assertRaises(OSError):
                self.run_controller()
            self.assertEqual([call.args[1] for call in write.call_args_list], [0, 2])

    def test_ac_settings(self):
        root = self.control.parent
        setting = root / "current_value"
        setting.write_text("Disable")
        (root / "pending_reboot").write_text("1")
        self.args.command = "ac"
        with patch("fan.AC_FAN", setting), patch("fan.BIOS", root):
            for option, expected in [("on", "Enable"), ("off", "Disable")]:
                self.args.setting = option
                self.run_controller()
                self.assertEqual(fan.read(setting), expected)
                self.assertEqual(fan.mode(self.control), 2)

    def test_tachometer(self):
        import io
        ec = bytearray(256)
        ec[0x2D] = 0x11
        ec[0x2E] = 52
        ec[0x35] = 60
        self.assertEqual(fan.sample_ec(io.BytesIO(ec)), (17, 4726, 4096))
        self.assertEqual(fan.rpm(0), 0)
        with self.assertRaises(OSError):
            fan.sample_ec(io.BytesIO(b""))

    def test_ec_control(self):
        import io
        stream = io.BytesIO(bytes(256))
        self.args.command = "ec-boost"
        def check(seconds):
            self.assertEqual(fan.sample_ec(stream)[0], 17)
            self.assertEqual(seconds, 2)
        with patch("fan.time.monotonic", side_effect=[0, 0, 15]), patch("fan.time.sleep", check):
            fan.control_ec(stream, [self.sensor], self.args)
        self.assertEqual(stream.getvalue(), bytes(256))
        self.args.command = "ec-watch"
        with patch("fan.time.sleep", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
            fan.control_ec(stream, [self.sensor], self.args)
        self.assertEqual(stream.getvalue(), bytes(256))

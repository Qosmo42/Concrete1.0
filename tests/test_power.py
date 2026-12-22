"""No hardware access. Substitute macOS commands and use a temporary profile directory."""
import contextlib
import importlib.machinery
import importlib.util
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

loader = importlib.machinery.SourceFileLoader("power", str(Path(__file__).resolve().parents[1] /
                                                         "skills/macos/scripts/macos-power"))
power = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
loader.exec_module(power)


class PowerTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        power.ROOT = Path(temp.name)
        self.settings = {"-b": {"displaysleep": 5, "lowpowermode": 0, "sleep": 1},
                         "-c": {"displaysleep": 10, "lowpowermode": 0, "sleep": 1}}
        self.sched = ""
        self.writes = []
        self.failure = None
        self.sleep = []
        for obj, attr, substitute in [(power, "read", self.read), (power, "write", self.write),
                                      (power, "run", lambda *args: self.sleep.append(args)),
                                      (power.subprocess, "Popen", self.no_process)]:
            guard = patch.object(obj, attr, substitute)
            guard.start()
            self.addCleanup(guard.stop)

    def no_process(self, *args, **kwargs):
        self.fail("Tests must never execute commands")

    def read(self, key):
        if key == "sched":
            return self.sched
        self.assertEqual(key, "custom")
        return "\n".join(("AC Power:" if flag == "-c" else "Battery Power:") +
                         "".join(f"\n {k} {v}" for k, v in values.items())
                         for flag, values in self.settings.items())

    def write(self, *args):
        self.writes.append(args)
        if args[0] == self.failure:
            raise power.PowerError("Permission denied")
        if args[0] == "repeat":
            if args[1] == "cancel":
                self.sched = ""
                return
            self.sched = "Repeating power events:\n"
            for i in range(1, len(args), 3):
                kind, days, at = args[i:i+3]
                day = {"MTWRF": "weekdays only", "MTWRFSU": "every day", "SU": "weekends only"}[days]
                h = int(at[:2])
                self.sched += f"  {kind} at {h % 12}:{at[3:5]}{'PM' if h >= 12 else 'AM'} {day}\n"
            return
        for key, value in zip(args[1::2], args[2::2]):
            self.settings[args[0]][key] = int(value)

    def cli(self, line):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            power.main(line.split())
        return out.getvalue()

    def test_scoped_change_noop_and_undo(self):
        self.cli("set display-sleep 2h --ac")
        self.assertEqual(self.writes, [("-c", "displaysleep", "120")])
        self.assertIn("UNCHANGED", self.cli("set display-sleep 120m --ac"))
        self.cli("undo")
        self.assertEqual(self.settings["-c"]["displaysleep"], 10)
        self.assertEqual(self.settings["-b"]["displaysleep"], 5)
        with self.assertRaises(power.PowerError):
            self.cli("undo")

    def test_drift(self):
        self.cli("set low-power on --battery")
        self.settings["-b"]["sleep"] = 20
        with self.assertRaisesRegex(power.PowerError, "State changed"):
            self.cli("undo")
        self.assertEqual(len(self.writes), 1)

    def test_profiles(self):
        self.cli("profile save desk")
        with self.assertRaises(power.PowerError):
            self.cli("profile save desk")
        self.settings["-c"]["sleep"] = 30
        self.settings["-b"]["lowpowermode"] = 1
        self.cli("profile restore desk")
        self.assertEqual(self.writes, [("-c", "sleep", "1"), ("-b", "lowpowermode", "0")])
        self.cli("undo")
        self.assertEqual(self.settings["-b"]["lowpowermode"], 1)
        self.assertEqual(self.settings["-c"]["sleep"], 30)

    def test_second_write_fails(self):
        self.cli("profile save desk")
        self.settings["-b"]["sleep"] = 6
        self.settings["-c"]["sleep"] = 8
        self.failure = "-b"
        with self.assertRaisesRegex(power.PowerError, "ROLLED_BACK"):
            self.cli("profile restore desk")
        self.assertEqual(self.settings["-c"]["sleep"], 8)
        self.assertEqual(self.settings["-b"]["sleep"], 6)
        self.assertFalse((power.ROOT / "undo.json").exists())

    def test_denied(self):
        self.failure = "-b"
        with self.assertRaisesRegex(power.PowerError, "Permission denied"):
            self.cli("set low-power on --battery")

    def test_schedule_preserve_and_undo(self):
        self.sched = "Repeating power events:\n sleep at 10:30PM every day\nScheduled power events:\n [0] wake at ..."
        self.cli("schedule wake 08:00 --weekdays")
        self.assertEqual(self.writes[0], ("repeat", "wake", "MTWRF", "08:00:00", "sleep", "MTWRFSU", "22:30:00"))
        with self.assertRaises(power.PowerError):
            self.cli("schedule wake 09:00 --daily")
        self.cli("undo")
        self.assertEqual(self.writes[-1], ("repeat", "sleep", "MTWRFSU", "22:30:00"))

    def test_midnight_and_noon(self):
        self.cli("schedule wake 00:01 --weekends")
        self.cli("schedule wake 12:01 --daily --replace")
        self.cli("undo")
        self.assertEqual(self.writes[-1], ("repeat", "wake", "SU", "00:01:00"))

    def test_undo_empty_schedule(self):
        self.cli("schedule wake 08:00 --weekdays")
        self.cli("undo")
        self.assertEqual(self.writes[-1], ("repeat", "cancel"))

    def test_unknown_schedule(self):
        self.sched = "Repeating power events:\n wake at 9:00AM Some days"
        with self.assertRaises(power.PowerError):
            self.cli("schedule wake 08:00 --weekdays --replace")
        self.assertEqual(self.writes, [])

    def test_bad_arguments(self):
        for command in ["set display-sleep 0m --battery", "set display-sleep 59s --ac",
                        "set low-power never --battery", "set low-power on --ac --battery",
                        "set system-sleep 3h", "schedule wake 26:00 --weekdays",
                        "schedule wake 08:00", "awake --duration 0h", "profile save ../bad",
                        "sleep now --dry", "set hibernatemode on --battery"]:
            with self.subTest(command=command), self.assertRaises((power.PowerError, SystemExit)):
                self.cli(command)
        self.assertEqual(self.writes, [])
        self.assertEqual(self.sleep, [])

    def test_preview_and_sleep(self):
        for cmd in ["set display-sleep never --ac", "awake --duration 2h",
                    "awake --display --duration 30m", "sleep now", "schedule wake 08:00 --weekdays"]:
            self.assertIn("PREVIEW", self.cli(cmd + " --dry-run"))
        self.assertEqual(self.writes, [])
        self.assertEqual(self.sleep, [])
        self.cli("sleep now")
        self.assertEqual(self.sleep, [(power.PM, "sleepnow")])

    def test_desktop(self):
        del self.settings["-b"]
        with self.assertRaises(power.PowerError):
            self.cli("set low-power on --battery")
        self.assertEqual(self.writes, [])

    def test_untrusted_profile(self):
        self.cli("profile save desk")
        power.save(power.ROOT / "profile-desk.json", {"ac": {"hibernatefile": 1}})
        with self.assertRaises(power.PowerError):
            self.cli("profile restore desk")
        self.assertEqual(self.writes, [])


if __name__ == "__main__":
    unittest.main()

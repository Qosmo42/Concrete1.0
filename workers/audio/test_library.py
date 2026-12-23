import json
import tempfile
import unittest
from pathlib import Path

from library import build_one, lyrics, render_revision


class LibraryTests(unittest.TestCase):
    def test_missing_input_or_wrong_artist_cannot_be_reported_as_a_cover(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            song = {"rank": 1, "title": "Same", "artist": "Another artist"}
            self.assertEqual(build_one(root, song)["status"], "missing")
            pack = root / "inputs/001"
            pack.mkdir(parents=True)
            (pack / "score.json").write_text(json.dumps({**song, "artist": "Wrong"}))
            self.assertEqual(build_one(root, song)["missing"], ["backing.wav"])
            (pack / "backing.wav").write_bytes(b"unused")
            with self.assertRaisesRegex(ValueError, "artist"):
                build_one(root, song)

    def test_reservation_and_pilot_gate_precede_pack_access(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for rank, title, status in [
                (2, "Bad Romance", "reserved"),
                (6, "Other", "held"),
                (3, "Bad Romance", "reserved"),
                (5, "Work", "unavailable"),
            ]:
                row = build_one(root, {"rank": rank, "title": title, "artist": "Test"})
                self.assertEqual(row["status"], status)
            self.assertEqual(list(root.iterdir()), [])

    def test_expansion_requires_two_verified_pilots_not_the_fixture(self):
        from library import pilots_approved

        rows = [
            {"rank": rank, "status": "ready", "review": "verified"} for rank in [1, 3]
        ]
        self.assertFalse(pilots_approved(rows))
        rows.append({"rank": 4, "status": "ready", "review": "needs_listen"})
        self.assertFalse(pilots_approved(rows))
        rows[2]["review"] = "verified"
        self.assertTrue(pilots_approved(rows))
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            row = build_one(
                root, {"rank": 6, "title": "Test", "artist": "Test"}, expanded=True
            )
            self.assertEqual(row["review"], "missing_midi")
            self.assertEqual(
                build_one(root, {"rank": 2, "title": "Bad Romance"}, expanded=True)[
                    "status"
                ],
                "reserved",
            )

    def test_review_and_unsuitable_are_distinct_from_unavailable(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            song = {"rank": 5, "title": "Work", "artist": "Test"}
            midi = root / "midi"
            midi.mkdir()
            (midi / "005.mid").write_bytes(b"changed input")
            self.assertEqual(build_one(root, song)["status"], "needs_review")
            (midi / "005.json").write_text(json.dumps({**song, "sha256": "stale"}))
            result = build_one(root, song)
            self.assertEqual(result["status"], "unsuitable")
            self.assertIn("MIDI changed", result["reason"])
            self.assertFalse((root / "arrangements").exists())

    def test_midi_status_identifies_missing_source(self):
        with tempfile.TemporaryDirectory() as folder:
            row = build_one(
                Path(folder), {"rank": 5, "title": "Work", "artist": "Test"}
            )
            self.assertEqual(row["review"], "missing_midi")

    def test_manifest_change_gets_a_new_review_even_for_identical_audio(self):
        with tempfile.TemporaryDirectory() as folder:
            pack = Path(folder)
            for name in ("score.json", "backing.wav", "manifest.json"):
                (pack / name).write_bytes(b"original")
            before = render_revision(pack, ())
            (pack / "manifest.json").write_bytes(b"updated source metadata")
            self.assertNotEqual(before, render_revision(pack, ()))

    def test_synced_japanese_lines_use_the_absolute_singing_clock(self):
        lines = [
            {"ja": "ハイ", "notes": [{"start_frame": 375}]},
            {"ja": "オイ", "notes": [{"start_frame": 5682}]},
        ]
        self.assertEqual(lyrics(lines), "[00:04.00]ハイ\n[01:00.61]オイ\n")

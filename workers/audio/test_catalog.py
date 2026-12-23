import unittest
from catalog import songs, score
from chorus import build_notes, change_line
from director import fitted


class CatalogTests(unittest.TestCase):
    def test_recognisable_choruses_fit_on_the_singing_clock(self):
        self.assertEqual(
            {s["title"] for s in songs.values()},
            {
                "Jingle Bells",
                "Ode to Joy",
                "Frère Jacques",
                "Twinkle, Twinkle, Little Star",
            },
        )
        for song in songs.values():
            data, frames = score(song)
            self.assertTrue(20 <= frames / 93.75 <= 45)
            build_notes(
                [note for line in data["lines"] for note in line["notes"]], frames
            )
            for line in data["lines"]:
                self.assertTrue(line["source"])
                self.assertEqual(fitted(line["notes"], line["ja"]), line["notes"])
            change_line(
                data["lines"][data["edit"]]["notes"], data["alternative"]["reading"]
            )

import os
import sqlite3
import tempfile
import unittest
from datetime import date

import tests.conftest_helpers  # noqa: F401
from flames_bot import hearts as H
from flames_bot.db import Database, streak
from flames_bot.ratelimit import RateLimiter
from flames_bot.strings import EN, QUOTES, TA, t


class HeartCycle(unittest.TestCase):
    def test_exact_requested_order(self):
        self.assertEqual("".join(H.EMOJIS), "❤️🧡💛💚💙💜🩷🤍🤎🩵")

    def test_loop_is_seamless_and_smooth(self):
        self.assertEqual(H.color_at(0), H.color_at(H.N))                 # frame N == frame 0
        for i in range(H.N):
            self.assertEqual(H.color_at(i), H.RGB[i])                      # lands exactly on each colour
        prev = H.color_at(0)
        for k in range(1, 601):                                            # no jumps between 600 sub-steps
            cur = H.color_at(k * H.N / 600)
            self.assertLess(max(abs(a - b) for a, b in zip(cur, prev)), 24)
            prev = cur

    def test_bar(self):
        self.assertEqual(H.bar(0, 4), "▱▱▱▱")
        self.assertEqual(H.bar(1, 4), "▰▰▰▰")
        self.assertEqual(H.bar(2, 4), "▰▰▰▰")


class Limiter(unittest.TestCase):
    def test_burst_then_mute_then_recover(self):
        rl = RateLimiter(burst=5, window=10, mute=30, min_gap=0)
        for i in range(5):
            self.assertTrue(rl.check(1, now=100 + i)[0])
        ok, muted = rl.check(1, now=106)
        self.assertEqual((ok, muted), (False, 30))
        self.assertEqual(rl.check(1, now=120)[0], False)
        self.assertTrue(rl.check(1, now=140)[0])
        self.assertTrue(rl.check(2, now=106)[0])      # other users unaffected

    def test_min_gap_drops_double_taps(self):
        rl = RateLimiter(min_gap=0.5)
        self.assertTrue(rl.check(1, now=10.0)[0])
        self.assertEqual(rl.check(1, now=10.2), (False, 0))
        self.assertTrue(rl.check(1, now=10.7)[0])

    def test_game_cooldown(self):
        rl = RateLimiter(game_gap=6)
        self.assertEqual(rl.game_wait(1, now=0), 0)
        rl.mark_game(1, now=0)
        self.assertEqual(rl.game_wait(1, now=2), 5)
        self.assertEqual(rl.game_wait(1, now=7), 0)


class Storage(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = Database(os.path.join(self.tmp.name, "x", "t.db"))

    def tearDown(self):
        self.db.close()
        self.tmp.cleanup()

    def test_users_and_games(self):
        self.assertEqual(self.db.ensure_user(1, "ta"), "ta")
        self.assertEqual(self.db.ensure_user(1, "en"), "ta")      # first value wins
        self.db.set_lang(1, "en")
        self.assertEqual(self.db.ensure_user(1), "en")
        for i, (l, p) in enumerate([("L", 90), ("E", 10), ("L", 95)]):
            self.db.add_game(1, f"a{i}", f"b{i}", l, p)
        self.db.add_game(2, "x", "y", "F", 70)
        self.assertEqual([r[0] for r in self.db.recent(1, 2)], ["a2", "a1"])
        st = self.db.stats(1)
        self.assertEqual((st["games"], st["best"], st["dist"]["L"]), (3, ("a2", "b2", 95), 2))
        self.assertEqual(self.db.total_games(), 4)

    def test_daily_one_attempt_per_day_and_streak(self):
        self.assertTrue(self.db.daily_set(1, "2026-12-19", "L", "L", True))
        self.assertFalse(self.db.daily_set(1, "2026-12-19", "F", "L", False))
        self.assertEqual(self.db.daily_get(1, "2026-12-19"), ("L", "L", 1))
        days = {"2026-12-18", "2026-12-19", "2026-12-20", "2026-12-10"}
        self.assertEqual(streak(days, date(2026, 12, 20)), 3)
        self.assertEqual(streak({"2026-12-19"}, date(2026, 12, 20)), 1)   # yesterday still counts
        self.assertEqual(streak({"2026-12-10"}, date(2026, 12, 20)), 0)

    def test_delete_my_data_and_media_cache(self):
        self.db.add_game(1, "a", "b", "L", 90)
        self.db.daily_set(1, "2026-12-20", "L", "L", True)
        self.db.delete_user_data(1)
        self.assertEqual(self.db.stats(1)["games"], 0)
        self.db.media_set("k", "f1"); self.db.media_set("k", "f2")
        self.assertEqual(self.db.media_get("k"), "f2")
        self.db.media_del("k")
        self.assertIsNone(self.db.media_get("k"))


class Strings(unittest.TestCase):
    def test_languages_in_sync(self):
        import re
        self.assertEqual(set(EN), set(TA))
        for k in EN:
            self.assertEqual(sorted(re.findall(r"{(\w+)}", EN[k])), sorted(re.findall(r"{(\w+)}", TA[k])), k)
        self.assertEqual(len(QUOTES["en"]), len(QUOTES["ta"]))

    def test_required_english_texts(self):
        self.assertIn("FLAMES love calculator", EN["welcome"])
        self.assertIn("{name}", EN["welcome"])
        self.assertIn("Click on the help button for more info", EN["welcome"])
        for k, v in {"btn_play": "Play FLAMES", "btn_help": "Help", "btn_group": "Add me to your group",
                     "btn_again": "Try Again", "btn_share": "Share Result", "btn_home": "Home"}.items():
            self.assertEqual(EN[k], v)           # plain text, shown as is
        self.assertIn("Enter the First Person Name", EN["ask_first"])
        self.assertIn("Enter the Second Person Name", EN["ask_second"])
        self.assertEqual(EN["load_title"], "Analyzing your names")
        self.assertEqual([EN[f"stage_{i}"] for i in range(1, 5)],
                         ["Reading names", "Matching letters", "Counting FLAMES", "Preparing your result card"])
        self.assertEqual(EN["load_done"], "Your result is ready!")

    def test_captions_fit_telegrams_limit(self):
        import re
        for T in (EN, TA):
            for k, v in T.items():
                self.assertLess(len(re.sub(r"<[^>]+>", "", v)), 900, k)

    def test_fallback_formatting(self):
        self.assertEqual(t("xx", "cooldown", s=3), t("en", "cooldown", s=3))



class PlainText(unittest.TestCase):
    def test_texts_and_buttons_are_plain_but_the_small_caps_helpers_still_work(self):
        from flames_bot.strings import smallcaps, smallcaps_markup, t
        self.assertEqual(smallcaps("Play FLAMES 1"), "ᴘʟᴀʏ ꜰʟᴀᴍᴇꜱ 1")
        self.assertEqual(smallcaps_markup("<b>Hi {name}</b> &lt;3"), "<b>ʜɪ {name}</b> &lt;3")
        self.assertEqual(t("en", "btn_home"), "Home")                       # buttons are normal case now
        self.assertEqual(t("ta", "btn_home"), "முகப்பு")
        self.assertIn("<b>Kalvan</b>", t("en", "welcome", name="Kalvan"))   # typed names stay as typed

"""End-to-end conversation tests against a fake Telegram bot (no network)."""
import asyncio
import os
import tempfile
import unittest
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock

import tests.conftest_helpers  # noqa: F401
from telegram import InputMediaPhoto
from telegram.constants import ChatType

from flames_bot import cards, handlers
from flames_bot.config import Config
from flames_bot.db import AsyncDB, Database
from flames_bot.ratelimit import RateLimiter
from flames_bot.screens import Screens
from flames_bot.strings import t

CARD = (b"fake-card-bytes", "flames.jpg")


class FakeBot:
    username = "FlamesLoveBot"

    def __init__(self):
        self.sent, self.ui, self.n = [], [], 100

    def _msg(self, cap=None):
        self.n += 1
        return NS(message_id=self.n, photo=[NS(file_id=f"fid{self.n}")], animation=None, video=None, document=None, caption=cap)

    async def send_photo(self, chat_id, photo=None, caption=None, reply_markup=None, **k):
        self.sent.append(dict(kind="photo", caption=caption, markup=reply_markup, photo=photo))
        self.ui.append(dict(caption=caption, markup=reply_markup))
        return self._msg(caption)

    async def send_message(self, chat_id, text, reply_markup=None, **k):
        self.sent.append(dict(kind="text", caption=text, markup=reply_markup))
        return self._msg(text)

    async def edit_message_media(self, chat_id, message_id, media, reply_markup=None, **k):
        assert isinstance(media, InputMediaPhoto)
        self.ui.append(dict(caption=media.caption, markup=reply_markup, media=media))
        return NS(message_id=message_id, photo=[NS(file_id=f"fid{message_id}")], animation=None, video=None, document=None)

    async def edit_message_caption(self, chat_id, message_id, caption=None, reply_markup=None, **k):
        self.ui.append(dict(caption=caption, markup=reply_markup))
        return NS(message_id=message_id, photo=[NS(file_id="x")])


def labels(markup):
    return [b.text for row in markup.inline_keyboard for b in row] if markup else []


class Flow(unittest.TestCase):

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = Database(os.path.join(self.tmp.name, "t.db"))
        self.adb = AsyncDB(self.db)
        self.bot = FakeBot()
        cfg = Config("tok", ":memory:", loading_step=0)
        deps = handlers.Deps(cfg, self.adb, Screens(self.adb), RateLimiter(min_gap=0, game_gap=0), asyncio.Semaphore(2))
        self.bot_data = {"deps": deps}
        self.user_data = {}
        self._orig = cards.render_card
        cards.render_card = lambda *a, **k: CARD

    def tearDown(self):
        cards.render_card = self._orig
        self.db.close(); self.tmp.cleanup()

    # -- helpers
    def ctx(self):
        return NS(bot=self.bot, user_data=self.user_data, application=NS(bot_data=self.bot_data))

    def user(self, uid=7, lang="en"):
        return NS(id=uid, language_code=lang, first_name="U")

    def chat(self, uid=7, type_=ChatType.PRIVATE):
        return NS(id=uid, type=type_)

    def run_(self, coro):
        return asyncio.run(coro)

    def press(self, data, mid=101, uid=7):
        q = NS(data=data, message=NS(chat_id=uid, message_id=mid), from_user=self.user(uid), answer=AsyncMock())
        upd = NS(effective_user=self.user(uid), effective_chat=self.chat(uid), callback_query=q, effective_message=None)
        self.run_(handlers.on_button(upd, self.ctx()))
        return q

    def say(self, text, uid=7):
        msg = NS(text=text, delete=AsyncMock(), reply_text=AsyncMock())
        upd = NS(effective_user=self.user(uid), effective_chat=self.chat(uid), callback_query=None, effective_message=msg)
        self.run_(handlers.on_text(upd, self.ctx()))
        return msg

    def start(self, type_=ChatType.PRIVATE):
        msg = NS(reply_text=AsyncMock(), delete=AsyncMock())
        upd = NS(effective_user=self.user(), effective_chat=self.chat(type_=type_), callback_query=None, effective_message=msg)
        self.run_(handlers.start(upd, self.ctx()))
        return msg

    def last(self):
        return self.bot.ui[-1]

    # -- tests
    def test_start_screen(self):
        self.start()
        s = self.bot.sent[0]
        self.assertEqual(s["kind"], "photo")                           # an image card with caption + buttons, not plain text
        self.assertIn("Hey", s["caption"])
        self.assertIn("FLAMES love calculator", s["caption"])
        self.assertIn("Click on the help button", s["caption"])
        got = labels(s["markup"])
        self.assertEqual(got[-2:], [t("en", "btn_play"), t("en", "btn_help")])   # Play (blue) + Help, plain-case labels
        self.assertEqual(t("en", "btn_play"), "Play FLAMES")
        self.assertLessEqual(len(got), 3)                                # (+ "Add me to your group" when the bot has a username)

    def test_full_game_english(self):
        self.start()
        self.press("go:play")
        self.assertIn("Enter the First Person Name", self.last()["caption"])
        self.assertIn("Cancel", labels(self.last()["markup"]))
        m = self.say("Surya")
        m.delete.assert_awaited()                                        # user's message is tidied away
        self.assertIn("Enter the Second Person Name", self.last()["caption"])
        self.assertIn("SURYA", self.last()["caption"])
        self.say("Priya")
        final = self.bot.ui[-1]
        cap = final["caption"]
        for want in ("FLAMES RESULT", "SURYA", "PRIYA", "ENEMIES", "Compatibility"):
            self.assertIn(want, cap)
        self.assertEqual(final["media"].media.input_file_content, CARD[0])     # the generated result card is what is shown
        self.assertEqual(labels(final["markup"]), ["Try Again", "Share Result", "Home"])
        share = final["markup"].inline_keyboard[0][1].url
        self.assertTrue(share.startswith("https://t.me/share/url?url=https%3A%2F%2Ft.me%2FFlamesLoveBot&text="))
        self.assertEqual(self.db.recent(7)[0][:3], ("SURYA", "PRIYA", "E"))
        # the loading screen ran: progress bar climbing to 100%, 4-stage checklist, one progress image per step
        loading = " ".join(e["caption"] for e in self.bot.ui)
        for text in ("Analyzing your names", "Reading names", "Matching letters", "Counting FLAMES",
                     "Preparing your result card", "13%", "50%", "100%", "Your result is ready!"):
            self.assertIn(text, loading)
        self.assertIn("▰▰▱▱▱▱▱▱▱▱▱▱", loading)                           # the bar fills up step by step

    def test_invalid_input_is_rejected_and_state_kept(self):
        self.start(); self.press("go:play")
        for bad, needle in [("!!!", "letters"), ("😀", "letters"), ("", "empty"), ("x" * 70, "too long"), ("A" * 30, "too long")]:
            self.say(bad)
            self.assertIn(needle, self.last()["caption"].lower(), bad)
            self.assertEqual(self.user_data["state"], "name1")
        self.say("s@urya 99")                                           # special characters are stripped, not fatal
        self.assertEqual(self.user_data["n1"], "SURYA")
        self.assertIn("Special characters were removed", self.last()["caption"])

    def test_cancel_reset_home(self):
        self.start(); self.press("go:play"); self.say("Anu")
        self.press("go:cancel")
        self.assertNotIn("state", self.user_data)
        self.assertIn("FLAMES love calculator", self.last()["caption"])
        self.press("go:play"); q = self.press("go:reset")   # reset is no longer on the menu but the handler still works
        q.answer.assert_awaited()
        self.assertIn("All reset", self.last()["caption"])

    def test_text_outside_a_game_just_shows_the_menu(self):
        self.start()
        self.say("hello")
        self.assertIn("Tap", self.bot.sent[-1]["caption"])
        self.assertIn("Play FLAMES", labels(self.bot.sent[-1]["markup"]))

    def test_tamil_language_switch(self):
        self.start()
        self.press("go:lang")
        self.assertIn("🇮🇳 தமிழ்", labels(self.last()["markup"]))
        self.press("lang:ta")
        self.assertIn("காதல் கால்குலேட்டர்", self.last()["caption"])
        self.assertEqual(self.db.ensure_user(7), "ta")                    # remembered
        self.press("go:play")
        self.assertIn("முதல் நபரின் பெயரை", self.last()["caption"])
        self.say("பிரியா"); self.say("சூர்யா")
        self.assertIn("உறவு", self.bot.ui[-1]["caption"])

    def test_random_couple_and_stats_recent_delete(self):
        self.start()
        self.press("go:random")
        self.assertEqual(self.db.stats(7)["games"], 1)
        self.press("go:stats")
        self.assertIn("Games played: <b>1</b>", self.last()["caption"])
        self.press("go:recent")
        self.assertIn("Recent", self.last()["caption"])
        q = self.press("del:yes")
        q.answer.assert_awaited()
        self.assertEqual(self.db.stats(7)["games"], 0)

    def test_daily_challenge_is_once_per_day(self):
        self.start()
        self.press("go:daily")
        self.assertIn("Daily FLAMES Challenge", self.last()["caption"])
        self.assertEqual(len([l for l in labels(self.last()["markup"]) if l[0] in "FLAMES" and len(l) > 2]), 6)
        self.press("guess:F")
        cap = self.bot.ui[-1]["caption"]
        self.assertTrue(any(w in cap for w in ("Correct", "Not this time")))
        self.assertEqual(self.db.stats(7)["streak"], 1)
        self.press("go:daily")
        self.assertIn("already played", self.last()["caption"])
        self.press("guess:L")                                             # a second attempt is refused
        self.assertEqual(len(self.db.recent(7, 10)), 1)

    def test_how_about_and_back_navigation(self):
        self.start()
        self.press("go:how")
        self.assertIn("How to Play FLAMES", self.last()["caption"])
        self.assertIn("Back", labels(self.last()["markup"]))
        self.assertIn("Random Couple", labels(self.last()["markup"]))
        self.press("go:about")
        self.assertIn("Games played so far", self.last()["caption"])
        self.press("go:home")
        self.assertIn("FLAMES love calculator", self.last()["caption"])

    # -- groups: same image card + buttons, names are sent as replies, every member has an own session
    GID = -1001

    def gupd(self, uid=7, text=None, reply_to=None, data=None, mid=101, args=None):
        chat = NS(id=self.GID, type=ChatType.SUPERGROUP)
        q = NS(data=data, message=NS(chat_id=self.GID, message_id=mid), from_user=self.user(uid), answer=AsyncMock()) if data else None
        msg = NS(text=text, delete=AsyncMock(), reply_text=AsyncMock(),
                 reply_to_message=NS(message_id=reply_to) if reply_to else None)
        upd = NS(effective_user=self.user(uid), effective_chat=chat, callback_query=q, effective_message=msg)
        ctx = NS(bot=self.bot, user_data=self.user_data, application=NS(bot_data=self.bot_data), args=args or [])
        return upd, ctx, q, msg

    def test_group_start_shows_the_same_card_and_buttons(self):
        upd, ctx, _, msg = self.gupd()
        self.run_(handlers.start(upd, ctx))
        s = self.bot.sent[0]
        self.assertEqual(s["kind"], "photo")
        self.assertIn("FLAMES love calculator", s["caption"])
        self.assertEqual(labels(s["markup"]), ["Play FLAMES", "Help"])          # no "Add me to your group" inside a group
        msg.reply_text.assert_not_awaited()

    def test_group_game_with_replies_counts_for_the_player_not_the_chat(self):
        upd, ctx, *_ = self.gupd(); self.run_(handlers.start(upd, ctx))
        upd, ctx, q, _ = self.gupd(data="go:play", mid=101); self.run_(handlers.on_button(upd, ctx))
        self.assertIn("Reply to this message", self.last()["caption"])
        upd, ctx, _, m = self.gupd(text="Surya", reply_to=101); self.run_(handlers.on_text(upd, ctx))
        m.delete.assert_awaited()
        self.assertIn("Enter the Second Person Name", self.last()["caption"])
        upd, ctx, _, _ = self.gupd(text="Priya", reply_to=101); self.run_(handlers.on_text(upd, ctx))
        final = self.bot.ui[-1]
        self.assertIn("FLAMES RESULT", final["caption"])
        self.assertEqual(final["media"].media.input_file_content, CARD[0])
        self.assertEqual(self.db.recent(7)[0][:3], ("SURYA", "PRIYA", "E"))     # saved for user 7, not for the group id
        self.assertEqual(self.db.stats(self.GID)["games"], 0)

    def test_normal_group_chat_is_ignored(self):
        upd, ctx, *_ = self.gupd(); self.run_(handlers.start(upd, ctx))
        upd, ctx, q, _ = self.gupd(data="go:play"); self.run_(handlers.on_button(upd, ctx))
        n = len(self.bot.ui)
        for kw in (dict(text="hello everyone"), dict(text="Surya", reply_to=555)):     # not a reply to the bot screen
            upd, ctx, _, m = self.gupd(**kw); self.run_(handlers.on_text(upd, ctx))
            m.delete.assert_not_awaited()
        self.assertEqual(len(self.bot.ui), n)

    def test_only_the_owner_can_press_a_group_menu(self):
        upd, ctx, *_ = self.gupd(uid=7); self.run_(handlers.start(upd, ctx))
        other = {}
        mine, self.user_data = self.user_data, other
        upd, ctx, q, _ = self.gupd(uid=8, data="go:play", mid=101); self.run_(handlers.on_button(upd, ctx))
        self.assertIn("belongs to the person who opened it", str(q.answer.await_args))
        self.assertNotIn("state", other.get("_sessions", {}).get(self.GID, {}))
        self.assertIn("FLAMES love calculator", self.last()["caption"])           # menu untouched
        self.user_data = mine

    def test_flames_command_in_a_group(self):
        for args, want in ((["Surya", "+", "Priya"], ("SURYA", "PRIYA")), (["Anu", "&", "Raj"], ("ANU", "RAJ")), (["Kavi", "Mani"], ("KAVI", "MANI"))):
            upd, ctx, *_ = self.gupd(args=args); self.run_(handlers.flames_cmd(upd, ctx))
            self.assertEqual(self.db.recent(7)[0][:2], want)
        upd, ctx, *_ = self.gupd(args=[]); self.run_(handlers.flames_cmd(upd, ctx))   # no names: guided flow
        self.assertIn("Reply to this message", self.last()["caption"])
        self.assertEqual(len(self.db.recent(7, 10)), 3)

    def test_private_and_group_sessions_do_not_mix(self):
        self.start(); self.press("go:play")
        upd, ctx, *_ = self.gupd(); self.run_(handlers.start(upd, ctx))
        self.assertEqual(self.user_data["state"], "name1")                         # the private game is still waiting
        self.assertNotIn("state", self.user_data["_sessions"][self.GID])

    def test_spam_is_throttled(self):
        deps = self.bot_data["deps"]
        deps.limiter = RateLimiter(burst=4, window=10, mute=30, min_gap=0, game_gap=0)
        self.start()
        answers = [self.press("go:how") for _ in range(8)]
        self.assertTrue(any("Too many requests" in str(c.args) for q in answers for c in q.answer.await_args_list))

    def test_game_cooldown(self):
        deps = self.bot_data["deps"]
        deps.limiter = RateLimiter(min_gap=0, game_gap=60)
        self.start()
        self.press("go:random")
        self.press("go:random")
        self.assertIn("Please wait", self.last()["caption"])
        self.assertEqual(self.db.stats(7)["games"], 1)

    def test_sessions_are_independent_per_user(self):
        self.start()
        self.press("go:play")
        other = {}
        saved, self.user_data = self.user_data, other
        self.press("go:home", uid=8)
        self.assertNotIn("state", other)
        self.assertEqual(saved["state"], "name1")


if __name__ == "__main__":
    unittest.main()

# -*- coding: utf-8 -*-
import io
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

import renpy_translator as rt

# так выглядят шаблоны, которые создаёт команда translate движка Ren'Py
TEMPLATE = r'''# TODO: Translation updated at 2026-12-20

# game/script.rpy:10
translate russian start_11111111:

    # e "He said \"hi\" to me.\nThen left."
    e "He said \"hi\" to me.\nThen left."

# game/script.rpy:11
translate russian start_22222222:

    # e @ happy "{color=#f00}Danger{/color} ahead, [name]!" with dissolve
    e @ happy "{color=#f00}Danger{/color} ahead, [name]!" with dissolve

# game/script.rpy:12
translate russian start_33333333:

    # voice "audio/a.ogg"
    # "Old Man" "こんにちは"
    voice "audio/a.ogg"
    "Old Man" "こんにちは"

# game/script.rpy:13
translate russian start_44444444:

    # e "Already done."
    e "Уже готово."

translate russian strings:

    # game/screens.rpy:5
    old "Start"
    new "Start"

    # game/screens.rpy:6
    old "Quit"
    new "Выйти"
'''


class Fake:
    tag = title = "fake"
    workers, max_lines, max_chars = 1, 5, 1000

    def __init__(self, change=lambda t: t):
        self.change = change

    def __call__(self, texts, attempt):
        return ["РУ " + self.change(t) for t in texts]


def project(translator, **kw):
    root = Path(tempfile.mkdtemp())
    tl = root / "game" / "tl" / "russian"
    tl.mkdir(parents=True)
    (root / "game" / "script.rpy").write_text("label start:\n", encoding="utf-8")
    (tl / "script.rpy").write_text(TEMPLATE, encoding="utf-8")
    result = rt.translate_project(root, "russian", translator, {}, {},
                                  root / "cache.json", log=lambda m: None, **kw)
    return root, result, (tl / "script.rpy").read_text(encoding="utf-8")


class Tests(unittest.TestCase):
    def test_fills_only_untranslated_lines(self):
        root, result, out = project(Fake())
        self.assertEqual(result, (4, 0))
        self.assertIn(r'    e "РУ He said \"hi\" to me.\nThen left."', out)
        self.assertIn('    e @ happy "РУ {color=#f00}Danger{/color} ahead, [name]!" with dissolve', out)
        self.assertIn('    "Old Man" "РУ こんにちは"', out)
        self.assertIn('    voice "audio/a.ogg"', out)
        self.assertIn('    e "Уже готово."', out)
        self.assertIn('old "Start"\n    new "РУ Start"', out)
        self.assertIn('new "Выйти"', out)
        self.assertIn('    # e @ happy "{color=#f00}', out)
        self.assertEqual((root / "game" / "script.rpy").read_text(encoding="utf-8"), "label start:\n")
        self.assertEqual(rt.find_untranslated(out.splitlines(True), "russian"), [])

    def test_lost_marker_falls_back_to_pieces(self):
        # модель выбрасывает метки: текст переводится по кускам, разметка остаётся из оригинала
        root, (done, failed), out = project(Fake(lambda t: t.replace("⟦0⟧", "")))
        self.assertEqual((done, failed), (4, 0))
        line = next(l for l in out.splitlines() if l.startswith("    e @ happy"))
        self.assertIn("{color=#f00}", line)
        self.assertIn("{/color}", line)
        self.assertIn("[name]", line)

    def test_missing_piece_does_not_stop_the_translator(self):
        parts, todo = rt.split_pieces("⟦0⟧Blood⟦1⟧. On his shirt")
        self.assertIsNone(rt.join_pieces(parts, todo, ["Кровь", None]))
        self.assertIsNone(rt.unmask(None, {}, "Blood"))
        self.assertEqual(rt.join_pieces(parts, todo, ["Кровь", ". На рубашке"]),
                         "⟦0⟧Кровь⟦1⟧. На рубашке")

    def test_setup_keeps_fonts_that_have_the_letters(self):
        game = Path(tempfile.mkdtemp()) / "game"
        tl = game / "tl" / "russian"
        tl.mkdir(parents=True)
        (tl / rt.FONTS_NAME).write_text('{"keep": ["fonts/ok.ttf"]}', encoding="utf-8")
        rt.install_font(game, "russian", "", True)
        self.assertIn('_tr_keep = ["fonts/ok.ttf", "ok.ttf"]', (tl / rt.SETUP_NAME).read_text(encoding="utf-8"))

    def test_dead_translator_is_not_reported_as_success(self):
        def dead(texts, attempt):
            raise OSError("timeout")
        dead.tag = dead.title = "dead"
        dead.workers, dead.max_lines, dead.max_chars = 1, 5, 1000
        pause, rt.ERROR_PAUSE = rt.ERROR_PAUSE, 0
        try:
            with self.assertRaises(rt.Fatal):
                project(dead)
        finally:
            rt.ERROR_PAUSE = pause

    def test_markup_rules(self):
        src = "{b}[a[0]]{/b} 100%% %(n)s [[x]"
        masked, tokens = rt.mask(src, {})
        self.assertEqual(rt.unmask(masked, tokens, src), src)
        # переставленные теги и выдуманные скобки отвергаются
        self.assertIsNone(rt.unmask("⟦2⟧ x ⟦0⟧", ["{b}", "y", "{/b}"], "{b}y{/b}"))
        self.assertIsNone(rt.unmask("привет [name]", [], "hello"))

    def test_glossary(self):
        masked, tokens = rt.mask("Eileen [Eileen]", {"Eileen": "Эйлин"})
        self.assertEqual(rt.unmask(masked, tokens, "Eileen [Eileen]"), "Эйлин [Eileen]")

    def test_escaping_round_trip(self):
        raw = r'a \"b\" \n c \\ d \  e'
        self.assertEqual(rt.unescape(rt.escape(rt.unescape(raw))), rt.unescape(raw))

    def test_long_lines_get_smaller_font(self):
        self.assertEqual(rt.fit_to_box("коротко", 33, 200), "коротко")
        self.assertTrue(rt.fit_to_box("д" * 400, 33, 200).startswith("{size=-"))

    def test_font_setup_and_coverage(self):
        game = Path(tempfile.mkdtemp())
        rt.install_font(game, "russian", "", True)
        setup = (game / "tl" / "russian" / rt.SETUP_NAME).read_text(encoding="utf-8")
        self.assertIn('define config.language = "russian"', setup)
        self.assertIn('_tr_font = "DejaVuSans.ttf"', setup)
        arial = Path("C:/Windows/Fonts/arial.ttf")
        if arial.exists():
            self.assertEqual(rt.font_missing_chars(arial, rt.LANGUAGES["Русский"][2]), "")
            self.assertNotEqual(rt.font_missing_chars(arial, "あ中"), "")

    def test_engine_command(self):
        root = Path(tempfile.mkdtemp())
        (root / "lib" / "py3-windows-x86_64").mkdir(parents=True)
        (root / "lib" / "py3-windows-x86_64" / "python.exe").touch()
        (root / "Game.py").touch()
        cmd = rt.engine_command(root, "russian")
        self.assertEqual(cmd[1:], [str(root / "Game.py"), str(root), "translate", "russian"])


    def test_every_service_can_be_built(self):
        for name, info in rt.SERVICES.items():
            tr = rt.make_translator(name, ["k"], "Русский", "ru", "m")
            self.assertEqual(tr.tag, "%s|%s" % (name, "m" if info["model"] else ""))
            if info["key"]:
                with self.assertRaises(rt.Fatal):
                    rt.make_translator(name, [], "Русский", "ru", "m")

    def test_limits_and_bad_keys(self):
        def http_error(code, headers=None):
            return urllib.error.HTTPError("u", code, "x", headers or {}, io.BytesIO(b""))
        replies = [http_error(401), http_error(429, {"Retry-After": "0"}),
                   {"choices": [{"message": {"content": "ID0: a\nID1: b"}}]}]
        def fake(*a, **k):
            reply = replies.pop(0)
            if isinstance(reply, Exception):
                raise reply
            return reply
        real, rt.http_json = rt.http_json, fake
        try:
            tr = rt.make_translator("groq", ["bad", "good"], "Русский", "ru", "m",
                                    log=lambda m: None)
            self.assertEqual(tr(["x", "y"], 0), ["a", "b"])
            self.assertEqual([k["dead"] for k in tr.keys], [True, False])
            replies.append(http_error(429, {"Retry-After": "86400"}))
            with self.assertRaises(rt.Fatal):
                tr(["x"], 0)
        finally:
            rt.http_json = real


    def test_limited_service_hands_work_to_another(self):
        class Limited(Fake):
            title = "limited"

            def __call__(self, texts, attempt):
                raise rt.Busy(30)

        class Small(Fake):
            title = "small"

            def __call__(self, texts, attempt):
                if len(texts) > 1:
                    raise rt.TooBig()
                return super().__call__(texts, attempt)

        start = rt.time.time()
        root, result, out = project([Limited(), Small()])
        self.assertEqual(result, (4, 0))
        self.assertLess(rt.time.time() - start, 5)

    def test_google_splits_glued_lines_instead_of_one_by_one(self):
        calls = []
        tr = rt.make_translator("google", [], "Русский", "ru")

        def one(text):
            calls.append(text)
            lines = text.split("\n")
            return " ".join(lines) if len(lines) > 4 else text

        tr.one = one
        self.assertEqual(tr([str(i) for i in range(8)], 0), [str(i) for i in range(8)])
        self.assertEqual(len(calls), 3)


    def test_blocked_address_is_reported_at_once(self):
        def blocked(*a, **k):
            body = io.BytesIO(b"Our systems have detected unusual traffic")
            raise urllib.error.HTTPError("u", 429, "x", {}, body)
        real, rt.http_json = rt.http_json, blocked
        try:
            tr = rt.make_translator("google", [], "Русский", "ru")
            with self.assertRaisesRegex(rt.Fatal, "заблокировал"):
                tr(["a"], 0)
        finally:
            rt.http_json = real


    def test_first_and_latest_backups_are_kept(self):
        root = Path(tempfile.mkdtemp())
        tl = root / "tl"
        tl.mkdir()
        (tl / "script.rpy").write_text("new", encoding="utf-8")
        for name in ("tl_backup_1", "tl_backup_russian_2", "tl_backup_german_3",
                     "tl_backup_russian_4_redo",
                     "tl_backup_mine", "backup_4_567"):
            (root / name).mkdir()
        new = rt.make_backup(root, tl, "russian", lambda m: None)
        self.assertEqual(sorted(p.name for p in root.iterdir()),
                         sorted(["tl", new.name, "tl_backup_1", "tl_backup_german_3",
                                 "tl_backup_russian_4_redo", "tl_backup_mine", "backup_4_567"]))
        # ничего не изменилось - новая копия не нужна
        self.assertEqual(rt.make_backup(root, tl, "russian", lambda m: None), new)

    def test_failed_backup_stops_before_changes(self):
        root = Path(tempfile.mkdtemp())
        (root / "tl").mkdir()
        (root / "tl" / "a.rpy").write_text("x", encoding="utf-8")
        with mock.patch.object(rt.shutil, "copytree", side_effect=OSError("диск полон")):
            with self.assertRaises(rt.Fatal):
                rt.make_backup(root, root / "tl", "russian", lambda m: None)
        self.assertEqual([p.name for p in root.iterdir()], ["tl"])

    def test_author_translation_survives_redo_and_later_runs(self):
        root = Path(tempfile.mkdtemp())
        script = root / "game" / "tl" / "russian" / "script.rpy"
        script.parent.mkdir(parents=True)
        original = TEMPLATE + '\ntranslate russian dots_1:\n\n    # e "..."\n    e "..."\n'
        script.write_text(original, encoding="utf-8")

        def engine(*args):              # движок дописывает файлы в tl
            with open(script, "a", encoding="utf-8") as f:
                f.write("# engine\n")

        s = dict(language="Русский", folder=str(root), font="", service="google", boost=False,
                 timeout=10, glossary="", sdk="", autolang=True, people="", shrink=True)
        with mock.patch.object(rt, "generate_templates", engine), \
                mock.patch.object(rt, "build_pool", lambda *a, **k: [Fake()]), \
                mock.patch.object(rt, "data_dir", lambda: root):
            for redo in (False, True, False, False):
                rt.run_job(dict(s, redo=redo), {}, {}, {}, lambda m: None,
                           lambda a, b: None, lambda: False)
        self.assertNotIn("Уже готово", script.read_text(encoding="utf-8"))
        copies = [(p / "script.rpy").read_text(encoding="utf-8")
                  for p in root.glob("tl_backup_*")]
        self.assertIn(original, copies)

    def test_reply_without_marker_is_not_a_translation(self):
        self.assertEqual(rt.parse_reply("I'm sorry, I can't help with that.", 1), [None])
        self.assertEqual(rt.parse_reply("ID0 (Мама (злая), женщина): Привет", 1), ["Привет"])
        self.assertEqual(rt.parse_reply("ID0: (шёпотом): Привет", 1), ["(шёпотом): Привет"])

    def test_edge_spaces_are_kept(self):
        self.assertEqual(rt.peel(" what? {w}"), (" ", "what?", " {w}"))
        self.assertEqual(rt.peel("  "), ("  ", "", ""))
        root = Path(tempfile.mkdtemp())
        path = root / "game" / "tl" / "russian" / "a.rpy"
        path.parent.mkdir(parents=True)
        path.write_text('translate russian a_1:\n\n    # extend " what?"\n    extend " what?"\n',
                        encoding="utf-8")
        rt.translate_project(root, "russian", Fake(), {}, {}, root / "c.json", log=lambda m: None)
        self.assertIn('    extend " РУ what?"', path.read_text(encoding="utf-8"))

    def test_too_big_single_line_fails_instead_of_looping(self):
        calls = []

        class Big(Fake):
            def __call__(self, texts, attempt):
                calls.append(texts)
                raise rt.TooBig()

        start = rt.time.time()
        _, result, _ = project(Big(), cancelled=lambda: rt.time.time() - start > 10)
        self.assertEqual(result, (0, 4))
        self.assertLess(len(calls), 25)


    def test_speaker_and_gender_reach_the_model(self):
        class Model(Fake):
            context = True
            seen = []

            def __call__(self, texts, attempt, who=None):
                self.seen.extend(who)
                return super().__call__(texts, attempt)

        root, result, out = project(Model(), names={"e": "Eileen"},
                                    people=rt.parse_characters("Eileen = ж, Эйлин"))
        self.assertIn("Эйлин, женщина", Model.seen)
        self.assertIn("Old Man", Model.seen)
        self.assertIn("(Эйлин, женщина): x", rt.prompt_for(["x"], "Русский", ["Эйлин, женщина"]))
        self.assertEqual(rt.parse_reply("ID0 (Эйлин): да", 1), ["да"])

    def test_redo_replaces_an_earlier_translation(self):
        root, _, _ = project(Fake())
        result = rt.translate_project(root, "russian", Fake(lambda t: "2 " + t), {}, {},
                                      root / "cache.json", log=lambda m: None, redo=True)
        out = (root / "game/tl/russian/script.rpy").read_text(encoding="utf-8")
        self.assertEqual(result, (6, 0))
        self.assertIn('e "РУ 2 Already done."', out)
        self.assertNotIn("РУ РУ", out)

    def test_genders_are_guessed_only_for_new_characters(self):
        class Model:
            def ask(self, prompt, max_tokens):
                return "Sayori = ж\nрассказчик = м\nчужой = м"

        got = rt.guess_genders(Model(), {"s": "Sayori", "m": "Monika"},
                               {"s": ["a"], "m": ["b"], rt.NARRATOR: ["c"]},
                               {"Monika": ("ж", "")})
        self.assertEqual(got, {"Sayori": "ж", rt.NARRATOR: "м"})


    def test_wrapping_tags_are_not_sent_to_the_model(self):
        self.assertEqual(rt.peel("{i}(Hm?){/i}{w}"), ("{i}", "(Hm?)", "{/i}{w}"))
        self.assertEqual(rt.peel("{i}a{/i} b {i}c{/i}"), ("", "{i}a{/i} b {i}c{/i}", ""))
        self.assertEqual(rt.peel("plain [x]"), ("", "plain [x]", ""))


    def test_more_keys_mean_more_parallel_requests(self):
        def workers(n):
            return rt.make_translator("groq", ["k"] * n, "Русский", "ru", "m").workers
        self.assertEqual((workers(1), workers(2), workers(9)), (2, 4, 6))


    def test_speech_and_image_models_are_never_chosen(self):
        for bad in ("gemini-2.5-flash-preview-tts", "gemini-3-pro-image", "whisper-large-v3",
                    "gemini-live-2.5", "llama-guard-4"):
            self.assertFalse(rt.suitable(bad), bad)
        for good in ("gemini-3.5-flash-lite", "llama-3.3-70b-versatile",
                     "mistral-small-latest", "nvidia/nemotron:free"):
            self.assertTrue(rt.suitable(good), good)
        names = ["gemini-3.5-flash-preview-tts", "gemini-3.5-flash-lite", "gemini-3.8-pro"]
        self.assertEqual(rt.preferred("gemini", names), "gemini-3.5-flash-lite")


    def test_shrinking_never_closes_over_game_tags(self):
        line = "{if=x}" + "д" * 400
        self.assertEqual(rt.fit_to_box(line, 33, 200)[-10:], line[-10:])
        self.assertNotIn("{/size}", rt.fit_to_box(line, 33, 200))
        self.assertTrue(rt.fit_to_box("{i}" + "д" * 400 + "{/i}{w}", 33, 200).endswith("{/size}"))

    def test_game_tags_cannot_be_reordered(self):
        src = "{if=a}one{/if}{else}two{/else}"
        masked, tokens = rt.mask(src, {})
        self.assertEqual(rt.unmask(masked, tokens, src), src)
        self.assertIsNone(rt.unmask("⟦2⟧раз⟦1⟧⟦0⟧два⟦3⟧", tokens, src))


    def test_lone_percent_is_doubled_only_where_the_engine_formats(self):
        self.assertEqual(rt.escape_percent("скидка 50%.", "50 percent off."), "скидка 50%%.")
        self.assertEqual(rt.escape_percent("100%% и %(name)s", "100%% and %(name)s"),
                         "100%% и %(name)s")
        self.assertEqual(rt.escape_percent("Громкость 100%", "Volume 100%"), "Громкость 100%")
        self.assertEqual(rt.escape_percent("Слот %s: 100%", "Slot %s: full"), "Слот %s: 100%%")
        # то, что получилось, старое форматирование должно переварить
        self.assertEqual(rt.escape_percent("на 100% точно", "for sure") % {}, "на 100% точно")


if __name__ == "__main__":
    unittest.main()

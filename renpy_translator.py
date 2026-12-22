# -*- coding: utf-8 -*-
"""Переводчик игр Ren'Py через штатный механизм game/tl/<язык>.

Оригинальные скрипты игры не изменяются: шаблоны переводов создаёт сам
движок игры (команда translate), а программа только заполняет их.
"""
import filecmp
import hashlib
import html
import json
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from collections import deque
from pathlib import Path

# имя в списке: (код для переводчика, папка tl, буквы для проверки шрифта)
LANGUAGES = {
    "Русский": ("ru", "russian", "АБЖЩЫЭЮЯабжщыэюяЁё"),
    "Українська": ("uk", "ukrainian", "ЄІЇҐєіїґАЯая"),
    "Қазақша": ("kk", "kazakh", "ӘҒҚҢӨҰҮҺәғқңөұүһ"),
    "English": ("en", "english", "AZaz"),
    "Deutsch": ("de", "german", "ÄÖÜäöüß"),
    "Français": ("fr", "french", "ÀÇÉÈàçéè"),
    "Español": ("es", "spanish", "ÁÉÍÑÓÚáéíñóú¿¡"),
    "Polski": ("pl", "polish", "ĄĆĘŁŃÓŚŹŻąćęłńóśźż"),
    "Português": ("pt", "portuguese", "ÃÇÉÕãçéõ"),
    "日本語": ("ja", "japanese", "あいうアイウ日本"),
    "中文": ("zh-CN", "schinese", "中文汉语的是"),
}
# DejaVuSans.ttf входит в каждую игру Ren'Py, но без японского и китайского
BUILTIN_FONT = "DejaVuSans.ttf"
NEEDS_OWN_FONT = {"ja", "zh-CN"}

OLLAMA_URL = "http://127.0.0.1:11434"
MAX_ERRORS_IN_ROW = 8
ERROR_PAUSE = 1.0           # секунд на каждую ошибку подряд (до 5)
SETUP_NAME = "zz_translator_setup.rpy"
DUMP_NAME = "zz_translator_dump"
METRICS_NAME = "translator_metrics.json"
FONTS_NAME = "translator_fonts.json"
CHARACTERS_NAME = "translator_characters.json"

# Временный скрипт, который выполняется внутри движка игры (Python 2 и 3).
# Команда translate пропускает скрипты, лежащие только в .rpyc/.rpa,
# а в памяти движка они есть - берём реплики и строки оттуда.
DUMP_SCRIPT = r'''
init 999 python:
    def _translator_dump():
        import io, os, re, json
        # в скриптах Ren'Py имена list/dict/set подменены, нужны настоящие
        try:
            import __builtin__ as base
        except ImportError:
            import builtins as base
        ap = renpy.arguments.ArgumentParser()
        ap.add_argument("language")
        language = ap.parse_args().language
        translator = renpy.game.script.translator
        tl = os.path.join(config.gamedir, config.tl_directory, language)
        if not os.path.isdir(tl):
            os.makedirs(tl)
        text_type = type(u"")
        def uni(s):
            return s if isinstance(s, text_type) else s.decode("utf-8", "replace")
        out = {}
        def target(filename):
            name = os.path.splitext(os.path.basename(uni(filename)))[0] + ".rpy"
            return os.path.join(tl, name)
        seen = set()
        say_type = getattr(renpy.ast, "TranslateSay", ())
        empty_extend = getattr(renpy.translation.generation, "is_empty_extend", None)
        try:                     # старый движок на незнакомую настройку бросает исключение
            ignored = config.translate_ignore_who
        except Exception:
            ignored = []
        for filename in list(translator.file_translates):
            normal = uni(filename).replace("\\", "/")
            if "renpy/common" in normal or "/tl/" in normal:
                continue
            for label, t in translator.file_translates[filename]:
                if (t.identifier, language) in translator.language_translates or t.identifier in seen:
                    continue
                alternate = getattr(t, "alternate", None)
                if alternate and (alternate, language) in translator.language_translates:
                    continue
                if empty_extend and empty_extend(t):
                    continue
                if say_type and isinstance(t, say_type):
                    if t.who and uni(t.who) in ignored:
                        continue
                    block = [t]
                else:
                    block = t.block
                seen.add(t.identifier)
                lines = [u"# %s:%d" % (uni(t.filename), t.linenumber),
                         u"translate %s %s:" % (language, t.identifier.replace(".", "_")), u""]
                lines += [u"    # " + uni(n.get_code()) for n in block]
                lines += [u"    " + uni(n.get_code()) for n in block]
                out.setdefault(target(filename), []).extend(lines + [u""])

        # строки: пункты меню и всё, что обёрнуто в _()
        pattern = re.compile(u"\\b__?\\s*\\(\\s*[uU]?(\"(?:\\\\.|[^\\\\\"])*\"|'(?:\\\\.|[^\\\\'])*')\\s*\\)")
        literal = re.compile(u"^\\s*[uU]?(\"(?:\\\\.|[^\\\\\"])*\"|'(?:\\\\.|[^\\\\'])*')\\s*$")
        strings, visited = [], set()
        assigned = {}                    # переменная -> строки, что в неё кладут
        assignment = re.compile(u"^\\s*(\\w+_name)\\s*=\\s*(?:_\\()?[\"']([^\"'\\n]+)[\"']", re.M)
        known = set(translator.strings[language].translations)
        def add(s):
            s = uni(s)
            if s and s not in known:
                known.add(s)
                strings.append(s)
        stack = list(renpy.game.script.namemap.values())
        while stack:
            o = stack.pop()
            if id(o) in visited:
                continue
            visited.add(id(o))
            if isinstance(o, (str, text_type)):
                if "_name" in o:
                    for var, text in assignment.findall(uni(o)):
                        assigned.setdefault(var, []).append(text)
                if "_(" in o:
                    for m in pattern.finditer(uni(o)):
                        try:
                            add(eval("u" + m.group(1).strip().lstrip("uU")))
                        except Exception:
                            pass
            elif isinstance(o, (base.list, base.tuple, base.set)):
                stack.extend(o)
            elif isinstance(o, base.dict):
                stack.extend(o.values())
            elif type(o).__module__.startswith("renpy."):
                filename = uni(getattr(o, "filename", "") or "").replace("\\", "/")
                if "renpy/common" in filename:
                    continue
                varname = getattr(o, "varname", None)
                if varname:              # define / default
                    source = getattr(getattr(o, "code", None), "source", u"")
                    m = re.match(u"^\\s*(?:_\\()?[\"']([^\"']+)[\"']", uni(source or u""))
                    if m:
                        assigned.setdefault(uni(varname), []).append(m.group(1))
                shown = getattr(getattr(o, "displayable", None), "__name__", "").lower()
                if "text" in shown or "label" in shown:     # textbutton "..." без _()
                    for expr in (getattr(o, "positional", None) or [])[:1]:
                        m = literal.match(uni(expr))
                        if m:
                            try:
                                text = eval(u"u" + m.group(1))
                                if any(c.isalpha() for c in text):
                                    add(text)
                            except Exception:
                                pass
                if isinstance(o, renpy.ast.Menu):
                    for item in o.items:
                        if item[2] is not None:
                            add(item[0])
                stack.extend(getattr(o, "__dict__", {}).values())
                for cls in type(o).__mro__:
                    slots = cls.__dict__.get("__slots__", ())
                    for name in ([slots] if isinstance(slots, base.str) else slots):
                        if name not in ("__dict__", "__weakref__"):
                            stack.append(getattr(o, name, None))
        people = {}
        for code, value in list(renpy.store.__dict__.items()):
            if isinstance(value, renpy.character.ADVCharacter):
                try:
                    name = value.name
                    if getattr(value, "dynamic", False):
                        name = getattr(renpy.store, name, name)
                    if isinstance(name, (base.str, text_type)) and code not in ("adv", "nvl"):
                        name = uni(name)
                        found = [n for n in assigned.get(name, []) if "?" not in n]
                        if found:
                            name = max(found, key=found.count)
                        people[uni(code)] = name
                        if any(ord(c) > 0x2E7F for c in uni(value.name)):
                            add(value.name)
                except Exception:
                    pass
        if strings:
            lines = [u"translate %s strings:" % language, u""]
            for s in strings:
                q = renpy.translation.quote_unicode(s)
                lines += [u'    old "%s"' % q, u'    new "%s"' % q, u""]
            out[os.path.join(tl, "translator_strings.rpy")] = lines

        for path, lines in out.items():
            with io.open(path, "a", encoding="utf-8") as f:
                f.write(u"\n" + u"\n".join(lines) + u"\n")

        with io.open(os.path.join(tl, "translator_characters.json"), "w", encoding="utf-8") as f:
            f.write(uni(json.dumps(people)))

        # команда идёт раньше, чем движок применит язык: часть игр задаёт
        # шрифт и размер именно там, без этого замеры окажутся чужими
        try:
            renpy.change_language(None, True)
        except Exception:
            pass

        h = config.screen_height
        metrics = {
            "text_size": getattr(gui, "text_size", None) or style.default.size or int(h * 0.031),
            "dialogue_width": getattr(gui, "dialogue_width", None) or int(config.screen_width * 0.58),
            "textbox_height": getattr(gui, "textbox_height", None) or int(h * 0.26),
            "dialogue_ypos": getattr(gui, "dialogue_ypos", None) or int(h * 0.07),
            "old_substitutions": bool(config.old_substitutions),
        }
        try:
            own = style.say_dialogue.font
            metrics["dialogue_font"] = uni(own)
            from renpy.text.text import Text
            # игра может задать кегль и интервал прямо в экране реплики:
            # собираем этот экран без показа и читаем стиль самого текста
            look = {}
            try:
                screens = renpy.display.screen
                said = screens.ScreenDisplayable(screens.get_screen_variant("say"), "say",
                                                 "screens", {}, {"who": None, "what": u"x"})
                said.update()
                real = said.widgets["what"].style
                own = real.font
                metrics["dialogue_font"] = uni(own)
                if real.size:
                    metrics["text_size"] = real.size
                    look["size"] = real.size
                look["line_spacing"] = real.line_spacing
            except Exception:
                pass
            phrase = u"Съешь же ещё этих мягких французских булок, да выпей чаю. "
            for key, extra in (("own", {}), ("builtin", {"font": "DejaVuSans.ttf"})):
                def size_of(s):
                    how = dict(look, **extra)
                    return Text(s, style="say_dialogue", substitute=False, **how).size(100000, 100000)
                one = size_of(phrase)
                metrics["char_width_" + key] = one[0] / float(len(phrase))
                metrics["line_height_" + key] = size_of(phrase + u"\n" + phrase)[1] - one[1]
        except Exception:
            pass
        # копии шрифтов: программа проверит, в каких есть нужные буквы
        folder = os.path.join(tl, "translator_fonts")
        index = {}
        for number, name in enumerate(f for f in renpy.list_files()
                                      if f.lower().endswith((".ttf", ".otf", ".ttc"))):
            try:
                data = renpy.loader.load(name).read()
                if not os.path.isdir(folder):
                    os.makedirs(folder)
                with io.open(os.path.join(folder, "%d.bin" % number), "wb") as f:
                    f.write(data)
                index["%d.bin" % number] = uni(name)
            except Exception:
                pass
        if index:
            with io.open(os.path.join(folder, "index.json"), "w", encoding="utf-8") as f:
                f.write(uni(json.dumps(index)))
        with io.open(os.path.join(tl, "translator_metrics.json"), "w", encoding="utf-8") as f:
            f.write(uni(json.dumps(metrics)))
        return False

    renpy.arguments.register_command("translator_dump", _translator_dump)
'''


class Fatal(Exception):
    """Ошибка, после которой продолжать бессмысленно."""


class Cancelled(Exception):
    pass


class Busy(Exception):
    """Сервис просит подождать: пачку пока может забрать другой."""

    def __init__(self, delay):
        super().__init__(delay)
        self.delay = delay


class TooBig(Exception):
    """Ответ не поместился: пачку надо уменьшить."""


def data_dir():
    base = os.environ.get("APPDATA") or str(Path.home() / ".config")
    path = Path(base) / "RenPyTranslator"
    path.mkdir(parents=True, exist_ok=True)
    return path


def atomic_write(path, text):
    path = Path(path)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(text, encoding="utf-8", newline="\n")
    os.replace(tmp, path)


# ---------------------------------------------------------------- строки Ren'Py

def unescape(s):
    """Содержимое кавычек из .rpy -> текст, который увидит движок."""
    table = {"n": "\n", "t": "\t", '"': '"', "'": "'", "\\": "\\", " ": " ",
             "{": "{{", "[": "[[", "%": "%%"}
    return re.sub(r"\\(.)", lambda m: table.get(m.group(1), m.group(0)), s)


def escape(s):
    s = (s.replace("\\", "\\\\").replace('"', '\\"')
          .replace("\n", "\\n").replace("\t", "\\t"))
    return re.sub(r"(?<= ) ", r"\\ ", s)   # иначе Ren'Py склеит пробелы


def string_literals(code):
    """Строки в двойных кавычках вне скобок: [(начало, конец содержимого)]."""
    found, depth, i = [], 0, 0
    while i < len(code):
        ch = code[i]
        if ch in "\"'`":
            j = i + 1
            while j < len(code) and code[j] != ch:
                j += 2 if code[j] == "\\" else 1
            if ch == '"' and depth == 0 and j < len(code):
                found.append((i + 1, j))
            i = j
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
        elif ch == "#":
            break
        i += 1
    return found


NOT_SAY = ("voice ", "nvl ", "play ", "stop ", "queue ", "show ", "hide ",
           "scene ", "with ", "window ", "pause", "$")


def say_span(code):
    """Где в строке кода лежит текст реплики (None, если это не реплика)."""
    stripped = code.strip()
    if stripped.startswith(NOT_SAY):
        return None
    lits = string_literals(code)
    if not lits:
        return None
    # "Имя" "Реплика"
    if (len(lits) > 1 and stripped.startswith('"')
            and not code[lits[0][1] + 1:lits[1][0] - 1].strip()):
        return lits[1]
    return lits[0]


HEADER_RE = re.compile(r"^translate\s+(\w+)\s+(\w+)\s*:\s*$")


def find_untranslated(lines, language, everything=False):
    """[(номер строки, начало, конец, исходный текст, это реплика)].

    everything=True - вернуть и уже переведённое (для перевода заново).
    """
    jobs = []
    mode = None
    comments, codes, old = [], [], None

    def flush():
        if len(comments) == len(codes):
            for src, (n, a, b, cur) in zip(comments, codes):
                if everything or cur == "" or cur == src:
                    jobs.append((n, a, b, unescape(src), True))
        comments.clear()
        codes.clear()

    for n, raw in enumerate(lines):
        line = raw.rstrip("\r\n")
        if line and not line[0].isspace() and not line.startswith("#"):
            flush()
            m = HEADER_RE.match(line.lstrip("\ufeff"))
            mode = None
            if m and m.group(1) == language and m.group(2) not in ("python", "style"):
                mode = "strings" if m.group(2) == "strings" else "say"
            continue
        body = line.strip()
        if mode == "say" and body:
            is_comment = body.startswith("#")
            code = line.replace("# ", "", 1) if is_comment else line
            span = say_span(code)
            if span:
                a, b = span
                if is_comment:
                    comments.append(code[a:b])
                else:
                    codes.append((n, a, b, code[a:b]))
        elif mode == "strings" and body.startswith(("old ", "new ")):
            lits = string_literals(line)
            if not lits:
                continue
            a, b = lits[0]
            if body.startswith("old "):
                old = line[a:b]
            elif old is not None:
                if everything or line[a:b] in ("", old):
                    jobs.append((n, a, b, unescape(old), False))
                old = None
    flush()
    return sorted(jobs)


# ---------------------------------------------------------------- защита разметки

PROTECT_RE = re.compile(
    r"\[\[|\{\{|%%"                                  # экранированные [ { %
    r"|\[(?:[^\[\]]|\[[^\[\]]*\])*\]"                # [переменная], [x[0]]
    r"|\{[^{}]*\}"                                   # {тег}
    r"|%\([^)]*\)[-#0+]*\d*(?:\.\d+)?[sdifr]"        # %(name)s
    r"|%[-#0+]*\d*(?:\.\d+)?[sdifraAbBHImMpSyY](?![A-Za-z])"
    r"|\n"
    r"|[\]}]"                                        # одиночная скобка: [[x]
)
PAIRED = {"a", "alpha", "alt", "b", "color", "cps", "font", "i", "k", "noalt",
          "outlinecolor", "plain", "rb", "rt", "s", "size", "u"}


def mask(text, glossary):
    tokens = []

    def put(value):
        tokens.append(value)
        return "⟦%d⟧" % (len(tokens) - 1)

    text = PROTECT_RE.sub(lambda m: put(m.group(0)), text)
    for src in sorted(glossary, key=len, reverse=True):
        parts = re.split(r"(⟦\d+⟧)", text)
        pattern = r"(?<!\w)%s(?!\w)" % re.escape(src)
        for k in range(0, len(parts), 2):
            parts[k] = re.sub(pattern, lambda m: put(glossary[src]), parts[k])
        text = "".join(parts)
    return text, tokens


def tags_of(text):
    return re.findall(r"\{[^{}]*\}", text.replace("{{", ""))


def tag_state(text):
    """Незакрытые теги или None, если закрывающий тег не на месте."""
    stack = []
    for tag in re.findall(r"(?<!\{)\{([^{}]*)\}", text.replace("{{", "")):
        name = tag.lstrip("/").split("=")[0]
        if name not in PAIRED:
            continue
        if tag.startswith("/"):
            if not stack or stack.pop() != name:
                return None
        else:
            stack.append(name)
    return sorted(stack)


def unmask(candidate, tokens, source):
    """Возвращает перевод с разметкой или None, если модель её испортила."""
    if not candidate or not candidate.strip():
        return None
    # перенос строки в ответе модели не настоящий: настоящие спрятаны в метки
    candidate = re.sub(r"\s*[\r\n]+\s*", " ", candidate.strip())
    marker = re.compile(r"(?:⟦|【|\[\[|\[)\s*(\d+)\s*(?:⟧|】|\]\]|\])")
    if sorted(int(x) for x in marker.findall(candidate)) != list(range(len(tokens))):
        return None
    if re.search(r"[\[\]{}⟦⟧【】]", marker.sub("", candidate)):
        return None
    result = marker.sub(lambda m: tokens[int(m.group(1))], candidate)
    # переставленные теги ломают разметку, в том числе собственные теги игры
    if tags_of(result) != tags_of(source):
        return None
    before = tag_state(source)
    if before is not None and tag_state(result) != before:
        return None
    return result


def peel(text):
    """Отрезает теги, обрамляющие всю строку: (начало, середина, конец).

    Модели их не видят и поэтому не могут потерять. Пробелы по краям тоже
    уходят в начало и конец: без них склеятся реплики с extend.
    """
    head, tail = "", ""
    while True:
        first = re.match(r"\{(?!\{)(/?)(\w+)[^{}]*\}", text)
        if first and first.group(2) in ("w", "p", "nw", "fast", "cps"):
            if first.group(2) != "cps":
                head, text = head + first.group(0), text[first.end():]
                continue
        pause = re.search(r"\{(?:w|p|nw|fast)(?:=[^{}]*)?\}$", text)
        if pause:
            text, tail = text[:pause.start()], pause.group(0) + tail
            continue
        if first and not first.group(1) and first.group(2) in PAIRED:
            closer = "{/%s}" % first.group(2)
            inner = text[first.end():-len(closer)]
            if text.endswith(closer) and tag_state(inner) is not None:
                head, text, tail = head + first.group(0), inner, closer + tail
                continue
        core = text.strip()
        start = text.index(core) if core else len(text)
        return head + text[:start], core, text[start + len(core):] + tail


def needs_translation(masked):
    return any(c.isalpha() for c in re.sub(r"⟦\d+⟧", "", masked))


# ---------------------------------------------------------------- персонажи

NARRATOR = "рассказчик"
GENDERS = {"м": "мужчина", "ж": "женщина"}


def speaker_of(before):
    """Кто говорит, по началу строки кода перед текстом реплики."""
    code = before.strip()[:-1].strip()           # без открывающей кавычки
    if not code:
        return NARRATOR
    if code.startswith('"'):
        return code.strip('"')
    return code.split()[0]


def parse_characters(text):
    """Строки вида 'Sayori = ж, Саёри' -> {имя: (пол, перевод имени)}."""
    people = {}
    for line in text.splitlines():
        name, sep, value = line.partition("=")
        gender, _, translated = value.partition(",")
        if sep and name.strip():
            people[name.strip()] = (gender.strip().lower()[:1], translated.strip())
    return people


def describe_speaker(code, names, people):
    name = names.get(code, code)
    gender, translated = people.get(name) or people.get(code) or ("", "")
    if code == NARRATOR:
        label = "мысли главного героя"
    elif code == "extend":
        return ""
    else:
        label = translated or (name if "[" not in name else "главный герой")
    return label + (", " + GENDERS[gender] if gender in GENDERS else "")


def template_speakers(tl, language):
    """{код персонажа: примеры его реплик} по всем шаблонам."""
    found = {}
    for path in sorted(tl.rglob("*.rpy")):
        lines = path.read_text(encoding="utf-8-sig").splitlines()
        for n, a, b, source, is_say in find_untranslated(lines, language, True):
            if is_say:
                samples = found.setdefault(speaker_of(lines[n][:a]), [])
                if len(samples) < 6 and len(source) > 20:
                    samples.append(source)
    return found


def guess_genders(translator, names, speakers, known):
    """Просит модель определить пол тех, кого ещё нет в списке."""
    unknown = {}
    for code, samples in speakers.items():
        name = names.get(code, code)
        if name not in known and code != "extend" and samples:
            label = name if code == NARRATOR or "[" not in name else code
            unknown[label] = (name, samples)
    if not unknown:
        return {}
    listing = "\n".join("%s: %s" % (label, " | ".join(v[1][:4]))
                        for label, v in list(unknown.items())[:30])
    reply = translator.ask(
        "Это персонажи визуальной новеллы и примеры их реплик. 'рассказчик' - мысли "
        "главного героя. Определи пол каждого. Ответь только строками вида "
        "имя = м, имя = ж или имя = ?\n\n" + listing, 600)
    result = {}
    for label, (gender, _) in parse_characters(re.sub(r"<think>.*?</think>", "",
                                                      reply, flags=re.S)).items():
        if label in unknown:
            result[unknown[label][0]] = gender if gender in GENDERS else "?"
    return result


# ---------------------------------------------------------------- окно диалога

def textbox_metrics(game_dir, language="russian"):
    """(размер шрифта, сколько знаков помещается в окне диалога) — оценка."""
    values = {"text_size": 33, "dialogue_width": 1116,
              "textbox_height": 278, "dialogue_ypos": 75}
    dumped = Path(game_dir) / "tl" / language / METRICS_NAME
    gui = Path(game_dir) / "gui.rpy"
    if dumped.exists():
        values.update(json.loads(dumped.read_text(encoding="utf-8")))
    elif gui.exists():
        text = gui.read_text(encoding="utf-8", errors="replace")
        for name in values:
            m = re.search(r"^\s*define\s+gui\.%s\s*=\s*(?:gui\.scale\()?(\d+)" % name,
                          text, re.M)
            if m:
                values[name] = int(m.group(1))
    size = max(8, values["text_size"])
    try:
        keep = with_short_names(json.loads(
            (dumped.parent / FONTS_NAME).read_text(encoding="utf-8"))["keep"])
    except (OSError, ValueError, KeyError):
        keep = []
    which = "own" if values.get("dialogue_font") in keep else "builtin"
    char = values.get("char_width_" + which)
    line = values.get("line_height_" + which)
    if char and line:
        free = values["textbox_height"] - values["dialogue_ypos"] - size * 1.2
        rows = max(2, int((free + 0.3 * line) / line))
        return size, int(values["dialogue_width"] / char * rows * 0.95)
    per_line = values["dialogue_width"] / (size * 0.58)
    # снизу в окне обычно лежит быстрое меню (около 1.2 строки)
    free = values["textbox_height"] - values["dialogue_ypos"] - size * 1.2
    rows = max(2, int(free / (size * 1.25)))
    return size, int(per_line * rows)


# пробел среди флагов не считаем: "100% sure" - это не код формата
FORMAT_RE = re.compile(r"%%|%(?:\([^)]*\))?[-#0+]*\d*(?:\.\d+)?[diouxXeEfFgGcrs]|%")


def split_pieces(masked):
    """Куски текста между метками. Возвращает (все части, номера тех, что переводить)."""
    parts = re.split(r"(⟦\d+⟧)", masked)
    todo = [i for i, part in enumerate(parts)
            if not part.startswith("⟦") and needs_translation(part)]
    return parts, todo


def join_pieces(parts, todo, replies):
    parts = list(parts)
    if len(replies) != len(todo) or not all(isinstance(r, str) and r.strip() for r in replies):
        return None             # модель пропустила кусок - реплику не трогаем
    for i, reply in zip(todo, replies):
        old = parts[i]
        lead = old[:len(old) - len(old.lstrip())]
        trail = old[len(old.rstrip()):]
        parts[i] = lead + re.sub(r"⟦\d+⟧", "", reply).strip() + trail
    return "".join(parts)


def has_lone_percent(text):
    return "%" in FORMAT_RE.findall(text)


def escape_percent(text, source):
    """Движок пропускает реплики и варианты выбора через %-форматирование:
    одиночный % из перевода роняет игру. Если он есть уже в оригинале,
    значит эту строку не форматируют (надпись в меню) - не трогаем."""
    if has_lone_percent(source):
        return text
    return FORMAT_RE.sub(lambda m: "%%" if m.group() == "%" else m.group(), text)


def uses_percent_formatting(tl_dir):
    try:
        metrics = json.loads((Path(tl_dir) / METRICS_NAME).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return True
    return metrics.get("old_substitutions", True)


def fit_to_box(text, size, capacity):
    """Уменьшает шрифт только у реплик, которые не влезают в окно."""
    visible = len(PROTECT_RE.sub("", text))
    if visible <= capacity:
        return text
    factor = max(0.6, (capacity / visible) ** 0.65)   # интервал строк не сжимается
    delta = max(1, round(size * (1 - factor)))
    # старый движок требует закрыть тег, но если у игры есть свои теги без пары
    # (например {if=...}), то {/size} после них уже ошибка - тогда не закрываем
    names = {tag[1:-1].lstrip("/").split("=")[0] for tag in tags_of(text)}
    safe = names <= PAIRED | {"w", "p", "nw", "fast", "done", "space", "vspace", "image"}
    closer = "{/size}" if safe and tag_state(text) == [] else ""
    return "{size=-%d}%s%s" % (delta, text, closer)


# ---------------------------------------------------------------- шрифты

def font_missing_chars(path, sample):
    """Каких букв из sample нет в .ttf/.otf (читает таблицу cmap)."""
    data = Path(path).read_bytes()
    wanted = {ord(c) for c in sample}
    found = set()
    base = struct.unpack_from(">I", data, 12)[0] if data[:4] == b"ttcf" else 0
    count = struct.unpack_from(">H", data, base + 4)[0]
    cmap = None
    for i in range(count):
        tag, _, offset, _ = struct.unpack_from(">4sIII", data, base + 12 + i * 16)
        if tag == b"cmap":
            cmap = offset
    if cmap is None:
        raise ValueError("в файле нет таблицы символов")
    for i in range(struct.unpack_from(">H", data, cmap + 2)[0]):
        table = cmap + struct.unpack_from(">I", data, cmap + 8 + i * 8)[0]
        fmt = struct.unpack_from(">H", data, table)[0]
        if fmt == 4:
            seg = struct.unpack_from(">H", data, table + 6)[0] // 2
            ends = struct.unpack_from(">%dH" % seg, data, table + 14)
            starts = struct.unpack_from(">%dH" % seg, data, table + 16 + seg * 2)
            found |= {c for c in wanted
                      if any(s <= c <= e for s, e in zip(starts, ends))}
        elif fmt == 12:
            for g in range(struct.unpack_from(">I", data, table + 12)[0]):
                start, end = struct.unpack_from(">II", data, table + 16 + g * 12)
                found |= {c for c in wanted if start <= c <= end}
    return "".join(c for c in sample if ord(c) not in found)


def with_short_names(fonts):
    return fonts + [f[6:] for f in fonts if f.startswith("fonts/")]


def glyph_width(data, char):
    """Ширина буквы в долях кегля; None, если прочитать не удалось."""
    try:
        base = struct.unpack_from(">I", data, 12)[0] if data[:4] == b"ttcf" else 0
        tables = {}
        for i in range(struct.unpack_from(">H", data, base + 4)[0]):
            tag, _, offset, _ = struct.unpack_from(">4sIII", data, base + 12 + i * 16)
            tables[tag] = offset
        cmap, code = tables[b"cmap"], ord(char)
        for i in range(struct.unpack_from(">H", data, cmap + 2)[0]):
            t = cmap + struct.unpack_from(">I", data, cmap + 8 + i * 8)[0]
            if struct.unpack_from(">H", data, t)[0] != 4:
                continue
            seg = struct.unpack_from(">H", data, t + 6)[0] // 2
            for k in range(seg):
                end = struct.unpack_from(">H", data, t + 14 + 2 * k)[0]
                start = struct.unpack_from(">H", data, t + 16 + 2 * seg + 2 * k)[0]
                if not start <= code <= end:
                    continue
                delta = struct.unpack_from(">H", data, t + 16 + 4 * seg + 2 * k)[0]
                where = t + 16 + 6 * seg + 2 * k
                jump = struct.unpack_from(">H", data, where)[0]
                glyph = (struct.unpack_from(">H", data, where + jump + 2 * (code - start))[0]
                         if jump else code)
                glyph = (glyph + delta) & 0xFFFF
                units = struct.unpack_from(">H", data, tables[b"head"] + 18)[0]
                count = struct.unpack_from(">H", data, tables[b"hhea"] + 34)[0]
                advance = struct.unpack_from(">H", data, tables[b"hmtx"] + 4 * min(glyph, count - 1))[0]
                return advance / units
    except (KeyError, struct.error, ZeroDivisionError):
        pass
    return None


def font_fits(path, sample, code=""):
    """Есть ли в шрифте все буквы языка и не растянуты ли они как иероглифы."""
    try:
        if font_missing_chars(path, sample):
            return False
    except (OSError, ValueError, struct.error):
        return False
    if code in ("ru", "uk"):
        data = Path(path).read_bytes()
        widths = [glyph_width(data, c) for c in "аонр"]
        if any(w and w > 0.85 for w in widths):
            return False
    return True


def check_fonts(tl, language, log=print):
    """Какие шрифты игры можно оставить. Копии, сделанные движком, удаляет."""
    folder = Path(tl) / "translator_fonts"
    try:
        index = json.loads((folder / "index.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return
    code, sample = next(((c, smp) for c, folder_name, smp in LANGUAGES.values()
                         if folder_name == language), ("", ""))
    if not sample:
        keep = []
    else:
        keep = sorted(name for blob, name in index.items() if font_fits(folder / blob, sample, code))
    shutil.rmtree(folder, ignore_errors=True)
    atomic_write(Path(tl) / FONTS_NAME, json.dumps({"keep": keep}, ensure_ascii=False))
    log("Шрифтов игры: %d, из них с нужными буквами: %d" % (len(index), len(keep)))


SETUP_TEMPLATE = '''# Файл создан переводчиком. Удали его, чтобы вернуть шрифты игры.
{autolang}
translate {language} python:
    _tr_font = {font}
    _tr_keep = {keep}          # шрифты игры, в которых нужные буквы уже есть
    # файлы из папки fonts/ игры зовут и без неё: подменяем оба написания
    _tr_files = renpy.list_files()
    _tr_files = [f for f in _tr_files + [f[6:] for f in _tr_files if f.startswith("fonts/")]
                 if f.lower().endswith((".ttf", ".otf", ".ttc")) and f != _tr_font]
    # новые движки умеют составные шрифты: буквы из нового, иероглифы из родного
    _tr_groups = hasattr(config, "font_name_map") and "FontGroup" in globals()
    for _tr_name in ("text_font", "name_text_font", "interface_text_font",
                     "button_text_font", "choice_button_text_font", "system_font"):
        if hasattr(gui, _tr_name):
            _tr_own = getattr(gui, _tr_name)
            if _tr_own not in _tr_keep and not (_tr_groups and _tr_own in _tr_files):
                setattr(gui, _tr_name, _tr_font)
    # шрифты, заданные прямо в стилях игры, тоже подменяются
    for _tr_file in _tr_files:
        if _tr_file in _tr_keep:
            continue
        if _tr_groups and _tr_file in config.font_name_map:
            continue        # уже подменён (язык включают повторно)
        if _tr_groups:
            config.font_name_map[_tr_file] = (FontGroup()
                .add(_tr_font, 0x0000, 0x2E7F).add(_tr_file, None, None))
        else:
            for _tr_bold in (False, True):
                for _tr_italic in (False, True):
                    config.font_replacement_map[_tr_file, _tr_bold, _tr_italic] = (_tr_font, _tr_bold, _tr_italic)
'''


def install_font(game_dir, language, font_path, autolang):
    tl = Path(game_dir) / "tl" / language
    tl.mkdir(parents=True, exist_ok=True)
    font = BUILTIN_FONT
    if font_path:
        target = tl / "fonts" / Path(font_path).name
        target.parent.mkdir(exist_ok=True)
        if Path(font_path).resolve() != target.resolve():
            shutil.copy2(font_path, target)
        font = "tl/%s/fonts/%s" % (language, target.name)
    line = 'define config.language = "%s"\n' % language if autolang else ""
    keep = []
    if not font_path:        # свой шрифт пользователя заменяет всё
        try:
            keep = with_short_names(json.loads(
                (tl / FONTS_NAME).read_text(encoding="utf-8"))["keep"])
        except (OSError, ValueError, KeyError):
            pass
    atomic_write(tl / SETUP_NAME, SETUP_TEMPLATE.format(
        autolang=line, language=language, font=json.dumps(font, ensure_ascii=False),
        keep=json.dumps(keep, ensure_ascii=False)))


# ---------------------------------------------------------------- движок игры

def find_game(folder):
    root = Path(folder).resolve()
    if root.name.lower() == "game" and root.is_dir():
        root = root.parent
    if not (root / "game").is_dir():
        raise Fatal("Не найдена папка 'game'. Выбери папку, где лежит .exe игры.")
    return root


def engine_command(root, language, sdk=""):
    """Команда, которой сам Ren'Py создаёт шаблоны переводов."""
    home = Path(sdk) if sdk else root
    pythons = [home / "lib" / d / "python.exe" for d in
               ("py3-windows-x86_64", "py3-windows-i686",
                "py2-windows-x86_64", "py2-windows-i686", "windows-i686")]
    python = next((p for p in pythons if p.exists()), None)
    if sdk:
        script = home / "renpy.py"
    else:
        scripts = sorted(home.glob("*.py"),
                         key=lambda p: not p.with_suffix(".exe").exists())
        script = scripts[0] if scripts else None
    if not python or not script or not script.exists():
        raise Fatal("Не нашёл движок Ren'Py. Укажи папку Ren'Py SDK в настройках.")
    flags = [] if "py3" in python.parent.name else ["-EO"]
    return [str(python)] + flags + [str(script), str(root), "translate", language]


def run_engine(root, command):
    if getattr(sys, "frozen", False) and sys.platform == "win32":
        # сборка PyInstaller добавляет свою папку в поиск DLL, и она наследуется
        import ctypes
        ctypes.windll.kernel32.SetDllDirectoryW(None)
    try:
        r = subprocess.run(command, cwd=str(root), capture_output=True, timeout=900,
                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except (OSError, subprocess.TimeoutExpired) as e:
        raise Fatal("Не удалось запустить движок: %s" % e)
    if r.returncode != 0:
        output = (r.stdout + r.stderr).decode("utf-8", "replace").strip()
        raise Fatal("Движок завершился с ошибкой:\n" + output[-1500:])


def generate_templates(root, language, sdk, log):
    command = engine_command(root, language, sdk)
    metrics = Path(root) / "game" / "tl" / language / METRICS_NAME
    script = Path(root) / "game" / (DUMP_NAME + ".rpy")
    log("Движок игры создаёт шаблоны перевода...")
    try:
        script.write_text(DUMP_SCRIPT, encoding="utf-8")
        run_engine(root, command)
        if metrics.exists():
            metrics.unlink()
        run_engine(root, command[:-2] + ["translator_dump", language])
        if not metrics.exists():
            raise Fatal("Движок не выполнил сбор реплик (см. traceback.txt в папке игры).")
        check_fonts(metrics.parent, language, log)
    finally:
        for suffix in (".rpy", ".rpyc", ".rpyo"):
            script.with_suffix(suffix).unlink(missing_ok=True)


# ---------------------------------------------------------------- переводчики

# lines/chars - размер пачки, rpm - запросов в минуту на ключ (0 - без паузы),
# workers - сколько запросов можно держать одновременно
SERVICES = {
    "google": dict(title="Google Переводчик (без ключа)", lines=80, chars=4500, rpm=60, workers=1,
                   key=False, model=False,
                   note="Ничего настраивать не нужно. Адрес неофициальный: при большом "
                        "объёме Google может временно отказать."),
    "mymemory": dict(title="MyMemory (без ключа)", lines=1, chars=500, rpm=60, workers=2,
                     key=False, model=False,
                     note="Маленький дневной лимит: годится для коротких игр и проб."),
    "gemini": dict(title="Gemini (бесплатный ключ)", lines=60, chars=5000, rpm=10, workers=2,
                   key=True, model=True, url="https://generativelanguage.googleapis.com/v1beta",
                   note="Ключ: aistudio.google.com/apikey"),
    "groq": dict(title="Groq (бесплатный ключ)", lines=30, chars=2500, rpm=25, workers=2,
                 key=True, model=True, url="https://api.groq.com/openai/v1",
                 note="Ключ: console.groq.com/keys"),
    "openrouter": dict(title="OpenRouter, бесплатные модели (ключ)", lines=30, chars=3000, rpm=18, workers=2,
                       key=True, model=True, url="https://openrouter.ai/api/v1",
                       note="Ключ: openrouter.ai/keys. В списке только модели с :free."),
    "mistral": dict(title="Mistral (бесплатный ключ)", lines=30, chars=3000, rpm=50, workers=2,
                    key=True, model=True, url="https://api.mistral.ai/v1",
                    note="Ключ: console.mistral.ai"),
    "ollama": dict(title="Ollama (на этом компьютере)", lines=20, chars=2500, rpm=0, workers=2,
                   key=False, model=True, url=OLLAMA_URL + "/v1",
                   note="Работает без интернета. Сначала запусти Ollama и скачай модель."),
}
USER_AGENT = "RenPyTranslator/1.0"   # на стандартный urllib часть сервисов отвечает 403


def http_json(url, payload=None, headers=None, timeout=60, form=False):
    headers = dict(headers or {}, **{"User-Agent": USER_AGENT})
    data = None
    if payload is not None:
        if form:
            data = urllib.parse.urlencode(payload).encode()
        else:
            data = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data, headers)
    with urllib.request.urlopen(request, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


# озвучка, картинки, распознавание и прочее - переводить текстом они не умеют
UNSUITABLE = ("whisper", "tts", "embed", "guard", "ocr", "moderation", "transcribe",
              "image", "audio", "live", "robotics", "computer-use", "veo", "imagen", "aqa")


def suitable(model):
    words = re.split(r"[-/:_.]", model.lower())
    return not any(w in words if "-" not in w else w in model.lower() for w in UNSUITABLE)


def list_models(service, keys):
    """Модели, доступные прямо сейчас (спрашиваем у самого сервиса)."""
    if service == "ollama":
        return [m["name"] for m in http_json(OLLAMA_URL + "/api/tags", timeout=5)["models"]]
    url = SERVICES[service]["url"] + "/models"
    if SERVICES[service]["key"] and not keys and service != "openrouter":
        raise Fatal("Сначала вставь API-ключ.")
    if service == "gemini":
        data = http_json(url + "?pageSize=200", headers={"x-goog-api-key": keys[0]})
        return [m["name"].split("/")[-1] for m in data["models"]
                if "generateContent" in m.get("supportedGenerationMethods", [])
                and suitable(m["name"].split("/")[-1])]
    headers = {"Authorization": "Bearer " + keys[0]} if keys else {}
    names = sorted(m["id"] for m in http_json(url, headers=headers)["data"])
    if service == "openrouter":
        names = [n for n in names if n.endswith(":free")]
    return [n for n in names if suitable(n)]


class Remote:
    """Общее: очередь ключей, паузы между запросами, разбор отказов."""
    service = ""

    def __init__(self, keys, lang_name, code, model="", timeout=180, rpm=0,
                 cancelled=lambda: False, log=print):
        self.keys = [{"key": k, "next": 0.0, "dead": False} for k in (keys or [""])]
        self.lang, self.code, self.model = lang_name, code, model
        self.timeout, self.cancelled, self.log = timeout, cancelled, log
        info = SERVICES[self.service]
        rpm = rpm or info["rpm"]
        self.pause = self.base_pause = 60.0 / rpm if rpm > 0 else 0.0
        self.max_lines, self.max_chars = info["lines"], info["chars"]
        self.workers = info["workers"]
        if info["key"]:                    # каждый лишний ключ даёт ещё запросы разом
            self.workers = max(self.workers, min(2 * len(self.keys), 6))
        self.strikes = 0
        self.lock = threading.Lock()
        self.tag = "%s|%s" % (self.service, model)
        self.title = SERVICES[self.service]["title"]

    def wait(self, until):
        while time.time() < until:
            if self.cancelled():
                raise Cancelled()
            time.sleep(min(0.2, max(0.0, until - time.time())))

    def next_key(self):
        """Занимает ближайший свободный ключ. Долгое ожидание -> Busy."""
        with self.lock:
            alive = [k for k in self.keys if not k["dead"]]
            if not alive:
                raise Fatal("%s: ни один ключ не принят." % self.title)
            key = min(alive, key=lambda k: k["next"])
            start = max(time.time(), key["next"])
            if start - time.time() > max(10.0, self.pause * 2):
                raise Busy(start - time.time())
            key["next"] = start + self.pause
        self.wait(start)
        return key

    def request(self, call):
        """call(ключ) -> ответ. Меняет ключи, при лимите замедляется."""
        while True:
            key = self.next_key()
            try:
                result = call(key["key"])
            except urllib.error.HTTPError as e:
                body = e.read().decode("utf-8", "replace")
                if "unusual traffic" in body:
                    raise Fatal("%s временно заблокировал ваш адрес за частые "
                                "запросы. Обычно это проходит через несколько "
                                "часов." % self.title)
                if e.code == 429 or "RESOURCE_EXHAUSTED" in body:
                    after = e.headers.get("Retry-After", "") if e.headers else ""
                    self.limited(key, int(after) if after.isdigit() else None)
                elif e.code in (401, 403) or "API_KEY_INVALID" in body:
                    if not SERVICES[self.service]["key"]:
                        raise Fatal("%s отказал в доступе (%d)." % (self.title, e.code))
                    key["dead"] = True
                    self.log("  ! Ключ отклонён (%d)" % e.code)
                elif e.code == 402:
                    raise Fatal("%s требует оплату за эту модель." % self.title)
                elif e.code == 404:
                    raise Fatal("%s: модель '%s' недоступна." % (self.title, self.model))
                elif e.code == 400 and "response modalities" in body:
                    raise Fatal("%s: модель '%s' не умеет отвечать текстом, выбери "
                                "другую." % (self.title, self.model))
                elif e.code == 413:
                    raise TooBig()
                else:
                    raise RuntimeError("HTTP %d: %s" % (e.code, body[:200]))
            except urllib.error.URLError as e:
                if self.service == "ollama" and isinstance(e.reason, ConnectionError):
                    raise Fatal("Ollama не запущена. Открой Ollama и повтори.")
                raise
            else:
                self.strikes = 0
                self.pause = max(self.base_pause, self.pause * 0.95)
                return result

    def limited(self, key, after):
        with self.lock:
            now = time.time()
            if key.get("limited_until", 0) <= now:   # параллельные отказы - один раз
                self.strikes += 1
                self.pause = max(self.pause * 1.5, self.base_pause)
            delay = after if after is not None else min(15 * 2 ** (self.strikes - 1), 240)
            if delay > 900 or self.strikes > 6:
                raise Fatal("%s: лимит исчерпан." % self.title)
            key["next"] = key["limited_until"] = now + delay


def prompt_for(texts, lang_name, who=None):
    who = who or [""] * len(texts)
    lines = "\n".join("ID%d%s: %s" % (i, " (%s)" % w if w else "", t)
                      for i, (t, w) in enumerate(zip(texts, who)))
    return (
        "Ты профессиональный литературный переводчик визуальных новелл. "
        "Язык перевода: %s.\n"
        "Требования:\n"
        "- Переводи живой разговорной речью, как говорят люди, по смыслу, а не "
        "дословно. Без калек с английского; идиомы заменяй естественными оборотами.\n"
        "- В скобках после номера указано, кто говорит, и его пол. Согласуй по "
        "нему глаголы и прилагательные; когда обращаются к кому-то, учитывай пол "
        "собеседника по соседним строкам.\n"
        "- Строки идут по порядку одной сцены: сохраняй связность, характер "
        "персонажей и выбранное обращение на ты или вы.\n"
        "- Метки вида ⟦0⟧ обозначают оформление и имена: перенеси каждую ровно "
        "один раз и без изменений, новых не добавляй.\n"
        "Ответь только строками вида 'ID0: перевод', без скобок и пояснений.\n\n%s"
        % (lang_name, lines))


def parse_reply(reply, n):
    reply = re.sub(r"<think>.*?(</think>|$)", "", reply or "", flags=re.S | re.I)
    found = {}
    for line in reply.splitlines():
        # в имени говорящего могут быть свои скобки: "ID0 (Мама (злая)): ..."
        m = re.match(r"^\s*ID\s*(\d+)\s*(?:\(.*?\))?\s*:\s*(.*?)\s*$", line)
        if m:
            found[int(m.group(1))] = m.group(2)
    # ответ без "ID0:" не берём даже для одной строки: это бывает отказ модели
    return [found.get(i) for i in range(n)]


class Chat(Remote):
    """Сервисы с интерфейсом в стиле OpenAI: Groq, OpenRouter, Mistral, Ollama."""
    context = True

    def ask(self, prompt, max_tokens, temperature=0.2):
        """Ответ модели текстом; None, если он обрезан по длине."""
        payload = {"model": self.model, "temperature": temperature,
                   "max_tokens": max_tokens,
                   "messages": [{"role": "user", "content": prompt}]}
        if self.service == "ollama":
            payload.update(stream=False, reasoning_effort="none")

        def call(key):
            url = SERVICES[self.service]["url"] + "/chat/completions"
            headers = {"Authorization": "Bearer " + key} if key else {}
            try:
                return http_json(url, payload, headers, self.timeout)
            except urllib.error.HTTPError as e:
                if e.code != 400 or "reasoning_effort" not in payload:
                    raise
                del payload["reasoning_effort"]
                return http_json(url, payload, headers, self.timeout)

        data = self.request(call)
        if not data.get("choices"):
            raise RuntimeError("пустой ответ: %s" % str(data.get("error", data))[:200])
        choice = data["choices"][0]
        if choice.get("finish_reason") == "length":
            return None
        return choice["message"].get("content") or ""

    def __call__(self, texts, attempt, who=None):
        # потолок по размеру пачки: зациклившийся ответ обрывается быстро
        reply = self.ask(prompt_for(texts, self.lang, who),
                         min(4096, 200 + sum(map(len, texts))), 0.2 + 0.2 * attempt)
        if reply is None:
            if len(texts) > 1:
                raise TooBig()
            return [None]                     # обрезанный ответ не берём
        return parse_reply(reply, len(texts))


class Gemini(Remote):
    service = "gemini"
    context = True

    def ask(self, prompt, max_tokens=None, temperature=0.3):
        url = "%s/models/%s:generateContent" % (SERVICES["gemini"]["url"], self.model)
        payload = {"contents": [{"parts": [{"text": prompt}]}]}
        data = self.request(lambda key: http_json(
            url, payload, {"x-goog-api-key": key}, self.timeout))
        cand = data.get("candidates") or [{}]
        parts = cand[0].get("content", {}).get("parts") or []
        return "".join(p.get("text", "") for p in parts)

    def __call__(self, texts, attempt, who=None):
        return parse_reply(self.ask(prompt_for(texts, self.lang, who)), len(texts))


class Google(Remote):
    service = "google"
    URL = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&tl="

    def one(self, text):
        data = self.request(lambda key: http_json(
            self.URL + self.code, {"q": text}, timeout=self.timeout, form=True))
        return "".join(part[0] for part in data[0] or [] if part[0])

    def __call__(self, texts, attempt):
        # в строках нет переносов (они спрятаны в метки), значит можно склеить
        try:
            lines = self.one("\n".join(texts)).split("\n")
        except RuntimeError as e:
            if len(texts) > 1 and str(e).startswith("HTTP 400"):
                raise TooBig()
            raise
        if len(lines) == len(texts):
            return lines
        if len(texts) == 1:
            return [" ".join(lines)]
        half = len(texts) // 2       # строки слиплись: делим пачку пополам
        return self(texts[:half], attempt) + self(texts[half:], attempt)


class MyMemory(Remote):
    service = "mymemory"

    def __call__(self, texts, attempt):
        results = []
        for text in texts:
            if len(text.encode("utf-8")) > 500:      # предел сервиса на запрос
                results.append(None)
                continue
            url = "https://api.mymemory.translated.net/get?" + urllib.parse.urlencode(
                {"q": text, "langpair": "Autodetect|" + self.code})
            data = self.request(lambda key: http_json(url, timeout=self.timeout))
            if data.get("quotaFinished") or str(data.get("responseStatus")) == "429":
                raise Fatal("MyMemory: дневной лимит исчерпан. Выбери другой сервис.")
            if str(data.get("responseStatus")) != "200":
                raise RuntimeError(str(data.get("responseDetails"))[:200])
            results.append(html.unescape(data["responseData"]["translatedText"]))
        return results


def make_translator(service, keys, lang_name, code, model="", **options):
    info = SERVICES[service]
    if info["key"] and not keys:
        raise Fatal("Вставь API-ключ. " + info["note"])
    if info["model"] and not model:
        raise Fatal("Выбери модель (кнопка «Обновить список»).")
    special = {"google": Google, "mymemory": MyMemory, "gemini": Gemini}
    cls = special.get(service) or type("Chat_" + service, (Chat,), {"service": service})
    return cls(keys if info["key"] else [], lang_name, code,
               model if info["model"] else "", **options)


PREFERRED = {"gemini": ("flash-lite", "flash"), "groq": ("llama-3.3-70b", "llama"),
             "openrouter": ("llama", "qwen", "gemma"), "mistral": ("mistral-small-latest",),
             "ollama": ()}


def preferred(service, names):
    """Лучшая для перевода модель из списка."""
    for wanted in PREFERRED.get(service, ()):
        matches = sorted(n for n in names if wanted in n and not any(
            w in n for w in ("preview", "image", "tts", "live", "-exp")))
        if matches:
            return matches[-1]
    return names[0] if names else ""


def pick_model(service, keys):
    return preferred(service, list_models(service, keys))


def build_pool(chosen, boost, keys, models, lang_name, code, **options):
    """Переводчики для одновременной работы. Первым идёт выбранный."""
    log = options.get("log", print)
    names = [chosen]
    if boost:
        # модель понимает, кто говорит; Google и MyMemory нет - к модели их
        # не подмешиваем, чтобы не портить качество
        plain = chosen in ("google", "mymemory")
        names += [n for n, info in SERVICES.items() if n != chosen and (
            (info["key"] and keys.get(n)) or (plain and n in ("google", "mymemory"))
            or (n == "ollama" and models.get(n)))]
    pool = []
    for name in names:
        try:
            model = models.get(name, "")
            if name != "ollama" and model and not suitable(model):
                log("  ! Модель %s не для перевода, подбираю другую" % model)
                model = ""
            if SERVICES[name]["model"] and not model:
                model = pick_model(name, keys.get(name, []))
            elif name == "ollama" and name != chosen:
                list_models(name, [])      # не запущена - не берём
            pool.append(make_translator(name, keys.get(name, []), lang_name, code,
                                        model, **options))
        except Exception as e:
            if name == chosen and not boost:
                raise
            log("  ! %s не подключён: %s" % (SERVICES[name]["title"], e))
    if not pool:
        raise Fatal("Ни один сервис перевода не подключился.")
    log("Переводят: " + ", ".join(t.title for t in pool))
    if all(t.service in ("google", "mymemory") for t in pool):
        log("Для большой игры добавь бесплатный ключ Gemini, Groq или Mistral: "
            "выбери сервис в списке и вставь ключ. Без ключей лимиты быстро кончаются.")
    return pool


# ---------------------------------------------------------------- перевод

def same_tree(a, b):
    """Одинаковы ли папки. Не смотрит на .rpyc: их движок пересоздаёт сам."""
    def files(folder):
        return {p.relative_to(folder) for p in Path(folder).rglob("*")
                if p.is_file() and p.suffix not in (".rpyc", ".rpymc")}
    names = files(a)
    return names == files(b) and all(
        filecmp.cmp(Path(a) / n, Path(b) / n, shallow=False) for n in names)


def make_backup(root, tl, language, log, redo=False):
    """Копия tl до любых изменений; None, если сохранять нечего.

    Хранятся самая первая копия, последняя и все сделанные перед "перевести
    всё заново" (с пометкой _redo): только в них может быть авторский перевод.
    """
    root, tl = Path(root), Path(tl)
    if not tl.is_dir() or not any(p.is_file() for p in tl.rglob("*")):
        return None
    ours = re.compile(r"tl_backup_(?:%s_)?(\d+)(_redo)?" % re.escape(language))
    copies = []                         # [(время, папка, вечная ли)]
    for path in root.iterdir():
        m = ours.fullmatch(path.name)
        if m and path.is_dir():
            copies.append((int(m.group(1)), path, bool(m.group(2))))
    copies.sort()
    for _, path, permanent in reversed(copies):
        if (permanent or not redo) and same_tree(tl, path):
            return path                 # с тех пор ничего не изменилось
    backup = root / ("tl_backup_%s_%d%s" % (language, time.time_ns(), "_redo" if redo else ""))
    partial = backup.with_name(backup.name + ".tmp")
    try:
        shutil.copytree(tl, partial)
        partial.rename(backup)          # недописанная копия не сойдёт за настоящую
    except OSError as e:
        shutil.rmtree(partial, ignore_errors=True)
        raise Fatal("Не удалось сохранить копию перевода, ничего не менял: %s" % e)
    for _, old, permanent in copies[1:]:
        if not permanent:
            try:
                shutil.rmtree(old)
                log("Удалил прошлую копию: %s" % old.name)
            except OSError as e:
                log("  ! Не смог удалить %s: %s" % (old.name, e))
    return backup


def translate_project(root, language, translators, glossary, cache, cache_file,
                      attempts=3, shrink=True, log=print,
                      progress=lambda a, b: None, cancelled=lambda: False,
                      save_every=15, names=None, people=None, redo=False):
    """Заполняет game/tl/<language>. Возвращает (переведено, не удалось).

    translators - один переводчик или список: все они разбирают общую очередь.
    """
    if not isinstance(translators, (list, tuple)):
        translators = [translators]
    game = Path(root) / "game"
    tl = game / "tl" / language
    files = []
    for path in sorted(tl.rglob("*.rpy")):
        if path.name == SETUP_NAME:
            continue
        lines = path.read_text(encoding="utf-8-sig").splitlines(keepends=True)
        jobs = find_untranslated(lines, language, redo)
        if jobs:
            files.append((path, lines, jobs))
    total = sum(len(j) for _, _, j in files)
    log("%s строк: %d, файлов: %d" % ("Перевожу заново" if redo else "Непереведённых",
                                     total, len(files)))
    if not files:
        return 0, 0

    size, capacity = textbox_metrics(game, language)
    salt = hashlib.md5(json.dumps(glossary, sort_keys=True).encode()).hexdigest()[:8]

    contextual = any(getattr(t, "context", False) for t in translators)
    names, people = names or {}, people or {}

    # единица перевода - (текст, кто говорит): "..." у разных людей переводится по-разному
    def key(unit):
        source, who = unit
        if contextual:
            return "|".join(("v2", language, salt, who, source))
        return "|".join((language, salt, source))

    # перевод из прошлых версий лежит в кэше с названием сервиса впереди
    old_cache = {k.split("|", 2)[2]: v for k, v in cache.items()
                 if k.startswith(("google|", "gemini|", "groq|", "ollama|",
                                  "mistral|", "openrouter|", "mymemory|"))
                 and k.count("|") >= 4}
    ready, masks, count = {}, {}, {}
    queue = deque()
    units = []                                   # по файлам: [(задание, единица)]
    for _, lines, jobs in files:
        units.append([])
        for job in jobs:
            n, a, b, source, is_say = job
            who = ""
            if contextual and is_say:
                who = describe_speaker(speaker_of(lines[n][:a]), names, people)
            unit = (source, who)
            units[-1].append((job, unit))
            count[unit] = count.get(unit, 0) + 1
            if count[unit] > 1:
                continue
            saved = None if redo else (cache.get(key(unit))
                                       or (not contextual and old_cache.get(key(unit))))
            if saved:
                ready[unit] = saved
                continue
            head, core, tail = peel(source)
            masked, tokens = mask(core, glossary)
            if needs_translation(masked):
                masks[unit] = (masked, tokens, (head, core, tail))
                queue.append((unit, 0))
    log("Уникальных строк к переводу: %d" % len(queue))

    lock = threading.Lock()
    failed, dead = set(), {}
    inflight = [0]
    stop = threading.Event()

    def take(translator):
        """Пачка из начала очереди; повторы - по одной строке."""
        chunk, chars = [], 0
        while queue and len(chunk) < translator.max_lines:
            unit, attempt = queue[0]
            length = len(masks[unit][0]) + 1
            if chunk and (attempt or chunk[0][1] or chars + length > translator.max_chars):
                break
            chunk.append(queue.popleft())
            chars += length
        return chunk

    def retry(unit, attempt):
        """Ещё попытка, в конце - перевод по кускам; иначе строка не удалась."""
        if attempt + 1 < attempts:
            queue.append((unit, attempt + 1))
        elif (attempt < attempts and "⟦" in masks[unit][0]
              and split_pieces(masks[unit][0])[1]):
            queue.append((unit, attempts))
        else:
            failed.add(unit)

    def give_back(chunk):
        queue.extendleft(reversed(chunk))

    def idle(seconds):
        end = time.time() + seconds
        while time.time() < end and not stop.is_set():
            with lock:
                if not queue and not inflight[0]:
                    return
            time.sleep(0.1)

    def work(translator):
        errors = 0
        while not stop.is_set() and translator not in dead:
            with lock:
                chunk = take(translator)
                if chunk:
                    inflight[0] += 1
                elif not inflight[0]:
                    return
            if not chunk:
                time.sleep(0.1)
                continue
            pause = 0
            try:
                by_pieces = chunk[0][1] >= attempts      # такие идут по одной
                if by_pieces:
                    parts, todo = split_pieces(masks[chunk[0][0]][0])
                    texts = [parts[i].strip() for i in todo]
                    whos = [chunk[0][0][1]] * len(texts)
                else:
                    texts = [masks[u][0] for u, _ in chunk]
                    whos = [u[1] for u, _ in chunk]
                number = 1 if by_pieces else chunk[0][1]
                if getattr(translator, "context", False):
                    replies = translator(texts, number, whos)
                else:
                    replies = translator(texts, number)
                if by_pieces:
                    replies = [join_pieces(parts, todo, replies)]
                errors = 0
                with lock:
                    for (unit, attempt), reply in zip(chunk, replies):
                        head, core, tail = masks[unit][2]
                        result = unmask(reply, masks[unit][1], core)
                        if result is not None:
                            result = head + result + tail
                            ready[unit] = cache[key(unit)] = result
                        else:
                            retry(unit, attempt)
            except Busy as e:
                with lock:
                    give_back(chunk)
                pause = e.delay
                log("  ⏳ %s: лимит, пауза %d с" % (translator.title, e.delay + 1))
            except TooBig:
                with lock:
                    if len(chunk) == 1:      # делить нечего: считаем неудачной попыткой
                        retry(*chunk[0])
                    else:
                        give_back(chunk)
                        translator.max_lines = len(chunk) // 2
            except Cancelled:
                with lock:
                    give_back(chunk)
                    inflight[0] -= 1
                return
            except Exception as e:
                with lock:
                    give_back(chunk)
                    errors += 1
                    if isinstance(e, Fatal) or errors >= MAX_ERRORS_IN_ROW:
                        dead[translator] = str(e)
                        log("  ! %s отключён: %s" % (translator.title, e))
                    else:
                        log("  ! %s: %s" % (translator.title, e))
                        pause = min(errors, 5) * ERROR_PAUSE
            with lock:
                inflight[0] -= 1
            if pause:
                idle(pause)

    written = {}
    percent = uses_percent_formatting(Path(root) / "game" / "tl" / language)

    def save():
        with lock:
            done_now = dict(ready)
            snapshot = dict(cache)
        for (path, lines, _), pairs in zip(files, units):
            out, amount = list(lines), 0
            for (n, a, b, source, is_say), unit in pairs:
                if unit in done_now:
                    text = done_now[unit]
                    if percent:
                        text = escape_percent(text, source)
                    if shrink and is_say:
                        text = fit_to_box(text, size, capacity)
                    out[n] = lines[n][:a] + escape(text) + lines[n][b:]
                    amount += 1
            if amount != written.get(path, 0):
                atomic_write(path, "".join(out))
                written[path] = amount
        atomic_write(cache_file, json.dumps(snapshot, ensure_ascii=False))

    def resolved():
        with lock:
            return sum(count[s] for s in ready)

    threads = [threading.Thread(target=work, args=(t,), daemon=True)
               for t in translators for _ in range(t.workers)]
    start, start_done = time.time(), resolved()
    last_save = start
    try:
        for t in threads:
            t.start()
        while any(t.is_alive() for t in threads):
            if cancelled():
                stop.set()      # начатые запросы не ждём
                break
            time.sleep(0.1)
            done = resolved()
            progress(done, total)
            if time.time() - last_save >= save_every:
                save()
                last_save = time.time()
                speed = (done - start_done) / (last_save - start)
                if speed > 0:
                    log("Готово %d из %d, %.0f строк/с, осталось около %d мин"
                        % (done, total, speed, math.ceil((total - done) / speed / 60)))
    finally:
        stop.set()
        for t in threads:
            t.join(timeout=2)
        save()
        progress(resolved(), total)

    if cancelled():
        raise Cancelled()
    if queue:
        raise Fatal("Все сервисы остановились: %s Переведённое сохранено, запусти "
                    "позже ещё раз." % " ".join(dead.values()))
    for source, _ in failed:
        log("  ! оставил без перевода: %s" % source[:80])
    return resolved(), sum(count[s] for s in failed)


# ---------------------------------------------------------------- весь перевод целиком

def load_json(name):
    try:
        return json.loads((data_dir() / name).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def check_service(service, keys, model, lang_name, log=print):
    """Переводит пробную фразу. Возвращает (успех, сообщение)."""
    try:
        translator = make_translator(service, keys, lang_name, LANGUAGES[lang_name][0],
                                     model, timeout=60, log=log)
        source = "Hello, [name]! I was waiting for you."
        masked, tokens = mask(source, {})
        result = unmask(translator([masked], 0)[0], tokens, source)
    except Exception as e:
        return False, "Проверка не прошла: %s" % e
    if result:
        return True, result
    return False, "Отвечает, но портит разметку. Выбери другую модель или сервис."


def run_job(s, key_store, models, cache, log, progress, cancelled, on_people=lambda t: None):
    """Полный перевод игры по настройкам s. Возвращает итоговое сообщение."""
    code, language, sample = LANGUAGES[s["language"]]
    root = find_game(s["folder"])
    font = s["font"].strip()
    if font:
        missing = font_missing_chars(font, sample)
        if missing:
            raise Fatal("В выбранном шрифте нет букв: %s" % missing)
    elif code in NEEDS_OWN_FONT:
        raise Fatal("Для этого языка выбери свой шрифт: встроенный его не поддерживает.")

    all_keys = {n: k.split() for n, k in key_store.items() if k.split()}
    pool = build_pool(s["service"], s["boost"], all_keys, dict(models), s["language"],
                      code, timeout=s["timeout"], cancelled=cancelled, log=log)

    glossary = {}
    for line in s["glossary"].splitlines():
        k, sep, val = line.partition("=")
        if sep and k.strip() and val.strip():
            glossary[k.strip()] = val.strip()

    warning = ""
    tl = root / "game" / "tl" / language
    # до запуска движка: он и install_font уже меняют файлы в tl
    backup = make_backup(root, tl, language, log, s["redo"])
    if backup:
        log("Копия tl до перевода: %s" % backup.name)
    try:
        generate_templates(root, language, s["sdk"].strip(), log)
    except Fatal as e:
        # продолжать есть смысл, только если реплики уже были собраны раньше
        if not any(p.name not in (SETUP_NAME, "common.rpy") for p in tl.rglob("*.rpy")):
            raise
        log("! %s\nБеру уже имеющиеся шаблоны." % e)
        warning = "⚠ Новые реплики игры собрать не удалось (подробности в журнале). "
    if not any(p.name != SETUP_NAME for p in tl.rglob("*.rpy")):
        raise Fatal("Движок не создал ни одного шаблона перевода.")
    install_font(root / "game", language, font, s["autolang"])

    names = {}
    if (tl / CHARACTERS_NAME).exists():
        names = json.loads((tl / CHARACTERS_NAME).read_text(encoding="utf-8"))
    people_text = s["people"]
    hero = GENDERS.get(s.get("hero", ""))
    known = parse_characters(people_text)
    if hero:                 # пол героя задан переключателем
        for name in [NARRATOR] + [v for v in names.values() if v == "player" or "[" in v]:
            known.setdefault(name, (s["hero"], ""))
    if getattr(pool[0], "context", False):
        try:
            log("Определяю пол персонажей...")
            guessed = guess_genders(pool[0], names, template_speakers(tl, language), known)
        except (Fatal, Cancelled):
            raise
        except Exception as e:
            guessed = {}
            log("  ! не получилось: %s" % e)
        if guessed:
            added = "\n".join("%s = %s" % item for item in guessed.items())
            people_text = (people_text + "\n" + added).strip()
            log("Пол персонажей (проверь на странице «Персонажи»): "
                + added.replace("\n", "; "))
            on_people(people_text)
    people = dict(known, **{k: v for k, v in parse_characters(people_text).items()
                            if k not in known})
    for name, (_, translated) in people.items():
        if translated and "[" not in name and name != NARRATOR:
            glossary.setdefault(name, translated)

    done, failed = translate_project(
        root, language, pool, glossary, cache, data_dir() / "cache_v2.json",
        shrink=s["shrink"], log=log, cancelled=cancelled, names=names,
        people=people, redo=s["redo"], progress=progress)
    if failed:
        return warning + ("Переведено: %d. Без перевода осталось: %d (они в журнале). "
                "Запусти ещё раз, чтобы повторить их." % (done, failed))
    return warning + "Готово! Переведено строк: %d" % done


def main():
    try:
        import ui
    except ImportError as e:
        message = ("Не установлен интерфейс: %s\n\nВыполни: "
                   "python -m pip install PySide6-Essentials" % e)
        print(message)
        from tkinter import Tk, messagebox
        Tk().withdraw()
        messagebox.showerror("Ren'Py Translator", message)
        return 1
    return ui.run()


if __name__ == "__main__":
    # ui импортирует этот же модуль по имени - не загружаем его второй раз
    sys.modules.setdefault("renpy_translator", sys.modules[__name__])
    sys.exit(main())

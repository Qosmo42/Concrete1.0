# -*- coding: utf-8 -*-
"""Замер скорости и качества сервисов на одном и том же наборе фраз.

    python tools/benchmark.py google
    python tools/benchmark.py ollama gemma4:e4b-it-qat
    python tools/benchmark.py gemini gemini-3.5-flash-lite --key ТВОЙ_КЛЮЧ

Фразы написаны специально для замера, это не текст какой-либо игры.
"""
import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import renpy_translator as rt  # noqa: E402

F, M = "Эйлин, женщина", "главный герой, мужчина"

# (кто говорит, фраза)
LINES = [
    (M, "I overslept again, didn't I?"),
    (F, "I was starting to think you wouldn't show up!"),
    (F, "{i}Honestly, I'm glad you came.{/i}"),
    (M, "I decided to take the long way home."),
    (F, "Are you kidding me, [player]?"),
    (M, "Sorry, I completely lost track of time."),
    (F, "I've been sitting here for an hour!"),
    (M, "You could have called me."),
    (F, "I did. Three times."),
    (M, "Oh. My phone must be dead."),
    (F, "{b}Unbelievable.{/b} You're buying the coffee."),
    (M, "Fair enough. It's on me."),
    (F, "And a slice of that cake, too."),
    (M, "Don't push your luck."),
    (F, "I'm not asking, I'm telling you."),
    (M, "All right, all right, you win."),
    (F, "You've changed, you know that?"),
    (M, "Is that a good thing or a bad thing?"),
    (F, "I haven't made up my mind yet."),
    (M, "Well, take your time. I'm not going anywhere."),
]


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("service", choices=list(rt.SERVICES))
    parser.add_argument("model", nargs="?", default="")
    parser.add_argument("--key", action="append", default=[])
    parser.add_argument("--repeat", type=int, default=2, help="сколько раз прогнать набор")
    args = parser.parse_args()

    translator = rt.make_translator(args.service, args.key, "Русский", "ru",
                                    args.model, timeout=120)
    context = getattr(translator, "context", False)
    prepared = []
    for who, source in LINES:
        head, core, tail = rt.peel(source)
        masked, tokens = rt.mask(core, {})
        prepared.append((who, source, masked, tokens, head, core, tail))

    good, results, started = 0, [], time.time()
    for _ in range(args.repeat):
        results = []
        for start in range(0, len(prepared), translator.max_lines):
            chunk = prepared[start:start + translator.max_lines]
            texts = [item[2] for item in chunk]
            replies = (translator(texts, 0, [item[0] for item in chunk]) if context
                       else translator(texts, 0))
            for (who, source, _, tokens, head, core, tail), reply in zip(chunk, replies):
                result = rt.unmask(reply, tokens, core)
                good += result is not None
                results.append((source, head + result + tail if result else "(разметка испорчена)"))
    seconds = time.time() - started
    total = len(LINES) * args.repeat

    print("Сервис: %s %s" % (args.service, args.model))
    print("Строк: %d, без ошибок разметки: %d" % (total, good))
    print("Время: %.1f с, скорость: %.1f строк/с" % (seconds, total / seconds))
    for source, result in results:
        print("  %s\n    -> %s" % (source, result))


if __name__ == "__main__":
    main()

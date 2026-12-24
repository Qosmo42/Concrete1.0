"""Grader self-tests: the suite must separate right answers from wrong ones, deterministically."""
import copy
import json
import os
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from lqg.checks import resolve, to_num  # noqa: E402
from lqg.extract import extract_code, extract_json, fenced_blocks  # noqa: E402
from lqg.grade import grade_item  # noqa: E402
from suite import load  # noqa: E402

ITEMS = load()
BY_ID = {i["id"]: i for i in ITEMS}


def golden_text(it):
    return it["golden"] if isinstance(it["golden"], str) else json.dumps(it["golden"])


def pmap(fn, xs):
    with ThreadPoolExecutor(os.cpu_count() or 2) as ex:
        return list(ex.map(fn, xs))


class TestGolden(unittest.TestCase):
    def test_every_golden_scores_full(self):
        for it, r in zip(ITEMS, pmap(lambda it: grade_item(it, golden_text(it)), ITEMS)):
            with self.subTest(item=it["id"]):
                self.assertEqual(r["score"], 1.0, json.dumps(r, default=str)[:800])

    def test_empty_and_garbage_score_zero(self):
        for it, r in zip(ITEMS, pmap(lambda it: grade_item(it, "I'm not sure."), ITEMS)):
            with self.subTest(item=it["id"]):
                self.assertEqual(r["score"], 0.0)

    def test_grading_is_deterministic(self):
        a = pmap(lambda it: json.dumps(grade_item(it, golden_text(it)), sort_keys=True, default=str), ITEMS)
        b = pmap(lambda it: json.dumps(grade_item(it, golden_text(it)), sort_keys=True, default=str), ITEMS)
        self.assertEqual(a, b)


class TestWrongAnswersLose(unittest.TestCase):
    def test_buggy_code_from_prompt_fails_its_tests(self):
        """Submitting the original buggy snippet for a D item must not pass."""
        ds = [it for it in ITEMS if it["id"].startswith("D")]

        def g(it):
            lang, body = fenced_blocks(it["prompt"])[0]
            return grade_item(it, f"```{lang}\n{body}\n```")
        for it, r in zip(ds, pmap(g, ds)):
            with self.subTest(item=it["id"]):
                self.assertLess(r["score"], 0.5, r)

    def test_perturbing_any_numeric_field_costs_points(self):
        """Every numeric leaf in a JSON golden answer must be checked by something."""
        def leaves(o, path=""):
            if isinstance(o, dict):
                for k, v in o.items():
                    yield from leaves(v, f"{path}.{k}" if path else k)
            elif isinstance(o, list):
                for i, v in enumerate(o):
                    yield from leaves(v, f"{path}[{i}]")
            elif isinstance(o, (int, float)) and not isinstance(o, bool):
                yield path

        def setp(o, path, fn):
            import re
            toks = re.findall(r"[^.\[\]]+|\[\d+\]", path)
            cur = o
            for t in toks[:-1]:
                cur = cur[int(t[1:-1])] if t.startswith("[") else cur[t]
            last = toks[-1]
            if last.startswith("["):
                cur[int(last[1:-1])] = fn(cur[int(last[1:-1])])
            else:
                cur[last] = fn(cur[last])

        jobs = []
        for it in ITEMS:
            if it["kind"] != "json":
                continue
            for p in leaves(it["golden"]):
                bad = copy.deepcopy(it["golden"])
                setp(bad, p, lambda v: v * 1.37 + 3.3)
                jobs.append((it, p, bad))
        for (it, p, bad), r in zip(jobs, pmap(lambda j: grade_item(j[0], json.dumps(j[2])), jobs)):
            with self.subTest(item=it["id"], field=p):
                self.assertLess(r["score"], 1.0)

    def test_flipping_any_enum_or_bool_costs_points(self):
        jobs = []
        for it in ITEMS:
            if it["kind"] != "json" or not isinstance(it["golden"], dict):
                continue
            for k, v in it["golden"].items():
                if isinstance(v, bool) or (isinstance(v, str) and v.isupper() and "_" in v or v in ("PASS", "FAIL", "DRAIN", "SOURCE", "OFF", "LEAN", "FEED", "SIMPLE")):
                    bad = dict(it["golden"])
                    bad[k] = (not v) if isinstance(v, bool) else "WRONG_VALUE"
                    jobs.append((it, k, bad))
        self.assertGreater(len(jobs), 15)
        for (it, k, bad), r in zip(jobs, pmap(lambda j: grade_item(j[0], json.dumps(j[2])), jobs)):
            with self.subTest(item=it["id"], field=k):
                self.assertLess(r["score"], 1.0)

    def test_strict_json_item_penalizes_fences(self):
        it = BY_ID["F01"]
        r = grade_item(it, "Here you go:\n```json\n" + json.dumps(it["golden"]) + "\n```")
        self.assertLess(r["score"], 1.0)
        self.assertGreater(r["score"], 0.9)

    def test_abstention_items_punish_guessing(self):
        g = copy.deepcopy(BY_ID["G02"]["golden"])
        g["answers"][4].update(status="FOUND", part_number="TRX-210C", value=640)
        self.assertLess(grade_item(BY_ID["G02"], json.dumps(g))["score"], 0.8)
        g3 = dict(BY_ID["G03"]["golden"], labor_gp_pct=65.0, insufficient=["repeat_customer_pct"])
        self.assertLess(grade_item(BY_ID["G03"], json.dumps(g3))["score"], 0.7)

    def test_text_constraints_catch_violations(self):
        f02 = BY_ID["F02"]
        long = f02["golden"].replace("Thanks for your work this month.", "Thanks for your work this month. " + "Great job team. " * 20)
        self.assertLess(grade_item(f02, long)["score"], 1.0)
        self.assertLess(grade_item(f02, f02["golden"] + "\nAction: also do this.")["score"], 1.0)
        self.assertLess(grade_item(f02, f02["golden"].replace("36.2%", "36%"))["score"], 1.0)
        f03 = BY_ID["F03"]
        self.assertLess(grade_item(f03, f03["golden"].replace("Keep exploring!", "Keep exploring."))["score"], 1.0)
        self.assertLess(grade_item(f03, f03["golden"].replace("about every", "about 16 times a day, every"))["score"], 1.0)


class TestUltra(unittest.TestCase):
    def test_scoring_is_all_or_nothing(self):
        ultra = [i for i in ITEMS if i["tier"] == "ultra"]
        self.assertGreaterEqual(len(ultra), 15)
        self.assertTrue(all(i.get("exact") for i in ultra))
        self.assertFalse(any(i.get("exact") for i in ITEMS if i["tier"] != "ultra"))
        g = dict(BY_ID["E10"]["golden"], first_payment=1.0)
        r = grade_item(BY_ID["E10"], json.dumps(g))
        self.assertEqual((r["score"], r["partial"]), (0.0, 0.75))

    def test_best_order_is_unique(self):
        from suite.ultra_efg import E11_BEST, best_orders
        first, second = best_orders()[:2]
        self.assertEqual(first[1], E11_BEST)
        self.assertGreater(first[0], second[0])

    def test_schedule_checker(self):
        from suite.ultra_efg import F09_OPT, F09_START, f09_makespan
        self.assertEqual(f09_makespan(F09_START), F09_OPT)
        self.assertIsNone(f09_makespan(dict(F09_START, T11=22)))  # starts before a predecessor ends
        self.assertIsNone(f09_makespan(dict(F09_START, T6=2)))  # needs more workers than there are
        self.assertEqual(f09_makespan(dict(F09_START, T11=24)), F09_OPT + 1)

    def test_logic_puzzle_has_all_three_answers(self):
        from suite.ultra_efg import g08_worlds
        self.assertGreater(len(g08_worlds()), 1)
        self.assertEqual(set(BY_ID["G08"]["golden"]["answers"]), {"TRUE", "FALSE", "UNDETERMINED"})

    def test_question_set_choice(self):
        import run
        self.assertEqual(run.parse_tiers("all"), ["core", "hard", "ultra"])
        self.assertEqual(run.parse_tiers("Ultra, core"), ["core", "ultra"])
        self.assertIsNone(run.tier_error("core hard"))
        self.assertIsNotNone(run.tier_error("medium"))
        self.assertIsNotNone(run.tier_error(""))

    def test_older_results_keep_their_suite_hash(self):
        """Every earlier question set stays recognisable, so old results can be refreshed."""
        from suite import history
        self.assertIn("a04fa3c3e0edbbe3", history.V1_SUITE_HASHES)  # core + hard, before ultra existed
        self.assertIn("98f24da963015514", history.V1_SUITE_HASHES)  # all three tiers


class TestExtraction(unittest.TestCase):
    def test_json_variants(self):
        self.assertEqual(extract_json('{"a":1}'), ({"a": 1}, "strict"))
        self.assertEqual(extract_json('Sure:\n```json\n{"a":1}\n```\nDone')[1], "fenced")
        self.assertEqual(extract_json('<think>{"a":0}</think>Result {"a": 2} ok')[0], {"a": 2})
        self.assertEqual(extract_json('draft {"a":1} final {"a":3}')[0], {"a": 3})
        self.assertEqual(extract_json('{"s":"a } b","a":4}')[0]["a"], 4)
        self.assertEqual(extract_json("nothing here"), (None, "none"))

    def test_code_selection_prefers_last_matching_block(self):
        t = "```python\ndef f(): return 1\n```\nfixed:\n```python\ndef f(): return 2\n```"
        self.assertIn("return 2", extract_code(t, "python", ["def f"]))
        self.assertIsNone(extract_code("```js\nx\n```", "python", ["def f"]))

    def test_paths_and_numbers(self):
        o = {"parts": [{"part": "X", "v": 1}, {"part": "Y", "v": 2}]}
        self.assertEqual(resolve(o, "parts[part=y].v"), 2)
        self.assertEqual(to_num("$1,234.50"), 1234.5)
        self.assertIsNone(to_num(True))


class TestSuiteShape(unittest.TestCase):
    def test_counts_and_ids(self):
        self.assertGreaterEqual(len(ITEMS), 50)
        for it in ITEMS:
            self.assertRegex(it["id"], r"^[A-G]\d\d$")
            self.assertTrue(it["prompt"].strip())


class TestLeaderboard(unittest.TestCase):
    @staticmethod
    def summary(model, scores, notes=None, conc=1, toks=100, items=("A01",)):
        runs = [{"overall": v, "tiers": {"core": v, "hard": v}, "completion_tokens": toks, "wall_clock_s": 60.0,
                 "errors": 0, "truncated": 0} for v in scores]
        return (model, {"meta": {"model": model, "effort": "high", "notes": notes, "suite_hash": "x", "grader": "g",
                                 "settings": {"concurrency": conc}},
                        "runs": runs, "items": {i: {} for i in items}, "n_items": len(items)})

    def test_pools_matching_sessions_and_ranks(self):
        from lqg.report import leaderboard_rows, leaderboard_warnings
        s = self.summary
        rows = leaderboard_rows([s("a", [80.0, 90.0]), s("b", [95.0]), s("a", [70.0])])
        self.assertEqual([(r["rank"], r["model"], r["score"], r["n_runs"], r["sessions"]) for r in rows],
                         [(1, "b", 95.0, 1, 1), (2, "a", 80.0, 3, 2)])
        self.assertEqual(rows[1]["scores"], [80.0, 90.0, 70.0])
        self.assertEqual(leaderboard_warnings(rows), [])

    def test_does_not_pool_different_configurations(self):
        from lqg.report import leaderboard_rows, leaderboard_warnings
        s = self.summary
        rows = leaderboard_rows([s("a", [80.0], "Q4"), s("a", [80.0], "Q8"), s("a", [80.0], "Q4", conc=4),
                                 s("a", [70.0], "Q4", items=("A01", "A02"))])
        self.assertEqual([r["rank"] for r in rows], [1, 1, 1, 4])
        self.assertEqual(len(leaderboard_warnings(rows)), 2)


class TestClaudeCode(unittest.TestCase):
    @staticmethod
    def result(**k):
        return json.dumps({"result": "42", "stop_reason": "end_turn", "num_turns": 1, "is_error": False, "duration_api_ms": 1500,
                           "usage": {"input_tokens": 2, "cache_creation_input_tokens": 600, "output_tokens": 50,
                                     "output_tokens_details": {"thinking_tokens": 20}},
                           "modelUsage": {"claude-x": {"outputTokens": 50}}, **k})

    def test_result_is_converted(self):
        from lqg.claude_code import parse
        r = parse(self.result())
        self.assertEqual((r["answer"], r["finish_reason"], r["prompt_tokens"], r["completion_tokens"], r["reasoning_tokens"],
                          r["served_model"], r["elapsed_s"]), ("42", "stop", 602, 50, 20, "claude-x", 1.5))

    def test_continued_answer_counts_as_token_limit(self):
        from lqg.claude_code import parse
        r = parse(self.result(num_turns=3), max_tokens=30)
        self.assertEqual((r["answer"], r["finish_reason"], r["completion_tokens"]), ("", "length", 30))

    def test_errors(self):
        from lqg.claude_code import PlanLimit, parse
        with self.assertRaises(PlanLimit):
            parse(self.result(is_error=True, result="You've hit your session limit"))
        with self.assertRaises(PlanLimit):
            parse(self.result(is_error=True, api_error_status=429, result=""))
        with self.assertRaises(OSError):
            parse(self.result(is_error=True, result="model not found"))
        with self.assertRaises(OSError):
            parse("", "crashed")


class TestNotification(unittest.TestCase):
    def test_targets(self):
        from lqg.notify import parse_target, target_error
        self.assertEqual(parse_target(" my-topic_1 "), ("https://ntfy.sh/", "my-topic_1"))
        self.assertEqual(parse_target("http://box:8080/sub/abc/"), ("http://box:8080/sub/", "abc"))
        self.assertEqual(parse_target("ntfy.example.net/abc"), ("https://ntfy.example.net/", "abc"))
        for off in (None, "", "none"):
            self.assertIsNone(parse_target(off))
        for bad in ("two words", "https://ntfy.sh/", "ftp://x/abc", "a" * 65):
            self.assertIsNotNone(target_error(bad))

    def test_unreachable_server_is_reported_not_raised(self):
        from lqg.notify import send
        self.assertIsNotNone(send(("http://127.0.0.1:9/", "abc"), "t", "m"))


class TestAveraging(unittest.TestCase):
    RUNS = [0.0, 1.0, 0.0]  # median 0, average 1/3

    def make(self):
        from lqg.report import summarize
        it = {"A01": {"category": "A. X", "title": "t", "kind": "json", "tier": "ultra"}}
        scores = {"grader": "g", "suite_hash": "h", "items": it,
                  "runs": [{"run": k, "items": {"A01": {"score": v}}} for k, v in enumerate(self.RUNS, 1)]}
        resp = [{"run": k, "id": "A01", "answer": "x", "elapsed_s": 1, "completion_tokens": c} for k, c in ((1, 10), (2, 20), (3, 900))]
        meta = {"model": "m", "effort": "high", "n_runs": 3, "settings": {"concurrency": 1},
                "run_timing": [{"run": k, "wall_clock_s": w} for k, w in ((1, 60.0), (2, 61.0), (3, 6000.0))]}
        return summarize(meta, resp, scores)

    def test_scores_and_usage_are_averaged(self):
        from lqg.report import avg
        S = self.make()
        for a in (S["overall"], S["balanced"], S["per_tier"]["ultra"], S["per_category"]["A. X"]):
            self.assertAlmostEqual(avg(a), 100 / 3)
            self.assertNotIn("median", a)
        self.assertAlmostEqual(avg(S["items"]["A01"]), 1 / 3)
        self.assertAlmostEqual(avg(S["usage"]["wall_clock_s"]), 6121 / 3)
        self.assertAlmostEqual(avg(S["usage"]["completion_tokens"]), 310)

    def test_every_output_shows_the_average(self):
        from lqg import report, visual
        S = self.make()
        rows = report.leaderboard_rows([("m", S)])
        self.assertAlmostEqual(rows[0]["score"], 100 / 3)
        self.assertAlmostEqual(rows[0]["tiers"]["ultra"], 100 / 3)
        self.assertAlmostEqual(rows[0]["tokens"], 310)
        self.assertAlmostEqual(rows[0]["time_s"], 6121 / 3)
        for text in (report.render_report(S), report.render_comparison([("m", S)]), report.render_leaderboard(rows),
                     report.terminal_summary(S), visual.result_card_svg(S), visual.comparison_card_svg([("m", S)]),
                     visual.leaderboard_card_svg(rows)):
            self.assertIn("33.3", text)
            self.assertIn("310", text)
            self.assertNotIn("median", text.lower())

    def test_leaderboard_heat_map(self):
        from lqg import report, visual
        row = report.leaderboard_rows([("m", self.make())])[0]
        self.assertAlmostEqual(row["categories"]["A. X"], 100 / 3)
        rows = [dict(row, categories={"A. X": v}) for v in (89.96, 89.94, 0.0, None)]
        svg = visual.leaderboard_card_svg(rows)
        fills = [visual.HEAT[0][1], visual.HEAT[1][1], visual.HEAT[-1][1]]
        for f in fills:  # one legend swatch and one cell each; colour follows the displayed (rounded) score
            self.assertEqual(svg.count(f'fill="{f}"'), 2)
        self.assertIn("## Score by category", report.render_leaderboard(rows))

    def test_leaderboard_shows_notes_in_full(self):
        import re
        from lqg import report, visual
        row = report.leaderboard_rows([("m", self.make())])[0]
        note = " ".join(f"word{i}" for i in range(60)) + " " + "x" * 200
        svg = visual.leaderboard_card_svg([dict(row, notes=note), dict(row, notes="")])
        text = "".join(re.findall(r">([^<]*)</text>", svg)).replace(" ", "")
        self.assertIn(note.replace(" ", ""), text)

    def test_summaries_saved_with_medians_are_averaged_too(self):
        from lqg.report import avg
        self.assertAlmostEqual(avg({"median": 0.0, "runs": [0.0, 11.1, 0.0]}), 3.7)

    def test_tied_runs_are_drawn_apart(self):
        import re
        from lqg.visual import _dots
        pos = [tuple(re.findall(r'c[xy]="([\d.]+)"', d)) for d in _dots([100, 150, 100], 50, 34, 5)]
        self.assertEqual(len(set(pos)), 3)
        self.assertEqual(sorted(float(x) for x, _ in pos), [100, 100, 150])


class TestTokenLimit(unittest.TestCase):
    def test_limit_status(self):
        from lqg.report import limit_status as ls
        self.assertEqual(ls({"answer": "", "reasoning": "hmm", "finish_reason": "length"}), "no_answer")
        self.assertEqual(ls({"answer": "<think>still going", "finish_reason": "length"}), "no_answer")
        self.assertEqual(ls({"answer": '{"a": 1', "finish_reason": "length"}), "cut_off")
        self.assertEqual(ls({"answer": "", "finish_reason": "stop"}), "empty")
        self.assertIsNone(ls({"answer": "ok", "finish_reason": "stop"}))
        self.assertIsNone(ls({"answer": "", "error": "timeout"}))


class TestToolCalls(unittest.TestCase):
    QWEN = '<tool_call>\n<function=Bash>\n<parameter=command>\nls\n</parameter>\n</function>\n</tool_call>'

    def test_detection(self):
        from lqg.report import tool_call as tc
        for text, name in ((self.QWEN, "Bash"), ('<tool_call>{"name": "run_python", "arguments": {}}</tool_call>', "run_python"),
                           ('[TOOL_CALLS][{"name": "calc", "arguments": {}}]', "calc"), ('{"name": "calc", "arguments": {"x": 1}}', "calc"),
                           ('<function_calls><invoke name="bash">', "bash"), ("<|tool_call|>", "unnamed tool"),
                           ("<｜tool▁calls▁begin｜>", "unnamed tool"), ("<think>hm</think>" + self.QWEN, "Bash")):
            self.assertEqual(tc({"answer": text, "finish_reason": "stop"}), name, text)
        self.assertEqual(tc({"answer": "", "finish_reason": "tool_calls", "tool_calls": ["a", "b", "a"]}), "a, b")
        self.assertEqual(tc({"answer": "", "finish_reason": "tool_calls"}), "unnamed tool")
        for text in ("", "42", '{"name": "Ames", "points": 3}', "```xml\n" + self.QWEN + "\n```", "<think>" + self.QWEN + "</think>42"):
            self.assertIsNone(tc({"answer": text, "finish_reason": "stop"}), text)
        self.assertIsNone(tc({"answer": self.QWEN, "error": "timeout"}))

    def test_no_correct_answer_is_flagged(self):
        from lqg.extract import tool_markup
        for iid, it in BY_ID.items():
            self.assertIsNone(tool_markup(golden_text(it)), iid)

    def test_client_keeps_calls_the_server_parsed(self):
        from unittest import mock
        from lqg import client
        data = {"choices": [{"message": {"content": None, "tool_calls": [{"function": {"name": "bash", "arguments": "{}"}}]},
                             "finish_reason": "tool_calls"}]}
        with mock.patch.object(client, "_req", return_value=data):
            r = client.chat("http://x/v1", "m", "hi")
        self.assertEqual((r["answer"], r["tool_calls"]), ("", ["bash"]))

    def test_shown_in_report_comparison_and_images(self):
        from lqg import report, visual
        items = {"A01": {"category": "A. Electrical", "tier": "core", "title": "t"}}
        scores = {"items": items, "suite_hash": "x", "grader": "g", "runs": [{"run": n, "items": {"A01": {"score": 1.0 - n + 1}}} for n in (1, 2)]}
        resp = [{"run": 1, "id": "A01", "answer": "ok", "finish_reason": "stop"},
                {"run": 2, "id": "A01", "answer": self.QWEN, "finish_reason": "stop"}]
        S = report.summarize({"model": "m", "settings": {}}, resp, scores)
        self.assertEqual(S["usage"]["tool_calls"]["runs"], [0, 1])
        self.assertEqual(S["tool_attempts"], [{"run": 2, "id": "A01", "tool": "Bash", "score": 0.0}])
        self.assertIn("| A01 | 2 | Bash | 0.00 |", report.render_report(S))
        self.assertIn("A01 run 2: Bash", report.terminal_summary(S))
        self.assertIn("1 tool-call attempt<", visual.result_card_svg(S))
        old = json.loads(json.dumps(S))  # a summary written before tool calls were counted
        del old["usage"]["tool_calls"], old["tool_attempts"]
        for r in old["runs"]:
            del r["tool_calls"]
        self.assertIn("| Tried to call a tool | **1** <sub>0 · 1</sub> | — |", report.render_comparison([("a", S), ("b", old)]))
        self.assertIn("Tool calls", visual.comparison_card_svg([("a", S), ("b", old)]))
        self.assertEqual([report.leaderboard_rows([("a", s)])[0]["tool_calls"] for s in (S, old)], [1, None])


class TestQuestionUpdate(unittest.TestCase):
    """Rewording a question: old results can tell which answers are stale, and refresh asks only those."""
    V1 = "98f24da963015514"

    def _result(self, d, meta_extra):
        import run
        os.makedirs(d)
        meta = {"label": os.path.basename(d), "model": "m", "effort": None, "n_runs": 2, "notes": None,
                "settings": {"max_tokens": 100, "temperature": 0, "seed": 1, "timeout": 5, "concurrency": 1, "extra_body": None},
                "only": ["A16", "B05", "B07"], "tiers": None, "grader": "lqg-1.0", "run_timing": [], **meta_extra}
        with open(os.path.join(d, "meta.json"), "w") as f:
            json.dump(meta, f)
        with open(os.path.join(d, "responses.jsonl"), "w") as f:
            for run_ in (1, 2):
                for iid in meta["only"]:
                    f.write(json.dumps({"run": run_, "id": iid, "answer": golden_text(BY_ID[iid]), "error": None}) + "\n")
        return run, meta

    def test_a16_accepts_either_rounding(self):
        it = BY_ID["A16"]
        for code, ok in ((3633, True), (3634, True), (3635, False), (3632, False)):
            g = dict(it["golden"], code_at_80c=code)
            check = [c for c in grade_item(it, json.dumps(g))["checks"] if "code_at_80c" in c["check"]][0]
            self.assertIs(check["ok"], ok, code)

    def test_empty_answer_says_so(self):
        res = grade_item(BY_ID["F08"], "")
        self.assertEqual(res["score"], 0)
        self.assertTrue(all(c["got"].startswith("no answer found") for c in res["checks"] if not c["ok"]))

    def test_changed_questions(self):
        import run
        self.assertEqual(run.changed_questions({"suite_hash": self.V1}, ITEMS), ["B05", "B07"])
        self.assertEqual(run.changed_questions({"suite_hash": "a04fa3c3e0edbbe3"}, ITEMS), ["B05", "B07"])
        self.assertEqual(run.changed_questions({"prompt_hashes": run.prompt_hashes(ITEMS)}, ITEMS), [])
        self.assertIsNone(run.changed_questions({"suite_hash": "0000000000000000"}, ITEMS))

    def test_stale_result_keeps_its_old_suite_id(self):
        import tempfile
        with tempfile.TemporaryDirectory() as t:
            d = os.path.join(t, "r")
            run, _ = self._result(d, {"suite_hash": self.V1})
            S = run.grade_dir(d, 2)
            self.assertEqual(S["meta"]["suite_hash"], self.V1)
            with open(os.path.join(d, "scores.json")) as f:
                self.assertEqual(json.load(f)["changed_questions"], ["B05", "B07"])

    def test_refresh_asks_only_the_reworded_questions(self):
        import tempfile
        from unittest import mock
        from suite import suite_hash
        with tempfile.TemporaryDirectory() as t:
            d = os.path.join(t, "r")
            run, _ = self._result(d, {"suite_hash": self.V1})
            seen = []
            with mock.patch.object(run, "cmd_run", lambda ra: seen.append(ra)):
                run.cmd_refresh(run.build_parser().parse_args(["refresh", d]))
            self.assertEqual(len(seen), 1)
            self.assertEqual((seen[0].resume, seen[0].refresh, seen[0].ntfy), (d, True, "none"))
            with open(os.path.join(d, "responses.jsonl")) as f:
                self.assertEqual({json.loads(x)["id"] for x in f}, {"A16"})
            with open(os.path.join(d, "responses_superseded.jsonl")) as f:
                self.assertEqual(sorted(json.loads(x)["id"] for x in f), ["B05", "B05", "B07", "B07"])
            with open(os.path.join(d, "meta.json")) as f:
                meta = json.load(f)
            items = [BY_ID[i] for i in ("A16", "B05", "B07")]
            self.assertEqual(meta["suite_hash"], suite_hash(items))
            self.assertEqual(meta["refreshed"][0]["asked_again"], ["B05", "B07"])
            self.assertEqual(run.changed_questions(meta, items), [])


class TestRunTiming(unittest.TestCase):
    """A run stopped part-way and resumed keeps the time it had already spent."""

    def test_time_before_a_stop_is_kept(self):
        import tempfile
        import time
        from unittest import mock
        import run
        from lqg import claude_code
        ids = ["A01", "A03", "A04", "A05"]
        calls = []

        def fake(model, prompt, **k):
            if prompt == "Reply with OK.":  # the login check before a run
                return {"answer": "OK", "served_model": model}
            calls.append(1)
            if stop_after and len(calls) > stop_after:
                raise KeyboardInterrupt  # the user pressing Ctrl-C mid-run
            time.sleep(0.3)
            iid = next(i for i in ids if run.prompt_text(BY_ID[i]) == prompt)
            return {"answer": golden_text(BY_ID[iid]), "finish_reason": "stop", "completion_tokens": 5, "elapsed_s": 0.3}

        with tempfile.TemporaryDirectory() as t, mock.patch.object(claude_code, "chat", fake):
            stop_after = 2
            a = run.build_parser().parse_args(["run", "--url", "claude-code", "--model", "claude-test", "--effort", "default",
                                               "--runs", "1", "--only", ",".join(ids), "--concurrency", "1", "--max-tokens", "100",
                                               "--notes", "", "--ntfy", "none", "--out", t, "--no-grade"])
            with self.assertRaises(KeyboardInterrupt):
                run.cmd_run(a)
            d = os.path.join(t, os.listdir(t)[0])
            with open(os.path.join(d, "meta.json")) as f:
                first = json.load(f)["run_timing"][0]
            self.assertEqual(first["segments"], 1)
            self.assertGreater(first["wall_clock_s"], 0.5)  # the two answers before the stop

            stop_after, calls[:] = 0, []
            run.cmd_run(run.build_parser().parse_args(["run", "--resume", d, "--ntfy", "none", "--no-grade"]))
            with open(os.path.join(d, "meta.json")) as f:
                total = json.load(f)["run_timing"][0]
            self.assertEqual(len(calls), 2)  # only the two unanswered questions
            self.assertEqual(total["segments"], 2)
            self.assertGreater(total["wall_clock_s"], first["wall_clock_s"] + 0.5)


class TestServices(unittest.TestCase):
    """Claude API, OpenAI API and Codex: requests are built right and answers come back in the common shape."""

    def test_claude_api_request(self):
        from lqg import claude_api
        b = claude_api.request("claude-opus-5-5", "q", "high", 65536)
        self.assertEqual((b["thinking"]["type"], b["output_config"], b["max_tokens"]), ("adaptive", {"effort": "high"}, 65536))
        self.assertNotIn("temperature", b)
        self.assertNotIn("output_config", claude_api.request("claude-opus-5-5", "q", None, 100))
        self.assertEqual(claude_api.request("claude-sonnet-5-5", "q", "none", 100)["thinking"], {"type": "between_tools"})
        self.assertEqual(claude_api.request("claude-haiku-5-5", "q", "none", 100)["thinking"], {"type": "disabled"})

    def test_claude_api_parse(self):
        from types import SimpleNamespace as NS
        from lqg import claude_api
        msg = NS(content=[NS(type="thinking", thinking="hmm"), NS(type="text", text='{"a": 1}')], stop_reason="max_tokens",
                 model="claude-opus-5-5", usage=NS(input_tokens=10, cache_creation_input_tokens=0, cache_read_input_tokens=5,
                                                     output_tokens=99, output_tokens_details=NS(thinking_tokens=80)))
        r = claude_api.parse(msg)
        self.assertEqual((r["answer"], r["reasoning"], r["finish_reason"], r["prompt_tokens"], r["completion_tokens"], r["reasoning_tokens"]),
                         ('{"a": 1}', "hmm", "length", 15, 99, 80))
        msg.stop_reason = "refusal"
        from lqg.report import limit_status
        self.assertEqual(limit_status(claude_api.parse(msg)), "refusal")

    def test_codex_command_switches_tools_off(self):
        from unittest import mock
        from lqg import codex
        with mock.patch("shutil.which", return_value="/usr/bin/codex"):
            cmd = codex.command("gpt-x", "high")
            self.assertNotIn("-m", codex.command(codex.DEFAULT_MODEL, None))
        for f in ("shell_tool", "unified_exec", "browser_use", "computer_use"):
            self.assertIn(f, cmd)
        self.assertIn("read-only", cmd)
        self.assertIn("--ignore-user-config", cmd)
        self.assertEqual(cmd[cmd.index("-m") + 1], "gpt-x")
        self.assertIn("model_reasoning_effort=high", cmd)

    def test_codex_parse(self):
        from lqg import codex
        from lqg.claude_code import PlanLimit
        ev = lambda *xs: "\n".join(json.dumps(x) for x in xs)
        done = {"type": "turn.completed", "usage": {"input_tokens": 50, "cached_input_tokens": 0, "output_tokens": 30, "reasoning_output_tokens": 20}}
        out = ev({"type": "thread.started", "thread_id": "t"}, {"type": "item.completed", "item": {"id": "0", "type": "reasoning", "text": "think"}},
                 {"type": "item.completed", "item": {"id": "1", "type": "agent_message", "text": "OK"}}, done)
        r = codex.parse(out, "", "gpt-x")
        self.assertEqual((r["answer"], r["reasoning"], r["completion_tokens"], r["reasoning_tokens"], r["served_model"]), ("OK", "think", 30, 20, "gpt-x"))
        with self.assertRaisesRegex(OSError, "tools"):
            codex.parse(ev({"type": "item.completed", "item": {"type": "command_execution", "command": "python3"}},
                           {"type": "item.completed", "item": {"type": "agent_message", "text": "42"}}, done))
        with self.assertRaises(PlanLimit):
            codex.parse(ev({"type": "turn.failed", "error": {"message": "You've hit your usage limit."}}))
        with self.assertRaises(codex.NotReady):
            codex.parse("", "Error: Not logged in. Run `codex login` or set CODEX_API_KEY.")

    def test_openai_token_field_and_rate_limits(self):
        import io
        import urllib.error
        from unittest import mock
        from lqg import client
        from lqg.claude_code import PlanLimit
        ok = {"choices": [{"message": {"content": "hi"}, "finish_reason": "stop"}], "usage": {"completion_tokens": 3}, "model": "gpt-x"}
        busy = urllib.error.HTTPError("u", 429, "Too Many Requests", {"retry-after": "1"}, io.BytesIO(b'{"error":{"type":"rate_limit"}}'))
        sent = []
        replies = [busy, ok]

        def fake(url, body=None, api_key=None, timeout=30):
            sent.append(body)
            r = replies.pop(0)
            if isinstance(r, Exception):
                raise r
            return r
        with mock.patch.object(client, "_req", fake), mock.patch.object(client.time, "sleep") as slept:
            r = client.chat(client.OPENAI_URL, "gpt-x", "q", max_tokens=100, temperature=None, token_field="max_completion_tokens")
        self.assertEqual(r["answer"], "hi")
        self.assertEqual(slept.call_count, 1)
        self.assertEqual(sent[-1]["max_completion_tokens"], 100)
        self.assertNotIn("max_tokens", sent[-1])
        self.assertNotIn("temperature", sent[-1])
        broke = urllib.error.HTTPError("u", 429, "Too Many Requests", {}, io.BytesIO(b'{"error":{"code":"insufficient_quota"}}'))
        with mock.patch.object(client, "_req", side_effect=broke), self.assertRaises(PlanLimit):
            client.chat(client.OPENAI_URL, "gpt-x", "q")

    def test_runs_through_each_service(self):
        """A short run through each service, with the service itself faked: settings, labels and answers land right."""
        import tempfile
        from unittest import mock
        import run
        from lqg import claude_api, client, codex, report
        ids = ["A01", "A03"]

        def answer(prompt):
            iid = next(i for i in ids if run.prompt_text(BY_ID[i]) == prompt) if prompt != "Reply with OK." else None
            return golden_text(BY_ID[iid]) if iid else "OK"

        def rec(prompt, model):
            return {"answer": answer(prompt), "reasoning": "", "finish_reason": "stop", "prompt_tokens": 9, "completion_tokens": 5,
                    "reasoning_tokens": None, "served_model": model, "system_fingerprint": None, "elapsed_s": 0.1}

        cases = {
            "claude-api": [mock.patch.object(claude_api, "list_models", lambda key=None: ["claude-opus-5-5"]),
                           mock.patch.object(claude_api, "chat", lambda m, p, **k: rec(p, m))],
            "codex": [mock.patch.object(codex, "chat", lambda m, p, **k: rec(p, m))],
            "openai": [mock.patch.object(client, "probe", lambda c, key=None: (client.OPENAI_URL, [{"id": "gpt-x"}, {"id": "text-embedding-3"}])),
                       mock.patch.object(client, "chat", lambda base, m, p, **k: dict(rec(p, m), token_field=k.get("token_field")))],
        }
        for url, patches in cases.items():
            with self.subTest(url), tempfile.TemporaryDirectory() as t:
                for p_ in patches:
                    p_.start()
                try:
                    args = ["run", "--url", url, "--effort", "default", "--runs", "1", "--only", ",".join(ids), "--concurrency", "1",
                            "--max-tokens", "100", "--notes", "", "--ntfy", "none", "--out", t, "--no-grade", "--api-key", "k"]
                    if url == "codex":
                        args += ["--model", "gpt-x"]
                    run.cmd_run(run.build_parser().parse_args(args))
                finally:
                    mock.patch.stopall()
                d = os.path.join(t, os.listdir(t)[0])
                with open(os.path.join(d, "meta.json")) as f:
                    meta = json.load(f)
                with open(os.path.join(d, "responses.jsonl")) as f:
                    rows = [json.loads(x) for x in f]
                self.assertEqual(meta["provider"], url)
                self.assertIsNone(meta["settings"]["temperature"])
                self.assertEqual(sorted(r["id"] for r in rows if not r["error"]), ids)
                self.assertTrue(report.provider_label(url))
                if url == "openai":
                    self.assertEqual(meta["model"], "gpt-x")
                    self.assertEqual(meta["settings"]["token_field"], "max_completion_tokens")
                    self.assertEqual(rows[0]["token_field"], "max_completion_tokens")


class TestServerDefaults(unittest.TestCase):
    def test_model_server_run_sends_no_sampling_fields_by_default(self):
        """Unless asked, nothing is sent that would override the server's sampling settings."""
        import tempfile
        from unittest import mock
        import run
        from lqg import client
        ids = ["A01"]
        sent = []

        def fake_req(url, body=None, api_key=None, timeout=30):
            if body is None:  # the /props read, not a question
                raise OSError("no props")
            sent.append(body)
            return {"choices": [{"message": {"content": golden_text(BY_ID["A01"])}, "finish_reason": "stop"}], "usage": {"completion_tokens": 5}, "model": "m"}
        with tempfile.TemporaryDirectory() as t, \
                mock.patch.object(client, "probe", lambda c, key=None: ("http://127.0.0.1:1/v1", [{"id": "m"}])), \
                mock.patch.object(client, "_req", fake_req):
            run.cmd_run(run.build_parser().parse_args(["run", "--url", "127.0.0.1", "--port", "1", "--effort", "default", "--runs", "1",
                                                       "--only", "A01", "--concurrency", "1", "--max-tokens", "100", "--notes", "",
                                                       "--ntfy", "none", "--out", t, "--no-grade"]))
            d = os.path.join(t, os.listdir(t)[0])
            with open(os.path.join(d, "meta.json")) as f:
                st = json.load(f)["settings"]
        self.assertEqual(len(sent), 1)
        for k in ("temperature", "seed", "top_p", "top_k", "reasoning_effort"):
            self.assertNotIn(k, sent[0])
        self.assertEqual(sent[0]["max_tokens"], 100)
        self.assertIsNone(st["temperature"])
        self.assertIsNone(st["seed"])


class TestServerSampling(unittest.TestCase):
    def test_sampling_recorded_at_start_and_on_resume(self):
        """The server's default sampling is saved when a run starts and again when it resumes."""
        import tempfile
        from unittest import mock
        import run
        from lqg import client, report
        props = {"temperature": 1.0, "top_k": 20, "top_p": 0.949999988079071, "min_p": 0.0, "repeat_penalty": 1.0}
        calls = {"n": 0}

        def fake_req(url, body=None, api_key=None, timeout=30):
            if url.endswith("/props"):
                return {"build_info": "test-engine 1", "default_generation_settings": {"params": dict(props)}}
            calls["n"] += 1
            if 2 <= calls["n"] <= 4:  # the second question fails all 3 tries, as if the server went down
                raise OSError("down")
            return {"choices": [{"message": {"content": golden_text(BY_ID["A01"])}, "finish_reason": "stop"}],
                    "usage": {"completion_tokens": 5}, "model": "m"}
        with tempfile.TemporaryDirectory() as t, \
                mock.patch.object(client, "probe", lambda c, key=None: ("http://127.0.0.1:1/v1", [{"id": "m"}])), \
                mock.patch.object(client, "_req", fake_req), mock.patch.object(run.time, "sleep", lambda s: None), \
                mock.patch.object(run.privacy, "save_endpoint", lambda *x: None), \
                mock.patch.object(run.privacy, "load_endpoints", lambda: {}):
            run.cmd_run(run.build_parser().parse_args(["run", "--url", "127.0.0.1", "--port", "1", "--effort", "default", "--runs", "1",
                                                       "--only", "A01,A02", "--concurrency", "1", "--max-tokens", "100", "--notes", "",
                                                       "--ntfy", "none", "--out", t, "--no-grade"]))
            d = os.path.join(t, os.listdir(t)[0])
            props["temperature"] = 0.7  # the profile changed while the run was stopped
            run.cmd_run(run.build_parser().parse_args(["run", "--resume", d, "--url", "127.0.0.1", "--port", "1",
                                                       "--ntfy", "none", "--no-grade"]))
            with open(os.path.join(d, "meta.json")) as f:
                m = json.load(f)
        ss = m["server_sampling"]
        self.assertEqual([e["when"] for e in ss], ["start", "resume"])
        self.assertEqual(ss[0]["params"]["top_p"], 0.95)
        self.assertEqual(ss[0]["params"]["temperature"], 1.0)
        self.assertEqual(ss[1]["params"]["temperature"], 0.7)
        self.assertEqual(ss[1]["answers_so_far"], 1)
        self.assertEqual(ss[0]["engine"], "test-engine 1")
        self.assertIn("changed during the run", report.sampling_line(m))
        self.assertTrue(any("resume" in r[0] for r in report.model_details_rows(m)))

    def test_sampling_line(self):
        from lqg import report
        p = {"temperature": 1.0, "top_k": 20, "top_p": 0.95, "min_p": 0.0, "presence_penalty": 1.5}
        m = {"settings": {"temperature": None, "seed": None}, "server_sampling": [{"params": p}]}
        self.assertEqual(report.sampling_line(m, short=True), "temp 1.0 · top_k 20 · top_p 0.95 · presence 1.5 (server)")
        m["settings"]["temperature"] = 0
        self.assertIn("temp 0 (sent)", report.sampling_line(m))
        self.assertEqual(report.sampling_line({"settings": {}}, short=True), "server sampling defaults")
        self.assertEqual(report.sampling_line({"provider": "claude-code", "settings": {}}), "via Claude Code")


class TestCodexModels(unittest.TestCase):
    def test_codex_offers_a_numbered_list(self):
        """Codex models are listed from `codex debug models`, hidden ones left out, best first."""
        from unittest import mock
        import run
        from lqg import codex
        catalog = {"models": [
            {"slug": "gpt-b", "display_name": "GPT-B", "visibility": "list", "priority": 2,
             "supported_reasoning_levels": [{"effort": "low"}, {"effort": "high"}]},
            {"slug": "gpt-hidden", "display_name": "Hidden", "visibility": "hide", "priority": 0},
            {"slug": "gpt-a", "display_name": "GPT-A", "visibility": "list", "priority": 1,
             "supported_reasoning_levels": [{"effort": "medium"}, {"effort": "xhigh"}]}]}
        done = mock.Mock(stdout=json.dumps(catalog), stderr="", returncode=0)
        with mock.patch.object(codex.shutil, "which", lambda x: "/usr/bin/codex"), \
                mock.patch.object(codex.subprocess, "run", lambda *x, **k: done):
            self.assertEqual([m["id"] for m in codex.list_models()], ["gpt-a", "gpt-b"])
            a = run.build_parser().parse_args(["run", "--url", "codex"])
            with mock.patch.object(run, "ask", lambda *x, **k: "2"):
                self.assertEqual(run.pick_service_model(a, "codex"), "gpt-b")
            self.assertEqual(a.service_efforts, ["low", "high"])
            with mock.patch.object(run, "ask", lambda *x, **k: "3"):
                self.assertEqual(run.pick_service_model(a, "codex"), codex.DEFAULT_MODEL)

    def test_codex_falls_back_to_typing_a_name(self):
        from unittest import mock
        import run
        from lqg import codex
        bad = mock.Mock(stdout="not json", stderr="", returncode=1)
        with mock.patch.object(codex.shutil, "which", lambda x: "/usr/bin/codex"), \
                mock.patch.object(codex.subprocess, "run", lambda *x, **k: bad), \
                mock.patch.object(run, "ask", lambda *x, **k: "gpt-typed"):
            a = run.build_parser().parse_args(["run", "--url", "codex"])
            self.assertEqual(run.pick_service_model(a, "codex"), "gpt-typed")


if __name__ == "__main__":
    unittest.main()

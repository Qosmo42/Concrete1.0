"""Tests of the design system (scripts/pbv/design.py) and of the field-parameter slots.

They need no Power BI Desktop. The tests marked 'CLI' compare against the OFFICIAL PBIR toolkit (powerbi-report-author) and are
skipped when it is not installed.
"""
import json
import os
import subprocess
import sys
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(ROOT, "scripts"))

from pbv import common  # noqa: E402
from pbv import design as d  # noqa: E402
import build_report as br  # noqa: E402

CLI = common.find_npm_cli("powerbi-report-author")
LAYOUT = os.path.join(ROOT, "templates", "validation-report", "layout.json")


def tokens():
    with open(LAYOUT, encoding="utf-8") as fh:
        return json.load(fh)["design"]


def cli_json(*args):
    p = subprocess.run([CLI, *args], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=90)
    return json.loads(p.stdout)


class TestTokens(unittest.TestCase):
    def test_template_tokens_are_valid(self):
        self.assertEqual(d.validate_tokens(tokens()), [])

    def test_rejects_missing_and_malformed_values(self):
        t = tokens()
        t["colors"] = dict(t["colors"], primary="navy")
        del t["colors"]["ink"]
        t["fonts"] = {"body": "Segoe UI"}
        t["dataColors"] = ["#FFF"]
        problems = " | ".join(d.validate_tokens(t))
        for needle in ("primary", "ink", "heading", "mono", "dataColors"):
            self.assertIn(needle, problems)
        with self.assertRaises(ValueError):
            d.Design(t)

    def test_no_brand_in_the_default_design(self):
        # The shipped design must stay generic. The names to avoid live in the maintainer's LOCAL, unversioned list
        # (work/denylist.txt) so they never appear in the public repository; without that file the test is skipped.
        deny = os.path.join(ROOT, "work", "denylist.txt")
        if not os.path.exists(deny):
            self.skipTest("no local denylist (work/denylist.txt)")
        with open(deny, encoding="utf-8") as fh:
            terms = [x.strip().lower() for x in fh if x.strip() and not x.startswith("#")]
        t = tokens()
        text = " ".join([t.get("name", "")] + list(t.get("fonts", {}).values())).lower()
        for term in terms:
            self.assertNotIn(term, text, "a customer/employer name is in the design tokens")


class TestEncoders(unittest.TestCase):
    def test_shapes_of_literals(self):
        self.assertEqual(d.color("#1F3A5F"), {"solid": {"color": {"expr": {"Literal": {"Value": "'#1F3A5F'"}}}}})
        self.assertEqual(d.num(28), {"expr": {"Literal": {"Value": "28D"}}})
        self.assertEqual(d.num(0.5), {"expr": {"Literal": {"Value": "0.5D"}}})
        self.assertEqual(d.integer(8), {"expr": {"Literal": {"Value": "8L"}}})
        self.assertEqual(d.boolean(True), {"expr": {"Literal": {"Value": "true"}}})
        self.assertEqual(d.string("it's"), {"expr": {"Literal": {"Value": "'it''s'"}}})

    @unittest.skipUnless(CLI, "CLI: powerbi-report-author not installed")
    def test_same_as_the_official_codec(self):
        cases = [("color", "#1F3A5F", d.color("#1F3A5F")), ("string", "Segoe UI", d.string("Segoe UI")), ("number", "28", d.num(28)),
                 ("integer", "8", d.integer(8)), ("bool", "true", d.boolean(True)), ("bool", "false", d.boolean(False))]
        for kind, val, mine in cases:
            self.assertEqual(cli_json("expr", "encode", "--kind", kind, val)["data"], mine, f"{kind} {val}")


class TestDesignObjects(unittest.TestCase):
    def setUp(self):
        self.ds = d.Design(tokens())

    def test_card_has_no_own_padding(self):
        # regression: 'padding' belongs to the visual CONTAINER; on the card the official validator reports it as unknown
        for kind in ("value", "text"):
            self.assertNotIn("padding", self.ds.card(kind))
        self.assertIn("padding", self.ds.surface("t"))

    def test_value_card_has_accent_bar_and_text_card_does_not(self):
        self.assertIn("accentBar", self.ds.card("value"))
        self.assertNotIn("accentBar", self.ds.card("text"))

    def test_navigator_states_and_layout(self):
        n = self.ds.navigator(2)
        for obj in ("fill", "text"):
            self.assertEqual({e["selector"]["id"] for e in n[obj]}, {"default", "hover", "selected"})
        lay = n["layout"][0]["properties"]
        self.assertEqual(lay["rowCount"], d.integer(1))
        self.assertEqual(lay["columnCount"], d.integer(2))
        self.assertEqual(self.ds.navigator(3)["layout"][0]["properties"]["columnCount"], d.integer(3))

    def test_tables_fixed_or_grow(self):
        fixed = self.ds.table(columns="fixed")["columnHeaders"][0]["properties"]
        grow = self.ds.table(mono=True, columns="grow")["columnHeaders"][0]["properties"]
        self.assertEqual(fixed["columnAdjustment"], d.string("fixedWidth"))
        self.assertIn("defaultColumnWidth", fixed)
        self.assertEqual(grow["columnAdjustment"], d.string("growToFit"))
        self.assertNotIn("defaultColumnWidth", grow)
        # headers stay on one line: a long metric name used as a header must not make the header row tall
        self.assertEqual(fixed["wordWrap"], d.boolean(False))

    def test_single_column_name_table_wraps_long_text(self):
        # the metric name is shown in a one-column table because table cells wrap long text and the card cuts it with an ellipsis
        t = self.ds.table(columns="grow", big=True)
        self.assertEqual(t["values"][0]["properties"]["wordWrap"], d.boolean(True))
        self.assertEqual(t["values"][0]["properties"]["fontSize"], d.num(12))
        self.assertEqual(t["columnHeaders"][0]["properties"]["columnAdjustment"], d.string("growToFit"))
        self.assertNotEqual(t["values"][0]["properties"]["fontSize"], self.ds.table()["values"][0]["properties"]["fontSize"])

    def test_layout_uses_known_visual_types_and_stays_on_the_canvas(self):
        with open(LAYOUT, encoding="utf-8") as fh:
            layout = json.load(fh)
        known = {"band", "heading", "subheading", "note", "pageNav", "metricSlicer", "fieldSlicer", "metricValueCard", "metricNameCard",
                 "metricNameTable", "daxTable", "metricFieldsTable", "rowsTable"}
        for pg in layout["pages"]:
            for v in pg["visuals"]:
                self.assertIn(v["type"], known, f"{pg['id']}/{v['id']}")
                p = v["pos"]
                self.assertTrue(0 <= p["x"] and p["x"] + p["w"] <= layout["page"]["width"] and 0 <= p["y"] and p["y"] + p["h"] <= layout["page"]["height"],
                                f"{pg['id']}/{v['id']} leaves the page")
                self.assertTrue(all(p[k] % 8 == 0 for k in ("x", "y", "w", "h")) or v["id"] in ("heading", "subheading", "nav"),
                                f"{pg['id']}/{v['id']} is off the 8 px grid")

    def test_theme_is_consistent(self):
        th = self.ds.theme()
        self.assertEqual(th["name"], self.ds.theme_file_name())  # Power BI refuses a theme whose name differs from its file name
        self.assertTrue(th["name"].endswith(".json"))
        self.assertGreaterEqual(len(th["dataColors"]), 4)
        self.assertEqual(self.ds.theme_file_name(), d.Design(tokens()).theme_file_name())  # deterministic
        other = tokens()
        other["colors"]["accent"] = "#FF0000"
        self.assertNotEqual(d.Design(other).theme_file_name(), self.ds.theme_file_name())

    def test_band_ignores_text_and_texted_shapes_carry_it(self):
        self.assertNotIn("text", self.ds.shape("band", "ignored"))
        self.assertIn("text", self.ds.shape("heading", "Título"))
        self.assertNotIn("text", self.ds.shape("note"))  # no text given -> no text object

    def test_decorative_shapes_hide_their_title(self):
        t = self.ds.bare("Cabecera")["title"][0]["properties"]
        self.assertEqual(t["show"], d.boolean(False))

    def test_every_visual_has_alt_text(self):
        # screen readers: cards/tables take their title, decorative shapes their name
        self.assertEqual(self.ds.surface("Valor")["general"][0]["properties"]["altText"], d.string("Valor"))
        self.assertEqual(self.ds.surface("Valor", alt="Otro")["general"][0]["properties"]["altText"], d.string("Otro"))
        self.assertNotIn("general", self.ds.surface())  # nothing to say -> no empty alt text
        self.assertEqual(self.ds.bare("Cabecera")["general"][0]["properties"]["altText"], d.string("Cabecera"))

    def test_breakdown_notice_sits_under_the_breakdown_without_overlap(self):
        with open(LAYOUT, encoding="utf-8") as fh:
            layout = json.load(fh)
        vs = {v["id"]: v for v in layout["pages"][0]["visuals"]}
        table, note = vs["fields-table"]["pos"], vs["breakdown-note"]["pos"]
        self.assertEqual(vs["breakdown-note"]["type"], "note")
        self.assertGreaterEqual(note["y"], table["y"] + table["h"])  # below the table, never over it
        self.assertEqual((note["x"], note["w"]), (table["x"], table["w"]))
        self.assertLessEqual(note["y"] + note["h"], vs["metric-slicer"]["pos"]["y"] + vs["metric-slicer"]["pos"]["h"])
        self.assertIn("CALCULATE", vs["breakdown-note"]["text"])
        # the DAX card above must not touch the breakdown card
        dax = vs["dax-table"]["pos"]
        self.assertLessEqual(dax["y"] + dax["h"], table["y"])


class TestPageSizeAndHiddenPages(unittest.TestCase):
    def setUp(self):
        with open(LAYOUT, encoding="utf-8") as fh:
            self.layout = json.load(fh)
        self.tk = self.layout["design"]

    def test_scale_one_writes_what_it_always_wrote(self):
        one, plain = d.Design(self.tk, 1.0), d.Design(self.tk)
        for build in (lambda x: x.surface("t"), lambda x: x.card("value"), lambda x: x.table(), lambda x: x.shape("note", "x"), lambda x: x.navigator(2)):
            self.assertEqual(build(one), build(plain))
        self.assertEqual(one.radius, 8)
        self.assertEqual(one.card("value")["value"][0]["properties"]["fontSize"], d.num(32))

    def test_larger_page_scales_sizes_together(self):
        big = d.Design(self.tk, 1.5)
        self.assertEqual(big.radius, 12)
        self.assertEqual(big.card("value")["value"][0]["properties"]["fontSize"], d.num(48))
        self.assertEqual(big.table()["values"][0]["properties"]["fontSize"], d.num(15))
        self.assertEqual(big.table()["columnHeaders"][0]["properties"]["defaultColumnWidth"], d.num(255))
        self.assertEqual(big.shape("note", "x")["text"][1]["properties"]["fontSize"], d.num(13.5))
        pad = big.surface("t")["padding"][0]["properties"]
        self.assertEqual((pad["top"], pad["left"]), (d.num(9), d.num(18)))
        self.assertEqual(big.surface("t")["dropShadow"][0]["properties"]["shadowBlur"], d.num(12))

    def test_scale_must_be_sane(self):
        for bad in (0, -1, 0.1, 9, "2", None):
            with self.assertRaises(ValueError, msg=str(bad)):
                d.Design(self.tk, bad)

    def test_page_size_keeps_the_aspect_ratio(self):
        self.assertEqual(br.parse_page_size(None, 1280, 720), (1280, 720))
        self.assertEqual(br.parse_page_size("1920x1080", 1280, 720), (1920, 1080))
        self.assertEqual(br.parse_page_size("1600X900", 1280, 720), (1600, 900))
        for bad in ("1920x1200", "1024x768", "abc", "1920", "320x180", "7680x4320", "1920x1080x2"):
            with self.assertRaises(SystemExit, msg=bad):
                br.parse_page_size(bad, 1280, 720)

    def test_layout_declares_its_base_page_and_scales_to_whole_pixels(self):
        self.assertEqual((self.layout["page"]["width"], self.layout["page"]["height"]), (1280, 720))
        for pg in self.layout["pages"]:
            for v in pg["visuals"]:
                for key, val in v["pos"].items():
                    self.assertEqual(val * 1.5, int(val * 1.5), f"{pg['id']}/{v['id']}/{key} would not scale to a whole pixel at 1.5x")

    def test_only_the_landing_page_stays_in_the_tab_list(self):
        flags = [bool(p.get("hiddenInViewMode")) for p in self.layout["pages"]]
        self.assertFalse(flags[0], "the first page must stay visible (a report with no visible page is not verified)")
        self.assertTrue(any(flags[1:]))

    def test_navigator_lists_hidden_pages_only_when_asked(self):
        ds = d.Design(self.tk)
        self.assertNotIn("pages", ds.navigator(2))
        self.assertEqual(ds.navigator(2, True)["pages"][0]["properties"]["showHiddenPages"], d.boolean(True))


class TestTabOrder(unittest.TestCase):
    """The service walks tabOrder from the highest value down: the first visual in reading order must get the highest one."""

    def test_reading_order_gets_descending_tab_order_and_keeps_the_layers(self):
        for n in (1, 5, 11, 40):
            zs = [(i + 2) * 1000 for i in range(n)]  # what build_report assigns, in the layout's reading order
            tabs = [br.reading_tab_order(z, n) for z in zs]
            self.assertEqual(tabs, sorted(tabs, reverse=True), n)
            self.assertEqual(len(set(tabs)), n, "two visuals must not share a tab position")
            self.assertEqual(min(tabs), 2000)
            self.assertEqual(max(tabs), (n + 1) * 1000)
            self.assertTrue(all(t > 0 for t in tabs))

    def test_layout_lists_header_first_and_notes_last(self):
        with open(LAYOUT, encoding="utf-8") as fh:
            layout = json.load(fh)
        for pg in layout["pages"]:
            ids = [v["id"] for v in pg["visuals"]]
            self.assertEqual(ids[0], "band", pg["id"])
            self.assertEqual(ids[-1], "note", pg["id"])
            self.assertLess(ids.index("heading"), ids.index("nav"))
            self.assertLess(ids.index("nav"), min(i for i, x in enumerate(ids) if x.endswith(("slicer", "card", "table"))), "navigator before the content")
        first = [v["id"] for v in layout["pages"][0]["visuals"]]
        self.assertLess(first.index("fields-table"), first.index("breakdown-note"))  # the notice follows the table it explains


class TestRecordPageInitialState(unittest.TestCase):
    ROWS = [{"table": "A", "column": "c1", "label": "[A] c1"}, {"table": "A", "column": "c2", "label": "[A] c2"},
            {"table": "A", "column": "c3", "label": "[A] c3"}, {"table": "A", "column": "c4", "label": "[A] c4"},
            {"table": "B", "column": "d1", "label": "[B] d1"}]

    def test_preselects_several_fields_of_the_same_table(self):
        got = br.initial_record_fields(self.ROWS, 3)
        self.assertEqual([r["label"] for r in got], ["[A] c1", "[A] c2", "[A] c3"])
        self.assertEqual({r["table"] for r in got}, {"A"})   # related columns side by side, never a mix of tables

    def test_fewer_columns_than_requested_and_edge_cases(self):
        self.assertEqual([r["label"] for r in br.initial_record_fields([self.ROWS[4]], 3)], ["[B] d1"])
        self.assertEqual(br.initial_record_fields([], 3), [])
        self.assertEqual(len(br.initial_record_fields(self.ROWS, 0)), 1)  # always at least one

    def test_slicer_filter_stores_one_value_list_per_selected_value(self):
        # structure verified against a Desktop-authored report: Values = [[v1], [v2], ...]
        f = br.slicer_filter("Campos", "Nombre Campo", "Campo", ["'A'[c1]", "'A'[c2]"], ["[A] c1", "[A] c2"])["filter"]["Where"][0]
        self.assertEqual(len(f["Condition"]["In"]["Values"]), 2)
        meta = f["Annotations"]["filterExpressionMetadata"]
        self.assertEqual(len(meta["decomposedIdentities"]["values"]), 2)
        self.assertEqual([m["0"] for m in meta["valueMap"]], ["[A] c1", "[A] c2"])
        one = br.slicer_filter("Campos", "Nombre Campo", "Campo", "'A'[c1]", "[A] c1")["filter"]["Where"][0]
        self.assertEqual(len(one["Condition"]["In"]["Values"]), 1)   # the single-value form still works

    def test_literal_quotes_are_doubled_as_desktop_stores_them(self):
        self.assertEqual(br.q("'A'[c1]"), "'" + "''A''[c1]" + "'")

    def test_label_count_must_match(self):
        with self.assertRaises(AssertionError):
            br.slicer_filter("E", "h", "d", ["a", "b"], ["only one"])


class TestFieldParameterSlots(unittest.TestCase):
    def test_second_block_index_is_its_position_not_the_field_count(self):
        # evidence: a Desktop-authored report stores 'Campo 0/8' + 'Métricas 1/1' for 9 projections
        for n in (1, 2, 3, 8, 20):
            fp = br.field_param_slots("Campos Métrica", "Métricas", n)
            self.assertEqual([(x["index"], x["length"]) for x in fp], [(0, n), (1, 1)], f"n={n}")
            self.assertEqual(fp[0]["parameterExpr"]["Column"]["Property"], "Campo")
            self.assertEqual(fp[1]["parameterExpr"]["Column"]["Expression"]["SourceRef"]["Entity"], "Métricas")


@unittest.skipUnless(CLI, "CLI: powerbi-report-author not installed")
class TestAgainstTheOfficialCatalog(unittest.TestCase):
    """Every formatting object/property the design emits must exist in the official catalog (would have caught the card 'padding')."""

    cache = {}

    def known(self, visual, obj):
        key = (visual, obj)
        if key not in self.cache:
            r = cli_json("formatting", "describe-object", visual, obj)
            self.cache[key] = None if "error" in r else {k for k in r["data"] if not k.startswith("_")}
        return self.cache[key]

    def check(self, visual, objects, label):
        for obj, entries in objects.items():
            props = self.known(visual, obj)
            self.assertIsNotNone(props, f"{label}: '{obj}' is not a formatting object of {visual}")
            for e in entries:
                for p in e["properties"]:
                    self.assertIn(p, props, f"{label}: '{obj}.{p}' is unknown for {visual}")

    def test_everything_the_design_emits_exists(self):
        ds = d.Design(tokens())
        self.check("cardVisual", ds.card("value"), "card/value")
        self.check("cardVisual", ds.card("text"), "card/text")
        self.check("tableEx", ds.table(columns="fixed"), "table/fixed")
        self.check("tableEx", ds.table(mono=True, columns="grow"), "table/grow")
        self.check("tableEx", ds.table(columns="grow", big=True), "table/big")
        self.check("slicer", ds.slicer(), "slicer")
        self.check("pageNavigator", ds.navigator(2), "navigator")
        self.check("pageNavigator", ds.navigator(2, True), "navigator/hidden pages")
        big = d.Design(tokens(), 1.5)
        self.check("tableEx", big.table(columns="fixed"), "table/1.5x")
        self.check("cardVisual", big.card("value"), "card/1.5x")
        for role in ("band", "heading", "subheading", "note"):
            self.check("shape", ds.shape(role, "x"), f"shape/{role}")
        # shared container objects are described through any visual type
        self.check("tableEx", ds.surface("t"), "container/surface")
        self.check("shape", ds.bare("x"), "container/bare")


if __name__ == "__main__":
    unittest.main()

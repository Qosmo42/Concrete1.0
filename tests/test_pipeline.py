"""Unit/integration tests (stdlib unittest; no Power BI Desktop or credentials required).

Run: python tests/make_synthetic_model.py && python -m unittest discover -s tests -v
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(ROOT, "scripts"))

from pbv import common, dax, depgraph, tmdl  # noqa: E402
import audit_publish as ap  # noqa: E402
import build_validation_model as bvm  # noqa: E402
LF, CRLF, TAB = chr(10), chr(13) + chr(10), chr(9)

SYN = os.path.join(ROOT, "examples", "synthetic-model", "Synthetic.SemanticModel")


def tree(path):
    out = {}
    for r, _d, fs in os.walk(path):
        for f in fs:
            p = os.path.join(r, f)
            with open(p, "rb") as fh:
                out[os.path.relpath(p, path)] = hashlib.sha256(fh.read()).hexdigest()
    return out


def run(*args):
    env = dict(os.environ, PYTHONIOENCODING="utf-8")
    p = subprocess.run([sys.executable, *args], capture_output=True, env=env, cwd=ROOT)
    return p.returncode, p.stdout.decode("utf-8", "replace"), p.stderr.decode("utf-8", "replace")


@unittest.skipUnless(os.path.isdir(SYN), "run tests/make_synthetic_model.py first")
class TestParser(unittest.TestCase):
    def setUp(self):
        self.model = tmdl.load_model(os.path.join(SYN, "definition"))

    def test_counts(self):
        self.assertEqual({t["name"] for t in self.model["tables"]}, {"Medidas", "Producto", "Ventas"})
        self.assertEqual(sum(len(t["measures"]) for t in self.model["tables"]), 8)
        self.assertEqual(len(self.model["relationships"]), 2)
        self.assertEqual([r["isActive"] for r in self.model["relationships"]], [True, False])

    def test_multiline_measure_expression(self):
        m = {x["name"]: x for t in self.model["tables"] for x in t["measures"]}
        self.assertIn("USERELATIONSHIP", m["Ventas Producto Alt"]["expression"])
        self.assertTrue(m["Ventas Interno"]["isHidden"])

    def test_quote_name(self):
        self.assertEqual(tmdl.quote_name("Campos Métrica"), "'Campos Métrica'")
        self.assertEqual(tmdl.quote_name("Ventas"), "Ventas")
        self.assertEqual(tmdl.parse_name("'A ''b'' c'.x")[0], "A 'b' c")


@unittest.skipUnless(os.path.isdir(SYN), "run tests/make_synthetic_model.py first")
class TestDependencies(unittest.TestCase):
    def test_classification(self):
        sys.path.insert(0, ROOT)
        import build_catalog as bc  # noqa: E402
        model = tmdl.load_model(os.path.join(SYN, "definition"))
        idx = depgraph.ModelIndex(model)
        direct = {n: depgraph.analyse_measure(idx, m) for n, m in idx.measures.items()}
        trans = depgraph.transitive(idx, direct)
        lv = {n: bc.classify_rows(direct[n], trans[n], False)["level"] for n in idx.measures}
        self.assertEqual(lv["Ventas Totales"], "direct")
        self.assertEqual(lv["Ventas Bebidas"], "partial")
        self.assertEqual(lv["Ventas Producto Alt"], "manual")
        cols = {c for c in trans["Ticket Medio"]["all_columns"]}
        self.assertIn(("Ventas", "Importe"), cols)  # transitive through [Ventas Totales]


class TestEscaping(unittest.TestCase):
    def test_nameof(self):
        self.assertEqual(bvm.nameof_measure("T'x", "M]x"), "NAMEOF('T''x'[M]]x])")
        self.assertEqual(bvm.nameof_col("Tabla", "Col"), "NAMEOF('Tabla'[Col])")
        self.assertEqual(bvm.dq('a"b'), '"a""b"')

    def test_stable_ids(self):
        self.assertEqual(common.stable_uuid("a", "b"), common.stable_uuid("a", "b"))
        self.assertNotEqual(common.stable_uuid("a", "b"), common.stable_uuid("a", "c"))
        self.assertEqual(len(common.stable_hex(20, "x")), 20)


class TestDaxScanner(unittest.TestCase):
    def test_local_alias_literals(self):
        # alias defined by the measure itself (ADDCOLUMNS) is recognised even between two divisions
        self.assertIn("alias", dax.string_literals('[A] / [B] + SELECTCOLUMNS(t, "Alias", 1) + [C] / [D]'))
        self.assertNotIn("oculto", dax.string_literals('x /* "oculto" */ + ADDCOLUMNS(t, "Visible", 1)'))
        self.assertIn("visible", dax.string_literals('x /* "oculto" */ + ADDCOLUMNS(t, "Visible", 1)'))

    def test_local_alias_not_unresolved(self):
        model = {"tables": [{"name": "T", "columns": [{"name": "c"}], "measures": [{
            "name": "M", "table": "T",
            "expression": 'MEDIANX( ADDCOLUMNS( VALUES( T[c] ), "MinDays", 1 ), [MinDays] )'}]}]}
        idx = depgraph.ModelIndex(model)
        d = depgraph.analyse_measure(idx, idx.measures["M"])
        self.assertEqual(d["unresolved"], [])
        self.assertEqual(d["localAliases"], ["MinDays"])
        # a reference that nobody defines must still be reported
        idx.measures["M"]["expression"] = "[NoExiste] + 1"
        self.assertEqual(depgraph.analyse_measure(idx, idx.measures["M"])["unresolved"], ["[NoExiste]"])


class TestPublishAudit(unittest.TestCase):
    def _hits(self, line):
        return {name for name, rx in ap.GENERIC if rx.search(line)}

    def test_flags_real_user_path_but_not_placeholders(self):
        bs = chr(92)
        self.assertIn("user-path", self._hits("C:" + bs + "Users" + bs + "fulano" + bs + "x"))
        self.assertIn("user-path", self._hits("C:/Users/" + "fulano" + "/x"))
        self.assertNotIn("user-path", self._hits("C:/Users/<usuario>/pbv-poc"))

    def test_flags_server_and_email_not_npm_package(self):
        self.assertIn("sql-host", self._hits("srv01." + "database" + ".windows.net"))
        self.assertIn("email", self._hits("persona" + "@" + "ejemplo.org"))
        self.assertNotIn("email", self._hits("npm i @microsoft/powerbi-report-authoring-cli@0.5.0"))

    def test_guid_policy(self):
        self.assertIsNotNone(ap.SYNTHETIC_GUID.match("00000000-0000-4000-8000-000000000011"))
        self.assertIsNone(ap.SYNTHETIC_GUID.match("aaaaaaaa-bbbb-" + "4ccc-8ddd-eeeeeeeeeeee"))

    def test_gitignore_rules(self):
        pats = ["work/", "docs/internal/", "*-manifest.json", "__pycache__/"]
        self.assertTrue(ap.ignored("work/x/y.json", pats))
        self.assertTrue(ap.ignored("docs/internal/notes.md", pats))      # multi-component directory rule
        self.assertTrue(ap.ignored("docs/internal/sub/deep.md", pats))
        self.assertFalse(ap.ignored("docs/internal_public.md", pats))    # prefix must end at a path separator
        self.assertFalse(ap.ignored("other/docs/internal/notes.md", pats))
        self.assertTrue(ap.ignored("a/b/model-manifest.json", pats))
        self.assertFalse(ap.ignored("docs/limitations.md", pats))
        self.assertFalse(ap.ignored("templates/validation-report/layout.json", pats))

    def test_denylist_matches_whole_words_only(self):
        import re
        rx = re.compile(r"(?<![A-Za-z0-9])" + re.escape("cm") + r"(?![A-Za-z0-9])", re.I)
        self.assertIsNone(rx.search("acme and cmd"))
        self.assertIsNotNone(rx.search("a 5 cm line"))

    def test_dotfiles_and_license_are_scanned(self):
        # regression: '.platform' has an empty extension for os.path.splitext and used to be skipped silently
        for rel in (".gitignore", "x/.platform", "LICENSE", "NOTICE", "a/b/model.tmdl", "docs/a.md"):
            self.assertTrue(ap.is_text(rel), rel)
        for rel in ("img/logo.png", "data.bin", "doc.pdf"):
            self.assertFalse(ap.is_text(rel), rel)

    def test_nested_gitignore_rules(self):
        # some tools write '*' into a .gitignore inside their data folder: it would hide the files they contain from Git
        self.assertTrue(ap.ignored("agents/x.md", ["*"]))
        self.assertTrue(ap.ignored("skills/a/SKILL.md", ["*"]))
        fixed = ["logs/", "tmp/", "*.db", "cache*"]
        self.assertFalse(ap.ignored("agents/x.md", fixed))
        self.assertFalse(ap.ignored("skills/a/SKILL.md", fixed))
        self.assertTrue(ap.ignored("logs/app.log", fixed))
        self.assertTrue(ap.ignored("state.db", fixed))

    def test_skills_are_portable_skill_md(self):
        # portable skill format: <dir>/SKILL.md with frontmatter name (= folder name) and description (<= 1024 chars)
        import re
        base = os.path.join(ROOT, ".agents", "skills")
        names = sorted(os.listdir(base))
        self.assertEqual(names, ["measure-catalog", "model-inspector", "validation-model", "validation-report", "validation-tester"])
        for n in names:
            with open(os.path.join(base, n, "SKILL.md"), encoding="utf-8") as fh:
                txt = fh.read()
            m = re.match(r"^---\n(.*?)\n---\n", txt, re.S)
            self.assertIsNotNone(m, n)
            fm = m.group(1)
            self.assertRegex(fm, r"(?m)^name:\s*" + re.escape(n) + r"\s*$")
            d = re.search(r'(?m)^description:\s*"(.*)"\s*$', fm)
            self.assertIsNotNone(d, n)
            self.assertLessEqual(len(d.group(1)), 1024, n)

    def test_exclude_file_keeps_local_paths_out(self):
        pats = ["work/", ".local-tool/"]
        self.assertTrue(ap.ignored(".local-tool/agents/x.md", pats))
        self.assertFalse(ap.ignored(".agents/skills/a/SKILL.md", pats))

    def test_export_refuses_destination_inside_project(self):
        import subprocess
        dest = os.path.join(ROOT, "out_export_test")
        p = subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "audit_publish.py"), "--denylist",
                            os.path.join(ROOT, "no-such-denylist.txt"), "--export", dest], capture_output=True, cwd=ROOT)
        self.assertEqual(p.returncode, 1)
        self.assertFalse(os.path.exists(dest))


class TestStoredFormulaFallback(unittest.TestCase):
    """The service returned INFO.VIEW.MEASURES() without [Expression]: the formula text read at generation time is kept as a fallback."""

    def catalog(self):
        ms = [{"id": "m1", "name": "A", "table": "T", "expression": "//nota" + LF + "SUM( T[x] )"},
              {"id": "m2", "name": 'Con "comillas"', "table": "T", "expression": "CALCULATE(" + LF + TAB + "[A]," + LF + TAB + 'T[y] = "z"' + LF + ")"},
              {"id": "m3", "name": "Sin texto", "table": "T", "expression": "  "}]
        items = [{"order": i, "measureId": m["id"], "label": m["name"], "nameof": "'T'[" + m["name"] + "]"} for i, m in enumerate(ms)]
        names = {"selector": "Métricas", "metricFields": "Campos Métrica", "modelFields": "Campos Modelo", "dictionary": "Diccionario", "host": "Validación"}
        return {"config": {"tableNames": names}, "measures": ms, "selector": {"items": items}, "metricFields": {"rows": []}, "modelFields": {"rows": []}}

    def test_one_branch_per_metric_with_text(self):
        got = bvm.stored_formulas(self.catalog())
        self.assertEqual([n for n, _ in got], ["A", 'Con "comillas"'])  # empty text is skipped, order is the selector's

    def test_multiline_text_is_rebuilt_not_embedded(self):
        s = bvm.dq_multiline("a" + LF + TAB + 'b "c"' + CRLF)
        self.assertEqual(s, '"a" & UNICHAR(10) & UNICHAR(9) & "b ""c""" & UNICHAR(10)')
        self.assertEqual(bvm.dq_multiline(""), '""')

    def test_measure_keeps_live_formula_first_and_falls_back(self):
        files = bvm.build_tables(self.catalog(), {"tables": []})
        host = files["Validación"]
        self.assertIn("INFO.VIEW.MEASURES()", host)
        self.assertIn('IF( NOT ISBLANK( _Vivo ) && _Vivo <> "", _Vivo, _Guardado )', host)
        self.assertIn('"Con ""comillas""", "// [copia guardada', host)
        self.assertIn("UNICHAR(10)", host)
        # no raw line break or tab may remain inside a string literal of the stored copy
        for line in host.split(LF):
            if "SWITCH" in line or line.strip().startswith('"'):
                self.assertNotIn(TAB + '"', line.strip())
        self.assertIn(bvm.STORED_COPY_NOTE, host)


class TestToolingAvailability(unittest.TestCase):
    @unittest.skipUnless(sys.platform == "win32", "PowerShell script, Windows only")
    def test_tmdl_check_reports_unavailable_instead_of_failing(self):
        # A missing Power BI Desktop installation is an environment limitation, not a model error.
        import subprocess
        ps1 = os.path.join(ROOT, "scripts", "check_tmdl.ps1")
        p = subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1, "-DefinitionDir", ROOT,
                            "-BinDir", os.path.join(ROOT, "no-such-bin-dir")], capture_output=True, timeout=120)
        out = json.loads(p.stdout.decode("utf-8"))
        self.assertFalse(out["ok"])
        self.assertTrue(out.get("unavailable"))


class TestReleaseMetadata(unittest.TestCase):
    def test_version_is_consistent_across_files(self):
        # one source of truth (scripts/pbv/__init__.py), mirrored in the changelog and the README badge
        import re
        from pbv import __version__
        self.assertRegex(__version__, r"^\d+\.\d+\.\d+$")
        with open(os.path.join(ROOT, "CHANGELOG.md"), encoding="utf-8") as fh:
            cl = fh.read()
        self.assertRegex(cl, r"(?m)^## \[Unreleased\]")
        heads = re.findall(r"(?m)^## \[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}", cl)
        self.assertTrue(heads, "no released version in CHANGELOG.md")
        self.assertEqual(heads[0], __version__, "newest changelog entry must match scripts/pbv/__init__.py")
        with open(os.path.join(ROOT, "README.md"), encoding="utf-8") as fh:
            self.assertIn("version-" + __version__, fh.read())

    def test_community_files_exist(self):
        for rel in ("LICENSE", "NOTICE", "README.md", "CHANGELOG.md", "CONTRIBUTING.md", "CODE_OF_CONDUCT.md", "SECURITY.md",
                    ".github/PULL_REQUEST_TEMPLATE.md", ".github/ISSUE_TEMPLATE/bug_report.yml",
                    ".github/ISSUE_TEMPLATE/feature_request.yml", ".github/ISSUE_TEMPLATE/config.yml",
                    "docs/releasing.md", "docs/testing.md"):
            self.assertTrue(os.path.exists(os.path.join(ROOT, rel)), rel)

    def test_security_policy_matches_the_code(self):
        # SECURITY.md promises read-only, local-only DAX: the runner must actually enforce it
        with open(os.path.join(ROOT, "scripts", "run_dax.ps1"), encoding="utf-8") as fh:
            ps = fh.read()
        self.assertIn("(localhost|127", ps)
        self.assertIn("EVALUATE|DEFINE", ps)


class TestSafety(unittest.TestCase):
    def test_refuses_output_inside_source(self):
        with self.assertRaises(SystemExit):
            common.assert_not_inside(os.path.join(SYN, "definition", "x"), [SYN])

    def test_refuses_foreign_non_empty_folder(self):
        d = tempfile.mkdtemp(prefix="pbvt_")
        try:
            with open(os.path.join(d, "mine.txt"), "w") as fh:
                fh.write("keep me")
            with self.assertRaises(SystemExit):
                common.prepare_output_dir(d)
            self.assertTrue(os.path.exists(os.path.join(d, "mine.txt")))
        finally:
            shutil.rmtree(d, ignore_errors=True)


@unittest.skipUnless(os.path.isdir(SYN) and common.find_npm_cli("powerbi-report-author"),
                     "needs the synthetic model and the powerbi-report-author CLI")
class TestPipeline(unittest.TestCase):
    def test_end_to_end_idempotent_and_source_untouched(self):
        # short base path on purpose: long temp folders break PBIR/TMDL (MAX_PATH), see docs/limitations.md
        base = os.path.join(os.path.expanduser("~"), "pbv-tests")
        os.makedirs(base, exist_ok=True)
        out = os.path.join(tempfile.mkdtemp(prefix="t", dir=base), "p")
        before = tree(SYN)
        try:
            code, so, se = run("scripts/run_pipeline.py", "--model-dir", SYN, "--out", out, "--name", "T-Val")
            self.assertEqual(code, 0, se[-500:])
            res = common.read_json(os.path.join(out, "validation-results.json"))
            self.assertNotEqual(res["verdict"], "FAIL")
            self.assertFalse(res["claims"]["opensInDesktop"])   # never claimed without manual evidence
            self.assertFalse(res["claims"]["visualsRendered"])
            s5 = [r for r in res["results"] if r["id"] == "S5"][0]
            self.assertIn(s5["status"], ("pass", "skip"))      # an environment without Desktop must SKIP, never fail
            ids = {r["id"] for r in res["results"]}
            self.assertTrue({"M1", "M2", "M3"} <= ids)           # manual pendings are always listed
            first = (tree(os.path.join(out, "T-Val.Report")), tree(os.path.join(out, "T-Val.SemanticModel")))
            code, _, se = run("scripts/run_pipeline.py", "--model-dir", SYN, "--out", out, "--name", "T-Val")
            self.assertEqual(code, 0, se[-500:])
            second = (tree(os.path.join(out, "T-Val.Report")), tree(os.path.join(out, "T-Val.SemanticModel")))
            self.assertEqual(first, second)                       # idempotent
            self.assertEqual(before, tree(SYN))                   # source model untouched
            # a generated project is itself detected as a validation model (collision guard)
            code, so, _ = run("scripts/inspect_model.py", "--model-dir", os.path.join(out, "T-Val.SemanticModel"),
                              "--out", os.path.join(os.path.dirname(out), "insp"))
            self.assertEqual(code, 2)
            self.assertIn("ALREADY_VALIDATION_MODEL", so)
        finally:
            shutil.rmtree(os.path.dirname(out), ignore_errors=True)


if __name__ == "__main__":
    unittest.main()

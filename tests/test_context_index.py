from pathlib import Path
import os
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from ahdh.context import repository_files, select_context
from ahdh.repository import git


class ContextIndexTests(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        home = Path(scratch.name)
        self.repo = home / "repo"
        self.repo.mkdir()
        self.db = home / "analysis.sqlite"
        git(self.repo, "init", "-q", "--template=")
        (self.repo / "shop").mkdir()
        (self.repo / "shop/__init__.py").write_bytes(b"")
        (self.repo / "shop/shipping.py").write_bytes(
            b"from .fee import LIMIT\ndef shipping(cents):\n    return cents >= LIMIT\n")
        (self.repo / "shop/fee.py").write_bytes(b"LIMIT = 5000\n")
        (self.repo / "shop/unused.py").write_bytes(b"OTHER = 33\n")
        self.base = self.commit()

    def commit(self):
        git(self.repo, "add", ".")
        git(self.repo, "-c", "user.name=Evaluation", "-c", "user.email=ahdh@example.invalid",
            "commit", "-qm", "Index fixture")
        return git(self.repo, "rev-parse", "HEAD").stdout.decode().strip()

    def select(self, revision, symbol="shipping"):
        return select_context(self.repo, revision, (), (symbol,), "Change", self.db)

    def test_context_uses_explicit_repository_despite_inherited_git_path_settings(self):
        elsewhere = str(self.repo.parent / "missing")
        inherited = {**os.environ, "GIT_DIR": elsewhere, "GIT_OBJECT_DIRECTORY": elsewhere}
        with patch("ahdh.repository.os", SimpleNamespace(environ=inherited)):
            revision = git(self.repo, "rev-parse", "HEAD").stdout.decode().strip()
            context = self.select(revision)
        self.assertEqual(revision, self.base)
        self.assertEqual(context.editable, ("shop/shipping.py",))
        self.assertEqual(context.files["shop/fee.py"], "LIMIT = 5000\n")

    def test_versioned_document_cited_in_objective_is_read_only_and_deduplicated(self):
        docs = self.repo / "docs"
        docs.mkdir()
        (docs / "ADR-001.md").write_bytes(b"Preserve the threshold.")
        (docs / "unrelated.md").write_bytes(b"Not cited.")
        revision = self.commit()
        context = select_context(self.repo, revision, (), ("shipping",),
                                 "Follow `docs/ADR-001.md` and recheck docs/ADR-001.md.", self.db)
        name = "docs/ADR-001.md"
        self.assertEqual(context.files[name], "Preserve the threshold.")
        self.assertEqual(context.metadata[name]["reasons"], ["objective_document"])
        self.assertEqual(context.editable, ("shop/shipping.py",))
        self.assertNotIn("docs/unrelated.md", context.files)

    def test_cited_document_does_not_displace_a_code_dependency(self):
        source = self.repo / "shop/shipping.py"
        source.write_bytes(source.read_bytes() + b"#" * 11_800 + b"\n")
        fee = self.repo / "shop/fee.py"
        fee.write_bytes(fee.read_bytes() + b"#" * 3_900 + b"\n")
        (self.repo / "contract.md").write_bytes(b"Contract\n" * 150)
        revision = self.commit()
        context = select_context(self.repo, revision, (), ("shipping",), "Follow contract.md.", self.db)
        self.assertIn("shop/fee.py", context.files)
        self.assertEqual(context.omitted["contract.md"], "budget")

    def test_committed_key_paths_are_excluded_from_context(self):
        private_paths = (".env", "id_ed25519", "backup-id_ecdsa_sk.old", "deploy.ppk",
                         "Signing.JKS", "archive.keystore/example.py")
        for name in private_paths:
            path = self.repo / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("synthetic", encoding="utf-8")
        revision = self.commit()
        self.assertIn("shop/shipping.py", repository_files(self.repo, revision))
        for name in private_paths:
            with self.subTest(name=name):
                self.assertNotIn(name, repository_files(self.repo, revision))
                with self.assertRaisesRegex(ValueError, "Archivo explícito no disponible"):
                    select_context(self.repo, revision, (name,), (), "Change", self.db)

    def test_missing_web_symbol_explains_optional_analyzer_and_explicit_files(self):
        source = "rates.ts"
        (self.repo / source).write_bytes(b"export const rate = 3;\n")
        revision = self.commit()
        configured = os.environ.pop("AHDH_TYPESCRIPT", None)
        try:
            with self.assertRaisesRegex(ValueError, "requiere AHDH_TYPESCRIPT"):
                self.select(revision, symbol="rate")
            context = select_context(self.repo, revision, (source,), (), "Change", self.db)
        finally:
            if configured is not None:
                os.environ["AHDH_TYPESCRIPT"] = configured
        self.assertEqual(context.editable, (source,))

    def test_qualified_objective_reference_does_not_expand_editable_scope(self):
        context = select_context(self.repo, self.base, ("shop/unused.py",), (),
                                 "Add coverage for shop.shipping.shipping.", self.db)
        self.assertEqual(context.editable, ("shop/unused.py",))
        self.assertEqual(context.metadata["shop/shipping.py"]["reasons"],
                         ["objective_reference:shop.shipping.shipping"])
        self.assertFalse(context.metadata["shop/shipping.py"]["editable"])
        self.assertFalse(context.metadata["shop/fee.py"]["editable"])

    def test_qualified_objective_selects_the_correct_same_name_definition(self):
        (self.repo / "shop/unused.py").write_bytes(b"def shipping(cents):\n    return False\n")
        revision = self.commit()
        context = select_context(self.repo, revision, (), (), "Update shop.shipping.shipping.", self.db)
        self.assertEqual(context.editable, ("shop/shipping.py",))
        self.assertNotIn("shop/unused.py", context.files)
        self.assertFalse(context.metadata["shop/fee.py"]["editable"])

    def test_unknown_qualified_objective_does_not_select_an_unrelated_short_name(self):
        with self.assertRaisesRegex(ValueError, "No se encontraron símbolos"):
            select_context(self.repo, self.base, (), (), "Update missing.module.shipping.", self.db)

    def test_objective_named_import_precedes_other_dependencies(self):
        (self.repo / "shop/alternate.py").write_bytes(b"OTHER = 33\n")
        (self.repo / "shop/shipping.py").write_bytes(
            b"from .alternate import OTHER\nfrom .fee import LIMIT\ndef shipping(cents):\n    return cents >= LIMIT\n")
        revision = self.commit()
        selected = select_context(self.repo, revision, ("shop/shipping.py",), (),
                                  "Compare against LIMIT.", self.db)
        self.assertEqual(list(selected.files), ["shop/shipping.py", "shop/fee.py", "shop/alternate.py"])
        self.assertEqual(selected.editable, ("shop/shipping.py",))

    def test_embedding_cache_reuses_only_exact_input_and_model(self):
        from benchmarks.benchmark_embeddings import document_vectors

        cache = self.db.with_name("embeddings.sqlite")
        original = [("a.py", "a"), ("b.py", "b")]
        changed = [("a.py", "a"), ("b.py", "updated")]
        with patch("benchmarks.benchmark_embeddings.embed", side_effect=lambda _, texts: [(1.0,)] * len(texts)) as embed:
            _, reused = document_vectors(None, original, "model-a", cache)
            self.assertEqual(reused, 0)
            embed.assert_called_once_with(None, ["a", "b"])
            embed.reset_mock()
            _, reused = document_vectors(None, changed, "model-a", cache)
            self.assertEqual(reused, 1)
            embed.assert_called_once_with(None, ["updated"])
            embed.reset_mock()
            _, reused = document_vectors(None, changed, "model-b", cache)
            self.assertEqual(reused, 0)
            embed.assert_called_once_with(None, ["a", "updated"])

    def test_reads_only_new_blobs_and_preserves_relative_imports(self):
        cold = self.select(self.base)
        self.assertEqual(list(cold.files), ["shop/shipping.py", "shop/fee.py"])
        self.assertEqual(cold.index_stats["blobs_read"], 4)
        warm = self.select(self.base)
        self.assertEqual(warm.metadata, cold.metadata)
        self.assertEqual(warm.index_stats["blobs_read"], 0)

        (self.repo / "shop/fee.py").write_bytes(b"LIMIT = 4317\n")
        current = self.select(self.commit())
        self.assertEqual(current.index_stats["blobs_read"], 1)
        self.assertEqual(current.files["shop/fee.py"], "LIMIT = 4317\n")
        self.assertEqual(self.select(self.base).files["shop/fee.py"], "LIMIT = 5000\n")

    def test_rename_reuses_blob_and_resolves_new_module_path(self):
        self.select(self.base)
        git(self.repo, "mv", "shop/shipping.py", "shop/shipping_new.py")
        moved = self.select(self.commit(), "shop.shipping_new.shipping")
        self.assertEqual(list(moved.files), ["shop/shipping_new.py", "shop/fee.py"])
        self.assertEqual(moved.index_stats["blobs_read"], 0)

    def test_large_import_is_retrieved_as_read_only_fragment(self):
        target = self.repo / "shop/fee.py"
        target.write_bytes(b"LIMIT = 5000\n" + b"# large dependency\n" * 800)
        context = self.select(self.commit())
        self.assertIn("LIMIT = 5000", context.files["shop/fee.py"])
        self.assertNotIn("large dependency", context.files["shop/fee.py"])
        self.assertEqual(context.metadata["shop/fee.py"]["line_ranges"], [[1, 1]])
        self.assertEqual(context.editable, ("shop/shipping.py",))
        self.assertNotIn("shop/fee.py", context.omitted)

    def test_corrupt_cache_falls_back_to_git(self):
        self.db.write_bytes(b"Not a SQLite database")
        selection = self.select(self.base)
        self.assertEqual(selection.index_stats["cache_available"], 0)
        self.assertIn("shop/fee.py", selection.files)

    def test_semantic_augmentation_keeps_editable_scope_and_budget(self):
        from ahdh.context import CONTEXT_BYTES
        from ahdh.semantic import augment_context

        (self.repo / "shop/one.py").write_bytes(b"# text for one\n" * 800)
        (self.repo / "shop/two.py").write_bytes(b"# text for two\n" * 800)
        revision = self.commit()
        context = self.select(revision)
        ranked = {"revision": revision, "results": ["shop/shipping.py", "shop/one.py",
                                                    "shop/one.py", "shop/two.py"]}
        self.assertEqual(augment_context(context, self.repo, revision, ranked), ["shop/one.py"])
        self.assertEqual(context.editable, ("shop/shipping.py",))
        self.assertFalse(context.metadata["shop/one.py"]["editable"])
        self.assertEqual(context.omitted["shop/two.py"], "semantic_budget")
        self.assertLessEqual(sum(item["bytes"] for item in context.metadata.values()), CONTEXT_BYTES)
        with self.assertRaisesRegex(ValueError, "otro commit"):
            augment_context(context, self.repo, revision, {**ranked, "revision": self.base})

    def test_semantic_shortlist_uses_symbols_and_docstrings_beyond_paths(self):
        from ahdh.context_index import analyze
        from ahdh.semantic import shortlist

        distractors = [(f"a/generated_{i:02}.py", b"unrelated", 20) for i in range(20)]
        entries = [*distractors, ("z/helpers.py", b"reference", 100)]
        records = {
            b"unrelated": analyze(b"def generated(): pass", "generated.py"),
            b"reference": analyze(
                b'def parse_timestamp():\n    """Read an offset from ISO timestamps."""\n', "helpers.py"
            ),
        }
        result = shortlist(entries, records, "Lee una fecha", "parse ISO timestamp offset")
        self.assertEqual(result[0]["path"], "z/helpers.py")
        self.assertEqual(len(result), 12)


if __name__ == "__main__":
    unittest.main()

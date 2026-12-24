"""Unit tests for the LibreNMS recorded-version coverage report, using synthetic data only."""
from __future__ import annotations

import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

from tools.librenms_samples import build_report, compile_php, describes, load_catalogue, load_samples, resolve

PRODUCT = ("o", "example", "exampleos")
ENTRY = {
    "products": [{"part": "o", "vendor": "example", "product": "exampleos"}],
    "versionPatterns": [{"pattern": "^(?<version>[0-9]+\\.[0-9]+)(?:-(?<update>p[0-9]+))?$"}],
}


class LibrenmsSamplesTests(unittest.TestCase):
    def test_load_samples_reads_versions_and_skips_phases_without_tables(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            data_dir = Path(tmp) / "tests" / "data"
            data_dir.mkdir(parents=True)
            device = {"os": "exampleos", "version": "1.2", "hardware": None}
            recording = {"os": {"discovery": {"devices": [device, {"os": "exampleos", "version": None}]}, "poller": "matches discovery"}}
            (data_dir / "exampleos.json").write_text(json.dumps(recording), encoding="utf-8")
            (data_dir / "other.json").write_text(json.dumps({"ports": {}}), encoding="utf-8")
            self.assertEqual(load_samples(Path(tmp)), {"exampleos": {("1.2", "")}})

    def test_load_samples_reads_raw_recordings_that_have_no_test_data(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            detection, discovery = (root / "resources" / "definitions" / name for name in ("os_detection", "os_discovery"))
            for folder in (detection, discovery, root / "tests" / "data", root / "tests" / "snmpsim"):
                folder.mkdir(parents=True)
            (detection / "example_os.yaml").write_text("os: example_os\n", encoding="utf-8")
            (discovery / "example_os.yaml").write_text(
                "modules:\n  os:\n    sysDescr_regex: '/^Model (?<hardware>\\S+), version (?<version>[\\d.]+)/i'\n", encoding="utf-8")
            recordings = {
                "example_os": "1.3.6.1.2.1.1.1.0|4|Model X1, Version 1.2",
                "example_os_hex": "1.3.6.1.2.1.1.1.0|4x|" + "Model X2, Version 1.3".encode().hex(),
                "example_os_none": "1.3.6.1.2.1.1.5.0|4|example.net",
                "other": "1.3.6.1.2.1.1.1.0|4|Model X1, Version 9.9",
            }
            for name, line in recordings.items():
                (root / "tests" / "snmpsim" / f"{name}.snmprec").write_text(line + "\n", encoding="utf-8")
            self.assertEqual(load_samples(root), {"example_os": {("1.2", "X1"), ("1.3", "X2")}})

            # What LibreNMS reports replaces the raw reading of the same version.
            device = {"os": "example_os", "version": "1.2", "hardware": "X1 rev 2"}
            (root / "tests" / "data" / "example_os.json").write_text(
                json.dumps({"os": {"discovery": {"devices": [device]}}}), encoding="utf-8")
            self.assertEqual(load_samples(root), {"example_os": {("1.2", "X1 rev 2"), ("1.3", "X2")}})

    def test_compile_php_converts_delimiters_groups_and_modifiers(self) -> None:
        match = compile_php("#release (?<version>[0-9/]+)#i").search("Release 1/2")
        self.assertEqual(match.group("version") if match else None, "1/2")
        with self.assertRaises(KeyError):
            compile_php("/a/e")

    def test_load_catalogue_keeps_only_releases_core_can_select(self) -> None:
        names = [
            ("cpe:2.3:o:example:exampleos:1.2:p3:*:*:*:*:*:*", False),
            ("cpe:2.3:o:example:exampleos:1.3\\(4\\):*:*:*:*:*:*:*", False),
            ("cpe:2.3:o:example:exampleos:1.4:*:*:*:*:*:*:*", True),
            ("cpe:2.3:o:example:exampleos:1.5:*:*:*:lts:*:*:*", False),
            ("cpe:2.3:o:example:exampleos:-:*:*:*:*:*:*:*", False),
            ("cpe:2.3:o:example:unrelated:1.2:*:*:*:*:*:*:*", False),
        ]
        chunk = json.dumps({"products": [{"cpe": {"cpeName": n, "deprecated": d}} for n, d in names]}).encode()
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / "cpe.tar.gz"
            with tarfile.open(archive, "w:gz") as tar:
                info = tarfile.TarInfo("chunk-00001.json")
                info.size = len(chunk)
                tar.addfile(info, io.BytesIO(chunk))
            self.assertEqual(load_catalogue(archive, {PRODUCT}), {PRODUCT: {("1.2", "p3"), ("1.3(4)", "*")}})

    def test_describes_mirrors_core_release_rules(self) -> None:
        self.assertTrue(describes(("1.2", "*"), "1.2", None))
        self.assertTrue(describes(("1.2", "-"), "v1.2", None))
        self.assertTrue(describes(("1.2", "p3"), "1.2", "p3"))
        self.assertTrue(describes(("1.2-p3", "*"), "1.2", "p3"))
        self.assertTrue(describes(("1.2", "p3"), "1.2-p3", None))
        self.assertFalse(describes(("1.2", "p3"), "1.2", None))
        self.assertFalse(describes(("1.2", "*"), "1.2", "p3"))

    def test_resolve_and_report_cover_every_outcome(self) -> None:
        catalogue = {PRODUCT: {("1.2", "*"), ("1.3", "*"), ("1.3", "-")}}
        self.assertEqual(resolve(ENTRY, "1.2", "", catalogue), ("matched", ["o:example:exampleos:1.2:*"]))
        self.assertEqual(resolve(ENTRY, "1.3", "", catalogue)[0], "ambiguous in NVD")
        self.assertEqual(resolve(ENTRY, "9.9", "", catalogue)[0], "range comparison only")
        self.assertEqual(resolve(ENTRY, "beta", "", catalogue)[0], "not parsed")
        per_model = {**ENTRY, "products": [], "hardwareOverrides": [{"match": ["Model A"], "products": ENTRY["products"]}]}
        self.assertEqual(resolve(per_model, "1.2", " model a ", catalogue)[0], "matched")
        self.assertEqual(resolve(per_model, "1.2", "model b", catalogue)[0], "unmapped hardware")

        other = {"part": "a", "vendor": "example", "product": "old_name"}
        names = {PRODUCT: [other]}
        with_name = {**catalogue, ("a", "example", "old_name"): {("9.9", "*")}}
        self.assertEqual(resolve(ENTRY, "9.9", "", with_name, names), ("matched", ["a:example:old_name:9.9:*"]))
        self.assertEqual(resolve(ENTRY, "1.3", "", with_name, names)[0], "ambiguous in NVD")
        mapping = {"productMappings": [{"name": "Example", "hardwarePrefixes": ["Model"], "product": other,
                                        "versionPatterns": ENTRY["versionPatterns"]}]}
        self.assertEqual(resolve(mapping, "9.9", "model a", with_name)[0], "matched")
        self.assertEqual(resolve(mapping, "9.9", "other", with_name)[0], "unmapped hardware")
        self.assertEqual(resolve(mapping, "unknown", "Model A", with_name)[0], "not parsed")

        report = build_report({"exampleos": {("1.2", "")}, "newos": {("7", "")}}, {"exampleos": ENTRY}, catalogue)
        self.assertEqual((report["sampledOses"], report["mappedOses"]), (2, 1))
        self.assertEqual(report["unmappedOses"], {"newos": ["7"]})


if __name__ == "__main__":
    unittest.main()

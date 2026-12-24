"""Unit and synthetic fixture tests for the vulnerability definitions compiler."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from tools.build_bundle import build_bundle, select_mapping
from tools.patterns import extract_version, validate_pattern


class BundleBuildTests(unittest.TestCase):
    def test_build_is_deterministic_and_passes_all_fixtures(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out_a = Path(tmp) / "a"
            out_b = Path(tmp) / "b"
            index_a = build_bundle("1.0.0", out_a, generated_at="2026-12-20T00:00:00Z")
            index_b = build_bundle("1.0.0", out_b, generated_at="2026-12-20T00:00:00Z")
            self.assertEqual(index_a, index_b)

            for rel in ("data/vulnerability-definitions.json", "data/notices.txt", "feeds/v1/stable.json"):
                bytes_a = (out_a / rel).read_bytes()
                bytes_b = (out_b / rel).read_bytes()
                self.assertEqual(bytes_a, bytes_b, f"Non-deterministic output for {rel}")

            bundle_bytes = (out_a / "data/vulnerability-definitions.json").read_bytes()
            self.assertEqual(hashlib.sha256(bundle_bytes).hexdigest(), index_a["bundle"]["sha256"])
            self.assertEqual(len(bundle_bytes), index_a["bundle"]["downloadBytes"])

            bundle = json.loads(bundle_bytes.decode("utf-8"))
            self.assertEqual(bundle["schemaVersion"], 1)
            self.assertGreaterEqual(len(bundle["entries"]), 12)
            for required_os in ("iosxe", "fortigate", "procurve", "arubaos-cx", "nxos", "junos", "unifi"):
                self.assertIn(required_os, bundle["entries"])

    def test_application_products_stay_out_of_entries(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            build_bundle("1.0.0", Path(tmp))
            bundle = json.loads((Path(tmp) / "data/vulnerability-definitions.json").read_text(encoding="utf-8"))
        # Apps released before productMappings would report "No known matches" for these.
        parts = {target["part"] for entry in bundle["entries"].values()
                 for source in [entry, *entry.get("hardwareOverrides", [])] for target in source["products"]}
        self.assertEqual(parts, {"o"})
        self.assertFalse(set(bundle["entries"]) & set(bundle["productMappings"]))

        mappings = bundle["productMappings"]
        cases = [
            ("pfsense", "2.7.2-RELEASE", "", ("pfsense", "2.7.2", None)),
            ("pfsense", "23.09.1-RELEASE", "", ("pfsense_plus", "23.09.1", None)),
            ("fortios", "v7.2.4-build1234 230501 (GA)", "FortiManager 1000F", ("fortimanager", "7.2.4", None)),
            ("fortios", "v7.2.4-build1234 230501 (GA)", "FortiAnalyzer 800G", ("fortianalyzer", "7.2.4", None)),
            ("ibm-i", "V7R5M0", "", ("i", "7.5", None)),
            ("ucos", "14.0.1.10000-20", "", ("unified_communications_manager", "14.0(1)", None)),
            ("purestorage", "Purity//FA 6.4.0", "", ("purity//fa", "6.4.0", None)),
            ("edgeos", "2.0.9", "EdgeRouter X SFP 6-Port", ("er-x-sfp_firmware", "2.0.9", None)),
        ]
        for os_key, raw, hardware, expected in cases:
            selected = select_mapping(mappings[os_key]["mappings"], raw, hardware)
            self.assertIsNotNone(selected)
            mapping, version, update = selected
            self.assertEqual((mapping["product"]["product"], version, update), expected)
        self.assertEqual(mappings["ibm-i"]["mappings"][0]["caveats"], ["patch-level-not-reported"])
        self.assertIsNone(select_mapping(mappings["fortios"]["mappings"], "v7.2.4-build1234 230501 (GA)"))

    def test_invalid_mappings_and_product_names_are_rejected(self) -> None:
        app = "{part: a, vendor: example, product: app}"
        head = "os: exampleos\nverified: true\ndisplayName: Example\nmanufacturer: Example\n"
        pattern = "[{pattern: '^(?<version>[0-9]+)$'}]"
        parts = "[{pattern: '^V(?<major>[0-9])R(?<minor>[0-9])$', versionFormat: '%s'}]"
        fixtures = "fixtures: {matches: [{input: '1', expectedProduct: app, expectedVersion: '1'}], ambiguous: [x]}\n"
        good = f"{head}productMappings: [{{name: App, product: {app}, versionPatterns: {pattern}}}]\n{fixtures}"
        names = f"productNames: [{{product: {app}, alsoKnownAs: [%s]}}]\n"
        other = "{part: o, vendor: example, product: app}"
        cases = {
            "valid": (good, names % other, None),
            "converted version": (good.replace(pattern, parts % "{major}.{minor}").replace("input: '1'", "input: V1R2")
                                  .replace("expectedVersion: '1'", "expectedVersion: '1.2'"), names % other, None),
            "unused part": (good.replace(pattern, parts % "{major}.0"), names % other, "Unsupported capture"),
            "missing part": (good.replace(pattern, parts % "{major}.{build}"), names % other, "must define"),
            "repeated mapping name": (good.replace(f"{pattern}}}]", f"{pattern}}}, {{name: App, product: {app}, versionPatterns: {pattern}}}]"),
                                      names % other, "must be unique"),
            "application in products": (f"{head}products: [{app}]\nversionPatterns: {pattern}\n{fixtures}", names % other, "productMappings"),
            "wrong product": (good.replace("expectedProduct: app", "expectedProduct: other"), names % other, "selected"),
            "ambiguous input matches": (good.replace("ambiguous: [x]", "ambiguous: ['2']"), names % other, "unexpectedly"),
            "unmapped name": (good, names.replace("product: app}", "product: gone}", 1) % other, "no definition maps"),
            "repeated name": (good, names % f"{other}, {other}", "repeats a name"),
            "same name": (good, names % app, "repeats a name"),
        }
        for label, (definition, product_names, error) in cases.items():
            with self.subTest(label), tempfile.TemporaryDirectory() as tmp:
                (Path(tmp) / "defs").mkdir()
                (Path(tmp) / "defs" / "example.yaml").write_text(definition, encoding="utf-8")
                (Path(tmp) / "names.yaml").write_text(product_names, encoding="utf-8")
                build = lambda: build_bundle("1.0.0", Path(tmp) / "out", definitions_dir=Path(tmp) / "defs",  # noqa: E731
                                             product_names=Path(tmp) / "names.yaml")
                if error is None:
                    build()
                else:
                    with self.assertRaisesRegex(ValueError, error):
                        build()

    def test_pattern_validator_rejects_unsafe_or_invalid_regexes(self) -> None:
        with self.assertRaises(ValueError):
            validate_pattern("^(?<version>(a+)+)$")
        with self.assertRaises(ValueError):
            validate_pattern("^(?P<version>[0-9]+)$")
        with self.assertRaises(ValueError):
            validate_pattern("^[0-9]+\\.[0-9]+$")
        with self.assertRaises(ValueError):
            validate_pattern("^(?<version>[0-9]+)\\1$")
        with self.assertRaises(ValueError):
            validate_pattern("^(?<version>[0-9]+)(?<other>[a-z]+)$")

    def test_real_world_version_extraction_examples(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out"
            build_bundle("1.0.0", out)
            bundle = json.loads((out / "data/vulnerability-definitions.json").read_text(encoding="utf-8"))

            cases = [
                ("iosxe", "CAT3K_CAA-UNIVERSALK9-M 16.12.14", ("16.12.14", None)),
                ("fortigate", "v6.0.17,build0528,230605 (GA)", ("6.0.17", None)),
                ("procurve", "WC.16.11.0018", ("16.11.0018", None)),
                ("procurve", "YA.16.10.0020", ("16.10.0020", None)),
                ("junos", "23.4R2-S6", ("23.4", "r2-s6")),
                ("nxos", "7.0(3)I7(8)", ("7.0(3)i7(8)", None)),
                ("nxos", "7.0(3)I7(8) raw secret", None),
            ]
            for os_key, raw, expected in cases:
                compiled = [validate_pattern(p["pattern"]) for p in bundle["entries"][os_key]["versionPatterns"]]
                self.assertEqual(extract_version(compiled, raw), expected, f"Failed for {os_key}: {raw!r}")


if __name__ == "__main__":
    unittest.main()

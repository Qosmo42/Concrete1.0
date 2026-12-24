"""Unit tests for the LibreNMS/NVD CPE verifier."""
from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest

from tools.verify_upstream import (
    cpe_name,
    discover_librenms_candidates,
    load_curated_definitions,
    parse_librenms_os_yaml,
    verify_curated,
    write_report,
)


class VerifyUpstreamTests(unittest.TestCase):
    def test_parse_librenms_os_yaml_extracts_os_and_nvd(self) -> None:
        parsed = parse_librenms_os_yaml("os: exampleos\ntext: 'Example OS'\nnvd:\n  vendor: example\n  product: exampleos\n")
        self.assertEqual(parsed["os"], "exampleos")
        self.assertEqual(parsed["text"], "Example OS")
        self.assertEqual(parsed["nvd"], {"vendor": "example", "product": "exampleos"})

    def test_parse_librenms_os_yaml_accepts_bare_equals_operator(self) -> None:
        parsed = parse_librenms_os_yaml("os: exampleos\ndiscovery:\n  - snmpget:\n      op: =\n      value: 1\n")
        self.assertEqual(parsed["os"], "exampleos")

    def test_verify_curated_separates_verified_and_unverified(self) -> None:
        curated = {
            "iosxe": {"products": [{"part": "o", "vendor": "cisco", "product": "ios_xe"}]},
            "mystery": {"products": [{"part": "o", "vendor": "example", "product": "missing"}]},
        }

        def fake_checker(part: str, vendor: str, product: str, _api_key: str | None) -> tuple[bool, int]:
            return (True, 42) if product == "ios_xe" else (False, 0)

        report = verify_curated(curated, delay_seconds=0, checker=fake_checker)
        self.assertEqual(len(report["verified"]), 1)
        self.assertEqual(report["verified"][0]["os"], "iosxe")
        self.assertEqual(len(report["unverified"]), 1)
        self.assertEqual(report["unverified"][0]["os"], "mystery")

    def test_cpe_names_quote_punctuation(self) -> None:
        self.assertEqual(cpe_name("a", "purestorage", "purity//fa"), r"cpe:2.3:a:purestorage:purity\/\/fa")
        self.assertEqual(cpe_name("o", "tp-link", "sg_1.0"), "cpe:2.3:o:tp-link:sg_1.0")

    def test_verify_curated_checks_mappings_and_names_missing_from_the_dictionary(self) -> None:
        target = {"part": "a", "vendor": "example", "product": "app"}
        curated = {"exampleos": {"productMappings": [{"name": "App", "product": target}]}}
        names = {("a", "example", "app"): [{**target, "product": "old_app"}, {**target, "product": "typo"}]}
        report = verify_curated(curated, delay_seconds=0, product_names=names,
                                checker=lambda _part, _vendor, product, _key: (product == "app", 1),
                                name_checker=lambda _part, _vendor, product, _key: (product == "old_app", 3))
        self.assertEqual([item["cpe"] for item in report["verified"]], ["cpe:2.3:a:example:app", "cpe:2.3:a:example:old_app"])
        self.assertEqual([item["cpe"] for item in report["unverified"]], ["cpe:2.3:a:example:typo"])

    def test_discover_librenms_candidates_and_write_report(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            os_dir = root / "resources" / "definitions" / "os_detection"
            os_dir.mkdir(parents=True)
            (os_dir / "iosxe.yaml").write_text("os: iosxe\ntext: Cisco IOS XE\n", encoding="utf-8")
            (os_dir / "newos.yaml").write_text("os: newos\ntext: New OS\nnvd:\n  vendor: acme\n", encoding="utf-8")

            curated = load_curated_definitions()
            discovered = discover_librenms_candidates(root, set(curated))
            self.assertEqual(discovered["scanned"], 2)
            self.assertEqual(discovered["unmappedCount"], 1)
            self.assertEqual(len(discovered["nvdCandidates"]), 1)
            self.assertEqual(discovered["nvdCandidates"][0]["os"], "newos")

            out_dir = root / "report"
            write_report(out_dir, {"curated": {"verified": [], "unverified": []}, "librenms": discovered})
            self.assertTrue((out_dir / "verification-report.json").is_file())
            self.assertTrue((out_dir / "verification-report.md").is_file())
            loaded = json.loads((out_dir / "verification-report.json").read_text(encoding="utf-8"))
            self.assertEqual(loaded["librenms"]["scanned"], 2)


if __name__ == "__main__":
    unittest.main()

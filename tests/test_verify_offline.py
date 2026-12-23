"""Unit tests for the static offline import scanner."""

from __future__ import annotations

from pathlib import Path

from tools.verify_offline import scan_package


def test_occi_package_has_zero_forbidden_imports() -> None:
    """The real occi/ package passes the static offline import check."""
    root = Path(__file__).resolve().parent.parent
    findings = scan_package(root / "occi", root_dir=root)
    assert findings == []


def test_scanner_flags_forbidden_network_imports(tmp_path: Path) -> None:
    """Forbidden network libraries inside a package are detected with line numbers."""
    pkg = tmp_path / "occi"
    pkg.mkdir()
    bad_file = pkg / "leaky.py"
    bad_file.write_text(
        "import requests\nfrom urllib.request import urlopen\nimport socket\n",
        encoding="utf-8",
    )

    findings = scan_package(pkg, root_dir=tmp_path)
    modules = {f.module_name for f in findings}
    assert modules == {"requests", "urllib.request", "socket"}

"""Static AST scanner checking ``occi/`` and ``app.py`` for forbidden network imports.

Catches static ``import`` / ``from ... import`` statements as well as dynamic
``importlib.import_module(...)`` and ``__import__(...)`` calls.
Exits with code 0 when clean, or code 1 if any forbidden import is detected.
"""

from __future__ import annotations

import ast
import sys
from dataclasses import dataclass
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent.parent

# Libraries that can open network connections or perform HTTP/RPC requests.
FORBIDDEN_MODULES = {
    "aiohttp",
    "ftplib",
    "http.client",
    "httpx",
    "imaplib",
    "nntplib",
    "poplib",
    "requests",
    "smtplib",
    "socket",
    "socketserver",
    "ssl",
    "telnetlib",
    "urllib",
    "urllib.request",
    "urllib3",
    "websockets",
    "xmlrpc",
}

# Only offline_guard.py is permitted to import ``socket`` in order to disable it.
ALLOWED_EXCEPTIONS: dict[str, set[str]] = {
    "occi/system/offline_guard.py": {"socket"},
}


@dataclass(frozen=True)
class ForbiddenImportFinding:
    """Represents a single forbidden network import found by the static scan."""

    file_path: str
    line_number: int
    module_name: str


def _is_forbidden(module_name: str, allowed_for_file: set[str]) -> bool:
    """Return True if ``module_name`` or its root package is forbidden for this file."""
    if module_name in allowed_for_file:
        return False
    parts = module_name.split(".")
    for i in range(1, len(parts) + 1):
        prefix = ".".join(parts[:i])
        if prefix in FORBIDDEN_MODULES and prefix not in allowed_for_file:
            return True
    return False


def _extract_dynamic_import_target(node: ast.Call) -> str | None:
    """Return string module name from ``__import__(...)`` or ``importlib.import_module(...)``."""
    is_dynamic = (
        isinstance(node.func, ast.Name)
        and node.func.id in {"__import__", "import_module"}
    ) or (isinstance(node.func, ast.Attribute) and node.func.attr == "import_module")

    if not is_dynamic or not node.args:
        return None
    arg0 = node.args[0]
    if isinstance(arg0, ast.Constant) and isinstance(arg0.value, str):
        return arg0.value.strip()
    return None


def scan_files(py_files: list[Path], root_dir: Path) -> list[ForbiddenImportFinding]:
    """Scan ``py_files`` for static and dynamic forbidden network imports."""
    base = root_dir.resolve()
    findings: list[ForbiddenImportFinding] = []

    for py_file in sorted(py_files):
        rel_path = py_file.resolve().relative_to(base).as_posix()
        allowed = ALLOWED_EXCEPTIONS.get(rel_path, set())
        source = py_file.read_text(encoding="utf-8")
        tree = ast.parse(source, filename=str(py_file))

        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    if _is_forbidden(alias.name, allowed):
                        findings.append(
                            ForbiddenImportFinding(
                                file_path=rel_path,
                                line_number=node.lineno,
                                module_name=alias.name,
                            )
                        )
            elif (
                isinstance(node, ast.ImportFrom)
                and node.module
                and _is_forbidden(node.module, allowed)
            ):
                findings.append(
                    ForbiddenImportFinding(
                        file_path=rel_path,
                        line_number=node.lineno,
                        module_name=node.module,
                    )
                )
            elif isinstance(node, ast.Call):
                dyn_mod = _extract_dynamic_import_target(node)
                if dyn_mod and _is_forbidden(dyn_mod, allowed):
                    findings.append(
                        ForbiddenImportFinding(
                            file_path=rel_path,
                            line_number=node.lineno,
                            module_name=f"{dyn_mod} (dynamic)",
                        )
                    )
    return findings


def scan_package(
    package_dir: Path, root_dir: Path | None = None
) -> list[ForbiddenImportFinding]:
    """Scan all Python files in ``package_dir`` plus sibling ``app.py`` if present."""
    base = (root_dir if root_dir is not None else package_dir.parent).resolve()
    targets = list(package_dir.rglob("*.py"))
    app_entry = base / "app.py"
    if app_entry.is_file():
        targets.append(app_entry)
    return scan_files(targets, root_dir=base)


def main() -> int:
    """CLI entry point for the offline import scanner."""
    package_dir = APP_DIR / "occi"
    if not package_dir.exists():
        print(f"ERROR: Package directory not found: {package_dir}", file=sys.stderr)
        return 1

    findings = scan_package(package_dir, root_dir=APP_DIR)
    if findings:
        print("OFFLINE SCAN FAILED — forbidden network imports found:", file=sys.stderr)
        for finding in findings:
            print(
                f"  {finding.file_path}:{finding.line_number} imports '{finding.module_name}'",
                file=sys.stderr,
            )
        return 1

    scanned_count = len(list(package_dir.rglob("*.py"))) + (
        1 if (APP_DIR / "app.py").is_file() else 0
    )
    print(
        f"OFFLINE SCAN PASSED: scanned {scanned_count} Python file(s) in occi/ + app.py with 0 violations."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

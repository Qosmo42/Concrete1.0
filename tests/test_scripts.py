import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_scripts_parse_and_are_executable():
    for name in ("install.sh", "run-web.sh", "run-worker.sh", "make-cert.sh", "dev.sh"):
        p = ROOT / "scripts" / name
        assert p.exists() and p.stat().st_mode & 0o111, name
        subprocess.run(["bash", "-n", str(p)], check=True)


def test_plists_lint():
    for name in ("web", "worker"):
        p = ROOT / "launchd" / f"com.graham.insuranceagent.{name}.plist"
        text = p.read_text()
        assert "@REPO@" in text and f"insuranceagent.{name}" in text
        subprocess.run(["plutil", "-lint", str(p)], check=True, capture_output=True)

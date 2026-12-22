"""Validate the skill collection and run offline examples."""
import ast
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
skills = root / "skills"
readme = (root / "README.md").read_text()
for link in re.findall(r"\]\((skills/[^)]+)\)", readme):
    assert (root / link).exists(), link
names = {p.name for p in skills.iterdir() if p.is_dir()}
assert len(names) == 27, names
for name in sorted(names):
    skill = skills / name / "SKILL.md"
    header = skill.read_text().split("---", 2)[1]
    assert f"name: {name}" in header.splitlines(), name
    assert "description: " in header, name
    assert str(skill.relative_to(root)) in readme, name
for file in skills.rglob("*"):
    assert not file.is_symlink(), file
    if file.suffix == ".json":
        json.loads(file.read_text())
    if file.suffix == ".py":
        ast.parse(file.read_text())
    if file.suffix == ".mjs":
        subprocess.run(["node", "--check", file], check=True)
scorer = skills / "botspill-score"
writer = skills / "botspill-write"
result = subprocess.check_output(["node", scorer / "scripts/score.mjs", scorer / "references/example.json"])
assert json.loads(result)["pitches"][0]["example"] is True
with tempfile.TemporaryDirectory() as temp:
    output = Path(temp) / "review.html"
    subprocess.run([sys.executable, writer / "scripts/review.py", writer / "assets/board.json", output], check=True)
    assert "<html" in output.read_text().lower()
print(f"Verified {len(names)} skills, linked files, scorer and review page.")

"""Fill README.md from docs/README.tmpl and results/results.json."""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[1]


def fmt(v):
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


def render():
    res = json.loads((ROOT / "results" / "results.json").read_text())
    tmpl = (ROOT / "docs" / "README.tmpl").read_text()
    return re.sub(r"\{\{(\w+)\}\}", lambda m: fmt(res[m.group(1)]), tmpl)


if __name__ == "__main__":
    (ROOT / "README.md").write_text(render())
    print("README.md written")

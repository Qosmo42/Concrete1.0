"""Validate the local Project Realignment release and its evaluation suite."""

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

sys.dont_write_bytecode = True
import evaluate as suite

ROOT = suite.PLUGIN
SKILLS = {suite.COORDINATOR, suite.DOMAIN, suite.CODE, suite.DESIGN}
HISTORY = suite.HERE / "prompt-words.json"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def yaml_data(text):
    try:
        import yaml
    except ImportError:
        # Stock macOS Python lacks PyYAML. Use the system Ruby safe loader.
        return json.loads(subprocess.check_output(
            ["ruby", "-ryaml", "-rjson", "-e", "puts JSON.generate(YAML.safe_load(STDIN.read))"],
            input=text, text=True, timeout=10))
    try:
        return yaml.safe_load(text)
    except yaml.YAMLError as exc:
        raise ValueError(str(exc)) from exc


def release():
    manifest = json.loads((ROOT / ".codex-plugin/plugin.json").read_text())
    version = manifest["version"]
    require(re.fullmatch(r"(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}", version),
            "Expected a stable MAJOR.MINOR.PATCH release")
    versions = re.findall(r"^## (\S+)", (ROOT.parent / "CHANGELOG.md").read_text(), re.M)
    require(versions and versions[0] == version and len(versions) == len(set(versions)),
            "Changelog must start with the manifest version and have unique entries")
    require(manifest["name"] == suite.COORDINATOR and manifest["skills"] == "./skills/",
            "Unexpected plugin identity or skills path")
    ui = manifest["interface"]
    require(ui["displayName"] == "Project Realignment" and ui["category"] == "Developer Tools"
            and 0 < len(ui["shortDescription"].strip()) <= 30
            and manifest["description"].strip() and ui["longDescription"] == manifest["description"],
            "Check plugin display metadata")
    prompts = ui["defaultPrompt"]
    require(isinstance(prompts, list) and 1 <= len(prompts) <= 3
            and all(isinstance(p, str) and 0 < len(p.strip()) <= 128 for p in prompts),
            "Invalid starter prompts")
    market = json.loads((ROOT.parent / ".agents/plugins/marketplace.json").read_text())
    sources = [p["source"] for p in market["plugins"] if p["name"] == manifest["name"]]
    require(market["name"] == "rl-local" and len(sources) == 1 and sources[0]["source"] == "local"
            and sources[0]["path"].startswith("./") and (ROOT.parent / sources[0]["path"]).resolve() == ROOT,
            "Expected one local marketplace entry resolving to this plugin")
    return version, market["name"]


def links(directory):
    # Only published content. Exclude Git internals, virtual environments and local runs.
    docs = list(directory.glob("*.md"))
    for path in ("plugin", "evaluations/cases", "evaluations/reports"):
        docs.extend((directory / path).rglob("*.md"))
    docs.extend((directory / "evaluations").glob("*.md"))
    for doc in docs:
        targets = set()
        for raw in re.findall(r"\]\(([^)]+)\)", doc.read_text()):
            url = urlsplit(raw.strip("<>"))
            if url.scheme or not url.path:
                continue
            target = (doc.parent / unquote(url.path)).resolve()
            boundary = ROOT if doc.is_relative_to(ROOT) else directory
            require(target.is_relative_to(boundary) and target.is_file(), f"{doc} broken link {raw}")
            targets.add(target)
        if doc == ROOT / "skills" / suite.COORDINATOR / "SKILL.md":
            for name in SKILLS - {suite.COORDINATOR}:
                require(ROOT / "skills" / name / "SKILL.md" in targets, f"Missing coordinator link to {name}")


def skills():
    folders = ROOT / "skills"
    expected = {folders / name / "SKILL.md" for name in SKILLS}
    require(set(folders.rglob("SKILL.md")) == expected, "Unexpected or missing skill files")
    counts, displays = {}, set()
    for path in sorted(expected):
        text = path.read_text()
        match = re.fullmatch(r"---\n(.*?)\n---\n(.+)", text, re.S)
        require(match and match[2].strip(), f"{path} missing frontmatter or body")
        meta = yaml_data(match[1])
        name = meta["name"]
        require(name == path.parent.name and name not in counts, f"{path} duplicate or mismatched name")
        require(0 < len(meta["description"].strip()) <= 1024, f"{name} invalid description")
        ui = yaml_data((path.parent / "agents/openai.yaml").read_text())["interface"]
        display = ui["display_name"].strip()
        require(display and display not in displays and 25 <= len(ui["short_description"].strip()) <= 64,
                f"{name} check display name and short description")
        require(ui.get("default_prompt") is None or f"${name}" in ui["default_prompt"],
                f"{name} default prompt must identify this skill")
        displays.add(display)
        counts[name] = len(text.split())
    return counts


def evaluations():
    cases = {p.name for p in suite.CASES.iterdir() if p.is_dir()}
    rubric = (suite.HERE / "RUBRIC.md").read_text()
    rows = re.findall(r"^\| (\d+) ·", rubric, re.M)
    require(sorted(rows) == sorted(cases) == sorted(suite.REQUESTS), "Case, request or rubric mismatch")
    for case, (skill, prompt) in suite.REQUESTS.items():
        require(skill in SKILLS and prompt.strip() and suite.snapshot(suite.CASES / case),
                f"Invalid behavior case {case}")
    routes = set()
    for case, (fixture, skill, prompt) in suite.ACTIVATION.items():
        require(fixture in cases and prompt.strip() and not any(n in prompt for n in SKILLS),
                f"Invalid or preselected activation case {case}")
        routes.add(skill)
    require(routes == SKILLS | {None}, "Activation must cover all four skills and no activation")


def installed(version, market):
    data = json.loads(subprocess.check_output(
        ["codex", "plugin", "list", "--marketplace", market, "--json"], text=True, timeout=30))
    matches = [p for p in data["installed"] if p["pluginId"] == f"{suite.COORDINATOR}@{market}"]
    require(len(matches) == 1 and matches[0]["enabled"] and matches[0]["installed"]
            and matches[0]["version"] == version and Path(matches[0]["source"]["path"]).resolve() == ROOT,
            "Codex must list this source and version as installed and enabled")
    home = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")
    cache = home / "plugins/cache" / market / suite.COORDINATOR / version
    require(cache.resolve() != ROOT and suite.snapshot(cache) == suite.snapshot(ROOT),
            f"Installed contents differ at {cache}")
    print(f"Enabled installation matches {cache}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--installed", action="store_true", help="also compare enabled user installation")
    parser.add_argument("--record", action="store_true", help="append counts for this release after checks")
    args = parser.parse_args()
    version, market = release()
    counts = skills()
    links(ROOT.parent)
    evaluations()
    history = json.loads(HISTORY.read_text())
    prior = [v for v in history if tuple(map(int, v.split("."))) < tuple(map(int, version.split(".")))]
    previous = max(prior, key=lambda v: tuple(map(int, v.split("."))))
    base = history[previous]
    print(f"Prompt words including frontmatter, {previous} to {version}")
    for key in counts:
        print(f"{key:28} {counts[key]:4} ({counts[key] - base[key]:+d})")
    total = sum(counts.values())
    print(f"Total {total} ({total - sum(base.values()):+d})")
    require(version not in history or history[version] == counts,
            "Prompt lengths changed after recording this version. Check the release version.")
    if args.installed:
        installed(version, market)
    if args.record and version not in history:
        history[version] = counts
        HISTORY.write_text(json.dumps(history, indent=2) + "\n")
    print(f"Validated {version}, {len(counts)} skills, {len(suite.REQUESTS)} behavior and "
          f"{len(suite.ACTIVATION)} activation cases.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, AttributeError, TypeError, subprocess.SubprocessError) as error:
        sys.exit(f"Validation failed: {error}")

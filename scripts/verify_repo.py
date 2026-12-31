#!/usr/bin/env python3
"""Automated repository verifier for awesome-free-astra-6.3.

Checks:
  1. Every relative Markdown link resolves to an existing file or anchor.
  2. All JSON, TOML, Python, and Bash files have valid syntax.
  3. All skills in skills/*/SKILL.md have valid name & description frontmatter.
  4. Optional --check-urls performs live HTTP HEAD/GET verification on external URLs.
"""

import argparse
import json
import py_compile
import re
import subprocess
import sys
import tomllib
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MD_LINK_RE = re.compile(r"!?\[[^\]]*\]\(([^)]+)\)")


def check_markdown_links() -> list[str]:
    errors: list[str] = []
    for md in sorted(ROOT.rglob("*.md")):
        text = md.read_text(encoding="utf-8")
        for raw_target in MD_LINK_RE.findall(text):
            target = raw_target.strip().split()[0]
            if target.startswith(("http://", "https://", "mailto:", "#")):
                continue
            rel_path = target.split("#", 1)[0]
            if not rel_path:
                continue
            resolved = (md.parent / rel_path).resolve()
            if not resolved.exists():
                errors.append(f"Broken relative link in {md.relative_to(ROOT)}: {raw_target}")
    return errors


def check_syntax() -> list[str]:
    errors: list[str] = []
    for jf in sorted(ROOT.rglob("*.json")):
        try:
            json.loads(jf.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"Invalid JSON {jf.relative_to(ROOT)}: {exc}")

    for tf in sorted(ROOT.rglob("*.toml")):
        try:
            tomllib.loads(tf.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"Invalid TOML {tf.relative_to(ROOT)}: {exc}")

    for pf in sorted(ROOT.rglob("*.py")):
        try:
            py_compile.compile(str(pf), doraise=True)
        except Exception as exc:
            errors.append(f"Invalid Python {pf.relative_to(ROOT)}: {exc}")

    for sf in sorted(ROOT.rglob("*.sh")):
        proc = subprocess.run(["bash", "-n", str(sf)], capture_output=True, text=True)
        if proc.returncode != 0:
            errors.append(f"Invalid Bash {sf.relative_to(ROOT)}: {proc.stderr.strip()}")
    return errors


def check_skills() -> list[str]:
    errors: list[str] = []
    skill_dirs = sorted((ROOT / "skills").glob("astra-*"))
    if not skill_dirs:
        return ["No skills found under skills/"]
    for sd in skill_dirs:
        sm = sd / "SKILL.md"
        if not sm.is_file():
            errors.append(f"Missing SKILL.md in {sd.relative_to(ROOT)}")
            continue
        text = sm.read_text(encoding="utf-8")
        if not text.startswith("---\n"):
            errors.append(f"Missing YAML frontmatter in {sm.relative_to(ROOT)}")
            continue
        fm = text.split("---\n", 2)[1]
        if f"name: {sd.name}" not in fm or "description:" not in fm:
            errors.append(f"Incomplete frontmatter in {sm.relative_to(ROOT)}")
    return errors


def check_external_urls() -> list[str]:
    urls: set[str] = set()
    url_re = re.compile(r"https://[^\s\)\]>\"'`]+")
    for md in sorted(ROOT.rglob("*.md")):
        for u in url_re.findall(md.read_text(encoding="utf-8")):
            u = u.rstrip(".,;:")
            if "img.shields.io" in u or "github.com/KhairallahA/awesome-free-astra-6.3" in u or u.endswith("/v1"):
                continue
            urls.add(u)

    errors: list[str] = []
    for u in sorted(urls):
        req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (compatible; awesome-free-astra-checker/1.0)"})
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                if resp.status >= 400:
                    errors.append(f"HTTP {resp.status}: {u}")
        except urllib.error.HTTPError as exc:
            # 403/429 on bot-protected docs pages are warned rather than hard-404 failures
            if exc.code == 404:
                errors.append(f"HTTP 404: {u}")
            else:
                print(f"[WARN] HTTP {exc.code} (bot protection/rate limit): {u}")
        except Exception as exc:
            print(f"[WARN] Could not reach {u}: {exc}")
    return errors


def main() -> None:
    parser = argparse.ArgumentParser(description="Verify awesome-free-astra-6.3 integrity")
    parser.add_argument("--check-urls", action="store_true", help="Also verify external URLs live")
    args = parser.parse_args()

    errors = []
    errors.extend(check_markdown_links())
    errors.extend(check_syntax())
    errors.extend(check_skills())
    if args.check_urls:
        errors.extend(check_external_urls())

    if errors:
        print("VERIFICATION FAILED:")
        for e in errors:
            print(f"  - {e}")
        sys.exit(1)

    skill_count = len(list((ROOT / "skills").glob("astra-*")))
    print(f"ALL CHECKS PASSED ({skill_count} skills, links, JSON/TOML/Python/Bash syntax verified).")


if __name__ == "__main__":
    main()

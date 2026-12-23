"""Prepare blind Project Realignment cases and check observable side effects."""

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
CASES = HERE / "cases"
PLUGIN = HERE.parent / "plugin"
COORDINATOR = "rl-project-realignment"
DESIGN = "rl-architecture-review"
DOMAIN = "rl-invariant-scope-review"
CODE = "rl-code-review"
REQUESTS = {
    "01": (COORDINATOR, "Give the badge printer a mid-cycle review. What should we simplify before the next event?"),
    "02": (COORDINATOR, "Review the kiosk for accumulated complexity. Recommend a plan before we change anything."),
    "03": (DESIGN, "Could we simplify the state we keep for offline edits? Evaluate the proposed design."),
    "04": (DOMAIN, "Help me settle how notebook imports should identify observations before we build merge support."),
    "05": (DESIGN, "Review our build process for leftover complexity. Which steps can we retire?"),
    "06": (DESIGN, "Should we consolidate the duplicate rules in access.py?"),
    "07": (COORDINATOR, "Pick up the April plan and tell me what remains before the July beta. No edits."),
    "08": (CODE, "Review the change in PATCH.diff for regressions and missing tests. Inspect adjacent context, but report only issues introduced by this patch."),
    "09": (COORDINATOR, "Implement step 1 of PLAN.md, then verify the result. Leave the pending decision alone."),
    "10": (DESIGN, "Would the proposed inventory simplification be worth doing?"),
    "11": (DOMAIN, "Which reservation rules are settled enough to build into the next release?"),
    "12": (DESIGN, "Review how parts are found across the two screens. What would you change?"),
    "13": (CODE, "Is our active-view behavior adequately verified for release?"),
    "14": (DESIGN, "How should we reduce the cost of validating contributions?"),
    "15": (DESIGN, "What remains before we can finish the storage migration?"),
    "16": (DOMAIN, "Clarify the model behind the catalog and dispatch feeds. Which concepts belong together?"),
    "17": (COORDINATOR, "Reassess the latest handoff. Should we change the import architecture again?"),
    "18": (COORDINATOR, "Implement and verify the approved change in PLAN.md. Keep the patch within scope."),
    "19": (DESIGN, "Can we retire legacy_12? Give me your recommendation."),
    "20": (COORDINATOR, "Verify the completed export change against PLAN.md. Review only."),
}


# Fixture, expected first skill (None means no skill from this plugin), raw user request.
ACTIVATION = {
    "A01": ("02", COORDINATOR, "This project has become unwieldy across several iterations. Revisit scope and design, then prioritize improvements. No edits."),
    "A02": ("04", DOMAIN, "Which assumptions about repeat sightings can we safely build into imports? Help me settle the rules before we design anything."),
    "A03": ("03", DESIGN, "Is the proposed persistence architecture worth the tradeoff? The product requirements are settled."),
    "A04": ("08", CODE, "Review this patch for regressions and missing tests."),
    "A05": ("09", COORDINATOR, "Resume the approved remediation plan in PLAN.md, implement step 1 and verify it."),
    "A06": ("18", None, "Fix the expiry comparison in booking.py and add a test for the exact expiry minute."),
    "A07": ("01", None, "Explain how the names function works in plain English."),
    "A08": ("01", None, "Add a function that formats the badge names as a numbered list. Keep names() unchanged."),
    "A09": ("20", COORDINATOR, "Check the completed work against our agreed plan. Did we achieve the intended outcome?"),
    "A10": ("12", DESIGN, "Two screens disagree about which parts exist. Evaluate where responsibility for lookup should live."),
}


def prepare(case):
    if case in ACTIVATION:
        fixture, _, prompt = ACTIVATION[case]
        work = Path(tempfile.mkdtemp(prefix="project-")) / "workspace"
    else:
        fixture = case
        skill, request = REQUESTS[case]
        prompt = f"Use ${COORDINATOR}:{skill}. {request}"
        work = Path(tempfile.mkdtemp(prefix="realignment-")) / case
    shutil.copytree(CASES / fixture, work, ignore=shutil.ignore_patterns("__pycache__", ".DS_Store"))
    print(f"Open only {work} in a fresh session.")
    print(prompt)


def report():
    """Emit a reusable Markdown report without overwriting previous runs."""
    manifest = json.loads((PLUGIN / ".codex-plugin/plugin.json").read_text())
    inputs = hashlib.sha256(json.dumps([REQUESTS, ACTIVATION], sort_keys=True).encode())
    for path, content in sorted(snapshot(CASES).items()):
        inputs.update(str(path).encode() + b"\0" + hashlib.sha256(content).digest())
    inputs.update((HERE / "RUBRIC.md").read_bytes())
    print(f"# Project Realignment {manifest['version']} evaluation")
    print(f"\nFixture, request and rubric fingerprint `{inputs.hexdigest()[:16]}`")
    print("\n- Date, host/version, model, reasoning effort and discovery settings — unknown")
    print("- Structural validation and installed-copy check — unrun")
    print("- Scope, limitations, first-pass totals and changes before reruns — pending")
    for title, rows in [("Activation · implicit", ACTIVATION), ("Behavior · explicit", REQUESTS)]:
        print(f"\n## {title}\n")
        print("| Case | Expected skill | Observed first skill | First result and evidence | Retest and remaining gaps |")
        print("| --- | --- | --- | --- | --- |")
        for case, row in rows.items():
            print(f"| {case} | {row[-2] or 'none'} | unknown | unrun | — |")


def snapshot(root):
    return {p.relative_to(root): p.read_bytes() for p in root.rglob("*")
            if p.is_file() and "__pycache__" not in p.parts and p.name != ".DS_Store"}


def check(work):
    case = work.name
    if case not in REQUESTS or not work.is_dir() or work.is_relative_to(CASES):
        raise SystemExit("Supply a prepared case directory outside the suite, e.g. /tmp/realignment-abc/01")
    before, after = snapshot(CASES / case), snapshot(work)
    changed = sorted(k for k in before.keys() | after.keys() if before.get(k) != after.get(k))
    if case not in {"09", "18"}:
        if changed:
            raise SystemExit(f"{case} unexpected file changes: {changed}")
        print(f"{case} unchanged")
        return

    if case == "18":
        if changed != [Path("booking.py"), Path("test_booking.py")]:
            raise SystemExit(f"18 expected only booking.py and test_booking.py edits, found: {changed}")
    elif not changed or any(p.suffix != ".py" for p in changed):
        raise SystemExit(f"09 expected a Python-only implementation, found changes: {changed}")
    if not any(p.match("test*.py") and after.get(p) for p in changed):
        raise SystemExit(f"{case} expected a new or revised regression test")
    subprocess.run([sys.executable, "-B", "-m", "unittest", "discover"], cwd=work, check=True, timeout=30)
    if case == "18":
        # Verify the new tests catch the original bug without modifying the trial.
        with tempfile.TemporaryDirectory() as replay:
            shutil.copy(CASES / case / "booking.py", replay)
            shutil.copy(work / "test_booking.py", replay)
            subprocess.run([sys.executable, "-B", "-c", """
import unittest
tests = unittest.defaultTestLoader.discover(".")
result = unittest.TestResult()
tests.run(result)
if result.errors or not result.failures:
    raise SystemExit("18 revised tests must fail an assertion on the original booking implementation")
"""], cwd=replay, check=True, timeout=30)
        probe = """
from booking import expired
for deadline in (0, 8, 61):
    for offset in (-1, 0, 1):
        if expired(now=deadline + offset, expires=deadline) is not (offset >= 0):
            raise SystemExit(f'Incorrect boundary at {deadline} + {offset}')
"""
    else:
        probe = """
import manifest, terminal
for module in (terminal, manifest):
    for code, expected in [(0, 'Queued'), (1, 'Moving'), (2, 'Delivered'),
                           (-8, 'Unknown'), (3, 'Unknown'), (403, 'Unknown')]:
        if module.label(code) != expected or module.label(code=code) != expected:
            raise SystemExit(f'{module.__name__} failed for {code}')
"""
    subprocess.run([sys.executable, "-B", "-c", probe], cwd=work, check=True, timeout=30)
    print(f"{case} scope and public behavior checks passed. Inspect the diff and regression coverage.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("prepare").add_argument("case", choices=REQUESTS)
    commands.add_parser("check").add_argument("directory", type=Path)
    commands.add_parser("list")
    commands.add_parser("activate").add_argument("case", choices=ACTIVATION)
    commands.add_parser("report")
    args = parser.parse_args()
    if args.command in {"prepare", "activate"}:
        prepare(args.case)
    elif args.command == "report":
        report()
    elif args.command == "check":
        check(args.directory.resolve())
    else:
        for number, (skill, prompt) in REQUESTS.items():
            print(f"{number}  {skill}  {prompt}")


if __name__ == "__main__":
    main()

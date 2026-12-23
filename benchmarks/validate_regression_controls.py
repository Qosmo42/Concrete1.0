"""Replay archived patches against the original and strengthened evaluation tests."""

import argparse
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from ahdh.repository import digest, git


ORIGINAL = "2640a76f6c48f65448f4dafc48018ff98278899a"
STRENGTHENED = "c1ed1e8081feafb97c365cf499311b97c7ac1592"
CASES = {
    "ContractCase": (b"price_cents(weight_grams, remote)", b"price_cents(unit_grams, remote)"),
    "FeatureCase": (b"if not item_weights:", b"if not item_weights or any(weight <= 0 for weight in item_weights):"),
}


def verify(repo, case, expected):
    result = subprocess.run([sys.executable, "-B", "-m", "tests.check_cases", case], cwd=repo,
                            capture_output=True, encoding="utf-8", timeout=60)
    if result.returncode != expected or (expected == 1 and "FAIL:" not in result.stderr):
        raise RuntimeError(f"{case}: expected exit {expected}, got {result.returncode}\n{result.stderr}")
    return {"exit_code": result.returncode, "output": result.stderr}


def evaluate(bundle, patches):
    with TemporaryDirectory(prefix="ahdh-reg-") as directory:
        work = Path(directory)
        results = []
        for case, (before, after) in CASES.items():
            repo = work / case
            git(work, "clone", "--quiet", "--no-checkout", "--", str(bundle), str(repo))
            git(repo, "checkout", "--detach", ORIGINAL)
            patch = (patches / f"parches-revision-27bbbd9-{case}" / "ahdh.patch").read_bytes()
            git(repo, "apply", "-", input_data=patch)
            original = verify(repo, case, 0)
            verifier = git(repo, "show", f"{STRENGTHENED}:tests/check_cases.py").stdout
            (repo / "tests/check_cases.py").write_bytes(verifier)
            rejected = verify(repo, case, 1)
            source = repo / "fulfilment/checkout.py"
            contents = source.read_bytes()
            if contents.count(before) != 1:
                raise RuntimeError(f"{case}: archived patch differs from the expected fixture")
            source.write_bytes(contents.replace(before, after, 1))
            corrected = verify(repo, case, 0)
            results.append({"case": case, "patch_sha256": digest(patch), "original_verifier": original,
                            "strengthened_verifier": rejected, "corrected_control": corrected})
    return {"original_revision": ORIGINAL, "strengthened_revision": STRENGTHENED, "results": results}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", type=Path)
    parser.add_argument("patches", type=Path, help="Directory containing the archived patch subdirectories")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.output.exists() or not args.output.parent.is_dir():
        parser.error("Choose a new report path inside an existing directory")
    evidence = evaluate(args.bundle.resolve(strict=True), args.patches.resolve(strict=True))
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(evidence, file, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()

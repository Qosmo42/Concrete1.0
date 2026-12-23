"""Compare a manual local editing flow with AHDH through patch verification."""

import argparse
from contextlib import nullcontext
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import perf_counter

from ahdh.core import Ollama, local_endpoint
from ahdh.repository import digest, git, validate_path
from benchmarks.benchmark_manual_context import evaluate


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--case", required=True)
    parser.add_argument("--read", action="append", default=[], help="Reference file in the manual flow")
    parser.add_argument("--ahdh-read", action="append", default=[], help="Read-only reference in the AHDH flow")
    parser.add_argument("--endpoint", default="http://127.0.0.1:11434")
    parser.add_argument("--model", default="mimo-v2.6:9b")
    parser.add_argument("--ahdh-first", action="store_true", help="Run AHDH before the direct model call")
    parser.add_argument("--patch-dir", type=Path, help="New directory for verified patches from both flows")
    parser.add_argument("--retain-review", action="store_true", help="Keep isolated review clones and the AHDH journal in the patch directory")
    args = parser.parse_args()
    if args.retain_review and args.patch_dir is None:
        parser.error("--retain-review requires --patch-dir")
    repo = args.repo.resolve(strict=True)
    revision = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
    if args.output.exists() or args.output.resolve().is_relative_to(repo):
        parser.error("Choose a new report path outside the evaluation repository")
    if git(repo, "status", "--porcelain").stdout:
        parser.error("The evaluation repository must be clean")
    if args.patch_dir is not None:
        patch_dir = args.patch_dir.resolve()
        if patch_dir.exists() or patch_dir.is_relative_to(repo) or args.output.resolve().is_relative_to(patch_dir):
            parser.error("Choose a new patch directory outside the repository and separate from the report")
        args.patch_dir = patch_dir
    else:
        patch_dir = None
    manual_patch = patch_dir / "manual.patch" if patch_dir else None
    cases = json.loads(git(repo, "show", f"{revision}:cases.json").stdout.decode("utf-8-sig"))
    case = next((item for item in cases if item["case"] == args.case), None)
    if case is None:
        parser.error("Unknown evaluation case")
    if patch_dir:
        patch_dir.mkdir()
    client = Ollama(local_endpoint(args.endpoint), args.model)
    model = client.local_model()
    client.request("/api/generate", {
        "model": args.model, "prompt": "Ready", "stream": False, "think": False,
        "options": {"num_ctx": 8192, "num_predict": 1},
    })
    if args.ahdh_first:
        ahdh = run_ahdh(repo, revision, case, args)
        manual = run_manual(repo, revision, client, model, case, args.read, manual_patch)
    else:
        manual = run_manual(repo, revision, client, model, case, args.read, manual_patch)
        ahdh = run_ahdh(repo, revision, case, args)
    if git(repo, "status", "--porcelain").stdout or git(repo, "rev-parse", "HEAD").stdout.decode().strip() != revision:
        raise RuntimeError("The evaluation repository changed")
    model_digest = model.get("digest")
    if not model_digest or client.local_model().get("digest") != model_digest:
        raise RuntimeError("The model digest is missing or changed during the benchmark")
    if any(value != model_digest for value in ahdh["model_digests"]):
        raise RuntimeError("AHDH used a different model digest")
    baseline = ahdh["baseline_exit"]
    if baseline is not None and manual.get("baseline_exit") is not None and baseline != manual["baseline_exit"]:
        raise RuntimeError("The baseline check differs across flows")
    patches = {path.stem: {"file": path.name, "sha256": digest(path.read_bytes())}
               for path in patch_dir.glob("*.patch")} if patch_dir else {}
    if args.retain_review and "manual" in patches:
        manual_repo = review_clone(repo, revision, patch_dir / "manual-repo")
        manual["review"] = {"repo": str(manual_repo)}
    with args.output.open("x", encoding="utf-8") as file:
        json.dump({"case": args.case, "revision": revision, "model": args.model,
                   "model_digest": model_digest, "model_condition": "prewarmed", "max_attempts": 1,
                   "manual_references_in_prompt_order": args.read,
                   "order": ["ahdh", "manual"] if args.ahdh_first else ["manual", "ahdh"],
                   "manual": manual, "ahdh": ahdh, "patches": patches}, file, indent=2)


def run_manual(repo, revision, client, model, case, references, patch_output=None):
    manual_started = perf_counter()
    files = {path: git(repo, "show", f"{revision}:{path}").stdout.decode("utf-8")
             for path in dict.fromkeys(map(validate_path, [*case["files"], *references]))}
    try:
        manual = evaluate(repo, revision, client, model, case, files, patch_output)
    except (ValueError, KeyError) as error:
        manual = {"result": "proposal_failed", "error": str(error),
                  "files": sorted(files), "source_bytes": sum(len(text.encode()) for text in files.values())}
    manual["wall_seconds"] = perf_counter() - manual_started
    return manual


def review_clone(repo, revision, clone):
    git(clone.parent, "clone", "--no-local", "--no-checkout", "--", str(repo), str(clone))
    git(clone, "checkout", "--detach", revision)
    return clone


def run_ahdh(repo, revision, case, args):
    review = None
    if args.retain_review:
        clone = review_clone(repo, revision, args.patch_dir / "ahdh-repo")
        state = args.patch_dir / "ahdh-state"
        state.mkdir()
        repo = clone
        location = nullcontext(state)
        review = {"repo": str(repo), "state": str(state)}
    else:
        location = TemporaryDirectory(prefix="ahdh-full-flow-")
    with location as directory:
        state = Path(directory)
        manifest = state / "task.json"
        manifest.write_text(json.dumps({
            "version": 1, "repo": str(repo), "objective": case["objective"], "files": case["files"],
            "verify": case.get("verify", ["py.exe", "-3.12", "-B", "-m", "tests.check_cases", args.case]),
            "max_attempts": 1, "endpoint": args.endpoint, "model": args.model, "read_only": args.ahdh_read,
        }), encoding="utf-8")

        def cli(*command, check=True):
            result = subprocess.run(
                [sys.executable, "-X", "utf8", "-m", "ahdh", "--state-dir", str(state), *map(str, command)],
                capture_output=True, encoding="utf-8", timeout=240, check=check,
            )
            if not result.stdout:
                raise RuntimeError(result.stderr)
            return json.loads(result.stdout)

        started = perf_counter()
        run = cli("run", manifest, check=False)
        wall = perf_counter() - started
        events = cli("show", run["id"])
        metrics = cli("metrics", "--json", run["id"])[0]
        if run["status"] == "review" and args.patch_dir is not None:
            source = state / "artifacts" / f"{run['id']}.patch"
            (args.patch_dir / "ahdh.patch").write_bytes(source.read_bytes())
        if review is not None:
            review["id"] = run["id"]
    baseline = next((event["exit_code"] for event in events if event["event"] == "baseline"), None)
    error = next((event["error"] for event in reversed(events) if "error" in event), None)
    model_digests = sorted({event["digest"] for event in events
                            if event["event"] == "proposal" and event.get("digest")})
    return {"result": run["status"], "wall_seconds": wall, "metrics": metrics,
            "baseline_exit": baseline, "read_only": args.ahdh_read, "error": error, "review": review,
            "model_digests": model_digests}


if __name__ == "__main__":
    main()

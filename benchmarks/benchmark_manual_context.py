"""Compare explicit manual context with AHDH selection for one editing attempt."""

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter

from ahdh.context import select_context
from ahdh.core import Ollama, apply_proposal, local_endpoint, verify
from ahdh.repository import git


def evaluate(repo, revision, client, model, case, files, patch_output=None):
    started = perf_counter()
    with TemporaryDirectory(prefix="ahdh-context-pair-") as directory:
        checkout = Path(directory) / "checkout"
        git(repo, "clone", "--no-local", "--no-checkout", "--", str(repo), str(checkout))
        git(checkout, "checkout", "--detach", revision)
        args = case.get("verify", ["py.exe", "-3.12", "-B", "-m", "tests.check_cases", case["case"]])
        baseline, _ = verify(checkout, args)
        request_started = perf_counter()
        usage = generation_seconds = None
        verdict = {"result": "proposal_failed", "verification_exit": None, "verification_output": None}
        try:
            edits, usage = client.propose(case["objective"], files, case["files"], model)
            generation_seconds = perf_counter() - request_started
            apply_proposal(checkout, {path: files[path] for path in case["files"]}, edits)
            patch = git(checkout, "diff", "--no-ext-diff", "--no-textconv", "--binary", revision).stdout
            if not patch:
                raise ValueError("The proposal did not change tracked files")
        except (ValueError, KeyError, TypeError) as error:
            if generation_seconds is None:
                generation_seconds = perf_counter() - request_started
            verdict["error"] = str(error)
        else:
            result, diagnostic = verify(checkout, args)
            verdict.update(result="verified" if result == 0 else "verification_failed",
                           verification_exit=result, verification_output=diagnostic)
            if result == 0 and patch_output is not None:
                patch_output.write_bytes(patch)
    return {
        "source_bytes": sum(len(content.encode()) for content in files.values()),
        "files": sorted(files), "baseline_exit": baseline, **verdict,
        "generation_seconds": generation_seconds,
        "total_seconds": perf_counter() - started, "usage": usage,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--case", required=True)
    parser.add_argument("--pairs", type=int, default=1)
    comparison = parser.add_mutually_exclusive_group()
    comparison.add_argument("--read", action="append", default=[], help="Additional manually selected read-only file")
    comparison.add_argument("--alternate-objective", type=Path,
                            help="Compare equivalent objectives with identical automatically selected context")
    parser.add_argument("--endpoint", default="http://127.0.0.1:11434")
    parser.add_argument("--model", default="mimo-v2.6:9b")
    args = parser.parse_args()
    if args.pairs < 1:
        parser.error("--pairs must be positive")
    repo = args.repo.resolve(strict=True)
    if args.output.exists() or not args.output.parent.is_dir() or args.output.resolve().is_relative_to(repo):
        parser.error("Choose a new report path outside the evaluation repository")
    if git(repo, "status", "--porcelain").stdout:
        parser.error("The evaluation repository must be clean")
    try:
        endpoint = local_endpoint(args.endpoint)
    except ValueError as error:
        parser.error(str(error))
    revision = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
    cases = json.loads(git(repo, "show", f"{revision}:cases.json").stdout.decode("utf-8-sig"))
    case = next((case for case in cases if case["case"] == args.case), None)
    if case is None:
        parser.error("Unknown case")
    paths = dict.fromkeys([*case["files"], *args.read])
    manual = {path: git(repo, "show", f"{revision}:{path}").stdout.decode("utf-8") for path in paths}
    automatic = select_context(repo, revision, tuple(case["files"]), (), case["objective"]).files
    client = Ollama(endpoint, args.model)
    model = client.local_model()
    client.request("/api/generate", {
        "model": args.model, "prompt": "Ready", "stream": False, "think": False,
        "options": {"num_ctx": 8192, "num_predict": 1},
    })
    if args.alternate_objective:
        alternate = args.alternate_objective.read_text(encoding="utf-8-sig").strip()
        if not alternate:
            parser.error("The alternate objective cannot be empty")
        variants = (("original", case, automatic), ("alternate", {**case, "objective": alternate}, automatic))
    else:
        variants = (("manual", case, manual), ("ahdh", case, automatic))
    pairs = []
    for index in range(args.pairs):
        order = variants if index % 2 == 0 else variants[::-1]
        results = {}
        for name, variant, files in order:
            try:
                results[name] = evaluate(repo, revision, client, model, variant, files)
            except (OSError, ValueError, KeyError) as error:
                results[name] = {"error": str(error)}
            print(f"Pair {index + 1}: {name} completed", flush=True)
        pairs.append({"order": [name for name, _, _ in order], "results": results})
    if git(repo, "status", "--porcelain").stdout or git(repo, "rev-parse", "HEAD").stdout.decode().strip() != revision:
        raise RuntimeError("The evaluation repository changed")
    if client.local_model().get("digest") != model.get("digest"):
        raise RuntimeError("The model digest changed during the benchmark")
    with args.output.open("x", encoding="utf-8") as file:
        json.dump({"revision": revision, "case": case["case"], "model": args.model,
                   "model_digest": model.get("digest"),
                   "objectives": {name: variant["objective"] for name, variant, _ in variants},
                   "pairs": pairs}, file, indent=2)



if __name__ == "__main__":
    main()

"""Exercise the preview, run and review workflow used from Codex."""

import argparse
import json
from pathlib import Path
import subprocess

from ahdh.repository import digest, git


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("product", type=Path, help="Directory containing ahdh.cmd")
    parser.add_argument("manifest", type=Path)
    parser.add_argument("state", type=Path, help="New directory for the validation state")
    args = parser.parse_args()
    launcher = (args.product / "ahdh.cmd").resolve(strict=True)
    state = args.state.resolve()
    if state.exists():
        parser.error("Choose a new state directory")
    manifest = args.manifest.resolve(strict=True)

    def cli(*command, check=True):
        return subprocess.run([str(launcher), "--state-dir", str(state), *map(str, command)],
                              capture_output=True, encoding="utf-8", timeout=240, check=check)

    preview = json.loads(cli("preview", manifest).stdout)
    repo = Path(preview["repo"])
    if git(repo, "status", "--porcelain").stdout:
        parser.error("Use a clean evaluation repository")
    invocation = cli("run", manifest, "--expect-preview", preview["sha256"], check=False)
    if not invocation.stdout.strip():
        parser.error(invocation.stderr.strip())
    result = json.loads(invocation.stdout)
    events = json.loads(cli("show", result["id"]).stdout)
    queued = next(event for event in events if event["event"] == "queued")
    if queued.get("preview_sha256") != preview["sha256"]:
        raise RuntimeError("The journal did not preserve the reviewed preview")
    if git(repo, "status", "--porcelain").stdout or any(
            event["event"] in {"approved", "applied"} for event in events):
        raise RuntimeError("The evaluation repository or approval state changed")
    if git(repo, "rev-parse", "HEAD").stdout.decode().strip() != preview["revision"]:
        raise RuntimeError("The evaluation revision changed")
    report = {"run": result, "revision": preview["revision"], "preview_sha256": preview["sha256"],
              "repository_clean": True, "applied": False}
    if result["status"] == "review":
        patch = (state / "artifacts" / f"{result['id']}.patch").read_bytes()
        report["patch_sha256"] = digest(patch)
        if report["patch_sha256"] not in cli("review", result["id"]).stdout:
            raise RuntimeError("The CLI review did not show the verified patch hash")
    print(json.dumps(report, indent=2))
    return invocation.returncode


if __name__ == "__main__":
    raise SystemExit(main())

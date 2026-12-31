#!/usr/bin/env python3
"""Plan or execute provider-independent image/video tasks. No third-party Python dependencies."""
import argparse
import json
import sys
from pathlib import Path

from media_api.config import MediaError, estimate, load_provider, read_json, validate_tasks
from media_api.provider import OpenAICompatibleProvider
from media_api.runner import run_tasks

HERE = Path(__file__).resolve().parent.parent
DEFAULT_CONFIG = HERE / "providers.local.json" if (HERE / "providers.local.json").exists() else HERE / "providers.example.json"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("models", "plan", "run"):
        command = sub.add_parser(name)
        command.add_argument("--config", type=Path, default=DEFAULT_CONFIG)
        command.add_argument("--provider")
        if name != "models":
            command.add_argument("tasks", type=Path)
            command.add_argument("--only", nargs="+", help="Select task IDs, for example --only s1")
        if name == "run":
            command.add_argument("--out", type=Path, required=True)
            command.add_argument("--execute", action="store_true", help="Submit paid tasks only after approval; otherwise only plan locally")
            command.add_argument("--poll-interval", type=float, default=15)
            command.add_argument("--wait-timeout", type=float, default=900)
    args = parser.parse_args()
    try:
        provider = load_provider(args.config, args.provider)
        if args.command == "models":
            print(json.dumps(OpenAICompatibleProvider(provider).models(), ensure_ascii=False, indent=2))
            return 0
        tasks = read_json(args.tasks)
        validate_tasks(tasks, provider, args.tasks.resolve().parent)
        selected = [task for task in tasks if args.only is None or task["id"] in args.only]
        if not selected or (args.only and set(args.only) - {task["id"] for task in tasks}):
            raise MediaError("--only contains unknown task IDs")
        summary = {"provider": provider["name"], "base_url": provider["base_url"],
                   "tasks": [{"id": task["id"], "kind": task["kind"], "model": task["model"],
                              **({"duration": task["duration"]} if task["kind"] == "video" else {})} for task in selected],
                   "estimate": estimate(selected, provider)}
        print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
        if args.command == "plan" or not args.execute:
            print("Plan only: no API calls or uploads. Use run --execute after approving the selected tasks.")
            return 0
        run_tasks(tasks, provider, args.tasks.resolve().parent, args.out, args.only,
                  args.poll_interval, args.wait_timeout)
        print(f"Saved media and clips.json in {args.out.resolve()}")
        return 0
    except (MediaError, OSError, ValueError, KeyError, TypeError):
        # Only our own messages may be printed; third-party responses can echo credentials or signed URLs.
        error = sys.exc_info()[1]
        print(str(error) if isinstance(error, MediaError) else "Invalid configuration, task file or local filesystem operation", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("Interrupted. Rerun with the same tasks, config and output directory to resume saved video tasks.", file=sys.stderr)
        return 130


if __name__ == "__main__":
    sys.exit(main())

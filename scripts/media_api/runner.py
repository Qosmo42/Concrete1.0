import hashlib
import json
import time
from pathlib import Path

from .config import MediaError, read_json, task_reference, validate_tasks, write_json
from .provider import OpenAICompatibleProvider


def fingerprint(task, config, root):
    profile = {key: value for key, value in config.items() if key not in ("config_dir", "pricing", "pricing_checked_at")}
    value = {"task": task, "profile": profile}
    reference = task_reference(task, root)
    if isinstance(reference, Path):
        value["image_sha256"] = hashlib.sha256(reference.read_bytes()).hexdigest()
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def file_hash(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as source:
        while chunk := source.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def export_clips(state, output):
    clips = {sid: {"src": item["output"]} for sid, item in state["tasks"].items()
             if item["kind"] == "video" and item["status"] == "completed"}
    write_json(output / "clips.json", clips)


def run_tasks(tasks, config, root, output, only=None, poll_interval=15, wait_timeout=900):
    validate_tasks(tasks, config, root)
    selected = [task for task in tasks if only is None or task["id"] in only]
    if not selected or (only and set(only) - {task["id"] for task in tasks}):
        raise MediaError("--only contains unknown task IDs")
    if poll_interval < 0 or wait_timeout <= 0:
        raise MediaError("Polling interval must be non-negative and timeout must be positive")
    api = OpenAICompatibleProvider(config)
    output = Path(output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    lock = output / ".media.lock"
    try:
        handle = lock.open("x")
    except FileExistsError:
        raise MediaError("Output directory is locked; check for an active run before removing .media.lock") from None
    try:
        with handle:
            import os
            handle.write(str(os.getpid()))
        return _run(selected, config, root, output, api, poll_interval, wait_timeout)
    finally:
        lock.unlink(missing_ok=True)


def _run(tasks, config, root, output, api, poll_interval, wait_timeout):
    state_path = output / "state.json"
    state = read_json(state_path) if state_path.exists() else {"version": 1, "provider": config["name"], "tasks": {}}
    if state.get("version") != 1 or state.get("provider") != config["name"]:
        raise MediaError("Output state belongs to a different provider or format")
    # Validate the whole selected batch before incurring any charges.
    for task in tasks:
        sid = task["id"]
        saved = state["tasks"].get(sid)
        if saved and saved["fingerprint"] != fingerprint(task, config, root):
            raise MediaError(f"{sid}: task, reference or provider configuration changed; use a new output directory")
        if saved and saved["status"] in ("submitting", "submission_unknown", "failed"):
            raise MediaError(f"{sid}: submission is unresolved or failed; inspect the console before an explicitly approved new attempt")
        if saved and saved["status"] == "completed":
            path = output / saved["output"]
            if not path.is_file() or file_hash(path) != saved.get("sha256"):
                raise MediaError(f"{sid}: completed media is missing or changed; refusing to overwrite or regenerate it")
        if not saved:
            suffix = ".mp4" if task["kind"] == "video" else ".png"
            if (output / "gen" / (sid + suffix)).exists():
                raise MediaError(f"{sid}: output file already exists without task state; refusing to overwrite it")
    for task in tasks:
        sid, kind = task["id"], task["kind"]
        saved = state["tasks"].get(sid)
        if saved and saved["status"] == "completed":
            print(f"{sid}: already downloaded; skipped")
            continue
        if saved is None:
            saved = {"kind": kind, "status": "submitting", "fingerprint": fingerprint(task, config, root),
                     "output": f"gen/{sid}.{'mp4' if kind == 'video' else 'png'}"}
            state["tasks"][sid] = saved
            write_json(state_path, state)
            try:
                if kind == "video":
                    saved["remote_id"] = api.create_video(task, root)
                    saved["status"] = "queued"
                    write_json(state_path, state)
                else:
                    api.create_image(task, root, output / saved["output"])
                    saved["status"] = "completed"
                    saved["sha256"] = file_hash(output / saved["output"])
                    write_json(state_path, state)
            except Exception:
                saved["status"] = "submission_unknown"
                write_json(state_path, state)
                raise
        if kind == "video":
            deadline = time.monotonic() + wait_timeout
            while True:
                result = api.video_status(saved["remote_id"])
                status = result["status"]
                print(f"{sid}: {status}", flush=True)
                if status not in ("completed", "succeeded"):
                    saved["status"] = status
                    write_json(state_path, state)
                if status in ("failed", "cancelled", "canceled"):
                    saved["status"] = "failed"
                    write_json(state_path, state)
                    raise MediaError(f"{sid}: provider generation failed; no automatic paid retry")
                if status in ("completed", "succeeded"):
                    # Persist a resumable state before downloading; a failed GET must never trigger a new POST.
                    saved["status"] = "downloading"
                    write_json(state_path, state)
                    api.save_video(saved["remote_id"], result, output / saved["output"])
                    saved["status"] = "completed"
                    saved["sha256"] = file_hash(output / saved["output"])
                    write_json(state_path, state)
                    export_clips(state, output)
                    break
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise MediaError(f"{sid}: polling timed out; rerun the same command to resume without resubmitting")
                time.sleep(min(poll_interval, remaining))
        export_clips(state, output)
    export_clips(state, output)
    return state

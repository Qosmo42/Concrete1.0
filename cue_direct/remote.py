"""Build the reviewed body locally. Only send() ever accesses a network."""

import base64
import http.client
import json
import os

from .captions import FIELDS, export
from .media import MODEL, digest, load_frames, read, save


def payload(audio, prompt, frames=()):
    item = dict(
        type="object",
        properties={k: {"type": v} for k, v in FIELDS.items()},
        required=list(FIELDS),
        additionalProperties=False,
    )
    schema = dict(
        type="object",
        properties={"cues": dict(type="array", items=item)},
        required=["cues"],
        additionalProperties=False,
    )
    content = [
        {"type": "input_audio", "audio_url": "data:audio/wav;base64," + base64.b64encode(audio).decode()},
        {"type": "input_text", "text": prompt},
    ]
    content.extend(
        dict(
            type="input_image",
            image_url="data:image/jpeg;base64," + base64.b64encode(b).decode(),
            detail="high",
        )
        for b in frames
    )
    return dict(
        model=MODEL,
        store=False,
        input=[dict(role="user", content=content)],
        text={"format": dict(type="json_schema", name="captions", strict=True, schema=schema)},
    )


def request_bytes(audio, prompt, frames):
    return json.dumps(payload(audio, prompt, frames), sort_keys=True, separators=(",", ":")).encode()


def inspect_job(job, meta, audio, prompt):
    frames = load_frames(job, meta)
    attempted = (job / "attempt.json").exists()
    if (job / "subtitles/review.html").is_file():
        message = "Open subtitles/review.html to review this result."
    elif (job / "subtitles").exists():
        message = "Inspect existing files in subtitles. The CLI will not overwrite them."
    elif attempted and (job / "response.json").is_file():
        message = "If the response is complete, run cue-direct recover JOB locally."
    elif attempted or (job / "http.json").exists() or (job / "response.json").exists():
        message = "Check receipts and account usage. Do not retry an uncertain request."
    else:
        message = "Review the listed files. Put the model answer in JOB/answer.json and run cue-direct finish JOB."
    if meta.get("demo"):
        return dict(meta, next=message, offline_only=True)
    body = request_bytes(audio, prompt, frames)
    files = ["blind.wav", "prompt.txt"] + [f"sheet-{i + 1:02}.jpg" for i in range(len(frames))]
    return {
        **meta,
        "files_to_review": files,
        "inline_request_bytes": len(body),
        "request_sha256": digest(body),
        "destination": "https://api.openai.com/v1/responses",
        "already_attempted": attempted,
        "next": message,
    }


def recover(job, meta):
    """An incomplete or refused response never becomes subtitles."""
    path = job / "response.json"
    if not path.is_file():
        raise ValueError("No saved response. Check receipts and account usage before another request.")
    receipt = read(job / "attempt.json")
    if any(
        receipt.get(k) != meta.get(k) for k in ("model", "audio_sha256", "prompt_sha256", "visual_sha256")
    ):
        raise ValueError("Saved response belongs to different inputs.")
    out = read(path)
    if not isinstance(out, dict) or out.get("status") != "completed":
        raise ValueError("Incomplete response. Inspect response.json locally.")
    items = [v for p in out.get("output", []) if p.get("type") == "message" for v in p["content"]]
    if len(items) != 1 or items[0].get("type") != "output_text":
        raise ValueError("Refusal, missing or ambiguous output. Inspect response.json locally.")
    return export(job, json.loads(items[0]["text"]), meta)


def send(job, confirm, meta, audio, prompt):
    if meta.get("demo"):
        raise ValueError("Demo jobs are offline only.")
    if any((job / name).exists() for name in ("attempt.json", "response.json", "http.json", "subtitles")):
        raise ValueError(
            "Existing output or attempt. Use recover for a saved response. Check usage before retrying."
        )
    body = request_bytes(audio, prompt, load_frames(job, meta))
    if confirm != digest(body):
        raise ValueError("Request does not match. Inspect the full job and its request_sha256.")
    key = os.environ.get("OPENAI_API_KEY", "")
    if not key or not key.isascii() or not key.isprintable() or " " in key:
        raise ValueError("Set OPENAI_API_KEY in the environment before sending.")
    # Exclusive creation wins a race with another sender. A timeout never removes this record.
    save(job / "attempt.json", dict(meta, request_sha256=confirm))
    conn = http.client.HTTPSConnection("api.openai.com", timeout=300)
    try:
        conn.request(
            "POST",
            "/v1/responses",
            body,
            {"Authorization": "Bearer " + key, "Content-Type": "application/json"},
        )
        response = conn.getresponse()
        save(job / "http.json", dict(status=response.status, request_id=response.getheader("x-request-id")))
        if response.status != 200:
            raise ValueError(
                f"HTTP {response.status}. Inspect http.json and account usage. No automatic retry."
            )
        with (job / "response.json").open("xb") as f:
            f.write(response.read())
    except (OSError, http.client.HTTPException) as exc:
        raise ValueError(
            "Request interrupted. Billing is unknown. Check receipts and usage before any retry."
        ) from exc
    finally:
        conn.close()
    return recover(job, meta)

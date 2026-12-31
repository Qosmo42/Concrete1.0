import json
import os
import re
from pathlib import Path
from urllib.parse import urlsplit

PROJECT_ROOT = Path(__file__).resolve().parents[2]
PROJECT_ENV_FILE = PROJECT_ROOT / ".env"


class MediaError(Exception):
    pass


def load_env_file(path):
    path = Path(path)
    if not path.is_file():
        return
    values = {}
    for number, raw in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        key, separator, value = line.partition("=")
        key, value = key.strip(), value.strip()
        if not separator or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key):
            raise MediaError(f"Invalid .env assignment on line {number}; values are not logged")
        if value.startswith(("'", '"')):
            quoted = re.fullmatch(r'''(['"])(.*?)\1(?:\s*#.*)?''', value)
            if quoted is None:
                raise MediaError(f"Invalid .env quoted value on line {number}; use one line per value")
            value = quoted.group(2)
        else:
            value = re.split(r"\s+#", value, maxsplit=1)[0].rstrip()
        values[key] = value
    # Parse the whole file first; never execute shell syntax or expand variable references.
    for key, value in values.items():
        os.environ.setdefault(key, value)


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)


def load_provider(path, name=None):
    if PROJECT_ENV_FILE is not None:
        load_env_file(PROJECT_ENV_FILE)
    path = Path(path).resolve()
    config = read_json(path)
    name = name or config["default_provider"]
    if name not in config["providers"]:
        raise MediaError(f"Unknown provider: {name}")
    provider = dict(config["providers"][name])
    provider["name"] = name
    provider["config_dir"] = str(path.parent)
    env = provider.get("base_url_env")
    provider["base_url"] = (os.environ.get(env) or provider["base_url"]) if env else provider["base_url"]
    provider["base_url"] = provider["base_url"].rstrip("/")
    url = urlsplit(provider["base_url"])
    if url.username or url.password or url.query or url.fragment or not url.hostname:
        raise MediaError("base_url must not contain credentials, query parameters or fragments")
    if url.scheme != "https" and not (url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1", "::1")):
        raise MediaError("Use HTTPS for providers; HTTP is allowed only for local testing")
    if provider.get("adapter") != "openai-compatible":
        raise MediaError("Unsupported adapter; implement a provider adapter for a different protocol")
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", provider["api_key_env"]):
        raise MediaError("Invalid api_key_env")
    return provider


def local_path(value, root):
    path = Path(value).expanduser()
    return path if path.is_absolute() else Path(root) / path


def task_reference(task, root):
    reference = task.get("reference_image")
    if not reference:
        return None
    if not isinstance(reference, str):
        raise MediaError("reference_image must be a local path or HTTPS URL string")
    if reference.startswith("https://"):
        url = urlsplit(reference)
        if not url.hostname or url.username or url.password or url.fragment:
            raise MediaError("Reference URLs must not contain credentials")
        return reference
    if reference.startswith(("http:", "material:", "task:", "data:")):
        raise MediaError("Use an HTTPS image URL or a local image file, not a provider material/task ID")
    path = local_path(reference, root).resolve()
    if path.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp") or not path.is_file():
        raise MediaError("Reference image must be an existing PNG, JPEG or WebP file")
    return path


def validate_tasks(tasks, provider, root):
    if not isinstance(tasks, list) or not tasks:
        raise MediaError("Task file must be a non-empty JSON array")
    seen = set()
    for task in tasks:
        if not isinstance(task, dict):
            raise MediaError("Each task must be a JSON object")
        sid = task.get("id", "")
        if not isinstance(sid, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", sid) or sid in seen:
            raise MediaError("Task IDs must be unique and contain only letters, numbers, _ or -")
        seen.add(sid)
        if task.get("provider", provider["name"]) != provider["name"]:
            raise MediaError(f"{sid}: task was prepared for a different provider; select the matching profile")
        kind = task.get("kind")
        if kind not in ("image", "video") or kind not in provider:
            raise MediaError(f"{sid}: unsupported task kind")
        if not isinstance(task.get("prompt"), str) or not task["prompt"].strip():
            raise MediaError(f"{sid}: prompt is required")
        options = provider[kind]
        task.setdefault("model", options["model"])
        if not isinstance(task["model"], str) or not task["model"].strip():
            raise MediaError(f"{sid}: model is required")
        reference = task_reference(task, root)
        if kind == "video":
            duration = task.get("duration")
            if type(duration) is not int or not options.get("min_seconds", 1) <= duration <= options["max_seconds"]:
                raise MediaError(f"{sid}: video duration is outside the configured model limits")
            if options.get("requires_reference_image") and not task.get("reference_image"):
                raise MediaError(f"{sid}: this video profile requires reference_image")
            if options["request_format"] not in ("prompt-images", "content"):
                raise MediaError("Unsupported video request_format")
            if isinstance(reference, Path) and not provider.get("upload_image_path"):
                raise MediaError(f"{sid}: this profile needs an HTTPS reference URL or a configured upload endpoint")
            if task.get("resolution") and not options.get("send_resolution", False):
                raise MediaError(f"{sid}: resolution is not verified for this profile; no silent fallback")
            if task.get("ratio") and not options.get("send_ratio", False):
                raise MediaError(f"{sid}: ratio is not verified for this profile; use the reference image framing")
        elif options.get("edit_format", "multipart") not in ("multipart", "json-images"):
            raise MediaError("Unsupported image edit_format")
        elif kind == "image" and options.get("parameters", {}).get("output_format", "png") != "png":
            raise MediaError("The image output contract currently requires output_format=png")
        elif kind == "image" and reference:
            if options.get("edit_format", "multipart") == "multipart" and isinstance(reference, str):
                if Path(urlsplit(reference).path).suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
                    raise MediaError(f"{sid}: remote multipart edit needs a PNG/JPEG/WebP filename or a local file")
            if options.get("edit_format") == "json-images" and isinstance(reference, Path) and not provider.get("upload_image_path"):
                raise MediaError(f"{sid}: URL-based image edits need an HTTPS reference URL or an upload endpoint")


def estimate(tasks, provider):
    known = 0.0
    unknown = []
    for task in tasks:
        pricing = provider.get("pricing", {}).get(task["model"], {})
        if task["kind"] == "video" and pricing.get("usd_per_second") is not None:
            known += task["duration"] * pricing["usd_per_second"]
        elif task["kind"] == "image" and pricing.get("usd_per_image") is not None:
            known += pricing["usd_per_image"]
        else:
            unknown.append(task["id"])
    return {"currency": "USD", "known_subtotal": round(known, 6), "unpriced_tasks": unknown,
            "price_checked_at": provider.get("pricing_checked_at"),
            "note": "Local reference rates, not a live quote or spending cap; unknown prices are not zero."}

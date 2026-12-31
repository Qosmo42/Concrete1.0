from pathlib import Path

from .config import MediaError


def resolve_clip(value, manifest_path):
    """New manifests use paths relative to clips.json; legacy numeric IDs use the original cwd."""
    if isinstance(value, dict):
        value = value.get("src")
    elif type(value) is int or (isinstance(value, str) and value.isdigit()):
        return Path(f"gen/renoise-{value}.mp4")
    if not isinstance(value, str) or not value:
        raise MediaError("Clip mapping requires a local path, {src: path}, or a legacy numeric task ID")
    path = Path(value).expanduser()
    return path if path.is_absolute() else Path(manifest_path).resolve().parent / path

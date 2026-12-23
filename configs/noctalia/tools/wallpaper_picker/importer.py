"""
Nyxuri wallpaper importer

Copies user-selected image/video files into the wallpaper library directory.
"""

import os
import shutil
import uuid

from .config import ALL_SUPPORTED_EXTENSIONS


def _copy_destination(dest_dir: str, filename: str, src: str):
    """Resolve a non-clobbering destination path for *src* in *dest_dir*."""
    dst = os.path.join(dest_dir, filename)
    if not os.path.exists(dst):
        return dst, True
    try:
        if os.path.samefile(src, dst):
            return dst, False
    except OSError:
        pass
    stem, ext = os.path.splitext(filename)
    n = 1
    while True:
        cand = os.path.join(dest_dir, f"{stem}_{n}{ext}")
        if not os.path.exists(cand):
            return cand, True
        n += 1


def import_wallpapers(paths: list, dest_dir: str):
    """Copy supported files from *paths* into *dest_dir*.

    Returns ``(added, skipped)``: added holds destination paths (including
    files that were already in the library), skipped holds inputs that
    were missing or had an unsupported extension. Existing files are never
    overwritten; a numeric suffix is appended when a name collides.
    """
    dest_dir = os.path.abspath(os.path.expanduser(dest_dir))
    os.makedirs(dest_dir, exist_ok=True)
    dest_real = os.path.realpath(dest_dir)
    added = []
    skipped = []
    for raw in paths:
        src = os.path.abspath(os.path.expanduser(raw))
        if not os.path.isfile(src):
            skipped.append(src)
            continue
        ext = os.path.splitext(src)[1].lower()
        if ext not in ALL_SUPPORTED_EXTENSIONS:
            skipped.append(src)
            continue
        src_real = os.path.realpath(src)
        if os.path.dirname(src_real) == dest_real:
            added.append(src_real)
            continue
        dst, needs_copy = _copy_destination(dest_real, os.path.basename(src), src_real)
        if needs_copy:
            tmp = os.path.join(
                dest_real,
                f".{os.path.basename(dst)}.tmp.{os.getpid()}.{uuid.uuid4().hex[:6]}",
            )
            try:
                shutil.copy2(src_real, tmp)
                os.replace(tmp, dst)
            except Exception:
                try:
                    os.remove(tmp)
                except OSError:
                    pass
                raise
        added.append(dst)
    return added, skipped


def _add_dir_state_file() -> str:
    state_home = os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state")
    return os.path.join(state_home, "nyxuri", "wallpaper-picker-add-dir")


def load_add_start_dir() -> str:
    """Last folder used for adding wallpapers, else Downloads/incoming."""
    try:
        with open(_add_dir_state_file(), "r", encoding="utf-8") as f:
            last = f.read().strip()
        if last and os.path.isdir(last):
            return last
    except OSError:
        pass
    incoming = os.path.expanduser("~/Downloads/incoming")
    if os.path.isdir(incoming):
        return incoming
    pictures = os.path.expanduser("~/Pictures")
    return pictures if os.path.isdir(pictures) else os.path.expanduser("~")


def save_add_start_dir(path: str):
    if not path or not os.path.isdir(path):
        return
    state_file = _add_dir_state_file()
    try:
        os.makedirs(os.path.dirname(state_file), exist_ok=True)
        with open(state_file, "w", encoding="utf-8") as f:
            f.write(path)
    except OSError:
        pass

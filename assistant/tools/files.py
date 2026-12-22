"""File management, search, and batch organization tools."""

from __future__ import annotations

import os
import shutil
from pathlib import Path
from typing import Dict, List


CATEGORY_MAP: Dict[str, List[str]] = {
    "Documents": [".pdf", ".doc", ".docx", ".txt", ".md", ".xlsx", ".csv", ".pptx", ".odt"],
    "Images": [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".ico"],
    "Videos": [".mp4", ".mkv", ".avi", ".mov", ".wmv", ".webm"],
    "Audio": [".mp3", ".wav", ".flac", ".aac", ".ogg", ".m4a"],
    "Archives": [".zip", ".rar", ".7z", ".tar", ".gz"],
    "Installers": [".exe", ".msi", ".msix"],
    "Code": [".py", ".js", ".ts", ".html", ".css", ".json", ".yaml", ".yml", ".ps1", ".bat"],
}


def _resolve(path_str: str) -> Path:
    return Path(os.path.expandvars(os.path.expanduser(path_str))).resolve()


def list_directory(path: str = "~") -> str:
    """List files and folders inside a directory."""
    target = _resolve(path)
    if not target.exists():
        return f"Error: Directory '{target}' does not exist."
    if not target.is_dir():
        return f"Error: '{target}' is not a directory."

    entries = []
    for item in sorted(target.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())):
        kind = "DIR " if item.is_dir() else "FILE"
        size = f"{item.stat().st_size:,} B" if item.is_file() else "-"
        entries.append(f"{kind} | {size:>12} | {item.name}")
        if len(entries) >= 200:
            entries.append("... (truncated at 200 items)")
            break
    return f"Directory: {target}\n" + ("\n".join(entries) if entries else "(empty)")


def read_file(path: str, max_chars: int = 8000) -> str:
    """Read text content from a file."""
    target = _resolve(path)
    if not target.exists() or not target.is_file():
        return f"Error: File '{target}' does not exist."
    try:
        text = target.read_text(encoding="utf-8", errors="replace")
        if len(text) > max_chars:
            return text[:max_chars] + f"\n... (truncated at {max_chars} chars)"
        return text
    except Exception as exc:
        return f"Error reading file '{target}': {exc}"


def write_file(path: str, content: str, append: bool = False) -> str:
    """Write or append text content to a file."""
    target = _resolve(path)
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        mode = "a" if append else "w"
        with open(target, mode, encoding="utf-8") as f:
            f.write(content)
        return f"Successfully {'appended to' if append else 'wrote'} '{target}' ({len(content)} chars)."
    except Exception as exc:
        return f"Error writing file '{target}': {exc}"


def move_or_rename(source: str, destination: str) -> str:
    """Move or rename a file or directory."""
    src = _resolve(source)
    dst = _resolve(destination)
    if not src.exists():
        return f"Error: Source '{src}' does not exist."
    try:
        dst.parent.mkdir(parents=True, exist_ok=True)
        result_path = shutil.move(str(src), str(dst))
        return f"Moved '{src}' -> '{result_path}'."
    except Exception as exc:
        return f"Error moving '{src}': {exc}"


def copy_file(source: str, destination: str) -> str:
    """Copy a file or directory."""
    src = _resolve(source)
    dst = _resolve(destination)
    if not src.exists():
        return f"Error: Source '{src}' does not exist."
    try:
        dst.parent.mkdir(parents=True, exist_ok=True)
        if src.is_dir():
            shutil.copytree(src, dst, dirs_exist_ok=True)
        else:
            shutil.copy2(src, dst)
        return f"Copied '{src}' -> '{dst}'."
    except Exception as exc:
        return f"Error copying '{src}': {exc}"


def delete_file(path: str) -> str:
    """Delete a file or empty/non-empty directory."""
    target = _resolve(path)
    if not target.exists():
        return f"Error: '{target}' does not exist."
    try:
        if target.is_dir():
            shutil.rmtree(target)
        else:
            target.unlink()
        return f"Deleted '{target}'."
    except Exception as exc:
        return f"Error deleting '{target}': {exc}"


def search_files(directory: str, pattern: str = "*", max_results: int = 50) -> str:
    """Recursively search for files matching a glob pattern (e.g. '*.pdf')."""
    root = _resolve(directory)
    if not root.exists() or not root.is_dir():
        return f"Error: Directory '{root}' does not exist."
    matches = []
    for p in root.rglob(pattern):
        matches.append(str(p))
        if len(matches) >= max_results:
            break
    if not matches:
        return f"No files matching '{pattern}' found in '{root}'."
    return f"Found {len(matches)} match(es):\n" + "\n".join(matches)


def organize_folder_by_type(directory: str, dry_run: bool = False) -> str:
    """Batch-organize files in a folder into categorized subfolders (Documents, Images, etc.)."""
    root = _resolve(directory)
    if not root.exists() or not root.is_dir():
        return f"Error: Directory '{root}' does not exist."

    ext_to_cat = {ext: cat for cat, exts in CATEGORY_MAP.items() for ext in exts}
    moved: List[str] = []

    for item in root.iterdir():
        if not item.is_file():
            continue
        cat = ext_to_cat.get(item.suffix.lower(), "Other")
        target_dir = root / cat
        target_path = target_dir / item.name
        if not dry_run:
            target_dir.mkdir(exist_ok=True)
            if target_path.exists():
                target_path = target_dir / f"{item.stem}_copy{item.suffix}"
            shutil.move(str(item), str(target_path))
        moved.append(f"{item.name} -> {cat}/")

    if not moved:
        return f"No loose files to organize in '{root}'."
    prefix = "[DRY RUN] Would organize" if dry_run else "Organized"
    return f"{prefix} {len(moved)} file(s) in '{root}':\n" + "\n".join(moved[:100])

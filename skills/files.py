"""Find, open, read, write and manage files. Deletes go to a recoverable trash folder."""
import os
import re
import shutil
import time

import config


def _ok(msg, **extra):
    return {"success": True, "output": msg, **extra}


def _fail(msg):
    return {"success": False, "error": msg}


def _roots():
    home = os.path.expanduser("~")
    subs = ["Desktop", "Documents", "Downloads", "Pictures", "Videos", "Music",
            os.path.join("OneDrive", "Desktop"), os.path.join("OneDrive", "Documents")]
    roots = [os.path.join(home, s) for s in subs if os.path.isdir(os.path.join(home, s))]
    roots.append(config.OUTPUT_DIR)
    return list(dict.fromkeys(roots))


def resolve_path(path):
    """Expand ~ and env vars; look for bare names in the usual folders."""
    p = os.path.expandvars(os.path.expanduser((path or "").strip().strip('"')))
    if os.path.isabs(p) or os.path.exists(p):
        return p
    for root in _roots():
        cand = os.path.join(root, p)
        if os.path.exists(cand):
            return cand
    return p


SKIP = {"appdata", "node_modules", ".git", "__pycache__", "venv", ".venv", "site-packages"}


def find_files(name, folder=None, limit=8):
    tokens = [t for t in re.split(r"\W+", (name or "").lower()) if t]
    if not tokens:
        return _fail("What file name should I look for?")
    roots = [resolve_path(folder)] if folder else _roots()
    deadline, hits = time.time() + 8, []
    for root in roots:
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if d.lower() not in SKIP and not d.startswith(".")]
            if dirpath[len(root):].count(os.sep) >= 5:
                dirnames[:] = []
            for f in filenames:
                if all(t in f.lower() for t in tokens):
                    hits.append(os.path.join(dirpath, f))
            if time.time() > deadline:
                break
    if not hits:
        return _fail(f"I couldn't find a file matching '{name}'.")
    def mtime(p):
        try:
            return os.path.getmtime(p)
        except OSError:
            return 0
    hits = sorted(set(hits), key=mtime, reverse=True)[:limit]
    return _ok("\n".join(hits), file_path=hits[0])


def open_path(path):
    p = resolve_path(path)
    if not os.path.exists(p):
        return _fail(f"I can't find {path}.")
    try:
        if os.name == "nt":
            os.startfile(p)
        else:
            import subprocess
            subprocess.Popen(["xdg-open", p])
        return _ok(f"Opened {p}", file_path=p if os.path.isfile(p) else None)
    except Exception as e:
        return _fail(f"Couldn't open it: {e}")


def read_text(path, max_chars=6000):
    """Plain text out of txt/md/code/csv/json/pdf/docx/pptx. Returns (text, error)."""
    p = resolve_path(path)
    if not os.path.isfile(p):
        return None, f"I can't find the file {path}."
    ext = os.path.splitext(p)[1].lower()
    try:
        if ext == ".pdf":
            from pypdf import PdfReader
            text = "\n".join((pg.extract_text() or "") for pg in PdfReader(p).pages)
            if not text.strip():
                return None, "That PDF has no readable text (it may be a scan)."
        elif ext == ".docx":
            from docx import Document
            text = "\n".join(par.text for par in Document(p).paragraphs)
        elif ext == ".pptx":
            from pptx import Presentation
            text = "\n".join(sh.text_frame.text for sl in Presentation(p).slides
                             for sh in sl.shapes if sh.has_text_frame)
        else:
            with open(p, encoding="utf-8", errors="replace") as f:
                text = f.read(max_chars * 4)
    except Exception as e:
        return None, f"Couldn't read that file: {e}"
    return text[:max_chars], None


def read_file(path, max_chars=6000):
    text, err = read_text(path, max_chars)
    return _fail(err) if err else _ok(text, file_path=resolve_path(path))


def write_file(path, content):
    p = resolve_path(path)
    if not os.path.dirname(p):
        p = os.path.join(config.OUTPUT_DIR, p)
    try:
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w", encoding="utf-8") as f:
            f.write(content or "")
        return _ok(f"Saved {os.path.basename(p)}", file_path=p)
    except Exception as e:
        return _fail(f"Couldn't write the file: {e}")


def file_operation(action, path, destination=None):
    src = resolve_path(path)
    action = (action or "").lower()
    try:
        if action == "create_folder":
            os.makedirs(src, exist_ok=True)
            return _ok(f"Created folder {src}")
        if not os.path.exists(src):
            return _fail(f"I can't find {path}.")
        if action == "delete":
            os.makedirs(config.TRASH_DIR, exist_ok=True)
            dest = os.path.join(config.TRASH_DIR, f"{int(time.time())}_{os.path.basename(src)}")
            shutil.move(src, dest)
            return _ok(f"Moved {os.path.basename(src)} to the assistant's trash folder (recoverable)")
        if action in ("move", "copy"):
            if not destination:
                return _fail("Where should I put it?")
            dst = resolve_path(destination)
            if os.path.isdir(dst):
                dst = os.path.join(dst, os.path.basename(src))
            if action == "move":
                shutil.move(src, dst)
            elif os.path.isdir(src):
                shutil.copytree(src, dst)
            else:
                shutil.copy2(src, dst)
            return _ok(f"{action.title()}d to {dst}", file_path=dst if os.path.isfile(dst) else None)
        return _fail("Action must be move, copy, delete or create_folder.")
    except Exception as e:
        return _fail(f"Couldn't {action} that: {e}")

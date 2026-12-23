from pathlib import Path

MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024  # 2 GiB safety limit for this prototype

def validate_file(path):
    p = Path(path)
    if not p.exists():
        return False, "File does not exist."
    if not p.is_file():
        return False, "The selected path is not a regular file."
    try:
        size = p.stat().st_size
    except OSError as exc:
        return False, f"Cannot read file metadata: {exc}"
    if size == 0:
        return False, "The file is empty."
    if size > MAX_FILE_SIZE:
        return False, "File exceeds the prototype's 2 GiB scan limit."
    return True, "File is eligible for scanning."

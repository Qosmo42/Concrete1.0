"""Copy the pre-rendered reindeer picture to /output/entry.png.

The artwork lives beside this program as art.png; this entrypoint only
copies those bytes, using nothing beyond the standard library.
"""

import hashlib
import os
from pathlib import Path

CHUNK = 65536


def copy_verified(source: Path, target: Path) -> None:
    """Stream source to target, then prove the bytes match by digest."""
    staging = target.with_name(target.name + ".tmp")
    digest = hashlib.sha256()
    with open(source, "rb") as reader, open(staging, "wb") as writer:
        while True:
            block = reader.read(CHUNK)
            if not block:
                break
            digest.update(block)
            writer.write(block)
    os.chmod(staging, 0o644)
    check = hashlib.sha256()
    with open(staging, "rb") as reader:
        while True:
            block = reader.read(CHUNK)
            if not block:
                break
            check.update(block)
    if check.digest() != digest.digest():
        staging.unlink()
        raise OSError("entry.png copy did not match art.png")
    os.replace(staging, target)


def main() -> None:
    here = Path(__file__).resolve().parent
    source = here / "art.png"
    output_dir = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output"))
    if not output_dir.is_dir():
        output_dir.mkdir(parents=True)
        os.chmod(output_dir, 0o755)
    copy_verified(source, output_dir / "entry.png")


if __name__ == "__main__":
    main()

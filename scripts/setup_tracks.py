"""Install exact benchmark assets from the separately licensed track repository."""
import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("upstream", type=Path, help="Path to the f1tenth_racetracks clone")
    args = parser.parse_args()
    plan = json.loads((ROOT / "configs/clean_transfer_v1.json").read_text(encoding="utf-8"))
    verified = {}
    for track in plan["tracks"].values():
        for path, digest in track["asset_sha256"].items():
            relative = Path(path)
            source = args.upstream.joinpath(*relative.parts[1:])
            content = source.read_bytes()
            variants = [content]
            if source.suffix in {".csv", ".yaml"}:
                lf = content.replace(b"\r\n", b"\n")
                variants.extend((lf, lf.replace(b"\n", b"\r\n")))
            match = next((data for data in variants if hashlib.sha256(data).hexdigest() == digest), None)
            if match is None:
                parser.error(f"Asset does not match the frozen plan: {source}")
            verified[ROOT / relative] = match
    for path, content in verified.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
    print(f"Installed {len(verified)} verified track files.")


if __name__ == "__main__":
    main()

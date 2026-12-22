"""Local, optional FinalKit commands. All structured inputs and outputs are UTF-8."""
import argparse
import json
import sys
import tempfile
from pathlib import Path

from rules import minimum, score, validate, require
from sources import extract


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("extract", help="Inspect local text layers").add_argument("files", nargs="+")
    for name in ("score", "minimum", "check", "export"):
        cmd = commands.add_parser(name)
        cmd.add_argument("input", help="Local UTF-8 JSON file")
    cmd.add_argument("--chapter")
    cmd.add_argument("--feature")
    cmd.add_argument("--format", choices=["all", "pdf", "docx", "md", "html", "txt"], default="all")
    cmd.add_argument("--out", required=True, help="New directory inside the current directory")
    cmd.add_argument("--font", help="Path to a trusted, embeddable CJK TrueType font")
    args = parser.parse_args()
    if args.action == "extract":
        data = extract(args.files)
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return 0 if all(d["status"] in ("text-layer", "duplicate") for d in data) else 1
    data = json.loads(Path(args.input).read_text(encoding="utf-8-sig"))
    if args.action == "score":
        result = score(data)
    elif args.action == "minimum":
        result = minimum(**data)
    elif args.action == "check":
        result = {"pairs": validate(data)}
    else:
        from render import export
        validate(data)
        dest = Path(args.out).resolve()
        require(dest.is_relative_to(Path.cwd()) and dest.parent.is_dir() and not dest.exists(),
                "Use a new child directory of an existing folder under the working directory")
        with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
            files = export(data, Path(tmp), args.format, args.chapter, args.feature, args.font)
            dest.mkdir()
            for f in files:
                with (dest / f.name).open("xb") as out:
                    out.write(f.read_bytes())
            result = {"created": [f.name for f in files]}
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        sys.exit(main())
    except ImportError as e:
        sys.exit(f"Missing {e.name}. Use host reading or export Markdown, HTML or TXT.")
    except Exception as e:
        sys.exit(f"FinalKit: {type(e).__name__}: {e}")

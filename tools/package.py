"""Build the two release assets from explicit, reviewed inputs only."""
import argparse
import hashlib
import io
from pathlib import Path, PurePosixPath
import posixpath
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "skills/finalkit"
SUBJECTS = "humanities business math computing engineering medicine politics".split()
RULES = ["references/core/evidence.md", "references/core/weights.json",
         "references/core/study.md", "references/features/practice.md",
         "references/features/aids.md", "templates/pack.md"] + [
             f"references/subjects/{name}.md" for name in SUBJECTS]
FILES = RULES + ["SKILL.md", "references/core/tools.md", "templates/guide.md",
                 "agents/openai.yaml", "scripts/requirements.txt",
                 "scripts/finalkit.py", "scripts/render.py", "scripts/rules.py", "scripts/sources.py"]
LINK = re.compile(r"\[([^\]]+)\]\(([^)]+)\)")
PRIVATE = re.compile(r"(?i)(?:[a-z]:[\\/](?:users|documents|finalkit)[\\/]|/(?:Users|home)/[^/]+/|"
                     r"-----BEGIN [A-Z ]*PRIVATE KEY|(?:gh[pousr]_|github_pat_|sk-)[\w-]{16,}|"
                     r"[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b1[3-9]\d{9}\b|\b\d{15,18}[xX]?\b)")


def ensure(test, msg):
    if not test:
        raise ValueError(msg)


def read(path):
    ensure(path.resolve() == path and path.is_file(), f"Missing or linked source {path.name}")
    return path.read_text(encoding="utf8").strip() + "\n"


def bundle(version):
    ensure(re.fullmatch(r"\d+\.\d+\.\d+", version), "Invalid version")
    ensure(re.search(r"^## v([^\s]+)", read(ROOT / "CHANGELOG.md"), re.M)[1] == version,
           "VERSION and latest changelog entry differ")
    for f in ("README.md", "README.en.md"):
        ensure("v" + version in read(ROOT / f), "README version mismatch")
    source = {f: read(SKILL / f) for f in FILES}
    entry, sep, _ = source["SKILL.md"].partition("## Local files")
    ensure(sep and entry.startswith("---\nname: finalkit\ndescription: "), "Invalid skill entry")
    entry = LINK.sub(r"\1", entry.split("---\n", 2)[2])
    combined = "\n\n".join([entry.strip(), "Use the relevant sections below in this conversation."] +
                           [source[f].strip() for f in RULES])
    ensure(not LINK.search(combined) and "scripts/" not in combined and "references/" not in combined,
           "Unresolved local instruction")
    common = {"LICENSE": read(ROOT / "LICENSE"), "VERSION": version + "\n",
              "Platforms.md": read(ROOT / "adapters/README.md").replace("(README.en.md)", "(Platforms.en.md)"),
              "Platforms.en.md": read(ROOT / "adapters/README.en.md").replace("(README.md)", "(Platforms.md)")}
    native = {f"finalkit/{k}": v for k, v in {**source, **common}.items()}
    native["finalkit/START.txt"] = (
        f"FinalKit v{version}\n\n"
        "把整个 finalkit 文件夹放进项目 .agents/skills/，在 Codex 输入 $finalkit 和复习要求。\n"
        "其他平台见 Platforms.md。上传前请隐去个人信息。无需安装 Python。\n\n"
        "Place finalkit under project .agents/skills/ and ask Codex with $finalkit.\n"
        "See Platforms.en.md for other hosts. Redact private data. Python is optional.\n")
    chat = dict(common, **{"FinalKit.txt": f"FinalKit v{version}\n\n{combined}\n",
                           "START.txt": f"FinalKit v{version}\n\n"
                           "解压后将 FinalKit.txt 全文粘贴到新对话，再发脱敏材料和复习要求。详见 Platforms.md。\n"
                           "Paste FinalKit.txt into a new chat, then send redacted course material and your request. "
                           "See Platforms.en.md.\n"})
    return {"skill": native, "instructions": chat}


def verify(blob, expected, version):
    with ZipFile(io.BytesIO(blob)) as archive:
        ensure(sorted(archive.namelist()) == sorted(expected), "Unexpected archive members")
        ensure(archive.testzip() is None, "Invalid ZIP")
        for name, content in expected.items():
            p = PurePosixPath(name)
            ensure(not p.is_absolute() and ".." not in p.parts and "\\" not in name, "Unsafe path")
            ensure(archive.read(name).decode("utf8") == content, f"Content changed in {name}")
            ensure(not PRIVATE.search(content), f"Possible sensitive data in {name}")
            if p.name == "VERSION":
                ensure(content.strip() == version, "Wrong version")
            if p.suffix == ".md":
                for _, link in LINK.findall(content):
                    if link.startswith("https://"):
                        continue
                    resolved = posixpath.normpath(posixpath.join(str(p.parent), link))
                    ensure(resolved in expected, f"Broken reference in {name}: {link}")


def build(dest, tag=None):
    version = read(ROOT / "VERSION").strip()
    ensure(tag is None or tag == "v" + version, "Tag and version differ")
    packages = bundle(version)
    products = {}
    for name, files in packages.items():
        buf = io.BytesIO()
        with ZipFile(buf, "w") as archive:
            for key, value in sorted(files.items()):
                member = ZipInfo(key, (2026, 1, 1, 0, 0, 0))
                member.create_system = 3
                member.external_attr = 0o100644 << 16
                archive.writestr(member, value.encode("utf8"), compress_type=ZIP_DEFLATED)
        data = buf.getvalue()
        verify(data, files, version)
        products[f"finalkit-{name}-v{version}.zip"] = data
    products["SHA256SUMS"] = "".join(f"{hashlib.sha256(v).hexdigest()}  {k}\n"
                                      for k, v in products.items()).encode()
    products["FinalKit.txt"] = packages["instructions"]["FinalKit.txt"].encode()
    dest.mkdir(exist_ok=True)
    ensure(not dest.is_symlink() and dest.resolve() == dest.absolute(), "Unsafe output folder")
    for key, value in products.items():
        path = dest / key
        ensure(not path.is_symlink() and (not path.exists() or path.read_bytes() == value),
               "Existing output differs. Choose a new --out directory.")
    for key, value in products.items():
        path = dest / key
        if not path.exists():
            with path.open("xb") as f:
                f.write(value)
    return sorted(products)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--tag")
    parser.add_argument("--out", default="dist")
    args = parser.parse_args()
    out = Path.cwd() / args.out
    ensure(out.resolve().is_relative_to(Path.cwd()) and out.parent.is_dir(), "Choose a local child directory")
    print(*build(out, args.tag), sep="\n")

#!/usr/bin/env python3
"""Public-safety scan for the showcase repository.

Fails (exit 1) if the working tree contains anything that should never be
public: likely secrets, source-code files, private repository links, private
network addresses, oversized files, or any term on the private denylist.

The denylist (for example, names of private repositories) is never stored in
this public repository. Pass it through the SHOWCASE_DENYLIST environment
variable (one term per line, e.g. from a GitHub Actions secret) or with
--denylist pointing at a local file outside the repository.

Uses only the Python standard library.
"""
import argparse, os, re, sys

ALLOWED_EXT = {".md", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".mmd",
               ".yml", ".yaml", ".txt", ".py", ""}
# Only the showcase's own tooling may contain code.
CODE_ALLOWED_DIRS = ("tools/", ".github/")
CODE_EXT = {".py", ".js", ".ts", ".tsx", ".jsx", ".cs", ".go", ".rs", ".java",
            ".php", ".rb", ".sql", ".sh", ".ps1", ".bat", ".cmd", ".kt", ".swift",
            ".c", ".cpp", ".h", ".env", ".ini", ".cfg", ".toml", ".json", ".lock",
            ".sqlite3", ".db", ".zip", ".pem", ".key", ".p12", ".pfx"}
MAX_BYTES = 2_000_000
SKIP_DIRS = {".git", "node_modules", "__pycache__"}

SECRET_PATTERNS = [
    ("private key", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("AWS access key", re.compile(r"\b(AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("GitHub token", re.compile(r"\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}")),
    ("Slack token", re.compile(r"\bxox[abposr]-[A-Za-z0-9-]{10,}")),
    ("Google API key", re.compile(r"\bAIza[0-9A-Za-z_\-]{35}\b")),
    ("OpenAI-style key", re.compile(r"\bsk-[A-Za-z0-9_\-]{20,}")),
    ("Stripe key", re.compile(r"\b(sk|rk)_(live|test)_[A-Za-z0-9]{16,}")),
    ("JWT", re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}")),
    ("connection string", re.compile(r"\b(postgres(ql)?|mysql|mongodb(\+srv)?|redis|amqp)://[^\s:/]+:[^\s@]+@", re.I)),
    ("password assignment", re.compile(r"(?i)\b(password|passwd|secret|api[_-]?key|token)\s*[:=]\s*['\"][^'\"\s]{6,}['\"]")),
]
NETWORK_PATTERNS = [
    ("private IP address", re.compile(r"\b(10\.\d{1,3}|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b")),
    ("localhost URL", re.compile(r"https?://(localhost|127\.0\.0\.1)(:\d+)?", re.I)),
    ("tunnel URL", re.compile(r"\b[\w-]+\.(trycloudflare\.com|ngrok(-free)?\.(io|app))\b", re.I)),
]

def load_denylist(path):
    terms = []
    raw = os.environ.get("SHOWCASE_DENYLIST", "")
    if path:
        with open(path, encoding="utf-8") as f:
            raw += "\n" + f.read()
    for line in raw.splitlines():
        t = line.strip()
        if t and not t.startswith("#"):
            terms.append(t.lower())
    return terms

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("root", nargs="?", default=".")
    ap.add_argument("--denylist", help="local file of private terms, kept outside this repository")
    ap.add_argument("--owner", default=os.environ.get("SHOWCASE_OWNER", ""),
                    help="GitHub owner; links to any of the owner's repositories other than public ones are flagged")
    ap.add_argument("--public-repos", default=os.environ.get("SHOWCASE_PUBLIC_REPOS", "my-projects-showcase,portfolio"),
                    help="comma-separated repositories of the owner that may be linked")
    args = ap.parse_args()
    deny = load_denylist(args.denylist)
    allowed_repos = {r.strip().lower() for r in args.public_repos.split(",") if r.strip()}
    problems = []

    for dirpath, dirnames, filenames in os.walk(args.root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for name in filenames:
            path = os.path.join(dirpath, name)
            rel = os.path.relpath(path, args.root).replace(os.sep, "/")
            ext = os.path.splitext(name)[1].lower()
            size = os.path.getsize(path)
            if size > MAX_BYTES:
                problems.append((rel, f"file larger than {MAX_BYTES} bytes"))
            if ext in CODE_EXT and not rel.startswith(CODE_ALLOWED_DIRS):
                problems.append((rel, f"code, data or config file type '{ext}' outside tools/ and .github/"))
            elif ext not in ALLOWED_EXT and ext not in CODE_EXT:
                problems.append((rel, f"unexpected file type '{ext}'"))
            if ext in {".png", ".jpg", ".jpeg", ".gif", ".webp"}:
                continue
            try:
                text = open(path, encoding="utf-8").read()
            except (UnicodeDecodeError, OSError):
                problems.append((rel, "unreadable or binary file in a text location"))
                continue
            low = text.lower()
            for label, rx in SECRET_PATTERNS + NETWORK_PATTERNS:
                if rel.startswith("tools/") and label in {"password assignment"}:
                    continue
                for m in rx.finditer(text):
                    line = text.count("\n", 0, m.start()) + 1
                    problems.append((f"{rel}:{line}", label))
            if args.owner:
                for m in re.finditer(r"github\.com/" + re.escape(args.owner) + r"/([A-Za-z0-9_.\-]+)", text, re.I):
                    if m.group(1).lower() not in allowed_repos:
                        line = text.count("\n", 0, m.start()) + 1
                        problems.append((f"{rel}:{line}", "link to a repository that is not on the public list"))
            for term in deny:
                m = re.search(r"(?<![A-Za-z0-9_])" + re.escape(term) + r"(?![A-Za-z0-9_])", low)
                if m:
                    line = text.count("\n", 0, m.start()) + 1
                    problems.append((f"{rel}:{line}", "private denylist term (term not shown)"))

    if problems:
        print(f"Public-safety check FAILED with {len(problems)} problem(s):")
        for where, what in problems:
            print(f"  {where}: {what}")
        sys.exit(1)
    print(f"Public-safety check passed ({len(deny)} denylist terms checked).")

if __name__ == "__main__":
    main()

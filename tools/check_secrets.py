#!/usr/bin/env python3
# Fails if a tracked text file looks like it contains a credential.   Usage: python tools/check_secrets.py
import re, subprocess, sys
from pathlib import Path
PATTERNS = [('FIRMS/MAP key literal', '(?i)FIRMS_MAP_KEY\\s*[:=]\\s*[\'"][0-9a-f]{16,}[\'"]'), ('32-hex key literal', '[\'"][0-9a-f]{32}[\'"]'), ('password/token/secret literal', '(?i)\\b(password|passwd|pwd|token|secret|api[_-]?key|earthdata_pass)\\b\\s*[:=]\\s*[\'"][^\'"\\s]{6,}[\'"]'), ('GitHub token', 'ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}'), ('AWS key', 'AKIA[0-9A-Z]{16}'), ('private key block', '-----BEGIN [A-Z ]*PRIVATE KEY-----')]
SKIP = {'.png', '.jpg', '.jpeg', '.gif', '.zip', '.parquet', '.gz', '.tif', '.pdf', '.ico'}
root = Path(__file__).resolve().parent.parent
try:
    files = [root / p for p in subprocess.check_output(['git', 'ls-files'], cwd=root, text=True).splitlines()]
except Exception:
    files = [p for p in root.rglob('*') if p.is_file() and '.git' not in p.parts]
bad = 0
for p in files:
    if p.suffix.lower() in SKIP or not p.is_file() or p.name == 'check_secrets.py': continue
    try: txt = p.read_text(encoding='utf-8', errors='ignore')
    except Exception: continue
    for name, rx in PATTERNS:
        for m in re.finditer(rx, txt):
            bad += 1; print(f'[SECRET?] {p.relative_to(root)}: {name}: ...{m.group(0)[:12]}***')
print('secret scan:', 'FAILED' if bad else 'clean'); sys.exit(1 if bad else 0)

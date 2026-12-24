#!/usr/bin/env python3
"""Re-download raw/ from SOURCES.jsonl (the exact rendition URLs recorded when the material was gathered).
Wikimedia throttles shared cloud addresses: on "too many requests" this waits and tries again, politely."""
import json, subprocess, time
from pathlib import Path
UA = "scarcity-doc/1.0 (public-domain archive research)"
Path("raw").mkdir(exist_ok=True)
for l in open("SOURCES.jsonl"):
    r = json.loads(l); dest = Path(r["file"])
    if dest.exists(): continue
    for i in range(8):
        if subprocess.run(["curl", "-sfL", "--max-time", "300", "-A", UA, "-o", str(dest), r["url"]]).returncode == 0: print("ok", r["name"]); break
        dest.unlink(missing_ok=True); time.sleep(60 + 30 * i)
    time.sleep(10)

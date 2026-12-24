"""Serial farm runner: python runcomputer-farm.py <count>"""
import json, os, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PY = os.path.join(os.path.dirname(os.path.abspath(__file__)), "venv", "Scripts", "python.exe")
BULK = os.path.join(ROOT, "bahan", "bulk_runcomputer.txt")
n = int(sys.argv[1]) if len(sys.argv) > 1 else 1
got = 0
for i in range(1, n + 1):
    for attempt in (1, 2):
        p = subprocess.run([PY, os.path.join(ROOT, "solver", "runcomputer.py")],
                           capture_output=True, text=True, timeout=600)
        line = (p.stdout or "").strip().splitlines()
        try:
            d = json.loads(line[-1]) if line else {}
        except Exception:
            d = {}
        if d.get("key"):
            with open(BULK, "a", encoding="utf-8") as f:
                f.write(f'{d["email"]}\t{d["key"]}\n')
            got += 1
            print(f'{got}/{i} {d["email"]} ok call={d.get("call", [None])[0]}', flush=True)
            break
        print(f'{i} attempt{attempt} FAIL {line[-1][:160] if line else p.stderr[-160:]}', flush=True)
        time.sleep(3)
    time.sleep(2)
print(f"done {got}/{n}")

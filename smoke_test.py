#!/usr/bin/env python3
"""Live Meko smoke test: exactly 1 memory_add + 1 context_search.

Reads MEKO_API_KEY / MEKO_DATAPACK_ID from ~/.meko/contextcon.env
(or the process environment). Never prints the key.
Agent A writes a synthetic fact; Agent B recalls it.
"""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from app import MekoStore  # noqa: E402

ENV_FILE = Path.home() / ".meko" / "contextcon.env"
FACT = "Synthetic demo fact: the demo user's project codename is Blue Lantern."
QUERY = "What is the demo user's project codename?"


def load_env():
    vals = {}
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                vals[k.strip()] = v.strip().strip('"').strip("'")
    key = os.environ.get("MEKO_API_KEY") or vals.get("MEKO_API_KEY", "")
    datapack = (os.environ.get("MEKO_DATAPACK_ID")
                or vals.get("MEKO_DATAPACK_ID", ""))
    return key.strip(), datapack.strip()


def main():
    key, datapack = load_env()
    if not key or not datapack:
        print(f"BLOCKED: MEKO_API_KEY/MEKO_DATAPACK_ID not found "
              f"(checked env and {ENV_FILE})")
        return 2
    store = MekoStore(key, datapack)
    print("memory_add as agent-a ...")
    store.add(FACT, "agent-a")
    print("context_search as agent-b ...")
    hits = store.search(QUERY, "agent-b", limit=5)
    for h in hits:
        print(f"  hit agent={h.get('agent_id')} score={h.get('score')}: "
              f"{h.get('text', '')[:200]}")
    ok = any("Blue Lantern" in (h.get("text") or "") for h in hits)
    print("SMOKE OK: agent-b recalled agent-a's fact" if ok
          else "SMOKE FAIL: fact not recalled (check parsing/quota)")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())

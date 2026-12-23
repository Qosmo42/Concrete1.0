"""Append-only debug log (JSON lines) so failures can be inspected: ~/Assistant/debug.log"""
import json
import os
import time

import config


def log(kind, **data):
    try:
        if os.path.exists(config.DEBUG_LOG) and os.path.getsize(config.DEBUG_LOG) > 1_000_000:
            os.replace(config.DEBUG_LOG, config.DEBUG_LOG + ".old")
        clean = {k: (str(v)[:700] if not isinstance(v, (int, float, bool, type(None))) else v) for k, v in data.items()}
        with open(config.DEBUG_LOG, "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": time.strftime("%H:%M:%S"), "kind": kind, **clean}, ensure_ascii=False) + "\n")
    except Exception:
        pass

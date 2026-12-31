"""Disposable, local performance exercise. Run from the repository root."""

import argparse
import hashlib
import json
import random
import sys
import tempfile
from pathlib import Path
from time import perf_counter

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from snapthyr.agent.backup import BackupAgent
from snapthyr.agent.restore import RestoreEngine
from snapthyr.config import Config
from snapthyr.runtime import Runtime
from snapthyr.service import initialize


def measure(mib):
    with tempfile.TemporaryDirectory(prefix="snapthyr-bench-") as folder:
        base = Path(folder)
        source = base / "data"
        source.mkdir()
        rng = random.Random(42)
        for i in range(mib):
            block = rng.randbytes(1024**2) if i % 2 else b"studio,set,2026\n" * 65536
            (source / f"{i:04}.dat").write_bytes(block)
        rt = Runtime(Config(home=str(base / "agent")))
        initialize(rt)
        rt.catalog.add_source("Benchmark", paths=[str(source)], policy_id=2)
        results = {"mode": "local", "source_MiB": mib}
        try:
            agent = BackupAgent(rt)
            for kind in ["full", "incremental"]:
                if kind == "incremental":
                    for i in range(max(1, mib // 20)):
                        (source / f"{i:04}.dat").write_bytes(rng.randbytes(1024**2))
                start = perf_counter()
                r = agent.run("Benchmark", kind, True)
                results[kind] = {
                    "elapsed_s": round(perf_counter() - start, 3),
                    "files_changed": r.files_changed,
                    "uploaded_bytes": r.bytes_uploaded,
                    "source_bytes": r.bytes_source,
                    "deduplicated_chunks": r.chunks_dedup,
                }
                rt.cloud.process_replication()
            rt.cloud.set_region_available(rt.cfg.primary_region, False)
            start = perf_counter()
            target = base / "recovery"
            restored = RestoreEngine(rt).restore("Benchmark", target, replica_only=True)
            duration = perf_counter() - start

            def digest(path):
                return hashlib.sha256(path.read_bytes()).digest()

            correct = sum(digest(p) == digest(target / p.name) for p in source.iterdir())
            results["replica_restore"] = {
                "elapsed_s": round(duration, 3),
                "matching_files": correct,
            }
            if not restored.verified or correct != mib:
                raise ValueError("Restore mismatch")
            return results
        finally:
            rt.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--mib", type=int, default=40)
    args = parser.parse_args()
    print(json.dumps(measure(args.mib), indent=2))

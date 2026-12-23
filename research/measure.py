"""Reproducible local experiments. Fresh interpreter and isolated object tree per file."""

import os, sys, platform, json, tempfile, random, threading, subprocess, time
from pathlib import Path

BASE = Path(__file__).resolve().parents[1]
os.chdir(BASE)
sys.path[:0] = ["backend", "backend/tests", "."]
import psutil


def clock(task):
    proc = psutil.Process()
    peak = []
    stop = threading.Event()

    def monitor():
        while not stop.is_set():
            peak.append(proc.memory_info().rss)
            stop.wait(0.01)

    t = threading.Thread(target=monitor)
    t.start()
    start = time.perf_counter()
    try:
        value = task()
    finally:
        stop.set()
        t.join()
    return value, dict(
        seconds=round(time.perf_counter() - start, 4),
        peak_mib=round(max(peak + [proc.memory_info().rss]) / 2**20, 2),
    )


def benchmark(n):
    from conftest import Api
    from shared import auth, transfer, queues
    from shared.s3_store import Store
    from scripts.local_server import deliver

    auth.init_local()
    api = Api().register()
    api.create()
    file = Path(os.environ["DG_ROOT"]) / "test.csv"
    header = b"id,value,note\n"
    count = (n - len(header)) // 512
    with file.open("wb") as f:
        f.write(header)
        for i in range(count):
            line = f"{1 if i == count - 1 else i},{100 + i % 7},".encode()
            f.write(
                line
                + b"x" * (511 - len(line) + ((n - len(header)) % 512 if i == count - 1 else 0))
                + b"\n"
            )
    assert file.stat().st_size == n

    def upload():
        init = api.call(
            "POST", api.base + "uploads/initiate", dict(filename="batch.csv", size_bytes=n), 201
        )
        api.r = init["upload_id"]
        tags = []
        with file.open("rb") as f:
            for p in init["parts"]:
                tags.append(
                    transfer.put_local(Store(), transfer.decode(p["url"][9:], "PUT"), f.read(p["size"]))
                )
        api.call("POST", api.base + "uploads/" + api.r + "/complete", dict(etags=tags), 202)

    _, up = clock(upload)
    stages = []

    def drain():
        while not queues.LOCAL.empty():
            name, msg = queues.LOCAL.get_nowait()
            _, stats = clock(lambda: deliver(name, msg))
            stages.append(dict(channel=name, part=msg["part"], **stats))

    drain()
    api.approve()
    r = api.start()
    drain()
    result = api.call("GET", api.base + "runs/" + r + "/results")
    assert result["row_count"] == count and result["quarantined_row_count"] == 1
    secs = sum(v["seconds"] for v in stages)
    peak = lambda ch: max([x["peak_mib"] for x in stages if x["channel"] == ch] or [0])
    return dict(
        bytes=n,
        rows=count,
        upload=up,
        events=stages,
        seconds=round(secs, 3),
        rows_s=round(count / secs, 1),
        coordinator_mib=peak("MAIN"),
        processor_mib=peak("CHUNK"),
        quarantined=1,
    )


def study():
    import pandas as pd
    from shared import rule_engine, schema_engine, anomaly_engine, quarantine

    rng = random.Random(3026)
    rows = []
    truth = set()
    unusual = set()
    for i in range(1, 2001):
        value = round(rng.gauss(100, 10), 2)
        mail = f"person{i}@example.invalid"
        ident = str(i)
        if i % 50 == 1:
            mail = "invalid"
            truth.add(i)
        if i % 50 == 2:
            ident = str(i - 1)
            truth.add(i)
        if i % 50 == 3:
            value = -5
            truth.add(i)
        if i % 50 == 4:
            value = 185
            truth.add(i)
        if i % 50 == 5:
            value = 148
            unusual.add(i)
        rows.append([ident, mail, str(value)])
    df = pd.DataFrame(rows, columns=["id", "email", "amount"], dtype=object)
    prof = schema_engine.profile(df, {})
    rules = rule_engine.validate(
        [
            dict(rule_type=t, column_or_columns=[k], parameters=p)
            for t, k, p in [
                ("unique", "id", {}),
                ("email_format", "email", {}),
                ("numeric_range", "amount", {"min": 0, "max": 500}),
            ]
        ]
    )

    def trial(name):
        hits = set()
        if name != "Statistics":
            _, masks = rule_engine.evaluate(df, prof, rules)
            for m in masks.values():
                hits.update((m.nonzero()[0] + 1).tolist())
        if name != "Rules":
            anomaly_engine.detect(df, prof, collect=hits)
        return hits

    results = []
    for name in ["Rules", "Statistics", "Hybrid"]:
        hits, stats = clock(lambda: trial(name))
        tp = len(hits & truth)
        fp = len(hits - truth)
        fn = len(truth - hits)
        tn = len(df) - tp - fp - fn
        results.append(
            dict(
                method=name,
                tp=tp,
                fp=fp,
                fn=fn,
                tn=tn,
                precision=tp / (tp + fp),
                recall=tp / len(truth),
                f1=2 * tp / (2 * tp + fp + fn),
                fpr=fp / (fp + tn),
                accuracy=(tp + tn) / len(df),
                unusual_flagged=len(hits & unusual),
                rows_s=round(len(df) / stats["seconds"]),
                **stats,
            )
        )
    _, masks = rule_engine.evaluate(df, prof, rules)
    _, bad, counts = quarantine.exports(df, rules, masks)
    import csv, io

    parsed = list(csv.DictReader(io.StringIO(bad.decode())))
    assert counts[1] == len(parsed)
    return dict(
        seed=3026,
        rows=len(df),
        truth=sorted(truth),
        unusual=sorted(unusual),
        metrics=results,
        split=counts,
        quarantine_accuracy=results[0]["accuracy"],
    )


if __name__ == "__main__":
    if len(sys.argv) > 1:
        with tempfile.TemporaryDirectory() as temp:
            os.environ.update(DG_ROOT=temp, DG_LOCAL="1")
            print(json.dumps(benchmark(int(sys.argv[1]))))
    else:
        results = dict(
            system=platform.platform(),
            cpu=platform.processor(),
            python=platform.python_version(),
            ram_gib=round(psutil.virtual_memory().total / 2**30, 1),
            study=study(),
            benchmarks=[],
        )
        for n in [1000000, 9999999, 10000000, 10000001, 50000000, 100000000, 200000000]:
            row = json.loads(subprocess.check_output([sys.executable, __file__, str(n)]))
            results["benchmarks"].append(row)
            print(n, row["seconds"], row["coordinator_mib"], row["processor_mib"], flush=True)
            Path("research/results.json").write_text(json.dumps(results, indent=2))

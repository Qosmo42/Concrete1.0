import json
import logging
from pathlib import Path
from uuid import uuid4

import pandas as pd

from .config import COLUMNS, ROOT
from .database import connect
from .load import load_table

COUNTERS = "extracted accepted inserted updated rejected duplicates".split()


def run(folder: Path) -> str:
    run_id = str(uuid4())
    counts = dict.fromkeys(COUNTERS, 0)
    with connect() as conn:
        conn.execute("INSERT INTO pipeline_logs(run_id,status) VALUES (%s,'running')", (run_id,))
        try:
            with conn.transaction():
                conn.execute("SELECT pg_advisory_xact_lock(614091)")
                keys = {}
                for table in COLUMNS:
                    load_table(conn, folder, table, run_id, keys, counts)
                finish(conn, run_id, counts, "success", None)
        except Exception as exc:
            counts["inserted"] = counts["updated"] = 0
            finish(conn, run_id, counts, "failed", str(exc))
            raise
    return run_id


def finish(conn, run_id, counts, status, error) -> None:
    fields = ", ".join(f"{key}=%s" for key in COUNTERS)
    conn.execute(f"UPDATE pipeline_logs SET {fields}, ended_at=clock_timestamp(), "
                 "status=%s,error=%s WHERE run_id=%s",
                 [*counts.values(), status, error, run_id])
    logging.info(json.dumps(dict(run_id=run_id, status=status, error=error, **counts)))


def report() -> None:
    folder = ROOT / "reports"
    folder.mkdir(exist_ok=True)
    with connect() as conn:
        for name, query in {
            "runs": "SELECT *, ended_at-started_at AS duration FROM pipeline_logs ORDER BY started_at",
            "rejections": "SELECT run_id,source,reason,count(*) AS records FROM rejected_records GROUP BY 1,2,3",
            "monthly_sales": "SELECT date_trunc('month',ordered_on) AS month,sum(revenue) AS revenue_inr FROM order_sales GROUP BY 1 ORDER BY 1",
        }.items():
            cur = conn.execute(query)
            pd.DataFrame(cur.fetchall(), columns=[c.name for c in cur.description]).to_csv(
                folder / f"{name}.csv", index=False)

"""Read-only dataset access. Each SQLite query uses an isolated read-only connection."""
import csv
from functools import lru_cache
import sqlite3
from pathlib import Path
from typing import Any
from .config import DATA_DIR

def requests(path: Path | None = None) -> list[dict[str, str]]:
    with (path or DATA_DIR / "marketing_requests.csv").open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))

def rows(db: str, table: str, where: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Select a table safely using parameterized filters and a read-only URI."""
    path = (DATA_DIR / db).resolve()
    uri = path.as_uri() + "?mode=ro"
    with sqlite3.connect(uri, uri=True) as con:
        con.row_factory = sqlite3.Row
        sql = f'SELECT * FROM "{table}"'
        params: list[Any] = []
        if where:
            sql += " WHERE " + " AND ".join(f'"{k}" = ?' for k in where)
            params.extend(where.values())
        return [dict(r) for r in con.execute(sql, params)]

def brief(campaign_id: str) -> str | None:
    # The name is resolved only inside the known brief directory.
    for p in (DATA_DIR / "campaign_briefs").glob("*.md"):
        if campaign_id.lower() in p.read_text(encoding="utf-8").lower():
            return p.read_text(encoding="utf-8")
    return None

@lru_cache(maxsize=1)
def known_source_ids() -> set[str]:
    """Collect IDs that can legitimately be cited in an output evidence reference."""
    sources={r["case_id"] for r in requests()}
    sources.update(r["campaign_id"] for r in requests())
    mappings={"ads.sqlite":"ads","case_scopes.sqlite":"case_scopes","delivery_report.sqlite":"delivery_report","outcome_reports.sqlite":"outcome_reports","secondary_reports.sqlite":"secondary_reports","ad_limits.sqlite":"ad_limits","ab_tests.sqlite":"ab_tests","video_segment_metrics.sqlite":"video_segment_metrics"}
    for db,table in mappings.items():
        for row in rows(db,table):
            for key,value in row.items():
                if key.endswith("_id") and value: sources.add(str(value))
    return sources

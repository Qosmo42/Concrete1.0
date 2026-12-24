from itertools import batched

from psycopg.types.json import Jsonb

from .config import COLUMNS
from .extract import records
from .transform import clean
from .validate import PARENTS, validate


def load_table(conn, folder, table, run_id, keys, counts) -> None:
    # SQL identifiers come exclusively from the repository's schema mapping.
    columns = COLUMNS[table]
    fields = ", ".join(columns)
    values = ", ".join(f"s.{c}" for c in columns[1:])
    targets = ", ".join(f"t.{c}" for c in columns[1:])
    assignments = ", ".join(f"{c} = s.{c}" for c in columns[1:])
    conn.execute(f"CREATE TEMP TABLE stage ON COMMIT DROP AS SELECT {fields} FROM {table} LIMIT 0")
    seen = set()
    for batch in batched(enumerate(records(folder, table), 1), 5000):
        accepted = []
        rejected = []
        for number, (raw, parse_error) in batch:
            counts["extracted"] += 1
            try:
                if parse_error:
                    raise ValueError(parse_error)
                row = clean(table, raw)
                validate(table, row, keys)
                if row["id"] in seen:
                    counts["duplicates"] += 1
                    raise ValueError("Duplicate source ID")
                seen.add(row["id"])
                accepted.append(tuple(row[c] for c in columns))
            except ValueError as exc:
                rejected.append((run_id, table, number, str(exc), Jsonb(raw)))
        with conn.cursor() as cur:
            with cur.copy(f"COPY stage ({fields}) FROM STDIN") as copy:
                for values_row in accepted:
                    copy.write_row(values_row)
            cur.executemany(
                "INSERT INTO rejected_records (run_id,source,record_number,reason,payload)"
                " VALUES (%s,%s,%s,%s,%s)", rejected)
        counts["rejected"] += len(rejected)
        counts["accepted"] += len(accepted)
    conn.execute("ANALYZE stage")
    counts["updated"] += conn.execute(
        f"UPDATE {table} t SET {assignments}, updated_at=now() FROM stage s "
        f"WHERE t.id=s.id AND ROW({targets}) IS DISTINCT FROM ROW({values})").rowcount
    counts["inserted"] += conn.execute(
        f"INSERT INTO {table} ({fields}) SELECT {fields} FROM stage ON CONFLICT (id) DO NOTHING").rowcount
    conn.execute("DROP TABLE stage")
    if table in PARENTS.values():
        keys[table] = {r[0] for r in conn.execute(f"SELECT id FROM {table}")}

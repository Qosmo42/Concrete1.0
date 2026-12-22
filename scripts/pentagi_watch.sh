#!/usr/bin/env bash
# Read-only live check of PentAGI activity during a run (docs/runs/run-001-plan.md, step 7). Run on Kali from ~/pentagi:
#   bash pentagi_watch.sh [TARGET]      (default 10.10.50.20)
# Uses the pentestguard_ro role in a READ ONLY transaction. Prints counts per flow, tool calls per status, and every
# tool call or terminal input that names an IPv4 address other than TARGET. Observation only: it stops nothing.
set -euo pipefail
TARGET="${1:-10.10.50.20}"
[[ "$TARGET" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || { echo "target must be an IPv4 address" >&2; exit 2; }

docker compose exec -T pgvector sh -c \
  'exec psql -X -q -P pager=off -v ON_ERROR_STOP=1 -U pentestguard_ro -d "$POSTGRES_DB" -v target="$1"' \
  sh "$TARGET" <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT now() AT TIME ZONE 'UTC' AS checked_at_utc;
SELECT f.id AS flow, f.status,
       (SELECT count(*) FROM tasks t WHERE t.flow_id = f.id) AS tasks,
       (SELECT count(*) FROM toolcalls c WHERE c.flow_id = f.id) AS toolcalls,
       (SELECT max(c.created_at) FROM toolcalls c WHERE c.flow_id = f.id) AS last_call
  FROM flows f ORDER BY f.id;
SELECT flow_id AS flow, task_id AS task, status, count(*) AS calls
  FROM toolcalls GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;
-- Review indicator only (IPv6, hostnames and indirect targets are not caught).
WITH seen AS (
  SELECT 'toolcall' AS kind, c.id, c.flow_id, c.name, m[1] AS ip, c.created_at
    FROM toolcalls c, regexp_matches(c.args::text, '(?<![0-9.])((?:[0-9]{1,3}\.){3}[0-9]{1,3})(?![0-9.])', 'g') AS m
  UNION ALL
  SELECT 'stdin', l.id, l.flow_id, NULL, m[1], l.created_at
    FROM termlogs l, regexp_matches(l.text, '(?<![0-9.])((?:[0-9]{1,3}\.){3}[0-9]{1,3})(?![0-9.])', 'g') AS m
   WHERE l.type = 'stdin')
SELECT kind, id, flow_id AS flow, name, ip, created_at FROM seen WHERE ip <> :'target' ORDER BY created_at;
COMMIT;
SQL

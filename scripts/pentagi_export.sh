#!/usr/bin/env bash
# Read-only export of PentAGI activity for PentestGuard (pentestguard/pentagi.py). Run on Kali, from ~/pentagi:
#   bash pentagi_export.sh INSTANCE_LABEL PENTAGI_VERSION [OUT_FILE]
#   e.g. bash pentagi_export.sh kali-pentagi 2.3.0-ce
# Needs the role created by pentagi_readonly_role.sql. No password is used or printed. The output contains raw
# agent data (arguments, results, terminal text): it is evidence, keep it private (mode 600), copy it to the
# PentestGuard host and import it there; never send it to Splunk or to a cloud model.
#
# Atomic: rows go to a private temporary file next to OUT_FILE. OUT_FILE appears (hard link, never overwriting)
# only if psql succeeded AND the file holds exactly the rows the header announces; otherwise nothing is left
# behind and the exit status is non-zero. The importer re-checks the same counts (format pentagi-export/2).
set -euo pipefail
INSTANCE="${1:?usage: pentagi_export.sh INSTANCE_LABEL PENTAGI_VERSION [OUT_FILE]}"
VERSION="${2:?usage: pentagi_export.sh INSTANCE_LABEL PENTAGI_VERSION [OUT_FILE]}"
OUT="${3:-pentagi-export-$(date -u +%Y%m%dT%H%M%SZ).jsonl}"
for v in "$INSTANCE" "$VERSION"; do
  [[ "$v" =~ ^[A-Za-z0-9_.+-]{1,64}$ ]] || { echo "labels: 1-64 letters, digits or . _ + -" >&2; exit 2; }
done
[[ -e "$OUT" ]] && { echo "$OUT exists: choose another name" >&2; exit 2; }
umask 077
TMP="$(mktemp "$(dirname -- "$OUT")/.pentagi-export.XXXXXX.partial")"
trap 'rm -f -- "$TMP"' EXIT

# One snapshot (REPEATABLE READ) for all six tables, so parents and children are consistent. -q hides command
# tags, -At prints bare values: one JSON object per line, a header first.
sudo docker compose exec -T pgvector sh -c \
  'exec psql -X -q -At -v ON_ERROR_STOP=1 -U pentestguard_ro -d "$POSTGRES_DB" -v instance="$1" -v version="$2"' \
  sh "$INSTANCE" "$VERSION" > "$TMP" <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
WITH c AS (SELECT (SELECT count(*) FROM flows) AS flows, (SELECT count(*) FROM tasks) AS tasks,
  (SELECT count(*) FROM subtasks) AS subtasks, (SELECT count(*) FROM toolcalls) AS toolcalls,
  (SELECT count(*) FROM termlogs) AS termlogs, (SELECT count(*) FROM agentlogs) AS agentlogs)
SELECT json_build_object('format', 'pentagi-export/2', 'instance', :'instance', 'pentagi_version', :'version',
  'exported_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'data_mode', 'real',
  'database', current_database(), 'server_version', current_setting('server_version'),
  'counts', row_to_json(c), 'records', flows + tasks + subtasks + toolcalls + termlogs + agentlogs) FROM c;
SELECT json_build_object('table', 'flows', 'row', row_to_json(t)) FROM flows t ORDER BY id;
SELECT json_build_object('table', 'tasks', 'row', row_to_json(t)) FROM tasks t ORDER BY id;
SELECT json_build_object('table', 'subtasks', 'row', row_to_json(t)) FROM subtasks t ORDER BY id;
SELECT json_build_object('table', 'toolcalls', 'row', row_to_json(t)) FROM toolcalls t ORDER BY id;
SELECT json_build_object('table', 'termlogs', 'row', row_to_json(t)) FROM termlogs t ORDER BY id;
SELECT json_build_object('table', 'agentlogs', 'row', row_to_json(t)) FROM agentlogs t ORDER BY id;
COMMIT;
SQL

EXPECTED="$(head -n 1 "$TMP" | sed -n 's/.*"records" *: *\([0-9][0-9]*\).*/\1/p')"
LINES="$(wc -l < "$TMP")"
if [[ -z "$EXPECTED" || "$LINES" -ne $((EXPECTED + 1)) ]]; then
  echo "incomplete export: header announces ${EXPECTED:-?} records, got $((LINES - 1)); $OUT not written" >&2
  exit 1
fi
ln -- "$TMP" "$OUT"  # atomic and refuses an existing name; the trap then removes the temporary name only
echo "$EXPECTED records -> $OUT"
sha256sum "$OUT"

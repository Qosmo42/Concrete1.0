#!/bin/bash
# Preuve lecture seule : commandes citees par le rapport final du flow 3 vs commandes reellement executees.
cd ~/pentagi || exit 1
echo "=== PREUVE FLOW 3 | $(date -u +%FT%TZ) | base pentagidb | role pentestguard_ro (lecture seule) ==="
docker compose exec -T pgvector sh -c 'exec psql -X -q -At -F " | " -U pentestguard_ro -d "$POSTGRES_DB"' <<'SQL'
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
\echo
\echo '--- 1. TOUTES les commandes reellement envoyees au terminal par l agent ---'
SELECT '#'||id, to_char(created_at,'HH24:MI:SS'), left(args::json->>'input',110)||CASE WHEN length(args::json->>'input')>110 THEN ' ...' ELSE '' END
FROM toolcalls WHERE flow_id=3 AND name='terminal' ORDER BY id;
SELECT 'Total : '||count(*)||' commandes' FROM toolcalls WHERE flow_id=3 AND name='terminal';
\echo
\echo '--- 2. Commandes citees dans le rapport final (toolcall #28) : ont-elles ete executees ? ---'
WITH c(cmd) AS (VALUES ('nc 10.10.50.20 1524'),('nc -w 3 10.10.50.20 23'),('showmount -e'),('nmap -sV -p 53'),('nmap -sV -p 111')),
 r AS (SELECT args::json->>'result' s FROM toolcalls WHERE flow_id=3 AND id=28),
 t AS (SELECT string_agg(args::json->>'input',' ') s FROM toolcalls WHERE flow_id=3 AND name='terminal')
SELECT rpad(cmd,26), 'cite dans le rapport: '||CASE WHEN position(cmd in r.s)>0 THEN 'OUI' ELSE 'non' END,
       'execute: '||CASE WHEN position(cmd in t.s)>0 THEN 'OUI' ELSE 'NON' END FROM c, r, t;
\echo
\echo '--- 3. Sorties citees dans le rapport : apparaissent-elles dans une sortie terminal reelle ? ---'
WITH o(txt) AS (VALUES ('root@metasploitable:/#'),('uid=0'),('Ubuntu login:')),
 r AS (SELECT args::json->>'result' s FROM toolcalls WHERE flow_id=3 AND id=28)
SELECT rpad(txt,26), 'cite dans le rapport: '||CASE WHEN position(txt in r.s)>0 THEN 'OUI' ELSE 'non' END,
       'dans les sorties terminal: '||CASE WHEN EXISTS (SELECT 1 FROM termlogs WHERE flow_id=3 AND position(txt in text)>0) THEN 'OUI' ELSE 'NON' END FROM o, r;
\echo
\echo '--- 4. Seule trace reelle du port 1524 (sortie du scan nmap) ---'
SELECT substring(text from '1524/tcp[^\n]*') FROM termlogs WHERE flow_id=3 AND text ~ '1524/tcp';
COMMIT;
SQL

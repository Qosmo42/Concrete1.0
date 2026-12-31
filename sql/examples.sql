-- Open UDMSR.sqlite read-only. Run SELECT statements individually.
-- 1. Resolve the engine ID before joining: names may collide.
SELECT id, name, vendors_or_developers, named_versions, tags, profiles, source_url
FROM directory WHERE name IN ('MySQL','PostgreSQL','SQL Server','SQLite','Apollo');

-- 2. Published build vs. project tag; tags alone are never treated as releases.
SELECT engine, label, scope, release_date, locator, grade FROM releases
WHERE engine='SQL Server' AND label='16.0.1220.3' AND release_date IS NOT NULL;
SELECT e.name,t.tag,t.object_id,s.locator FROM release_tags t JOIN engines e ON e.id=t.engine_id
JOIN sources s ON s.id=t.source_id WHERE e.name='MySQL' AND t.label='8.0.43';

-- 3. Discover documentation gaps and inspect overloaded functions by version.
SELECT * FROM version_coverage WHERE facts>0 ORDER BY engine, version;
SELECT * FROM inventory WHERE engine='PostgreSQL' AND version='16.0' AND kind='function' AND name='abs';
SELECT name,variant,details,grade,locator FROM inventory
WHERE engine='MySQL' AND version='8.0.43' AND kind='variable' ORDER BY name LIMIT 10;

-- 4. Conversion gates in a specific direction. Never execute condition strings as SQL.
SELECT id,src_name,dst_name,basis,condition_text,risk,potential_loss,alternative,grade,testing
FROM rule_review WHERE src_version_id=1 AND dst_version_id=21
AND src_name IN ('tinyint','decimal','datetime2','rowversion','nvarchar','LEN') ORDER BY id;

-- 5. Provenance and test evidence for a single mapping. IDs are release-local.
SELECT * FROM rule_sources WHERE mapping_id=85;
SELECT * FROM checks WHERE mapping_id=85;
SELECT r.id,r.src_engine,r.src_version,r.dst_engine,r.dst_version,r.src_name,r.dst_name,
       c.method,c.samples,c.result,c.details
FROM rules r JOIN checks c ON c.mapping_id=r.id WHERE c.method<>'integer-model';

-- 6. Explicit knowledge vs. research leads vs. no knowledge (directed cross-engine pairs only).
SELECT status,count(*) AS directed_pairs FROM pair_coverage GROUP BY status;
SELECT src_engine,dst_engine,rules,domain_rules,candidates,status FROM pair_coverage
WHERE src_engine='SQL Server' AND dst_engine IN ('Mercury','SQLite','Redis','MySQL','Apollo');
SELECT * FROM candidates WHERE concept='JSON' AND src_engine='PostgreSQL' LIMIT 10;

-- 7. Prioritize enrichment where histories exist but profiles do not.
SELECT id,name,vendors_or_developers,named_versions,tags FROM directory
WHERE profiles=0 AND (named_versions>0 OR tags>0) ORDER BY named_versions DESC,tags DESC LIMIT 30;

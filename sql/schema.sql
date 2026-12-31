-- Universal Database Metadata and Semantic Mapping Repository | UDMSR 1
-- No operational tables, connection profiles or external attachments.
PRAGMA foreign_keys=ON;
PRAGMA user_version=1;
CREATE TABLE repository(name TEXT PRIMARY KEY, name_ar TEXT NOT NULL, revision TEXT NOT NULL, as_of_utc TEXT NOT NULL) STRICT;
CREATE TABLE sources(
 id INTEGER PRIMARY KEY, kind TEXT NOT NULL,
 locator TEXT NOT NULL CHECK(length(trim(locator))>0),
 selector TEXT NOT NULL CHECK(length(trim(selector))>0),
 collected TEXT NOT NULL CHECK(date(collected) IS NOT NULL),
 grade TEXT NOT NULL CHECK(grade IN ('legacy','secondary','documented','observed','derived','proposed')),
 sha256 TEXT CHECK(length(sha256)=64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
 UNIQUE(locator,selector,grade)) STRICT;
-- L1. Names and reported dates are not identifiers.
CREATE TABLE engines(
 id INTEGER PRIMARY KEY, name TEXT NOT NULL, models TEXT, reported_year INTEGER, dialect TEXT, docs TEXT,
 source_url TEXT NOT NULL, source_row INTEGER, source_id INTEGER NOT NULL REFERENCES sources) STRICT;
CREATE INDEX engine_name ON engines(name COLLATE NOCASE);
CREATE TABLE organizations(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, source_id INTEGER NOT NULL REFERENCES sources) STRICT;
CREATE TABLE affiliations(
 engine_id INTEGER NOT NULL REFERENCES engines, org_id INTEGER NOT NULL REFERENCES organizations,
 role TEXT NOT NULL CHECK(role IN ('reported_vendor','developer','repository_namespace')),
 external_id TEXT, source_id INTEGER NOT NULL REFERENCES sources,
 PRIMARY KEY(engine_id,org_id,role,source_id)) STRICT;
CREATE TABLE engine_details(
 engine_id INTEGER NOT NULL REFERENCES engines, link TEXT NOT NULL, country TEXT, project_types TEXT,
 languages TEXT, licenses TEXT, source_id INTEGER NOT NULL REFERENCES sources,
 PRIMARY KEY(engine_id,source_id)) STRICT;
CREATE TABLE versions(
 id INTEGER PRIMARY KEY,engine_id INTEGER NOT NULL REFERENCES engines,label TEXT NOT NULL CHECK(length(label)>0),
 scope TEXT NOT NULL CHECK(scope IN ('family','release','build','reference','service')),
 source_id INTEGER NOT NULL REFERENCES sources, UNIQUE(engine_id,label,scope)) STRICT;
CREATE TABLE version_evidence(
 version_id INTEGER NOT NULL REFERENCES versions,source_id INTEGER NOT NULL REFERENCES sources,
 release_date TEXT CHECK(date(release_date) IS NOT NULL OR release_date IS NULL),
 native_label TEXT NOT NULL, details TEXT NOT NULL CHECK(json_valid(details)),
 PRIMARY KEY(version_id,source_id,native_label)) STRICT;
CREATE TABLE release_tags(
 engine_id INTEGER NOT NULL REFERENCES engines,label TEXT NOT NULL,tag TEXT NOT NULL,object_id TEXT NOT NULL,
 source_id INTEGER NOT NULL REFERENCES sources,PRIMARY KEY(engine_id,tag,source_id)) STRICT;
CREATE INDEX tags_version ON release_tags(engine_id,label);
-- L2. Evidence-bearing native definitions. Different signatures and different sources coexist.
CREATE TABLE features(
 id INTEGER PRIMARY KEY,version_id INTEGER NOT NULL REFERENCES versions,
 kind TEXT NOT NULL CHECK(kind IN ('type','variable','encoding','collation','property','constraint','function',
 'operator','keyword','limit','index','default','alias','pragma','command','edition','parameter','capability')),
 name TEXT NOT NULL CHECK(length(trim(name))>0), variant TEXT NOT NULL DEFAULT '',
 details TEXT NOT NULL CHECK(json_valid(details) AND json_type(details)='object'),
 source_id INTEGER NOT NULL REFERENCES sources, UNIQUE(version_id,kind,name,variant,source_id)) STRICT;
CREATE INDEX feature_search ON features(kind,name COLLATE NOCASE,version_id);
CREATE TABLE concepts(
 code TEXT PRIMARY KEY, check_required TEXT NOT NULL, possible_loss TEXT NOT NULL,
 alternative TEXT NOT NULL,source_id INTEGER NOT NULL REFERENCES sources) STRICT;
CREATE TABLE bindings(
 feature_id INTEGER PRIMARY KEY REFERENCES features,concept TEXT NOT NULL REFERENCES concepts,
 source_id INTEGER NOT NULL REFERENCES sources) STRICT;
CREATE INDEX by_concept ON bindings(concept);
-- Signed and unsigned 64+ bit bounds are DECIMAL STRINGS, never coerced to REAL.
CREATE TABLE integer_domains(
 feature_id INTEGER PRIMARY KEY REFERENCES features,bits INTEGER NOT NULL CHECK(bits BETWEEN 1 AND 256),
 unsigned INTEGER NOT NULL CHECK(unsigned IN(0,1)),minimum TEXT NOT NULL,maximum TEXT NOT NULL,
 source_id INTEGER NOT NULL REFERENCES sources) STRICT;
CREATE TABLE text_contracts(
 feature_id INTEGER PRIMARY KEY REFERENCES features,
 read_requirement TEXT NOT NULL, write_requirement TEXT NOT NULL,
 loss_mode TEXT NOT NULL, alternative TEXT NOT NULL, source_id INTEGER NOT NULL REFERENCES sources) STRICT;
-- L3. Directions are explicit, no implied reverse or transitive conversion.
CREATE TABLE mappings(
 id INTEGER PRIMARY KEY,src INTEGER NOT NULL REFERENCES features,dst INTEGER NOT NULL REFERENCES features,
 basis TEXT NOT NULL CHECK(basis IN ('legacy','integer-domain','review-rule','text-contract')),
 condition_text TEXT NOT NULL CHECK(length(trim(condition_text))>0),
 strategy TEXT NOT NULL CHECK(length(trim(strategy))>0),
 risk TEXT NOT NULL CHECK(risk IN ('contained','range-check','conditional','lossy','blocked','unknown')),
 potential_loss TEXT NOT NULL CHECK(length(trim(potential_loss))>0),
 alternative TEXT NOT NULL CHECK(length(trim(alternative))>0),
 on_failure TEXT NOT NULL DEFAULT 'STOP_AND_REVIEW' CHECK(on_failure='STOP_AND_REVIEW'),
 source_id INTEGER NOT NULL REFERENCES sources,
 CHECK(src<>dst), UNIQUE(src,dst,basis,condition_text)) STRICT;
CREATE INDEX reverse_rule ON mappings(dst,src);
CREATE TABLE rule_evidence(
 mapping_id INTEGER NOT NULL REFERENCES mappings,source_id INTEGER NOT NULL REFERENCES sources,
 reason TEXT NOT NULL,PRIMARY KEY(mapping_id,source_id,reason)) STRICT;
CREATE TABLE checks(
 mapping_id INTEGER NOT NULL REFERENCES mappings,method TEXT NOT NULL,
 samples INTEGER NOT NULL CHECK(samples>0),result TEXT NOT NULL CHECK(result IN ('pass','fail')),
 details TEXT NOT NULL CHECK(json_valid(details)), source_id INTEGER NOT NULL REFERENCES sources,
 PRIMARY KEY(mapping_id,method)) STRICT;
CREATE VIEW inventory AS
 SELECT f.id AS feature_id,e.id AS engine_id,e.name AS engine,v.id AS version_id,v.label AS version,v.scope,
 f.kind,f.name,f.variant,f.details,f.source_id,s.grade,s.locator,s.selector,s.collected
 FROM features f JOIN versions v ON f.version_id=v.id JOIN engines e ON v.engine_id=e.id JOIN sources s ON f.source_id=s.id;
CREATE VIEW rules AS
 SELECT m.id,m.basis,a.engine AS src_engine,a.version AS src_version,a.scope AS src_scope,a.version_id AS src_version_id,
 a.kind AS src_kind,a.name AS src_name,a.variant AS src_variant,
 b.engine AS dst_engine,b.version AS dst_version,b.scope AS dst_scope,b.version_id AS dst_version_id,
 b.kind AS dst_kind,b.name AS dst_name,b.variant AS dst_variant,
 m.condition_text,m.strategy,m.risk,m.potential_loss,m.alternative,m.on_failure,s.grade,s.locator,
 a.source_id AS src_evidence,b.source_id AS dst_evidence,m.source_id AS rule_evidence,
 a.grade AS src_grade,b.grade AS dst_grade,0 AS auto_approved
 FROM mappings m JOIN inventory a ON a.feature_id=m.src JOIN inventory b ON b.feature_id=m.dst
 JOIN sources s ON s.id=m.source_id;
-- Matching a broad concept is only a research lead. Never an executable rule.
CREATE VIEW candidates AS
 SELECT a.feature_id AS src,b.feature_id AS dst,a.engine AS src_engine,a.version AS src_version,a.scope AS src_scope,
 a.name AS src_name,b.engine AS dst_engine,b.version AS dst_version,b.scope AS dst_scope,b.name AS dst_name,
 c.code AS concept,c.check_required,c.possible_loss,c.alternative,'unknown' AS risk,'candidate' AS status,0 AS auto_approved,
 x.source_id AS src_binding,y.source_id AS dst_binding,c.source_id AS policy_source
 FROM bindings x JOIN bindings y ON x.concept=y.concept JOIN concepts c ON x.concept=c.code
 JOIN inventory a ON x.feature_id=a.feature_id JOIN inventory b ON y.feature_id=b.feature_id
 WHERE a.engine_id<>b.engine_id AND NOT EXISTS (SELECT 1 FROM mappings m WHERE m.src=x.feature_id AND m.dst=y.feature_id);
CREATE VIEW directory AS
 SELECT e.*,
 (SELECT group_concat(o.name,' | ') FROM affiliations a JOIN organizations o ON o.id=a.org_id
  WHERE a.engine_id=e.id AND a.role<>'repository_namespace') AS vendors_or_developers,
 (SELECT count(*) FROM versions WHERE engine_id=e.id AND scope NOT IN ('reference','service')) AS named_versions,
 (SELECT count(*) FROM release_tags WHERE engine_id=e.id) AS tags,
 (SELECT count(*) FROM versions v WHERE engine_id=e.id AND EXISTS
  (SELECT 1 FROM features f WHERE f.version_id=v.id)) AS profiles
 FROM engines e;
CREATE VIEW releases AS
 SELECT e.name AS engine,v.id AS version_id,v.label,v.scope,ev.native_label,ev.release_date,ev.details,
 s.grade,s.locator,s.selector,s.collected FROM version_evidence ev JOIN versions v ON v.id=ev.version_id
 JOIN engines e ON e.id=v.engine_id JOIN sources s ON s.id=ev.source_id;
CREATE VIEW rule_sources AS
 SELECT r.mapping_id,r.reason,s.* FROM rule_evidence r JOIN sources s ON r.source_id=s.id;
CREATE VIEW rule_review AS
 SELECT r.*,
 CASE WHEN EXISTS(SELECT 1 FROM checks c WHERE c.mapping_id=r.id AND c.result='fail') THEN 'failed'
      WHEN EXISTS(SELECT 1 FROM checks c WHERE c.mapping_id=r.id AND c.method IN ('scalar-roundtrip','narrowing-boundary')
                  AND c.result='pass') THEN 'scalar-samples-only'
      WHEN EXISTS(SELECT 1 FROM checks c WHERE c.mapping_id=r.id AND c.method='integer-model'
                  AND c.result='pass') THEN 'model-only'
      ELSE 'not-tested' END AS testing
 FROM rules r;
CREATE VIEW version_coverage AS
 WITH counts AS (
 SELECT version_id, count(*) AS facts,
 sum(kind='type') AS types,sum(kind='variable') AS variables,sum(kind='encoding') AS encodings,
 sum(kind='collation') AS collations,sum(kind IN ('property','limit','parameter','capability')) AS properties,
 sum(kind='constraint') AS constraints_count,sum(kind='function') AS functions,
 sum(kind='keyword') AS keywords, sum(kind='command') AS commands
 FROM features GROUP BY version_id)
 SELECT e.name AS engine,v.id AS version_id, v.label AS version,v.scope,coalesce(facts,0) AS facts,
 coalesce(types,0) AS types,coalesce(variables,0) AS variables,coalesce(encodings,0) AS encodings,
 coalesce(collations,0) AS collations,coalesce(properties,0) AS properties,
 coalesce(constraints_count,0) AS constraints_count,coalesce(functions,0) AS functions,
 coalesce(keywords,0) AS keywords, coalesce(commands,0) AS commands,
 CASE WHEN facts IS NULL THEN 'no-profile'
 WHEN types*variables*encodings*properties*constraints_count*functions>0 THEN 'six-areas-sampled'
 ELSE 'partial' END AS status
 FROM versions v JOIN engines e ON e.id=v.engine_id LEFT JOIN counts c ON c.version_id=v.id;
CREATE VIEW pair_coverage AS
 WITH explicit AS (
  SELECT a.engine_id AS x,b.engine_id AS y,count(*) AS n,sum(m.basis='integer-domain') AS numeric_rules
  FROM mappings m JOIN features f ON f.id=m.src JOIN versions a ON a.id=f.version_id
  JOIN features g ON g.id=m.dst JOIN versions b ON b.id=g.version_id GROUP BY 1,2),
 leads AS (
  SELECT a.engine_id AS x,b.engine_id AS y,count(*) AS n FROM candidates c
  JOIN features f ON f.id=c.src JOIN versions a ON a.id=f.version_id
  JOIN features g ON g.id=c.dst JOIN versions b ON b.id=g.version_id GROUP BY 1,2)
 SELECT a.id AS src_id,a.name AS src_engine,b.id AS dst_id,b.name AS dst_engine,
 coalesce(r.n,0) AS rules,coalesce(r.numeric_rules,0) AS domain_rules,coalesce(l.n,0) AS candidates,
 CASE WHEN r.n>0 THEN 'rules-to-review' WHEN l.n>0 THEN 'candidates-only' ELSE 'unmapped' END AS status
 FROM engines a CROSS JOIN engines b LEFT JOIN explicit r ON r.x=a.id AND r.y=b.id
 LEFT JOIN leads l ON l.x=a.id AND l.y=b.id WHERE a.id<>b.id;

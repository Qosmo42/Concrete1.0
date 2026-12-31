# Evidence and sources

The unit of attribution is a source-backed observation, not a whole engine. The same type can have several observations. To audit a rule, follow `rule_sources` from its ID, inspect its endpoints in `inventory`, and consult `checks` separately.

| Grade | Meaning | Does not imply |
| --- | --- | --- |
| legacy | Preserved from an earlier import | Independent validation |
| secondary | An external index or claim | Manufacturer certification |
| documented | Published manual, catalog, declaration or tag | Activation on a particular server |
| observed | A query result or archived sample | Coverage beyond that environment |
| derived | Computation using the recorded inputs | Proof of native driver behavior |
| proposed | A review requirement or mapping policy | Authorization to execute |

The six grades are categories, not probabilities. `sources.selector` identifies a query, field group, section or policy. The optional SHA-256 may cover a complete response, a query result set, a policy file or an inherited extraction. Never infer a full web-page hash from a null digest. The snapshot date is not a current support statement.

## Source groups

- **Directory:** historical HeteroSync catalog export and [DBDB](https://dbdb.io/about), enriched by non-ambiguous case-folded name matches from [dbdb-index](https://github.com/tamnd/dbdb-index). Unresolved names are not combined. Developer and version statements use [P178](../tools/dev.sparql) and [P348](../tools/release.sparql) from Wikidata.
- **Version history:** [endoflife.date cycles](https://endoflife.date/docs/api/v1/), [PostgreSQL release notes](https://www.postgresql.org/docs/release/), [SQLite release chronology](https://www.sqlite.org/chronology.html) and [SQL Server build lists](https://learn.microsoft.com/en-us/troubleshoot/sql/releases/sqlserver-2022/build-versions). Filtered Git references from [selected projects](../tools/projects.txt) remain distinct.
- **Definitions:** versioned PostgreSQL source catalogs and manuals, MySQL 8.0 and 8.4 manuals, selected MySQL 8.0.43 source declarations, and Redis 7.2.0 command metadata. See [exact URLs and input digests](../tools/sources.json). A declaration may depend on build flags, or be internal rather than a supported public function.
- **Recorded environments:** SQL Server 16.0.1220.3, SQLite 3.45.1 and DuckDB 1.4.3. See [observation queries](../tools/observe.py) and [scalar probes](../tools/probe.py). Accepted DDL in an in-memory engine does not establish enforcement.
- **Original policies:** [semantic rules](../scripts/semantics.py), [text contracts](../inputs/text-contracts.tsv) and [archived scalar samples](../inputs/roundtrips.json). Upstream manuals support the endpoint facts; the conversion advice is a UDMSR review policy.

## Reproduction boundary

The [frozen input](../inputs/metadata.json.gz) contains normalized reference data, not raw server sessions or page archives. The executable build is independent of the parent project. Historical locators such as HeteroSync-v0.4.sqlite, HeteroSync-v0.2.sqlite and runs/hs-20261219/verified.json identify upstream material; they are not runtime paths. Raw observations, legacy source databases, authentication data and private collection caches are not part of the distribution.

The manifest under tools identifies upstream inputs; the release [SHA256SUMS](../SHA256SUMS) identifies files in this checkout. These serve different purposes. For reuse and attribution, see the [notices](../NOTICE.md).

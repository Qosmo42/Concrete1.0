# Scope of license and third-party notices

The [MIT license](LICENSE) applies to the original UDMSR software and original documentation by Saddam Al-Slfi. It does not change upstream terms or grant a blanket license for third-party catalogs, marks, manuals, source files or data. The SQLite, SQL, CSV and compressed snapshots combine original and externally sourced material. Preserve these notices and inspect the applicable upstream terms when reusing or distributing that material.

| Material | Origin and handling |
| --- | --- |
| Directory and historical classifications | An allow-listed export from HeteroSync v0.4, originally based on the [Carnegie Mellon Database of Databases](https://dbdb.io/about) directory. Imported classifications are marked legacy. |
| Secondary directory enrichment | Selected fields from [tamnd/dbdb-index](https://github.com/tamnd/dbdb-index); the [Apache-2.0 notice](notices/dbdb-index.txt) accompanies that project. Upstream directory rights remain distinct. |
| Developer and release claims | Selected [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) structured statements, P178 and P348. Public data queries are in [tools](tools). |
| Release cycles | [endoflife.date contributors](https://github.com/endoflife-date/endoflife.date); [notice](notices/endoflife-date.txt). |
| PostgreSQL catalog records | [PostgreSQL source](https://github.com/postgres/postgres) and versioned manuals. The [notice](notices/PostgreSQL.txt) accompanies the extracted catalog data. Copyright years for the source releases vary by tag; PostgreSQL Global Development Group, 1996–2025, and the Regents of the University of California, 1994. |
| Redis metadata | Command declarations and sample configuration keys from [Redis 7.2.0](https://download.redis.io/releases/redis-7.2.0.tar.gz); [notice](notices/Redis-7.2.0.txt). |
| Other engines | Selected factual metadata, identifiers, source tags and independently written review criteria. Inspect [source locators](tools/sources.json), the [text contracts](inputs/text-contracts.tsv), and the database's `sources` and `rule_sources` views/tables for exact references. |

The project does not bundle live systems, proprietary database drivers, full vendor manuals or upstream server source trees. Names of products identify the systems being studied. No vendor endorsement is implied.

To request attribution or a correction, open a [data issue](https://github.com/saddamalsalfi/UDMSR/issues/new/choose) with the snapshot, record, source and requested change.

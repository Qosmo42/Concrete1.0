<p align="center">
  <img src="docs/assets/banner.svg" alt="UDMSR — Universal Database Metadata and Semantic Mapping Repository" width="100%">
</p>

<p align="center">
  <a href="https://github.com/saddamalsalfi/UDMSR/actions/workflows/verify.yml"><img src="https://github.com/saddamalsalfi/UDMSR/actions/workflows/verify.yml/badge.svg" alt="Verify snapshot"></a>
  <a href="https://github.com/saddamalsalfi/UDMSR/releases/tag/v1.0.1"><img src="docs/assets/release.svg" alt="Release 1.0.1"></a>
  <a href="https://doi.org/10.5281/zenodo.25432581"><img src="https://zenodo.org/badge/DOI/10.5281/zenodo.25432581.svg" alt="DOI: 10.5281/zenodo.25432581"></a>
  <a href="pyproject.toml"><img src="docs/assets/python.svg" alt="Python 3.12 or newer"></a>
  <a href="LICENSE"><img src="docs/assets/license.svg" alt="Original code: MIT"></a>
</p>

<p align="center">
  <a href="#quick-start"><b>Quick start</b></a> ·
  <a href="udmsr/data">Downloads</a> ·
  <a href="docs/DATA_MODEL.md">Data model</a> ·
  <a href="sql/examples.sql">SQL examples</a> ·
  <a href="CONTRIBUTING.md">Contribute</a> ·
  <a href="docs/guide.ar.md">العربية</a>
</p>

**Will a value survive a change of database engine?** A SQL Server `tinyint` can hold 255. A signed MySQL `TINYINT` cannot. Switching to `TINYINT UNSIGNED` changes the answer.

UDMSR is an offline **Universal Database Metadata and Semantic Mapping Repository**. Look up a specific source and destination, inspect what can be lost, and follow the evidence behind each recommendation. It is a research catalog, not a migration executor.

| <img src="docs/assets/catalog.svg" width="36" alt=""> <br>Engine directory | <img src="docs/assets/profile.svg" width="36" alt=""> <br>Version profiles | <img src="docs/assets/mapping.svg" width="36" alt=""> <br>Directional mappings |
| :--- | :--- | :--- |
| **1,238** directory entries | **36,220** definition and observation records | **9,293** rules for review |
| Resolve engine identities, organizations and release history. | Inspect types, settings, encodings, constraints and functions. | Compare conditions, risks, alternatives and evidence. |
| [Browse the directory](udmsr/data/directory.csv) | [Check coverage](udmsr/data/coverage.csv) | [Explore the rules](docs/MAPPINGS.md) |

## Quick start

**Without Python:** open [UDMSR.sqlite](udmsr/data/UDMSR.sqlite) in a SQLite client and run the query below. The [SQL dump](udmsr/data/UDMSR.sql) is an alternative, not a second dependency. Import it only into an empty SQLite database.

**With Python 3.12+:** the CLI and read-only API need no third-party packages, credentials, running servers or network access after checkout.

```sh
git clone https://github.com/saddamalsalfi/UDMSR.git
cd UDMSR
python -m udmsr summary
python -m udmsr pair "SQL Server" 2022 MySQL 8.0.43 --name tinyint --to-name TINYINT
python -m udmsr sources 80
```

On Windows, replace `python` with `py -3.12` if needed. To install the `udmsr` command and the bundled database in a virtual environment, run `python -m pip install .` from the checkout.

## Compare two destinations

```sql
SELECT id, src_name, dst_name, risk, testing
FROM rule_review
WHERE src_engine = 'SQL Server' AND src_version = '2022'
  AND dst_engine = 'MySQL' AND dst_version = '8.0.43'
  AND src_name = 'tinyint' AND dst_name IN ('TINYINT', 'TINYINT UNSIGNED')
ORDER BY id;
```

| ID | Source | Destination | Risk | Evidence of testing |
| ---: | --- | --- | --- | --- |
| 80 | tinyint | TINYINT | `range-check` | model-only |
| 85 | tinyint | TINYINT UNSIGNED | `contained` | model-only |

The [source domain](https://learn.microsoft.com/en-us/sql/t-sql/data-types/int-bigint-smallint-and-tinyint-transact-sql?view=sql-server-ver16) is 0–255. The [destination domains](https://dev.mysql.com/doc/refman/8.0/en/integer-types.html) are −128–127 and 0–255. **Contained** means the integer range fits. It says nothing about driver precision, nulls, or an entire schema. Use `rule_sources` for the source chain and `checks` for the recorded samples.

<details>
<summary><b>More lookups: CLI and Python</b></summary>

```sh
python -m udmsr engine PostgreSQL
python -m udmsr --limit 5 versions MySQL
python -m udmsr features PostgreSQL 16.0 function --name now
python -m udmsr pair "SQL Server" 2022 MySQL 8.0.43 --name rowversion
```

```python
from udmsr import connect

with connect() as db:
    for row in db.execute(
        "SELECT reason, grade, locator FROM rule_sources WHERE mapping_id = ?", (80,)
    ):
        print(dict(row))
```

See the [usage guide](docs/USAGE.md) for output formats, alternate snapshots and error codes.

</details>

## Coverage and limits

The 2026-12-19 UTC snapshot has profiles for **20 engines**, not all 1,238 directory entries. Across 35 profiles, 12 sample all six metadata areas. All 380 cross-engine directions among those 20 have at least one review rule, not necessarily for every release or feature.

- **54,945 boundary samples** check integer-domain models.
- **104 scalar samples** were observed across SQL Server, SQLite and DuckDB. The verifier checks the records without reconnecting to those systems.
- **27,427 candidates** share a semantic family but are not counted as rules. Missing evidence is not evidence of incompatibility.

> [!IMPORTANT]
> No mapping is automatically approved. Never execute a recorded condition as SQL. Check the exact version, runtime settings, constraints and a representative round trip before using a mapping.

## Reproduce or extend

```sh
python -m unittest discover -s tests -v
python scripts/verify.py
python scripts/build.py output/rebuilt
python scripts/verify.py output/rebuilt
```

The builder requires a **new** output directory. The acceptance suite restores the SQL dump in memory, checks integrity and foreign keys, and rebuilds from the frozen inputs. Use CPython 3.12 for release reproduction.

[Development guide](docs/DEVELOPMENT.md) · [Evidence and data sources](docs/PROVENANCE.md) · [Release history](CHANGELOG.md) · [Report a data issue](https://github.com/saddamalsalfi/UDMSR/issues/new/choose)

## Author, citation and license

Created and maintained by **[Saddam Al-Slfi](https://github.com/saddamalsalfi)**. UDMSR grew out of the HeteroSync research project and can be used independently.

**Cite this release** · [CITATION.cff](CITATION.cff)

> Al-Slfi, S. (2026). *UDMSR: Universal Database Metadata and Semantic Mapping Repository* (v1.0.1) [Software]. Zenodo. [https://doi.org/10.5281/zenodo.25432581](https://doi.org/10.5281/zenodo.25432581)

Use the version DOI above to identify the exact software you used. For a reference to UDMSR across all versions, use [10.5281/zenodo.25432580](https://doi.org/10.5281/zenodo.25432580).

For a reproducible mapping claim, also report the **snapshot revision** (1.0), both engine versions, the rule ID and its supporting source records. Release 1.0.1 updates citation metadata without changing the data in 1.0.0.

Original code and documentation are [MIT licensed](LICENSE). Imported data and third-party materials have [separate provenance and terms](NOTICE.md).

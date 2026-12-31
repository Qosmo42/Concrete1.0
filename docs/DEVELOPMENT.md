# Developer guide

Use CPython 3.12 for release reproduction. The CLI, SQLite reader, database builder and offline tests require only the standard library with SQLite 3.38+ and JSON support. Package building and optional metadata collection have separate dependencies.

## Work locally

```sh
git clone https://github.com/saddamalsalfi/UDMSR.git
cd UDMSR
python -m venv .venv
# Activate with: source .venv/bin/activate (POSIX)
# PowerShell: .venv\Scripts\Activate.ps1
python -m pip install -e ".[dev]"
python -m udmsr summary
python -m unittest discover -s tests -v
python scripts/verify.py
ruff check .
ruff format --check .
```

The editable installation is optional for querying the checkout. From an uninstalled checkout use `python -m udmsr` or the compatibility entry point `python query.py`.

## Project layout

| Location | Responsibility |
| --- | --- |
| [udmsr](../udmsr) | Read-only Python context manager and JSON Lines CLI |
| [udmsr/data](../udmsr/data) | Query-ready SQLite, SQL export and coverage CSVs |
| [inputs](../inputs) | Normalized compressed snapshot, text contracts and scalar evidence |
| [sql](../sql) | Source schema and SQL examples |
| [scripts](../scripts) | Release builder, semantic policies, verifier and checksum utility |
| [tools](../tools) | Optional upstream and local metadata collection |
| [tests](../tests) | CLI, Python API, SQL examples and distribution checks |

## Rebuild without network access

```sh
python scripts/build.py output/candidate
python scripts/verify.py output/candidate
python -m udmsr --db output/candidate/UDMSR.sqlite summary
```

The builder refuses existing output paths. It constructs the candidate in a temporary sibling, validates it, and renames the completed directory. No active application database is required. The verifier builds a second copy, compares logical database content after SQL import, compares the SQL and CSV exports, checks endpoints, evidence links, bounds, coverage gaps and source digests. Physical SQLite file bytes can differ with SQLite versions. Use the pinned release environment for publishing.

## Add data without overstating coverage

1. Resolve the engine ID. Keep service, family, release, build and reference scopes distinct. Do not promote repository tags to supported releases.
2. Capture a stable URL, exact release or manual section, retrieval date, evidence grade and content digest where possible. Record source terms in [NOTICE.md](../NOTICE.md). Never publish credentials, user-defined routines, business rows or raw server settings.
3. Update the appropriate input and its loader. Preserve prior evidence instead of silently replacing conflicting observations. The source schema is [sql/schema.sql](../sql/schema.sql).
4. For a new rule, specify one direction, concrete endpoint IDs, condition, strategy, loss, fallback and source. Test boundaries and explicit rejection. Keep inferred candidates separate.
5. Build to a fresh directory. Review differences in feature counts, sources, unknowns and policy results. Update pinned regression expectations only after inspecting the actual differences. Promote all four outputs together; do not hand-edit the SQL or binary.
6. For a new snapshot, update the snapshot date, revision, citation, changelog, documentation and any scope-dependent tests. Regenerate checksums and test again.

## Optional collection

Install `python -m pip install -e ".[collect]"` only for collection. Use a dedicated private scratch directory. Read [the reproduction boundary](PROVENANCE.md) before running a collector.

- `python tools/tags.py scratch/tags.json` requires Git and network access. It requests public numeric tags.
- `python tools/observe.py scratch/observed.json` and `python tools/probe.py scratch/roundtrips.json` require DuckDB 1.4.3, pyodbc, Windows integrated authentication and the local SQL Server ODBC 18 driver. These are not CI steps.
- `python tools/freeze.py scratch/cache scratch/new.json.gz` requires all reviewed raw inputs named by [tools/sources.json](../tools/sources.json), including a private legacy baseline. It rejects changed hashes. Never accept an upstream change by simply bypassing that check. Updating a source is an independent review task.

## Release checklist

- Verify links, examples, attribution, coverage counts and the three-way separation of candidates, modeled rules and observed checks.
- Run `python scripts/checksums.py --write` after intentional changes. Run `python scripts/checksums.py` in a clean checkout. CSV bytes include their BOM and CRLF; policy digests assume LF source files.
- Build distributions with `python -m build`. Test the wheel from outside the checkout in a fresh environment. Never include private caches or credentials.
- Tag a tested commit as `vX.Y.Z` and publish the release notes and artifacts. The [repository metadata](../.github/repository.json) documents the GitHub description and topics. It is not an authentication file and does not apply settings automatically.
- Keep [CITATION.cff](../CITATION.cff) as the single source of release metadata for GitHub and Zenodo. Before tagging a new release, update the version and release URL, remove any previous version DOI, and validate against the [CFF 1.2.0 schema](https://citation-file-format.github.io/1.2.0/schema.json).
- After publication, confirm that the [Zenodo integration](https://help.zenodo.org/docs/vcs/archive-software/vcs-upload/) created a **published record for this tag**. Verify the title, creator, version and DOI before linking it from the default branch. Never move a published tag to add a DOI.

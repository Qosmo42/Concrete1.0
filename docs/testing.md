# Testing

There are two different kinds of verification. They answer different questions and must not be confused.

## 1. Automated tests (`tests/`) — does the tool's own code work?
```powershell
python tests/make_synthetic_model.py
python -m unittest discover -s tests -v
```
Run on every push by GitHub Actions (`.github/workflows/ci.yml`). They need **no Power BI Desktop, no credentials and no data**.
They cover: the TMDL reader, the DAX dependency scanner and the `direct / partial / manual` classification, escaping and stable ids,
the safety guards (refusing to write inside the source, refusing a foreign non-empty output folder), the publication audit, and an end-to-end run on the synthetic model
(idempotent output, source untouched, manual items always listed, no claim of rendering).

Tests that need the `powerbi-report-author` CLI are skipped without it; checks that need Power BI Desktop are reported as **not run**, never as passed or failed.

## 2. Generated-project checks (`validation-tester`) — is a *generated* PBIP sound?
Produced per run in `validation-report.md` / `validation-results.json`. Each check names its evidence class:

| Class | Meaning |
|---|---|
| `static` | file, JSON, reference and layout integrity |
| `tmdl-parser` | Microsoft's `TmdlSerializer` accepted the model folder |
| `cli-validate` | `powerbi-report-author validate` (structure; remote schema validation is reported separately) |
| `dax-source` | read-only DAX on a live instance holding the **source** model |
| `dax-generated` | read-only DAX on a live instance holding the **generated** model |
| `not-run` | could not be executed here; listed as a manual pending item |

## 3. What only a person can verify (manual)
- **M1** the generated `.pbip` opens in Power BI Desktop;
- **M2** the selector changes value, name, formula and field breakdown;
- **M3** the layout looks right.

`scripts/capture_pages.py` helps with M3: with the generated `.pbip` open in Power BI Desktop it reloads the file, captures every page and crops each picture to the report canvas (standard library only; Desktop must have exactly that file open, and nothing is opened, saved or published):
```powershell
python scripts/capture_pages.py --pbip C:/Users/<user>/pbv-poc/synth/Synthetic-Validacion.pbip --out C:/Users/<user>/pbv-poc/shots --names validation-page,records-page
```
It is a visual aid, **not a pass/fail test**: a person looks at the pictures. Pictures of a report built on a real model show its data; only the synthetic model's pictures may go to the repository.

This is not optional: "valid TMDL" does **not** mean "opens in Desktop". A model that Microsoft's parser accepted was rejected by Desktop's engine
during development (`PFE_TM_RELATIONSHIP_END_COLUMN_INVALID`); see `docs/limitations.md`.

## Not covered
Values of measures on tables without data, and the behaviour of the skills in assistants other than the one used during development.

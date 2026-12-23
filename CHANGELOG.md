# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/) (see `docs/releasing.md`).

## [Unreleased]

## [0.4.0] - 2026-12-22

Page size, pages hidden in view mode, automatic page capture and a keyboard-order fix. Template 0.3.0.

### Fixed
- **Keyboard (Tab) order was reversed in the Power BI service.** `tabOrder` was written equal to the layer (`z`); a person pressing Tab in the service saw it start on the bottom note and end on the header. `tabOrder` is now decoupled from `z` and runs from the highest value down in reading order (header, navigator, slicer, cards, tables, notices); `z` (stacking) is unchanged. **The fix is deduced from that observation and is not verified in the service yet.**

### Added
- **`--page-size WxH`** (in `run_pipeline.py` and `build_report.py`): the report can be generated at another page size with the layout's proportions, e.g. `1920x1080`. Positions, fonts, margins, shadows and column widths are scaled together (`Design(tokens, scale)`), so the look is the same; with no option nothing changes (1280×720). Sizes with another aspect ratio, or outside 640-3840 px wide, are refused. The layout declares its base page (`page` in `layout.json`) and its template version is now 0.3.0.
- **`scripts/capture_pages.py`**: reloads the generated `.pbip` in the Power BI Desktop that has it open, captures every page and crops each picture to the report canvas. Standard library only (PNG decoded and re-encoded with `zlib`). It refuses to act unless Desktop has exactly that file open. A visual aid, not a test.
- **Pages hidden in view mode**: the record-inspection page is `HiddenInViewMode` (it no longer appears in the reader's page list) and the header navigator has `showHiddenPages` on, so its button still works. The first page stays visible on purpose. **Not verified in the service yet.**

### Verified
- **Pages hidden in view mode and navigation** in the Power BI service (synthetic report at 1920×1080 published to "My workspace", reading view): the page buttons and the navigation work, and the report looks right at that size (confirmed by a person).
- **Screen reader (Windows Narrator, with Tab)** works and **Windows high contrast** keeps the text legible, both in the service (confirmed by a person).
- The synthetic model at **1920×1080** in Power BI Desktop: both pages look the same as at 1280×720 and open without an error dialog (pictures taken with `capture_pages.py`).

### Tests
- Tab order: descending in reading order for any number of visuals, no repeated position, and the layout lists the header first and the notices last.
- Scale 1 writes exactly what it always wrote; a 1.5 scale multiplies sizes together and the result still exists in the official catalog; bad scales and page sizes are refused; every layout coordinate scales to a whole pixel at 1.5×; only the landing page stays in the tab list.
- PNG decoding on every filter type (Sub, Up, Average, Paeth), 8-bit RGB and RGBA; crop to the canvas found by the header-band colour; the CLI answer is read wherever its envelope puts the captures.

## [0.3.3] - 2026-12-22

The formula card showed nothing in the Power BI service. Found by publishing the synthetic report and opening it in reading view.

### Fixed
- **The DAX formula was blank in the Power BI service.** `INFO.VIEW.MEASURES()` returned no `[Expression]` there, even for the model's owner in "My workspace" (the cause is not explained; Microsoft documents it as requiring write permission). The measure `DAX Métrica Seleccionada` now uses the live formula first and, if it comes back empty, a **copy of the formula text read at generation time**, preceded by a DAX comment that says it is a stored copy. Line breaks and tabs are rebuilt with `UNICHAR` so the TMDL block cannot alter them.
- The tester check `D4` now evaluates the **generated** measure instead of a hand-copied replica of it.

### Verified
- Synthetic model in Desktop: for all 8 metrics the stored copy and the live formula are identical to the catalog text. Scale (local only): 180 formulas of a production model (longest 2,131 characters) evaluate as one DAX query in under a second with identical text.
- **«Filters» pane hidden in reading view** in the Power BI service (synthetic report published to "My workspace", opened without «Edit»): not shown on either page, full width, no filter button. In edit mode it does appear, as expected.
- **Page navigator hover state** checked by a person in Desktop.

- **Formula in the service after the fix**: the regenerated synthetic report, published to "My workspace" and opened in reading view, shows the formula for every metric, with the stored-copy comment on the first line.

### Not verified yet
- The formula in the service with other accounts, with RLS or with a production model.

### Documented
- `docs/backlog.md`: decision to build the breakdown table with **option A** (a value derived per row; acceptance criterion: the rows are consistent with the total shown on the metric card) with its open points, and the **next scope** once the single-model tool is closed (supervising a whole workspace; requirements still to be defined).
- `docs/releasing.md`: how to spot and fix CRLF line endings before committing, and how to correct a release after publishing it (new commit on `main`; move the tag only for documentation or tiny fixes).

## [0.3.2] - 2026-12-22

A notice under the breakdown table, alt text on every visual and a recorded accessibility check. Template 0.2.1.

### Added
- **Notice under the breakdown table** (template 0.2.1): an amber strip explains that, if the value repeats on every row, the formula sets its own filter on some of those fields (e.g. `CALCULATE`), so the table shows the measure as the model computes it, not a split of its total. It is a fixed text for every metric. To make room, the formula card is 192 px high (was 208) and the breakdown 168 px (was 200).
- **Alt text** on every visual (`general.altText`): the card/table title, or the name of the decorative shape.

### Changed
- The screenshots in `docs/img/` were retaken from the synthetic model with the template 0.2.1 (the notice under the breakdown is now visible); cropped to the report canvas.

### Documented
- Colour contrast measured (WCAG): every text pair passes; the only pair below the threshold is the card border over the canvas (1.14 against 3), decorative and left as is.
- «Filters» pane in reading view and the page navigator's hover state cannot be verified with the available tools; evidence and reason are in `docs/limitations.md`.

### Tests
- Alt text on surfaces and decorative shapes; the notice sits below the breakdown, aligned with it and inside the slicer's height, and the formula card does not touch the breakdown.

### Verified
- The field-parameter `index` fix was also confirmed on a real published model with a two-field initial metric: the report regenerated with the fixed version opens in Power BI Desktop without the error dialog (confirmed by a person).

## [0.3.1] - 2026-12-22

Polish of the visual overhaul: long metric names and a richer starting point for the record-inspection page.

### Added
- The record-inspection page now opens with **up to three related fields** preselected (the first fields of the first model table), so it shows several columns side by side. `recordFieldsInitial` in `layout.json` sets how many (default 3). The slicer's saved selection supports several values, in the structure Desktop itself stores.

### Changed
- The screenshots in `docs/img/` were retaken with the current design (name table, three record fields).
- The selected metric's name is shown in a one-column table instead of a card: a long name (130 characters tested) is now shown in full on two lines instead of being cut with "…". With a short name the card is a bit emptier. KPI row 120 px, formula card 208 px.
- Documented, with evidence, why the formula's indentation cannot be shown in a table cell (Unicode spaces are rejected by the DAX engine; tabs are accepted but not displayed).
- Tests: the name table is checked against the official catalog, and every layout visual is checked to stay inside the 1280×720 canvas and on the 8 px grid.

## [0.3.0] - 2026-12-21

Visual overhaul of the generated report, plus a fix for a defect that affected earlier versions.

### Added
- **Design system** (`scripts/pbv/design.py`) driven by *tokens* in `templates/validation-report/layout.json` (palette, fonts, radius): change the look by editing one block. Generic: no brand, no customer colours.
- **New look**: dark header band with a page navigator (tab-like buttons), light canvas, white rounded cards with a hairline border and soft shadow, KPI card with an accent bar, formula shown as a monospaced code block, zebra tables, amber note strip. 8 px grid.
- **Custom report theme** (`CalmSlate-<hash>.json`) generated from the tokens and registered in `report.json`; deterministic file name, so re-runs stay idempotent.
- `docs/img/` screenshots of the generated report (synthetic model) and a "how it looks" section in the README.
- `tests/test_design.py` (14 tests): token validation, encoders compared with the official `expr encode` codec, navigator states, theme/file-name consistency, field-parameter slots, and a **conformance test that checks every formatting property the design emits against the official catalog**.
- `docs/backlog.md` updated.

### Changed
- Page layout rebalanced after a stress test with a 130-character metric name and a 28-line formula: formula card taller, KPI row compact, breakdown headers on one line, fixed-width columns in tables whose columns are chosen at run time.
- Default report theme registered as a custom theme (the scaffold's base theme is kept underneath).
- Decorative text (title, subtitle, note) is now text inside shapes (catalog-validated) instead of text boxes.

### Fixed
- **Field-parameter `index` of the breakdown table** (defect in 0.1.0 and 0.2.0): the second parameter block used the number of fields as its `index` instead of its position (`1`). With an initial metric of **two or more fields** Desktop showed an error dialog when opening the report. Reports generated earlier with such a metric should be regenerated.
- The record-inspection page no longer starts on an empty table: hidden placeholder columns of measure-only tables are excluded from the field list.
- The tester's TMDL parser check is reported as *not run* (not failed) when Power BI Desktop is missing (changed in 0.2.0, kept here).

### Known limitations
- A metric name longer than the KPI card is cut with "…" (Desktop ignores text wrap on that value); the formula loses its indentation inside a table cell; the filter pane is hidden in `report.json` but Desktop's edit mode still shows it (not verified in reading view). See `docs/limitations.md` §13–14.

## [0.2.0] - 2026-12-21

Adds **published models as an input**. Still a proof of concept: read `docs/limitations.md`.

### Added
- **Published models as input**: `--workspace <name|GUID> --model <name|GUID>` (in `run_pipeline.py`, or `scripts/fetch_published.py` on its own) downloads the model definition
  from a Fabric / Power BI workspace with **read-only** requests and continues with the normal pipeline. Needs an Azure CLI session; `--tenant`, `--az` and `--ca-bundle` are optional.
- **Permission is probed, not assumed**: result `full` (formulas available), `no-formulas` (model visible, definition denied: the pipeline stops with an explanation) or `blocked`. Exit codes `0` / `4` / `2`.
- **Read-only guard in code** (`assert_read_only`): only `GET` on the workspace list, a workspace's model list and long-running-operation URLs, plus one `POST` to `getDefinition`; every other method, path, host or look-alike host is refused.
- Downloaded definition parts are validated: anything that would be written outside the output folder is refused.
- `docs/backlog.md`: pending work, including refining the per-field breakdown table.

### Changed
- `SECURITY.md` now states what is sent to the service, which calls are allowed and what the downloaded definition may contain (data-source server names).
- `S5` (Microsoft TMDL parser) is reported as **not run** when Power BI Desktop is not installed, instead of failing the run.

### Security
- The access token is held in memory only; tests check it is never written to disk, logged or put in an output file. TLS verification is never disabled.

### Verified
- End to end against a real published model (read-only): full pipeline, `PASS-WITH-PENDING`, 0 failures; formulas match the local PBIP of the same model in 178 of 180 measures.
- The PBIP generated from the published model **opens in Power BI Desktop** (confirmed by a person): the selector changes value and DAX formula, and the record-inspection page works.
- 17 new tests against a simulated service (CI needs no tenant).

### Known limitations
- A report that shows only names and values (composite model over the published one) is **not generated** by this pipeline; a manual proof of concept worked, but generating it from scratch is not implemented or verified.
- The `no-formulas` path (an account without access to the definition) has been tested only against the simulated service.
- Behind a TLS-inspecting corporate proxy `--ca-bundle` is required; TLS verification is never turned off.

## [0.1.0] - 2026-12-20

First public release: a proof of concept. Read `docs/limitations.md` before relying on it.

### Added
- Orchestrator instructions (`AGENTS.md`) and **five skills** in `.agents/skills/`: `model-inspector`, `measure-catalog`, `validation-model`, `validation-report`, `validation-tester`.
- Deterministic scripts for each skill (Python standard library + PowerShell) and `scripts/run_pipeline.py` to run the five stages in order.
- Generated output: an **independent PBIP** with a field-parameter metric selector, the value of the selected measure, its DAX formula, a breakdown by the fields that take part in its calculation, and a record-inspection page.
- Read-only DAX runner (`scripts/run_dax.ps1`): local servers only, `EVALUATE`/`DEFINE` only.
- Tester with an **evidence class per check** (`static`, `tmdl-parser`, `cli-validate`, `dax-source`, `dax-generated`, `not-run`); it never claims that a visual rendered or that Desktop opened a file.
- Synthetic demo model (`examples/synthetic-model/`), 22 unit/integration tests, and a pre-publication audit (`scripts/audit_publish.py`).

### Verified
- The generated PBIP opens in Power BI Desktop 2.161 and the selector changes value, name and formula (confirmed by a person on three models: one synthetic, two production models with and without DirectQuery).
- Generated TMDL is accepted by Microsoft's `TmdlSerializer`; read-only DAX checks pass on the generated models (see `docs/limitations.md` for scope and numbers).

### Known limitations
- Record inspection does **not** reproduce `CALCULATE` filters, inactive relationships, `TREATAS` or iterators (flagged `partial` / `manual` in the catalog).
- Without access to the data source only structure and formula are validated, not values.
- Not tested with Codex or Claude Code; only one corporate assistant was used to load the skills.
- Remote semantic models (live connection) and `model.bim` are not supported.

[Unreleased]: https://github.com/DavidPazos09/powerbi-validation-agent/compare/v0.4.0...HEAD
[0.4.0]: https://github.com/DavidPazos09/powerbi-validation-agent/compare/v0.3.3...v0.4.0
[0.3.3]: https://github.com/DavidPazos09/powerbi-validation-agent/compare/v0.3.2...v0.3.3
[0.3.2]: https://github.com/DavidPazos09/powerbi-validation-agent/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/DavidPazos09/powerbi-validation-agent/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/DavidPazos09/powerbi-validation-agent/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/DavidPazos09/powerbi-validation-agent/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/DavidPazos09/powerbi-validation-agent/releases/tag/v0.1.0

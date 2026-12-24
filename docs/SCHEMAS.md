# VagaXcore Public Schemas & Extension Points

This document defines the versioned schemas (`schema_version: 1`) and official Python extension hooks supported by **VagaXcore**.

## 1. Versioned Schemas

### `data/config.yml` (`schema_version: 1`)

- `schema_version` (`int`, default `1`): validated by `vagaxcore.core.schemas.normalize_config_schema`. Older configs without `schema_version` default cleanly to `1`; unsupported future integers raise a clear `ValueError`.
- `pack` (`str`, optional): domain pack name resolved from local `packs/<name>.yml` or installed `vagaxcore.packs` entry points.
- `profile` (`dict`): `id`, `display_name`, `language`, `target_levels` (`internship`, `junior`, `trainee`, `mid`, `senior`), optional `affirmative_groups`.
- `profile.selected_area` / `profile.selected_specialty` (optional strings): pack-owned search area and the specialty the person is most interested in. It expresses interest, never proficiency. Searches cover every specialty in the area. Matching the preferred specialty contributes 20 area points; other specialties in that area contribute 10. Jobs whose title shows the area remain eligible regardless of `min_score`. With no specialty preference, area matches contribute 20. Level, modality, contract, date and explicit title exclusions still apply. Existing configs without these fields keep their multi-track behavior.
- `target_roles` (`list[str]`): target titles scored in the Area/Track dimension.
- `search` (`dict`): `max_days`, `min_score`, `exclude_senior`, `exclude_management`, `exclude_internships`, `only_internships`, `enrich_details` (default `true`), `max_detail_fetch` (default `40`), `group_multicity` (default `true`), `location_priority`.
- `sources` (`dict`): per-source toggles and options.
- `server` (`dict`): `host`, `port`, `allow_lan`, `internal_only`, `allowed_hosts`, `require_key_on_lan`.

### `data/output/jobs.json` & `data/output/search_status.json` (`schema_version: 1`)

- `jobs.json` keeps a top-level JSON array of scored job records for backward compatibility, while `vagaxcore.core.schemas.extract_jobs_list()` reads both flat arrays and versioned envelopes (`{"schema_version": 1, "jobs": [...]}`).
- `search_status.json` includes `"schema_version": 1` alongside run counters (`collected`, `deduped`, `kept`, `recommended`, `dropped`, `source_health_alerts`).

### Domain packs (`packs/<name>.yml`)

- `areas` (optional list): each area defines a `key`, `label`, optional broad `queries` and `signals`, plus `specialties` with their own `key`, `label`, `tracks`, bilingual `queries` and optional `signals`. These describe search scope and ranking preferences, never candidate skills. The title decides whether a job belongs to the area. When the title is silent, the description needs two distinct area terms; the job then gets 5 area points and stays subject to `min_score`. Optional `other_roles` lists titles of other areas, which the description cannot override. CLI onboarding supports `--area` and `--specialty`; the web setup validates both against the selected pack.
  - `not_area` (optional list of an area): expressions with the same words but from another profession, such as `segurança do trabalho`. They never count as evidence of the area.
  - `needs_context` (optional mapping of an area): an ambiguous expression and the terms that must also appear in the posting for it to count, such as `"design engineer": [figma, ux]`.
  - `specialty_signals` (optional list of a specialty): terms that tell specialties of the area apart but never prove the area, such as `selenium` for test automation.
  - `generic_titles` (optional list of a specialty): titles that name only the area, such as `qa`. They count for that specialty when the title has nothing more specific, and the description can add another specialty.
  - Labels can change. A specialty `key` must not: it is saved in `config.yml` as `selected_specialty`.
- `synonyms` (`list[list[str]]`): interchangeable names of the **same** skill (`postgresql` / `postgres`). The first name is the one recorded when a resume is imported.
- `skill_families` (`dict[str, list[str]]`, optional): umbrella skill mapped to its specific tools (`siem: [wazuh, splunk]`). Knowing a tool covers its umbrella, never a sibling tool.
- `related_terms` (`list[list[str]]`, optional): terms of the same area. They only help decide whether a job is relevant and are never treated as evidence of a skill.
- `ambiguous_terms` (`dict[str, list[str]]`, optional): names that are also common words, mapped to hints (`make: [n8n, zapier]`). The name counts only when a hint appears in the same text.
- `ignored_phrases` (`list[str]`, optional): phrases that contain a skill name but never mean the skill (`go-live`, `goiânia/go`).
- `certifications` (`list[str]`, optional): recognized in resumes and postings. A certification in the profile counts as evidence; a missing one is never a gap.

## 2. Plugin Discovery (`importlib.metadata.entry_points`)

External Python packages can extend VagaXcore without forking core modules by declaring entry points in their `pyproject.toml`:

```toml
[project.entry-points."vagaxcore.sources"]
my_board = "my_pkg.sources.my_board"

[project.entry-points."vagaxcore.packs"]
engenharia-br = "my_pkg.packs:get_pack_path"

[project.entry-points."vagaxcore.pipeline_hooks"]
my_hooks = "my_pkg.hooks:get_hooks"

[project.entry-points."vagaxcore.web_extensions"]
my_tab = "my_pkg.web:get_extension"
```

### Entry-Point Contracts

- **`vagaxcore.sources`**: loads an object/module exposing `fetch(config) -> list[dict]`.
- **`vagaxcore.packs`**: loads a `Path` to a YAML pack file, a `dict`, or a zero-argument callable returning either.
- **`vagaxcore.pipeline_hooks`**: loads a dict (or callable returning a dict) with optional keys:
  - `post_dedup(jobs, config) -> list[dict]`
  - `post_filter(jobs, config, dropped) -> list[dict]`
  - `post_score(jobs, config) -> list[dict]`
  - You can also pass `hooks={...}` directly to `run_pipeline()` or register via `pipeline.register_pipeline_hook(stage, fn)`.
- **`vagaxcore.web_extensions`**: loads a dict (or callable returning a dict) with:
  - `blueprint`: Flask `Blueprint`
  - `url_prefix` (optional `str`)
  - `tab` (optional `{"id": str, "label": str, "href": "/my-route"}`)
  - You can also pass `extra_blueprints` and `extra_tabs` directly to `create_app()`.

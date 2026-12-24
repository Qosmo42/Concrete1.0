# Technical Notes on Job Sources

Public, sanitized summary of APIs, MCPs, verified pitfalls, and conceptual references used to guide VagaXcore's source adapters.

## Official APIs and MCPs by Source

| Source | Official / Public Path | Status in VagaXcore |
|---|---|---|
| Sólides | Candidate MCP `https://mcp.solides.com.br/ats/candidate` (no login, [page](https://solides.com.br/lp/mcp-solides-vagas/)) | **Active** (`sources/solides.py`). Returns modality, contract, PcD flag, salary, and publication date. |
| Gupy | Portal job-search API (`https://portal.gupy.io/api/job-search/jobs`) + candidate MCP `https://candidates.mcp.api.gupy.io/mcp` (observed without public announcement) | **Active** (`sources/gupy.py`). API returns modality, `publishedDate`, `updatedAt`, `applicationDeadline`, and `type` (enabling `vacancy_type_internship` sweeps). |
| Indeed | Official MCP is beta and tied to account-level connector ([docs](https://docs.indeed.com/mcp)) | Not used directly; VagaXcore uses optional `python-jobspy` (`sources/indeed.py`) and captures native work-model attribute tags. |
| LinkedIn | Official Job Postings API is for publishing, not candidate search ([schema](https://learn.microsoft.com/en-gb/linkedin/talent/job-postings/api/job-posting-api-schema)) | **Active (guest only)** (`sources/linkedin_public.py`). Zero login, zero `li_at` cookies. Posts published without an explicit work model often default to On-site upstream. |
| Glassdoor | Public API closed to new consumers since 2021 ([note](https://jobspipe.dev/blog/does-glassdoor-have-an-api)) | Optional `python-jobspy` (`sources/glassdoor.py`). |
| Catho | No open candidate search API | **Active** (`sources/catho.py`) using verified `work_model` passes and JSON-LD `JobPosting` detail extraction. |
| Quickin | Public sitemap + Nuxt payload + JSON-LD | **Active** (`sources/quickin.py`), incremental by `<lastmod>`. |
| ProgramaThor | Public server-rendered HTML listing | **Active** (`sources/programathor.py`), HTTP first with optional Playwright fallback. |
| Trampos.co | Public HTML (`<noscript>` fallback) / JS cards | **Active** (`sources/trampos.py`), optional Playwright fallback. |
| MeuHome | Public HTML filtered by `?area=` | **Active** (`sources/meuhome.py`), configurable area (`Tecnologia` in `packs/tech-br.yml`). |
| Adzuna (future) | Free API key; Brazil endpoint available ([terms](https://developer.adzuna.com/docs/terms_of_service)) | Planned optional BYOK adapter; modality coverage must be measured before enabling. |
| Jooble (future) | Key-based API (`br.jooble.org/api/about`) | **Not verified**: registration page requested browser verification. |

## Verified Pitfalls (Do Not Repeat)

- **LinkedIn guest `f_WT` filter is ignored**: unauthenticated requests return the same results regardless of `f_WT`. Do not use it to infer remote/on-site status.
- **Reading an entire employer page pollutes modality**: nav menus and "similar jobs" cards contain words like "Home office" or "Hybrid". Only trust structured ATS fields, JSON-LD `JobPosting`, or the header immediately following the job title.
- **JobSpy `is_remote` is not reliable employer evidence**: rely on Indeed's native work-model attribute tags or explicit text evidence (`sources/modality.py`).
- **Auto-apply and cookie scrapers (`li_at`) risk account bans**: intentionally excluded from VagaXcore.

## Roadmap Ideas

1. Strip hidden text and embedded prompt-injection strings before scoring or optional LLM review (`posting_guard` concept).
2. Group multi-city identical postings into a single card displaying all cities.
3. Optional BYOK Adzuna Brazil adapter once coverage is validated.

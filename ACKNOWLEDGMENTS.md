# Acknowledgments & Attribution

VagaXcore follows strict open-source license hygiene. **Zero code has been copied from unlicensed repositories.**

## 1. Direct Dependencies & Official APIs / MCPs

- **[speedyapply/JobSpy](https://github.com/speedyapply/JobSpy)** (MIT License): optional extra (`python-jobspy`) powering Indeed BR and Glassdoor search.
- **Sólides Candidate MCP** (`https://mcp.solides.com.br/ats/candidate`, [docs](https://solides.com.br/lp/mcp-solides-vagas/)): official read-only public MCP endpoint for candidate vacancy discovery.
- **Gupy Portal Job-Search API** (`https://portal.gupy.io/api/job-search/jobs`): public portal search endpoint returning structured modality, publication dates, deadlines, and job types.
- **Python Ecosystem**: Flask, Jinja2, PyYAML, Requests, BeautifulSoup4, `filelock`, `pypdf`, `python-dotenv`, `tzdata`, and optional Playwright.

## 2. Direct Conceptual Inspirations (Reimplemented from Scratch)

- **[ai-job-search-dev/ai-job-search](https://github.com/ai-job-search-dev/ai-job-search)** (MIT License): missing apply-button "likely closed" heuristic, explicit `null`/empty handling for unknown fields, per-source health monitoring, and roadmap idea for hidden-text / prompt-injection sanitization.
- **[alpharomercoma/ts-jobspy](https://github.com/alpharomercoma/ts-jobspy)**: explicit per-source health statuses (`ok` / `partial` / `error`) and HTTP 429/403 rate-limit counters.
- **[d-alleyne/ashby-job-scraper](https://github.com/d-alleyne/ashby-job-scraper)**: combining structured page fields with schema.org JSON-LD `JobPosting` (`datePosted`, `validThrough`, `identifier`).
- **[DouglasFantoni/gupy-job-scrapper](https://github.com/DouglasFantoni/gupy-job-scrapper)**: separating `publishedDate`, `updatedAt`, and `applicationDeadline`, plus persisting `requisition_id`.
- **[Gsync/jobsync](https://github.com/Gsync/jobsync)**: empirical funnel calibration joining application-time recency/confidence evidence with outcomes.

## 3. Indirect Architectural Reference

- **[srbhr/Resume-Matcher](https://github.com/srbhr/Resume-Matcher)**: architectural principle of keeping deterministic ATS-aware triage strictly separate from optional LLM analysis.

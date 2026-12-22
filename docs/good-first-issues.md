# Good First Issues (Ready to Paste on GitHub)

Copy any of the issues below into GitHub Issues and apply the label `good first issue`.

---

## 1. Add default rules for Windows PowerShell destructive commands
**Label:** `good first issue`, `rules`
**Description:** Add YAML rules to `rules/default.yaml` covering `Remove-Item -Recurse -Force` on root/home/drive paths, `Format-Volume`, `Clear-RecycleBin`, and `Invoke-Expression (iwr ...)`. Include at least 5 dangerous and 5 safe test cases per rule in `tests/test_checker.py`.

## 2. Add optional rule packs for Docker and Kubernetes
**Label:** `good first issue`, `rules`, `enhancement`
**Description:** Create `rules/packs/docker.yaml` and `rules/packs/kubernetes.yaml` (for example, `docker system prune -a`, `docker rm -f`, `kubectl delete namespace`, `kubectl delete --all`). Document how to load a pack with `--rules` in `docs/writing-rules.md`.

## 3. Add optional Slack / Discord webhook notification on blocked commands
**Label:** `good first issue`, `enhancement`
**Description:** Add an opt-in `--notify-url` flag (or `AGENTGUARD_WEBHOOK_URL` env var) that posts a short JSON alert when a command is blocked. Keep it disabled by default and make sure webhook failures never crash or unblock the guard.

## 4. Add CSV export command (`agentguard export --format csv`)
**Label:** `good first issue`, `cli`
**Description:** Extend `agentguard export` in `agentguard/cli.py` and `AuditLogger` in `agentguard/logger.py` to export audit logs to CSV alongside JSON Lines, with a unit test in `tests/test_logger.py`.

## 5. Polish dark and light theme contrast and keyboard navigation in the dashboard
**Label:** `good first issue`, `dashboard`, `design`
**Description:** Audit `agentguard/dashboard/static/index.html` for WCAG contrast in both dark and light themes, add `ArrowUp`/`ArrowDown` navigation between timeline cards, and add `Escape` to clear/blur the search box.

## 6. Translate README to Nepali
**Label:** `good first issue`, `docs`, `i18n`
**Description:** Add `docs/i18n/README.ne.md` translating the main README into Nepali, keeping all CLI commands and code blocks intact, and link it from the top of `README.md`.

## 7. Translate README to Hindi
**Label:** `good first issue`, `docs`, `i18n`
**Description:** Add `docs/i18n/README.hi.md` translating the main README into Hindi, keeping all CLI commands and code blocks intact, and link it from the top of `README.md`.

## 8. Add `agentguard doctor` health-check command
**Label:** `good first issue`, `cli`
**Description:** Add a small `agentguard doctor` command that verifies the active YAML rules file parses cleanly, checks that the SQLite audit database is writable, and prints how many entries have been logged.

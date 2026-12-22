# Contributing

Start with a reproducible synthetic DOCX and an explicit expected result. Please do not submit private documents, customer names, institution templates, local logs, profile paths, model credentials or proprietary binaries.

Use `uv sync --locked --extra agent`, `uv run ruff format`, `uv run ruff check` and `uv build`. Run the README example on a fresh directory. For layout changes, include both a valid document that must stay valid and a counterexample. Note Word version, page size, installed fonts and physical page numbers. Keep the CLI, desktop and MCP tools thin. Changes to shared behavior belong in the Python API.

Use the repository security reporting flow or contact the maintainer privately for vulnerabilities. Do not post sensitive material in public issues.

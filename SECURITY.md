# Security policy

## What this repository contains

This repository holds presentation material only: Markdown pages, diagrams, logos and screenshots. It contains no application source code, no configuration, no credentials and no deployment details for any of the projects it describes. The projects themselves live in private repositories.

## Reporting a problem

If you find anything here that looks sensitive, such as a secret, a private address, personal data or a screenshot that shows real customer information, please report it privately:

- Email: dahirbahdon@gmail.com, with the subject "Showcase security report"
- Or use GitHub's private vulnerability reporting on this repository, if it is enabled

Please do not open a public issue for a security report. Reports are answered as soon as possible, and confirmed problems are removed promptly. Because removing a file from the latest version does not remove it from Git history, confirmed leaks are also rotated or invalidated at the source.

## How changes are checked before they are published

Every change goes through a pull request and must pass the automated public-safety checks in `.github/workflows/public-safety.yml` (secret scanning, a forbidden-content scan and a link check) and a human review before it is merged. See [docs/AUTOMATION.md](docs/AUTOMATION.md).

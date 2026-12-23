# promptfmt

[![npm version](https://img.shields.io/npm/v/@farryq/promptfmt)](https://www.npmjs.com/package/@farryq/promptfmt)
[![CI](https://github.com/farryq/promptfmt/actions/workflows/ci.yml/badge.svg)](https://github.com/farryq/promptfmt/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Zero-dependency LLM prompt formatter & XML-tag linter. Normalize CRLF line endings, trailing whitespace, and excessive blank lines while catching unclosed or mismatched `<rules>`, `<context>`, and `<examples>` tags (safely ignoring fenced code blocks and inline code).

## Install

```bash
npx @farryq/promptfmt --demo
# or globally
npm install -g @farryq/promptfmt
```

## Usage

```bash
# Check prompts in CI
promptfmt prompts/*.md --check

# Format prompts in place
promptfmt prompts/*.md --write

# JSON output for tooling
promptfmt --demo --json
```

## GitHub Action

```yaml
- uses: farryq/promptfmt@v0.2.0
  with:
    files: "prompts/system.md prompts/review.md"
    write: "false"
```

## Related Tools

- [`@farryq/promptlint`](https://github.com/farryq/promptlint) — LLM prompt & template static analyzer
- [`@farryq/promptmerge`](https://github.com/farryq/promptmerge) — Prompt include/partial assembler
- [`@farryq/promptpack`](https://github.com/farryq/promptpack) — Prompt bundle compiler & SHA-256 checksum locker
- [`@farryq/ctxbudget`](https://github.com/farryq/ctxbudget) — AI context-file token budget gate

## License

MIT © farryq

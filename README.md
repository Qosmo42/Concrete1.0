# @farryq/toolschema

[![npm version](https://img.shields.io/npm/v/@farryq/toolschema.svg)](https://www.npmjs.com/package/@farryq/toolschema)
[![CI](https://github.com/farryq/toolschema/actions/workflows/ci.yml/badge.svg)](https://github.com/farryq/toolschema/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Zero-dependency **MCP / OpenAI / Anthropic tool JSON Schema linter** for CI/CD. Checks strict-mode readiness (`additionalProperties: false`), invalid tool names, missing descriptions, untyped params, missing array `items`, unknown `required` keys & SARIF 2.1.0.

## Quick Start

```bash
npx @farryq/toolschema --demo --strict
npx @farryq/toolschema tools.json --strict --ci --format markdown
npx @farryq/toolschema tools.json --strict --format sarif --out toolschema.sarif
```

## GitHub Actions

```yaml
- uses: farryq/toolschema@v0.2.0
  with:
    file: snapshots/tools.json
    strict: "true"
    fail-on-error: "true"
    sarif-file: toolschema.sarif
```

## Related Tools

- [`@farryq/mcpdiff`](https://github.com/farryq/mcpdiff) — MCP tools/list snapshot diff & rug-pull detector
- [`@farryq/toolbudget`](https://github.com/farryq/toolbudget) — MCP tool-count & schema token budget gate
- [`@farryq/toolmock`](https://github.com/farryq/toolmock) — Local mock MCP stdio server runner

## License

MIT © farryq

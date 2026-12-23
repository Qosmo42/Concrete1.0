# CodeAtlas positioning and evaluation plan

The first target user is a TypeScript developer changing behavior across several files in a React app. The goal is to find the implementation, its consumers and relevant tests in one query, with line references a developer can verify. The CLI is the primary interface. MCP gives coding agents access to the same index.

## Related tools

| Tool | Existing capability | Design implication |
| --- | --- | --- |
| [Repomix](https://repomix.com/guide/installation) | Quick startup with npx and [structural compression](https://repomix.com/guide/code-compress) | Let developers try the CLI without modifying tracked files |
| [Aider](https://aider.chat/docs/repomap.html) | Ranks a dependency graph within a token budget | Prioritize files related to the current task and edits |
| [GitNexus](https://github.com/nxpatterns/gitnexus) | CLI, MCP, call graphs, impact analysis and Git changes | A graph and an impact command alone offer little differentiation |
| [jCodeMunch](https://github.com/jgravelle/jcodemunch-mcp/blob/main/USER_GUIDE.md) | File outlines, individual symbols and savings reports | Count repeated reads and agent calls |
| [CodeAtlas by showdar2112](https://www.npmjs.com/package/@showdar2112/code-atlas) | Local search and graph navigation via CLI and MCP without a required model | Review naming before npm distribution |
| [codeatlas by lermanori](https://github.com/lermanori/codeatlas) | Documentation generation for AI tools | Already uses the [unscoped npm name](https://www.npmjs.com/package/codeatlas) |

This comparison draws on published documentation. We have not benchmarked these tools against each other.

## Distribution options

1. Offer a one-off trial through npx or yarn dlx once the CLI is published. Leave tracked files unchanged by default.
2. For teams, pin a [development dependency](https://docs.npmjs.com/specifying-dependencies-and-devdependencies-in-a-package-json-file/) at the repository root and commit the lockfile. Use the local binary in CI. [Yarn dlx](https://yarnpkg.com/cli/dlx) works best for temporary runs.
3. Allow global installation for personal use. Keep agent registration and AGENTS.md changes separate from indexing.
4. Keep JS/TS analysis, search, mapping and context selection in the base package. Consider separate packages for local inference and MCP. Download weights on explicit request, share them across projects and isolate project indexes.

## Before publishing to npm

- Version 0.2.0 uses the proposed `@internet-kid` scope and keeps the `codeatlas` executable. Confirm scope ownership before publishing.
- The CLI tarball installed with npm used about 45 MiB including dependencies on the development Mac. The earlier 456 MiB development checkout included build tools and both ONNX runtimes, so the two sizes measure different setups.
- The embeddings package provides `codeatlas models`. The isolated package test covers npm. Yarn installation remains to be verified.
- Node.js 24+ is currently required. Evaluate running the CLI with a separate supported runtime for teams on older versions.

## Proposed experiment

Add a `brief` command that accepts a task description, an optional Git diff and a token budget. Start with symbol lookup for exact names and keyword search for descriptions. Consider local vector retrieval when matches are weak. Return source ranges, the main implementation, related signatures and tests. Distinguish verified symbol uses from file imports. Indicate whether the output includes the entire symbol or file.

Try these changes on isolated Infra/ui copies.

- Adjust notification pagination and tab switching. Check limit resets and stale responses.
- Update email validation and user picker feedback. Cover whitespace and duplicate addresses.
- Change WebSocket subscriptions when switching channels. Check reconnection and listener cleanup.

Compare ordinary search, CLI with short instructions and MCP. Keep snapshots, models and acceptance criteria identical. Rotate the order, repeat trials and record failed calls and their cost. Track input, cache hits, output, latency, tool calls and repeated reads. A proposed target is a 15% reduction in median uncached input plus output with no drop in task success.

The [previous study](CODEX-BENCHMARK.md) yielded two valid pairs. Overall volume fell by 8.2% while uncached input plus output rose by 7.1%. A direct CLI versus MCP editing trial remains open.

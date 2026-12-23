[![CodeAtlas — local code search for coding agents](https://codeatlas.internetkid.me/social.png)](https://codeatlas.internetkid.me/)

# CodeAtlas

[![npm](https://img.shields.io/npm/v/@internet-kid/codeatlas)](https://www.npmjs.com/package/@internet-kid/codeatlas)
[![Downloads per month](https://img.shields.io/npm/dm/@internet-kid/codeatlas)](https://www.npmjs.com/package/@internet-kid/codeatlas)
[![CI](https://github.com/internet-kid/CodeAtlas/actions/workflows/ci.yml/badge.svg)](https://github.com/internet-kid/CodeAtlas/actions/workflows/ci.yml)
![Node.js 24+](https://img.shields.io/badge/node-%3E%3D24-34764c)
[![License MITNC-1.0](https://img.shields.io/badge/license-MITNC--1.0-d9581d)](LICENSE)

Find the files behind a JavaScript or TypeScript change. Describe a task and CodeAtlas follows imports and references to return ranked snippets with file paths and line numbers. Set a token budget to limit how much code your agent reads.

[Documentation](https://codeatlas.internetkid.me/docs/) · [Playground](https://codeatlas.internetkid.me/#commands) · [Benchmarks](https://codeatlas.internetkid.me/benchmarks/) · [Changelog](https://codeatlas.internetkid.me/changelog/)

**New in 0.5.1** — Windows users now get cross-file references when TypeScript returns paths with forward slashes. The npm archive includes the [MITNC-1.0 license](https://codeatlas.internetkid.me/license/).

## Quick start

From your project root with Node.js 24 or later, install the CLI and describe a change in your own words.

```sh
npm install -D @internet-kid/codeatlas
npx codeatlas edit "Fix session token refresh" --tokens 600
```

`edit` prints context and leaves your source files unchanged. The first run builds a local index. Add `.codeatlas/` to `.gitignore`.

[![Recorded CLI output for the session refresh task, showing the relevant lines in the sample app](https://codeatlas.internetkid.me/demo.gif)](https://github.com/internet-kid/CodeAtlas/tree/v0.5.1/website/example)

## Connect your agent

```sh
npx codeatlas setup --dry-run
npx codeatlas setup
```

Review the managed instructions and open a fresh session. Ask for a change that spans files and check the tool history for `codeatlas edit`. The agent chooses when to run it.

| Agent | Project instructions | Explicit selection |
| --- | --- | --- |
| [Codex](https://codeatlas.internetkid.me/integrations/codex/) | `AGENTS.md` or existing nonempty `AGENTS.override.md` | `--agents codex` |
| [Claude Code](https://codeatlas.internetkid.me/integrations/claude-code/) | `CLAUDE.md` | `--agents claude` |
| [Cursor](https://codeatlas.internetkid.me/integrations/cursor/) | `.cursor/rules/codeatlas.mdc` | `--agents cursor` |

Use `npx codeatlas setup --remove` to remove the managed instructions. [Setup options](https://codeatlas.internetkid.me/integrations/)

## Explore a codebase

```sh
npx codeatlas map
npx codeatlas edit "validate cart quantity" --pick 2
npx codeatlas impact src/hooks/useAuth.ts
```

[CLI reference](https://codeatlas.internetkid.me/docs/cli/) · [Search](https://codeatlas.internetkid.me/docs/search/) · [Configuration](https://codeatlas.internetkid.me/docs/configuration/) · [Node API](https://codeatlas.internetkid.me/docs/api/)

## Benchmarks

We froze 0.5.0 and ran four consecutive changes on each of Memos and Outline in Codex CLI. Totals cover one session per tool per project.

| Tool | Input + output | Minus cached input | Session time | Behavior checks |
| --- | ---: | ---: | ---: | ---: |
| CodeAtlas | 372,037 | 29,138 | 105.45 s | 8/8 |
| CodeGraph | 419,430 | 33,823 | 121.07 s | 8/8 |

Results depend on tasks, model and cache. GitNexus returned no matches on all eight queries in this configuration, so we excluded it from this table. [Methods and raw results](https://codeatlas.internetkid.me/benchmarks/) · [GitNexus diagnostics](https://codeatlas.internetkid.me/comparisons/codeatlas-vs-gitnexus/)

<a id="packages-in-050"></a>

## Packages in 0.5.1

Only `@internet-kid/codeatlas` is published to npm. Both optional extensions build from this repository. [Build instructions](https://codeatlas.internetkid.me/docs/extensions/)

### Codex and MCP

Project setup works with the CLI alone. The optional [MCP server](packages/mcp) exposes read tools over stdio.

### Local embeddings

The optional [embeddings workspace](packages/embeddings) adds local semantic ranking. The default CLI requires no model download.

## FAQ

**Does code leave my computer?** Indexing and default search run locally. Your coding agent may send snippets to its provider. [Privacy and storage](https://codeatlas.internetkid.me/docs/privacy/)

**Can I use Claude Code?** Section 2(c) allows independent users to choose their tools for their own non-Anthropic purposes. This grants Anthropic no rights to retain or train on CodeAtlas. See the [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE) for the full conditions.

[Contributing](CONTRIBUTING.md) · [Report a vulnerability privately](SECURITY.md) · [License](LICENSE)

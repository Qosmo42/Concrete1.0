# SupaLang

SupaLang — a compiler pipeline where **plain text specs are turned into runnable binaries**.

The workflow is:

```
plain text (spec)  →  LLM codegen →  GAS assembly  →  binary (arm64 Linux)
```

A user writes a textual description of what the program should do (e.g. "print Hello, SupaLang!"), the pipeline uses an LLM (via any OpenAI‑compatible endpoint) to emit AArch64 GAS assembly, a guard model validates the output, the assembly is assembled/linked with GAS+`ld`, and the resulting binary is executed to produce the program's output.

## Status: v0.1‑beta (scaffold)

Currently the CLI is a working skeleton:

- Reads a spec file (plain text).
- Passes the spec through a **stub** codegen (returns a minimal GAS hello‑world sample).
- Runs a **stub guard** (rejects obvious forbidden patterns).
- Attempts to build the binary with `as` + `ld`.
- Runs the binary with a 10s timeout and prints its stdout/exit code.

The real LLM, guard model, provider configuration, and sandboxing (Docker micro‑containers) are planned but not yet wired up.

## CLI usage

```bash
node src/index.js <spec.txt> [--output <prefix>]
```

- `<spec.txt>` — input file containing the plain‑text spec.
- `--output <prefix>` — optional output prefix for the built binary (default: `/tmp/supalang_<timestamp>`).

Example:

```bash
node src/index.js spec.txt --output supa
```

## Requirements

- Node.js ≥ 18
- GNU binutils (`as`, `ld`) — to assemble/link GAS code. Install with your package manager (e.g. `apt-get install binutils`).
- No Docker needed for the scaffold (the plan calls for Docker micro‑containers for the build/run stages, but that is not required yet).

## Repository layout

```
src/
  index.js      — CLI entry, pipeline driver
  lexer.js      — basic lexer for simple arithmetic/string language
  parser.js     — basic parser for that language
spec.txt        — example spec for testing
package.json    — npm config, bin entry, scripts
README.md       — this file
```

## Planned next steps

1. Real LLM codegen via any OpenAI‑compatible endpoint (multi‑provider).
2. Real guard model (validate emitted assembly; retry loop on failure).
3. Sandboxed build/run stages (Docker micro‑containers or OS‑level sandboxing: rate limits, time limits).
4. Language design: turn the plain‑text spec into a proper mini‑language parser (lexer/parser upgrades).

See `docs/architecture.md` for the full design.

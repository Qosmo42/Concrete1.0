# SupaLang Architecture

## Goal

Turn plain‑text specs into runnable binaries:

```
plain text (spec)  →  LLM codegen →  GAS assembly  →  binary (arm64 Linux)
```

## Pipeline stages

1. **Frontend** — read the input file, normalize whitespace, and prepare a single spec string.
2. **Codegen (LLM)** — call an OpenAI‑compatible endpoint (any provider with an OpenAI‑compatible URL) and ask the model to emit AArch64 GAS assembly that implements the spec.
3. **Guard** — run a separate model (same or different provider) that validates the emitted assembly. It must reject forbidden patterns (network syscalls, file escapes, dangerous instructions). On failure the spec is sent back to codegen with the reason, up to a configurable max‑retries.
4. **Build** — write the assembly to a temp `.s` file and invoke `as -o out.o file.s` then `ld -o bin out.o`. This step is intended to run in a **Docker micro‑container** (or an OS‑level sandbox) with resource limits.
5. **Run** — execute the binary with a wall‑clock timeout, capture stdout/exit code, and return the result to the CLI user.

## Guardrails

- **Rate limits** — configurable per-provider call limits (e.g. max N calls per minute).
- **Time limits** — per‑LLM‑call timeout (default 60 s) and per‑stage timeout (default 120 s).
- **Max retries** — for codegen/guard loop, default 3.
- **Forbidden pattern list** — the guard model is instructed to reject anything containing network syscalls, file operations outside a sandbox, or obviously unsafe instructions.

## CLI

Entry point: `src/index.js` (also exposed as `supalang` via `package.json` bin). Usage:

```
supalang <spec.txt> [--output <prefix>] [--provider <name>] [--timeout <ms>] [--max-retries <n>]
```

Currently only the spec reading and output options are implemented; provider/timeout/max‑retries flags are planned.

## Machine

- Target: aarch64 (arm64) Linux.
- GAS syntax, linked with GNU `ld`.

## Environment notes

- Node.js ≥ 18 required.
- `as` / `ld` (GNU binutils) required for the build step.
- Docker is preferred for stage isolation but not required for the current scaffold.

See the root `README.md` for usage and status.

# Contributing to SkimpCode Open-Core

Thank you for helping build **SkimpCode**!

This repository houses two clear layers:

1. **Open-Core Packages, Specs, Extension SDK & Benchmarks (`packages/`, `extensions/`, `benchmarks/`, `tests/`)** — Open source under **Apache-2.0** ([LICENSE-APACHE](LICENSE-APACHE)). Pull requests are welcome!
2. **SkimpCode for Mac Releases & Issue Tracker** — Free to use for personal and commercial work ([LICENSE.md](LICENSE.md)); its desktop runtime source is private. Bug reports and feature requests here go straight to the release queue.

---

## Submit a Pull Request in 5 Minutes (Zero Dependencies)

Everything in this repository runs out of the box on **Node.js >= 20** with **zero `npm install` step**:

```bash
git clone https://github.com/gentianmevlani/skimpcode.git
cd skimpcode
npm test
npm run verify
```

### Great Ways to Contribute

- **Themes (`extensions/themes/<slug>.json`):** Copy [extensions/themes/tokyo-midnight.json](extensions/themes/tokyo-midnight.json) and craft an 8-token dark or light palette. `node extensions/validate.mjs` checks WCAG AA contrast (`>= 4.5:1`) automatically.
- **Agent Skills (`extensions/skills/<slug>/SKILL.md`):** Copy [extensions/skills/clean-pr-review/SKILL.md](extensions/skills/clean-pr-review/SKILL.md) to share a reusable coding workflow for Claude Code, Codex, Antigravity, Skimmer, and local models.
- **Banzai 4-Agent Playbooks (`extensions/banzai-playbooks/<slug>.json`):** Copy [extensions/banzai-playbooks/morning-triage.json](extensions/banzai-playbooks/morning-triage.json) to coordinate 1 to 4 app-fenced desktop agents with safety confirmation gates.
- **Owned Intelligence Tooling (`packages/owned-intelligence/`):** Improve the `.isl` / `.islx` offline Ed25519 + SHA-256 + WebAssembly verifier, add test vectors, or build language bindings against [packages/owned-intelligence/SPEC.md](packages/owned-intelligence/SPEC.md).

### Pull Request Checklist

- Keep runtime code dependency-free on Node.js `>= 20`.
- Run `npm test` and `npm run verify` locally before opening your PR.
- Leave out API keys, email addresses, machine-specific file paths, and private code.
- Contributions to `packages/`, `extensions/`, `benchmarks/`, and `tests/` are submitted under [Apache-2.0](LICENSE-APACHE).

---

## Reporting Bugs & Requesting Features

- **Bugs:** Say what you did, what you expected, and what happened. Include your SkimpCode version, macOS version, and which provider or local model you used.
- **Features:** Describe the workflow problem first, then the capability that would solve it.
- **Security:** Do **not** open a public issue for security vulnerabilities—follow [SECURITY.md](SECURITY.md).

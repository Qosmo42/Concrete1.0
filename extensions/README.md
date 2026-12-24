# SkimpCode Community Extension SDK

**License:** Apache-2.0 ([LICENSE-APACHE](../LICENSE-APACHE))  
**Schemas:** [src/schema.ts](src/schema.ts) · **Validator:** [validate.mjs](validate.mjs)

Contribute a **Theme**, **Agent Skill**, or **Banzai 4-Agent Playbook** in 5 minutes with zero npm dependencies.

## Categories

1. **Themes (`extensions/themes/<slug>.json`)**  
   8-token dark or light palettes (`canvas`, `rail`, `chrome`, `border`, `text`, `muted`, `dim`, `accent`) checked automatically for WCAG AA text contrast (`>= 4.5:1`).  
   Starter: [themes/tokyo-midnight.json](themes/tokyo-midnight.json)

2. **Skills (`extensions/skills/<slug>/SKILL.md`)**  
   Portable workflows for Claude Code, Codex, Antigravity, Skimmer, and local models with structured frontmatter and explicit `## When to Use`, `## Workflow`, and `## Guardrails` sections.  
   Starter: [skills/clean-pr-review/SKILL.md](skills/clean-pr-review/SKILL.md)

3. **Banzai Playbooks (`extensions/banzai-playbooks/<slug>.json`)**  
   Coordinated 1-to-4 agent macOS workflows where every agent is fenced to a single desktop application, bounded by `maxSteps <= 40`, and gated by `confirmBefore` safety checks.  
   Starter: [banzai-playbooks/morning-triage.json](banzai-playbooks/morning-triage.json)

## Validate Locally Before Opening a PR

```bash
node extensions/validate.mjs
```

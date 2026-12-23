# Workspace Rules & Engineering Standards (`AGENTS.md`)

All AI coding agents and human contributors working in this repository **must** follow these rules.

## 1. Team & Folder Ownership Boundaries

| Folder | Purpose | Ownership |
| --- | --- | --- |
| `/backend` | Express + TypeScript + Prisma + Socket.io API | **Habibur Rahman** (Faiyaz, Jabir, Rishi must **NOT** modify `/backend`) |
| `/frontend` | Next.js App Router + Tailwind + shadcn/ui web app | **Habibur** (Auth & shell), **Faiyaz** (Catalog & PDP), **Jabir** (Cart, Checkout, Orders), **Rishi** (Dashboard & Messaging) |
| `/ai` | Decoupled AI Smart Product Advisor & Comparator service (Phase 4) | **Habibur Rahman** + Team |
| `/docs` | Architecture, team plan, handoffs, prompts, Git workflow, prompt log | All team members (append-only for `PROMPTS_LOG.md`) |

- **Strict Boundary Rule for Phases 2 & 3:** Frontend contributors (**Faiyaz**, **Jabir**, **Rishi**) must only edit files inside `/frontend` (and append to `/docs/PROMPTS_LOG.md`). Never modify `/backend` schema, routes, or controllers without coordinating with Habibur Rahman.

## 2. REST API Envelope Standard

Every `/backend` HTTP response **must** use the canonical JSON envelope:

```json
{
  "success": true,
  "data": {},
  "message": "Human-readable status message",
  "error": null
}
```

On errors (`4xx` / `5xx`):

```json
{
  "success": false,
  "data": null,
  "message": "Validation failed",
  "error": {
    "code": "VALIDATION_ERROR",
    "details": []
  }
}
```

## 3. Environment & Secrets Hygiene

- Never commit `.env` or real secrets/API keys to Git.
- Every service (`/backend`, `/frontend`, `/ai`) must maintain an up-to-date `.env.example` documenting all required environment variables with safe placeholder values.

## 4. Build & Verification Gate

- Before committing or opening a PR, you **must** run and pass `npm run build` in every package you modified (`/backend` and/or `/frontend`).
- Never suppress TypeScript errors with `@ts-ignore` or `any` unless strictly justified.

## 5. Mandatory Prompt Logging (`/docs/PROMPTS_LOG.md`)

- At the end of **every** setup, planning, or coding prompt session, append a new entry to `/docs/PROMPTS_LOG.md`.
- `/docs/PROMPTS_LOG.md` is strictly **append-only** — never delete, overwrite, or rewrite prior teammates' entries.
- Each entry must include: Date/Time, Team Member, Phase & Module, Prompt Summary, Files Changed, and Verification Status.

## 6. Git & Author Attribution Rules

- **No direct pushes to `main`.** All work must happen on a feature branch named `feat/<member>-<module>` (e.g., `feat/faiyaz-catalog`, `feat/jabir-cart-checkout`, `feat/rishi-dashboard-chat`).
- **PR Reviews Required:** Open a Pull Request into `main` and get at least one teammate review before merging.
- **Verified Author Identity:** Before committing or pushing, every team member **must** verify their local Git identity matches their GitHub account so every member's commits appear in GitHub Insights:
  ```bash
  git config user.name "Your GitHub Name"
  git config user.email "your-github-email@example.com"
  ```
- See `/docs/GIT_WORKFLOW.md` for full step-by-step Git commands.

## 7. Mandatory UI/UX Skill & Visual Rules (Hard Constraints)

Every frontend route and component **must** follow `/docs/DESIGN_SYSTEM.md` and these hard constraints:

- **Skill:** Use the installed `ui-ux-pro-max` skill (`nextlevelbuilder/ui-ux-pro-max-skill`) for layout hierarchy, accessibility, and Next.js + Tailwind + shadcn/ui stack guidance. Consult `/docs/DESIGN_SYSTEM.md` (Master + page override rules) before styling any route.
- **Color Ban:** **NO** blue, **NO** purple/violet/indigo, **NO** cyan/magenta neon, and **NO** AI-style gradient meshes or glow blobs.
- **Theme Polarity:** Primary light mode uses crisp white/off-white surfaces (`#FFFFFF`, `#F7F6F3`) with sharp hairline borders (`#E5E2DC`) and near-black ink (`#141413`). Dark theme uses true charcoal/obsidian (`#0E0F10`, `#17191B`) with warm stone text (`#F2F0EC`).
- **Accent Palette:** Editorial/industrial restraint — muted terracotta/rust (`#B4532A` / `#C8643A`) for primary CTAs, deep forest slate (`#1F4E46`) for verified/stock badges, and muted amber (`#A16207`) for warnings.
- **Icon Anti-Slop Rule:** **NO** sparkle stars, glowing magic wands, pulsing orbs, chat-bot brains, or generic AI badges. Use crisp geometric/editorial UI icons (e.g., `ArrowUpRight`, `SlidersHorizontal`, `PackageCheck`, `Scale`) and plain labels like `Advisor` or `Compare`.
- **Performance Budget:** Target `< 2s` perceived load via Server Components by default, `next/font` self-hosted typography, `next/image` sizing, route-level skeletons, pagination, and zero heavy animation libraries.

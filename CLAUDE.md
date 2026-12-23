# CLAUDE.md

Guidance for Claude when working in this repository.

## What this is

Jakob Huuse's portfolio site, served at https://huuse.dev. Its main job is to go on a CV and be
sent to recruiters; friends playing the games is secondary. A recruiter who clicks the link should
understand who Jakob is and what he has built within a minute, and reach the CV from any page.

It's a skeleton: projects are added over time as self-contained folders. Adding a project must
never require editing code outside that project's folder.

## Rules

- **Never add or install a dependency without asking first.** This covers `brew`, `pnpm add`,
  `pnpm dlx`/`npx` on the developer's machine, and setup commands that pull packages in. Say what
  it adds and why, and wait for a yes. Current packages: `astro`, `@astrojs/mdx`, and
  `@types/node` (dev). Prefer plain JavaScript and browser features where they're enough.
- **pnpm, not npm.** Node ≥ 24 (developed on 26).
- **Static only** (`output: 'static'`). No server code, database, logins or Cloudflare adapter.
  Big models belong elsewhere (e.g. Hugging Face Spaces) and are linked or embedded.
- **Keep the CV public-safe.** `public/Jakob-Huuse-CV-web.pdf` is built in a separate project. The
  web version has no phone number, postcode or reference contact details; never commit a version
  that does.
- Don't perform steps that need Jakob's GitHub or Cloudflare login. Write them out instead.
- Commit or push only when asked.
- **Make every change on a separate branch, never on `main`.** Merging to `main` deploys to
  https://huuse.dev automatically, so anything merged is live within minutes. Before editing, run
  `git branch --show-current`; if it says `main`, create a branch (`git switch -c <name>`).
  Changes reach `main` only through a pull request, which GitHub blocks until the **tests** and
  **build** checks (`.github/workflows/ci.yml`) pass. Jakob decides when to merge.

## Commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Dev server at http://localhost:4321, **drafts included** |
| `pnpm test` | Unit tests (`node:test`, `tests/*.test.ts`) |
| `pnpm run test:build` | Builds `dist/` and `dist-drafts/` (with `SHOW_DRAFTS=1`), then checks the HTML (`tests/build/`) |
| `pnpm run build` | Production build. `scripts/check-site.ts` fails it on missing/`TODO` fields in `src/site.config.ts` or a missing CV |

Run both `pnpm test` and `pnpm run test:build` before calling work done. Write the failing test
first.

## Code conventions

- TypeScript runs directly under Node's type stripping (tests and scripts): **erasable syntax
  only** (no `enum`, namespaces or parameter properties), and import local files with an
  explicit `.ts` extension.
- Logic that doesn't need Astro lives in plain `.ts` files (`src/lib/`, a project's own `.ts`
  files) so it can be unit-tested. `src/lib/schema.ts` imports `z` from `astro/zod` for the same
  reason.
- Personal details live only in `src/site.config.ts` (`SITE`). `cvPath` is the single source of
  the CV's file name.

## Projects

Each project is `src/content/projects/<id>/index.mdx`; the folder name is the id and the URL
(`/projects/<id>/`). The header schema is `src/lib/schema.ts`, and a bad header fails the build:

- required: `title`, `summary` (one line), `date` (`YYYY-MM-DD`), `types` (one or more of `ml`,
  `game`, `writeup`; the first sets the label colour), `problem`, `stack`, `result` (the three
  fact boxes)
- optional: `repo`, `tags`, `demo` (an `.astro` file in the folder), `draft` (hidden on the live
  site, shown in `pnpm dev`)

Demos are `.astro` components in the project folder. The project page places them between the
fact boxes and the write-up and loads them with `import.meta.glob`, so their code ships only on
that page. `src/integrations/prune-unreferenced.ts` deletes built assets no page uses, so drafts'
demo code never goes live. Cloudflare allows at most 25 MiB per file; keep models small.

The three `example-*` projects are drafts kept as templates.

## Design

Dark, editorial, information first. Colour has one job: showing project type.

- Colours (`src/styles/global.css`): `--bg #0d1117`, `--surface #161b22`, `--border #21262d`,
  `--border-strong #30363d`, `--text #c9d1d9`, `--muted #8b949e`, `--faint #6e7681`,
  `--heading #f0f6fc`; types `--ml #58a6ff` (blue), `--game #7ee787` (green),
  `--writeup #d2a8ff` (purple). The CV link in the top bar is the only other accent (`--ml`).
- Sans-serif system fonts, dark theme only, no cards. The homepage is a dated list:
  date | title + summary | type label.
- Must work at 360 px wide with no horizontal scrolling (rows and fact boxes stack below 640 px).
- Fixed copy: filters `All`, `ML`, `Games`, `Write-ups`; type labels `ML`, `Game`, `Write-up`
  joined with ` · ` (plus `live demo`); fact boxes `Problem`, `Stack`, `Result`; back link
  `← All projects`; empty state `First projects coming soon.`; top bar `Projects`,
  `CV (PDF)`, `GitHub`, `LinkedIn`, `Email`.
- There is no About page: the homepage intro covers it. `public/_redirects` sends `/about/` home
  (Cloudflare applies it; `pnpm dev` does not).
- Link previews use `public/og.png` (1200×630), built from `scripts/og-image.typ` with
  `typst compile --ppi 72 scripts/og-image.typ public/og.png`.

## Deployment

GitHub Actions deploys (`.github/workflows/ci.yml`): on `main`, after **tests** and **build**
pass, the **deploy** job uploads the built `dist/` with `npx wrangler@4 deploy`, using the
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets. Cloudflare's own Git builds are off.
`wrangler.jsonc` serves `dist/` as static assets with `404.html` for unknown pages. Without it,
wrangler tries to reconfigure the project with the Cloudflare adapter, so keep it. Its `name`
must match the Worker's name in the dashboard, and its `routes` attach huuse.dev and www.huuse.dev (keep
them equal to `url` in `src/site.config.ts`; a test checks this).

- The API token comes from Cloudflare's "Edit Cloudflare Workers" template. If it expires or is
  revoked, the deploy job fails and the live site keeps the last good version.
- To redeploy by hand, or recreate a deleted Worker: Actions → CI → Run workflow on `main`.
- Cloudflare allows at most 25 MiB per file.

## README

`README.md` is for visitors to the repository (recruiters, other developers). Keep it about the
project, in the third person. Notes only Jakob or Claude need belong in this file.

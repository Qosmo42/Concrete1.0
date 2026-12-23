# huuse.dev

[![CI](https://github.com/jakobhuuse/huuse.dev/actions/workflows/ci.yml/badge.svg)](https://github.com/jakobhuuse/huuse.dev/actions/workflows/ci.yml)

The source of [huuse.dev](https://huuse.dev), Jakob Huuse's portfolio of machine learning projects
and small browser games. Each project has a short write-up and, where possible, a live demo that
runs entirely in the visitor's browser.

## How it works

The site is static, built with [Astro](https://astro.build), and needs no backend.

- **Projects are self-contained folders.** Each one holds its write-up and any demo code. The
  homepage, filters and project pages are generated from those folders.
- **Demos load only where they're used.** A game or model ships with its own project page and
  never slows down the rest of the site. Models run client-side.
- **Mistakes fail the build.** Project metadata is validated against a schema, so a missing field
  or demo file stops the build instead of producing a broken page.
- **Few dependencies.** Astro and its MDX integration are the only runtime packages. The example
  game and neural network are written in plain TypeScript.

## Getting started

Requires [Node.js](https://nodejs.org) 24 or newer and [pnpm](https://pnpm.io).

```sh
git clone https://github.com/jakobhuuse/huuse.dev.git
cd huuse.dev
pnpm install
pnpm dev
```

The site runs at http://localhost:4321, including draft projects.

| Command | Description |
|---|---|
| `pnpm dev` | Start the development server |
| `pnpm test` | Run the unit tests |
| `pnpm run test:build` | Build the site with and without drafts, and check the generated pages |
| `pnpm run build` | Create the production build in `dist/` |

## Project structure

```text
src/
├── content/projects/   One folder per project: write-up, demo and assets
├── components/         Project list, fact boxes, labels and top bar
├── layouts/            Shared page layout and metadata
├── lib/                Framework-free logic and the project schema
├── integrations/       Build step that removes unused assets
├── pages/              Homepage, project pages and 404
└── site.config.ts      Name, intro, links and other site details
scripts/                Build check, example model training, preview image
tests/                  Unit tests, and checks on the built pages
```

## Adding a project

Create `src/content/projects/<name>/index.mdx`, and it is published at `/projects/<name>/`:

```mdx
---
title: "Digit classifier"
summary: "A small CNN that recognises handwritten digits in the browser."
date: 2027-03-01
types: [ml]
problem: "Recognise handwritten digits"
stack: "PyTorch, ONNX"
result: "What came out of it"
demo: Demo.astro
---

The write-up, in Markdown.
```

| Field | Required | Description |
|---|---|---|
| `title`, `summary` | Yes | Shown on the homepage and the project page |
| `date` | Yes | `YYYY-MM-DD`; projects are listed newest first |
| `types` | Yes | One or more of `ml`, `game` and `writeup` |
| `problem`, `stack`, `result` | Yes | The key facts at the top of the project page |
| `demo` | No | An `.astro` component in the same folder, shown above the write-up |
| `repo` | No | Link to the project's source code |
| `tags` | No | List of keywords |
| `draft` | No | `true` keeps the project off the live site |

Three drafts serve as templates: `example-writeup` (text only), `example-snake` (a canvas game)
and `example-ml-demo` (a neural network running in the browser).

## Testing and deployment

[GitHub Actions](.github/workflows/ci.yml) runs the tests and the production build on every pull
request, and both must pass before it can be merged. Merging to `main` deploys the site to
[Cloudflare Workers](https://developers.cloudflare.com/workers/static-assets/) as static assets.

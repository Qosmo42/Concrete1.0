# me

Personal portfolio and blog of **Dany Boza** — Software Architect specializing in multi-modal GenAI and distributed systems.

Built with Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, and MDX.

## Getting started

1. Install dependencies:

```bash
pnpm install
```

2. Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

3. Run the development server:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

## Build and deploy

This project builds and deploys like a standard Next.js app (no Bun or registry build step required):

```bash
pnpm build
pnpm start
```

When deploying to Vercel or another Next.js host, set:

- `NEXT_PUBLIC_APP_URL` — your production URL
- `NEXT_PUBLIC_GITHUB_CONTRIBUTIONS_API_URL` — `https://github-contributions-api.jogruber.de/v4`

## Project structure

- `src/app/` — App Router pages, blog, sitemap, RSS, vCard, and OG routes
- `src/features/portfolio/` — profile, projects, experience, tech stack, and education data & UI
- `src/features/doc/content/blog/` — MDX blog posts
- `public/images/blog/` — blog post thumbnail images

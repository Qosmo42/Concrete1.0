# RepoLens — GitHub Portfolio & Repo Auditor

![Next.js](https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-22c55e?style=for-the-badge)

> A clean, developer-focused web application that audits GitHub repositories and local project folders for portfolio readiness, accidental secret leaks, repository hygiene, and tailored `README.md` generation.

## Overview

**RepoLens** works seamlessly whether you are polishing a small student portfolio (2–5 repositories) or auditing any public GitHub project or local workspace folder. Paste a GitHub URL, an `owner/repo` slug, or a local directory path to receive an instant **0–100 Portfolio Readiness Score**, actionable fixes, line-level secret scanning, and a live-editable `README.md` generator.

## Key Features

- **Dual-Source Repo Scanner (GitHub + Local Folders):** Audits public/private GitHub repositories via the GitHub REST API as well as local project directories on disk (with Git commit inspection).
- **0–100 Portfolio Readiness Score:** Evaluates repositories across four weighted pillars (**Documentation**, **Hygiene & Security**, **Engineering & CI**, and **Activity & Polish**) with prioritized fixes and point impacts.
- **Secret & Hygiene Scanner:** Scans text files for accidental leaks (`ghp_`, `github_pat_`, `AIza`, `sk-`, `AKIA`, private keys, embedded DB credentials, hardcoded secrets, and unignored `.env` files) with exact file paths, line numbers, and redacted previews.
- **Tailored `README.md` Generator:** Automatically detects the project stack (Next.js, React, TypeScript, Java/JavaFX, Python, C/C++, Rust, Go) and generates a structured `README.md` with badges, setup commands, environment variables, and ASCII folder structure — complete with **Split / Preview / Source** modes, **Copy Markdown**, and **Download README.md**.
- **GitHub Profile & Portfolio Checklist:** Inspects any GitHub profile (`username/username` profile README check, bio/links, pinned repo candidates, language mix, and "What to build next" recommendations) alongside an interactive student portfolio checklist.
- **Lightweight Audit History:** Saves recent audit snapshots in local JSON (`data/audit-history.json`, gitignored) without requiring a heavy database.

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Framework** | Next.js 16 (App Router) |
| **Language** | TypeScript |
| **Styling** | Tailwind CSS v4 |
| **Icons** | Lucide React |
| **Markdown Rendering** | `react-markdown` + `remark-gfm` |
| **Storage** | Local JSON file (`data/audit-history.json`) |

## Getting Started

### Prerequisites

- Node.js 18+ and npm
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/mdshahiraja195-source/repolens-auditor.git
cd repolens-auditor
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables (Optional)

Copy `.env.example` to `.env.local` if you want higher GitHub API rate limits (5,000 req/hr instead of 60 req/hr) or access to private GitHub repositories:

```bash
cp .env.example .env.local
```

```env
GITHUB_TOKEN=your_github_personal_access_token
```

> Never commit `.env` or `.env.local`. Both are excluded via `.gitignore`.

### 4. Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Build & Lint

```bash
npm run lint
npm run build
npm run start
```

## Project Structure

```text
repo-auditor/
├── .env.example
├── .gitignore
├── next.config.ts
├── package.json
├── README.md
└── src/
    ├── app/
    │   ├── api/
    │   │   ├── audit/route.ts       # Unified GitHub + local folder audit API
    │   │   ├── history/route.ts     # Local JSON audit history API
    │   │   └── profile/route.ts     # GitHub profile & portfolio checklist API
    │   ├── globals.css
    │   ├── layout.tsx
    │   └── page.tsx
    ├── components/
    │   ├── PortfolioChecklistTab.tsx
    │   ├── ReadmeWorkbench.tsx
    │   ├── RepoLensApp.tsx
    │   └── ScoreRing.tsx
    └── lib/
        ├── audit-engine.ts          # 0–100 scoring & actionable fixes
        ├── github-source.ts         # GitHub REST API loader & profile auditor
        ├── history-store.ts         # Lightweight JSON persistence
        ├── local-source.ts          # Safe local filesystem + git log loader
        ├── readme-generator.ts      # Stack-aware README.md generator
        ├── secret-scanner.ts        # Secret pattern & .env hygiene scanner
        ├── stack-detector.ts        # Stack, commands & ASCII tree detector
        └── types.ts
```

## License

MIT

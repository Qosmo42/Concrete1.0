# Hi! I'm Leon. This is a submission for a pre-interview process, covering a short description of my skills and my description as a developer.

Built with React, TypeScript, Tailwind CSS and Vite. It includes a portrait, a persistent light/dark preference, copy-email feedback and a portfolio link.

## Run locally

Use Node.js 22.12 or newer and pnpm.

```sh
pnpm install
pnpm dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`.

## Verify

```sh
pnpm test
pnpm lint
pnpm build
pnpm preview
```

Jest runs the TypeScript tests through Babel. The test command also type-checks them. Use `pnpm test:watch` for watch mode. The production output is in `dist/`.

## Alternatively, you can access the cloud deployment here: https://destura-submission.abacus.ph/

## Customize

Edit `src/profile.ts` to change the name, role, location, email, portfolio and skills. The two name lines control the heading's line break. Replace `src/assets/profile-portrait.jpg` to change the portrait. Theme colors and responsive styles live in `src/index.css`.

The original parametric illustration remains available in `public/torus-knot.svg`. Run `pnpm art` to regenerate it from `scripts/generate-art.mjs`.

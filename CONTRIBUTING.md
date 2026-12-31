# Contributing to Open Sky

Thank you for contributing to **Open Sky**!

## Local Development

### Prerequisites
- Node.js `>= 22.0.0 < 27.0.0`
- npm `>= 10.0.0`
- macOS (tested on Apple Silicon MacBook Pro; Linux/Windows Electron should also work)

### Setup
```bash
git clone https://github.com/nickvasilescu/open-sky.git
cd open-sky
npm ci
```

### Development vs Production Mode
- **Hot-reloading dev mode** (explicitly sets `OPENSKY_DEV_MODE=1` to enable Vite HMR and DevTools):
  ```bash
  npm run dev
  ```
- **Hardened production launch** (random loopback port, strict CSP, no DevTools):
  ```bash
  npm start
  ```

## Quality & Security Checklist

Before opening a pull request, ensure every gate passes cleanly:

```bash
npm run typecheck
npm test
npm run build
npm run check:release
npm audit --audit-level=high
```

### Guidelines
1. **No copied third-party assets or proprietary code.** Any new icon or media file added under `public/` or `docs/` must be original artwork with its SHA-256 hash recorded in `PROVENANCE.md`.
2. **Preserve security invariants.** Do not weaken the loopback API authentication middleware (`server/security.ts`), Electron CSP/navigation locks (`electron/securityPolicy.ts`), or privacy-first defaults (`visionEnabledByDefault: false`, `allowOrgoCliCredentials: false`).
3. **Use obviously fake placeholders in tests.** Never put real or real-shaped API keys (`sk_live_...`, `sk-proj-...`) in tests, docs, or fixtures.

## License

By contributing, you agree that your contributions will be licensed under the Apache License, Version 2.0 (`LICENSE`).

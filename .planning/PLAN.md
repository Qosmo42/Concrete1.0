---
phase: 1
plan: 1
wave: 1
depends_on: []
gap_closure: false
files_modified:
  - package.json
  - pnpm-lock.yaml
  - playwright.config.ts
  - components/tests/build-smoke.spec.ts
  - .github/workflows/deploy.yml
autonomous: true
user_setup:
  - service: github-actions-staging
    why: "Optional: enable full 9-stage live CRM E2E suite (components/tests/stagetest.ts) inside stage-test against an isolated staging Supabase project (ensure the 'staging' GitHub Environment does not block pull_request branches if PRs should run stage-test)"
    env_vars:
      - name: VITE_STAGING_SUPABASE_URL
        source: "GitHub Settings -> Environments ('staging') or Repository Secrets (dedicated staging Supabase URL; never point stagetest.ts at production)"
      - name: VITE_STAGING_SUPABASE_ANON_KEY
        source: "GitHub Settings -> Environments ('staging') or Repository Secrets"
      - name: CRM_ADMIN_EMAIL
        source: "GitHub Settings -> Environments ('staging') or Repository Secrets"
      - name: CRM_ADMIN_PASSWORD
        source: "GitHub Settings -> Environments ('staging') or Repository Secrets"

must_haves:
  truths:
    - "All jobs in .github/workflows/deploy.yml use pnpm (pnpm/action-setup@v4, setup-node@v4 cache: 'pnpm', pnpm install --frozen-lockfile)"
    - "package.json defines test, test:coverage, test:smoke, test:stage, and build scripts backed by installed devDependencies in pnpm-lock.yaml"
    - "stage-test runs after test and before deploy, verifying a staging/test production build and Playwright tests against the built preview app"
    - "deploy runs only on push to main/master after both test and stage-test pass, rebuilding ./dist with production secrets"
  artifacts:
    - "package.json contains scripts test, test:coverage, test:smoke, test:stage, build and vitest/jsdom/@testing-library/jest-dom devDependencies"
    - "pnpm-lock.yaml is synchronized with package.json (pnpm install --frozen-lockfile passes)"
    - "playwright.config.ts uses env-overridable baseURL, headless mode in CI, and CI webServer previewing ./dist"
    - "components/tests/build-smoke.spec.ts exists and passes against built preview without live staging secrets"
    - ".github/workflows/deploy.yml defines jobs test -> stage-test -> deploy using pnpm"
  key_links:
    - ".github/workflows/deploy.yml (test) -> package.json scripts (test, test:coverage) -> vitest.config.ts & tests/unit/*.test.ts"
    - ".github/workflows/deploy.yml (stage-test) -> package.json scripts (build, test:smoke, test:stage) -> playwright.config.ts -> dist/ preview"
    - ".github/workflows/deploy.yml (deploy) -> needs: [test, stage-test] -> production build -> FTP deploy"
---

# Plan 1.1: Migrate CI/CD to pnpm and Add `stage-test` Gate

## Objective
Update `.github/workflows/deploy.yml` to use `pnpm` across all jobs and add a `stage-test` gate between `test` and `deploy` that verifies the production/staging build and runs Playwright tests against the built application. At the same time, resolve the missing scripts and Vitest/Playwright CI gaps discovered during inspection of `package.json`, `pnpm-lock.yaml`, `vitest.config.ts`, and `playwright.config.ts` so every command referenced by the workflow executes cleanly.

## Context
Load these files before editing:
- `package.json` (currently only has `dev`, `build`, `preview` scripts; missing `test`, `test:coverage`, `vitest`, `@vitest/coverage-v8`, `jsdom`, `@testing-library/jest-dom`)
- `pnpm-lock.yaml` (exists at `lockfileVersion: '9.0'`; must stay in sync for `--frozen-lockfile`)
- `vitest.config.ts` (uses `vitest/config`, `environment: 'jsdom'`, `setupFiles: ['./tests/unit/setup.ts']`, `coverage.provider: 'v8'`, includes `tests/unit/**/*.{test,spec}.{ts,tsx}`)
- `tests/unit/setup.ts`, `tests/unit/validations.test.ts`, `tests/unit/utils.test.ts`
- `playwright.config.ts` (currently hardcodes `baseURL: 'http://192.168.1.3:3002'`, `headless: false`, no `webServer`)
- `components/tests/stagetest.ts` & `components/tests/helpers/auth.ts` (full 9-stage serial E2E suite requiring live Supabase + `CRM_ADMIN_EMAIL` / `CRM_ADMIN_PASSWORD`)
- `integrations/supabase/client.ts` (calls `createClient(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)` at module load — throws if either env var is undefined/empty)
- `.github/workflows/deploy.yml`

## Tasks

<task type="auto">
  <name>Add missing Vitest dependencies and pnpm scripts to package.json and pnpm-lock.yaml</name>
  <files>
    package.json
    pnpm-lock.yaml
  </files>
  <action>
    Audit finding: `.github/workflows/deploy.yml` calls `test` and `test:coverage`, and `vitest.config.ts` / `tests/unit/setup.ts` require `vitest`, `@vitest/coverage-v8`, `jsdom`, and `@testing-library/jest-dom`, none of which are currently declared in `package.json` or `pnpm-lock.yaml`.

    Steps:
    1. Check local `pnpm --version` (note its major version, e.g. `9` or `10`, for Task 3's `pnpm/action-setup@v4` config).
    2. Install missing unit-test devDependencies compatible with `vite@^6.2.0` and `typescript@~5.8.2`:
       `pnpm add -D vitest@^3.2.0 @vitest/coverage-v8@^3.2.0 jsdom@^26.0.0 @testing-library/jest-dom@^6.6.0`
    3. Update `package.json` `"scripts"` to include:
       - `"dev": "vite"`
       - `"build": "vite build"`
       - `"preview": "vite preview"`
       - `"test": "vitest run"`
       - `"test:coverage": "vitest run --coverage"`
       - `"test:smoke": "playwright test components/tests/build-smoke.spec.ts"`
       - `"test:stage": "playwright test components/tests/stagetest.ts"`
    4. Run `pnpm install --frozen-lockfile` to confirm `pnpm-lock.yaml` is strictly synchronized with `package.json`.

    AVOID: setting `"test": "vitest"` (watch mode hangs in non-CI shells) or bumping `vite` major version (keep `vite@^6.2.0`).
    AVOID: running `npm install` or editing `package-lock.json` directly because CI uses `pnpm install --frozen-lockfile`.
    AVOID: adding `"packageManager"` with a rigid patch version to `package.json` unless already used, so local developers on different pnpm patch versions are not blocked by Corepack.
  </action>
  <verify>
    Run each command separately:
    1. `pnpm install --frozen-lockfile`
    2. `pnpm run test`
    3. `pnpm run test:coverage`
    4. `pnpm run build`
  </verify>
  <done>
    `package.json` contains `test`, `test:coverage`, `test:smoke`, `test:stage`, and `build`; `pnpm-lock.yaml` passes `pnpm install --frozen-lockfile`; `pnpm run test`, `pnpm run test:coverage` (producing `coverage/`), and `pnpm run build` (producing `dist/index.html`) all exit 0.
  </done>
</task>

<task type="auto">
  <name>Configure Playwright for CI preview server and add built-app smoke spec</name>
  <files>
    playwright.config.ts
    components/tests/build-smoke.spec.ts
  </files>
  <action>
    Audit finding: `playwright.config.ts` hardcodes `baseURL: 'http://192.168.1.3:3002'` and `headless: false` with no `webServer`. In GitHub Actions `ubuntu-latest`, that LAN IP is unreachable and headed Chromium fails without an X server. Additionally, `components/tests/stagetest.ts` mutates a live Supabase project and requires `CRM_ADMIN_EMAIL`/`CRM_ADMIN_PASSWORD`, so PRs and secret-free environments need a deterministic smoke spec against the built `dist/` bundle.

    Steps:
    1. Update `playwright.config.ts`:
       - Compute `const isCI = Boolean(process.env.CI);`
       - Compute `const baseURL = process.env.PLAYWRIGHT_BASE_URL || (isCI ? 'http://127.0.0.1:4173' : 'http://192.168.1.3:3002');`
       - Set `use.baseURL: baseURL` and `use.headless: isCI` (preserving local headed debugging while running headless in CI).
       - Keep `testDir: './components/tests'`, `testMatch: ['**/*.spec.ts', '**/*.test.ts', '**/stagetest.ts']`, and `outputFolder: 'playwright-report'`.
       - Add conditional `webServer` when `isCI && !process.env.PLAYWRIGHT_BASE_URL`:
         - `command: 'pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort'`
         - `url: 'http://127.0.0.1:4173'`
         - `reuseExistingServer: false`
         - `timeout: 60000`
    2. Create `components/tests/build-smoke.spec.ts`:
       - Attach `page.on('pageerror', ...)` listener to collect uncaught runtime errors.
       - Navigate to `/` (`waitUntil: 'domcontentloaded'`), verify HTTP response < 400, verify `#root` is non-empty, verify the CRM login UI (`input[type="email"]`, `input[type="password"]`, and button matching `/access crm dashboard/i`) renders visibly, and assert zero uncaught `pageerror` exceptions.
       - Navigate to `/#/patient-documents/smoke-test-id` and verify `#root` still renders without uncaught `pageerror` exceptions.
       - Note: `vitest.config.ts` only matches `tests/unit/**/*.{test,spec}.{ts,tsx}`, so `components/tests/build-smoke.spec.ts` will not collide with Vitest.

    AVOID: using `pnpm run preview -- --port ...` in `webServer.command` because `pnpm` handles `--` differently from `npm` and can forward a literal `--` to Vite.
    USE: `pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort`.
    AVOID: calling `adminLogin` or mutating Supabase in `build-smoke.spec.ts` so it passes deterministically with placeholder staging env vars on PRs.
  </action>
  <verify>
    Run each command separately (ensure Chromium is installed via `pnpm exec playwright install chromium` if not already cached locally; set `CI=true` for preview server mode, e.g. `$env:CI = 'true'` in PowerShell or `CI=true` in Bash):
    1. `pnpm run build`
    2. `pnpm run test:smoke`
    3. `pnpm run test` (confirm Vitest still ignores `components/tests/`)
  </verify>
  <done>
    `pnpm run test:smoke` launches `vite preview` in CI mode, loads the built `dist/` SPA headlessly on `http://127.0.0.1:4173`, passes all assertions with 0 uncaught page errors, and `pnpm run test` remains green.
  </done>
</task>

<task type="auto">
  <name>Migrate .github/workflows/deploy.yml to pnpm and add stage-test job</name>
  <files>
    .github/workflows/deploy.yml
  </files>
  <action>
    Update `.github/workflows/deploy.yml` to replace `npm` with `pnpm` and insert `stage-test` between `test` and `deploy`.

    Steps:
    1. Keep the `on:` triggers (`push` and `pull_request` on `main` and `master`) and `FORCE_JAVASCRIPT_ACTIONS_TO_NODE24: true` across all jobs.
    2. In EVERY job (`test`, `stage-test`, `deploy`), configure Node/pnpm setup in this exact order:
       - `actions/checkout@v4`
       - `pnpm/action-setup@v4` with `with: { version: <major version from Task 1, e.g. 9 or 10> }` (MUST run before `setup-node` so `cache: 'pnpm'` locates the pnpm store)
       - `actions/setup-node@v4` with `with: { node-version: '24', cache: 'pnpm' }`
       - `run: pnpm install --frozen-lockfile`
    3. Update `test` job (`Unit Tests`):
       - Run `pnpm run test`
       - Run `pnpm run test:coverage`
       - Keep `actions/upload-artifact@v4` (`if: always()`, `name: coverage-report`, `path: coverage/`, `retention-days: 14`).
    4. Add `stage-test` job (`Staging Build & Stage Tests`):
       - `needs: test` (runs on both `push` and `pull_request` after `test` passes)
       - `environment: staging`
       - Build step: run `pnpm run build` with staging/test env vars (falling back to non-empty placeholder Supabase URL/key so `integrations/supabase/client.ts` does not throw at module load on PRs without staging secrets):
         - `VITE_SUPABASE_URL: ${{ secrets.VITE_STAGING_SUPABASE_URL || secrets.VITE_SUPABASE_URL || 'https://staging-placeholder.supabase.co' }}`
         - `VITE_SUPABASE_ANON_KEY: ${{ secrets.VITE_STAGING_SUPABASE_ANON_KEY || secrets.VITE_SUPABASE_ANON_KEY || 'staging-placeholder-anon-key' }}`
         - `VITE_GEMINI_API_KEY: ${{ secrets.VITE_GEMINI_API_KEY || '' }}`
         - `VITE_OPENROUTER_API_KEY: ${{ secrets.VITE_OPENROUTER_API_KEY || '' }}`
       - Verify build artifacts exist: `test -f dist/index.html && ls -la dist/`
       - Install Playwright Chromium: `pnpm exec playwright install --with-deps chromium`
       - Run built-app smoke verification: `pnpm run test:smoke` (with `CI: true` — GitHub Actions sets `CI=true` automatically)
       - Conditionally run full 9-stage `stagetest.ts` ONLY when dedicated staging credentials AND staging Supabase URL are configured (never run destructive 9-stage E2E against production `VITE_SUPABASE_URL`):
         - `if: ${{ secrets.VITE_STAGING_SUPABASE_URL != '' && secrets.CRM_ADMIN_EMAIL != '' && secrets.CRM_ADMIN_PASSWORD != '' }}`
         - `run: pnpm run test:stage`
         - `env:` `CRM_ADMIN_EMAIL`, `CRM_ADMIN_PASSWORD`, and optional `PLAYWRIGHT_BASE_URL: ${{ vars.STAGING_BASE_URL || '' }}`
       - Upload Playwright report artifact (`if: always()`, `actions/upload-artifact@v4`, `name: playwright-report`, `path: playwright-report/`, `retention-days: 14`).
    5. Update `deploy` job (`Build & Deploy to cPanel`):
       - Change `needs: test` to `needs: [test, stage-test]`
       - Keep `if: github.event_name == 'push' && (github.ref == 'refs/heads/main' || github.ref == 'refs/heads/master')` and `environment: production`
       - Keep production `pnpm run build` step with `secrets.VITE_SUPABASE_URL`, `secrets.VITE_SUPABASE_ANON_KEY`, `secrets.VITE_GEMINI_API_KEY`, `secrets.VITE_OPENROUTER_API_KEY`, `ls -la dist/`, and `SamKirkland/FTP-Deploy-Action@v4.3.4`.

    AVOID: putting `actions/setup-node@v4` with `cache: 'pnpm'` BEFORE `pnpm/action-setup@v4` because `setup-node` fails if `pnpm` is not yet on `PATH`.
    AVOID: reusing `dist/` artifact from `stage-test` in `deploy` because Vite embeds `VITE_*` env vars at build time; `deploy` must rebuild with production secrets.
    AVOID: running `stagetest.ts` against production `VITE_SUPABASE_URL` because `stagetest.ts` creates and archives real `patient_enquiries` rows and uploads PDFs.
  </action>
  <verify>
    Run a single structural check on `.github/workflows/deploy.yml` (safe in PowerShell and Bash, no `&&`):
    `node -e "const assert=require('assert'),y=require('fs').readFileSync('.github/workflows/deploy.yml','utf8');assert.strictEqual(/\bnpm\s+(ci|run)|cache:\s*['\x22]npm/.test(y),false,'leftover npm');const p=[...y.matchAll(/pnpm\/action-setup@v4/g)].map(m=>m.index),n=[...y.matchAll(/actions\/setup-node@v4/g)].map(m=>m.index);assert.strictEqual(p.length,3,'3 pnpm setups');assert.strictEqual(n.length,3,'3 node setups');p.forEach((idx,i)=>assert(idx<n[i],'pnpm setup must precede setup-node in job '+(i+1)));assert.strictEqual((y.match(/cache:\s*['\x22]pnpm['\x22]/g)||[]).length,3,'3 pnpm caches');assert.strictEqual((y.match(/pnpm install --frozen-lockfile/g)||[]).length,3,'3 frozen installs');for(const s of ['stage-test:','needs: test','needs: [test, stage-test]','pnpm run test','pnpm run test:coverage','pnpm run build','pnpm run test:smoke'])assert(y.includes(s),'missing '+s);console.log('deploy.yml OK');"`
  </verify>
  <done>
    `.github/workflows/deploy.yml` passes all structural checks: zero `npm` references remain, all 3 jobs initialize `pnpm/action-setup@v4` before `actions/setup-node@v4` (`cache: 'pnpm'`), `stage-test` depends on `test`, and `deploy` depends on `[test, stage-test]`.
  </done>
</task>

## Verification
After all tasks complete, verify:
- [ ] `pnpm install --frozen-lockfile` succeeds with updated `package.json` and `pnpm-lock.yaml`
- [ ] `pnpm run test` and `pnpm run test:coverage` execute Vitest cleanly and output `coverage/`
- [ ] `pnpm run build` produces `dist/index.html`
- [ ] `pnpm run test:smoke` passes against `vite preview` in headless CI mode
- [ ] `.github/workflows/deploy.yml` uses `pnpm` across `test`, `stage-test`, and `deploy`, with `stage-test` gating `deploy`

## Success Criteria
- [ ] All 3 tasks executed, verified, and committed atomically
- [ ] All must-haves confirmed with empirical command output
- [ ] No regressions in unit tests or production Vite build

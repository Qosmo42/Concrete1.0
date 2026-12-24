/**
 * build-smoke.spec.ts
 *
 * Deterministic smoke test that runs against the built dist/ bundle
 * served by `vite preview` in CI.  Does NOT require Supabase secrets
 * or CRM credentials — safe on PRs without staging env vars.
 */
import { test, expect } from '@playwright/test';

test.describe('Build smoke', () => {
  let pageErrors: string[] = [];

  test.beforeEach(async ({ page }) => {
    pageErrors = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
  });

  test('root loads, login UI renders, no uncaught errors', async ({ page }) => {
    const response = await page.goto('/', { waitUntil: 'domcontentloaded' });

    // HTTP layer: must be a successful response
    expect(response?.status()).toBeLessThan(400);

    // SPA mount: #root must exist and contain content
    const root = page.locator('#root');
    await expect(root).not.toBeEmpty();

    // Login UI: expect email, password inputs and login button
    await expect(page.locator('input[type="email"]')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('input[type="password"]')).toBeVisible({ timeout: 10000 });
    await expect(
      page.getByRole('button', { name: /access crm dashboard/i })
    ).toBeVisible({ timeout: 10000 });

    // No uncaught runtime errors
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('\n')}`).toHaveLength(0);
  });

  test('unknown route renders without crash', async ({ page }) => {
    await page.goto('/#/patient-documents/smoke-test-id', {
      waitUntil: 'domcontentloaded',
    });

    const root = page.locator('#root');
    await expect(root).not.toBeEmpty();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('\n')}`).toHaveLength(0);
  });
});

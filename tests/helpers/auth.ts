import type { Page } from '@playwright/test';

export async function adminLogin(page: Page, opts?: { email?: string; password?: string }) {
  const email = opts?.email || process.env.ADMIN_EMAIL || 'karthik19rathod@gmail.com';
  const password = opts?.password || process.env.ADMIN_PASSWORD || 'Karthik@19';

  await page.goto('/');
  const emailInput = page.locator('input[type="email"], input[placeholder*="email" i]').first();
  await emailInput.waitFor({ state: 'visible', timeout: 15000 });
  await emailInput.fill(email);

  const passwordInput = page.locator('input[type="password"]').first();
  await passwordInput.fill(password);

  const loginButton = page.locator('button[type="submit"], button:has-text("Login"), button:has-text("Sign in")').first();
  await loginButton.click();

  // Wait for the main admin UI to load (patients link or dashboard element)
  await page.waitForSelector('a:has-text("Patient"), a:has-text("Patients"), [href*="patient"]', { timeout: 20000 });
}

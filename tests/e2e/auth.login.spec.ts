/**
 * E2E Test: Admin Login Flow
 * Tests authentication, error handling, and session persistence
 */
import { test, expect } from '@playwright/test';

test.describe('Admin Login', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('should display login page with email and password fields', async ({ page }) => {
    const emailInput = page.locator('input[type="email"], input[placeholder*="email" i]').first();
    const passwordInput = page.locator('input[type="password"]').first();
    const loginButton = page.locator(
      'button[type="submit"], button:has-text("Login"), button:has-text("Sign in")'
    ).first();

    await expect(emailInput).toBeVisible({ timeout: 15000 });
    await expect(passwordInput).toBeVisible();
    await expect(loginButton).toBeVisible();
  });

  test('should show error for invalid credentials', async ({ page }) => {
    test.setTimeout(30000);
    const emailInput = page.locator('input[type="email"], input[placeholder*="email" i]').first();
    await emailInput.waitFor({ state: 'visible', timeout: 15000 });
    await emailInput.fill('invalid@example.com');

    const passwordInput = page.locator('input[type="password"]').first();
    await passwordInput.fill('wrongpassword');

    const loginButton = page.locator(
      'button[type="submit"], button:has-text("Login"), button:has-text("Sign in")'
    ).first();
    await loginButton.click();

    // Should show an error message or remain on the login page
    await page.waitForTimeout(3000);
    const errorOrLoginStill =
      (await page.locator('text=error, text=invalid, text=incorrect, text=failed').first().count()) > 0 ||
      (await page.locator('input[type="email"]').first().count()) > 0;
    expect(errorOrLoginStill).toBeTruthy();
  });

  test('should successfully login with valid admin credentials', async ({ page }) => {
    test.setTimeout(30000);
    const email = process.env.ADMIN_EMAIL || 'karthik19rathod@gmail.com';
    const password = process.env.ADMIN_PASSWORD || 'Karthik@19';

    const emailInput = page.locator('input[type="email"], input[placeholder*="email" i]').first();
    await emailInput.waitFor({ state: 'visible', timeout: 15000 });
    await emailInput.fill(email);

    const passwordInput = page.locator('input[type="password"]').first();
    await passwordInput.fill(password);

    const loginButton = page.locator(
      'button[type="submit"], button:has-text("Login"), button:has-text("Sign in")'
    ).first();
    await loginButton.click();

    // Wait for the admin dashboard to load
    await page.waitForSelector(
      'a:has-text("Patient"), a:has-text("Patients"), [href*="patient"]',
      { timeout: 20000 }
    );
  });
});

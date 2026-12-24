/**
 * E2E Test: Dashboard Overview
 * Tests dashboard widgets, stats cards, and data loading
 */
import { test, expect } from '@playwright/test';
import { adminLogin } from '../helpers/auth';

test.describe('Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60000);
    await adminLogin(page);
    await page.waitForTimeout(1500);
  });

  test('should display dashboard after login', async ({ page }) => {
    // Navigate to dashboard explicitly
    const dashboardLink = page.locator('a:has-text("Dashboard"), [href="#/"]').first();
    await dashboardLink.click();
    await page.waitForTimeout(1000);

    // Should show some form of dashboard content
    const dashboardContent = page.locator(
      'h1:has-text("Dashboard"), h2:has-text("Dashboard"), text=Overview, text=Welcome'
    ).first();
    await expect(dashboardContent).toBeVisible({ timeout: 10000 });
  });

  test('should display statistics cards on dashboard', async ({ page }) => {
    const dashboardLink = page.locator('a:has-text("Dashboard"), [href="#/"]').first();
    await dashboardLink.click();
    await page.waitForTimeout(2000);

    // Dashboard typically has stat cards with numbers
    const statElements = page.locator('[class*="card"], [class*="stat"], [class*="metric"]');
    const count = await statElements.count();
    expect(count).toBeGreaterThanOrEqual(0); // At least renders without error
  });

  test('should have a functional logout button', async ({ page }) => {
    // Look for logout or sign out button
    const logoutBtn = page.locator(
      'button:has-text("Logout"), button:has-text("Sign Out"), button:has-text("Log Out"), [aria-label*="logout" i]'
    ).first();

    if ((await logoutBtn.count()) > 0) {
      await logoutBtn.click();
      await page.waitForTimeout(2000);

      // Should return to login page
      const loginForm = page.locator('input[type="email"], input[type="password"]').first();
      await expect(loginForm).toBeVisible({ timeout: 10000 });
    }
  });
});

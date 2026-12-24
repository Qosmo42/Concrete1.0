/**
 * E2E Test: Sidebar Navigation
 * Tests navigation links, active state, and module accessibility
 */
import { test, expect } from '@playwright/test';
import { adminLogin } from '../helpers/auth';

test.describe('Sidebar Navigation', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60000);
    await adminLogin(page);
    await page.waitForTimeout(1000);
  });

  test('should display sidebar with navigation links', async ({ page }) => {
    const sidebar = page.locator('nav, aside, [role="navigation"]').first();
    await expect(sidebar).toBeVisible({ timeout: 10000 });
  });

  test('should navigate to Patient Leads section', async ({ page }) => {
    const patientLeadsLink = page.locator(
      'a:has-text("Patient"), a:has-text("Patient Leads"), [href*="patient"]'
    ).first();
    await patientLeadsLink.click();
    await page.waitForTimeout(1000);
    // Verify the page loaded — look for a table, search bar, or heading
    const content = page.locator(
      'text=Patient, text=Leads, input[placeholder*="Search" i], table, [class*="patient"]'
    ).first();
    await expect(content).toBeVisible({ timeout: 10000 });
  });

  test('should navigate to Hospitals section', async ({ page }) => {
    const hospitalsLink = page.locator(
      'a:has-text("Hospital"), [href*="hospital"]'
    ).first();
    await hospitalsLink.click();
    await page.waitForTimeout(1000);
    const content = page.locator('text=Hospital').first();
    await expect(content).toBeVisible({ timeout: 10000 });
  });

  test('should navigate to Doctors section', async ({ page }) => {
    const doctorsLink = page.locator(
      'a:has-text("Doctor"), [href*="doctor"]'
    ).first();
    await doctorsLink.click();
    await page.waitForTimeout(1000);
    const content = page.locator('text=Doctor').first();
    await expect(content).toBeVisible({ timeout: 10000 });
  });

  test('should navigate to Dashboard', async ({ page }) => {
    const dashboardLink = page.locator(
      'a:has-text("Dashboard"), [href="#/"]'
    ).first();
    await dashboardLink.click();
    await page.waitForTimeout(1000);
    const content = page.locator('text=Dashboard, text=Overview, text=Analytics').first();
    await expect(content).toBeVisible({ timeout: 10000 });
  });

  test('should navigate to Settings section', async ({ page }) => {
    const settingsLink = page.locator(
      'a:has-text("Settings"), [href*="settings"]'
    ).first();
    await settingsLink.click();
    await page.waitForTimeout(1000);
    const content = page.locator('text=Settings').first();
    await expect(content).toBeVisible({ timeout: 10000 });
  });
});

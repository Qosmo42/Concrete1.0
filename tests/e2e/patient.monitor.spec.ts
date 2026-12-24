import { test, expect } from '@playwright/test';
import { adminLogin } from '../helpers/auth';

test('patient - monitor created patient appears and details match', async ({ page }) => {
  test.setTimeout(60000);

  await adminLogin(page);
  await page.waitForTimeout(1000);

  const patientsLink = page.locator('a:has-text("Patient"), a:has-text("Patients"), [href*="patient"]').first();
  await patientsLink.click();

  // Try to use a search box if available
  const searchInput = page.locator('input[placeholder*="Search" i], input[placeholder*="Search patients" i]').first();
  if (await searchInput.count() > 0) {
    await searchInput.fill('test_case1');
    await page.keyboard.press('Enter');
  }

  const patientRow = page.locator('text=test_case1').first();
  await patientRow.waitFor({ state: 'visible', timeout: 15000 });
  await patientRow.click();

  // Assert email is visible on the details panel/page
  await expect(page.locator('text=nehasp0804@gmail.com').first()).toBeVisible({ timeout: 10000 });
});

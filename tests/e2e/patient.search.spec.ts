// tests/patient.search.spec.ts
import { test, expect } from '@playwright/test';
import { adminLogin } from '../helpers/auth';

test('patient - search for existing patient and verify result', async ({ page }) => {
  test.setTimeout(60000);
  await adminLogin(page);
  // Navigate to Patients page
  const patientsLink = page.locator('a:has-text("Patient"), a:has-text("Patients"), [href*="patient"]').first();
  await patientsLink.click();

  // Assume there is a search input
  const searchInput = page.locator('input[placeholder*="Search" i], input[placeholder*="Search patients" i]').first();
  await expect(searchInput).toBeVisible({ timeout: 5000 });
  await searchInput.fill('test_case1');
  await page.keyboard.press('Enter');

  // Verify that a patient row appears
  const patientRow = page.locator('text=test_case1').first();
  await expect(patientRow).toBeVisible({ timeout: 10000 });
});

// tests/patient.verify.spec.ts
import { test, expect } from '@playwright/test';
import { adminLogin } from '../helpers/auth';

test('patient - verify patient details after creation', async ({ page }) => {
  test.setTimeout(60000);
  await adminLogin(page);
  const patientsLink = page.locator('a:has-text("Patient"), a:has-text("Patients"), [href*="patient"]').first();
  await patientsLink.click();
  // Search for created patient
  const searchInput = page.locator('input[placeholder*="Search" i]').first();
  await searchInput.fill('test_case1');
  await page.keyboard.press('Enter');
  const patientRow = page.locator('text=test_case1').first();
  await expect(patientRow).toBeVisible({ timeout: 5000 });
  // Open details and verify fields
  await patientRow.click();
  await expect(page.locator('text=nehasp0804@gmail.com')).toBeVisible();
});

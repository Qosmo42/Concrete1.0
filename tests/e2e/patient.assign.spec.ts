// tests/patient.assign.spec.ts
import { test, expect } from '@playwright/test';
import { adminLogin } from '../helpers/auth';

test('patient - assign patient to a doctor and verify assignment', async ({ page }) => {
  test.setTimeout(60000);
  await adminLogin(page);
  const patientsLink = page.locator('a:has-text("Patient"), a:has-text("Patients"), [href*="patient"]').first();
  await patientsLink.click();
  const patientRow = page.locator('text=test_case1').first();
  await patientRow.click();
  const assignBtn = page.locator('button:has-text("Assign")').first();
  await assignBtn.click();
  const doctorSelect = page.locator('select[name="doctor"]');
  await doctorSelect.selectOption({ label: 'Dr. Smith' });
  await page.click('button:has-text("Save")');
  // Verify assignment badge appears
  await expect(page.locator('text=Dr. Smith')).toBeVisible({ timeout: 5000 });
});

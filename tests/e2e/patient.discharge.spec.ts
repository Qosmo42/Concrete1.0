// tests/patient.discharge.spec.ts
import { test, expect } from '@playwright/test';
import { adminLogin } from '../helpers/auth';

test('patient - discharge a patient and verify status update', async ({ page }) => {
  test.setTimeout(60000);
  await adminLogin(page);
  const patientsLink = page.locator('a:has-text("Patient"), a:has-text("Patients"), [href*="patient"]').first();
  await patientsLink.click();
  const patientRow = page.locator('text=test_case1').first();
  await patientRow.click();
  const dischargeBtn = page.locator('button:has-text("Discharge")').first();
  await dischargeBtn.click();
  const confirmBtn = page.locator('button:has-text("Confirm")').first();
  await confirmBtn.click();
  await expect(page.locator('text=Discharged')).toBeVisible({ timeout: 5000 });
});

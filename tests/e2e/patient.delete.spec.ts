// tests/patient.delete.spec.ts
import { test, expect } from '@playwright/test';
import { adminLogin } from '../helpers/auth';

test('patient - delete an existing patient', async ({ page }) => {
  test.setTimeout(60000);
  await adminLogin(page);
  // Navigate to Patients page
  const patientsLink = page.locator('a:has-text("Patient"), a:has-text("Patients"), [href*="patient"]').first();
  await patientsLink.click();

  // Locate a patient row (assume test_case1 exists) and open actions menu
  const patientRow = page.locator('text=test_case1').first();
  await patientRow.click();
  const deleteBtn = page.locator('button:has-text("Delete")').first();
  await deleteBtn.click();
  // Confirm deletion in modal
  const confirmBtn = page.locator('button:has-text("Confirm")').first();
  await confirmBtn.click();

  // Verify the patient row is no longer visible
  await expect(page.locator('text=test_case1')).toHaveCount(0);
});

// tests/patient.edit.spec.ts
import { test, expect } from '@playwright/test';
import { adminLogin } from '../helpers/auth';

test('patient - edit existing patient details', async ({ page }) => {
  test.setTimeout(60000);
  await adminLogin(page);
  // Navigate to Patients page
  const patientsLink = page.locator('a:has-text("Patient"), a:has-text("Patients"), [href*="patient"]').first();
  await patientsLink.click();

  // Open a patient row (assume test_case1 exists)
  const patientRow = page.locator('text=test_case1').first();
  await patientRow.click();

  // Click edit button and change a field
  const editBtn = page.locator('button:has-text("Edit")').first();
  await editBtn.click();
  const nameInput = page.locator('input[name="patientName"]').first();
  await nameInput.fill('Edited Patient Name');
  const saveBtn = page.locator('button:has-text("Save")').first();
  await saveBtn.click();

  // Verify the new name appears
  await expect(page.locator('text=Edited Patient Name')).toBeVisible({ timeout: 5000 });
});

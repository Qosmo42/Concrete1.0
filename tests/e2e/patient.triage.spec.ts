// tests/patient.triage.spec.ts
import { test, expect } from '@playwright/test';
import { adminLogin } from '../helpers/auth';

test('patient - triage stage: assign priority and verify', async ({ page }) => {
  test.setTimeout(60000);
  await adminLogin(page);
  const patientsLink = page.locator('a:has-text("Patient"), a:has-text("Patients"), [href*="patient"]').first();
  await patientsLink.click();
  const patientRow = page.locator('text=test_case1').first();
  await patientRow.click();
  // Open triage modal
  const triageBtn = page.locator('button:has-text("Triage")').first();
  await triageBtn.click();
  const prioritySelect = page.locator('select[name="priority"]');
  await prioritySelect.selectOption({ label: 'High' });
  await page.click('button:has-text("Save")');
  // Verify priority badge
  await expect(page.locator('text=High')).toBeVisible({ timeout: 5000 });
});

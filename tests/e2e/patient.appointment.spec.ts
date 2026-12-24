import { test, expect } from '@playwright/test';
import { adminLogin } from '../helpers/auth';

test('patient - schedule appointment and verify', async ({ page }) => {
  test.setTimeout(60000);
  await adminLogin(page);
  // Navigate to Patients page
  const patientsLink = page.locator('a:has-text("Patient"), a:has-text("Patients"), [href*="patient"]').first();
  await patientsLink.click();
  // Find patient row (assume test_case1 exists)
  const patientRow = page.locator('text=test_case1').first();
  await patientRow.click();
  // Click schedule appointment button
  const scheduleBtn = page.locator('button:has-text("Schedule Appointment")').first();
  await scheduleBtn.click();
  // Fill appointment details (date, time)
  await page.fill('input[name="date"]', '2026-06-01');
  await page.fill('input[name="time"]', '10:00 AM');
  const confirmBtn = page.locator('button:has-text("Confirm")').first();
  await confirmBtn.click();
  // Verify appointment appears in list
  const appointmentEntry = page.locator('text=2026-06-01').first();
  await expect(appointmentEntry).toBeVisible({ timeout: 5000 });
});

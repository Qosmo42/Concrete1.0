import { test, expect } from '@playwright/test';
import { adminLogin } from '../helpers/auth';

test('patient - create new intake', async ({ page }) => {
  test.setTimeout(60000);

  await adminLogin(page);
  await page.waitForTimeout(1000);

  const patientsLink = page.locator('a:has-text("Patient"), a:has-text("Patients"), [href*="patient"]').first();
  await patientsLink.click();

  const newIntakeBtn = page.locator('button:has-text("New Intake")').first();
  await newIntakeBtn.waitFor({ state: 'visible', timeout: 10000 });
  await newIntakeBtn.click();

  await page.waitForTimeout(1500);

  const fullNameInput = page.locator('label:has-text("Full Name")').locator('..').locator('input');
  await fullNameInput.waitFor({ state: 'visible', timeout: 8000 });
  await fullNameInput.fill('test_case1');

  const clinicalInput = page.locator('label:has-text("Clinical Interest")').locator('..').locator('input');
  await clinicalInput.fill('General Checkup');

  const nationalityInput = page.locator('label:has-text("Nationality")').locator('..').locator('input');
  await nationalityInput.fill('Indian');

  const emailField = page.locator('label:has-text("Email")').locator('..').locator('input');
  await emailField.fill('nehasp0804@gmail.com');

  const submitBtn = page.locator('button[type="submit"], button:has-text("Onboard Inquiry")');
  await submitBtn.waitFor({ state: 'visible', timeout: 5000 });
  await submitBtn.click();

  await expect(page.locator('text=test_case1').first()).toBeVisible({ timeout: 15000 });
});

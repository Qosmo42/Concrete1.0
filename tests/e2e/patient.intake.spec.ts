// tests/patient.intake.spec.ts
import { test, expect } from '@playwright/test';
import { adminLogin } from '../helpers/auth';

test('patient - intake stage: fill intake form and submit', async ({ page }) => {
  test.setTimeout(60000);
  await adminLogin(page);
  const intakeLink = page.locator('a:has-text("Intake"), [href*="intake"]').first();
  await intakeLink.click();
  // Fill basic info
  await page.fill('input[name="firstName"]', 'Test');
  await page.fill('input[name="lastName"]', 'Patient');
  await page.fill('input[name="email"]', 'test_intake@example.com');
  await page.click('button:has-text("Submit")');
  // Verify success toast
  await expect(page.locator('text=Intake submitted')).toBeVisible({ timeout: 5000 });
});

const { test, expect } = require('@playwright/test');

const transfer = { recipient: 'Amina', amount: 5000, reference: 'TX-001' };

test.beforeEach(async ({ request, page }) => {
  const reset = await request.post('/api/reset');
  expect(reset.ok()).toBeTruthy();
  await page.goto('/');
});

async function submit(page, data) {
  await page.locator('#recipient').fill(data.recipient);
  await page.locator('#amount').fill(String(data.amount));
  await page.locator('#reference').fill(data.reference);
  const response = page.waitForResponse(res =>
    new URL(res.url()).pathname === '/api/transfers' &&
    res.request().method() === 'POST'
  );
  await page.locator('#submit').click();
  return response;
}

test('a valid transfer preserves the amount, recipient and reference end to end', async ({ page }) => {
  const response = await submit(page, transfer);
  expect(response.status()).toBe(201);
  expect(await response.json()).toMatchObject({ ...transfer, status: 'accepted' });
  await expect(page.locator('#result')).toContainText(/accepted/i);
});

test('a new browser session cannot reuse a previously accepted reference', async ({ page, request }) => {
  const prior = await request.post('/api/transfers', { data: transfer });
  expect(prior.status()).toBe(201);
  // A different amount must not bypass the reference uniqueness rule.
  const retry = await submit(page, { ...transfer, amount: 6000 });
  expect(retry.status()).toBe(409);
  await expect(page.locator('#result')).toContainText(/duplicate/i);
});

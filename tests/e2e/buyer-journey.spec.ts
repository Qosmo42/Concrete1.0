import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("buyer can register, browse, reserve and view order", async ({
  page,
}) => {
  const email = `buyer-${randomUUID()}@campusmart.test`;
  const password = "CampusMartTest123!";

  await test.step("Register a buyer account", async () => {
    await page.goto("/register");

    await page.getByLabel("Full name").fill("E2E Buyer");

    await page.getByLabel("Email address").fill(email);

    await page.getByLabel("Account type").selectOption("BUYER");

    await page.getByLabel("Password", {
      exact: true,
    }).fill(password);

    await page.getByLabel("Confirm password").fill(password);

    await page.getByRole("button", {
      name: "Create Account",
      exact: true,
    }).click();

    await expect(page).toHaveURL(/\/account\/?$/, {
      timeout: 30000,
    });
  });

  await test.step("Browse the product catalogue", async () => {
    await page.goto("/products?q=E2E%20Wireless%20Mouse");

    const product = page.locator("article").filter({
      has: page.getByRole("heading", {
        name: "E2E Wireless Mouse",
        exact: true,
      }),
    }).first();

    await expect(product).toBeVisible();

    await product.getByRole("link", {
      name: "View Details",
      exact: true,
    }).click();

    await expect(page).toHaveURL(/\/products\/[a-f0-9-]+/);

    await expect(page.getByRole("heading", {
      name: "E2E Wireless Mouse",
      exact: true,
    })).toBeVisible();
  });

  await test.step("Reserve a product", async () => {
    const reserveButton = page.getByRole("button", {
      name: "Reserve Now",
      exact: true,
    });

    await expect(reserveButton).toBeEnabled({
      timeout: 30000,
    });

    await reserveButton.click();

    await expect(page).toHaveURL(
      /\/account\/orders\/[a-f0-9-]+/,
      { timeout: 30000 }
    );

    await expect(
      page.getByText("E2E Wireless Mouse", {
        exact: true,
      }).first()
    ).toBeVisible();
  });

  await test.step("View reservation in order history", async () => {
    const orderPath = new URL(page.url()).pathname;

    await page.goto("/account/orders");

    const orderLink = page.locator(
      `a[href="${orderPath}"]`
    ).first();

    await expect(orderLink).toBeVisible();

    await orderLink.click();

    await expect(page).toHaveURL(
      new RegExp(`${orderPath}$`)
    );

    await expect(
      page.getByText("E2E Wireless Mouse", {
        exact: true,
      }).first()
    ).toBeVisible();
  });
});
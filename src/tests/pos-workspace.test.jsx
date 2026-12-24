import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import PosWorkspace from "@/components/pos/pos-workspace";
import { CartProvider } from "@/context/cart-context";
import { PreferencesProvider } from "@/context/preferences-context";
import { formatCurrency } from "@/lib/currency";

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: pushMock }) }));

const category = { id: "cat-1", name: "Electronics", nameAr: "إلكترونيات" };
const product = {
  id: "p-1",
  name: "Desk lamp",
  nameAr: "مصباح مكتب",
  sku: "LAMP-1",
  barcode: "7290012345",
  categoryId: category.id,
  category,
  priceMinor: 1250,
  stockQuantity: 2,
  isActive: true,
};

function response(data, status = 200) {
  return { ok: status < 400, status, json: async () => data };
}

function renderPos() {
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (options.method === "POST") {
      return response({
        sale: { id: "sale-1", invoiceNumber: "NQ-20261220-0001" },
        replayed: false,
      }, 201);
    }
    if (typeof url !== "string") return response({ products: [product], total: 1 });
    if (url.startsWith("/api/products")) return response({ products: [product], total: 1 });
    if (url === "/api/categories") return response({ categories: [category] });
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  pushMock.mockReset();
  render(<PreferencesProvider><CartProvider><PosWorkspace /></CartProvider></PreferencesProvider>);
  return fetchMock;
}

describe("POS catalog and transactional checkout workflow", () => {
  it("adds and merges products, enforces stock, applies discounts, and completes cash checkout", async () => {
    const user = userEvent.setup();
    const fetchMock = renderPos();

    await user.click(await screen.findByRole("button", { name: "Add to cart: Desk lamp" }));
    await user.click(screen.getByRole("button", { name: "Add to cart: Desk lamp" }));
    const quantity = screen.getByRole("textbox", { name: "Stock quantity: Desk lamp" });
    expect(quantity).toHaveValue("2");
    expect(screen.getByRole("button", { name: "Increase quantity: Desk lamp" })).toBeDisabled();

    await user.selectOptions(screen.getByRole("combobox", { name: "Discount" }), "AMOUNT");
    await user.type(screen.getByRole("textbox", { name: "Discount value" }), "5.00");
    expect(screen.getByText(formatCurrency(2000))).toBeInTheDocument();

    await user.selectOptions(screen.getByRole("combobox", { name: "Discount" }), "PERCENTAGE");
    await user.type(screen.getByRole("textbox", { name: "Discount value" }), "12.5");
    expect(screen.getByText(formatCurrency(2187))).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Checkout" }));
    const dialog = screen.getByRole("dialog", { name: "Complete sale" });
    expect(within(dialog).getByText("Desk lamp")).toBeInTheDocument();
    const received = within(dialog).getByRole("textbox", { name: "Amount received" });
    await user.clear(received);
    await user.type(received, "25.00");
    expect(within(dialog).getByText(formatCurrency(313))).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Confirm sale" }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/invoices/sale-1?completed=1"));
    const checkout = JSON.parse(fetchMock.mock.calls.find(([, options]) => options?.method === "POST")[1].body);
    expect(checkout).toMatchObject({
      items: [{ productId: "p-1", quantity: 2, expectedPriceMinor: 1250 }],
      discountType: "PERCENTAGE",
      discountValue: 1250,
      paymentMethod: "CASH",
      amountReceivedMinor: 2500,
    });
    expect(checkout.checkoutRequestId).toMatch(/^[0-9a-f-]{36}$/i);
    await waitFor(() => expect(screen.getByText("Your cart is empty")).toBeInTheDocument());
  });

  it("rejects insufficient cash locally without posting or clearing the cart", async () => {
    const user = userEvent.setup();
    const fetchMock = renderPos();
    await user.click(await screen.findByRole("button", { name: "Add to cart: Desk lamp" }));
    await user.click(screen.getByRole("button", { name: "Checkout" }));
    const dialog = screen.getByRole("dialog", { name: "Complete sale" });
    await user.clear(within(dialog).getByRole("textbox", { name: "Amount received" }));
    await user.type(within(dialog).getByRole("textbox", { name: "Amount received" }), "1.00");
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Enter a valid amount received.");
    expect(within(dialog).getByRole("button", { name: "Confirm sale" })).toBeDisabled();
    expect(fetchMock.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true);
    expect(screen.getByRole("textbox", { name: "Stock quantity: Desk lamp" })).toHaveValue("1");
  });

  it("adds an exact barcode match from the search keyboard workflow", async () => {
    const user = userEvent.setup();
    renderPos();
    const search = await screen.findByRole("searchbox", { name: "Search products or scan SKU/barcode" });
    await user.type(search, "7290012345{Enter}");
    expect(screen.getByRole("textbox", { name: "Stock quantity: Desk lamp" })).toHaveValue("1");
  });
});

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProductManager from "@/components/products/product-manager";
import { PreferencesProvider } from "@/context/preferences-context";
import { preferenceStoragePrefix } from "@/config/preferences";

const category = { id: "cat-1", name: "Electronics", nameAr: "إلكترونيات" };
const initialProducts = [
  {
    id: "p-1",
    name: "Desk lamp",
    nameAr: "مصباح مكتب",
    sku: "LAMP-1",
    barcode: "7290012345",
    description: "Adjustable LED lamp",
    categoryId: category.id,
    category,
    priceMinor: 1250,
    stockQuantity: 4,
    isActive: true,
    createdAt: "2026-12-01T10:00:00.000Z",
  },
  {
    id: "p-2",
    name: "Wireless mouse",
    nameAr: "فأرة لاسلكية",
    sku: "MOUSE-1",
    barcode: null,
    description: null,
    categoryId: category.id,
    category,
    priceMinor: 2499,
    stockQuantity: 18,
    isActive: true,
    createdAt: "2026-12-02T10:00:00.000Z",
  },
  {
    id: "p-3",
    name: "Old keyboard",
    nameAr: "لوحة مفاتيح قديمة",
    sku: "KEY-OLD",
    barcode: null,
    description: null,
    categoryId: category.id,
    category,
    priceMinor: 990,
    stockQuantity: 0,
    isActive: false,
    createdAt: "2026-12-03T10:00:00.000Z",
  },
];

function response(data, status = 200) {
  return { ok: status < 400, status, json: async () => data };
}

function setupFetch() {
  let products = [...initialProducts];
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (typeof url !== "string") return response({ products, total: products.length });
    if (url === "/api/categories") return response({ categories: [category] });
    if (url === "/api/products" && options.method === "POST") {
      const body = JSON.parse(options.body);
      const product = {
        ...body,
        id: "p-created",
        category,
        createdAt: "2026-12-04T10:00:00.000Z",
      };
      products = [product, ...products];
      return response({ product }, 201);
    }
    if (url.startsWith("/api/products")) return response({ products, total: products.length });
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderManager() {
  return render(<PreferencesProvider><ProductManager /></PreferencesProvider>);
}

describe("product manager", () => {
  beforeEach(() => setupFetch());

  it("searches and filters products and switches between table and cards", async () => {
    const user = userEvent.setup();
    renderManager();
    expect(await screen.findByText("Desk lamp")).toBeInTheDocument();
    expect(screen.getByText("Wireless mouse")).toBeInTheDocument();
    expect(screen.queryByText("Old keyboard")).not.toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Search name, SKU, or barcode" }), "729001");
    expect(screen.getByRole("button", { name: "View details: Desk lamp" })).toBeInTheDocument();
    expect(screen.queryByText("Wireless mouse")).not.toBeInTheDocument();

    await user.clear(screen.getByRole("searchbox", { name: "Search name, SKU, or barcode" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by stock" }), "low");
    expect(screen.getByText("Desk lamp")).toBeInTheDocument();
    expect(screen.queryByText("Wireless mouse")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by stock" }), "all");
    await user.click(screen.getByRole("button", { name: "Card view" }));
    expect(screen.getByRole("button", { name: "Table view" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "View details: Wireless mouse" })).toBeInTheDocument();
  });

  it("opens details and validates then creates a localized product", async () => {
    const user = userEvent.setup();
    const fetchMock = globalThis.fetch;
    renderManager();
    await screen.findByText("Desk lamp");
    await user.click(screen.getByRole("button", { name: "View details: Desk lamp" }));
    expect(screen.getByRole("dialog", { name: "Product details" })).toBeInTheDocument();
    expect(within(screen.getByRole("dialog", { name: "Product details" })).getByText("7290012345")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close dialog" }));

    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(screen.getByRole("dialog", { name: "Add product" })).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: /^Product name/ }), "New scale");
    await user.type(screen.getByRole("textbox", { name: /^Arabic product name/ }), "ميزان جديد");
    await user.type(screen.getByRole("textbox", { name: /^SKU/ }), "SCALE-NEW");
    await user.selectOptions(screen.getByRole("combobox", { name: /^Category/ }), category.id);
    await user.type(screen.getByRole("textbox", { name: /^Selling price/ }), "0.00");
    await user.click(screen.getByRole("button", { name: "Save product" }));
    expect(await screen.findByText("Enter a positive price with up to two decimal places.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith("/api/products", expect.objectContaining({ method: "POST" }));

    const price = screen.getByRole("textbox", { name: /^Selling price/ });
    await user.clear(price);
    await user.type(price, "12.50");
    await user.click(screen.getByRole("button", { name: "Save product" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/products", expect.objectContaining({ method: "POST" })));
    expect(await screen.findByText("New scale")).toBeInTheDocument();
    const createCall = fetchMock.mock.calls.find(([url, options]) => url === "/api/products" && options?.method === "POST");
    expect(JSON.parse(createCall[1].body).priceMinor).toBe(1250);
  });

  it("renders Arabic labels and applies RTL when the stored language is Arabic", async () => {
    localStorage.setItem(`${preferenceStoragePrefix}language`, "ar");
    renderManager();
    expect(await screen.findByRole("heading", { name: "كتالوج المنتجات" })).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement.dir).toBe("rtl"));
    expect(screen.getByText("مصباح مكتب")).toBeInTheDocument();
  });
});

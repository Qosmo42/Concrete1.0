import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const databaseDescribe = process.env.NOQTA_RUN_DB_TESTS === "1" ? describe : describe.skip;
let prisma;
let productRoutes;
let productItemRoutes;
let categoryId;
const uniqueToken = `T2-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`.toUpperCase();
const skuPrefix = `${uniqueToken}-`;
const categoryKey = `task02-${uniqueToken.toLowerCase()}`;

function request(url, body) {
  return {
    url: `http://localhost${url}`,
    json: async () => body,
  };
}

databaseDescribe("product route handlers against the dedicated test database", () => {
  beforeAll(async () => {
    const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
    if (
      databaseUrl.protocol !== "postgresql:" ||
      databaseUrl.hostname !== "127.0.0.1" ||
      databaseUrl.port !== "55433" ||
      databaseUrl.pathname !== "/noqta_test"
    ) {
      throw new Error("Database integration tests require the dedicated local noqta_test database.");
    }

    ({ prisma } = await import("@/server/db"));
    productRoutes = await import("@/app/api/products/route");
    productItemRoutes = await import("@/app/api/products/[id]/route");
    const category = await prisma.category.create({
      data: {
        name: `Task 02 ${uniqueToken}`,
        nameAr: `اختبار ${uniqueToken}`,
        nameNormalized: categoryKey,
      },
    });
    categoryId = category.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.product.deleteMany({ where: { sku: { startsWith: skuPrefix } } });
    if (categoryId) await prisma.category.delete({ where: { id: categoryId } });
    await prisma.$disconnect();
  });

  it("creates, reads, validates uniqueness, updates, searches, and soft-deactivates products", async () => {
    const barcode = `T2${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
    const initialData = {
      name: "Integration product",
      nameAr: "منتج اختبار",
      sku: `${skuPrefix}MAIN`,
      barcode,
      description: "Created by the isolated database integration test.",
      categoryId,
      priceMinor: 1250,
      stockQuantity: 4,
    };

    const createdResponse = await productRoutes.POST(request("/api/products", initialData));
    expect(createdResponse.status).toBe(201);
    const { product: created } = await createdResponse.json();
    expect(created).toMatchObject({ sku: initialData.sku, priceMinor: 1250, stockQuantity: 4, isActive: true });

    const duplicateSku = await productRoutes.POST(request("/api/products", { ...initialData, barcode: null }));
    expect(duplicateSku.status).toBe(409);
    expect(await duplicateSku.json()).toMatchObject({ error: "duplicate_sku" });

    const duplicateBarcode = await productRoutes.POST(request("/api/products", {
      ...initialData,
      sku: `${skuPrefix}SECOND`,
    }));
    expect(duplicateBarcode.status).toBe(409);
    expect(await duplicateBarcode.json()).toMatchObject({ error: "duplicate_barcode" });

    const invalid = await productRoutes.POST(request("/api/products", { ...initialData, priceMinor: 0 }));
    expect(invalid.status).toBe(400);

    const detailResponse = await productItemRoutes.GET(request(`/api/products/${created.id}`), {
      params: Promise.resolve({ id: created.id }),
    });
    expect(detailResponse.status).toBe(200);
    expect((await detailResponse.json()).product.id).toBe(created.id);

    const updateResponse = await productItemRoutes.PATCH(
      request(`/api/products/${created.id}`, { name: "Updated integration product", priceMinor: 1799 }),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(updateResponse.status).toBe(200);
    expect((await updateResponse.json()).product).toMatchObject({ name: "Updated integration product", priceMinor: 1799 });

    const listResponse = await productRoutes.GET(request(`/api/products?search=${encodeURIComponent(initialData.sku)}&status=all`));
    expect((await listResponse.json()).products.map((item) => item.id)).toContain(created.id);

    const deactivateResponse = await productItemRoutes.DELETE(request(`/api/products/${created.id}`), {
      params: Promise.resolve({ id: created.id }),
    });
    expect(deactivateResponse.status).toBe(200);
    expect((await deactivateResponse.json()).product.isActive).toBe(false);

    const activeList = await productRoutes.GET(request(`/api/products?search=${encodeURIComponent(initialData.sku)}&status=active`));
    expect((await activeList.json()).products).toHaveLength(0);

    const inactiveList = await productRoutes.GET(request(`/api/products?search=${encodeURIComponent(initialData.sku)}&status=inactive`));
    expect((await inactiveList.json()).products.map((item) => item.id)).toContain(created.id);

    const categoriesResponse = await (await import("@/app/api/categories/route")).GET();
    expect((await categoriesResponse.json()).categories.map((item) => item.id)).toContain(categoryId);
  });
});

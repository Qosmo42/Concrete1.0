import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterAll,
  vi,
} from "vitest";

import { config } from "dotenv";
import { randomUUID } from "node:crypto";

vi.mock("server-only", () => ({}));

let prisma: typeof import("@/lib/prisma").prisma;
let orders: typeof import("@/lib/orders");

const buyerId = randomUUID();
const secondBuyerId = randomUUID();
const ownerId = randomUUID();
const vendorId = randomUUID();
const categoryId = randomUUID();
const productId = randomUUID();

beforeAll(async () => {
  const loaded = config({
    path: ".env.test",
    override: true,
  });

  const url = loaded.parsed?.DATABASE_URL;

  if (
    !url ||
    new URL(url).pathname !== "/campusmart_test"
  ) {
    throw new Error("Unsafe test database configuration.");
  }

  process.env.DATABASE_URL = url;

  prisma = (await import("@/lib/prisma")).prisma;
  orders = await import("@/lib/orders");

  const database = await prisma.$queryRaw<
    { name: string }[]
  >`SELECT current_database() AS name`;

  if (database[0]?.name !== "campusmart_test") {
    throw new Error("Incorrect database connection.");
  }

  await prisma.user.createMany({
    data: [
      {
        id: buyerId,
        name: "Test Buyer",
        email: `${buyerId}@test.local`,
        passwordHash: "test-only",
        role: "BUYER",
      },
      {
        id: secondBuyerId,
        name: "Second Buyer",
        email: `${secondBuyerId}@test.local`,
        passwordHash: "test-only",
        role: "BUYER",
      },
      {
        id: ownerId,
        name: "Test Vendor",
        email: `${ownerId}@test.local`,
        passwordHash: "test-only",
        role: "VENDOR",
      },
    ],
  });

  await prisma.vendor.create({
    data: {
      id: vendorId,
      ownerId,
      name: "Integration Test Store",
      slug: `test-${vendorId}`,
      description: "Test store",
      status: "APPROVED",
    },
  });

  await prisma.category.create({
    data: {
      id: categoryId,
      name: "Test Category",
      slug: `test-${categoryId}`,
      path: `test-${categoryId}`,
    },
  });

  await prisma.product.create({
    data: {
      id: productId,
      vendorId,
      categoryId,
      title: "Integration Test Product",
      description: "Product for reservation testing.",
      priceCents: 150000,
      stock: 5,
      status: "PUBLISHED",
    },
  });
});

beforeEach(async () => {
  await prisma.orderItem.deleteMany({
    where: { productId },
  });

  await prisma.order.deleteMany({
    where: {
      userId: { in: [buyerId, secondBuyerId] },
    },
  });

  await prisma.product.update({
    where: { id: productId },
    data: {
      stock: 5,
      status: "PUBLISHED",
    },
  });
});

afterAll(async () => {
  if (prisma) {
    await prisma.$disconnect();
  }
});

async function getStock() {
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productId },
  });

  return product.stock;
}

describe("Reservation database integration", () => {
  it("creates an order and decreases stock", async () => {
    const result = await orders.createReservation({
      userId: buyerId,
      productId,
      quantity: 2,
    });

    expect(result.status).toBe("RESERVED");
    expect(result.totalCents).toBe(300000);
    expect(result.remainingStock).toBe(3);
    expect(await getStock()).toBe(3);

    const order = await prisma.order.findUniqueOrThrow({
      where: { id: result.orderId },
      include: { items: true },
    });

    expect(order.items).toHaveLength(1);
    expect(order.items[0].quantity).toBe(2);
  });

  it("rejects insufficient stock", async () => {
    await expect(
      orders.createReservation({
        userId: buyerId,
        productId,
        quantity: 6,
      })
    ).rejects.toThrow("Insufficient stock");

    expect(await getStock()).toBe(5);
  });

  it("rejects invalid reservation quantities", async () => {
    await expect(
      orders.createReservation({
        userId: buyerId,
        productId,
        quantity: 0,
      })
    ).rejects.toThrow("Reservation quantity");

    expect(await getStock()).toBe(5);
  });

  it("rejects unpublished products", async () => {
    await prisma.product.update({
      where: { id: productId },
      data: { status: "DRAFT" },
    });

    await expect(
      orders.createReservation({
        userId: buyerId,
        productId,
        quantity: 1,
      })
    ).rejects.toThrow("Insufficient stock");

    expect(await getStock()).toBe(5);
  });

  it("prevents overselling during concurrent reservations", async () => {
    await prisma.product.update({
      where: { id: productId },
      data: { stock: 1 },
    });

    const results = await Promise.allSettled([
      orders.createReservation({
        userId: buyerId,
        productId,
        quantity: 1,
      }),
      orders.createReservation({
        userId: secondBuyerId,
        productId,
        quantity: 1,
      }),
    ]);

    const successful = results.filter(
      (result) => result.status === "fulfilled"
    );

    const rejected = results.filter(
      (result) => result.status === "rejected"
    );

    expect(successful).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(await getStock()).toBe(0);

    const orderCount = await prisma.order.count({
      where: {
        userId: { in: [buyerId, secondBuyerId] },
      },
    });

    expect(orderCount).toBe(1);

    console.log("CONCURRENCY TEST:", {
      initialStock: 1,
      simultaneousRequests: 2,
      successfulReservations: successful.length,
      rejectedReservations: rejected.length,
      finalStock: await getStock(),
      ordersCreated: orderCount,
    });
  });

  it("restores stock when an order is cancelled", async () => {
    const result = await orders.createReservation({
      userId: buyerId,
      productId,
      quantity: 2,
    });

    await orders.cancelBuyerOrder(
      buyerId,
      result.orderId
    );

    expect(await getStock()).toBe(5);

    const order = await prisma.order.findUniqueOrThrow({
      where: { id: result.orderId },
    });

    expect(order.status).toBe("CANCELLED");
  });

  it("prevents another buyer from cancelling an order", async () => {
    const result = await orders.createReservation({
      userId: buyerId,
      productId,
      quantity: 1,
    });

    await expect(
      orders.cancelBuyerOrder(
        secondBuyerId,
        result.orderId
      )
    ).rejects.toThrow("cannot be cancelled");

    expect(await getStock()).toBe(4);
  });

  it("prevents double cancellation and stock inflation", async () => {
    const result = await orders.createReservation({
      userId: buyerId,
      productId,
      quantity: 1,
    });

    await orders.cancelBuyerOrder(
      buyerId,
      result.orderId
    );

    await expect(
      orders.cancelBuyerOrder(
        buyerId,
        result.orderId
      )
    ).rejects.toThrow("cannot be cancelled");

    expect(await getStock()).toBe(5);
  });
});
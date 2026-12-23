import { config } from "dotenv";
import { faker } from "@faker-js/faker";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const loaded = config({
  path: ".env.production.remote",
  override: true,
});

if (loaded.error) throw loaded.error;

faker.seed(337);

const connectionString = loaded.parsed?.DIRECT_URL;

if (!connectionString) {
  throw new Error("DIRECT_URL is missing.");
}

const databaseUrl = new URL(connectionString);

if (
  databaseUrl.pathname !== "/neondb" ||
  !databaseUrl.hostname.endsWith(".neon.tech") ||
  databaseUrl.hostname.includes("-pooler")
) {
  throw new Error(
    "Expected a direct Neon production connection."
  );
}

const adapter = new PrismaPg({
  connectionString,
  max: 5,
});

const prisma = new PrismaClient({ adapter });

const SEED_PASSWORD = loaded.parsed?.SEED_PASSWORD;
const ADMIN_SEED_PASSWORD =
  loaded.parsed?.ADMIN_SEED_PASSWORD;

function validatePassword(
  value: string | undefined,
  name: string
): string {
  if (
    !value ||
    value.length < 16 ||
    Buffer.byteLength(value, "utf8") > 72
  ) {
    throw new Error(
      `${name} must contain at least 16 characters and at most 72 bytes.`
    );
  }

  return value;
}

const demoPassword = validatePassword(
  SEED_PASSWORD,
  "SEED_PASSWORD"
);

const adminPassword = validatePassword(
  ADMIN_SEED_PASSWORD,
  "ADMIN_SEED_PASSWORD"
);

if (demoPassword === adminPassword) {
  throw new Error(
    "Administrator and demo passwords must differ."
  );
}

const categoryGroups = [
  {
    name: "Books",
    slug: "books",
    children: [
      ["Engineering", "engineering"],
      ["Computer Science", "computer-science"],
      ["Mathematics", "mathematics"],
      ["Business", "business"],
    ],
  },
  {
    name: "Electronics",
    slug: "electronics",
    children: [
      ["Laptops", "laptops"],
      ["Accessories", "accessories"],
      ["Chargers", "chargers"],
      ["Headphones", "headphones"],
    ],
  },
  {
    name: "Stationery",
    slug: "stationery",
    children: [
      ["Notebooks", "notebooks"],
      ["Pens", "pens"],
      ["Art Supplies", "art-supplies"],
      ["Calculators", "calculators"],
    ],
  },
  {
    name: "Clothing",
    slug: "clothing",
    children: [
      ["Hoodies", "hoodies"],
      ["T-Shirts", "t-shirts"],
      ["Bags", "bags"],
      ["Shoes", "shoes"],
    ],
  },
];

const productNames: Record<string, string[]> = {
  books: [
    "Calculus Textbook",
    "Programming Fundamentals",
    "Engineering Mechanics",
    "Database Systems",
    "Business Management",
    "Computer Networks",
  ],
  electronics: [
    "Wireless Mouse",
    "USB-C Charger",
    "Bluetooth Headphones",
    "Mechanical Keyboard",
    "Laptop Stand",
    "Portable Power Bank",
  ],
  stationery: [
    "Notebook Set",
    "Scientific Calculator",
    "Drawing Kit",
    "Highlighter Set",
    "Ballpoint Pen Pack",
    "Study Planner",
  ],
  clothing: [
    "University Hoodie",
    "Campus T-Shirt",
    "Student Backpack",
    "Sports Shoes",
    "Casual Jacket",
    "Laptop Bag",
  ],
};

async function main() {
  console.log("Starting CampusMart database seeding...");

  // Prevent accidental duplicate seeding.
  const existingUsers = await prisma.user.count();

  if (existingUsers > 0) {
    throw new Error(
      "Database already contains users. Seeding stopped."
    );
  }

  const passwordHash = await bcrypt.hash(
    demoPassword,
    12
  );

  const adminPasswordHash = await bcrypt.hash(
    adminPassword,
    12
  );

  await prisma.$transaction(
    async (db) => {
      // 1. Create administrator.
      await db.user.create({
        data: {
          name: "CampusMart Administrator",
          email: "admin@campusmart.test",
          passwordHash: adminPasswordHash,
          role: "ADMIN",
        },
      });

      // 2. Create 449 buyers.
      const buyers = await db.user.createManyAndReturn({
        data: Array.from({ length: 449 }, (_, i) => ({
          name: faker.person.fullName(),
          email: `buyer${i + 1}@campusmart.test`,
          passwordHash,
          role: "BUYER" as const,
        })),
      });

      // 3. Create 50 vendor accounts.
      const vendorUsers =
        await db.user.createManyAndReturn({
          data: Array.from({ length: 50 }, (_, i) => ({
            name: faker.person.fullName(),
            email: `vendor${i + 1}@campusmart.test`,
            passwordHash,
            role: "VENDOR" as const,
          })),
        });

      console.log("Created 500 users.");

      // 4. Create vendor storefronts.
      const vendors =
        await db.vendor.createManyAndReturn({
          data: vendorUsers.map((user, i) => ({
            ownerId: user.id,
            name: `${faker.company.name()} Campus Store`,
            slug: `campus-store-${i + 1}`,
            description: faker.company.catchPhrase(),
            status: "APPROVED" as const,
          })),
        });

      console.log("Created 50 vendors.");

      // 5. Create hierarchical categories.
      const categories: {
        id: string;
        group: string;
      }[] = [];

      for (const group of categoryGroups) {
        const parent = await db.category.create({
          data: {
            name: group.name,
            slug: group.slug,
            path: group.slug,
          },
        });

        for (const [name, slug] of group.children) {
          const child = await db.category.create({
            data: {
              parentId: parent.id,
              name,
              slug,
              path: `${group.slug}/${slug}`,
            },
          });

          categories.push({
            id: child.id,
            group: group.slug,
          });
        }
      }

      console.log("Created 20 categories.");

      // 6. Create 2,000 products.
      const products =
        await db.product.createManyAndReturn({
          data: Array.from({ length: 2000 }, (_, i) => {
            const category =
              faker.helpers.arrayElement(categories);

            const name = faker.helpers.arrayElement(
              productNames[category.group]
            );

            return {
              vendorId: vendors[i % vendors.length].id,
              categoryId: category.id,
              title: `${name} - ${faker.commerce.productAdjective()}`,
              description:
                faker.commerce.productDescription(),
              priceCents:
                faker.number.int({
                  min: 100,
                  max: 25000,
                }) * 100,
              stock: faker.number.int({
                min: 0,
                max: 100,
              }),
              status: "PUBLISHED" as const,
            };
          }),
        });

      console.log("Created 2,000 products.");

      // 7. Create product image references.
      await db.productImage.createMany({
        data: products.map((product) => ({
          productId: product.id,
          url: "/images/product-placeholder.svg",
          alt: product.title,
          position: 0,
        })),
      });

      console.log(
        "Created 2,000 product image references."
      );

      // 8. Prepare historical orders.
      const orderPlans = Array.from(
        { length: 5000 },
        () => {
          const buyer =
            faker.helpers.arrayElement(buyers);

          const selectedProducts =
            faker.helpers.arrayElements(products, 2);

          const items = selectedProducts.map(
            (product) => ({
              productId: product.id,
              quantity: faker.number.int({
                min: 1,
                max: 3,
              }),
              unitPriceCents: product.priceCents,
            })
          );

          const totalCents = items.reduce(
            (sum, item) =>
              sum + item.quantity * item.unitPriceCents,
            0
          );

          return {
            userId: buyer.id,
            totalCents,
            items,
          };
        }
      );

      const reviewCandidates = new Map<
        string,
        {
          userId: string;
          productId: string;
        }
      >();

      // Insert orders in manageable batches.
      for (
        let start = 0;
        start < orderPlans.length;
        start += 250
      ) {
        const batch = orderPlans.slice(
          start,
          start + 250
        );

        const prepared = batch.map((plan) => ({
          ...plan,
          id: faker.string.uuid(),
          createdAt: faker.date.past({
            years: 1,
            refDate: "2026-12-17T00:00:00Z",
          }),
        }));

        await db.order.createMany({
          data: prepared.map((plan) => ({
            id: plan.id,
            userId: plan.userId,
            totalCents: plan.totalCents,
            status: "COMPLETED" as const,
            createdAt: plan.createdAt,
          })),
        });

        await db.orderItem.createMany({
          data: prepared.flatMap((plan) =>
            plan.items.map((item) => ({
              orderId: plan.id,
              ...item,
            }))
          ),
        });

        for (const plan of prepared) {
          for (const item of plan.items) {
            const key =
              `${plan.userId}:${item.productId}`;

            reviewCandidates.set(key, {
              userId: plan.userId,
              productId: item.productId,
            });
          }
        }
      }

      console.log(
        "Created 5,000 orders and 10,000 order items."
      );

      // 9. Create reviews from completed orders only.
      const selectedReviews =
        faker.helpers.arrayElements(
          [...reviewCandidates.values()],
          1000
        );

      await db.review.createMany({
        data: selectedReviews.map((candidate) => ({
          ...candidate,
          rating: faker.number.int({
            min: 1,
            max: 5,
          }),
          comment: faker.lorem.sentence(),
        })),
      });

      console.log("Created 1,000 reviews.");

      // 10. Create unique wishlist entries.
      const wishlist = new Map<
        string,
        {
          userId: string;
          productId: string;
        }
      >();

      while (wishlist.size < 2000) {
        const buyer =
          faker.helpers.arrayElement(buyers);

        const product =
          faker.helpers.arrayElement(products);

        wishlist.set(
          `${buyer.id}:${product.id}`,
          {
            userId: buyer.id,
            productId: product.id,
          }
        );
      }

      await db.wishlist.createMany({
        data: [...wishlist.values()],
      });

      console.log("Created 2,000 wishlist entries.");
    },
    {
      maxWait: 10000,
      timeout: 180000,
    }
  );

  console.log(
    "CampusMart database seeded successfully!"
  );
}

main()
  .catch((error) => {
    console.error("Database seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
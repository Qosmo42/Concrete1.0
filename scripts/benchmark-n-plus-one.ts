import dotenv from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  PrismaClient,
  Prisma,
} from "../src/generated/prisma/client";
import { performance } from "node:perf_hooks";

dotenv.config({ path: ".env.local" });
dotenv.config();

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not configured.");
}

const adapter = new PrismaPg({
  connectionString,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

const prisma = new PrismaClient({
  adapter,
  log: [
    {
      emit: "event",
      level: "query",
    },
  ],
});

let queryCount = 0;

prisma.$on("query", () => {
  queryCount++;
});

const PAGE_SIZE = 12;

const where: Prisma.ProductWhereInput = {
  status: "PUBLISHED",
  vendor: {
    status: "APPROVED",
  },
};

const orderBy: Prisma.ProductOrderByWithRelationInput[] = [
  { priceCents: "asc" },
  { id: "asc" },
];

// Unoptimized N+1 approach
async function unoptimizedQuery() {
  const total = await prisma.product.count({
    where,
  });

  const products = await prisma.product.findMany({
    where,
    orderBy,
    take: PAGE_SIZE,
  });

  const results = [];

  for (const product of products) {
    const vendor = await prisma.vendor.findUnique({
      where: {
        id: product.vendorId,
      },
      select: {
        name: true,
        slug: true,
      },
    });

    const category = await prisma.category.findUnique({
      where: {
        id: product.categoryId,
      },
      select: {
        name: true,
        path: true,
      },
    });

    const images = await prisma.productImage.findMany({
      where: {
        productId: product.id,
      },
      orderBy: {
        position: "asc",
      },
      take: 1,
    });

    results.push({
      ...product,
      vendor,
      category,
      images,
    });
  }

  return {
    total,
    products: results,
  };
}

// Optimized batched approach
async function optimizedQuery() {
  const total = await prisma.product.count({
    where,
  });

  const products = await prisma.product.findMany({
    where,
    orderBy,
    take: PAGE_SIZE,
    include: {
      vendor: {
        select: {
          name: true,
          slug: true,
        },
      },
      category: {
        select: {
          name: true,
          path: true,
        },
      },
      images: {
        orderBy: {
          position: "asc",
        },
        take: 1,
      },
    },
  });

  return {
    total,
    products,
  };
}

async function measure(
  name: string,
  operation: typeof unoptimizedQuery
) {
  queryCount = 0;

  const start = performance.now();

  const result = await operation();

  const duration = performance.now() - start;

  return {
    approach: name,
    queries: queryCount,
    durationMs: Number(duration.toFixed(3)),
    products: result.products.length,
    total: result.total,
  };
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);

  return sorted[Math.floor(sorted.length / 2)];
}

async function main() {
  console.log("\n====================================");
  console.log(" CAMPUSMART N+1 QUERY BENCHMARK");
  console.log("====================================\n");

  // Warm up the database connection and both approaches.
  const unoptimizedData = await unoptimizedQuery();
  const optimizedData = await optimizedQuery();

  if (
    JSON.stringify(unoptimizedData) !==
    JSON.stringify(optimizedData)
  ) {
    throw new Error(
      "Benchmark approaches returned different results."
    );
  }

  console.log("Result equivalence: PASSED");

  const beforeResults = [];
  const afterResults = [];

  for (let run = 1; run <= 5; run++) {
    console.log(`\nBenchmark run ${run}`);

    // Alternate execution order to reduce ordering bias.
    const before = run % 2 === 1
      ? await measure("Unoptimized", unoptimizedQuery)
      : null;

    const after = await measure(
      "Optimized",
      optimizedQuery
    );

    const completedBefore =
      before ??
      await measure("Unoptimized", unoptimizedQuery);

    beforeResults.push(completedBefore);
    afterResults.push(after);

    console.table([completedBefore, after]);
  }

  const beforeQueries = median(
    beforeResults.map((result) => result.queries)
  );

  const afterQueries = median(
    afterResults.map((result) => result.queries)
  );

  const beforeTime = median(
    beforeResults.map((result) => result.durationMs)
  );

  const afterTime = median(
    afterResults.map((result) => result.durationMs)
  );

  const queryReduction =
    ((beforeQueries - afterQueries) / beforeQueries) * 100;

  const timeReduction =
    ((beforeTime - afterTime) / beforeTime) * 100;

  console.log("\n========== FINAL RESULTS ==========\n");

  console.table([
    {
      approach: "Unoptimized",
      queries: beforeQueries,
      medianDurationMs: beforeTime,
    },
    {
      approach: "Optimized",
      queries: afterQueries,
      medianDurationMs: afterTime,
    },
  ]);

  console.log(
    `Query count reduction: ${queryReduction.toFixed(2)}%`
  );

  console.log(
    `Duration reduction: ${timeReduction.toFixed(2)}%`
  );

  console.log(
    `Duration speedup: ${(beforeTime / afterTime).toFixed(2)}x`
  );

  console.log("\nBenchmark completed successfully.");
}

main()
  .catch((error) => {
    console.error("Benchmark failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
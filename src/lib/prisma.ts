import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const SLOW_QUERY_THRESHOLD_MS = 100;

function createPrismaClient() {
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

  const client = new PrismaClient({
    adapter,
    log:
      process.env.NODE_ENV === "development"
        ? ["warn", "error"]
        : ["error"],
  });

  return client.$extends({
    name: "slow-query-logging",

    query: {
      async $allOperations({
        model,
        operation,
        args,
        query,
      }) {
        const start = performance.now();

        try {
          return await query(args);
        } finally {
          const durationMs = performance.now() - start;

          if (durationMs >= SLOW_QUERY_THRESHOLD_MS) {
            console.warn(
              JSON.stringify({
                level: "warn",
                event: "slow_database_query",
                model: model ?? "raw",
                operation,
                durationMs: Number(durationMs.toFixed(2)),
                thresholdMs: SLOW_QUERY_THRESHOLD_MS,
              })
            );
          }
        }
      },
    },
  });
}

const globalForPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof createPrismaClient> | undefined;
};

export const prisma =
  globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
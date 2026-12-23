
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  await connection();

  const startTime = performance.now();

  try {
    await prisma.$queryRaw`SELECT 1`;

    const durationMs = Math.round(
      performance.now() - startTime
    );

    console.info(
      JSON.stringify({
        event: "health_check",
        status: "healthy",
        durationMs,
      })
    );

    return NextResponse.json(
      {
        status: "healthy",
        database: "connected",
        durationMs,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("Database health check failed:", error);

    return NextResponse.json(
      {
        status: "unhealthy",
        database: "unavailable",
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}

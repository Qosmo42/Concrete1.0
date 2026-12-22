import { NextResponse } from "next/server";
import { validateEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export interface HealthResponse {
  status: "ok" | "degraded";
  timestamp: string;
  uptime: number;
  version: string;
  environment: string;
  checks: {
    env: {
      status: "ok" | "degraded";
      warnings: number;
      errors: number;
    };
  };
}

export async function GET(): Promise<NextResponse<HealthResponse>> {
  const envCheck = validateEnv();
  const isHealthy = envCheck.valid;

  const payload: HealthResponse = {
    status: isHealthy ? "ok" : "degraded",
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    version: process.env.NEXT_PUBLIC_APP_VERSION || "0.1.0",
    environment: process.env.NODE_ENV || "development",
    checks: {
      env: {
        status: isHealthy ? "ok" : "degraded",
        warnings: envCheck.warnings.length,
        errors: envCheck.errors.length,
      },
    },
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}

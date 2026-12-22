import { NextResponse } from "next/server";
import { calculatePortfolioOptimization } from "@/lib/cost-engine/calculator";
import { WorkloadListSchema } from "@/lib/schemas/workload";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid JSON body." },
      { status: 400 }
    );
  }

  const workloadsRaw =
    typeof body === "object" && body !== null && "workloads" in body
      ? (body as { workloads: unknown }).workloads
      : body;

  const parsed = WorkloadListSchema.safeParse(workloadsRaw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Invalid workload input.",
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  try {
    const result = calculatePortfolioOptimization(parsed.data);
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message:
          err instanceof Error ? err.message : "Failed to calculate costs.",
      },
      { status: 400 }
    );
  }
}


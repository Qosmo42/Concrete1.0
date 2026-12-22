import { NextResponse } from "next/server";
import { parsePlainEnglishWorkload } from "@/lib/ai/intake";
import { ParseWorkloadRequestSchema } from "@/lib/schemas/workload";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";

const AI_RATE_LIMIT = 15;
const AI_RATE_WINDOW_MS = 10 * 60 * 1000;

export async function POST(request: Request) {
  const ip = extractClientIp(request.headers);
  const rateLimit = checkRateLimit(
    `ai-intake:${ip}`,
    AI_RATE_LIMIT,
    AI_RATE_WINDOW_MS
  );

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: "RATE_LIMITED",
        message: `Too many AI intake requests. Please wait ${rateLimit.retryAfterSeconds}s or use the manual workload form.`,
        fallbackToManual: true,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_BODY",
        message: "Request body must be valid JSON.",
        fallbackToManual: true,
      },
      { status: 400 }
    );
  }

  const parsedInput = ParseWorkloadRequestSchema.safeParse(body);
  if (!parsedInput.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        message:
          parsedInput.error.issues[0]?.message ??
          "Invalid workload description.",
        fallbackToManual: true,
      },
      { status: 400 }
    );
  }

  const result = await parsePlainEnglishWorkload(parsedInput.data.description);
  if (!result.ok) {
    const status =
      result.code === "BUDGET_EXCEEDED"
        ? 429
        : result.code === "AI_UNAVAILABLE"
          ? 503
          : 422;

    return NextResponse.json(result, {
      status,
      headers: {
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    });
  }

  return NextResponse.json(
    {
      ok: true,
      data: result.data,
      providerUsed: result.providerUsed,
    },
    {
      status: 200,
      headers: {
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    }
  );
}


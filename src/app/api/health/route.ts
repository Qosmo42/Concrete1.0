import { NextResponse } from "next/server";
import { canSpendLlmBudget } from "@/lib/security/llm-budget";
import { isSupabaseConfigured } from "@/lib/storage/supabase";

export async function GET() {
  const budget = await canSpendLlmBudget(0);
  const aiConfigured = Boolean(
    process.env.OPENAI_API_KEY?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.ANTHROPIC_API_KEY?.trim()
  );
  const emailConfigured = Boolean(process.env.RESEND_API_KEY?.trim());

  return NextResponse.json({
    status: "ok",
    integrations: {
      aiIntakeConfigured: aiConfigured,
      supabaseConfigured: isSupabaseConfigured(),
      resendConfigured: emailConfigured,
    },
    aiBudget: {
      dailyLimitUsd: budget.limitUsd,
      remainingUsd: Number(budget.remainingUsd.toFixed(4)),
    },
  });
}


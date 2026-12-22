import { NextResponse } from "next/server";
import { recommend } from "@/lib/engine";
import { answersSchema, missingAnswers, tidy, type Answers } from "@/lib/questions";

export async function POST(req: Request) {
  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Please send your answers as JSON." }, { status: 400 }); }
  const parsed = answersSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Some answers weren't recognised.", fields: parsed.error.issues.map((i) => i.path.join(".")) }, { status: 400 });
  const answers = tidy(parsed.data) as Answers;
  const missing = missingAnswers(answers);
  if (missing.length) return NextResponse.json({ error: "A few questions still need an answer.", fields: missing }, { status: 422 });
  // Answers are used for this response only. Nothing is stored or logged.
  return NextResponse.json(recommend(answers), { headers: { "Cache-Control": "no-store" } });
}

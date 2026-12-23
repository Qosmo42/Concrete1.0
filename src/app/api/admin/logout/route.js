import { NextResponse } from "next/server";
import { clearAdminSessionCookie, verifySameOriginRequest } from "@/lib/auth";

export async function POST() {
  const sameOrigin = await verifySameOriginRequest();
  if (!sameOrigin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  await clearAdminSessionCookie();
  return NextResponse.json({ success: true });
}

import { NextRequest, NextResponse } from "next/server";
import { exchangeAuthorizationCode } from "@/lib/oauth";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state") || "";
  const error = req.nextUrl.searchParams.get("error");
  const origin = req.nextUrl.origin;

  if (error) {
    return NextResponse.redirect(`${origin}/?oauth=error&reason=${encodeURIComponent(error)}`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/?oauth=error&reason=missing_code`);
  }

  try {
    await exchangeAuthorizationCode(code, state, origin);
    return NextResponse.redirect(`${origin}/?oauth=connected`);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "token_exchange_failed";
    return NextResponse.redirect(`${origin}/?oauth=error&reason=${encodeURIComponent(reason)}`);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { isGithubTokenConfigured } from "@/lib/github-source";
import { clearAuditHistory, readAuditHistory } from "@/lib/history-store";

export async function GET() {
  const history = await readAuditHistory();
  return NextResponse.json({
    history,
    tokenConfigured: isGithubTokenConfigured(),
  });
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? undefined;
  const history = await clearAuditHistory(id);
  return NextResponse.json({
    history,
    tokenConfigured: isGithubTokenConfigured(),
  });
}

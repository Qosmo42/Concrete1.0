import { NextRequest, NextResponse } from "next/server";
import { auditGithubProfile, isGithubTokenConfigured } from "@/lib/github-source";

export async function GET(req: NextRequest) {
  const username = req.nextUrl.searchParams.get("username")?.trim() ?? "";

  if (!username) {
    return NextResponse.json(
      { error: "Please provide a GitHub username." },
      { status: 400 }
    );
  }

  try {
    const profile = await auditGithubProfile(username);
    return NextResponse.json({
      profile,
      tokenConfigured: isGithubTokenConfigured(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to fetch GitHub profile.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

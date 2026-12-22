import { NextRequest, NextResponse } from "next/server";
import { runAuditEngine } from "@/lib/audit-engine";
import {
  isGithubTokenConfigured,
  loadGithubRepo,
  parseGithubRepoInput,
} from "@/lib/github-source";
import { saveAuditToHistory } from "@/lib/history-store";
import { loadLocalRepo } from "@/lib/local-source";

function looksLikeLocalPath(input: string): boolean {
  const trimmed = input.trim();
  return (
    /^[a-zA-Z]:[\\/]/.test(trimmed) ||
    trimmed.startsWith("\\\\") ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("./") ||
    trimmed.startsWith("../") ||
    trimmed === "."
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { target?: string; mode?: "auto" | "github" | "local" };
    const target = body.target?.trim() ?? "";
    const mode = body.mode ?? "auto";

    if (!target) {
      return NextResponse.json(
        { error: "Please enter a GitHub URL, owner/repo slug, or local folder path." },
        { status: 400 }
      );
    }

    const useLocal =
      mode === "local" ||
      (mode === "auto" && (looksLikeLocalPath(target) || !parseGithubRepoInput(target)));

    if (mode === "github" && !parseGithubRepoInput(target)) {
      return NextResponse.json(
        { error: "Invalid GitHub repository format. Example: owner/repo or https://github.com/owner/repo." },
        { status: 400 }
      );
    }

    const repoData = useLocal ? await loadLocalRepo(target) : await loadGithubRepo(target);
    const audit = runAuditEngine(repoData);
    const history = await saveAuditToHistory(audit);

    return NextResponse.json({
      audit,
      history,
      tokenConfigured: isGithubTokenConfigured(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to audit repository.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

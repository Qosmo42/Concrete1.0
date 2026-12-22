"use client";

import { useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  ExternalLink,
  GitFork,
  Loader2,
  Pin,
  Sparkles,
  Star,
  UserCheck,
} from "lucide-react";
import { ProfileAuditResult } from "@/lib/types";

interface PortfolioChecklistTabProps {
  defaultUsername?: string;
  onAuditRepo?: (repoFullName: string) => void;
}

const STUDENT_MANUAL_CHECKLIST = [
  {
    id: "pin-best",
    label: "Pin your 4–6 strongest repositories on your GitHub profile",
    tip: "Hide empty/sandbox repos from pins; prioritize projects with clean READMEs and working demos.",
  },
  {
    id: "live-demo",
    label: "Add live demo links or GIF screenshots to your top 2 repos",
    tip: "Deploy web apps on Vercel/Render or attach short demo screenshots in README.md.",
  },
  {
    id: "clean-commits",
    label: "Use descriptive commit messages (feat:, fix:, docs:, refactor:)",
    tip: "Recruiters often glance at commit history; avoid generic 'update' or 'asdf' commits.",
  },
  {
    id: "topics-tags",
    label: "Add 3–5 GitHub Topics and a 1-line summary to every public repo",
    tip: "Helps your projects show up in search and look polished in profile cards.",
  },
];

export function PortfolioChecklistTab({
  defaultUsername = "mdshahiraja195-source",
  onAuditRepo,
}: PortfolioChecklistTabProps) {
  const [username, setUsername] = useState(defaultUsername);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileAuditResult | null>(null);
  const [copiedStarter, setCopiedStarter] = useState(false);
  const [checkedManual, setCheckedManual] = useState<Record<string, boolean>>({});

  async function handleInspectProfile(targetUser?: string) {
    const queryUser = (targetUser ?? username).trim();
    if (!queryUser) return;
    setUsername(queryUser);
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/profile?username=${encodeURIComponent(queryUser)}`);
      const data = (await res.json()) as { profile?: ProfileAuditResult; error?: string };
      if (!res.ok || !data.profile) {
        throw new Error(data.error || "Could not load GitHub profile.");
      }
      setProfile(data.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to inspect profile.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCopyStarter() {
    if (!profile) return;
    try {
      await navigator.clipboard.writeText(profile.starterProfileReadme);
      setCopiedStarter(true);
      setTimeout(() => setCopiedStarter(false), 2000);
    } catch {
      // ignore
    }
  }

  function toggleManual(id: string) {
    setCheckedManual((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="space-y-6">
      {/* Profile Lookup Bar */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-emerald-400" />
              <h2 className="text-base font-semibold text-zinc-100">
                GitHub Profile & Portfolio Checklist
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              Built for students and early-career developers with 2–5 repositories to maximize recruiter impact.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleInspectProfile();
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="GitHub username (e.g. mdshahiraja195-source)"
              className="w-64 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Analyze Profile
            </button>
          </form>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
          <span>Quick inspect:</span>
          {["mdshahiraja195-source", "sindresorhus", "torvalds"].map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => void handleInspectProfile(sample)}
              className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-[11px] text-zinc-300 transition hover:border-zinc-700 hover:text-white"
            >
              @{sample}
            </button>
          ))}
        </div>

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Live GitHub Profile Results */}
      {profile && (
        <div className="space-y-6">
          {/* Profile Banner + Automated Checklist */}
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
              <div className="flex items-center gap-3.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={profile.avatarUrl}
                  alt={profile.username}
                  className="h-14 w-14 rounded-full border border-zinc-700 object-cover"
                />
                <div className="min-w-0">
                  <h3 className="truncate text-base font-semibold text-zinc-100">
                    {profile.name || profile.username}
                  </h3>
                  <a
                    href={profile.htmlUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-xs text-emerald-400 hover:underline"
                  >
                    @{profile.username}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
              <p className="mt-3 text-xs text-zinc-400">
                {profile.bio || "No GitHub bio set yet — add a 1-line summary in profile settings."}
              </p>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2">
                  <div className="font-mono text-sm font-bold text-zinc-100">
                    {profile.publicRepos}
                  </div>
                  <div className="text-[11px] text-zinc-500">Public Repos</div>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2">
                  <div className="font-mono text-sm font-bold text-zinc-100">
                    {profile.followers}
                  </div>
                  <div className="text-[11px] text-zinc-500">Followers</div>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2">
                  <div className="font-mono text-sm font-bold text-emerald-400">
                    {profile.hasProfileReadmeRepo ? "Yes" : "No"}
                  </div>
                  <div className="text-[11px] text-zinc-500">Profile README</div>
                </div>
              </div>

              {profile.languageDistribution.length > 0 && (
                <div className="mt-4">
                  <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    Detected Languages
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {profile.languageDistribution.map((lang) => (
                      <span
                        key={lang.language}
                        className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] text-zinc-300"
                      >
                        {lang.language} ({lang.count})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Automated Profile Audit Checks */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-100">
                  Automated GitHub Profile Audit
                </h3>
                <span className="font-mono text-xs text-zinc-400">
                  {profile.checklist.filter((c) => c.passed).length}/{profile.checklist.length} passed
                </span>
              </div>
              <div className="space-y-2.5">
                {profile.checklist.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start gap-3 rounded-lg border border-zinc-800/80 bg-zinc-950/70 p-3"
                  >
                    {item.passed ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-zinc-200">{item.label}</div>
                      <div className="text-xs text-zinc-400">{item.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Pinned Repos Suggestions */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Pin className="h-4 w-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-zinc-100">
                  Pinned Repository Suggestions
                </h3>
              </div>
              <span className="text-xs text-zinc-400">
                Ranked by completeness & portfolio signal
              </span>
            </div>

            {profile.pinnedCandidates.length === 0 ? (
              <p className="text-xs text-zinc-400">
                No original public repositories found for this profile yet. Note: private repos require a configured <code className="font-mono text-zinc-300">GITHUB_TOKEN</code> or local folder audit.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {profile.pinnedCandidates.map((repo, idx) => (
                  <div
                    key={repo.fullName}
                    className="flex flex-col justify-between rounded-lg border border-zinc-800 bg-zinc-950/80 p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-400">
                            Pin Candidate #{idx + 1}
                          </span>
                          <h4 className="truncate text-sm font-semibold text-zinc-100">
                            {repo.name}
                          </h4>
                        </div>
                        <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-xs text-emerald-400">
                          {repo.pinScore} pts
                        </span>
                      </div>

                      <p className="mt-2 line-clamp-2 text-xs text-zinc-400">
                        {repo.description || "No description yet — add a 1-sentence summary."}
                      </p>

                      <div className="mt-3 flex items-center gap-3 font-mono text-[11px] text-zinc-400">
                        <span>{repo.language || "Mixed"}</span>
                        <span className="inline-flex items-center gap-1">
                          <Star className="h-3 w-3" /> {repo.stars}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <GitFork className="h-3 w-3" /> {repo.forks}
                        </span>
                      </div>

                      {repo.quickWins.length > 0 && (
                        <ul className="mt-3 space-y-1 border-t border-zinc-800/80 pt-2.5 text-[11px] text-amber-300/90">
                          {repo.quickWins.map((win) => (
                            <li key={win}>• {win}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {onAuditRepo && (
                      <button
                        type="button"
                        onClick={() => onAuditRepo(repo.fullName)}
                        className="mt-3 w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-emerald-500/50 hover:text-emerald-300"
                      >
                        Run Deep Repo Audit
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Starter Profile README */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-zinc-100">
                  Starter Profile README ({profile.username}/{profile.username})
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCopyStarter}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700"
              >
                {copiedStarter ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Profile README
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-64 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-300">
              {profile.starterProfileReadme}
            </pre>
          </div>
        </div>
      )}

      {/* Always-visible Student 2-5 Repo Checklist & What to Build Next */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
          <h3 className="text-sm font-semibold text-zinc-100">
            2–5 Repo Student Impact Checklist
          </h3>
          <p className="mt-1 text-xs text-zinc-400">
            A small, high-signal portfolio beats 30 unfinished repositories. Check off each milestone:
          </p>
          <div className="mt-4 space-y-2.5">
            {STUDENT_MANUAL_CHECKLIST.map((item) => {
              const checked = Boolean(checkedManual[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleManual(item.id)}
                  className="flex w-full items-start gap-3 rounded-lg border border-zinc-800 bg-zinc-950/70 p-3 text-left transition hover:border-zinc-700"
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      checked
                        ? "border-emerald-500 bg-emerald-500 text-zinc-950"
                        : "border-zinc-600 bg-zinc-900"
                    }`}
                  >
                    {checked && <Check className="h-3 w-3 stroke-[3]" />}
                  </span>
                  <div>
                    <div
                      className={`text-xs font-medium ${
                        checked ? "text-zinc-400 line-through" : "text-zinc-200"
                      }`}
                    >
                      {item.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-500">{item.tip}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* What to build next card */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-zinc-100">What to Build Next</h3>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            {profile
              ? `Tailored project ideas based on @${profile.username}'s current language mix:`
              : "High-leverage project ideas to round out a student developer portfolio:"}
          </p>

          <div className="mt-4 space-y-3">
            {(
              profile?.nextBuildSuggestions ?? [
                {
                  title: "Full-Stack Problem Solver (Auth + Database + Tests)",
                  why: "Demonstrates real-world CRUD, schema design, authentication, and deployment.",
                  suggestedStack: "Next.js, TypeScript, Tailwind CSS, SQLite / PostgreSQL",
                  impact: "High Recruiter Signal",
                },
                {
                  title: "Developer CLI or Code Auditor Tool",
                  why: "Compact utilities with unit tests and CI show strong systems and tooling judgment.",
                  suggestedStack: "Node.js / Python / Go + GitHub Actions",
                  impact: "Standout Craft",
                },
                {
                  title: "Campus / Student Workflow Utility",
                  why: "Real users (classmates/campus clubs) give your project authentic impact metrics.",
                  suggestedStack: "Next.js or FastAPI + clean README with screenshots",
                  impact: "Real-World Proof",
                },
              ]
            ).map((idea) => (
              <div
                key={idea.title}
                className="rounded-lg border border-zinc-800 bg-zinc-950/80 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-zinc-100">{idea.title}</h4>
                  <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                    {idea.impact}
                  </span>
                </div>
                <p className="mt-1 text-xs text-zinc-400">{idea.why}</p>
                <div className="mt-2 font-mono text-[11px] text-cyan-300">
                  Stack: {idea.suggestedStack}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

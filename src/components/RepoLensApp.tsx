"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCode2,
  FileText,
  FolderGit2,
  FolderTree,
  GitBranch,
  GitCommitHorizontal,
  History,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  XCircle,
} from "lucide-react";
import { AuditHistoryItem, AuditResult, FixSeverity } from "@/lib/types";
import { PortfolioChecklistTab } from "./PortfolioChecklistTab";
import { ReadmeWorkbench } from "./ReadmeWorkbench";
import { ScoreRing } from "./ScoreRing";

type ActiveTab = "overview" | "secrets" | "readme" | "portfolio" | "history";
type ScanMode = "auto" | "github" | "local";

const PRESETS: { label: string; target: string; mode: ScanMode }[] = [
  {
    label: "Local: cr-desk",
    target: "C:\\Users\\Shahi Raja\\Downloads\\For Antigravity\\cr-desk",
    mode: "local",
  },
  {
    label: "GitHub: mdshahiraja195-source/mewmew",
    target: "mdshahiraja195-source/mewmew",
    mode: "github",
  },
  {
    label: "GitHub: vercel/next.js",
    target: "vercel/next.js",
    mode: "github",
  },
  {
    label: "GitHub: fastapi/fastapi",
    target: "fastapi/fastapi",
    mode: "github",
  },
];

const SEVERITY_BADGE: Record<FixSeverity, string> = {
  critical: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  high: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  medium: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
  low: "border-zinc-700 bg-zinc-800 text-zinc-300",
};

export function RepoLensApp() {
  const [target, setTarget] = useState("");
  const [mode, setMode] = useState<ScanMode>("auto");
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditResult | null>(null);
  const [history, setHistory] = useState<AuditHistoryItem[]>([]);
  const [tokenConfigured, setTokenConfigured] = useState<boolean>(false);

  useEffect(() => {
    async function loadInitialHistory() {
      try {
        const res = await fetch("/api/history");
        if (!res.ok) return;
        const data = (await res.json()) as {
          history?: AuditHistoryItem[];
          tokenConfigured?: boolean;
        };
        if (Array.isArray(data.history)) {
          setHistory(data.history);
          if (data.history.length > 0 && !audit) {
            setAudit(data.history[0].audit);
            setTarget(data.history[0].target);
          }
        }
        if (typeof data.tokenConfigured === "boolean") {
          setTokenConfigured(data.tokenConfigured);
        }
      } catch {
        // ignore initial fetch error
      }
    }
    void loadInitialHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runAudit(overrideTarget?: string, overrideMode?: ScanMode) {
    const scanTarget = (overrideTarget ?? target).trim();
    const scanMode = overrideMode ?? mode;

    if (!scanTarget) {
      setError("Enter a GitHub URL, owner/repo slug, or local project folder path.");
      return;
    }

    setTarget(scanTarget);
    if (overrideMode) setMode(overrideMode);
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: scanTarget, mode: scanMode }),
      });

      const data = (await res.json()) as {
        audit?: AuditResult;
        history?: AuditHistoryItem[];
        tokenConfigured?: boolean;
        error?: string;
      };

      if (!res.ok || !data.audit) {
        throw new Error(data.error || "Audit failed.");
      }

      setAudit(data.audit);
      if (Array.isArray(data.history)) setHistory(data.history);
      if (typeof data.tokenConfigured === "boolean") {
        setTokenConfigured(data.tokenConfigured);
      }
      setActiveTab("overview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to audit repository.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteHistory(id?: string) {
    try {
      const url = id ? `/api/history?id=${encodeURIComponent(id)}` : "/api/history";
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) return;
      const data = (await res.json()) as { history?: AuditHistoryItem[] };
      if (Array.isArray(data.history)) {
        setHistory(data.history);
      }
    } catch {
      // ignore
    }
  }

  const secretCount = audit?.secretFindings.length ?? 0;

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-[#09090b]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">
                  RepoLens
                </h1>
                <span className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                  v1.0
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                GitHub Portfolio & Repository Auditor
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                tokenConfigured
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400"
              }`}
              title={
                tokenConfigured
                  ? "GITHUB_TOKEN loaded from server environment (.env)"
                  : "No GITHUB_TOKEN in .env — public repos limited to 60 req/hr; local paths work unrestricted"
              }
            >
              <KeyRound className="h-3.5 w-3.5" />
              {tokenConfigured ? "GITHUB_TOKEN Active" : "Public API Mode"}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Scanner Input Card */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-lg shadow-black/20">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAudit();
            }}
            className="flex flex-col gap-3 lg:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="Paste GitHub URL (https://github.com/owner/repo), owner/repo, or local folder path..."
                aria-label="Repository URL or local path"
                className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950 py-2.5 pl-10 pr-4 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as ScanMode)}
                aria-label="Source mode"
                className="rounded-xl border border-zinc-700/80 bg-zinc-950 px-3 py-2.5 text-xs font-medium text-zinc-200 focus:border-emerald-500 focus:outline-none"
              >
                <option value="auto">Auto-detect</option>
                <option value="github">GitHub Repo</option>
                <option value="local">Local Folder</option>
              </select>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Scanning...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Audit Repo
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Quick-Test Presets */}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            <span className="text-zinc-500">Quick test:</span>
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={loading}
                onClick={() => void runAudit(preset.target, preset.mode)}
                className="rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-1 font-mono text-[11px] text-zinc-300 transition hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-50"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </section>

        {/* Navigation Tabs */}
        <nav className="flex flex-wrap items-center gap-2 border-b border-zinc-800 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
              activeTab === "overview"
                ? "bg-zinc-800 text-white"
                : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Repo Overview
            {audit && (
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                {audit.overallScore}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("secrets")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
              activeTab === "secrets"
                ? "bg-zinc-800 text-white"
                : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Secrets & Hygiene
            {audit && (
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                  secretCount > 0
                    ? "bg-rose-500/20 text-rose-300"
                    : "bg-emerald-500/15 text-emerald-300"
                }`}
              >
                {secretCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("readme")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
              activeTab === "readme"
                ? "bg-zinc-800 text-white"
                : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            README Generator
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("portfolio")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
              activeTab === "portfolio"
                ? "bg-zinc-800 text-white"
                : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" />
            Portfolio Checklist
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
              activeTab === "history"
                ? "bg-zinc-800 text-white"
                : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            History
            <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] text-zinc-400">
              {history.length}
            </span>
          </button>
        </nav>

        {/* Tab Views */}
        {activeTab === "portfolio" && (
          <PortfolioChecklistTab
            onAuditRepo={(fullName) => {
              void runAudit(fullName, "github");
            }}
          />
        )}

        {activeTab === "history" && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-zinc-100">
                  Saved Audit History
                </h2>
                <p className="text-xs text-zinc-400">
                  Stored locally in lightweight JSON (<code className="font-mono">data/audit-history.json</code>).
                </p>
              </div>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleDeleteHistory()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 transition hover:border-rose-500/40 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear All
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 p-10 text-center text-xs text-zinc-500">
                No audits saved yet. Run an audit above to store it here.
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-mono text-sm font-semibold text-zinc-100">
                          {item.fullName}
                        </span>
                        <span className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] uppercase text-zinc-400">
                          {item.sourceType}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                        <span>{item.primaryStack}</span>
                        <span>•</span>
                        <span>{item.fixCount} fix(es)</span>
                        <span>•</span>
                        <span
                          className={
                            item.secretCount > 0 ? "text-rose-400" : "text-emerald-400"
                          }
                        >
                          {item.secretCount} secret(s)
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                        <Clock className="h-3 w-3" />
                        {new Date(item.auditedAt).toLocaleString()}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-sm font-bold text-emerald-400">
                        {item.overallScore}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAudit(item.audit);
                          setTarget(item.target);
                          setActiveTab("overview");
                        }}
                        className="rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700"
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteHistory(item.id)}
                        aria-label={`Delete ${item.fullName} from history`}
                        className="rounded-lg border border-zinc-800 p-1.5 text-zinc-500 transition hover:border-rose-500/40 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Repo-dependent tabs */}
        {(activeTab === "overview" ||
          activeTab === "secrets" ||
          activeTab === "readme") &&
          !audit && (
            <section className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 p-10 text-center">
              <div className="mx-auto max-w-xl space-y-3">
                <FolderGit2 className="mx-auto h-10 w-10 text-emerald-400/80" />
                <h2 className="text-lg font-semibold text-zinc-100">
                  Ready to audit any GitHub repo or local project folder
                </h2>
                <p className="text-xs leading-relaxed text-zinc-400">
                  Paste a public GitHub URL, <code className="font-mono text-zinc-200">owner/repo</code> slug,
                  or a local folder path like{" "}
                  <code className="font-mono text-zinc-200">
                    C:\Users\Shahi Raja\Downloads\For Antigravity\cr-desk
                  </code>{" "}
                  above — or click one of the quick-test buttons to run your first audit.
                </p>
              </div>
            </section>
          )}

        {audit && activeTab === "overview" && (
          <div className="space-y-6">
            {/* Repo Identity + Score Card */}
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] uppercase text-zinc-300">
                        {audit.sourceType === "github" ? "GitHub" : "Local Folder"}
                      </span>
                      {audit.isPrivate && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">
                          <Lock className="h-3 w-3" /> Private / Local
                        </span>
                      )}
                      <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                        {audit.stack.primaryStack}
                      </span>
                    </div>

                    <h2 className="text-xl font-bold tracking-tight text-white">
                      {audit.fullName}
                    </h2>
                    <p className="text-xs text-zinc-400">
                      {audit.description || "No repository description detected yet."}
                    </p>
                  </div>

                  {audit.url && (
                    <a
                      href={audit.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500"
                    >
                      Open on GitHub
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-zinc-800 pt-4 font-mono text-xs text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <GitBranch className="h-3.5 w-3.5 text-zinc-500" />
                    {audit.defaultBranch}
                  </span>
                  <span>•</span>
                  <span>{audit.hygieneSummary.totalTreeEntries} files</span>
                  <span>•</span>
                  <span>{audit.hygieneSummary.filesScanned} text files scanned</span>
                  <span>•</span>
                  <span>License: {audit.licenseName || "None"}</span>
                </div>

                {audit.stack.frameworks.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {audit.stack.frameworks.map((fw) => (
                      <span
                        key={fw}
                        className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] text-zinc-300"
                      >
                        {fw}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
                <ScoreRing
                  score={audit.overallScore}
                  grade={audit.grade}
                  label={audit.readinessLabel}
                />
              </div>
            </div>

            {/* 4 Score Pillars */}
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {audit.categories.map((cat) => {
                const pct = Math.round((cat.score / cat.maxScore) * 100);
                return (
                  <div
                    key={cat.id}
                    className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-zinc-100">
                        {cat.label}
                      </h3>
                      <span className="font-mono text-sm font-bold text-emerald-400">
                        {cat.score}/{cat.maxScore}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="mt-2 text-[11px] text-zinc-400">{cat.summary}</p>

                    <ul className="mt-3 space-y-2 border-t border-zinc-800/80 pt-3">
                      {cat.checks.map((chk) => (
                        <li key={chk.label} className="flex items-start gap-2 text-xs">
                          {chk.passed ? (
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          ) : (
                            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
                          )}
                          <div>
                            <div
                              className={
                                chk.passed ? "text-zinc-200" : "text-zinc-400"
                              }
                            >
                              {chk.label}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {chk.detail}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>

            {/* Actionable Fixes + Structure/Commits */}
            <div className="grid gap-6 lg:grid-cols-5">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-3">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Prioritized Actionable Fixes
                  </h3>
                  <span className="font-mono text-xs text-zinc-400">
                    {audit.fixes.length} recommendation(s)
                  </span>
                </div>

                {audit.fixes.length === 0 ? (
                  <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-300">
                    <CheckCircle2 className="h-5 w-5 shrink-0" />
                    <span>
                      Everything looks sharp! No critical or medium fixes detected.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {audit.fixes.map((fix) => (
                      <div
                        key={fix.id}
                        className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase ${SEVERITY_BADGE[fix.severity]}`}
                            >
                              {fix.severity}
                            </span>
                            <h4 className="text-xs font-semibold text-zinc-100">
                              {fix.title}
                            </h4>
                          </div>
                          <span className="font-mono text-[11px] text-emerald-400">
                            +{fix.impactPoints} pts
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-zinc-400">
                          {fix.description}
                        </p>
                        <div className="mt-2 rounded-lg border border-zinc-800/80 bg-zinc-900/70 px-3 py-2 text-[11px] text-zinc-300">
                          <span className="font-semibold text-emerald-400">Fix: </span>
                          {fix.actionHint}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-6 lg:col-span-2">
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                  <div className="mb-3 flex items-center gap-2">
                    <FolderTree className="h-4 w-4 text-emerald-400" />
                    <h3 className="text-sm font-semibold text-zinc-100">
                      Detected Structure
                    </h3>
                  </div>
                  <pre className="max-h-72 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-300">
                    {audit.folderTree}
                  </pre>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                  <div className="mb-3 flex items-center gap-2">
                    <GitCommitHorizontal className="h-4 w-4 text-cyan-400" />
                    <h3 className="text-sm font-semibold text-zinc-100">
                      Recent Commits
                    </h3>
                  </div>
                  {audit.commits.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      No Git commit history found for this path.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {audit.commits.slice(0, 6).map((c) => (
                        <li
                          key={`${c.sha}-${c.date}`}
                          className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-medium text-zinc-200">
                              {c.message}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-cyan-400">
                              {c.sha}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-zinc-500">
                            {c.author}
                            {c.date ? ` • ${new Date(c.date).toLocaleDateString()}` : ""}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {audit && activeTab === "secrets" && (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  label: ".gitignore Present",
                  ok: audit.hygieneSummary.hasGitignore,
                  detail: audit.hygieneSummary.ignoresEnv
                    ? "Ignores .env files"
                    : "Missing .env ignore pattern",
                },
                {
                  label: ".env.example Template",
                  ok: audit.hygieneSummary.hasEnvExample,
                  detail: audit.hygieneSummary.hasEnvExample
                    ? "Environment template found"
                    : "Recommended if env vars are used",
                },
                {
                  label: "LICENSE File",
                  ok: audit.hygieneSummary.hasLicense,
                  detail: audit.licenseName || "No license detected",
                },
                {
                  label: "Secret Scan Result",
                  ok: audit.secretFindings.length === 0,
                  detail: `${audit.hygieneSummary.filesScanned} file(s) scanned`,
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-300">
                      {card.label}
                    </span>
                    {card.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-400" />
                    )}
                  </div>
                  <div className="mt-2 text-xs text-zinc-400">{card.detail}</div>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Secret & Leak Scanner Findings
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Checks for <code className="font-mono">ghp_</code>,{" "}
                    <code className="font-mono">AIza</code>,{" "}
                    <code className="font-mono">sk-</code>,{" "}
                    <code className="font-mono">AKIA</code>, private keys, hardcoded passwords, and unignored{" "}
                    <code className="font-mono">.env</code> files.
                  </p>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 font-mono text-xs ${
                    audit.secretFindings.length === 0
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                  }`}
                >
                  {audit.secretFindings.length} finding(s)
                </span>
              </div>

              {audit.secretFindings.length === 0 ? (
                <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-sm text-emerald-300">
                  <ShieldCheck className="h-6 w-6 shrink-0" />
                  <div>
                    <div className="font-semibold">No leaked secrets detected</div>
                    <div className="text-xs text-emerald-200/80">
                      Scanned {audit.hygieneSummary.filesScanned} text file(s) with zero token, private key, or credential leaks flagged.
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {audit.secretFindings.map((finding) => (
                    <div
                      key={finding.id}
                      className="rounded-xl border border-rose-500/25 bg-zinc-950 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase ${SEVERITY_BADGE[finding.severity]}`}
                          >
                            {finding.severity}
                          </span>
                          <span className="text-xs font-semibold text-zinc-100">
                            {finding.rule}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs text-amber-300">
                          <FileCode2 className="h-3.5 w-3.5" />
                          {finding.filePath}:{finding.lineNumber}
                        </span>
                      </div>
                      <pre className="mt-2.5 overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 py-2 font-mono text-xs text-rose-200">
                        {finding.preview}
                      </pre>
                      <p className="mt-2 text-xs text-zinc-400">
                        <span className="font-semibold text-zinc-200">Remediation: </span>
                        {finding.recommendation}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {audit && activeTab === "readme" && (
          <ReadmeWorkbench
            key={audit.id}
            repoName={audit.repoName}
            primaryStack={audit.stack.primaryStack}
            generatedReadme={audit.generatedReadme}
            existingReadme={audit.existingReadme}
          />
        )}
      </main>
    </div>
  );
}

import { useState } from "react";
import {
  Activity,
  Bot,
  CheckCircle2,
  Cpu,
  HardDrive,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  Sparkles,
  Square,
  Trash2,
  User,
  XCircle,
} from "lucide-react";
import {
  ORGO_INSTANCE_PRESETS,
  type OrgoComputer,
  type OrgoInstancePresetId,
  type OrgoRegion,
  type OrgoWorkspace,
} from "../../shared/types";
import type { TimelineEntry } from "../lib/delegationState";

interface InspectorSidebarProps {
  open: boolean;
  activeTab: "feed" | "computers";
  onTabChange: (tab: "feed" | "computers") => void;
  timeline: TimelineEntry[];
  onClearTimeline: () => void;
  workspaces: OrgoWorkspace[];
  selectedWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  activeComputer: OrgoComputer | null;
  onSelectComputer: (comp: OrgoComputer) => void;
  onRefreshFleet: () => Promise<void>;
  onLaunchComputer: (opts: {
    preset: OrgoInstancePresetId;
    name: string;
    region: OrgoRegion;
    workspaceId?: string;
  }) => Promise<void>;
  onComputerAction: (id: string, action: "start" | "stop" | "restart" | "resume") => Promise<void>;
  onDeleteComputer: (id: string) => Promise<void>;
  launching: boolean;
  refreshingFleet: boolean;
}

const REGION_OPTIONS: Array<{ value: OrgoRegion; label: string }> = [
  { value: "us", label: "Auto (US)" },
  { value: "sjc", label: "San Jose (SJC)" },
  { value: "lax", label: "Los Angeles (LAX)" },
  { value: "nyc", label: "New York (NYC)" },
  { value: "ash", label: "Ashburn (ASH)" },
  { value: "chi", label: "Chicago (CHI)" },
  { value: "dal", label: "Dallas (DAL)" },
  { value: "eu", label: "Europe (London)" },
  { value: "apac", label: "Asia Pacific (Sydney)" },
];

export function InspectorSidebar({
  open,
  activeTab,
  onTabChange,
  timeline,
  onClearTimeline,
  workspaces,
  selectedWorkspaceId,
  onSelectWorkspace,
  activeComputer,
  onSelectComputer,
  onRefreshFleet,
  onLaunchComputer,
  onComputerAction,
  onDeleteComputer,
  launching,
  refreshingFleet,
}: InspectorSidebarProps) {
  const [preset, setPreset] = useState<OrgoInstancePresetId>("medium");
  const [computerName, setComputerName] = useState("");
  const [region, setRegion] = useState<OrgoRegion>("us");
  const [busyCompId, setBusyCompId] = useState<string | null>(null);

  if (!open) return null;

  const selectedWorkspace =
    workspaces.find((w) => w.id === selectedWorkspaceId) || workspaces[0] || null;
  const computers = selectedWorkspace?.desktops || [];

  const handleLaunch = async () => {
    await onLaunchComputer({
      preset,
      name: computerName.trim(),
      region,
      workspaceId: selectedWorkspace?.id,
    });
    setComputerName("");
  };

  const handleAction = async (
    id: string,
    action: "start" | "stop" | "restart" | "resume",
  ) => {
    setBusyCompId(id);
    try {
      await onComputerAction(id, action);
    } finally {
      setBusyCompId(null);
    }
  };

  const handleDelete = async (comp: OrgoComputer) => {
    if (!window.confirm(`Permanently delete "${comp.name}" and its disk?`)) return;
    setBusyCompId(comp.id);
    try {
      await onDeleteComputer(comp.id);
    } finally {
      setBusyCompId(null);
    }
  };

  return (
    <aside className="flex h-full w-88 shrink-0 flex-col border-l border-white/10 bg-[#0b0e14]">
      <div className="flex items-center border-b border-white/10 px-3 pt-2">
        <button
          type="button"
          onClick={() => onTabChange("feed")}
          className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 pb-2.5 text-xs font-medium transition cursor-pointer ${
            activeTab === "feed"
              ? "border-sky-400 text-zinc-100"
              : "border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Activity className="h-3.5 w-3.5" />
          Live Feed
          {timeline.length > 0 && (
            <span className="rounded-full bg-white/10 px-1.5 py-0.2 text-[10px] text-zinc-300">
              {timeline.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onTabChange("computers")}
          className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 pb-2.5 text-xs font-medium transition cursor-pointer ${
            activeTab === "computers"
              ? "border-sky-400 text-zinc-100"
              : "border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Server className="h-3.5 w-3.5" />
          Computers
          <span className="rounded-full bg-white/10 px-1.5 py-0.2 text-[10px] text-zinc-300">
            {computers.length}
          </span>
        </button>
      </div>

      {activeTab === "feed" && (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/5 px-4 py-2">
            <span className="text-[11px] text-zinc-400">
              GPT-Live transcript &amp; Orgo delegations
            </span>
            {timeline.length > 0 && (
              <button
                type="button"
                onClick={onClearTimeline}
                className="text-[11px] text-zinc-500 transition hover:text-zinc-200 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3">
            {timeline.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-400">
                  <Sparkles className="h-5 w-5" />
                </div>
                <p className="mt-3 text-xs font-medium text-zinc-200">Ready</p>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
                  Click <strong className="text-zinc-300">Talk</strong> to connect GPT-Live-1.2
                  over WebRTC, or type any task to run Orgo&apos;s computer-use agent.
                </p>
              </div>
            ) : (
              timeline.map((entry) => {
                if (entry.kind === "system") {
                  return (
                    <div
                      key={entry.id}
                      className="rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-zinc-400"
                    >
                      {entry.text}
                    </div>
                  );
                }

                if (entry.kind === "user_speech" || entry.kind === "user_text") {
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-sky-500/20 bg-sky-500/10 p-3"
                    >
                      <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                        <User className="h-3 w-3" />
                        {entry.kind === "user_speech" ? "You (Voice)" : "You (Typed)"}
                      </div>
                      <p className="text-xs leading-relaxed text-zinc-100">{entry.text}</p>
                    </div>
                  );
                }

                if (entry.kind === "assistant_speech") {
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-white/10 bg-white/[0.04] p-3"
                    >
                      <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                        <Bot className="h-3 w-3" />
                        Open Sky · GPT-Live
                      </div>
                      <p className="text-xs leading-relaxed text-zinc-200">{entry.text}</p>
                    </div>
                  );
                }

                return (
                  <div
                    key={entry.id}
                    className={`rounded-xl border p-3 ${
                      entry.status === "running"
                        ? "border-emerald-500/35 bg-emerald-500/[0.08]"
                        : entry.status === "error"
                          ? "border-rose-500/35 bg-rose-500/[0.08]"
                          : "border-white/10 bg-zinc-900/80"
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                        {entry.status === "running" ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : entry.status === "error" ? (
                          <XCircle className="h-3 w-3 text-rose-400" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                        )}
                        {entry.model || "orgo-agent"}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {entry.status === "running"
                          ? "Executing…"
                          : entry.elapsedMs
                            ? `${(entry.elapsedMs / 1000).toFixed(1)}s`
                            : entry.status}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-200">
                      {entry.text}
                    </p>
                    {entry.tokens && (
                      <div className="mt-1.5 font-mono text-[10px] text-zinc-500">
                        {entry.tokens.toLocaleString()} tokens
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {activeTab === "computers" && (
        <div className="flex flex-1 flex-col overflow-y-auto px-3.5 py-3 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium text-zinc-400">Orgo Workspace</label>
              <button
                type="button"
                onClick={() => void onRefreshFleet()}
                disabled={refreshingFleet}
                className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${refreshingFleet ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
            <select
              value={selectedWorkspace?.id || ""}
              onChange={(e) => onSelectWorkspace(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 text-xs text-zinc-100 focus:border-sky-500/60 focus:outline-none"
            >
              {workspaces.length === 0 ? (
                <option value="">Default workspace (auto-create)</option>
              ) : (
                workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({ws.desktops.length})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="rounded-xl border border-sky-500/20 bg-sky-500/[0.05] p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-100">Launch Linux Computer</span>
              <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                Orgo Cloud
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(["small", "medium", "large", "xl"] as OrgoInstancePresetId[]).map((id) => {
                const p = ORGO_INSTANCE_PRESETS[id];
                const active = preset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPreset(id)}
                    className={`rounded-lg border px-2.5 py-2 text-left transition cursor-pointer ${
                      active
                        ? "border-sky-400 bg-sky-500/20 text-zinc-100"
                        : "border-white/10 bg-black/30 text-zinc-400 hover:border-white/20 hover:text-zinc-200"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">{p.label}</span>
                      {id === "medium" && (
                        <span className="text-[9px] font-semibold uppercase text-emerald-300">
                          Default
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[10px] opacity-80">{p.badge}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={computerName}
                onChange={(e) => setComputerName(e.target.value)}
                placeholder="Name (optional)"
                className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500/60 focus:outline-none"
              />
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value as OrgoRegion)}
                className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500/60 focus:outline-none"
              >
                {REGION_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void handleLaunch()}
              disabled={launching}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-500 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
            >
              {launching ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              {launching
                ? "Provisioning…"
                : `Spin up ${ORGO_INSTANCE_PRESETS[preset].label} (${ORGO_INSTANCE_PRESETS[preset].cpu} vCPU · ${ORGO_INSTANCE_PRESETS[preset].ram} GB)`}
            </button>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-medium text-zinc-400">
              Existing Computers ({computers.length})
            </div>

            {computers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-zinc-500">
                No computers in this workspace yet. Spin up a Linux computer above.
              </div>
            ) : (
              computers.map((comp) => {
                const isSelected = activeComputer?.id === comp.id;
                const isBusy = busyCompId === comp.id;
                const isRunning = comp.status === "running";
                const isSuspended = comp.status === "suspended";

                return (
                  <div
                    key={comp.id}
                    className={`rounded-xl border p-3 transition ${
                      isSelected
                        ? "border-sky-500/45 bg-sky-500/10"
                        : "border-white/10 bg-white/[0.02] hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectComputer(comp)}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              isRunning
                                ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                                : comp.status === "creating" || comp.status === "restarting"
                                  ? "bg-amber-400 animate-pulse"
                                  : "bg-zinc-500"
                            }`}
                          />
                          <span className="truncate text-xs font-semibold text-zinc-100">
                            {comp.name}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[10px] text-zinc-400">
                          <span className="inline-flex items-center gap-1">
                            <Cpu className="h-3 w-3" />
                            {comp.cpu} vCPU
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <HardDrive className="h-3 w-3" />
                            {comp.ram} GB
                          </span>
                          <span className="uppercase">{comp.status}</span>
                        </div>
                      </button>

                      <div className="flex items-center gap-1">
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" />
                        ) : (
                          <>
                            {!isRunning && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleAction(comp.id, isSuspended ? "resume" : "start")
                                }
                                title={isSuspended ? "Resume" : "Start"}
                                className="rounded p-1 text-emerald-400 hover:bg-emerald-500/15 cursor-pointer"
                              >
                                <Play className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {isRunning && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleAction(comp.id, "restart")}
                                  title="Restart"
                                  className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-zinc-100 cursor-pointer"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleAction(comp.id, "stop")}
                                  title="Stop"
                                  className="rounded p-1 text-amber-400 hover:bg-amber-500/15 cursor-pointer"
                                >
                                  <Square className="h-3 w-3" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDelete(comp)}
                              title="Delete permanently"
                              className="rounded p-1 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </aside>
  );
}

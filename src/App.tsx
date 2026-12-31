import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Cpu,
  Eye,
  EyeOff,
  Hand,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  MousePointerClick,
  PanelRight,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Square,
  X,
} from "lucide-react";
import {
  ORGO_INSTANCE_PRESETS,
  type AppSettings,
  type OrgoComputer,
  type OrgoInstancePresetId,
  type OrgoRegion,
  type OrgoVncCredentials,
  type OrgoWorkspace,
  type PublicConfigResponse,
} from "../shared/types";
import { InspectorSidebar } from "./components/InspectorSidebar";
import { LaunchpadOverlay } from "./components/LaunchpadOverlay";
import { OpenSkyCommandBar } from "./components/OpenSkyCommandBar";
import { OpenSkyMark } from "./components/OpenSkyIcons";
import { SettingsModal } from "./components/SettingsModal";
import { VncDesktopCanvas, type VncConnectionState } from "./components/VncDesktopCanvas";
import { useOpenSkyVoice } from "./hooks/useOpenSkyVoice";
import { api } from "./lib/api";

const FALLBACK_SETTINGS: AppSettings = {
  liveModel: "gpt-live-1.2",
  voice: "marin",
  speechEagerness: "medium",
  orgoAgentModel: "orgo-agent",
  useOwnOpenAIKeyForOrgo: false,
  visionEnabledByDefault: false,
  visionFps: 4,
  maxSteps: 250,
  autoGreet: true,
  allowOrgoCliCredentials: false,
  privacyDisclosureAccepted: false,
  defaultPreset: "medium",
};

export function App() {
  const isMacElectron =
    Boolean(window.openSkyDesktop?.isElectron) && window.openSkyDesktop?.platform === "darwin";

  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [workspaces, setWorkspaces] = useState<OrgoWorkspace[]>([]);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState("");
  const [activeComputer, setActiveComputer] = useState<OrgoComputer | null>(null);
  const [vncCredentials, setVncCredentials] = useState<OrgoVncCredentials | null>(null);
  const [vncState, setVncState] = useState<VncConnectionState>("idle");
  const [videoTrack, setVideoTrack] = useState<MediaStreamTrack | null>(null);

  // Privacy-first: Vision starts OFF by default until explicitly enabled
  const [visionEnabled, setVisionEnabled] = useState(false);
  const [viewOnly, setViewOnly] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<"feed" | "computers">("feed");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [modalFocusNonce, setModalFocusNonce] = useState(0);
  const [reconnectNonce, setReconnectNonce] = useState(0);

  const [launching, setLaunching] = useState(false);
  const [refreshingFleet, setRefreshingFleet] = useState(false);
  const [banner, setBanner] = useState<{ kind: "error" | "warn" | "info"; text: string } | null>(
    null,
  );

  const lastEscPressRef = useRef<number>(0);
  const vncReqSeqRef = useRef<number>(0);
  const activeComputerIdRef = useRef<string | null>(null);
  activeComputerIdRef.current = activeComputer?.id || null;

  const settings = config?.settings || FALLBACK_SETTINGS;

  const voice = useOpenSkyVoice({
    computer: activeComputer,
    settings,
    videoTrack,
    visionEnabled,
    viewOnly,
  });

  // Load initial config
  useEffect(() => {
    void (async () => {
      try {
        const cfg = await api.getConfig();
        setConfig(cfg);
        setVisionEnabled(cfg.settings.visionEnabledByDefault);
      } catch (err) {
        setBanner({
          kind: "error",
          text: err instanceof Error ? err.message : "Failed to connect to local Open Sky backend.",
        });
      }
    })();
  }, []);

  // Track native Electron fullscreen
  useEffect(() => {
    const bridge = window.openSkyDesktop;
    if (bridge?.isFullscreen && bridge.onFullscreenChange) {
      void bridge.isFullscreen().then(setIsFullscreen).catch(() => {});
      return bridge.onFullscreenChange((full) => {
        setIsFullscreen(full);
        if (full) setSidebarOpen(false);
      });
    }
    const onFsChange = () => {
      const full = Boolean(document.fullscreenElement);
      setIsFullscreen(full);
      if (full) setSidebarOpen(false);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const bridge = window.openSkyDesktop;
    if (bridge?.setFullscreen) {
      const next = await bridge.setFullscreen(!isFullscreen);
      setIsFullscreen(next);
      if (next) setSidebarOpen(false);
      return;
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    } else {
      await document.documentElement.requestFullscreen().catch(() => {});
    }
  }, [isFullscreen]);

  const refreshFleet = useCallback(async () => {
    if (!config?.orgoKeyConfigured) return;
    setRefreshingFleet(true);
    try {
      const { workspaces: list } = await api.listWorkspaces();
      setWorkspaces(list);
      setSelectedWorkspaceId((prev) => {
        if (prev && list.some((w) => w.id === prev)) return prev;
        return list[0]?.id || "";
      });

      setActiveComputer((prev) => {
        if (!prev) return null;
        for (const ws of list) {
          const found = ws.desktops.find((d) => d.id === prev.id);
          if (found) return found;
        }
        return prev;
      });
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to load Orgo workspaces.",
      });
    } finally {
      setRefreshingFleet(false);
    }
  }, [config?.orgoKeyConfigured]);

  useEffect(() => {
    if (config?.orgoKeyConfigured) {
      void refreshFleet();
    } else {
      setWorkspaces([]);
      setSelectedWorkspaceId("");
    }
  }, [config?.orgoKeyConfigured, refreshFleet]);

  // Sequence-guarded VNC credential fetch so stale responses after computer switching are discarded
  const refreshVncCredentials = useCallback(
    async (computerId?: string): Promise<OrgoVncCredentials | null> => {
      const id = computerId || activeComputerIdRef.current;
      if (!id) return null;
      const reqSeq = ++vncReqSeqRef.current;
      try {
        const creds = await api.getVncCredentials(id);
        if (reqSeq !== vncReqSeqRef.current || activeComputerIdRef.current !== id) {
          return null;
        }
        setVncCredentials(creds);
        return creds;
      } catch (err) {
        if (reqSeq === vncReqSeqRef.current) {
          setBanner({
            kind: "warn",
            text: err instanceof Error ? err.message : "Could not load VNC display credentials.",
          });
        }
        return null;
      }
    },
    [],
  );

  const handleSelectComputer = useCallback(
    async (comp: OrgoComputer) => {
      vncReqSeqRef.current += 1;
      activeComputerIdRef.current = comp.id;
      setActiveComputer(comp);
      setVncCredentials(null);
      setBanner(null);

      if (comp.status === "running") {
        await refreshVncCredentials(comp.id);
      } else if (
        comp.status === "suspended" ||
        comp.status === "stopped" ||
        comp.status === "frozen"
      ) {
        setBanner({
          kind: "info",
          text: `${comp.name} is ${comp.status}. Click Start in the top bar to boot it.`,
        });
      }
    },
    [refreshVncCredentials],
  );

  // Poll transitioning computer until running, then connect VNC automatically
  useEffect(() => {
    if (!activeComputer) return;
    const transitioning = ["creating", "restarting", "resuming", "updating"].includes(
      activeComputer.status,
    );
    if (!transitioning) return;

    const watchedId = activeComputer.id;
    const timer = window.setInterval(async () => {
      try {
        const { computer: fresh } = await api.getComputer(watchedId);
        if (activeComputerIdRef.current !== watchedId) return;
        setActiveComputer(fresh);
        if (fresh.status === "running") {
          await refreshVncCredentials(fresh.id);
          await refreshFleet();
        }
      } catch {
        // transient poll error while booting
      }
    }, 2500);

    return () => window.clearInterval(timer);
  }, [activeComputer, refreshFleet, refreshVncCredentials]);

  const handleLaunchComputer = useCallback(
    async (opts: {
      preset: OrgoInstancePresetId;
      name: string;
      region: OrgoRegion;
      workspaceId?: string;
    }) => {
      const spec = ORGO_INSTANCE_PRESETS[opts.preset];
      setLaunching(true);
      setBanner(null);
      try {
        const result = await api.createComputer({
          workspace_id: opts.workspaceId || selectedWorkspaceId || undefined,
          name: opts.name || undefined,
          os: "linux",
          cpu: spec.cpu,
          ram: spec.ram,
          disk_size_gb: spec.disk_size_gb,
          resolution: spec.resolution,
          region: opts.region,
        });

        vncReqSeqRef.current += 1;
        activeComputerIdRef.current = result.computer.id;
        setActiveComputer(result.computer);
        if (result.vnc) {
          setVncCredentials(result.vnc);
        } else if (result.computer.status === "running") {
          await refreshVncCredentials(result.computer.id);
        }

        if (result.warning) {
          setBanner({ kind: "warn", text: result.warning });
        }

        setSidebarTab("feed");
        await refreshFleet();
      } catch (err) {
        setBanner({
          kind: "error",
          text: err instanceof Error ? err.message : "Failed to launch Orgo computer.",
        });
      } finally {
        setLaunching(false);
      }
    },
    [refreshFleet, refreshVncCredentials, selectedWorkspaceId],
  );

  const handleComputerAction = useCallback(
    async (id: string, action: "start" | "stop" | "restart" | "resume") => {
      setBanner(null);
      try {
        await api.computerAction(id, action);
        if (activeComputer?.id === id) {
          vncReqSeqRef.current += 1;
          setVncCredentials(null);
          if (action === "stop") {
            setActiveComputer((prev) => (prev ? { ...prev, status: "stopped" } : null));
          } else {
            setActiveComputer((prev) =>
              prev
                ? {
                    ...prev,
                    status: action === "restart" ? "restarting" : "resuming",
                  }
                : null,
            );
          }
        }
        await refreshFleet();
      } catch (err) {
        setBanner({
          kind: "error",
          text: err instanceof Error ? err.message : `Failed to ${action} computer.`,
        });
      }
    },
    [activeComputer?.id, refreshFleet],
  );

  const handleDeleteComputer = useCallback(
    async (id: string) => {
      setBanner(null);
      try {
        await api.deleteComputer(id);
        if (activeComputer?.id === id) {
          vncReqSeqRef.current += 1;
          activeComputerIdRef.current = null;
          setActiveComputer(null);
          setVncCredentials(null);
        }
        await refreshFleet();
      } catch (err) {
        setBanner({
          kind: "error",
          text: err instanceof Error ? err.message : "Failed to delete computer.",
        });
      }
    },
    [activeComputer?.id, refreshFleet],
  );

  // Double-tap Escape triggers Emergency Stop UNCONDITIONALLY (clears pending delegations + active runs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const now = Date.now();
      if (now - lastEscPressRef.current < 450) {
        lastEscPressRef.current = 0;
        void voice.emergencyStop();
      } else {
        lastEscPressRef.current = now;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [voice]);

  // Wire Electron native macOS menu & global shortcuts
  useEffect(() => {
    const bridge = window.openSkyDesktop;
    if (!bridge) return;
    const unsubs = [
      bridge.onShortcut("open-settings", () => setSettingsOpen(true)),
      bridge.onShortcut("focus-modal", () => setModalFocusNonce((n) => n + 1)),
      bridge.onShortcut("toggle-voice", () => {
        if (voice.voiceState === "connected") {
          voice.stopVoiceSession();
        } else {
          void voice.startVoiceSession();
        }
      }),
      bridge.onShortcut("toggle-mute", () => voice.toggleMute()),
      bridge.onShortcut("emergency-stop", () => void voice.emergencyStop()),
    ];
    return () => unsubs.forEach((u) => u());
  }, [voice]);

  // Full session revocation whenever credentials change or are removed
  const handleConfigSaved = (updated: PublicConfigResponse, credentialsChanged: boolean) => {
    setConfig(updated);
    setVisionEnabled(updated.settings.visionEnabledByDefault);

    if (credentialsChanged) {
      vncReqSeqRef.current += 1;
      voice.revokeSession("Credentials updated — active voice and display sessions were reset.");
      setVncCredentials(null);
      if (!updated.orgoKeyConfigured) {
        activeComputerIdRef.current = null;
        setActiveComputer(null);
        setWorkspaces([]);
      }
    }
  };

  const auraClass = voice.agentState.running
    ? "opensky-aura-acting"
    : voice.voiceState === "connected"
      ? "opensky-aura-listening"
      : "";

  const activeErrorText = voice.modelUnavailableWarning || voice.voiceError || banner?.text || null;
  const activeErrorKind =
    voice.modelUnavailableWarning || voice.voiceError ? "error" : banner?.kind || "info";

  const isComputerLive = Boolean(activeComputer && activeComputer.status === "running");

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#07090d] text-zinc-100">
      {/* Native macOS Top Bar */}
      {!isFullscreen && (
        <header
          className={`app-drag flex h-12 shrink-0 items-center justify-between border-b border-white/10 bg-[#0b0e14]/95 px-3 select-none ${
            isMacElectron ? "pl-20" : "pl-4"
          }`}
        >
          <div className="app-no-drag flex items-center gap-2.5 min-w-0">
            <div className="flex items-center gap-2">
              <OpenSkyMark size={24} className="rounded-[6px] shadow-sm" />
              <span className="text-xs font-semibold tracking-tight text-white">Open Sky</span>
            </div>

            <span className="text-zinc-700">/</span>

            {activeComputer ? (
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(true);
                  setSidebarTab("computers");
                }}
                className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs transition hover:border-white/20 hover:bg-white/[0.07] cursor-pointer"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    activeComputer.status === "running"
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                      : "bg-amber-400 animate-pulse"
                  }`}
                />
                <span className="max-w-36 truncate font-medium text-zinc-100">
                  {activeComputer.name}
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                  <Cpu className="h-2.5 w-2.5" />
                  {activeComputer.cpu}c · {activeComputer.ram}GB
                </span>
              </button>
            ) : (
              <span className="text-xs text-zinc-500">No computer active</span>
            )}

            {activeComputer && (
              <div className="flex items-center gap-1">
                {activeComputer.status !== "running" && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleComputerAction(
                        activeComputer.id,
                        activeComputer.status === "suspended" ? "resume" : "start",
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 px-2 py-1 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/30 cursor-pointer"
                  >
                    <Play className="h-3 w-3" />
                    Start
                  </button>
                )}
                {activeComputer.status === "running" && (
                  <>
                    <button
                      type="button"
                      onClick={() => setReconnectNonce((n) => n + 1)}
                      title="Reconnect display"
                      className="rounded-md p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleComputerAction(activeComputer.id, "restart")}
                      title="Restart cloud computer"
                      className="rounded-md p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleComputerAction(activeComputer.id, "stop")}
                      title="Stop cloud computer (preserves disk)"
                      className="rounded-md p-1.5 text-zinc-400 transition hover:bg-amber-500/15 hover:text-amber-300 cursor-pointer"
                    >
                      <Square className="h-3 w-3" />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="app-no-drag flex items-center gap-1.5">
            {isComputerLive && (
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                title="Fullscreen cloud desktop (Ctrl+Cmd+F)"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-white/[0.1] cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Fullscreen</span>
              </button>
            )}

            {/* Opt-in GPT-Live-1.2 Screen Vision Toggle (OFF by default) */}
            <button
              type="button"
              onClick={() => setVisionEnabled((v) => !v)}
              title={
                visionEnabled
                  ? "Screen video sharing to OpenAI GPT-Live-1.2 is ON (click to stop transmitting video frames)"
                  : "Screen video sharing to OpenAI is OFF (audio only). Click to opt in to sending live desktop frames to GPT-Live-1.2."
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                voice.visionStreaming
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : visionEnabled
                    ? "border-sky-500/35 bg-sky-500/10 text-sky-300"
                    : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {visionEnabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span>
                {voice.visionStreaming
                  ? "Vision Live"
                  : visionEnabled
                    ? "Vision Armed"
                    : "Vision Off"}
              </span>
            </button>

            {/* View-Only Safety Lock (blocks BOTH local input and remote agent actions) */}
            {activeComputer && (
              <button
                type="button"
                onClick={() => setViewOnly((v) => !v)}
                title={
                  viewOnly
                    ? "View-Only safety lock is ON (blocks local clicks/typing AND agent actions). Click to re-enable control."
                    : "Interactive control enabled. Click to enable View-Only safety lock (blocks local input and agent actions)."
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                  viewOnly
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                    : "border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07]"
                }`}
              >
                {viewOnly ? (
                  <>
                    <Hand className="h-3.5 w-3.5" />
                    View Only
                  </>
                ) : (
                  <>
                    <MousePointerClick className="h-3.5 w-3.5" />
                    Interactive
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setSidebarOpen((o) => !o)}
              title="Toggle Live Feed & Computer Fleet sidebar"
              className={`rounded-lg border p-1.5 transition cursor-pointer ${
                sidebarOpen
                  ? "border-white/15 bg-white/10 text-zinc-100"
                  : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <PanelRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="Settings & API Keys (Cmd+,)"
              className="relative rounded-lg border border-white/10 bg-white/[0.03] p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <Settings className="h-4 w-4" />
              {(!config?.orgoKeyConfigured || !config?.openaiKeyConfigured) && (
                <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0b0e14] bg-amber-400" />
              )}
            </button>
          </div>
        </header>
      )}

      {/* Main Content Area */}
      <div className="relative flex flex-1 overflow-hidden">
        <main className="relative flex-1 overflow-hidden bg-[#07090d]">
          {isComputerLive && activeComputer && vncCredentials ? (
            <VncDesktopCanvas
              computer={activeComputer}
              credentials={vncCredentials}
              viewOnly={viewOnly}
              visionEnabled={visionEnabled}
              visionFps={settings.visionFps}
              reconnectNonce={reconnectNonce}
              onRefreshCredentials={() => refreshVncCredentials(activeComputer.id)}
              onConnectionStateChange={(st) => setVncState(st)}
              onVideoTrackChange={setVideoTrack}
            />
          ) : activeComputer &&
            ["creating", "restarting", "resuming", "updating"].includes(activeComputer.status) ? (
            <div className="flex h-full flex-col items-center justify-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
              <div className="text-sm font-medium text-zinc-100">
                Booting {activeComputer.name} ({activeComputer.cpu} vCPU · {activeComputer.ram} GB)…
              </div>
              <div className="text-xs text-zinc-400">
                Status: <span className="uppercase text-sky-300">{activeComputer.status}</span> —
                display will connect automatically once ready.
              </div>
            </div>
          ) : (
            <LaunchpadOverlay
              config={config}
              workspaces={workspaces}
              launching={launching}
              onOpenSettings={() => setSettingsOpen(true)}
              onLaunchComputer={handleLaunchComputer}
              onSelectComputer={(comp) => void handleSelectComputer(comp)}
            />
          )}

          {/* Subtle luminous edge aura while listening or acting */}
          {auraClass && (
            <div
              className={`pointer-events-none absolute inset-0 z-20 transition-all duration-300 ${auraClass}`}
            />
          )}

          {/* ALWAYS-VISIBLE Privacy Indicator in Fullscreen when Mic or Screen Vision is Active */}
          {isFullscreen && (voice.voiceState === "connected" || voice.visionStreaming) && (
            <div className="pointer-events-none fixed top-3 left-3 z-40 flex items-center gap-2 rounded-full border border-white/15 bg-zinc-950/85 px-3 py-1 text-[11px] font-medium text-zinc-100 shadow-xl backdrop-blur-xl">
              {voice.voiceState === "connected" && (
                <span className="inline-flex items-center gap-1.5 text-sky-300">
                  <Mic className="h-3 w-3" />
                  {voice.muted ? "Mic Muted" : "Mic Live"}
                </span>
              )}
              {voice.visionStreaming && (
                <span className="inline-flex items-center gap-1.5 text-emerald-300">
                  <Eye className="h-3 w-3" />
                  Vision Streaming
                </span>
              )}
            </div>
          )}

          {/* Hover-only Fullscreen Exit Controls */}
          {isFullscreen && (
            <div className="group fixed top-2 right-2 z-40 p-1">
              <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-zinc-950/80 px-2.5 py-1 text-[11px] text-zinc-200 opacity-0 shadow-2xl backdrop-blur-xl transition-opacity duration-200 group-hover:opacity-100">
                <button
                  type="button"
                  onClick={() => setVisionEnabled((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 hover:bg-white/10 cursor-pointer"
                >
                  {visionEnabled ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  {visionEnabled ? "Vision On" : "Vision Off"}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 font-medium text-white hover:bg-white/20 cursor-pointer"
                >
                  <Minimize2 className="h-3 w-3" />
                  Exit
                </button>
              </div>
            </div>
          )}

          {/* Error / Warning Toast Banner */}
          {activeErrorText && (
            <div className="absolute inset-x-0 top-4 z-40 flex justify-center px-4">
              <div
                className={`flex max-w-xl items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-xl ${
                  activeErrorKind === "error"
                    ? "border-rose-500/35 bg-rose-950/90 text-rose-100"
                    : activeErrorKind === "warn"
                      ? "border-amber-500/35 bg-amber-950/90 text-amber-100"
                      : "border-sky-500/35 bg-sky-950/90 text-sky-100"
                }`}
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span className="flex-1 leading-snug">{activeErrorText}</span>
                <button
                  type="button"
                  onClick={() => {
                    setBanner(null);
                    voice.dismissError();
                  }}
                  className="rounded p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Floating Open Sky Command Bar */}
          <OpenSkyCommandBar
            voiceState={voice.voiceState}
            muted={voice.muted}
            visionStreaming={voice.visionStreaming}
            micLevel={voice.micLevel}
            assistantLevel={voice.assistantLevel}
            liveUserCaption={voice.liveUserCaption}
            liveAssistantCaption={voice.liveAssistantCaption}
            sessionElapsedSec={voice.sessionElapsedSec}
            activeModel={voice.activeModel}
            agentState={voice.agentState}
            computerReady={isComputerLive}
            viewOnly={viewOnly}
            focusNonce={modalFocusNonce}
            onStartVoice={() => {
              if (!config?.openaiKeyConfigured) {
                setSettingsOpen(true);
                return;
              }
              void voice.startVoiceSession();
            }}
            onStopVoice={voice.stopVoiceSession}
            onToggleMute={voice.toggleMute}
            onSendText={(txt) => void voice.sendTextCommand(txt)}
            onEmergencyStop={() => void voice.emergencyStop()}
          />

          {activeComputer && !isFullscreen && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-20 hidden lg:flex items-center gap-2 rounded-full border border-white/10 bg-zinc-950/75 px-3 py-1 text-[10px] text-zinc-400 backdrop-blur-md">
              <span>Display: {vncState}</span>
              <span>·</span>
              <span>Voice: {settings.liveModel}</span>
              <span>·</span>
              <span>Agent: {settings.orgoAgentModel}</span>
            </div>
          )}
        </main>

        <InspectorSidebar
          open={sidebarOpen}
          activeTab={sidebarTab}
          onTabChange={setSidebarTab}
          timeline={voice.timeline}
          onClearTimeline={voice.clearTimeline}
          workspaces={workspaces}
          selectedWorkspaceId={selectedWorkspaceId}
          onSelectWorkspace={setSelectedWorkspaceId}
          activeComputer={activeComputer}
          onSelectComputer={(comp) => void handleSelectComputer(comp)}
          onRefreshFleet={refreshFleet}
          onLaunchComputer={handleLaunchComputer}
          onComputerAction={handleComputerAction}
          onDeleteComputer={handleDeleteComputer}
          launching={launching}
          refreshingFleet={refreshingFleet}
        />
      </div>

      <SettingsModal
        open={settingsOpen}
        config={config}
        onClose={() => setSettingsOpen(false)}
        onSaved={handleConfigSaved}
      />
    </div>
  );
}

export default App;

import { useEffect, useState } from "react";
import {
  Cpu,
  HardDrive,
  KeyRound,
  Loader2,
  Mic,
  Play,
  Rocket,
  Server,
  ShieldCheck,
} from "lucide-react";
import {
  ORGO_INSTANCE_PRESETS,
  type OrgoComputer,
  type OrgoInstancePresetId,
  type OrgoRegion,
  type OrgoWorkspace,
  type PublicConfigResponse,
} from "../../shared/types";
import { OpenSkyMark } from "./OpenSkyIcons";

interface LaunchpadOverlayProps {
  config: PublicConfigResponse | null;
  workspaces: OrgoWorkspace[];
  launching: boolean;
  onOpenSettings: () => void;
  onLaunchComputer: (opts: {
    preset: OrgoInstancePresetId;
    name: string;
    region: OrgoRegion;
    workspaceId?: string;
  }) => Promise<void>;
  onSelectComputer: (comp: OrgoComputer) => void;
}

export function LaunchpadOverlay({
  config,
  workspaces,
  launching,
  onOpenSettings,
  onLaunchComputer,
  onSelectComputer,
}: LaunchpadOverlayProps) {
  const [preset, setPreset] = useState<OrgoInstancePresetId>(
    config?.settings.defaultPreset || "medium",
  );
  const [customName, setCustomName] = useState("");
  const [region, setRegion] = useState<OrgoRegion>("us");

  useEffect(() => {
    if (config?.settings.defaultPreset) {
      setPreset(config.settings.defaultPreset);
    }
  }, [config?.settings.defaultPreset]);

  const allComputers = workspaces.flatMap((ws) => ws.desktops);
  const needsKeys = !config?.orgoKeyConfigured || !config?.openaiKeyConfigured;

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-y-auto bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.12),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(16,185,129,0.08),_transparent_50%)] p-8 pb-28">
      <div className="w-full max-w-2xl space-y-6">
        {/* Hero */}
        <div className="text-center space-y-3">
          <div className="flex justify-center">
            <OpenSkyMark size={52} className="shadow-[0_12px_36px_rgba(14,165,233,0.3)] rounded-2xl" />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-white">Open Sky</h1>
          <p className="mx-auto max-w-lg text-sm leading-relaxed text-zinc-400">
            Voice-first desktop client for Orgo cloud Linux computers. Talk naturally with OpenAI{" "}
            <code className="rounded bg-white/5 px-1.5 py-0.5 text-sky-300">gpt-live-1.2</code>{" "}
            and delegate computer actions to Orgo&apos;s{" "}
            <code className="rounded bg-white/5 px-1.5 py-0.5 text-emerald-300">orgo-agent</code>.
          </p>
        </div>

        {/* Step 1: Missing Keys + Privacy Disclosure */}
        {needsKeys ? (
          <div className="rounded-2xl border border-white/10 bg-zinc-950/85 p-6 shadow-2xl backdrop-blur-xl space-y-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-100">Orgo API Key</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      config?.orgoKeyConfigured
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {config?.orgoKeyConfigured ? "Ready" : "Required"}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
                  Provisions cloud Linux desktops and runs Orgo&apos;s computer-use agent.
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-100">OpenAI API Key</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      config?.openaiKeyConfigured
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {config?.openaiKeyConfigured ? "Ready" : "Required"}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
                  Powers real-time full-duplex voice and opt-in screen vision via{" "}
                  <code>gpt-live-1.2</code>.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/20 bg-sky-500/[0.05] p-3.5 text-[11px] leading-relaxed text-zinc-300">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
              <div>
                <strong>Local-first security:</strong> API keys stay on your Mac (encrypted with
                macOS Keychain when available), the loopback API uses a per-launch random token,
                and desktop video sharing to OpenAI starts <strong>OFF by default</strong>.
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenSettings}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200 cursor-pointer"
            >
              <KeyRound className="h-4 w-4" />
              Configure API Keys
            </button>
          </div>
        ) : (
          /* Step 2: Launch Linux Computer (Medium safe default; XL selectable) */
          <div className="rounded-2xl border border-white/10 bg-zinc-950/85 p-6 shadow-2xl backdrop-blur-xl space-y-5">
            <div className="grid grid-cols-4 gap-2">
              {(["small", "medium", "large", "xl"] as OrgoInstancePresetId[]).map((id) => {
                const p = ORGO_INSTANCE_PRESETS[id];
                const selected = preset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPreset(id)}
                    className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                      selected
                        ? "border-sky-400 bg-sky-500/15 shadow-[0_0_24px_rgba(56,189,248,0.18)]"
                        : "border-white/10 bg-white/[0.02] hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white">{p.label}</span>
                      {id === "medium" && (
                        <span className="rounded bg-emerald-400/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-emerald-300">
                          Default
                        </span>
                      )}
                      {id === "xl" && (
                        <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-amber-300">
                          Max
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] font-medium text-zinc-300">
                      {p.cpu} vCPU · {p.ram} GB
                    </div>
                    <div className="mt-0.5 text-[10px] text-zinc-500">{p.disk_size_gb} GB disk</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Computer name (optional, e.g. open-sky-vm)"
                className="col-span-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500/60 focus:outline-none"
              />
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value as OrgoRegion)}
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-xs text-zinc-100 focus:border-sky-500/60 focus:outline-none"
              >
                <option value="us">Region: Auto (US)</option>
                <option value="sjc">San Jose (SJC)</option>
                <option value="lax">Los Angeles (LAX)</option>
                <option value="nyc">New York (NYC)</option>
                <option value="ash">Ashburn (ASH)</option>
                <option value="chi">Chicago (CHI)</option>
                <option value="dal">Dallas (DAL)</option>
                <option value="eu">Europe (London)</option>
                <option value="apac">Asia Pacific (Sydney)</option>
              </select>
            </div>

            <button
              type="button"
              disabled={launching}
              onClick={() =>
                void onLaunchComputer({
                  preset,
                  name: customName.trim(),
                  region,
                })
              }
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 py-3.5 text-sm font-semibold text-slate-950 shadow-[0_0_28px_rgba(56,189,248,0.24)] transition hover:brightness-110 disabled:opacity-60 cursor-pointer"
            >
              {launching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Provisioning {ORGO_INSTANCE_PRESETS[preset].label} Linux Computer on Orgo…
                </>
              ) : (
                <>
                  <Rocket className="h-4 w-4" />
                  Spin up {ORGO_INSTANCE_PRESETS[preset].label} Cloud Linux (
                  {ORGO_INSTANCE_PRESETS[preset].cpu} vCPU · {ORGO_INSTANCE_PRESETS[preset].ram} GB
                  RAM)
                </>
              )}
            </button>

            {allComputers.length > 0 && (
              <div className="border-t border-white/10 pt-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                  <Server className="h-3.5 w-3.5" />
                  Or connect to an existing Orgo computer
                </div>
                <div className="grid max-h-40 grid-cols-2 gap-2 overflow-y-auto pr-1">
                  {allComputers.map((comp) => (
                    <button
                      key={comp.id}
                      type="button"
                      onClick={() => onSelectComputer(comp)}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-left transition hover:border-sky-400/50 hover:bg-sky-500/10 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              comp.status === "running" ? "bg-emerald-400" : "bg-zinc-500"
                            }`}
                          />
                          <span className="truncate text-xs font-semibold text-zinc-100">
                            {comp.name}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[10px] text-zinc-400">
                          <span className="inline-flex items-center gap-0.5">
                            <Cpu className="h-2.5 w-2.5" /> {comp.cpu} vCPU
                          </span>
                          <span className="inline-flex items-center gap-0.5">
                            <HardDrive className="h-2.5 w-2.5" /> {comp.ram} GB
                          </span>
                          <span className="uppercase">{comp.status}</span>
                        </div>
                      </div>
                      <Play className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-center gap-5 pt-1 text-[11px] text-zinc-500">
              <span className="inline-flex items-center gap-1.5">
                <Mic className="h-3 w-3 text-sky-400" />
                Cmd+Shift+V starts Voice
              </span>
              <span>·</span>
              <span>Double-tap Esc stops agent immediately</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

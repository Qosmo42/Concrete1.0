import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  KeyRound,
  Loader2,
  Lock,
  Mic,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import {
  LIVE_VOICE_OPTIONS,
  ORGO_AGENT_MODELS,
  ORGO_INSTANCE_PRESETS,
  type AppSettings,
  type LiveModel,
  type OrgoAgentModel,
  type OrgoInstancePresetId,
  type PublicConfigResponse,
  type SpeechEagerness,
} from "../../shared/types";
import { api } from "../lib/api";

interface SettingsModalProps {
  open: boolean;
  config: PublicConfigResponse | null;
  onClose: () => void;
  onSaved: (updated: PublicConfigResponse, credentialsChanged: boolean) => void;
}

function formatKeySource(source: string): string {
  switch (source) {
    case "keychain":
      return "macOS Keychain";
    case "plaintext":
      return "Local 0600 file";
    case "env":
      return "Environment";
    case "orgo_cli":
      return "Orgo CLI (opt-in)";
    default:
      return "Not set";
  }
}

export function SettingsModal({ open, config, onClose, onSaved }: SettingsModalProps) {
  const [orgoKeyInput, setOrgoKeyInput] = useState("");
  const [openaiKeyInput, setOpenaiKeyInput] = useState("");
  const [settings, setSettings] = useState<AppSettings | null>(config?.settings || null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [orgoTest, setOrgoTest] = useState<{
    status: "idle" | "loading" | "ok" | "error";
    message?: string;
  }>({ status: "idle" });

  const [openaiTest, setOpenaiTest] = useState<{
    status: "idle" | "loading" | "ok" | "error";
    message?: string;
  }>({ status: "idle" });

  useEffect(() => {
    if (open && config) {
      setSettings(config.settings);
      setOrgoKeyInput("");
      setOpenaiKeyInput("");
      setSaveError(null);
      setOrgoTest({ status: "idle" });
      setOpenaiTest({ status: "idle" });
    }
  }, [open, config]);

  if (!open || !settings) return null;

  const handleTestOrgo = async () => {
    setOrgoTest({ status: "loading" });
    try {
      const res = await api.testOrgo(orgoKeyInput.trim() || undefined);
      setOrgoTest({
        status: "ok",
        message: `Connected · ${res.workspaceCount} workspace${res.workspaceCount === 1 ? "" : "s"}, ${res.computerCount} computer${res.computerCount === 1 ? "" : "s"}`,
      });
    } catch (err) {
      setOrgoTest({
        status: "error",
        message: err instanceof Error ? err.message : "Failed to verify Orgo key",
      });
    }
  };

  const handleTestOpenAI = async () => {
    setOpenaiTest({ status: "loading" });
    try {
      const res = await api.testOpenAI(openaiKeyInput.trim() || undefined);
      if (res.hasGptLive12) {
        setOpenaiTest({
          status: "ok",
          message: "Connected · gpt-live-1.2 is enabled on this API key.",
        });
      } else if (res.hasGptLive11) {
        setOpenaiTest({
          status: "ok",
          message:
            "Connected · gpt-live-1.1 found (gpt-live-1.2 not listed yet — you can try it or select gpt-live-1.1).",
        });
      } else {
        setOpenaiTest({
          status: "ok",
          message: "OpenAI key verified. Live models may require Live API access on your org.",
        });
      }
    } catch (err) {
      setOpenaiTest({
        status: "error",
        message: err instanceof Error ? err.message : "Failed to verify OpenAI key",
      });
    }
  };

  const handleRemoveKey = async (which: "orgo" | "openai") => {
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await api.updateConfig(
        which === "orgo" ? { clearOrgoApiKey: true } : { clearOpenaiApiKey: true },
      );
      if (which === "orgo") {
        setOrgoKeyInput("");
        setOrgoTest({ status: "idle" });
      } else {
        setOpenaiKeyInput("");
        setOpenaiTest({ status: "idle" });
      }
      onSaved(updated, true);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to remove key");
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);
    const keyUpdated =
      Boolean(orgoKeyInput.trim()) ||
      Boolean(openaiKeyInput.trim()) ||
      settings.allowOrgoCliCredentials !== config?.settings.allowOrgoCliCredentials;
    try {
      const updated = await api.updateConfig({
        ...(orgoKeyInput.trim() ? { orgoApiKey: orgoKeyInput.trim() } : {}),
        ...(openaiKeyInput.trim() ? { openaiApiKey: openaiKeyInput.trim() } : {}),
        settings: {
          ...settings,
          privacyDisclosureAccepted: true,
        },
      });
      onSaved(updated, keyUpdated);
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d1118] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
              <Settings2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Open Sky Settings</h2>
              <p className="text-xs text-zinc-400">
                {config?.keychainAvailable
                  ? "API keys are encrypted with macOS Keychain (Electron safeStorage) on disk (mode 0600)"
                  : "API keys are stored locally in a restricted mode-0600 config file"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {config?.storageWarning && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <p className="leading-relaxed">{config.storageWarning}</p>
            </div>
          )}

          {/* Privacy & Data Flow Disclosure */}
          <div className="rounded-xl border border-sky-500/20 bg-sky-500/[0.05] p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
              <ShieldCheck className="h-4 w-4" />
              Data Flow &amp; Privacy Notice
            </div>
            <ul className="space-y-1 pl-4 text-[11px] leading-relaxed text-zinc-300 list-disc">
              <li>
                <strong>OpenAI (gpt-live-1.2):</strong> receives your microphone audio while Talk is
                active, and receives cloud desktop video frames <em>only</em> when you explicitly
                enable Vision.
              </li>
              <li>
                <strong>Orgo (orgo-agent):</strong> provisions your cloud Linux VM and takes
                screenshots/actions inside that VM whenever you delegate a task — even when OpenAI
                Vision is turned off.
              </li>
            </ul>
          </div>

          {/* API Credentials */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <KeyRound className="h-3.5 w-3.5 text-sky-400" />
              API Credentials
            </div>

            {/* Orgo Key */}
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-zinc-200">
                  Orgo API Key <span className="text-zinc-500">(orgo.ai/api-keys)</span>
                </label>
                <div className="flex items-center gap-2">
                  {config?.orgoKeyConfigured ? (
                    <>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                        <Lock className="h-3 w-3" />
                        {formatKeySource(config.orgoKeySource)} ({config.orgoKeyPreview})
                      </span>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleRemoveKey("orgo")}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300 transition hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    </>
                  ) : (
                    <span className="text-[11px] text-amber-400">Not set</span>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={orgoKeyInput}
                  onChange={(e) => setOrgoKeyInput(e.target.value)}
                  placeholder={
                    config?.orgoKeyConfigured
                      ? "Leave blank to keep saved Orgo key, or paste a replacement"
                      : "Paste your Orgo API key"
                  }
                  className="flex-1 rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleTestOrgo()}
                  disabled={orgoTest.status === "loading"}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-50 cursor-pointer"
                >
                  {orgoTest.status === "loading" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Test
                </button>
              </div>
              {orgoTest.message && (
                <div
                  className={`flex items-center gap-1.5 text-xs ${
                    orgoTest.status === "ok" ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {orgoTest.status === "ok" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{orgoTest.message}</span>
                </div>
              )}

              <label className="flex items-center justify-between pt-1 text-[11px] text-zinc-400 cursor-pointer">
                <span>
                  Opt in to reading local Orgo CLI credentials (<code>~/.orgo/credentials.json</code>)
                  when no key is saved above
                </span>
                <input
                  type="checkbox"
                  checked={settings.allowOrgoCliCredentials}
                  onChange={(e) =>
                    setSettings({ ...settings, allowOrgoCliCredentials: e.target.checked })
                  }
                  className="ml-3 h-3.5 w-3.5 accent-sky-500"
                />
              </label>
            </div>

            {/* OpenAI Key */}
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-zinc-200">
                  OpenAI API Key <span className="text-zinc-500">(for gpt-live-1.2 WebRTC)</span>
                </label>
                <div className="flex items-center gap-2">
                  {config?.openaiKeyConfigured ? (
                    <>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                        <Lock className="h-3 w-3" />
                        {formatKeySource(config.openaiKeySource)} ({config.openaiKeyPreview})
                      </span>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleRemoveKey("openai")}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300 transition hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    </>
                  ) : (
                    <span className="text-[11px] text-amber-400">Not set</span>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={openaiKeyInput}
                  onChange={(e) => setOpenaiKeyInput(e.target.value)}
                  placeholder={
                    config?.openaiKeyConfigured
                      ? "Leave blank to keep saved OpenAI key, or paste a replacement"
                      : "Paste your OpenAI API key"
                  }
                  className="flex-1 rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleTestOpenAI()}
                  disabled={openaiTest.status === "loading"}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-50 cursor-pointer"
                >
                  {openaiTest.status === "loading" && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Test
                </button>
              </div>
              {openaiTest.message && (
                <div
                  className={`flex items-center gap-1.5 text-xs ${
                    openaiTest.status === "ok" ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {openaiTest.status === "ok" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{openaiTest.message}</span>
                </div>
              )}
            </div>
          </section>

          {/* GPT-Live Voice Settings */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Mic className="h-3.5 w-3.5 text-sky-400" />
              GPT-Live Voice &amp; Live Vision
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300">OpenAI Live Model</label>
                <select
                  value={settings.liveModel}
                  onChange={(e) =>
                    setSettings({ ...settings, liveModel: e.target.value as LiveModel })
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-zinc-100 focus:border-sky-500/60 focus:outline-none"
                >
                  <option value="gpt-live-1.2">gpt-live-1.2 (Voice + Live Video)</option>
                  <option value="gpt-live-1.1">gpt-live-1.1 (Voice only fallback)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300">Voice</label>
                <select
                  value={settings.voice}
                  onChange={(e) => setSettings({ ...settings, voice: e.target.value })}
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-zinc-100 focus:border-sky-500/60 focus:outline-none"
                >
                  {LIVE_VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} — {v.detail}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300">Speech Eagerness</label>
                <select
                  value={settings.speechEagerness}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      speechEagerness: e.target.value as SpeechEagerness,
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-zinc-100 focus:border-sky-500/60 focus:outline-none"
                >
                  <option value="high">High (Fastest turn pickup)</option>
                  <option value="medium">Medium (Balanced · Default)</option>
                  <option value="low">Low (More time to finish sentences)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center justify-between text-xs text-zinc-300">
                  <span className="inline-flex items-center gap-1">
                    <Eye className="h-3 w-3 text-sky-400" />
                    Screen Video FPS
                  </span>
                  <span className="font-mono text-sky-400">{settings.visionFps} fps</span>
                </label>
                <input
                  type="range"
                  min={1}
                  max={6}
                  step={1}
                  value={settings.visionFps}
                  onChange={(e) =>
                    setSettings({ ...settings, visionFps: Number(e.target.value) })
                  }
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </div>
            </div>

            <label className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-3.5 py-2.5 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-zinc-200">
                  Enable desktop video to GPT-Live-1.2 on startup (Opt-In)
                </div>
                <div className="text-[11px] text-zinc-400">
                  Off by default for privacy. When enabled, sends live cloud desktop frames to
                  OpenAI over WebRTC ($0.07/min vs $0.05/min audio-only).
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.visionEnabledByDefault}
                onChange={(e) =>
                  setSettings({ ...settings, visionEnabledByDefault: e.target.checked })
                }
                className="h-4 w-4 accent-sky-500"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-3.5 py-2.5 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-zinc-200">Greet on connect</div>
                <div className="text-[11px] text-zinc-400">
                  Have Open Sky briefly confirm connection when starting a voice session
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoGreet}
                onChange={(e) => setSettings({ ...settings, autoGreet: e.target.checked })}
                className="h-4 w-4 accent-sky-500"
              />
            </label>
          </section>

          {/* Orgo Computer Agent Settings */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              Orgo Cloud Computers &amp; Built-In Agent
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300">Default VM Size</label>
                <select
                  value={settings.defaultPreset}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      defaultPreset: e.target.value as OrgoInstancePresetId,
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-zinc-100 focus:border-sky-500/60 focus:outline-none"
                >
                  {(["small", "medium", "large", "xl"] as OrgoInstancePresetId[]).map((id) => (
                    <option key={id} value={id}>
                      {ORGO_INSTANCE_PRESETS[id].label} ({ORGO_INSTANCE_PRESETS[id].badge})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300">Computer Agent Model</label>
                <select
                  value={settings.orgoAgentModel}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      orgoAgentModel: e.target.value as OrgoAgentModel,
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-zinc-100 focus:border-sky-500/60 focus:outline-none"
                >
                  {ORGO_AGENT_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300">Max Steps / Run</label>
                <select
                  value={settings.maxSteps}
                  onChange={(e) => setSettings({ ...settings, maxSteps: Number(e.target.value) })}
                  className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-zinc-100 focus:border-sky-500/60 focus:outline-none"
                >
                  <option value={250}>250 steps</option>
                  <option value={350}>350 steps</option>
                  <option value={500}>500 steps (Max)</option>
                </select>
              </div>
            </div>

            <label className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-3.5 py-2.5 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-zinc-200">
                  Bill <code className="text-emerald-300">orgo-agent</code> to my OpenAI key (
                  <code className="text-zinc-400">X-OpenAI-Key</code>)
                </div>
                <div className="text-[11px] text-zinc-400">
                  Off by default (uses Orgo AI credits). Turn on only if your OpenAI key has direct
                  GPT-6.1 Terra access.
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.useOwnOpenAIKeyForOrgo}
                onChange={(e) =>
                  setSettings({ ...settings, useOwnOpenAIKeyForOrgo: e.target.checked })
                }
                className="h-4 w-4 accent-emerald-500"
              />
            </label>
          </section>

          {saveError && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {saveError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-white/10 bg-black/30 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/5 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save Changes
          </button>
        </div>
      </div>
    </div>
  );
}

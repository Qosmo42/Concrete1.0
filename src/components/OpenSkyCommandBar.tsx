import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUp, Loader2, Mic, MicOff, PhoneOff, Square } from "lucide-react";
import type { ActiveAgentState, VoiceSessionState } from "../hooks/useOpenSkyVoice";
import { HorizonVoiceOrb } from "./OpenSkyIcons";

interface OpenSkyCommandBarProps {
  voiceState: VoiceSessionState;
  muted: boolean;
  visionStreaming: boolean;
  micLevel: number;
  assistantLevel: number;
  liveUserCaption: string;
  liveAssistantCaption: string;
  sessionElapsedSec: number;
  activeModel: string;
  agentState: ActiveAgentState;
  computerReady: boolean;
  viewOnly: boolean;
  focusNonce?: number;
  onStartVoice: () => void;
  onStopVoice: () => void;
  onToggleMute: () => void;
  onSendText: (text: string) => void;
  onEmergencyStop: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatActionStatus(agentState: ActiveAgentState): string {
  const streamed = agentState.streamedText.trim();
  if (streamed) {
    const sentences = streamed
      .split(/[\n.!?]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const latest = sentences[sentences.length - 1] || streamed;
    return latest.length > 56 ? `${latest.slice(0, 55).trimEnd()}…` : latest;
  }
  const prompt = agentState.prompt.trim();
  if (prompt) {
    return prompt.length > 50 ? `${prompt.slice(0, 49).trimEnd()}…` : prompt;
  }
  return "Running computer agent…";
}

export function OpenSkyCommandBar({
  voiceState,
  muted,
  visionStreaming,
  micLevel,
  assistantLevel,
  liveUserCaption,
  liveAssistantCaption,
  sessionElapsedSec,
  activeModel,
  agentState,
  computerReady,
  viewOnly,
  focusNonce = 0,
  onStartVoice,
  onStopVoice,
  onToggleMute,
  onSendText,
  onEmergencyStop,
}: OpenSkyCommandBarProps) {
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isLive = voiceState === "connected";
  const isConnecting = voiceState === "connecting" || voiceState === "closing";
  const combinedEnergy = Math.max(micLevel, assistantLevel);

  useEffect(() => {
    if (focusNonce > 0) {
      inputRef.current?.focus();
    }
  }, [focusNonce]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || !computerReady || viewOnly) return;
    setInput("");
    onSendText(trimmed);
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-5 z-30 flex flex-col items-center gap-2.5 px-4">
      {/* Live Captions Ribbon */}
      {isLive && (liveUserCaption || liveAssistantCaption) && (
        <div className="pointer-events-auto max-w-2xl rounded-2xl border border-white/10 bg-zinc-950/88 px-4 py-2.5 shadow-2xl backdrop-blur-xl">
          {liveUserCaption && (
            <div className="flex items-baseline gap-2 text-xs text-zinc-300">
              <span className="shrink-0 font-semibold text-sky-400">You</span>
              <span className="line-clamp-2">{liveUserCaption}</span>
            </div>
          )}
          {liveAssistantCaption && (
            <div className="mt-1 flex items-baseline gap-2 text-xs text-zinc-100">
              <span className="shrink-0 font-semibold text-emerald-400">Open Sky</span>
              <span className="line-clamp-2">{liveAssistantCaption}</span>
            </div>
          )}
        </div>
      )}

      {/* Active Agent Status Pill */}
      {agentState.running && (
        <div className="pointer-events-auto flex max-w-xl items-center gap-2 rounded-full border border-emerald-400/35 bg-zinc-950/90 px-3.5 py-1.5 text-xs text-zinc-100 shadow-[0_8px_32px_rgba(16,185,129,0.22)] backdrop-blur-xl">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-400" />
          <span className="truncate">{formatActionStatus(agentState)}</span>
        </div>
      )}

      {/* Floating Glass Command Dock */}
      <div className="pointer-events-auto flex w-full max-w-2xl items-center gap-2.5 rounded-full border border-white/15 bg-zinc-950/90 p-2 pl-2.5 shadow-[0_20px_70px_rgba(0,0,0,0.75)] backdrop-blur-2xl">
        {/* Voice Session Button / Horizon Orb */}
        {isLive ? (
          <div className="flex items-center gap-2">
            <HorizonVoiceOrb
              size={40}
              active={isLive}
              acting={agentState.running}
              energy={combinedEnergy}
              muted={muted}
              onClick={onToggleMute}
              title={muted ? "Unmute microphone (Cmd+Shift+M)" : "Mute microphone (Cmd+Shift+M)"}
            />
            <button
              type="button"
              onClick={onStopVoice}
              title={`End ${activeModel} voice session (Cmd+Shift+V)`}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 text-xs font-medium text-zinc-100 transition hover:bg-white/20 cursor-pointer"
            >
              <PhoneOff className="h-3.5 w-3.5 text-rose-400" />
              <span className="font-mono text-[11px]">{formatDuration(sessionElapsedSec)}</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onStartVoice}
            disabled={isConnecting}
            title={`Start ${activeModel} voice session (Cmd+Shift+V)`}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-gradient-to-r from-sky-400 to-cyan-300 px-4 text-xs font-semibold text-slate-950 shadow-[0_0_20px_rgba(56,189,248,0.3)] transition hover:brightness-110 disabled:opacity-60 cursor-pointer"
          >
            {isConnecting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{voiceState === "closing" ? "Ending…" : "Connecting…"}</span>
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5" />
                <span>Talk</span>
              </>
            )}
          </button>
        )}

        {/* Explicit Mute Button when live */}
        {isLive && (
          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? "Unmute mic (Cmd+Shift+M)" : "Mute mic (Cmd+Shift+M)"}
            className={`hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition cursor-pointer ${
              muted
                ? "border-amber-500/40 bg-amber-500/20 text-amber-300"
                : "border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10"
            }`}
          >
            {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
        )}

        {/* Hybrid Text Command Input */}
        <form onSubmit={handleSubmit} className="flex flex-1 items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={!computerReady || viewOnly}
            placeholder={
              !computerReady
                ? "Launch or connect an Orgo Linux computer to control it…"
                : viewOnly
                  ? "View-Only safety lock enabled — switch to Interactive to send actions"
                  : isLive
                    ? visionStreaming
                      ? "Voice & screen vision live — speak or type an instruction…"
                      : "Voice live (audio only) — speak or type an instruction…"
                    : "Ask Open Sky to control this cloud computer…"
            }
            className="w-full bg-transparent px-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none disabled:opacity-50"
          />

          {input.trim() && (
            <button
              type="submit"
              disabled={!computerReady || viewOnly}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-500 text-zinc-950 transition hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
              title="Run instruction with orgo-agent"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          )}
        </form>

        {/* Emergency Stop Pill */}
        {agentState.running && (
          <button
            type="button"
            onClick={onEmergencyStop}
            title="Interrupt agent immediately (Double-tap Esc)"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-rose-500 px-3.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(244,63,94,0.45)] transition hover:bg-rose-400 cursor-pointer"
          >
            <Square className="h-3 w-3 fill-current" />
            <span>Stop</span>
            <kbd className="rounded bg-black/25 px-1.5 py-0.5 font-mono text-[10px] font-medium">
              Esc×2
            </kbd>
          </button>
        )}
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import RFB from "@novnc/novnc";
import { Loader2, MonitorOff, RefreshCw } from "lucide-react";
import type { OrgoComputer, OrgoVncCredentials } from "../../shared/types";
import { decodeOrgoVncCloseCode } from "../lib/vncDiagnostics";

export type VncConnectionState = "idle" | "connecting" | "connected" | "reconnecting" | "error";

interface VncDesktopCanvasProps {
  computer: OrgoComputer | null;
  credentials: OrgoVncCredentials | null;
  viewOnly: boolean;
  visionEnabled: boolean;
  visionFps: number;
  reconnectNonce?: number;
  onRefreshCredentials: () => Promise<OrgoVncCredentials | null>;
  onConnectionStateChange: (state: VncConnectionState, detail?: string) => void;
  onVideoTrackChange: (track: MediaStreamTrack | null) => void;
}

/**
 * Interactive cloud Linux desktop viewer powered by `@novnc/novnc` (MPL-2.0).
 *
 * Privacy guarantee: the offscreen mirror canvas (`canvas.captureStream`) only
 * runs when `visionEnabled` is explicitly turned ON and the VNC session is live.
 * Turning Vision OFF immediately terminates the capture interval and stops the
 * published `MediaStreamTrack`.
 */
export function VncDesktopCanvas({
  computer,
  credentials,
  viewOnly,
  visionEnabled,
  visionFps,
  reconnectNonce = 0,
  onRefreshCredentials,
  onConnectionStateChange,
  onVideoTrackChange,
}: VncDesktopCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rfbRef = useRef<RFB | null>(null);
  const mirrorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const publishedTrackRef = useRef<MediaStreamTrack | null>(null);
  const drawTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const retryCountRef = useRef(0);

  const [connState, setConnState] = useState<VncConnectionState>("idle");
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [internalReconnectNonce, setInternalReconnectNonce] = useState(0);

  const onRefreshRef = useRef(onRefreshCredentials);
  onRefreshRef.current = onRefreshCredentials;
  const onConnChangeRef = useRef(onConnectionStateChange);
  onConnChangeRef.current = onConnectionStateChange;
  const onVideoTrackRef = useRef(onVideoTrackChange);
  onVideoTrackRef.current = onVideoTrackChange;

  const updateState = (state: VncConnectionState, detail = "") => {
    setConnState(state);
    setStatusMessage(detail);
    onConnChangeRef.current(state, detail);
  };

  useEffect(() => {
    if (rfbRef.current) {
      rfbRef.current.viewOnly = viewOnly;
    }
  }, [viewOnly]);

  const stopVideoPublisher = () => {
    if (drawTimerRef.current !== null) {
      window.clearInterval(drawTimerRef.current);
      drawTimerRef.current = null;
    }
    if (publishedTrackRef.current) {
      try {
        publishedTrackRef.current.enabled = false;
        publishedTrackRef.current.stop();
      } catch {
        // ignore track stop error
      }
      publishedTrackRef.current = null;
      onVideoTrackRef.current(null);
    }
  };

  const startVideoPublisher = () => {
    stopVideoPublisher();

    let mirror = mirrorCanvasRef.current;
    if (!mirror) {
      mirror = document.createElement("canvas");
      mirror.width = 1280;
      mirror.height = 720;
      mirrorCanvasRef.current = mirror;
    }

    const ctx = mirror.getContext("2d", { alpha: false });
    if (!ctx) return;

    ctx.fillStyle = "#07090d";
    ctx.fillRect(0, 0, mirror.width, mirror.height);

    const safeFps = Math.min(6, Math.max(1, Math.round(visionFps || 4)));
    const intervalMs = Math.round(1000 / safeFps);

    const drawFrame = () => {
      const container = containerRef.current;
      if (!container || !mirror) return;
      const sourceCanvas = container.querySelector("canvas");
      if (!sourceCanvas || sourceCanvas.width === 0 || sourceCanvas.height === 0) return;

      const scale = Math.min(
        mirror.width / sourceCanvas.width,
        mirror.height / sourceCanvas.height,
      );
      const drawW = Math.round(sourceCanvas.width * scale);
      const drawH = Math.round(sourceCanvas.height * scale);
      const dx = Math.floor((mirror.width - drawW) / 2);
      const dy = Math.floor((mirror.height - drawH) / 2);

      if (dx > 0 || dy > 0) {
        ctx.fillStyle = "#07090d";
        ctx.fillRect(0, 0, mirror.width, mirror.height);
      }
      ctx.drawImage(sourceCanvas, dx, dy, drawW, drawH);
    };

    drawFrame();
    drawTimerRef.current = window.setInterval(drawFrame, intervalMs);

    try {
      const stream = mirror.captureStream(safeFps);
      const [track] = stream.getVideoTracks();
      if (track) {
        publishedTrackRef.current = track;
        onVideoTrackRef.current(track);
      }
    } catch {
      stopVideoPublisher();
    }
  };

  // Enforce true media start/stop whenever Vision opt-in or FPS changes
  useEffect(() => {
    if (connState === "connected" && visionEnabled) {
      startVideoPublisher();
    } else {
      stopVideoPublisher();
    }
    return () => {
      stopVideoPublisher();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connState, visionEnabled, visionFps]);

  useEffect(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    if (!computer || !credentials || !containerRef.current) {
      stopVideoPublisher();
      updateState("idle", "");
      return;
    }

    const container = containerRef.current;
    container.innerHTML = "";
    let disposed = false;
    let lastCloseCode: number | null = null;

    updateState(
      retryCountRef.current > 0 ? "reconnecting" : "connecting",
      `Connecting to ${computer.name}…`,
    );

    const rfb = new RFB(container, credentials.wsUrl, {
      credentials: { password: credentials.password },
    });
    rfbRef.current = rfb;

    rfb.viewOnly = viewOnly;
    rfb.scaleViewport = true;
    rfb.clipViewport = false;
    rfb.resizeSession = false;
    rfb.background = "#07090d";
    rfb.qualityLevel = 7;
    rfb.compressionLevel = 2;
    rfb.focusOnClick = true;

    const handleConnect = () => {
      if (disposed) return;
      retryCountRef.current = 0;
      updateState("connected", "Live VNC display connected");
    };

    const handleCredentialsRequired = () => {
      if (disposed) return;
      rfb.sendCredentials({ password: credentials.password });
    };

    const handleSecurityFailure = (event: Event) => {
      if (disposed) return;
      const detail = (event as CustomEvent<{ reason?: string }>).detail;
      updateState("error", detail?.reason || "VNC authentication failed.");
    };

    const handleDisconnect = (event: Event) => {
      if (disposed) return;
      stopVideoPublisher();
      const detail = (event as CustomEvent<{ clean?: boolean }>).detail;

      if (detail?.clean && lastCloseCode === null) {
        updateState("idle", "Display disconnected.");
        return;
      }

      const info = decodeOrgoVncCloseCode(lastCloseCode ?? 1006);
      if (info.shouldRetry && retryCountRef.current < 8) {
        retryCountRef.current += 1;
        const delayMs = Math.min(8000, 1000 * Math.pow(1.5, retryCountRef.current - 1));
        updateState("reconnecting", info.label);

        reconnectTimerRef.current = window.setTimeout(async () => {
          if (disposed) return;
          if (info.shouldRefreshPassword) {
            const refreshed = await onRefreshRef.current();
            if (!refreshed && !disposed) {
              setInternalReconnectNonce((n) => n + 1);
            }
          } else {
            setInternalReconnectNonce((n) => n + 1);
          }
        }, delayMs);
      } else {
        updateState("error", info.label);
      }
    };

    rfb.addEventListener("connect", handleConnect);
    rfb.addEventListener("credentialsrequired", handleCredentialsRequired);
    rfb.addEventListener("securityfailure", handleSecurityFailure);
    rfb.addEventListener("disconnect", handleDisconnect);

    const ws = rfb._sock?._websocket;
    const handleWsClose = (e: CloseEvent) => {
      lastCloseCode = e.code;
    };
    ws?.addEventListener("close", handleWsClose);

    return () => {
      disposed = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      stopVideoPublisher();
      ws?.removeEventListener("close", handleWsClose);
      rfb.removeEventListener("connect", handleConnect);
      rfb.removeEventListener("credentialsrequired", handleCredentialsRequired);
      rfb.removeEventListener("securityfailure", handleSecurityFailure);
      rfb.removeEventListener("disconnect", handleDisconnect);
      try {
        rfb.disconnect();
      } catch {
        // ignore disconnect errors during teardown
      }
      if (rfbRef.current === rfb) {
        rfbRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computer?.id, credentials?.wsUrl, credentials?.password, reconnectNonce, internalReconnectNonce]);

  const handleManualReconnect = async () => {
    retryCountRef.current = 0;
    const refreshed = await onRefreshRef.current();
    if (!refreshed) {
      setInternalReconnectNonce((n) => n + 1);
    }
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#07090d]">
      <div
        ref={containerRef}
        className="flex h-full w-full items-center justify-center [&>div]:!bg-[#07090d] [&_canvas]:!max-h-full [&_canvas]:!max-w-full"
      />

      {(connState === "connecting" || connState === "reconnecting") && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#07090d]/85 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-zinc-950/90 px-6 py-5 shadow-2xl">
            <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
            <div className="text-sm font-medium text-zinc-100">
              {statusMessage || "Connecting to cloud desktop…"}
            </div>
            {computer && (
              <div className="text-xs text-zinc-400">
                {computer.name} · {computer.cpu} vCPU · {computer.ram} GB RAM · Linux
              </div>
            )}
          </div>
        </div>
      )}

      {connState === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#07090d]/90 backdrop-blur-sm">
          <div className="flex max-w-md flex-col items-center gap-4 rounded-2xl border border-rose-500/25 bg-zinc-950/95 p-6 text-center shadow-2xl">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-500/15 text-rose-400">
              <MonitorOff className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">Display Disconnected</h3>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">{statusMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => void handleManualReconnect()}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-medium text-zinc-950 transition hover:bg-sky-400 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reconnect Display
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

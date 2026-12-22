import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import {
  initialStreamStats,
  StreamStatsSampler,
  type StreamStatsSnapshot,
} from "@/services/rtc-stats";
import type { ActiveCastPeer, TransportMode } from "@/types/cast";

interface StreamStatsOverlayProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  peer: ActiveCastPeer;
  transport: TransportMode;
  getStats: () => Promise<RTCStatsReport | null>;
  onClose: () => void;
}

export function StreamStatsOverlay({
  videoRef,
  peer,
  transport,
  getStats,
  onClose,
}: StreamStatsOverlayProps) {
  const samplerRef = useRef(new StreamStatsSampler());

  const sessionLabel = [
    peer.sessionId ? peer.sessionId.slice(0, 8) : "",
    peer.pairCode ? `pair:${peer.pairCode}` : "",
  ]
    .filter(Boolean)
    .join(" / ");

  const senderLabel = [
    peer.clientType === "android" ? "Android" : "Web",
    peer.source === "camera" ? "Camera" : "Screen",
    peer.hasAudio ? peer.audioMode : "mute",
  ].join(" · ");

  const [stats, setStats] = useState<StreamStatsSnapshot>(() =>
    initialStreamStats(transport, sessionLabel),
  );

  useEffect(() => {
    let active = true;
    const sampler = samplerRef.current;

    const collect = async () => {
      const video = videoRef.current;
      const report = await getStats();
      if (!active) return;
      setStats(sampler.sample(report, video, transport, sessionLabel));
    };

    void collect();
    const timer = window.setInterval(() => void collect(), 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [getStats, sessionLabel, transport, videoRef]);

  const rows: [string, string][] = [
    ["Session", stats.session],
    ["Sender", senderLabel],
    ["Transport", `${stats.transport} (${stats.route})`],
    ...(stats.endpoints ? [["ICE Pair", stats.endpoints] as [string, string]] : []),
    ["Viewport / Frames", `${stats.viewport} / ${stats.dropped}`],
    ["Current Res", stats.resolution],
    ["Video Codec", stats.videoCodec],
    ["Video Bitrate", `${stats.videoBitrate} (${stats.received})`],
    ["Audio / Volume", `${stats.audio} / ${stats.volume}`],
    ["Packets Lost", stats.packets],
    ["RTT / Jitter", `${stats.rtt} / ${stats.jitter}`],
    ["Jitter Buffer", stats.jitterBuffer],
    ["Decode Time", stats.decodeTime],
    ["NACK / PLI / FIR", stats.feedback],
    ["Keyframes / Freezes", `${stats.keyframes} / ${stats.freezes}`],
  ];

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      className="fixed top-2.5 left-2.5 z-45 min-w-[320px] max-w-[460px] rounded-none bg-black/72 px-2.5 py-2 pr-7 font-mono text-[11px] leading-[1.4] text-white/92 backdrop-blur-md select-text"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="关闭调试信息"
        className="absolute top-1.5 right-1.5 inline-flex size-4 cursor-pointer items-center justify-center rounded-none text-white/65 transition-colors hover:bg-white/20 hover:text-white"
      >
        <X className="size-3.5" />
      </button>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-0.5">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-right font-semibold whitespace-nowrap text-white/70">
              {label}
            </dt>
            <dd className="truncate tabular-nums text-white">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

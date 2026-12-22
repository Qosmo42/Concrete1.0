import type { TransportMode } from "@/types/cast";

export interface StreamStatsSnapshot {
  session: string;
  transport: string;
  route: string;
  endpoints: string;
  viewport: string;
  resolution: string;
  dropped: string;
  videoBitrate: string;
  videoCodec: string;
  audio: string;
  packets: string;
  jitter: string;
  jitterBuffer: string;
  rtt: string;
  decodeTime: string;
  feedback: string;
  keyframes: string;
  freezes: string;
  received: string;
  volume: string;
}

interface PrevSamples {
  videoBytes: number;
  videoTime: number;
  audioBytes: number;
  audioTime: number;
  decodeTime: number;
  framesDecoded: number;
  jbDelay: number;
  jbEmitted: number;
}

function createPrevSamples(): PrevSamples {
  return {
    videoBytes: 0,
    videoTime: 0,
    audioBytes: 0,
    audioTime: 0,
    decodeTime: 0,
    framesDecoded: 0,
    jbDelay: 0,
    jbEmitted: 0,
  };
}

function formatTransportLabel(mode: TransportMode): string {
  switch (mode) {
    case "connected":
      return "Connected";
    case "connecting":
      return "Connecting";
    default:
      return "Idle";
  }
}

function formatBitrate(kbps: number): string {
  if (kbps >= 1000) {
    return `${(kbps / 1000).toFixed(2)} Mbps`;
  }
  return `${Math.round(kbps)} kbps`;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

function getString(entry: Record<string, unknown>, key: string): string {
  const val = entry[key];
  return typeof val === "string" ? val : "";
}

function getNumber(entry: Record<string, unknown>, key: string): number | null {
  const val = entry[key];
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

function getBool(entry: Record<string, unknown>, key: string): boolean | null {
  const val = entry[key];
  return typeof val === "boolean" ? val : null;
}

function extractCodec(report: RTCStatsReport, codecId: unknown): string {
  if (typeof codecId !== "string") return "";
  const entry = report.get(codecId) as Record<string, unknown> | undefined;
  if (!entry) return "";
  return getString(entry, "mimeType").replace(/^(video|audio)\//i, "");
}

function formatCandidateEndpoint(cand?: Record<string, unknown>): string {
  if (!cand) return "";
  const addr = getString(cand, "address") || getString(cand, "ip");
  const port = getNumber(cand, "port");
  if (!addr) return "";
  return port !== null ? `${addr}:${port}` : addr;
}

function formatCandidate(cand?: Record<string, unknown>): string {
  if (!cand) return "?";
  const type = getString(cand, "candidateType") || "?";
  const proto = getString(cand, "protocol") || "";
  const net = getString(cand, "networkType");
  const base = proto ? `${type}/${proto}` : type;
  return net && net !== "unknown" ? `${base}·${net}` : base;
}

function classifyCandidatePair(
  local?: Record<string, unknown>,
  remote?: Record<string, unknown>,
): string {
  const localType = local ? getString(local, "candidateType") : "";
  const remoteType = remote ? getString(remote, "candidateType") : "";
  if (localType === "relay" || remoteType === "relay") {
    return "TURN Relay";
  }
  if (
    localType === "srflx" ||
    localType === "prflx" ||
    remoteType === "srflx" ||
    remoteType === "prflx"
  ) {
    return "P2P (NAT)";
  }
  if (localType === "host" && remoteType === "host") {
    return "P2P (LAN)";
  }
  return "";
}

function extractPairInfo(report: RTCStatsReport): {
  modeLabel: string;
  rtt: string;
  route: string;
  endpoints: string;
} {
  let activePair: Record<string, unknown> | null = null;
  for (const raw of report.values()) {
    const entry = raw as Record<string, unknown>;
    if (entry.type === "transport" && typeof entry.selectedCandidatePairId === "string") {
      const pair = report.get(entry.selectedCandidatePairId) as
        | Record<string, unknown>
        | undefined;
      if (pair) {
        activePair = pair;
        break;
      }
    }
  }
  if (!activePair) {
    for (const raw of report.values()) {
      const entry = raw as Record<string, unknown>;
      if (entry.type === "candidate-pair" && entry.state === "succeeded") {
        activePair = entry;
        break;
      }
    }
  }
  if (!activePair) return { modeLabel: "", rtt: "-", route: "-", endpoints: "" };

  const rttVal = getNumber(activePair, "currentRoundTripTime");
  const rtt = rttVal !== null ? `${Math.round(rttVal * 1000)} ms` : "-";

  const localId = getString(activePair, "localCandidateId");
  const remoteId = getString(activePair, "remoteCandidateId");
  const local = localId
    ? (report.get(localId) as Record<string, unknown> | undefined)
    : undefined;
  const remote = remoteId
    ? (report.get(remoteId) as Record<string, unknown> | undefined)
    : undefined;

  const modeLabel = classifyCandidatePair(local, remote);
  const route =
    local || remote ? `${formatCandidate(local)} → ${formatCandidate(remote)}` : "-";

  const localEp = formatCandidateEndpoint(local);
  const remoteEp = formatCandidateEndpoint(remote);
  const endpoints = localEp || remoteEp ? `${localEp || "?"} → ${remoteEp || "?"}` : "";

  return { modeLabel, rtt, route, endpoints };
}

export function initialStreamStats(
  transport: TransportMode,
  sessionLabel: string,
): StreamStatsSnapshot {
  return {
    session: sessionLabel || "-",
    transport: formatTransportLabel(transport),
    route: "-",
    endpoints: "",
    viewport: "-",
    resolution: "-",
    dropped: "-",
    videoBitrate: "-",
    videoCodec: "-",
    audio: "-",
    packets: "-",
    jitter: "-",
    jitterBuffer: "-",
    rtt: "-",
    decodeTime: "-",
    feedback: "-",
    keyframes: "-",
    freezes: "-",
    received: "-",
    volume: "-",
  };
}

// 周期性解析 RTCStatsReport 并基于相邻采样计算码率、抖动缓冲与解码耗时
export class StreamStatsSampler {
  private prev: PrevSamples = createPrevSamples();

  sample(
    report: RTCStatsReport | null,
    video: HTMLVideoElement | null,
    transport: TransportMode,
    sessionLabel: string,
  ): StreamStatsSnapshot {
    const snapshot = initialStreamStats(transport, sessionLabel);
    const dpr = window.devicePixelRatio || 1;

    snapshot.viewport =
      video && video.clientWidth && video.clientHeight
        ? `${Math.round(video.clientWidth)}×${Math.round(video.clientHeight)}*${dpr.toFixed(2)}`
        : "-";

    const resBase =
      video && video.videoWidth && video.videoHeight
        ? `${video.videoWidth}×${video.videoHeight}`
        : "-";

    snapshot.volume = video
      ? video.muted
        ? "Muted"
        : `${Math.round(video.volume * 100)}%`
      : "-";

    if (video && typeof video.getVideoPlaybackQuality === "function") {
      const q = video.getVideoPlaybackQuality();
      snapshot.dropped = `${q.droppedVideoFrames} / ${q.totalVideoFrames}`;
    }

    snapshot.resolution = resBase;
    if (!report) return snapshot;

    const pairInfo = extractPairInfo(report);
    if (pairInfo.modeLabel) {
      snapshot.transport = pairInfo.modeLabel;
    }
    snapshot.rtt = pairInfo.rtt;
    snapshot.route = pairInfo.route;
    snapshot.endpoints = pairInfo.endpoints;

    for (const raw of report.values()) {
      const entry = raw as Record<string, unknown>;
      if (entry.type !== "inbound-rtp") continue;
      if (entry.kind === "video") {
        this.sampleVideo(snapshot, report, entry, resBase);
      } else if (entry.kind === "audio") {
        this.sampleAudio(snapshot, report, entry);
      }
    }
    return snapshot;
  }

  private sampleVideo(
    snapshot: StreamStatsSnapshot,
    report: RTCStatsReport,
    entry: Record<string, unknown>,
    resBase: string,
  ): void {
    const prev = this.prev;
    const fps = getNumber(entry, "framesPerSecond");
    snapshot.resolution = fps !== null ? `${resBase}@${Math.round(fps)}` : resBase;

    const mime = extractCodec(report, entry.codecId);
    const impl = getString(entry, "decoderImplementation");
    const hw = getBool(entry, "powerEfficientDecoder");
    const hwTag = hw === null ? "" : hw ? "HW" : "SW";
    snapshot.videoCodec = [mime, impl, hwTag].filter(Boolean).join(" / ") || "-";

    const lost = getNumber(entry, "packetsLost");
    const recv = getNumber(entry, "packetsReceived");
    if (lost !== null && recv !== null) {
      const total = Math.max(1, lost + recv);
      const pct = ((lost / total) * 100).toFixed(2);
      snapshot.packets = `${lost} / ${recv} (${pct}%)`;
    }

    const j = getNumber(entry, "jitter");
    if (j !== null) snapshot.jitter = `${(j * 1000).toFixed(1)} ms`;

    const jbDelay = getNumber(entry, "jitterBufferDelay");
    const jbEmitted = getNumber(entry, "jitterBufferEmittedCount");
    if (jbDelay !== null && jbEmitted !== null) {
      const dEmit = jbEmitted - prev.jbEmitted;
      const dDelay = jbDelay - prev.jbDelay;
      if (prev.jbEmitted > 0 && dEmit > 0 && dDelay >= 0) {
        snapshot.jitterBuffer = `${((dDelay / dEmit) * 1000).toFixed(1)} ms`;
      }
      prev.jbDelay = jbDelay;
      prev.jbEmitted = jbEmitted;
    }

    const nack = getNumber(entry, "nackCount") ?? 0;
    const pli = getNumber(entry, "pliCount") ?? 0;
    const fir = getNumber(entry, "firCount") ?? 0;
    snapshot.feedback = `${nack} / ${pli} / ${fir}`;

    const kf = getNumber(entry, "keyFramesDecoded");
    if (kf !== null) snapshot.keyframes = String(kf);

    const freezeCount = getNumber(entry, "freezeCount");
    const freezeDur = getNumber(entry, "totalFreezesDuration");
    if (freezeCount !== null) {
      snapshot.freezes =
        freezeDur !== null
          ? `${freezeCount} (${freezeDur.toFixed(2)}s)`
          : String(freezeCount);
    }

    const totalBytes = getNumber(entry, "bytesReceived");
    const ts = getNumber(entry, "timestamp");
    if (totalBytes !== null) {
      snapshot.received = formatBytes(totalBytes);
      if (ts !== null) {
        if (prev.videoTime > 0 && ts > prev.videoTime && totalBytes >= prev.videoBytes) {
          const dt = (ts - prev.videoTime) / 1000;
          snapshot.videoBitrate = formatBitrate(
            ((totalBytes - prev.videoBytes) * 8) / 1000 / dt,
          );
        }
        prev.videoBytes = totalBytes;
        prev.videoTime = ts;
      }
    }

    const totalDec = getNumber(entry, "totalDecodeTime");
    const decoded = getNumber(entry, "framesDecoded");
    if (totalDec !== null && decoded !== null) {
      const dFrames = decoded - prev.framesDecoded;
      const dTime = totalDec - prev.decodeTime;
      if (prev.framesDecoded > 0 && dFrames > 0 && dTime >= 0) {
        snapshot.decodeTime = `${((dTime / dFrames) * 1000).toFixed(2)} ms`;
      }
      prev.decodeTime = totalDec;
      prev.framesDecoded = decoded;
    }
  }

  private sampleAudio(
    snapshot: StreamStatsSnapshot,
    report: RTCStatsReport,
    entry: Record<string, unknown>,
  ): void {
    const prev = this.prev;
    const packetsReceived = getNumber(entry, "packetsReceived");
    const totalBytes = getNumber(entry, "bytesReceived");
    if ((packetsReceived ?? 0) === 0 && (totalBytes ?? 0) === 0) return;

    const mime = extractCodec(report, entry.codecId) || "audio";
    const ts = getNumber(entry, "timestamp");
    let aRate = "";
    if (totalBytes !== null && ts !== null) {
      if (prev.audioTime > 0 && ts > prev.audioTime && totalBytes >= prev.audioBytes) {
        const dt = (ts - prev.audioTime) / 1000;
        aRate = formatBitrate(((totalBytes - prev.audioBytes) * 8) / 1000 / dt);
      }
      prev.audioBytes = totalBytes;
      prev.audioTime = ts;
    }
    const aJitter = getNumber(entry, "jitter");
    const aLost = getNumber(entry, "packetsLost");
    snapshot.audio = [
      mime,
      aRate,
      aJitter !== null ? `j:${(aJitter * 1000).toFixed(1)}ms` : "",
      aLost !== null ? `lost:${aLost}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
}

const VIDEO_CODEC_RE = /^a=rtpmap:(\d+)\s+(VP8|VP9|H264|H265|AV1)\//i;
const OPUS_CODEC_RE = /^a=rtpmap:(\d+)\s+opus\/48000\/2/i;

function upsertFmtpParams(
  existingParams: string,
  updates: Record<string, string>,
): string {
  const entries = existingParams
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const merged = entries.map((entry) => {
    const eq = entry.indexOf("=");
    if (eq === -1) return entry;
    const key = entry.slice(0, eq).trim();
    if (key in updates) {
      seen.add(key);
      return `${key}=${updates[key]}`;
    }
    return entry;
  });
  for (const [key, value] of Object.entries(updates)) {
    if (!seen.has(key)) {
      merged.push(`${key}=${value}`);
    }
  }
  return merged.join(";");
}

// 为音频 Opus SDP 注入立体声与可选目标码率，避免 WebRTC 默认 32kbps 语音单声道模式
export function injectAudioOpusSdp(sdp: string, maxAudioBitrateBps?: number): string {
  const updates: Record<string, string> = {
    stereo: "1",
    "sprop-stereo": "1",
    usedtx: "0",
  };
  if (typeof maxAudioBitrateBps === "number") {
    const targetBps = Math.max(64_000, Math.min(510_000, Math.round(maxAudioBitrateBps)));
    updates.maxaveragebitrate = String(targetBps);
  }

  const separator = sdp.includes("\r\n") ? "\r\n" : "\n";
  const lines = sdp.split(separator);
  const opusPts = new Set<string>();
  const existingFmtp = new Set<string>();

  let inAudio = false;
  for (const line of lines) {
    if (line.startsWith("m=")) {
      inAudio = line.startsWith("m=audio ");
      continue;
    }
    if (!inAudio) continue;
    const match = OPUS_CODEC_RE.exec(line);
    if (match?.[1]) opusPts.add(match[1]);
    if (line.startsWith("a=fmtp:")) {
      const pt = line.slice(7).split(/\s+/)[0];
      if (pt) existingFmtp.add(pt);
    }
  }

  if (opusPts.size === 0) return sdp;

  const out: string[] = [];
  inAudio = false;
  for (const line of lines) {
    if (line.startsWith("m=")) {
      inAudio = line.startsWith("m=audio ");
      out.push(line);
      continue;
    }
    if (!inAudio) {
      out.push(line);
      continue;
    }
    if (line.startsWith("a=fmtp:")) {
      const spaceIdx = line.indexOf(" ");
      const pt = spaceIdx > 7 ? line.slice(7, spaceIdx) : line.slice(7);
      if (pt && opusPts.has(pt)) {
        const rest = spaceIdx > 7 ? line.slice(spaceIdx + 1) : "";
        out.push(`a=fmtp:${pt} ${upsertFmtpParams(rest, updates)}`);
        continue;
      }
    }
    out.push(line);
    const match = OPUS_CODEC_RE.exec(line);
    if (match?.[1] && !existingFmtp.has(match[1])) {
      out.push(`a=fmtp:${match[1]} ${upsertFmtpParams("", updates)}`);
    }
  }
  return out.join(separator);
}

const VIDEO_CODEC_PRIORITY: Record<string, number> = {
  "video/h264": 0,
  "video/vp9": 1,
  "video/vp8": 2,
  "video/av1": 3,
};

// 将浏览器视频协商顺序调整为优先 H.264（跨平台硬件编解码覆盖最好），保留 VP9/VP8/AV1 及 RTX 兜底
// 切换到非 H264 编码（优先 VP8），用于浏览器无法解码发送端 H264 流时的回退协商
export function applySoftwareVideoCodecs(pc: RTCPeerConnection): boolean {
  const capabilities =
    typeof RTCRtpSender !== "undefined" &&
    typeof RTCRtpSender.getCapabilities === "function"
      ? RTCRtpSender.getCapabilities("video")
      : null;
  if (!capabilities?.codecs?.length) return false;
  const codecs = capabilities.codecs as Array<RTCRtpCodec & { payloadType?: number }>;
  const vp8 = codecs.filter((codec) => codec.mimeType.toLowerCase() === "video/vp8");
  if (vp8.length === 0) return false;
  const vp8PayloadTypes = new Set(
    vp8
      .map((codec) => codec.payloadType)
      .filter((payloadType): payloadType is number => typeof payloadType === "number"),
  );
  const rtx = codecs.filter((codec) => {
    if (codec.mimeType.toLowerCase() !== "video/rtx") return false;
    const match = /apt=(\d+)/.exec(codec.sdpFmtpLine ?? "");
    return match !== null && vp8PayloadTypes.has(Number(match[1]));
  });
  const preferred = [...vp8, ...rtx];
  let applied = false;
  for (const transceiver of pc.getTransceivers()) {
    const kind = transceiver.sender.track?.kind ?? transceiver.receiver.track?.kind;
    if (kind !== "video" || typeof transceiver.setCodecPreferences !== "function") {
      continue;
    }
    try {
      transceiver.setCodecPreferences(preferred);
      applied = true;
    } catch {}
  }
  return applied;
}

export function applyPreferredVideoCodecs(
  pc: RTCPeerConnection,
  role: "sender" | "receiver",
): void {
  const capabilities =
    role === "sender"
      ? typeof RTCRtpSender !== "undefined" &&
        typeof RTCRtpSender.getCapabilities === "function"
        ? RTCRtpSender.getCapabilities("video")
        : null
      : typeof RTCRtpReceiver !== "undefined" &&
          typeof RTCRtpReceiver.getCapabilities === "function"
        ? RTCRtpReceiver.getCapabilities("video")
        : null;
  if (!capabilities?.codecs?.length) return;

  const sorted = capabilities.codecs
    .map((codec, index) => ({
      codec,
      index,
      priority: VIDEO_CODEC_PRIORITY[codec.mimeType.toLowerCase()] ?? 4,
    }))
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
    .map((item) => item.codec);

  for (const transceiver of pc.getTransceivers()) {
    const kind = transceiver.sender.track?.kind ?? transceiver.receiver.track?.kind;
    if (kind !== "video" || typeof transceiver.setCodecPreferences !== "function") {
      continue;
    }
    try {
      transceiver.setCodecPreferences(sorted);
    } catch {}
  }
}

// 为远端视频 SDP 注入初始与上限码率提示，避免局域网下 WebRTC 拥塞控制卡在低起始码率
export function injectVideoBitrateSdp(sdp: string, maxBitrateBps: number): string {
  const maxKbps = Math.max(1500, Math.round(maxBitrateBps / 1000));
  const startKbps = Math.min(4000, Math.round(maxKbps * 0.5));
  const minKbps = Math.min(1000, Math.round(startKbps * 0.5));
  const bitrateParams = `x-google-start-bitrate=${startKbps};x-google-min-bitrate=${minKbps};x-google-max-bitrate=${maxKbps}`;

  const separator = sdp.includes("\r\n") ? "\r\n" : "\n";
  const lines = sdp.split(separator);
  const videoPts = new Set<string>();
  const existingFmtp = new Set<string>();

  let inVideo = false;
  for (const line of lines) {
    if (line.startsWith("m=")) {
      inVideo = line.startsWith("m=video ");
      continue;
    }
    if (!inVideo) continue;
    const match = VIDEO_CODEC_RE.exec(line);
    if (match?.[1]) {
      videoPts.add(match[1]);
    }
    if (line.startsWith("a=fmtp:")) {
      const pt = line.slice(7).split(/\s+/)[0];
      if (pt) existingFmtp.add(pt);
    }
  }

  if (videoPts.size === 0) return sdp;

  const out: string[] = [];
  inVideo = false;
  for (const line of lines) {
    if (line.startsWith("m=")) {
      inVideo = line.startsWith("m=video ");
      out.push(line);
      continue;
    }
    if (!inVideo) {
      out.push(line);
      continue;
    }
    if (line.startsWith("a=fmtp:")) {
      const pt = line.slice(7).split(/\s+/)[0];
      if (pt && videoPts.has(pt) && !line.includes("x-google-start-bitrate")) {
        out.push(`${line};${bitrateParams}`);
        continue;
      }
    }
    out.push(line);
    const match = VIDEO_CODEC_RE.exec(line);
    if (match?.[1] && !existingFmtp.has(match[1])) {
      out.push(`a=fmtp:${match[1]} ${bitrateParams}`);
    }
  }
  return out.join(separator);
}

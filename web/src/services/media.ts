import type { MediaSource, QualityPreset } from "@/types/cast";

interface CaptureConfig {
  source: MediaSource;
  micEnabled: boolean;
  quality: QualityPreset;
  videoDeviceId?: string;
  audioDeviceId?: string;
}

export interface CaptureResult {
  stream: MediaStream;
  videoTrack: MediaStreamTrack | null;
  systemAudioTrack: MediaStreamTrack | null;
  micTrack: MediaStreamTrack | null;
}

export interface MediaDevicesSnapshot {
  cameras: MediaDeviceInfo[];
  microphones: MediaDeviceInfo[];
}

export function getQualityConstraints(preset: QualityPreset): {
  width: number;
  height: number;
  frameRate: number;
  maxBitrate: number;
  maxAudioBitrate: number;
} {
  switch (preset) {
    case "4k60":
      return {
        width: 3840,
        height: 2160,
        frameRate: 60,
        maxBitrate: 24_000_000,
        maxAudioBitrate: 320_000,
      };
    case "4k30":
      return {
        width: 3840,
        height: 2160,
        frameRate: 30,
        maxBitrate: 16_000_000,
        maxAudioBitrate: 320_000,
      };
    case "1080p60":
      return {
        width: 1920,
        height: 1080,
        frameRate: 60,
        maxBitrate: 12_000_000,
        maxAudioBitrate: 192_000,
      };
    case "720p30":
      return {
        width: 1280,
        height: 720,
        frameRate: 30,
        maxBitrate: 4_000_000,
        maxAudioBitrate: 128_000,
      };
    case "1080p30":
    default:
      return {
        width: 1920,
        height: 1080,
        frameRate: 30,
        maxBitrate: 8_000_000,
        maxAudioBitrate: 192_000,
      };
  }
}

export async function listMediaDevices(): Promise<MediaDevicesSnapshot> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return { cameras: [], microphones: [] };
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  return {
    cameras: devices.filter((d) => d.kind === "videoinput"),
    microphones: devices.filter((d) => d.kind === "audioinput"),
  };
}

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export interface MediaErrorInfo {
  message: string;
  hint?: string;
  canRetry: boolean;
}

export function classifyMediaError(
  err: unknown,
  kind: "screen" | "video" | "audio",
): MediaErrorInfo {
  const label = kind === "screen" ? "屏幕共享" : kind === "video" ? "摄像头" : "麦克风";
  const name = err instanceof DOMException ? err.name : "";

  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    if (kind === "screen") {
      return {
        message: "已取消屏幕共享授权",
        hint: "重新点击“开始投屏”并选择要共享的窗口或屏幕",
        canRetry: true,
      };
    }
    return {
      message: `未获得${label}权限`,
      hint: `请在浏览器地址栏左侧允许访问${label}后重试`,
      canRetry: true,
    };
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return {
      message: `未检测到可用${label}`,
      canRetry: true,
    };
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return {
      message: `${label}可能正被其他应用占用`,
      hint: "关闭占用程序后重试",
      canRetry: true,
    };
  }
  return {
    message: kind === "screen" ? "无法开启屏幕共享" : `无法打开${label}预览`,
    canRetry: true,
  };
}

export function unsupportedMediaError(
  kind: "screen" | "video" | "audio",
): MediaErrorInfo {
  const label = kind === "screen" ? "屏幕共享" : kind === "video" ? "摄像头" : "麦克风";
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return {
      message: `需要通过 HTTPS 访问才能使用${label}`,
      hint: "请使用 HTTPS 地址或 localhost 打开本页面",
      canRetry: false,
    };
  }
  return {
    message: `未获得${label}权限或当前浏览器未开放媒体访问`,
    hint: `请在浏览器地址栏左侧允许访问${label}后重试`,
    canRetry: false,
  };
}

export async function captureMediaStream(config: CaptureConfig): Promise<CaptureResult> {
  if (!navigator.mediaDevices) {
    const kind = config.source === "screen" ? "screen" : "video";
    const info = unsupportedMediaError(kind);
    throw new Error(info.hint ? `${info.message}（${info.hint}）` : info.message);
  }
  const { width, height, frameRate } = getQualityConstraints(config.quality);

  if (config.source === "screen") {
    if (typeof navigator.mediaDevices.getDisplayMedia !== "function") {
      throw new Error("当前浏览器不支持屏幕捕捉，请改用摄像头采集");
    }
    const displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        width: { ideal: width },
        height: { ideal: height },
        frameRate: { ideal: frameRate, max: frameRate },
      },
      // 系统/媒体音频关闭语音降噪与回声消除并保留立体声，避免音乐与视频变闷失真
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 2,
      },
    });

    const videoTrack = displayStream.getVideoTracks()[0] ?? null;
    if (videoTrack && "contentHint" in videoTrack) {
      videoTrack.contentHint = "detail";
    }
    const systemAudioTrack = displayStream.getAudioTracks()[0] ?? null;
    const tracks: MediaStreamTrack[] = [];
    if (videoTrack) tracks.push(videoTrack);
    if (systemAudioTrack) tracks.push(systemAudioTrack);

    let micTrack: MediaStreamTrack | null = null;
    if (config.micEnabled) {
      micTrack = await captureMicTrack(config.audioDeviceId);
      tracks.push(micTrack);
    }

    return {
      stream: new MediaStream(tracks),
      videoTrack,
      systemAudioTrack,
      micTrack,
    };
  }

  const videoConstraint: MediaTrackConstraints = {
    width: { ideal: width },
    height: { ideal: height },
    frameRate: { ideal: frameRate },
    ...(config.videoDeviceId
      ? { deviceId: { exact: config.videoDeviceId } }
      : { facingMode: "environment" }),
  };

  const audioConstraint: boolean | MediaTrackConstraints = config.micEnabled
    ? {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        ...(config.audioDeviceId ? { deviceId: { exact: config.audioDeviceId } } : {}),
      }
    : false;

  const cameraStream = await navigator.mediaDevices.getUserMedia({
    video: videoConstraint,
    audio: audioConstraint,
  });

  const cameraVideoTrack = cameraStream.getVideoTracks()[0] ?? null;
  if (cameraVideoTrack && "contentHint" in cameraVideoTrack) {
    cameraVideoTrack.contentHint = "motion";
  }

  return {
    stream: cameraStream,
    videoTrack: cameraVideoTrack,
    systemAudioTrack: null,
    micTrack: cameraStream.getAudioTracks()[0] ?? null,
  };
}

export async function captureMicTrack(deviceId?: string): Promise<MediaStreamTrack> {
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  try {
    if (nav.audioSession) {
      nav.audioSession.type = "play-and-record";
    }
  } catch {}
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    },
    video: false,
  });
  const track = stream.getAudioTracks()[0];
  if (!track) {
    throw new Error("未检测到可用的麦克风设备");
  }
  return track;
}

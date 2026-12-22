import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useNotice } from "@/contexts/NoticeContext";
import { useWebsite } from "@/contexts/WebsiteContext";
import { useElapsedTimer } from "@/hooks/useElapsedTimer";
import { useMediaDevices } from "@/hooks/useMediaDevices";
import { solveCastChallenge } from "@/services/challenge";
import {
  captureMediaStream,
  captureMicTrack,
  classifyMediaError,
  getQualityConstraints,
  stopMediaStream,
} from "@/services/media";
import { CastSenderMedia } from "@/services/rtc-sender";
import { createSenderSocket } from "@/services/sender-signaling";
import { SenderTracks } from "@/services/sender-tracks";
import type { SignalingSocket } from "@/services/signaling";
import type {
  MediaSource,
  QualityPreset,
  SignalingEnvelope,
  TransportMode,
} from "@/types/cast";
import { normalizeCastCode } from "@/utils/format";
import { readStorage, writeStorage } from "@/utils/storage";

const QUALITY_KEY = "cast-quality";
const MIC_KEY = "cast-mic-enabled";
const CAMERA_MIRROR_KEY = "cast-camera-mirrored";

export type SenderStatus = "idle" | "preparing" | "waiting" | "casting";

type MediaCaptureKind = "screen" | "video" | "audio";

function readQuality(): QualityPreset {
  const saved = readStorage(QUALITY_KEY);
  if (
    saved === "4k60" ||
    saved === "4k30" ||
    saved === "1080p60" ||
    saved === "1080p30" ||
    saved === "720p30"
  ) {
    return saved;
  }
  return "1080p30";
}

function isKnownMediaError(err: unknown): boolean {
  return (
    err instanceof DOMException &&
    (err.name === "NotAllowedError" ||
      err.name === "PermissionDeniedError" ||
      err.name === "NotFoundError" ||
      err.name === "DevicesNotFoundError" ||
      err.name === "NotReadableError" ||
      err.name === "TrackStartError")
  );
}

export function useSenderSession() {
  const config = useWebsite();
  const { notify, notifyError } = useNotice();
  const [params] = useSearchParams();
  const {
    devices,
    videoDeviceId,
    setVideoDeviceId,
    audioDeviceId,
    setAudioDeviceId,
    refreshDevices,
  } = useMediaDevices();

  const [code, setCodeState] = useState(() =>
    normalizeCastCode(params.get("code") ?? ""),
  );
  const [source, setSourceState] = useState<MediaSource>("screen");
  const [micEnabled, setMicEnabledState] = useState(
    () => readStorage(MIC_KEY) === "true",
  );
  const [cameraMirrored, setCameraMirroredState] = useState(
    () => readStorage(CAMERA_MIRROR_KEY) === "true",
  );
  const [quality, setQualityState] = useState<QualityPreset>(readQuality);

  const setMicEnabled = useCallback((next: boolean) => {
    setMicEnabledState(next);
    writeStorage(MIC_KEY, String(next));
  }, []);

  const [status, setStatus] = useState<SenderStatus>("idle");
  const [transport, setTransport] = useState<TransportMode>("idle");
  const [receiverName, setReceiverName] = useState("");
  const [pairCode, setPairCode] = useState("");
  const [switchingSource, setSwitchingSource] = useState(false);

  const elapsedSeconds = useElapsedTimer(status === "casting");

  const tracksRef = useRef(new SenderTracks());
  const tracks = tracksRef.current;
  const socketRef = useRef<SignalingSocket | null>(null);
  const mediaRef = useRef<CastSenderMedia | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sessionIdRef = useRef("");
  const sourceRef = useRef<MediaSource>(source);
  const statusRef = useRef<SenderStatus>(status);

  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const setCode = useCallback((raw: string) => {
    setCodeState(normalizeCastCode(raw));
  }, []);

  const setQuality = useCallback(
    (next: QualityPreset) => {
      setQualityState(next);
      writeStorage(QUALITY_KEY, next);
      if (statusRef.current === "casting") {
        notify("画质已保存", "info", "将在下次投屏时生效");
      }
    },
    [notify],
  );

  const setSource = useCallback((next: MediaSource) => {
    setSourceState(next);
  }, []);

  const notifyMediaFailure = useCallback(
    (err: unknown, kind: MediaCaptureKind, allowAbort = false) => {
      if (allowAbort && err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (isKnownMediaError(err)) {
        const info = classifyMediaError(err, kind);
        notify(info.message, "info", info.hint);
        return;
      }
      notifyError(err);
    },
    [notify, notifyError],
  );

  const sendMeta = useCallback(
    (nextSource: MediaSource) => {
      const audioMode = tracks.audioMode();
      socketRef.current?.send({
        type: "cast:meta",
        session_id: sessionIdRef.current,
        source: nextSource,
        has_audio: audioMode !== "off",
        audio_mode: audioMode,
      });
    },
    [tracks],
  );

  const cleanup = useCallback(
    (sendStop: boolean) => {
      abortRef.current?.abort();
      abortRef.current = null;
      sessionIdRef.current = "";

      socketRef.current?.close(sendStop ? { type: "cast:stop" } : undefined);
      socketRef.current = null;

      mediaRef.current?.stop();
      mediaRef.current = null;

      tracks.stopAll();
      setTransport("idle");
      setReceiverName("");
      setPairCode("");
      setStatus("idle");
    },
    [tracks],
  );

  useEffect(() => {
    return () => {
      cleanup(true);
    };
  }, [cleanup]);

  const bindVideoEnded = useCallback(
    (videoTrack: MediaStreamTrack | null) => {
      if (!videoTrack) return;
      videoTrack.onended = () => {
        if (tracks.rawVideoTrack === videoTrack) {
          cleanup(true);
          notify("画面共享已结束", "info");
        }
      };
    },
    [cleanup, notify, tracks],
  );

  const startCast = useCallback(async () => {
    const normalized = normalizeCastCode(code);
    if (normalized.length !== 6) {
      notify("请输入 6 位投屏码", "error");
      return;
    }

    setStatus("preparing");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      if (source === "screen" && micEnabled) {
        tracks.prepareAudioContext();
      }
      const captured = await captureMediaStream({
        source,
        micEnabled,
        quality,
        videoDeviceId: videoDeviceId || undefined,
        audioDeviceId: audioDeviceId || undefined,
      });

      if (controller.signal.aborted) {
        tracks.discardPreparedAudioContext();
        stopMediaStream(captured.stream);
        return;
      }

      const mirrorFps =
        source === "camera" && cameraMirrored
          ? getQualityConstraints(quality).frameRate
          : null;
      tracks.setCapture(captured, mirrorFps);
      setMicEnabled(Boolean(captured.micTrack));
      bindVideoEnded(captured.videoTrack);
      void refreshDevices();

      const audioMode = tracks.audioMode();

      const challengePayload = config.challenge_enabled
        ? await solveCastChallenge(controller)
        : "";
      if (config.challenge_enabled && !challengePayload) {
        throw new Error("人机校验未通过，请重试");
      }

      if (controller.signal.aborted) {
        cleanup(false);
        return;
      }

      const sendSignal = (msg: SignalingEnvelope) => {
        socketRef.current?.send(msg);
      };

      const media = new CastSenderMedia({
        sendSignal,
        onTransportChange: setTransport,
        onError: (msg) => {
          cleanup(true);
          notify(msg, "error");
        },
      });
      mediaRef.current = media;

      const socket = createSenderSocket({
        media,
        quality,
        getStream: () => tracks.stream,
        getSource: () => sourceRef.current,
        handlers: {
          onOpen: () => {
            sendSignal({
              type: "cast:join",
              code: normalized,
              client_type: "web",
              source,
              has_audio: audioMode !== "off",
              audio_mode: audioMode,
              challenge_payload: challengePayload,
            });
          },
          onWaiting: (nextReceiverName, nextPairCode) => {
            setReceiverName(nextReceiverName);
            setPairCode(nextPairCode);
            setStatus("waiting");
          },
          onAccepted: (sessionId, nextReceiverName) => {
            sessionIdRef.current = sessionId;
            setReceiverName(nextReceiverName);
            setStatus("casting");
          },
          onRejected: (message) => {
            cleanup(false);
            notify(message || "接收端拒绝了投屏请求", "error");
          },
          onEnded: (reason, message) => {
            cleanup(false);
            if (reason !== "sender_stopped") {
              notify(message || "投屏已结束", "info");
            }
          },
          onError: (message) => {
            cleanup(false);
            notify(message || "投屏失败", "error");
          },
          onClosed: () => {
            if (statusRef.current !== "idle") {
              cleanup(false);
              notify("与服务器连接已断开", "error");
            }
          },
        },
      });

      socketRef.current = socket;
      socket.connect();
    } catch (err) {
      cleanup(false);
      notifyMediaFailure(err, source === "screen" ? "screen" : "video", true);
    }
  }, [
    audioDeviceId,
    bindVideoEnded,
    cameraMirrored,
    cleanup,
    code,
    config.challenge_enabled,
    micEnabled,
    notify,
    notifyMediaFailure,
    quality,
    refreshDevices,
    setMicEnabled,
    source,
    tracks,
    videoDeviceId,
  ]);

  const stopCast = useCallback(() => {
    cleanup(true);
  }, [cleanup]);

  const switchLiveSource = useCallback(
    async (nextSource: MediaSource) => {
      if (status !== "casting" || switchingSource) return;
      setSwitchingSource(true);
      try {
        if (nextSource === "screen" && tracks.micTrack?.readyState === "live") {
          tracks.prepareAudioContext();
        }
        const captured = await captureMediaStream({
          source: nextSource,
          micEnabled: false,
          quality,
          videoDeviceId: videoDeviceId || undefined,
        });
        const mirrorFps =
          nextSource === "camera" && cameraMirrored
            ? getQualityConstraints(quality).frameRate
            : null;
        const { stream, disposeOld } = tracks.replaceCapture(captured, mirrorFps);
        setSourceState(nextSource);
        bindVideoEnded(captured.videoTrack);
        await mediaRef.current?.replaceStream(stream, nextSource === "screen");
        disposeOld();
        sendMeta(nextSource);
      } catch (err) {
        tracks.discardPreparedAudioContext();
        notifyMediaFailure(err, nextSource === "screen" ? "screen" : "video");
      } finally {
        setSwitchingSource(false);
      }
    },
    [
      bindVideoEnded,
      cameraMirrored,
      notifyMediaFailure,
      quality,
      sendMeta,
      status,
      switchingSource,
      tracks,
      videoDeviceId,
    ],
  );

  const toggleCameraMirrored = useCallback(async () => {
    const next = !cameraMirrored;
    setCameraMirroredState(next);
    writeStorage(CAMERA_MIRROR_KEY, String(next));
    if (status !== "casting" || source !== "camera" || !mediaRef.current) return;
    const mirrorFps = next ? getQualityConstraints(quality).frameRate : null;
    const swap = tracks.setMirror(mirrorFps);
    if (swap) {
      await mediaRef.current.replaceStream(swap.stream, false);
      swap.disposeOld();
    }
  }, [cameraMirrored, quality, source, status, tracks]);

  const toggleLiveMic = useCallback(async () => {
    if (status !== "casting") {
      setMicEnabled(!micEnabled);
      return;
    }
    if (!mediaRef.current) return;

    if (tracks.micTrack) {
      const { stream, disposeOld } = tracks.replaceMic(null);
      setMicEnabled(false);
      await mediaRef.current.replaceStream(stream, source === "screen");
      disposeOld();
      sendMeta(source);
      return;
    }

    try {
      if (tracks.systemAudioTrack?.readyState === "live") {
        tracks.prepareAudioContext();
      }
      const micTrack = await captureMicTrack(audioDeviceId || undefined);
      const { stream, disposeOld } = tracks.replaceMic(micTrack);
      setMicEnabled(true);
      await mediaRef.current.replaceStream(stream, source === "screen");
      disposeOld();
      sendMeta(source);
    } catch (err) {
      tracks.discardPreparedAudioContext();
      notifyMediaFailure(err, "audio");
    }
  }, [
    audioDeviceId,
    micEnabled,
    notifyMediaFailure,
    sendMeta,
    setMicEnabled,
    source,
    status,
    tracks,
  ]);

  const changeVideoDevice = useCallback(
    async (nextId: string) => {
      setVideoDeviceId(nextId);
      if (status !== "casting" || source !== "camera" || !mediaRef.current) return;
      try {
        const captured = await captureMediaStream({
          source: "camera",
          micEnabled: false,
          quality,
          videoDeviceId: nextId || undefined,
        });
        const mirrorFps = cameraMirrored
          ? getQualityConstraints(quality).frameRate
          : null;
        const { stream, disposeOld } = tracks.replaceVideo(
          captured.videoTrack,
          mirrorFps,
        );
        bindVideoEnded(captured.videoTrack);
        await mediaRef.current.replaceStream(stream, false);
        disposeOld();
      } catch (err) {
        notifyMediaFailure(err, "video");
      }
    },
    [
      bindVideoEnded,
      cameraMirrored,
      notifyMediaFailure,
      quality,
      setVideoDeviceId,
      source,
      status,
      tracks,
    ],
  );

  const changeAudioDevice = useCallback(
    async (nextId: string) => {
      setAudioDeviceId(nextId);
      if (status !== "casting" || !tracks.micTrack || !mediaRef.current) return;
      try {
        if (tracks.systemAudioTrack?.readyState === "live") {
          tracks.prepareAudioContext();
        }
        const micTrack = await captureMicTrack(nextId || undefined);
        const { stream, disposeOld } = tracks.replaceMic(micTrack);
        await mediaRef.current.replaceStream(stream, source === "screen");
        disposeOld();
      } catch (err) {
        tracks.discardPreparedAudioContext();
        notifyMediaFailure(err, "audio");
      }
    },
    [notifyMediaFailure, setAudioDeviceId, source, status, tracks],
  );

  return {
    code,
    setCode,
    source,
    setSource,
    micEnabled,
    cameraMirrored,
    toggleCameraMirrored,
    quality,
    setQuality,
    devices,
    videoDeviceId,
    setVideoDeviceId: (id: string) => {
      void changeVideoDevice(id);
    },
    audioDeviceId,
    setAudioDeviceId: (id: string) => {
      void changeAudioDevice(id);
    },
    status,
    transport,
    receiverName,
    pairCode,
    switchingSource,
    elapsedSeconds,
    startCast,
    stopCast,
    switchLiveSource,
    toggleLiveMic,
    refreshDevices,
  };
}

import { getQualityConstraints } from "@/services/media";
import { RtcSession } from "@/services/rtc-common";
import {
  applyPreferredVideoCodecs,
  applySoftwareVideoCodecs,
  injectAudioOpusSdp,
  injectVideoBitrateSdp,
} from "@/services/sdp";
import type {
  IceServerConfig,
  QualityPreset,
  SignalingEnvelope,
  TransportMode,
} from "@/types/cast";

interface SenderMediaCallbacks {
  sendSignal: (msg: SignalingEnvelope) => void;
  onTransportChange: (mode: TransportMode) => void;
  onError: (message: string) => void;
}

// 发射端媒体引擎：基于单 WebRTC 连接进行 STUN/TURN 并发选路、音频占位无感热替换与动态音视频码率控制
export class CastSenderMedia {
  private readonly callbacks: SenderMediaCallbacks;
  private readonly rtc: RtcSession;
  private sessionId = "";
  private quality: QualityPreset = "1080p30";
  private softwareVideoFallbackUsed = false;
  private isScreenSource = true;
  private videoSender: RTCRtpSender | null = null;
  private audioSender: RTCRtpSender | null = null;

  constructor(callbacks: SenderMediaCallbacks) {
    this.callbacks = callbacks;
    this.rtc = new RtcSession("offerer", {
      sendSignal: callbacks.sendSignal,
      onTransportChange: callbacks.onTransportChange,
      onError: callbacks.onError,
      onIceRestart: (sid) => {
        void this.sendOffer(sid, true);
      },
    });
  }

  async startSession(
    sessionId: string,
    stream: MediaStream,
    iceServers: IceServerConfig[],
    quality: QualityPreset = "1080p30",
    isScreenSource = true,
  ): Promise<void> {
    this.stopTransportOnly();
    this.sessionId = sessionId;
    this.softwareVideoFallbackUsed = false;
    this.quality = quality;
    this.isScreenSource = isScreenSource;

    const pc = this.rtc.open({ sessionId, iceServers });

    const videoTrack = stream.getVideoTracks()[0] ?? null;
    if (videoTrack) {
      this.videoSender = pc.addTrack(videoTrack, stream);
      void this.applyVideoSenderParameters(this.videoSender);
    }

    const audioTrack = stream.getAudioTracks()[0] ?? null;
    if (audioTrack) {
      this.audioSender = pc.addTrack(audioTrack, stream);
      void this.applyAudioSenderParameters(this.audioSender);
    } else {
      // 预先保留单条 sendonly 音频通道，后续投屏中途开关麦克风直接 replaceTrack，不触发重协商与画面闪烁
      const audioTransceiver = pc.addTransceiver("audio", {
        direction: "sendonly",
        streams: [stream],
      });
      this.audioSender = audioTransceiver.sender;
    }

    applyPreferredVideoCodecs(pc, "sender");

    await this.sendOffer(sessionId);
  }

  async fallbackToSoftwareVideo(): Promise<void> {
    if (this.softwareVideoFallbackUsed || !this.sessionId) return;
    const pc = this.rtc.peerConnection;
    if (!pc || !applySoftwareVideoCodecs(pc)) return;
    this.softwareVideoFallbackUsed = true;
    await this.sendOffer(this.sessionId);
  }

  async handleAnswer(sessionId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    if (!this.rtc.isActiveFor(sessionId)) return;
    try {
      const { maxBitrate, maxAudioBitrate } = getQualityConstraints(this.quality);
      const tunedSdp: RTCSessionDescriptionInit = sdp.sdp
        ? {
            ...sdp,
            sdp: injectAudioOpusSdp(
              injectVideoBitrateSdp(sdp.sdp, maxBitrate),
              maxAudioBitrate,
            ),
          }
        : sdp;
      const applied = await this.rtc.setRemoteDescription(sessionId, tunedSdp);
      if (!applied) return;
      if (this.videoSender?.track) {
        await this.applyVideoSenderParameters(this.videoSender);
      }
      if (this.audioSender?.track) {
        await this.applyAudioSenderParameters(this.audioSender);
      }
    } catch {
      this.rtc.handleRecovery("媒体协商失败，请重试");
    }
  }

  async handleCandidate(
    sessionId: string,
    candidate: RTCIceCandidateInit,
  ): Promise<void> {
    await this.rtc.addCandidate(sessionId, candidate);
  }

  async replaceStream(nextStream: MediaStream, isScreenSource: boolean): Promise<void> {
    const sourceChanged = this.isScreenSource !== isScreenSource;
    this.isScreenSource = isScreenSource;

    const pc = this.rtc.peerConnection;
    if (!pc || !this.sessionId) return;

    const nextVideo = nextStream.getVideoTracks()[0] ?? null;
    const nextAudio = nextStream.getAudioTracks()[0] ?? null;
    let needsRenegotiate = false;

    if (this.videoSender) {
      const videoChanged = this.videoSender.track !== nextVideo;
      if (videoChanged) {
        await this.videoSender.replaceTrack(nextVideo);
      }
      if (nextVideo && (videoChanged || sourceChanged)) {
        await this.applyVideoSenderParameters(this.videoSender);
      }
    } else if (nextVideo) {
      this.videoSender = pc.addTrack(nextVideo, nextStream);
      await this.applyVideoSenderParameters(this.videoSender);
      needsRenegotiate = true;
    }

    if (this.audioSender) {
      if (this.audioSender.track !== nextAudio) {
        await this.audioSender.replaceTrack(nextAudio);
      }
      if (nextAudio) {
        await this.applyAudioSenderParameters(this.audioSender);
      }
    } else if (nextAudio) {
      this.audioSender = pc.addTrack(nextAudio, nextStream);
      await this.applyAudioSenderParameters(this.audioSender);
      needsRenegotiate = true;
    }

    if (needsRenegotiate) {
      applyPreferredVideoCodecs(pc, "sender");
      await this.sendOffer(this.sessionId);
    }
  }

  stop(): void {
    this.stopTransportOnly();
    this.callbacks.onTransportChange("idle");
  }

  private async applyVideoSenderParameters(sender: RTCRtpSender): Promise<void> {
    try {
      const { frameRate, maxBitrate } = getQualityConstraints(this.quality);
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0] = {
        ...params.encodings[0],
        maxBitrate,
        maxFramerate: frameRate,
      };
      params.degradationPreference = this.isScreenSource
        ? "maintain-resolution"
        : "balanced";
      await sender.setParameters(params);
    } catch {}
  }

  private async applyAudioSenderParameters(sender: RTCRtpSender): Promise<void> {
    try {
      const { maxAudioBitrate } = getQualityConstraints(this.quality);
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0] = {
        ...params.encodings[0],
        maxBitrate: maxAudioBitrate,
      };
      await sender.setParameters(params);
    } catch {}
  }

  private async sendOffer(sessionId: string, iceRestart = false): Promise<void> {
    const pc = this.rtc.peerConnection;
    if (!pc || !this.rtc.isActiveFor(sessionId)) return;
    try {
      const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      await pc.setLocalDescription(offer);
      this.callbacks.sendSignal({
        type: "signal:offer",
        session_id: sessionId,
        sdp: pc.localDescription?.toJSON() ?? offer,
      });
    } catch {
      this.rtc.handleRecovery("发起媒体协商失败，请重试");
    }
  }

  private stopTransportOnly(): void {
    this.sessionId = "";
    this.videoSender = null;
    this.audioSender = null;
    this.rtc.close();
  }
}

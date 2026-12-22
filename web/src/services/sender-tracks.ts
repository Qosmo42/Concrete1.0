import {
  createMixedAudioTrack,
  createUnlockedAudioContext,
  type MixedAudioTrackHandle,
} from "@/services/audio-mixer";
import { stopMediaStream, type CaptureResult } from "@/services/media";
import {
  createMirroredVideoTrack,
  type MirroredVideoTrackHandle,
} from "@/services/video-mirror";
import type { AudioMode } from "@/types/cast";

interface TrackSwap {
  stream: MediaStream;
  disposeOld: () => void;
}

// 管理发射端当前采集到的画面与音频轨道，支持无感热切换、摄像头镜像与双路音频混音
export class SenderTracks {
  stream: MediaStream | null = null;
  rawVideoTrack: MediaStreamTrack | null = null;
  videoTrack: MediaStreamTrack | null = null;
  systemAudioTrack: MediaStreamTrack | null = null;
  micTrack: MediaStreamTrack | null = null;
  audioTrack: MediaStreamTrack | null = null;
  private mirrorHandle: MirroredVideoTrackHandle | null = null;
  private audioMixer: MixedAudioTrackHandle | null = null;
  private preparedAudioCtx: AudioContext | null = null;

  prepareAudioContext(): void {
    if (this.preparedAudioCtx && this.preparedAudioCtx.state !== "closed") {
      void this.preparedAudioCtx.resume().catch(() => {});
      return;
    }
    this.preparedAudioCtx = createUnlockedAudioContext();
  }

  discardPreparedAudioContext(): void {
    const ctx = this.preparedAudioCtx;
    this.preparedAudioCtx = null;
    if (ctx && ctx.state !== "closed") {
      void ctx.close().catch(() => {});
    }
  }

  setCapture(captured: CaptureResult, mirrorFps: number | null = null): void {
    this.disposeMirror();
    const prevMixer = this.audioMixer;
    this.audioMixer = null;
    prevMixer?.dispose();

    this.rawVideoTrack = captured.videoTrack;
    this.videoTrack = this.wrapVideo(captured.videoTrack, mirrorFps);
    this.systemAudioTrack = captured.systemAudioTrack;
    this.micTrack = captured.micTrack;
    this.syncAudioTrack();
    this.stream = this.buildStream();
  }

  replaceCapture(captured: CaptureResult, mirrorFps: number | null = null): TrackSwap {
    const oldMirror = this.detachMirror();
    const oldVideo = this.rawVideoTrack;
    const oldSystemAudio = this.systemAudioTrack;
    this.rawVideoTrack = captured.videoTrack;
    this.videoTrack = this.wrapVideo(captured.videoTrack, mirrorFps);
    this.systemAudioTrack = captured.systemAudioTrack;
    const oldMixer = this.syncAudioTrack();
    this.stream = this.buildStream();
    return {
      stream: this.stream,
      disposeOld: () => {
        oldMirror?.dispose();
        oldMixer?.dispose();
        oldVideo?.stop();
        oldSystemAudio?.stop();
      },
    };
  }

  replaceVideo(
    track: MediaStreamTrack | null,
    mirrorFps: number | null = null,
  ): TrackSwap {
    const oldMirror = this.detachMirror();
    const oldVideo = this.rawVideoTrack;
    this.rawVideoTrack = track;
    this.videoTrack = this.wrapVideo(track, mirrorFps);
    this.stream = this.buildStream();
    return {
      stream: this.stream,
      disposeOld: () => {
        oldMirror?.dispose();
        oldVideo?.stop();
      },
    };
  }

  setMirror(mirrorFps: number | null): TrackSwap | null {
    if (!this.rawVideoTrack) return null;
    const oldMirror = this.detachMirror();
    this.videoTrack = this.wrapVideo(this.rawVideoTrack, mirrorFps);
    this.stream = this.buildStream();
    return {
      stream: this.stream,
      disposeOld: () => {
        oldMirror?.dispose();
      },
    };
  }

  replaceMic(track: MediaStreamTrack | null): TrackSwap {
    const oldMic = this.micTrack;
    this.micTrack = track;
    const oldMixer = this.syncAudioTrack();
    this.stream = this.buildStream();
    return {
      stream: this.stream,
      disposeOld: () => {
        oldMixer?.dispose();
        oldMic?.stop();
      },
    };
  }

  audioMode(): AudioMode {
    if (this.micTrack && this.micTrack.readyState === "live") return "mic";
    if (this.systemAudioTrack && this.systemAudioTrack.readyState === "live") {
      return "system";
    }
    return "off";
  }

  stopAll(): void {
    this.discardPreparedAudioContext();
    this.disposeMirror();
    this.disposeAudioMixer();
    this.rawVideoTrack?.stop();
    this.videoTrack?.stop();
    this.systemAudioTrack?.stop();
    this.micTrack?.stop();
    this.audioTrack?.stop();
    stopMediaStream(this.stream);
    this.rawVideoTrack = null;
    this.videoTrack = null;
    this.systemAudioTrack = null;
    this.micTrack = null;
    this.audioTrack = null;
    this.stream = null;
  }

  private wrapVideo(
    rawTrack: MediaStreamTrack | null,
    mirrorFps: number | null,
  ): MediaStreamTrack | null {
    if (!rawTrack || mirrorFps === null) return rawTrack;
    const handle = createMirroredVideoTrack(rawTrack, mirrorFps);
    this.mirrorHandle = handle;
    return handle.track;
  }

  private syncAudioTrack(): MixedAudioTrackHandle | null {
    const prevMixer = this.audioMixer;
    this.audioMixer = null;
    const liveTracks: MediaStreamTrack[] = [];
    if (this.systemAudioTrack && this.systemAudioTrack.readyState === "live") {
      liveTracks.push(this.systemAudioTrack);
    }
    if (this.micTrack && this.micTrack.readyState === "live") {
      liveTracks.push(this.micTrack);
    }
    if (liveTracks.length >= 2) {
      const ctx = this.preparedAudioCtx;
      this.preparedAudioCtx = null;
      const mixed = createMixedAudioTrack(liveTracks, ctx);
      this.audioMixer = mixed;
      this.audioTrack = mixed.track;
    } else {
      this.discardPreparedAudioContext();
      this.audioTrack = liveTracks[0] ?? null;
    }
    return prevMixer;
  }

  private detachMirror(): MirroredVideoTrackHandle | null {
    const prev = this.mirrorHandle;
    this.mirrorHandle = null;
    return prev;
  }

  private disposeMirror(): void {
    this.mirrorHandle?.dispose();
    this.mirrorHandle = null;
  }

  private disposeAudioMixer(): void {
    this.audioMixer?.dispose();
    this.audioMixer = null;
  }

  private buildStream(): MediaStream {
    const tracks: MediaStreamTrack[] = [];
    if (this.videoTrack) tracks.push(this.videoTrack);
    if (this.audioTrack) tracks.push(this.audioTrack);
    return new MediaStream(tracks);
  }
}

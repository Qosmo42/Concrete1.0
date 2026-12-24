/**
 * Studio-Quality WebRTC Voice Call Engine:
 * - Opus codec tuning (useinbandfec=1, usedtx=1, 32kbps adaptive bitrate)
 * - Echo cancellation, noise suppression & auto gain control
 * - Trickle ICE + Automatic ICE Restart (Wi-Fi <-> 4G resilience)
 * - Hide-IP TURN relay policy support
 * - Live Web Audio API RMS level output for SmoothVoiceWave
 */

export interface VoiceEngineCallbacks {
  onSendOffer: (sdp: string) => void;
  onSendAnswer: (sdp: string) => void;
  onSendIce: (candidate: RTCIceCandidateInit) => void;
  onConnectionStateChange: (state: string) => void;
  onAudioLevel?: (level: number) => void;
  onNotice?: (message: string) => void;
}

/**
 * Enhances Opus fmtp parameters in SDP for crystal-clear voice over 3G/4G/Wi-Fi.
 */
export function tuneOpusSdp(sdp: string): string {
  const lines = sdp.split('\r\n');
  let opusPayload: string | null = null;
  for (const line of lines) {
    const m = line.match(/^a=rtpmap:(\d+)\s+opus\/48000/i);
    if (m) {
      opusPayload = m[1];
      break;
    }
  }
  if (!opusPayload) return sdp;

  const fmtpPrefix = `a=fmtp:${opusPayload} `;
  let replaced = false;
  const tuned = lines.map((line) => {
    if (line.startsWith(fmtpPrefix)) {
      replaced = true;
      let next = line;
      if (!next.includes('useinbandfec=')) next += ';useinbandfec=1';
      if (!next.includes('usedtx=')) next += ';usedtx=1';
      if (!next.includes('maxaveragebitrate=')) next += ';maxaveragebitrate=32000';
      if (!next.includes('stereo=')) next += ';stereo=0';
      return next;
    }
    return line;
  });

  if (!replaced) {
    const idx = tuned.findIndex((l) => l.startsWith(`a=rtpmap:${opusPayload} `));
    if (idx >= 0) {
      tuned.splice(
        idx + 1,
        0,
        `a=fmtp:${opusPayload} minptime=10;useinbandfec=1;usedtx=1;maxaveragebitrate=32000;stereo=0`
      );
    }
  }

  return tuned.join('\r\n');
}

export class VoiceCallEngine {
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteAudio: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private levelTimer: number | null = null;
  private role: 'caller' | 'callee' = 'caller';
  private callbacks: VoiceEngineCallbacks;

  constructor(callbacks: VoiceEngineCallbacks) {
    this.callbacks = callbacks;
  }

  public async start(options: {
    role: 'caller' | 'callee';
    iceServers: RTCIceServer[];
    hasTurn: boolean;
    hideIpRelay: boolean;
  }): Promise<void> {
    this.stop();
    this.role = options.role;

    const rtcConfig: RTCConfiguration = {
      iceServers: options.iceServers,
      iceTransportPolicy:
        options.hideIpRelay && options.hasTurn ? 'relay' : 'all',
      bundlePolicy: 'max-bundle',
      rtcpMuxPolicy: 'require',
    };

    const pc = new RTCPeerConnection(rtcConfig);
    this.pc = pc;

    // Acquire microphone with studio voice DSP constraints
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
          video: false,
        });
        this.localStream = stream;
        for (const track of stream.getAudioTracks()) {
          pc.addTrack(track, stream);
        }
        this.attachLevelMeter(stream);
      }
    } catch {
      this.callbacks.onNotice?.(
        'Microphone unavailable — connected in listen-only mode.'
      );
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    // Play remote peer audio
    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (!remoteStream) return;
      if (!this.remoteAudio) {
        this.remoteAudio = new Audio();
        this.remoteAudio.autoplay = true;
      }
      this.remoteAudio.srcObject = remoteStream;
      this.remoteAudio.play().catch(() => {});
    };

    // Trickle ICE
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.callbacks.onSendIce(event.candidate.toJSON());
      }
    };

    // Auto ICE Restart on network switch (Wi-Fi <-> 4G)
    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;
      this.callbacks.onConnectionStateChange(state);
      if ((state === 'disconnected' || state === 'failed') && this.role === 'caller') {
        void this.restartIce();
      }
    };

    if (options.role === 'caller') {
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      const tunedSdp = tuneOpusSdp(offer.sdp || '');
      await pc.setLocalDescription({ type: 'offer', sdp: tunedSdp });
      this.callbacks.onSendOffer(tunedSdp);
    }
  }

  public async handleRemoteOffer(sdp: string): Promise<void> {
    if (!this.pc) return;
    await this.pc.setRemoteDescription({ type: 'offer', sdp });
    const answer = await this.pc.createAnswer();
    const tunedSdp = tuneOpusSdp(answer.sdp || '');
    await this.pc.setLocalDescription({ type: 'answer', sdp: tunedSdp });
    this.callbacks.onSendAnswer(tunedSdp);
  }

  public async handleRemoteAnswer(sdp: string): Promise<void> {
    if (!this.pc) return;
    await this.pc.setRemoteDescription({ type: 'answer', sdp });
  }

  public async handleRemoteIce(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.pc) return;
    try {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // Ignore stale ICE candidates during rapid Next transitions
    }
  }

  private async restartIce(): Promise<void> {
    if (!this.pc) return;
    try {
      const offer = await this.pc.createOffer({ iceRestart: true });
      const tunedSdp = tuneOpusSdp(offer.sdp || '');
      await this.pc.setLocalDescription({ type: 'offer', sdp: tunedSdp });
      this.callbacks.onSendOffer(tunedSdp);
    } catch {
      // Ignore if connection was already closed
    }
  }

  public setMuted(muted: boolean): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !muted;
    }
  }

  private attachLevelMeter(stream: MediaStream): void {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.audioCtx = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      this.levelTimer = window.setInterval(() => {
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i += 1) {
          const centered = (data[i] - 128) / 128;
          sumSq += centered * centered;
        }
        const rms = Math.sqrt(sumSq / data.length);
        this.callbacks.onAudioLevel?.(Math.min(1, rms * 4));
      }, 90);
    } catch {
      // Optional meter
    }
  }

  public stop(): void {
    if (this.levelTimer !== null) {
      window.clearInterval(this.levelTimer);
      this.levelTimer = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
    if (this.remoteAudio) {
      this.remoteAudio.pause();
      this.remoteAudio.srcObject = null;
      this.remoteAudio = null;
    }
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
  }
}

import type { PeerTransport, WirePacket } from '../types';

const CHUNK_SIZE = 14000;
const CHANNEL_NAME = 'phosphor-lan-offline-v1';

export type PacketHandler = (packet: WirePacket, transport: PeerTransport, connectionId?: string) => void;
export type P2PStateHandler = (connectionId: string, state: RTCPeerConnectionState) => void;
export type RemoteAudioHandler = (sourceId: string, stream: MediaStream | null) => void;
export type RemoteVideoHandler = (sourceId: string, stream: MediaStream | null) => void;

interface ChunkEnvelope {
  __chunk: true;
  id: string;
  index: number;
  total: number;
  data: string;
}

interface RenegEnvelope {
  __reneg: true;
  signalType: 'offer' | 'answer' | 'ice';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

function encodeSDP(desc: RTCSessionDescriptionInit): string {
  const json = JSON.stringify({ type: desc.type, sdp: desc.sdp });
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function decodeSDP(code: string): RTCSessionDescriptionInit {
  const trimmed = code.trim().replace(/\s+/g, '');
  const binary = atob(trimmed);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json) as { type?: string; sdp?: string };
  if ((parsed.type !== 'offer' && parsed.type !== 'answer') || typeof parsed.sdp !== 'string') {
    throw new Error('Invalid session code format.');
  }
  return { type: parsed.type, sdp: parsed.sdp };
}

function waitForIceComplete(pc: RTCPeerConnection, timeoutMs = 4000): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      pc.removeEventListener('icegatheringstatechange', onState);
      clearTimeout(timer);
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    pc.addEventListener('icegatheringstatechange', onState);
    const timer = setTimeout(finish, timeoutMs);
  });
}

interface P2PConnection {
  id: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  buffers: Map<string, { total: number; parts: string[]; received: number }>;
  audioSenders: RTCRtpSender[];
  isPolite: boolean;
  makingOffer: boolean;
}

interface TabAudioPeer {
  peerId: string;
  pc: RTCPeerConnection;
  audioSenders: RTCRtpSender[];
  isPolite: boolean;
  makingOffer: boolean;
}

export class OfflineTransport {
  private bc: BroadcastChannel | null = null;
  private onPacket: PacketHandler;
  private onP2PState: P2PStateHandler;
  private onRemoteAudio: RemoteAudioHandler;
  private onRemoteVideo: RemoteVideoHandler;
  private selfId: string;
  private p2p = new Map<string, P2PConnection>();
  private tabAudio = new Map<string, TabAudioPeer>();
  private localMediaStream: MediaStream | null = null;

  constructor(
    selfId: string,
    onPacket: PacketHandler,
    onP2PState: P2PStateHandler,
    onRemoteAudio: RemoteAudioHandler,
    onRemoteVideo: RemoteVideoHandler = () => {}
  ) {
    this.selfId = selfId;
    this.onPacket = onPacket;
    this.onP2PState = onP2PState;
    this.onRemoteAudio = onRemoteAudio;
    this.onRemoteVideo = onRemoteVideo;

    if (typeof BroadcastChannel !== 'undefined') {
      this.bc = new BroadcastChannel(CHANNEL_NAME);
      this.bc.onmessage = (event) => {
        const packet = event.data as WirePacket;
        if (packet && typeof packet === 'object' && 'type' in packet) {
          if (packet.type === 'voice-signal') {
            if (packet.toId === this.selfId) {
              this.handleTabVoiceSignal(packet).catch(() => {});
            }
            return;
          }
          this.onPacket(packet, 'tab');
        }
      };
    }
  }

  public broadcast(packet: WirePacket): void {
    // 1. Send to all local browser tabs/windows via BroadcastChannel (zero server/network)
    if (this.bc) {
      try {
        this.bc.postMessage(packet);
      } catch {
        // Ignore serialization/closed channel edge cases
      }
    }

    // 2. Send to all directly connected WebRTC P2P DataChannels (zero STUN/TURN, LAN/hotspot only)
    const serialized = JSON.stringify(packet);
    for (const conn of this.p2p.values()) {
      this.sendRaw(conn, serialized);
    }
  }

  public sendToTabChannel(packet: WirePacket): void {
    if (!this.bc) return;
    try {
      this.bc.postMessage(packet);
    } catch {
      // ignore
    }
  }

  private sendRaw(conn: P2PConnection, serialized: string): void {
    if (!conn.dc || conn.dc.readyState !== 'open') return;
    try {
      if (serialized.length <= CHUNK_SIZE) {
        conn.dc.send(serialized);
        return;
      }
      const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const total = Math.ceil(serialized.length / CHUNK_SIZE);
      for (let i = 0; i < total; i++) {
        const chunk: ChunkEnvelope = {
          __chunk: true,
          id,
          index: i,
          total,
          data: serialized.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
        };
        conn.dc.send(JSON.stringify(chunk));
      }
    } catch {
      // Ignore send failures on closing channel
    }
  }

  private sendReneg(conn: P2PConnection, payload: Omit<RenegEnvelope, '__reneg'>): void {
    if (!conn.dc || conn.dc.readyState !== 'open') return;
    const envelope: RenegEnvelope = { __reneg: true, ...payload };
    try {
      conn.dc.send(JSON.stringify(envelope));
    } catch {
      // ignore
    }
  }

  private async handleReneg(conn: P2PConnection, env: RenegEnvelope): Promise<void> {
    const pc = conn.pc;
    try {
      if (env.signalType === 'ice' && env.candidate) {
        await pc.addIceCandidate(env.candidate);
        return;
      }
      if (env.signalType === 'offer' && env.sdp) {
        const offerCollision = conn.makingOffer || pc.signalingState !== 'stable';
        if (offerCollision && !conn.isPolite) return;
        await pc.setRemoteDescription(env.sdp);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (pc.localDescription) {
          this.sendReneg(conn, { signalType: 'answer', sdp: pc.localDescription });
        }
        return;
      }
      if (env.signalType === 'answer' && env.sdp) {
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(env.sdp);
        }
      }
    } catch {
      // Ignore transient renegotiation collisions
    }
  }

  private async renegotiateConn(conn: P2PConnection): Promise<void> {
    if (!conn.dc || conn.dc.readyState !== 'open') return;
    if (conn.makingOffer || conn.pc.signalingState !== 'stable') return;
    try {
      conn.makingOffer = true;
      const offer = await conn.pc.createOffer();
      await conn.pc.setLocalDescription(offer);
      if (conn.pc.localDescription) {
        this.sendReneg(conn, { signalType: 'offer', sdp: conn.pc.localDescription });
      }
    } catch {
      // ignore
    } finally {
      conn.makingOffer = false;
    }
  }

  private attachTracksToPC(
    pc: RTCPeerConnection,
    existingSenders: RTCRtpSender[],
    stream: MediaStream | null
  ): RTCRtpSender[] {
    // Remove previously attached media senders first
    for (const sender of existingSenders) {
      try {
        pc.removeTrack(sender);
      } catch {
        // ignore
      }
    }
    if (!stream) return [];
    const next: RTCRtpSender[] = [];
    for (const track of stream.getTracks()) {
      try {
        next.push(pc.addTrack(track, stream));
      } catch {
        // ignore
      }
    }
    return next;
  }

  /**
   * Attach or detach local audio/video stream on all active Direct Link P2P
   * connections (in-band renegotiation over DataChannel) and local tab peers.
   */
  public setLocalMediaStream(stream: MediaStream | null, tabPeerIds: string[] = []): void {
    this.localMediaStream = stream;

    // 1. Existing Direct Link P2P connections (addTrack / removeTrack + renegotiate)
    for (const conn of this.p2p.values()) {
      conn.audioSenders = this.attachTracksToPC(conn.pc, conn.audioSenders, stream);
      if (conn.dc && conn.dc.readyState === 'open') {
        this.renegotiateConn(conn).catch(() => {});
      }
    }

    // 2. Same-browser tab mesh over STUN-free WebRTC signaled via BroadcastChannel
    if (stream) {
      for (const peerId of tabPeerIds) {
        if (peerId === this.selfId) continue;
        this.connectTabAudioPeer(peerId, true);
      }
    } else {
      for (const peerId of Array.from(this.tabAudio.keys())) {
        const entry = this.tabAudio.get(peerId);
        if (!entry) continue;
        entry.audioSenders = this.attachTracksToPC(entry.pc, entry.audioSenders, null);
        this.sendTabVoiceOffer(entry).catch(() => {});
      }
      // Close idle tab connections after letting peers detach cleanly
      setTimeout(() => {
        if (!this.localMediaStream) {
          for (const peerId of Array.from(this.tabAudio.keys())) {
            this.closeTabAudioPeer(peerId);
          }
        }
      }, 250);
    }
  }

  /** Backward-compatible wrapper used by Voice Chat */
  public setLocalAudioStream(stream: MediaStream | null, tabPeerIds: string[] = []): void {
    this.setLocalMediaStream(stream, tabPeerIds);
  }

  /** Live-swap the outbound video track (e.g., front/rear camera flip) with zero renegotiation */
  public replaceVideoTrack(newTrack: MediaStreamTrack | null): void {
    const swapIn = (senders: RTCRtpSender[]) => {
      for (const sender of senders) {
        if (sender.track?.kind === 'video') {
          sender.replaceTrack(newTrack).catch(() => {});
        }
      }
    };
    for (const conn of this.p2p.values()) swapIn(conn.audioSenders);
    for (const entry of this.tabAudio.values()) swapIn(entry.audioSenders);
  }

  public syncTabMediaPeers(activePeerIds: string[]): void {
    if (!this.localMediaStream) return;
    const desired = new Set(activePeerIds.filter((id) => id !== this.selfId));
    for (const peerId of desired) {
      if (!this.tabAudio.has(peerId)) {
        this.connectTabAudioPeer(peerId, false);
      }
    }
  }

  public syncTabAudioPeers(activeVoicePeerIds: string[]): void {
    this.syncTabMediaPeers(activeVoicePeerIds);
  }

  private createTabAudioPeer(peerId: string): TabAudioPeer {
    const existing = this.tabAudio.get(peerId);
    if (existing) return existing;

    // Strictly zero STUN/TURN servers
    const pc = new RTCPeerConnection({ iceServers: [] });
    const entry: TabAudioPeer = {
      peerId,
      pc,
      audioSenders: [],
      isPolite: this.selfId < peerId,
      makingOffer: false,
    };

    pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      this.sendToTabChannel({
        type: 'voice-signal',
        fromId: this.selfId,
        toId: peerId,
        signalType: 'ice',
        candidate: event.candidate.toJSON(),
      });
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] || new MediaStream([event.track]);
      const sourceId = `tab:${peerId}`;
      if (event.track.kind === 'video') {
        this.onRemoteVideo(sourceId, stream);
        event.track.onended = () => {
          this.onRemoteVideo(sourceId, null);
        };
      } else {
        this.onRemoteAudio(sourceId, stream);
        event.track.onended = () => {
          this.onRemoteAudio(sourceId, null);
        };
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'closed' || pc.connectionState === 'failed') {
        this.onRemoteAudio(`tab:${peerId}`, null);
        this.onRemoteVideo(`tab:${peerId}`, null);
        this.tabAudio.delete(peerId);
      }
    };

    if (this.localMediaStream) {
      entry.audioSenders = this.attachTracksToPC(pc, [], this.localMediaStream);
    }

    this.tabAudio.set(peerId, entry);
    return entry;
  }

  private connectTabAudioPeer(peerId: string, forceOffer = false): void {
    const existing = this.tabAudio.get(peerId);
    const entry = this.createTabAudioPeer(peerId);
    if (existing && this.localMediaStream) {
      entry.audioSenders = this.attachTracksToPC(entry.pc, entry.audioSenders, this.localMediaStream);
    }
    // Always send an offer when explicitly attaching new media, or deterministically on sync
    if ((forceOffer || this.selfId > peerId) && entry.pc.signalingState === 'stable' && !entry.makingOffer) {
      this.sendTabVoiceOffer(entry).catch(() => {});
    }
  }

  private async sendTabVoiceOffer(entry: TabAudioPeer): Promise<void> {
    try {
      entry.makingOffer = true;
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      if (entry.pc.localDescription) {
        this.sendToTabChannel({
          type: 'voice-signal',
          fromId: this.selfId,
          toId: entry.peerId,
          signalType: 'offer',
          sdp: entry.pc.localDescription,
        });
      }
    } catch {
      // ignore
    } finally {
      entry.makingOffer = false;
    }
  }

  private async handleTabVoiceSignal(
    packet: Extract<WirePacket, { type: 'voice-signal' }>
  ): Promise<void> {
    const entry = this.createTabAudioPeer(packet.fromId);
    const pc = entry.pc;

    if (packet.signalType === 'ice' && packet.candidate) {
      await pc.addIceCandidate(packet.candidate);
      return;
    }
    if (packet.signalType === 'offer' && packet.sdp) {
      const collision = entry.makingOffer || pc.signalingState !== 'stable';
      if (collision && !entry.isPolite) return;
      await pc.setRemoteDescription(packet.sdp);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (pc.localDescription) {
        this.sendToTabChannel({
          type: 'voice-signal',
          fromId: this.selfId,
          toId: packet.fromId,
          signalType: 'answer',
          sdp: pc.localDescription,
        });
      }
      return;
    }
    if (packet.signalType === 'answer' && packet.sdp) {
      if (pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(packet.sdp);
      }
    }
  }

  private closeTabAudioPeer(peerId: string): void {
    const entry = this.tabAudio.get(peerId);
    if (!entry) return;
    try {
      entry.pc.close();
    } catch {
      // ignore
    }
    this.tabAudio.delete(peerId);
    this.onRemoteAudio(`tab:${peerId}`, null);
    this.onRemoteVideo(`tab:${peerId}`, null);
  }

  private wireDataChannel(conn: P2PConnection, dc: RTCDataChannel): void {
    conn.dc = dc;
    dc.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      try {
        const parsed = JSON.parse(event.data) as WirePacket | ChunkEnvelope | RenegEnvelope;
        if ('__reneg' in parsed && parsed.__reneg) {
          this.handleReneg(conn, parsed).catch(() => {});
          return;
        }
        if ('__chunk' in parsed && parsed.__chunk) {
          let entry = conn.buffers.get(parsed.id);
          if (!entry) {
            entry = { total: parsed.total, parts: new Array(parsed.total), received: 0 };
            conn.buffers.set(parsed.id, entry);
          }
          if (entry.parts[parsed.index] === undefined) {
            entry.parts[parsed.index] = parsed.data;
            entry.received += 1;
          }
          if (entry.received === entry.total) {
            conn.buffers.delete(parsed.id);
            const full = JSON.parse(entry.parts.join('')) as WirePacket;
            this.onPacket(full, 'p2p', conn.id);
          }
          return;
        }
        if ('type' in parsed) {
          this.onPacket(parsed, 'p2p', conn.id);
        }
      } catch {
        // Ignore malformed packets
      }
    };
    dc.onopen = () => {
      this.onP2PState(conn.id, 'connected');
      // If user already started voice/video before this Direct Link connected, attach tracks automatically
      if (this.localMediaStream) {
        conn.audioSenders = this.attachTracksToPC(conn.pc, conn.audioSenders, this.localMediaStream);
        this.renegotiateConn(conn).catch(() => {});
      }
    };
    dc.onclose = () => {
      this.onRemoteAudio(`p2p:${conn.id}`, null);
      this.onRemoteVideo(`p2p:${conn.id}`, null);
      this.onP2PState(conn.id, 'closed');
    };
  }

  private createPC(connectionId: string, isPolite: boolean): P2PConnection {
    // Strictly zero STUN/TURN servers: never contacts the internet.
    const pc = new RTCPeerConnection({ iceServers: [] });
    const conn: P2PConnection = {
      id: connectionId,
      pc,
      dc: null,
      buffers: new Map(),
      audioSenders: [],
      isPolite,
      makingOffer: false,
    };

    pc.onicecandidate = (event) => {
      if (!event.candidate || !conn.dc || conn.dc.readyState !== 'open') return;
      this.sendReneg(conn, { signalType: 'ice', candidate: event.candidate.toJSON() });
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] || new MediaStream([event.track]);
      const sourceId = `p2p:${connectionId}`;
      if (event.track.kind === 'video') {
        this.onRemoteVideo(sourceId, stream);
        event.track.onended = () => {
          this.onRemoteVideo(sourceId, null);
        };
      } else {
        this.onRemoteAudio(sourceId, stream);
        event.track.onended = () => {
          this.onRemoteAudio(sourceId, null);
        };
      }
    };

    pc.onconnectionstatechange = () => {
      this.onP2PState(connectionId, pc.connectionState);
      if (pc.connectionState === 'closed' || pc.connectionState === 'failed') {
        this.onRemoteAudio(`p2p:${connectionId}`, null);
        this.onRemoteVideo(`p2p:${connectionId}`, null);
        this.p2p.delete(connectionId);
      }
    };

    this.p2p.set(connectionId, conn);
    return conn;
  }

  public async createHostOffer(connectionId: string): Promise<string> {
    this.closeP2P(connectionId);
    const conn = this.createPC(connectionId, false);
    const dc = conn.pc.createDataChannel('phosphor-lan', { ordered: true });
    this.wireDataChannel(conn, dc);

    if (this.localMediaStream) {
      conn.audioSenders = this.attachTracksToPC(conn.pc, [], this.localMediaStream);
    }

    const offer = await conn.pc.createOffer();
    await conn.pc.setLocalDescription(offer);
    await waitForIceComplete(conn.pc);
    if (!conn.pc.localDescription) {
      throw new Error('Could not generate local offer.');
    }
    return encodeSDP(conn.pc.localDescription);
  }

  public async acceptHostAnswer(connectionId: string, answerCode: string): Promise<void> {
    const conn = this.p2p.get(connectionId);
    if (!conn) {
      throw new Error('No pending host offer found. Generate an offer first.');
    }
    const answer = decodeSDP(answerCode);
    if (answer.type !== 'answer') {
      throw new Error('Expected an answer code, but received an offer.');
    }
    await conn.pc.setRemoteDescription(answer);
  }

  public async createJoinAnswer(connectionId: string, offerCode: string): Promise<string> {
    this.closeP2P(connectionId);
    const conn = this.createPC(connectionId, true);
    conn.pc.ondatachannel = (event) => {
      this.wireDataChannel(conn, event.channel);
    };

    const offer = decodeSDP(offerCode);
    if (offer.type !== 'offer') {
      throw new Error('Expected an offer code, but received an answer.');
    }
    await conn.pc.setRemoteDescription(offer);

    if (this.localMediaStream) {
      conn.audioSenders = this.attachTracksToPC(conn.pc, [], this.localMediaStream);
    }

    const answer = await conn.pc.createAnswer();
    await conn.pc.setLocalDescription(answer);
    await waitForIceComplete(conn.pc);
    if (!conn.pc.localDescription) {
      throw new Error('Could not generate local answer.');
    }
    return encodeSDP(conn.pc.localDescription);
  }

  public closeP2P(connectionId: string): void {
    const conn = this.p2p.get(connectionId);
    if (!conn) return;
    try {
      conn.dc?.close();
      conn.pc.close();
    } catch {
      // ignore
    }
    this.onRemoteAudio(`p2p:${connectionId}`, null);
    this.onRemoteVideo(`p2p:${connectionId}`, null);
    this.p2p.delete(connectionId);
    this.onP2PState(connectionId, 'closed');
  }

  public destroy(): void {
    if (this.bc) {
      this.bc.close();
      this.bc = null;
    }
    for (const id of Array.from(this.p2p.keys())) {
      this.closeP2P(id);
    }
    for (const id of Array.from(this.tabAudio.keys())) {
      this.closeTabAudioPeer(id);
    }
  }
}

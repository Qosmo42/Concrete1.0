export type M3Palette = 'carbon' | 'emerald' | 'blue' | 'violet';
export type M3Mode = 'dark' | 'light';

export type AppView = 'terminal' | 'direct-link' | 'lan-kit';

export type PeerTransport = 'tab' | 'p2p';

export interface PeerInfo {
  id: string;
  nick: string;
  platform: string;
  transport: PeerTransport;
  lastSeen: number;
  isSelf?: boolean;
}

export interface FileAttachment {
  name: string;
  size: number;
  mime: string;
  dataUrl: string;
}

export type MessageKind = 'chat' | 'file' | 'system';

export interface ChatMessage {
  id: string;
  channelId: string; // e.g. 'room:general' or 'dm:<peerId>'
  senderId: string;
  senderNick: string;
  targetId?: string; // present for DMs
  kind: MessageKind;
  text: string;
  file?: FileAttachment;
  timestamp: number;
  transport: PeerTransport | 'local';
}

export interface VoicePeerState {
  peerId: string;
  nick: string;
  joined: boolean;
  muted: boolean;
  speaking: boolean;
  level: number; // 0..1 normalized
  updatedAt: number;
}

export interface VideoPeerState {
  peerId: string;
  nick: string;
  joined: boolean;
  camOff: boolean;
  muted: boolean;
  updatedAt: number;
}

export type WirePacket =
  | { type: 'presence'; peer: Omit<PeerInfo, 'isSelf'> }
  | { type: 'goodbye'; peerId: string }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'typing'; channelId: string; senderId: string; senderNick: string; timestamp: number }
  | {
      type: 'voice-state';
      peerId: string;
      nick: string;
      joined: boolean;
      muted: boolean;
      speaking: boolean;
      level: number;
      timestamp: number;
    }
  | {
      type: 'video-state';
      peerId: string;
      nick: string;
      joined: boolean;
      camOff: boolean;
      muted: boolean;
      timestamp: number;
    }
  | {
      type: 'voice-signal';
      fromId: string;
      toId: string;
      signalType: 'offer' | 'answer' | 'ice';
      sdp?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
    };

export interface RoomInfo {
  id: string; // 'general', 'hardware', 'files'
  label: string;
}

export const DEFAULT_ROOMS: RoomInfo[] = [
  { id: 'general', label: 'General' },
  { id: 'hardware', label: 'Hardware' },
  { id: 'files', label: 'Files' },
];

export const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB client-side transfer cap

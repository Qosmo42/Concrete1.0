export type MediaSource = "screen" | "camera";
export type AudioMode = "off" | "system" | "mic";
type ClientType = "web" | "android";
export type TransportMode = "idle" | "connecting" | "connected";
export type QualityPreset = "4k60" | "4k30" | "1080p60" | "1080p30" | "720p30";

export interface IceServerConfig {
  urls: string[];
  username?: string;
  credential?: string;
}

export interface SignalingEnvelope {
  type: string;
  code?: string;
  receiver_name?: string;
  require_approval?: boolean;
  ice_servers?: IceServerConfig[];
  session_id?: string;
  pair_code?: string;
  client_type?: ClientType;
  source?: MediaSource;
  has_audio?: boolean;
  audio_mode?: AudioMode;
  challenge_payload?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  error_code?: string;
  reason?: string;
  message?: string;
}

export interface PendingCastRequest {
  sessionId: string;
  pairCode?: string;
  clientType: ClientType;
  source: MediaSource;
  hasAudio: boolean;
  audioMode: AudioMode;
}

export interface ActiveCastPeer {
  sessionId: string;
  pairCode?: string;
  clientType: ClientType;
  source: MediaSource;
  hasAudio: boolean;
  audioMode: AudioMode;
}

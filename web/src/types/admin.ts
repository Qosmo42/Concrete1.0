export interface GoMemoryStats {
  heap_alloc_mb: number;
  heap_sys_mb: number;
  heap_inuse_mb: number;
  heap_idle_mb: number;
  stack_inuse_mb: number;
  sys_mb: number;
  heap_objects: number;
  total_alloc_mb: number;
}

export interface GoGCStats {
  num_gc: number;
  last_gc: string;
  last_pause_ms: number;
  gc_cpu_fraction: number;
  next_gc_mb: number;
}

export interface RoomListItem {
  code: string;
  receiver_name: string;
  state: "idle" | "pending" | "casting";
  created_at: string;
}

export interface AdminSystemStatus {
  uptime_sec: number;
  go_version: string;
  os: string;
  arch: string;
  num_cpu: number;
  goroutines: number;
  go_memory: GoMemoryStats;
  gc: GoGCStats;
  rooms: RoomListItem[];
}

export interface PeerSnapshot {
  ip: string;
  user_agent?: string;
  connected_at: string;
  last_pong_at?: string;
  messages_sent: number;
  messages_received: number;
}

export interface SignalStatsSnapshot {
  offers: number;
  answers: number;
  candidates: number;
  meta_updates: number;
  last_at?: string;
}

export interface SessionDetail {
  id: string;
  state: "casting" | "pending";
  pair_code?: string;
  client_type: string;
  source: string;
  has_audio: boolean;
  audio_mode: string;
  started_at: string;
  approved_at?: string;
  signals: SignalStatsSnapshot;
  sender: PeerSnapshot;
}

export interface RoomDetail {
  code: string;
  state: "idle" | "pending" | "casting";
  receiver_name: string;
  receiver_username: string;
  require_approval: boolean;
  created_at: string;
  last_activity_at: string;
  receiver: PeerSnapshot;
  active_session?: SessionDetail;
  pending_session?: SessionDetail;
}

export interface AppLogEntry {
  ts: string;
  level: string;
  caller: string;
  msg: string;
}

export interface AuditLogEntry {
  timestamp: string;
  username?: string;
  method: string;
  path: string;
  host?: string;
  request_id?: string;
  duration_ms: number;
  status: number;
  detail?: unknown;
  ip_address: string;
  user_agent?: string;
}

export interface AndroidReleaseInfo {
  available: boolean;
  package_name: string;
  version_code: number;
  version_name: string;
  size: number;
  updated_at: string;
  download_url: string;
}

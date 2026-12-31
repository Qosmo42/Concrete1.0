export type OrgoInstancePresetId = "small" | "medium" | "large" | "xl";

export interface OrgoInstancePreset {
  id: OrgoInstancePresetId;
  label: string;
  badge: string;
  cpu: number;
  ram: number;
  disk_size_gb: number;
  resolution: string;
  description: string;
}

export const ORGO_INSTANCE_PRESETS: Record<OrgoInstancePresetId, OrgoInstancePreset> = {
  small: {
    id: "small",
    label: "Small",
    badge: "0.5 vCPU · 4 GB",
    cpu: 0.5,
    ram: 4,
    disk_size_gb: 20,
    resolution: "1280x720x24",
    description: "Light always-on tasks",
  },
  medium: {
    id: "medium",
    label: "Medium",
    badge: "2 vCPU · 8 GB",
    cpu: 2,
    ram: 8,
    disk_size_gb: 40,
    resolution: "1280x720x24",
    description: "Balanced default for everyday cloud desktop tasks",
  },
  large: {
    id: "large",
    label: "Large",
    badge: "4 vCPU · 16 GB",
    cpu: 4,
    ram: 16,
    disk_size_gb: 80,
    resolution: "1280x720x24",
    description: "Development & heavy browser workflows",
  },
  xl: {
    id: "xl",
    label: "XL",
    badge: "6 vCPU · 32 GB",
    cpu: 6,
    ram: 32,
    disk_size_gb: 150,
    resolution: "1280x720x24",
    description: "High-memory Linux desktop (150 GB disk · higher usage cost)",
  },
};

export type OrgoRegion =
  | "us"
  | "eu"
  | "apac"
  | "nyc"
  | "ash"
  | "mia"
  | "chi"
  | "dal"
  | "lax"
  | "sjc"
  | "lon"
  | "syd";

export type OrgoComputerStatus =
  | "creating"
  | "running"
  | "restarting"
  | "updating"
  | "suspending"
  | "suspended"
  | "resuming"
  | "frozen"
  | "stopped"
  | "error"
  | "deleted";

export interface OrgoComputer {
  id: string;
  name: string;
  workspace_id?: string;
  project_id?: string;
  project_name?: string;
  os: string;
  ram: number;
  cpu: number;
  resolution?: string;
  status: OrgoComputerStatus;
  region?: string | null;
  location?: string | null;
  created_at?: string;
  connection_url?: string;
  instance_id?: string;
  fly_instance_id?: string;
}

export interface OrgoWorkspace {
  id: string;
  name: string;
  status?: string;
  owner_tier?: string;
  owner_email?: string;
  role?: string;
  desktops: OrgoComputer[];
}

export interface OrgoVncCredentials {
  id: string;
  name: string;
  status: OrgoComputerStatus;
  password: string;
  wsUrl: string;
  resolution: string;
}

export type OrgoAgentModel =
  | "orgo-agent"
  | "orgo-agent-opus-5.5"
  | "claude-sonnet-5"
  | "claude-opus-5.5"
  | "claude-opus-5"
  | "claude-opus-4.8"
  | "claude-sonnet-4.6"
  | "claude-opus-4.6";

export type LiveModel = "gpt-live-1.2" | "gpt-live-1.1";

export type SpeechEagerness = "low" | "medium" | "high";

export const LIVE_VOICE_OPTIONS = [
  { id: "marin", label: "Marin", detail: "Default · Balanced" },
  { id: "gleam", label: "Gleam", detail: "North American · Feminine" },
  { id: "meridian", label: "Meridian", detail: "North American · Masculine" },
  { id: "halo", label: "Halo", detail: "British · Feminine" },
  { id: "vesper", label: "Vesper", detail: "British · Masculine" },
  { id: "stone", label: "Stone", detail: "Irish · Masculine" },
  { id: "willow", label: "Willow", detail: "Irish · Feminine" },
  { id: "pearl", label: "Pearl", detail: "Australian · Feminine" },
  { id: "ripple", label: "Ripple", detail: "Australian · Masculine" },
  { id: "cedar", label: "Cedar", detail: "Warm · Natural" },
  { id: "alloy", label: "Alloy", detail: "Neutral · Crisp" },
  { id: "ash", label: "Ash", detail: "Expressive" },
  { id: "coral", label: "Coral", detail: "Bright · Clear" },
  { id: "sage", label: "Sage", detail: "Calm · Steady" },
  { id: "shimmer", label: "Shimmer", detail: "Soft · Airy" },
] as const;

export const ORGO_AGENT_MODELS: Array<{ id: OrgoAgentModel; label: string; detail: string }> = [
  {
    id: "orgo-agent",
    label: "orgo-agent (Fastest · GPT-6.1 Terra)",
    detail: "Orgo's built-in fast computer-use engine",
  },
  {
    id: "orgo-agent-opus-5.5",
    label: "orgo-agent-opus-5.5",
    detail: "Orgo engine on Claude Opus 5.5",
  },
  {
    id: "claude-sonnet-5",
    label: "claude-sonnet-5",
    detail: "Claude Sonnet 5 computer use",
  },
  {
    id: "claude-opus-5.5",
    label: "claude-opus-5.5",
    detail: "Claude Opus 5.5 computer use",
  },
];

export type KeySource = "keychain" | "plaintext" | "env" | "orgo_cli" | "none";

export interface AppSettings {
  liveModel: LiveModel;
  voice: string;
  speechEagerness: SpeechEagerness;
  orgoAgentModel: OrgoAgentModel;
  useOwnOpenAIKeyForOrgo: boolean;
  visionEnabledByDefault: boolean;
  visionFps: number;
  maxSteps: number;
  autoGreet: boolean;
  allowOrgoCliCredentials: boolean;
  privacyDisclosureAccepted: boolean;
  defaultPreset: OrgoInstancePresetId;
}

export interface PublicConfigResponse {
  orgoKeyConfigured: boolean;
  orgoKeyPreview: string | null;
  orgoKeySource: KeySource;
  openaiKeyConfigured: boolean;
  openaiKeyPreview: string | null;
  openaiKeySource: KeySource;
  keychainAvailable: boolean;
  storageWarning: string | null;
  settings: AppSettings;
}

export interface UpdateConfigRequest {
  orgoApiKey?: string;
  clearOrgoApiKey?: boolean;
  openaiApiKey?: string;
  clearOpenaiApiKey?: boolean;
  settings?: Partial<AppSettings>;
}

export interface AgentMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AgentRunRequest {
  computerId: string;
  messages: AgentMessage[];
  threadId?: string | null;
  delegationId?: string | null;
  model?: OrgoAgentModel;
  maxSteps?: number;
}

export interface AgentUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export type AgentStreamEvent =
  | {
      type: "started";
      runId: string;
      delegationId: string | null;
      threadId: string | null;
      requestId: string | null;
      model: string;
    }
  | {
      type: "delta";
      runId: string;
      text: string;
    }
  | {
      type: "done";
      runId: string;
      content: string;
      finishReason: string;
      threadId: string | null;
      model: string;
      usage: AgentUsage | null;
      ownKey: string | null;
      elapsedMs: number;
    }
  | {
      type: "cancelled";
      runId: string;
      reason: string;
    }
  | {
      type: "error";
      runId: string;
      code: string;
      message: string;
      status: number;
      retryAfter?: number;
    };

export interface LiveSessionCreateRequest {
  sdp: string;
  computerName?: string;
  computerSpecs?: string;
  visionActive?: boolean;
  voice?: string;
  liveModel?: LiveModel;
  speechEagerness?: SpeechEagerness;
  autoGreet?: boolean;
}

export interface LiveSessionCreateResponse {
  session: {
    id: string;
  };
  transport: {
    type: "webrtc";
    sdp: string;
  };
  model: string;
  voice: string;
}

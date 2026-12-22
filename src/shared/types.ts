export type Volume = "whisper" | "normal" | "shout";
export type Surface = "meadow" | "road";
export type RelationshipStage = "stranger" | "acquaintance" | "friend" | "romantic" | "partner";

export interface TileView {
  x: number;
  y: number;
  surface: Surface;
}
export interface BuildingView {
  id: string;
  name: string;
  x: number;
  y: number;
}

export interface PawnView {
  id: string;
  label: string;
  descriptor: string;
  appearance: string;
  x: number;
  y: number;
  color: string;
  isPlayer: boolean;
  introduced: boolean;
  note: string;
  activity: string;
  relation: number | null;
  relationReason: string;
  romance: number | null;
  relationshipStage: RelationshipStage | null;
  waiting: boolean;
  following: boolean;
  personality: string;
  speechStyle: string;
  routine: string[];
}

export interface ChatMessageView {
  id: number;
  pawnId: string | null;
  speaker: string;
  text: string;
  volume: Volume;
  kind: "player" | "npc" | "system";
  createdAt: number;
}

export interface DialogueView {
  id: number | null;
  members: string[];
  lastSpeakerId: string | null;
  topic: string | null;
  playerGoal: string | null;
  pendingAction: string | null;
  pendingActionTurn: number | null;
}

export interface InventoryItemView {
  id: string;
  label: string;
  quantity: number;
}

export interface QuestView {
  id: string;
  title: string;
  description: string;
  status: "active" | "completed";
}

export interface SessionLogView {
  id: number;
  createdAt: number;
  kind: "admin" | "ai_tool" | "dialogue" | "movement" | "system";
  text: string;
}

export interface WorldState {
  size: number;
  tick: number;
  worldTime: string;
  tiles: TileView[];
  buildings: BuildingView[];
  pawns: PawnView[];
  messages: ChatMessageView[];
  thinking: string[];
  dialogue: DialogueView;
  inventory: InventoryItemView[];
  logs: SessionLogView[];
  quests: QuestView[];
  typingPaused: boolean;
  ai: {
    enabled: boolean;
    model: string;
    lastError: string | null;
  };
}

export interface Point {
  x: number;
  y: number;
}

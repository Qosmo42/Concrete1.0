export type TabId = 'chat' | 'music' | '3d' | 'settings';

export type DrftModelId = 'drft-1' | 'drft-turbo' | 'drft-galaxy';

export type LanguageCode =
  | 'auto'
  | 'en'
  | 'hi'
  | 'hinglish'
  | 'bn'
  | 'ta'
  | 'te'
  | 'mr'
  | 'kn'
  | 'ml'
  | 'pa'
  | 'gu'
  | 'or';

export type BackgroundMode = 'color' | 'gradient' | 'image';

export interface AnalyzedFile {
  name: string;
  size: number;
  type: string;
  category: 'image' | 'text' | 'pdf' | 'video' | 'audio' | 'other';
  dimensions?: { width: number; height: number };
  previewDataUrl?: string;
  extractedText?: string;
  audioMeta?: { duration: number; sampleRate: number; channels: number };
  note?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  language?: LanguageCode;
  modelUsed?: string;
  status?: 'loading' | 'done' | 'error';
  attachment?: AnalyzedFile;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface BackgroundSettings {
  mode: BackgroundMode;
  color: string;
  gradientId: string;
  imageOverlay: number; // 0.25 to 0.85
  hasCustomImage?: boolean;
}

export interface AppSettings {
  language: LanguageCode;
  selectedDrftModel: DrftModelId;
  pinEnabled: boolean;
  pinHash: string;
  autoSpeak: boolean;
  background: BackgroundSettings;
}

export const GRADIENT_PRESETS: Array<{ id: string; name: string; css: string }> = [
  {
    id: 'obsidian',
    name: 'Obsidian',
    css: 'linear-gradient(160deg, #0b0d10 0%, #12161d 55%, #090b0f 100%)',
  },
  {
    id: 'saffron-dusk',
    name: 'Saffron Dusk',
    css: 'linear-gradient(155deg, #0c0b0e 0%, #1e140d 55%, #0d0a08 100%)',
  },
  {
    id: 'indigo-night',
    name: 'Midnight Indigo',
    css: 'linear-gradient(155deg, #0a0c14 0%, #14192e 55%, #090b12 100%)',
  },
  {
    id: 'emerald-shadow',
    name: 'Deep Forest',
    css: 'linear-gradient(155deg, #090e0c 0%, #11221c 55%, #080c0b 100%)',
  },
  {
    id: 'graphite-steel',
    name: 'Graphite Carbon',
    css: 'linear-gradient(160deg, #111317 0%, #1b1f27 50%, #0d0f13 100%)',
  },
  {
    id: 'deccan-plum',
    name: 'Deccan Dusk',
    css: 'linear-gradient(155deg, #0f0b11 0%, #211524 55%, #0b090d 100%)',
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'auto',
  selectedDrftModel: 'drft-turbo',
  pinEnabled: false,
  pinHash: '',
  autoSpeak: false,
  background: {
    mode: 'gradient',
    color: '#0b0d10',
    gradientId: 'obsidian',
    imageOverlay: 0.68,
    hasCustomImage: false,
  },
};

export interface DrftModelDef {
  id: DrftModelId;
  name: string;
  subtitle: string;
}

export const DRFT_MODELS: DrftModelDef[] = [
  {
    id: 'drft-1',
    name: 'DRFT.1',
    subtitle: 'Fast responses (gemini-3.5-flash-lite)',
  },
  {
    id: 'drft-turbo',
    name: 'DRFT Turbo',
    subtitle: 'Balanced speed & quality (gemini-helium)',
  },
  {
    id: 'drft-galaxy',
    name: 'DRFT Galaxy',
    subtitle: 'Deep reasoning (gemini-helium high)',
  },
];

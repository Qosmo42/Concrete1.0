export type BookFormat = 'PDF' | 'EPUB' | 'MOBI' | 'AZW3' | 'TXT' | 'DOCX';

export interface Annotation {
  id: string;
  page: number;
  text: string; // The highlighted text or anchor
  comment?: string; // Optional user note/comment
  color: string; // 'yellow' | 'blue' | 'green' | 'pink' | 'purple'
  type: 'highlight' | 'underline' | 'strikethrough' | 'draw';
  createdAt: string;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  format: BookFormat;
  totalPages: number;
  currentPage: number;
  progress: number; // percentage 0-100
  coverColor: string; // Tailwind color class or hex
  coverEmoji: string; // Beautiful emoji/icon representing the category
  coverImage?: string; // Base64 custom cover if set
  importDate: string;
  lastReadDate: string;
  fileSize: string;
  isFavorite: boolean;
  isPinned?: boolean;
  isTranslating?: boolean;
  translatedPagesCount?: number;
  collection: string; // Collection name or 'Geral'
  status: 'Não Iniciado' | 'Em Andamento' | 'Concluído';
  synopsis?: string;
  content: string[]; // Content array, where each element is a page's content
  notes: Annotation[];
  bookmarks: number[]; // Bookmarked pages
}

export interface UserProfile {
  name: string;
  avatar: string; // URL, Base64, or placeholder index
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'auto';
  accentColor: string; // e.g. '#3b82f6' (Liquid Blue), '#a855f7' (Amethyst), etc.
  glassIntensity: number; // 0 (low blur) to 100 (high blur)
  animationsEnabled: boolean;
  fontSizeMultiplier: number; // 0.8 to 1.5
  defaultSpeechSpeed: number; // 0.5 to 3.0
  defaultSpeechPitch?: number; // 0.5 to 2.0
  defaultVoiceURI: string;
  openLastReadOnStartup: boolean;
  customGestures: boolean;
  infiniteReading?: boolean;
  pronunciations?: { id: string; original: string; replaced: string }[];
}

export interface CharacterGlossaryEntry {
  name: string;
  gender: 'masculino' | 'feminino' | 'neutro';
  notes?: string;
}

export interface TranslatedBook extends Book {
  sourceBookId: string;
  targetLanguage: string;
  targetLangCode: string;
  glossary: CharacterGlossaryEntry[];
  translatedPagesCount: number;
  isComplete: boolean;
  addedToLibrary?: boolean;
}

export interface TranslationLanguageOption {
  code: string;
  label: string;
}

export const TRANSLATION_LANGUAGES: TranslationLanguageOption[] = [
  { code: 'PT', label: 'Português' },
  { code: 'EN', label: 'English' },
  { code: 'ES', label: 'Español' },
  { code: 'FR', label: 'Français' },
  { code: 'IT', label: 'Italiano' },
  { code: 'DE', label: 'Deutsch' },
];

export type ModuleId =
  | 'dashboard'
  | 'ai-manager'
  | 'production-engine'
  | 'riset-tren'
  | 'ide-konten'
  | 'script-writer'
  | 'image-studio'
  | 'video-studio'
  | 'audio-studio'
  | 'media-studio'
  | 'seo-metadata'
  | 'kalender'
  | 'produksi'
  | 'clients'
  | 'assets'
  | 'analytics'
  | 'pengaturan';

export type BusinessType =
  | 'Affiliate Marketing'
  | 'Jasa Video AI'
  | 'YouTube ASMR & Musik USA';

export type Platform = 'TikTok' | 'Instagram' | 'YouTube' | 'Facebook';

export type ProductionStatus =
  | 'Ide'
  | 'Direncanakan'
  | 'Naskah Selesai'
  | 'Aset Selesai'
  | 'Editing'
  | 'Menunggu Persetujuan'
  | 'Terbit';

export const BUSINESS_TYPES: BusinessType[] = [
  'Affiliate Marketing',
  'Jasa Video AI',
  'YouTube ASMR & Musik USA',
];

export const PLATFORMS: Platform[] = ['TikTok', 'Instagram', 'YouTube', 'Facebook'];

export const PRODUCTION_STATUSES: ProductionStatus[] = [
  'Ide',
  'Direncanakan',
  'Naskah Selesai',
  'Aset Selesai',
  'Editing',
  'Menunggu Persetujuan',
  'Terbit',
];

export const LANGUAGE_OPTIONS = [
  'Bahasa Indonesia',
  'English (USA)',
  'Campuran (ID + Istilah EN)',
];

export const DURATION_OPTIONS = [
  '15-30 detik',
  '30-45 detik',
  '45-60 detik',
  '1-3 menit',
  '8-12 menit',
  '30-60 menit (Loop/Ambience)',
  '2-3 jam (Sleep/Study)',
];

export const CONTENT_STYLES = [
  'Visual estetis tanpa wajah + teks layar & voice over',
  'Demo produk close-up tanpa wajah + penjelasan ringkas',
  'Storytelling problem-solution dengan B-roll AI',
  'Klip iklan UMKM dinamis dengan caption tegas',
  'Ambience tenang tanpa narasi (slow visual loop)',
  'Tutorial langkah demi langkah layar / visual teks',
];

export const CONTENT_GOALS = [
  'Konversi / klik tautan',
  'Membangun kepercayaan & simpan (save)',
  'Edukasi & jangkauan audiens baru',
  'Penjualan jasa / inquiry klien',
  'Durasi tonton panjang (watch time)',
  'Interaksi komentar & share',
];

export interface GeneratorFormValues {
  businessType: BusinessType;
  platform: Platform;
  niche: string;
  language: string;
  targetAudience: string;
  duration: string;
  contentStyle: string;
  contentGoal: string;
  topic: string;
}

export const BUSINESS_DEFAULTS: Record<BusinessType, Omit<GeneratorFormValues, 'topic'>> = {
  'Affiliate Marketing': {
    businessType: 'Affiliate Marketing',
    platform: 'TikTok',
    niche: 'Produk rumah tangga & dapur praktis',
    language: 'Bahasa Indonesia',
    targetAudience: 'Pekerja muda dan keluarga 23-42 tahun di Indonesia yang mencari solusi hemat waktu',
    duration: '30-45 detik',
    contentStyle: 'Demo produk close-up tanpa wajah + penjelasan ringkas',
    contentGoal: 'Konversi / klik tautan',
  },
  'Jasa Video AI': {
    businessType: 'Jasa Video AI',
    platform: 'Instagram',
    niche: 'Iklan produk UMKM (F&B, skincare, fashion lokal)',
    language: 'Bahasa Indonesia',
    targetAudience: 'Pemilik UMKM Indonesia yang butuh video promosi rapi tanpa biaya syuting mahal',
    duration: '30-45 detik',
    contentStyle: 'Klip iklan UMKM dinamis dengan caption tegas',
    contentGoal: 'Penjualan jasa / inquiry klien',
  },
  'YouTube ASMR & Musik USA': {
    businessType: 'YouTube ASMR & Musik USA',
    platform: 'YouTube',
    niche: 'Cozy rainy ambience, study focus & original instrumental',
    language: 'English (USA)',
    targetAudience: 'US students, remote workers, and listeners aged 18-45 seeking calm background audio',
    duration: '2-3 jam (Sleep/Study)',
    contentStyle: 'Ambience tenang tanpa narasi (slow visual loop)',
    contentGoal: 'Durasi tonton panjang (watch time)',
  },
};

export interface StoryboardScene {
  sceneNumber: number;
  duration: string;
  visual: string;
  onScreenText: string;
  voiceOver: string;
  audioNote: string;
}

export interface PlatformAdaptation {
  platform: string;
  formatAndDuration: string;
  hook: string;
  structure: string;
  styleAndTone: string;
  cta: string;
}

export interface ProductionScriptScene {
  sceneNumber: number;
  duration: string;
  narration: string;
  dialogue: string;
  subtitle: string;
  onScreenText: string;
  visualDirection: string;
}

export interface ProductionVisualScene {
  sceneNumber: number;
  sceneLabel: string;
  imagePromptEn: string;
  negativePrompt: string;
  videoPromptEn: string;
  cameraDescription: string;
  lighting: string;
  objectMotion: string;
  aspectRatio: string;
}

export interface ProductionPlatformVersion {
  platform: 'TikTok' | 'Instagram Reels' | 'YouTube Shorts' | 'Facebook Reels';
  hook: string;
  structure: string;
  caption: string;
  cta: string;
  hashtags: string[];
  formatNote: string;
}

export interface ProductionThumbnailConcept {
  visualDescription: string;
  overlayText: string;
  focalNote: string;
}

export interface ProductionPackage {
  contentId: string;
  projectId?: string | null;
  generatedAt: string;
  input: {
    businessType: BusinessType;
    topic: string;
    primaryPlatform: string;
    targetAudience: string;
    language: string;
    duration: string;
    visualStyle: string;
    contentGoal: string;
  };
  planner: {
    title: string;
    ideaSummary: string;
    researchNotes: string;
    targetAudienceRefined: string;
    contentAngle: string;
    openingHook: string;
    hookAlternatives: string[];
    goalSummary: string;
    primaryCta: string;
    factVsIdeaNote: string;
  };
  scriptWriter: {
    fullScript: string;
    storytellingNotes: string;
    totalDuration: string;
    scenes: ProductionScriptScene[];
  };
  visualGenerator: {
    consistencyGuide: string;
    scenes: ProductionVisualScene[];
  };
  audioGenerator: {
    musicPromptEn: string;
    asmrPromptEn: string;
    soundEffects: string[];
    voiceOverDirection: string;
    audioMoodRecommendation: string;
    copyrightNotes: string[];
  };
  platformAdapter: ProductionPlatformVersion[];
  seo: {
    titles: string[];
    description: string;
    hashtags: string[];
    primaryKeywords: string[];
    longTailKeywords: string[];
    thumbnailConcepts: ProductionThumbnailConcept[];
    seoHonestyNote: string;
  };
  honestyNotice: string;
}

/**
 * Firestore-ready document: collection "drafts" (also maps to Cloudflare D1 table "projects")
 */
export interface ContentDraft {
  id: string;
  ownerId: string;
  title: string;
  businessType: BusinessType;
  platform: Platform;
  status: ProductionStatus;
  niche: string;
  language: string;
  targetAudience: string;
  duration: string;
  contentStyle: string;
  contentGoal: string;
  hook: string;
  script: string;
  cta: string;
  storyboard: StoryboardScene[];
  platformAdaptations: PlatformAdaptation[];
  imagePrompts: string;
  videoPrompts: string;
  audioPrompts: string;
  seoMetadata: {
    titles: string[];
    description: string;
    hashtags: string[];
    keywords: string[];
    thumbnailConcept: string;
    contentId?: string;
    productionPackage?: ProductionPackage;
  };
  researchNotes: string;
  notes: string;
  ownerApproved: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Firestore-ready document: collection "schedules"
 */
export interface ScheduleItem {
  id: string;
  ownerId: string;
  draftId: string | null;
  title: string;
  businessType: BusinessType;
  platform: Platform;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  status: 'Direncanakan' | 'Menunggu Persetujuan' | 'Terbit (Manual)' | 'Ditunda';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Firestore-ready document: collection "analytics"
 */
export interface AnalyticsEntry {
  id: string;
  ownerId: string;
  draftId: string | null;
  title: string;
  businessType: BusinessType;
  platform: Platform;
  date: string; // YYYY-MM-DD
  views: number;
  likes: number;
  comments: number;
  shares: number;
  clicks: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Firestore-ready document: collection "conversations"
 */
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  clarifyingQuestions?: string[];
  actionPlan?: string[];
  suggestedModules?: Array<{
    moduleId: string;
    label: string;
    reason: string;
  }>;
  factVsIdeaNote?: string;
  createdAt: string;
}

/**
 * Firestore-ready document: collection "settings"
 */
export interface CreatorSettings {
  ownerId: string;
  creatorName: string;
  defaultBusiness: BusinessType;
  defaultPlatform: Platform;
  defaultLanguage: string;
  defaultStyle: string;
  defaultGoal: string;
  affiliateNiche: string;
  agencyNiche: string;
  asmrNiche: string;
  updatedAt: string;
}

export interface StudioBackup {
  schemaVersion: number;
  exportedAt: string;
  drafts: ContentDraft[];
  schedules: ScheduleItem[];
  analytics: AnalyticsEntry[];
  conversations: ChatMessage[];
  settings: CreatorSettings;
}

export interface ClientRecord {
  id: string;
  ownerId: string;
  name: string;
  businessName: string;
  contactInfo: string;
  niche: string;
  brief: string;
  budgetNote: string;
  status: 'Diskusi' | 'Brief Disetujui' | 'Produksi' | 'Revisi' | 'Selesai';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssetRecord {
  id: string;
  ownerId: string;
  projectId: string | null;
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
  googleDriveUrl: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthUserInfo {
  id: string;
  email: string;
  displayName: string;
  role?: 'admin' | 'user';
  settings: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface NavItem {
  id: ModuleId;
  label: string;
  group: 'Utama' | 'Riset & Konten' | 'Studio Prompt' | 'Operasional';
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'Utama' },
  { id: 'ai-manager', label: 'AI Manager', group: 'Utama' },
  { id: 'production-engine', label: 'Production Engine', group: 'Utama' },
  { id: 'riset-tren', label: 'Riset Tren', group: 'Riset & Konten' },
  { id: 'ide-konten', label: 'Generator Ide Konten', group: 'Riset & Konten' },
  { id: 'script-writer', label: 'Script Writer', group: 'Riset & Konten' },
  { id: 'seo-metadata', label: 'SEO dan Metadata', group: 'Riset & Konten' },
  { id: 'image-studio', label: 'AI Image Studio', group: 'Studio Prompt' },
  { id: 'video-studio', label: 'AI Video Studio', group: 'Studio Prompt' },
  { id: 'audio-studio', label: 'Audio dan ASMR Studio', group: 'Studio Prompt' },
  { id: 'media-studio', label: 'Media Production Studio', group: 'Studio Prompt' },
  { id: 'kalender', label: 'Kalender Konten', group: 'Operasional' },
  { id: 'produksi', label: 'Manajemen Produksi', group: 'Operasional' },
  { id: 'clients', label: 'Klien & Brief UMKM', group: 'Operasional' },
  { id: 'assets', label: 'Aset Google Drive', group: 'Operasional' },
  { id: 'analytics', label: 'Analytics', group: 'Operasional' },
  { id: 'pengaturan', label: 'Pengaturan', group: 'Operasional' },
];

import {
  BUSINESS_DEFAULTS,
  type AnalyticsEntry,
  type ChatMessage,
  type ContentDraft,
  type CreatorSettings,
  type ScheduleItem,
  type StudioBackup,
} from '../types/studio';

const STORAGE_KEYS = {
  drafts: 'acs_v1_drafts',
  schedules: 'acs_v1_schedules',
  analytics: 'acs_v1_analytics',
  conversations: 'acs_v1_conversations',
  settings: 'acs_v1_settings',
} as const;

const DEFAULT_OWNER_ID = 'local-creator';
const SCHEMA_VERSION = 1;

export function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function createDefaultSettings(): CreatorSettings {
  return {
    ownerId: DEFAULT_OWNER_ID,
    creatorName: 'Pemilik Studio',
    defaultBusiness: 'Affiliate Marketing',
    defaultPlatform: 'TikTok',
    defaultLanguage: 'Bahasa Indonesia',
    defaultStyle: BUSINESS_DEFAULTS['Affiliate Marketing'].contentStyle,
    defaultGoal: BUSINESS_DEFAULTS['Affiliate Marketing'].contentGoal,
    affiliateNiche: BUSINESS_DEFAULTS['Affiliate Marketing'].niche,
    agencyNiche: BUSINESS_DEFAULTS['Jasa Video AI'].niche,
    asmrNiche: BUSINESS_DEFAULTS['YouTube ASMR & Musik USA'].niche,
    updatedAt: nowIso(),
  };
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new Error('Penyimpanan lokal browser penuh atau tidak tersedia.');
  }
}

/**
 * Repository dengan struktur koleksi datar siap migrasi ke Firebase Firestore.
 * Koleksi: drafts, schedules, analytics, conversations, settings
 */
export const studioRepo = {
  // DRAFTS
  listDrafts(): ContentDraft[] {
    const items = readJson<ContentDraft[]>(STORAGE_KEYS.drafts, []);
    return [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  saveDraft(draft: Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }): ContentDraft {
    const existing = this.listDrafts();
    const ts = nowIso();
    const idx = draft.id ? existing.findIndex((d) => d.id === draft.id) : -1;

    if (idx >= 0) {
      const updated: ContentDraft = {
        ...existing[idx],
        ...draft,
        id: existing[idx].id,
        ownerId: existing[idx].ownerId,
        createdAt: existing[idx].createdAt,
        updatedAt: ts,
      };
      const next = [...existing];
      next[idx] = updated;
      writeJson(STORAGE_KEYS.drafts, next);
      return updated;
    }

    const created: ContentDraft = {
      ...draft,
      id: makeId('drf'),
      ownerId: DEFAULT_OWNER_ID,
      createdAt: ts,
      updatedAt: ts,
    };
    writeJson(STORAGE_KEYS.drafts, [created, ...existing]);
    return created;
  },

  deleteDraft(id: string): void {
    const next = this.listDrafts().filter((d) => d.id !== id);
    writeJson(STORAGE_KEYS.drafts, next);
  },

  // SCHEDULES
  listSchedules(): ScheduleItem[] {
    const items = readJson<ScheduleItem[]>(STORAGE_KEYS.schedules, []);
    return [...items].sort((a, b) => {
      const aKey = `${a.scheduledDate}T${a.scheduledTime}`;
      const bKey = `${b.scheduledDate}T${b.scheduledTime}`;
      return aKey.localeCompare(bKey);
    });
  },

  saveSchedule(
    item: Omit<ScheduleItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): ScheduleItem {
    const existing = this.listSchedules();
    const ts = nowIso();
    const idx = item.id ? existing.findIndex((s) => s.id === item.id) : -1;

    if (idx >= 0) {
      const updated: ScheduleItem = {
        ...existing[idx],
        ...item,
        id: existing[idx].id,
        ownerId: existing[idx].ownerId,
        createdAt: existing[idx].createdAt,
        updatedAt: ts,
      };
      const next = [...existing];
      next[idx] = updated;
      writeJson(STORAGE_KEYS.schedules, next);
      return updated;
    }

    const created: ScheduleItem = {
      ...item,
      id: makeId('sch'),
      ownerId: DEFAULT_OWNER_ID,
      createdAt: ts,
      updatedAt: ts,
    };
    writeJson(STORAGE_KEYS.schedules, [...existing, created]);
    return created;
  },

  deleteSchedule(id: string): void {
    const next = this.listSchedules().filter((s) => s.id !== id);
    writeJson(STORAGE_KEYS.schedules, next);
  },

  // ANALYTICS (100% input manual pengguna)
  listAnalytics(): AnalyticsEntry[] {
    const items = readJson<AnalyticsEntry[]>(STORAGE_KEYS.analytics, []);
    return [...items].sort((a, b) => b.date.localeCompare(a.date));
  },

  saveAnalytics(
    entry: Omit<AnalyticsEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): AnalyticsEntry {
    const existing = this.listAnalytics();
    const ts = nowIso();
    const idx = entry.id ? existing.findIndex((a) => a.id === entry.id) : -1;

    if (idx >= 0) {
      const updated: AnalyticsEntry = {
        ...existing[idx],
        ...entry,
        id: existing[idx].id,
        ownerId: existing[idx].ownerId,
        createdAt: existing[idx].createdAt,
        updatedAt: ts,
      };
      const next = [...existing];
      next[idx] = updated;
      writeJson(STORAGE_KEYS.analytics, next);
      return updated;
    }

    const created: AnalyticsEntry = {
      ...entry,
      id: makeId('anl'),
      ownerId: DEFAULT_OWNER_ID,
      createdAt: ts,
      updatedAt: ts,
    };
    writeJson(STORAGE_KEYS.analytics, [created, ...existing]);
    return created;
  },

  deleteAnalytics(id: string): void {
    const next = this.listAnalytics().filter((a) => a.id !== id);
    writeJson(STORAGE_KEYS.analytics, next);
  },

  // CONVERSATIONS (AI Manager)
  listMessages(): ChatMessage[] {
    return readJson<ChatMessage[]>(STORAGE_KEYS.conversations, []);
  },

  saveMessages(messages: ChatMessage[]): void {
    writeJson(STORAGE_KEYS.conversations, messages.slice(-60));
  },

  clearMessages(): void {
    writeJson(STORAGE_KEYS.conversations, []);
  },

  // SETTINGS
  getSettings(): CreatorSettings {
    const stored = readJson<Partial<CreatorSettings>>(STORAGE_KEYS.settings, {});
    return {
      ...createDefaultSettings(),
      ...stored,
    };
  },

  saveSettings(settings: CreatorSettings): CreatorSettings {
    const next = { ...settings, updatedAt: nowIso() };
    writeJson(STORAGE_KEYS.settings, next);
    return next;
  },

  // BACKUP & RESTORE
  exportBackup(): StudioBackup {
    return {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: nowIso(),
      drafts: this.listDrafts(),
      schedules: this.listSchedules(),
      analytics: this.listAnalytics(),
      conversations: this.listMessages(),
      settings: this.getSettings(),
    };
  },

  importBackup(raw: unknown): { drafts: number; schedules: number; analytics: number } {
    if (!raw || typeof raw !== 'object') {
      throw new Error('File cadangan tidak valid.');
    }
    const data = raw as Partial<StudioBackup>;
    const drafts = Array.isArray(data.drafts) ? data.drafts : [];
    const schedules = Array.isArray(data.schedules) ? data.schedules : [];
    const analytics = Array.isArray(data.analytics) ? data.analytics : [];
    const conversations = Array.isArray(data.conversations) ? data.conversations : [];
    const settings =
      data.settings && typeof data.settings === 'object'
        ? { ...createDefaultSettings(), ...data.settings }
        : this.getSettings();

    writeJson(STORAGE_KEYS.drafts, drafts);
    writeJson(STORAGE_KEYS.schedules, schedules);
    writeJson(STORAGE_KEYS.analytics, analytics);
    writeJson(STORAGE_KEYS.conversations, conversations);
    writeJson(STORAGE_KEYS.settings, settings);

    return {
      drafts: drafts.length,
      schedules: schedules.length,
      analytics: analytics.length,
    };
  },

  resetAll(): void {
    Object.values(STORAGE_KEYS).forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch {
        // ignore
      }
    });
  },

  /**
   * Membuat 3 template kerangka draft awal berstatus "Ide" (bukan konten terbit dan tanpa data statistik palsu).
   */
  seedStarterTemplates(): ContentDraft[] {
    const existing = this.listDrafts();
    if (existing.length > 0) return existing;

    const templates: Array<Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>> = [
      {
        title: 'Template Ide: Organizer Dapur Hemat Ruang',
        businessType: 'Affiliate Marketing',
        platform: 'TikTok',
        status: 'Ide',
        niche: BUSINESS_DEFAULTS['Affiliate Marketing'].niche,
        language: 'Bahasa Indonesia',
        targetAudience: BUSINESS_DEFAULTS['Affiliate Marketing'].targetAudience,
        duration: '30-45 detik',
        contentStyle: BUSINESS_DEFAULTS['Affiliate Marketing'].contentStyle,
        contentGoal: BUSINESS_DEFAULTS['Affiliate Marketing'].contentGoal,
        hook: 'Isi hook 3 detik di Script Writer setelah memilih produk spesifik.',
        script: '',
        cta: 'Arahkan penonton cek tautan keranjang/bio secara natural.',
        storyboard: [],
        platformAdaptations: [],
        imagePrompts: '',
        videoPrompts: '',
        audioPrompts: '',
        seoMetadata: {
          titles: [],
          description: '',
          hashtags: [],
          keywords: [],
          thumbnailConcept: '',
        },
        researchNotes: '',
        notes: 'Template kerangka awal. Verifikasi stok dan komisi produk sebelum produksi.',
        ownerApproved: false,
      },
      {
        title: 'Template Ide: Portofolio Video Iklan Kopi Lokal',
        businessType: 'Jasa Video AI',
        platform: 'Instagram',
        status: 'Ide',
        niche: BUSINESS_DEFAULTS['Jasa Video AI'].niche,
        language: 'Bahasa Indonesia',
        targetAudience: BUSINESS_DEFAULTS['Jasa Video AI'].targetAudience,
        duration: '30-45 detik',
        contentStyle: BUSINESS_DEFAULTS['Jasa Video AI'].contentStyle,
        contentGoal: BUSINESS_DEFAULTS['Jasa Video AI'].contentGoal,
        hook: 'Tunjukkan perbandingan visual produk biasa vs konsep iklan AI rapi.',
        script: '',
        cta: 'Ajak pemilik UMKM mengirim brief produk untuk diskusi konsep.',
        storyboard: [],
        platformAdaptations: [],
        imagePrompts: '',
        videoPrompts: '',
        audioPrompts: '',
        seoMetadata: {
          titles: [],
          description: '',
          hashtags: [],
          keywords: [],
          thumbnailConcept: '',
        },
        researchNotes: '',
        notes: 'Template portofolio awal. Gunakan brief fiktif yang diberi label jelas sebagai contoh konsep.',
        ownerApproved: false,
      },
      {
        title: 'Template Ide: Rainy Cabin Study Ambience (2 Hours)',
        businessType: 'YouTube ASMR & Musik USA',
        platform: 'YouTube',
        status: 'Ide',
        niche: BUSINESS_DEFAULTS['YouTube ASMR & Musik USA'].niche,
        language: 'English (USA)',
        targetAudience: BUSINESS_DEFAULTS['YouTube ASMR & Musik USA'].targetAudience,
        duration: '2-3 jam (Sleep/Study)',
        contentStyle: BUSINESS_DEFAULTS['YouTube ASMR & Musik USA'].contentStyle,
        contentGoal: BUSINESS_DEFAULTS['YouTube ASMR & Musik USA'].contentGoal,
        hook: 'Pembukaan lembut suara hujan + ambience kabin hangat sejak detik pertama.',
        script: '',
        cta: 'Tulis ajakan subscribe tenang di deskripsi bahasa Inggris.',
        storyboard: [],
        platformAdaptations: [],
        imagePrompts: '',
        videoPrompts: '',
        audioPrompts: '',
        seoMetadata: {
          titles: [],
          description: '',
          hashtags: [],
          keywords: [],
          thumbnailConcept: '',
        },
        researchNotes: '',
        notes: 'Template awal. Pastikan seluruh audio dan visual bersifat orisinal / berlisensi aman.',
        ownerApproved: false,
      },
    ];

    return templates.map((tpl) => this.saveDraft(tpl));
  },

  estimateStorageBytes(): number {
    let total = 0;
    Object.values(STORAGE_KEYS).forEach((key) => {
      try {
        const val = localStorage.getItem(key);
        if (val) total += val.length * 2;
      } catch {
        // ignore
      }
    });
    return total;
  },
};

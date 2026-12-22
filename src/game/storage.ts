import type { CameraMode, GraphicsQuality, SavedTrackRecord, TrackId } from './types';

const STORAGE_PREFIX = 'apex_drop_3d_v1_';
const TRACK_IDS: readonly TrackId[] = ['sunburst', 'tangerine', 'alpine'];

// Graceful in-memory fallback when localStorage is blocked (strict incognito / sandboxed portal iframes)
const memoryFallback = new Map<string, string>();

function storageGet(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Fall through to in-memory map
  }
  return memoryFallback.get(key) ?? null;
}

function storageSet(key: string, value: string): boolean {
  memoryFallback.set(key, value);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      return true;
    }
  } catch {
    // Quota or blocked storage — keep in-memory copy
  }
  return false;
}

function storageRemove(key: string): void {
  memoryFallback.delete(key);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}

export const EMPTY_RECORD: SavedTrackRecord = {
  bestRaceTime: null,
  bestLapTime: null,
  bestSectorSplits: [],
  ghostFrames: [],
  ghostLiveryId: null,
};

function sanitizeNumber(v: unknown, maxVal = 36000): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 && v < maxVal ? v : null;
}

function sanitizeFinite(v: unknown, fallback = 0, limit = 10000): number {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= limit ? v : fallback;
}

export function cloneEmptyRecord(): SavedTrackRecord {
  return { ...EMPTY_RECORD, bestSectorSplits: [], ghostFrames: [] };
}

export function parseSavedRecord(raw: string | null): SavedTrackRecord {
  if (!raw) return cloneEmptyRecord();
  try {
    const parsed = JSON.parse(raw) as unknown;
    return sanitizeRecordObject(parsed);
  } catch {
    return cloneEmptyRecord();
  }
}

export function sanitizeRecordObject(parsed: unknown): SavedTrackRecord {
  if (!parsed || typeof parsed !== 'object') {
    return cloneEmptyRecord();
  }
  const obj = parsed as Partial<SavedTrackRecord>;
  const bestSectorSplits = Array.isArray(obj.bestSectorSplits)
    ? obj.bestSectorSplits
        .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0 && n < 3600)
        .slice(0, 8)
    : [];
  const ghostFrames = Array.isArray(obj.ghostFrames)
    ? obj.ghostFrames
        .filter(
          (f): f is SavedTrackRecord['ghostFrames'][number] =>
            !!f &&
            typeof f === 'object' &&
            typeof f.t === 'number' &&
            typeof f.x === 'number' &&
            typeof f.z === 'number' &&
            typeof f.heading === 'number' &&
            Number.isFinite(f.t) &&
            f.t >= 0 &&
            f.t < 3600 &&
            Number.isFinite(f.x) &&
            Math.abs(f.x) < 10000 &&
            Number.isFinite(f.z) &&
            Math.abs(f.z) < 10000 &&
            Number.isFinite(f.heading)
        )
        .slice(0, 1200)
        .map((f) => ({
          t: f.t,
          x: f.x,
          z: f.z,
          heading: f.heading,
          steerAngle: sanitizeFinite(f.steerAngle, 0, 2),
          drifting: Boolean(f.drifting),
          boosting: Boolean(f.boosting),
        }))
    : [];
  return {
    bestRaceTime: sanitizeNumber(obj.bestRaceTime),
    bestLapTime: sanitizeNumber(obj.bestLapTime),
    bestSectorSplits,
    ghostFrames,
    ghostLiveryId: typeof obj.ghostLiveryId === 'string' ? obj.ghostLiveryId.slice(0, 48) : null,
  };
}

export function loadTrackRecord(trackId: TrackId): SavedTrackRecord {
  return parseSavedRecord(storageGet(STORAGE_PREFIX + trackId));
}

export function saveTrackRecord(trackId: TrackId, record: SavedTrackRecord): void {
  const fullJson = JSON.stringify(record);
  const ok = storageSet(STORAGE_PREFIX + trackId, fullJson);
  if (!ok) {
    // Retry with downsampled ghost if quota hit
    const compact: SavedTrackRecord = {
      ...record,
      ghostFrames: record.ghostFrames.filter((_, i) => i % 2 === 0).slice(0, 450),
    };
    storageSet(STORAGE_PREFIX + trackId, JSON.stringify(compact));
  }
}

export function loadAllTrackRecords(): Record<TrackId, SavedTrackRecord> {
  return {
    sunburst: loadTrackRecord('sunburst'),
    tangerine: loadTrackRecord('tangerine'),
    alpine: loadTrackRecord('alpine'),
  };
}

export function clearAllTrackRecords(): Record<TrackId, SavedTrackRecord> {
  for (const id of TRACK_IDS) {
    storageRemove(STORAGE_PREFIX + id);
  }
  return {
    sunburst: cloneEmptyRecord(),
    tangerine: cloneEmptyRecord(),
    alpine: cloneEmptyRecord(),
  };
}

const LEGACY_LIVERY_MAP: Record<string, string> = {
  'signal-red': 'scuderia-vermilion',
  'cobalt-blue': 'riviera-cobalt',
  'racing-green': 'british-mint',
  'sunburst-gold': 'solar-ochre',
  'pearl-white': 'ceramic-ivory',
};

export function loadSelectedLiveryId(): string {
  const raw = storageGet(STORAGE_PREFIX + 'livery');
  if (!raw) return 'scuderia-vermilion';
  return LEGACY_LIVERY_MAP[raw] || raw;
}

export function saveSelectedLiveryId(id: string): void {
  storageSet(STORAGE_PREFIX + 'livery', id);
}

export function loadCameraMode(): CameraMode {
  const val = storageGet(STORAGE_PREFIX + 'camera_mode');
  if (val === 'rally' || val === 'top' || val === 'chase') return val;
  return 'chase';
}

export function saveCameraMode(mode: CameraMode): void {
  storageSet(STORAGE_PREFIX + 'camera_mode', mode);
}

export function loadMuted(): boolean {
  return storageGet(STORAGE_PREFIX + 'muted') === '1';
}

export function saveMuted(muted: boolean): void {
  storageSet(STORAGE_PREFIX + 'muted', muted ? '1' : '0');
}

export function detectDefaultGraphicsQuality(): GraphicsQuality {
  if (typeof window === 'undefined') return 'high';
  try {
    const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    if (coarse && cores < 4) return 'low';
    return 'high';
  } catch {
    return 'high';
  }
}

export function loadGraphicsQuality(): GraphicsQuality {
  const val = storageGet(STORAGE_PREFIX + 'graphics_quality');
  if (val === 'high' || val === 'low') return val;
  return detectDefaultGraphicsQuality();
}

export function saveGraphicsQuality(quality: GraphicsQuality): void {
  storageSet(STORAGE_PREFIX + 'graphics_quality', quality);
}

export interface SaveBackupPayload {
  version: 1;
  exportedAt: string;
  records: Record<TrackId, Omit<SavedTrackRecord, 'ghostFrames'>>;
  ghosts: Record<TrackId, SavedTrackRecord['ghostFrames']>;
  settings: {
    cameraMode: CameraMode;
    selectedLiveryId: string;
    muted: boolean;
    graphicsQuality: GraphicsQuality;
  };
}

export function createSaveBackup(
  records: Record<TrackId, SavedTrackRecord>,
  settings: SaveBackupPayload['settings']
): SaveBackupPayload {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    records: {
      sunburst: {
        bestRaceTime: records.sunburst.bestRaceTime,
        bestLapTime: records.sunburst.bestLapTime,
        bestSectorSplits: records.sunburst.bestSectorSplits.slice(),
        ghostLiveryId: records.sunburst.ghostLiveryId,
      },
      tangerine: {
        bestRaceTime: records.tangerine.bestRaceTime,
        bestLapTime: records.tangerine.bestLapTime,
        bestSectorSplits: records.tangerine.bestSectorSplits.slice(),
        ghostLiveryId: records.tangerine.ghostLiveryId,
      },
      alpine: {
        bestRaceTime: records.alpine.bestRaceTime,
        bestLapTime: records.alpine.bestLapTime,
        bestSectorSplits: records.alpine.bestSectorSplits.slice(),
        ghostLiveryId: records.alpine.ghostLiveryId,
      },
    },
    ghosts: {
      sunburst: records.sunburst.ghostFrames.slice(0, 1200),
      tangerine: records.tangerine.ghostFrames.slice(0, 1200),
      alpine: records.alpine.ghostFrames.slice(0, 1200),
    },
    settings: { ...settings },
  };
}

export interface ParsedBackupResult {
  ok: true;
  records: Record<TrackId, SavedTrackRecord>;
  settings: Partial<SaveBackupPayload['settings']>;
  importedTrackCount: number;
  importedGhostCount: number;
}

export interface ParsedBackupError {
  ok: false;
  error: string;
}

export function validateAndParseBackup(rawJson: string): ParsedBackupResult | ParsedBackupError {
  if (!rawJson || rawJson.trim().length === 0) {
    return { ok: false, error: 'Backup JSON is empty.' };
  }
  if (rawJson.length > 5_000_000) {
    return { ok: false, error: 'Backup file exceeds the 5 MB safety limit.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax. Please check the file or pasted text.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup must be a JSON object.' };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1) {
    return { ok: false, error: `Unsupported backup version (expected 1).` };
  }
  if (!obj.records || typeof obj.records !== 'object' || Array.isArray(obj.records)) {
    return { ok: false, error: 'Backup is missing a valid "records" object.' };
  }

  const rawRecords = obj.records as Record<string, unknown>;
  const rawGhosts =
    obj.ghosts && typeof obj.ghosts === 'object' && !Array.isArray(obj.ghosts)
      ? (obj.ghosts as Record<string, unknown>)
      : {};

  const outRecords: Record<TrackId, SavedTrackRecord> = {
    sunburst: cloneEmptyRecord(),
    tangerine: cloneEmptyRecord(),
    alpine: cloneEmptyRecord(),
  };

  let importedTrackCount = 0;
  let importedGhostCount = 0;

  for (const id of TRACK_IDS) {
    const recCandidate = rawRecords[id];
    if (recCandidate !== undefined) {
      if (!recCandidate || typeof recCandidate !== 'object' || Array.isArray(recCandidate)) {
        return { ok: false, error: `Invalid record entry for track "${id}".` };
      }
      const ghostArr = rawGhosts[id] ?? (recCandidate as Record<string, unknown>).ghostFrames;
      const sanitized = sanitizeRecordObject({
        ...(recCandidate as Record<string, unknown>),
        ghostFrames: Array.isArray(ghostArr) ? ghostArr : [],
      });
      outRecords[id] = sanitized;
      if (sanitized.bestRaceTime !== null || sanitized.bestLapTime !== null) {
        importedTrackCount++;
      }
      if (sanitized.ghostFrames.length > 2) {
        importedGhostCount++;
      }
    }
  }

  const settings: Partial<SaveBackupPayload['settings']> = {};
  if (obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)) {
    const s = obj.settings as Record<string, unknown>;
    if (s.cameraMode === 'chase' || s.cameraMode === 'rally' || s.cameraMode === 'top') {
      settings.cameraMode = s.cameraMode;
    }
    if (typeof s.selectedLiveryId === 'string' && s.selectedLiveryId.length > 0 && s.selectedLiveryId.length <= 48) {
      settings.selectedLiveryId = LEGACY_LIVERY_MAP[s.selectedLiveryId] || s.selectedLiveryId;
    }
    if (typeof s.muted === 'boolean') {
      settings.muted = s.muted;
    }
    if (s.graphicsQuality === 'high' || s.graphicsQuality === 'low') {
      settings.graphicsQuality = s.graphicsQuality;
    }
  }

  return {
    ok: true,
    records: outRecords,
    settings,
    importedTrackCount,
    importedGhostCount,
  };
}

export function flushAllRecordsAndSettings(
  records: Record<TrackId, SavedTrackRecord>,
  settings: SaveBackupPayload['settings']
): void {
  for (const id of TRACK_IDS) {
    saveTrackRecord(id, records[id]);
  }
  saveCameraMode(settings.cameraMode);
  saveSelectedLiveryId(settings.selectedLiveryId);
  saveMuted(settings.muted);
  saveGraphicsQuality(settings.graphicsQuality);
}

export function formatTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '--:--.--';
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const hundredths = Math.floor((seconds * 100) % 100);
  return `${mins}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function formatDelta(delta: number): string {
  const sign = delta <= 0 ? '-' : '+';
  return `${sign}${Math.abs(delta).toFixed(2)}s`;
}

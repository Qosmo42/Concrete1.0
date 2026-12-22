import { REQUIRED_D1_TABLES, type D1Database } from './types.ts';

export interface D1HealthReport {
  status: 'ok' | 'degraded' | 'unavailable';
  d1Connected: boolean;
  runtime: 'cloudflare-workers' | 'preview-node';
  latencyMs?: number;
  tablesFound: string[];
  missingTables: string[];
  message: string;
  checkedAt: string;
}

export async function checkD1Health(db: D1Database | undefined): Promise<D1HealthReport> {
  const checkedAt = new Date().toISOString();
  if (!db) {
    return {
      status: 'unavailable',
      d1Connected: false,
      runtime: 'cloudflare-workers',
      tablesFound: [],
      missingTables: [...REQUIRED_D1_TABLES],
      message: 'Binding D1 (env.DB) belum terpasang pada konfigurasi Worker.',
      checkedAt,
    };
  }

  const start = Date.now();
  try {
    const ping = await db.prepare('SELECT 1 AS ok').first<{ ok: number }>();
    if (!ping || ping.ok !== 1) {
      throw new Error('Query ping D1 tidak mengembalikan hasil yang diharapkan.');
    }

    const placeholders = REQUIRED_D1_TABLES.map(() => '?').join(', ');
    const tableRows = await db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${placeholders})`
      )
      .bind(...REQUIRED_D1_TABLES)
      .all<{ name: string }>();

    const foundSet = new Set((tableRows.results || []).map((r) => r.name));
    const tablesFound = REQUIRED_D1_TABLES.filter((t) => foundSet.has(t));
    const missingTables = REQUIRED_D1_TABLES.filter((t) => !foundSet.has(t));
    const latencyMs = Date.now() - start;

    if (missingTables.length > 0) {
      return {
        status: 'degraded',
        d1Connected: true,
        runtime: 'cloudflare-workers',
        latencyMs,
        tablesFound,
        missingTables,
        message: `D1 tersambung, tetapi ${missingTables.length} tabel belum dibuat. Jalankan migrasi schema.sql.`,
        checkedAt,
      };
    }

    return {
      status: 'ok',
      d1Connected: true,
      runtime: 'cloudflare-workers',
      latencyMs,
      tablesFound,
      missingTables: [],
      message: `Koneksi Cloudflare D1 aktif (${tablesFound.length}/${REQUIRED_D1_TABLES.length} tabel siap).`,
      checkedAt,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Gagal menghubungi database Cloudflare D1.';
    return {
      status: 'unavailable',
      d1Connected: false,
      runtime: 'cloudflare-workers',
      tablesFound: [],
      missingTables: [...REQUIRED_D1_TABLES],
      message: `Gagal menguji koneksi D1: ${message}`,
      checkedAt,
    };
  }
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function isValidGoogleDriveUrl(urlStr: string): { ok: boolean; reason?: string } {
  try {
    const parsed = new URL(urlStr.trim());
    if (parsed.protocol !== 'https:') {
      return { ok: false, reason: 'URL harus menggunakan HTTPS.' };
    }
    const host = parsed.hostname.toLowerCase();
    const allowed =
      host === 'drive.google.com' ||
      host === 'docs.google.com' ||
      host.endsWith('.googleusercontent.com');
    if (!allowed) {
      return {
        ok: false,
        reason: 'URL harus berupa tautan Google Drive (drive.google.com / docs.google.com).',
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'Format URL tidak valid.' };
  }
}

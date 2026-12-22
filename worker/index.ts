import {
  createSession,
  generateId,
  getAuthenticatedUser,
  hashPassword,
  isValidUserIdentifier,
  revokeSession,
  verifyPassword,
} from './auth.ts';
import { checkD1Health, isValidGoogleDriveUrl, safeJsonParse } from './db.ts';
import {
  generateStructuredJsonWorker,
  runAiManagerTurnWorker,
  type ManagerHistoryItem,
} from './gemini.ts';
import {
  PRODUCTION_ENGINE_SCHEMA,
  buildProductionEnginePrompt,
} from '../shared/productionEngineSchema.ts';
import {
  MEDIA_LIMITS,
  buildDemoMediaNote,
  buildMediaCapabilities,
  isValidHttpsExternalUrl,
  parseMediaJobFromAssetRow,
  serializeMediaJobNotes,
  type MediaJobMetadata,
  type MediaJobRecord,
  type MediaType,
} from '../shared/mediaProviders.ts';
import {
  fetchVideoBytesAdapter,
  generateImageAdapter,
  generateMusicAdapter,
  generateVoiceAdapter,
  pollVideoJobAdapter,
  startVideoJobAdapter,
} from './mediaProviders.ts';
import type { AuthUser, D1Database, Env, UserRole } from './types.ts';

const HONEST_SYSTEM_BASE = `Anda adalah asisten produksi konten profesional di AI Creator Studio.
Kreator beroperasi tanpa tampil di kamera (faceless) dengan tiga bisnis: Affiliate Marketing, Jasa Video AI untuk UMKM, dan YouTube ASMR & Musik Instrumental target USA.
Aturan wajib:
- Jangan pernah mengarang statistik, volume pencarian real-time, jumlah view, atau data penjualan palsu.
- Bedakan dengan jelas antara fakta umum/pola format konten yang perlu diverifikasi vs ide kreatif.
- Hindari plagiarisme, musik berhak cipta, klaim menyesatkan, dan konten repetitif.
- Jangan menjanjikan monetisasi atau hasil finansial pasti.
- Jangan mengklaim gambar, video, musik, atau posting sudah dibuat/diterbitkan jika hanya menghasilkan teks/prompt.`;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function cleanStr(val: unknown, maxLen = 2000, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function nonNegInt(val: unknown): number {
  const n = Math.floor(Number(val));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

async function readJsonBody(request: Request, maxBytes = 1_000_000): Promise<Record<string, unknown>> {
  const contentLength = Number(request.headers.get('content-length') || '0');
  if (contentLength > maxBytes) {
    const mb = Math.round((maxBytes / 1_000_000) * 10) / 10;
    const err = new Error(`Ukuran permintaan terlalu besar (maksimal ${mb} MB).`) as Error & { status?: number };
    err.status = 413;
    throw err;
  }
  const text = await request.text();
  if (text.length > maxBytes) {
    const mb = Math.round((maxBytes / 1_000_000) * 10) / 10;
    const err = new Error(`Ukuran permintaan terlalu besar (maksimal ${mb} MB).`) as Error & { status?: number };
    err.status = 413;
    throw err;
  }
  if (!text.trim()) return {};
  return JSON.parse(text) as Record<string, unknown>;
}

function formatContextBlock(body: Record<string, unknown>): string {
  return [
    `Jenis Bisnis: ${cleanStr(body.businessType, 120, 'Affiliate Marketing')}`,
    `Platform Utama: ${cleanStr(body.platform, 120, 'TikTok')}`,
    `Niche: ${cleanStr(body.niche, 200, 'Produk rumah tangga praktis')}`,
    `Bahasa Output: ${cleanStr(body.language, 60, 'Bahasa Indonesia')}`,
    `Target Audiens: ${cleanStr(body.targetAudience, 300, 'Dewasa 22-40 tahun')}`,
    `Durasi Video: ${cleanStr(body.duration, 60, '30-45 detik')}`,
    `Gaya Konten: ${cleanStr(body.contentStyle, 150, 'Visual estetis tanpa wajah')}`,
    `Tujuan Konten: ${cleanStr(body.contentGoal, 150, 'Konversi / klik tautan')}`,
    body.topic ? `Topik / Brief Tambahan: ${cleanStr(body.topic, 1500)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function requireDb(env: Env): D1Database {
  if (!env.DB) {
    const err = new Error(
      'Binding database Cloudflare D1 (env.DB) belum tersedia pada Worker ini.'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }
  return env.DB;
}

async function requireUser(db: D1Database, request: Request): Promise<AuthUser> {
  const user = await getAuthenticatedUser(db, request);
  if (!user) {
    const err = new Error('Sesi tidak valid atau belum login. Silakan masuk terlebih dahulu.') as Error & {
      status?: number;
    };
    err.status = 401;
    throw err;
  }
  return user;
}

function mapProjectRow(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    ownerId: String(r.user_id),
    title: String(r.title),
    businessType: String(r.business_type),
    platform: String(r.platform),
    status: String(r.status),
    niche: String(r.niche || ''),
    language: String(r.language || 'Bahasa Indonesia'),
    targetAudience: String(r.target_audience || ''),
    duration: String(r.duration || ''),
    contentStyle: String(r.content_style || ''),
    contentGoal: String(r.content_goal || ''),
    hook: String(r.hook || ''),
    script: String(r.script || ''),
    cta: String(r.cta || ''),
    storyboard: safeJsonParse(r.storyboard_json as string, []),
    platformAdaptations: safeJsonParse(r.platform_adaptations_json as string, []),
    imagePrompts: String(r.image_prompts || ''),
    videoPrompts: String(r.video_prompts || ''),
    audioPrompts: String(r.audio_prompts || ''),
    seoMetadata: safeJsonParse(r.seo_metadata_json as string, {
      titles: [],
      description: '',
      hashtags: [],
      keywords: [],
      thumbnailConcept: '',
    }),
    researchNotes: String(r.research_notes || ''),
    notes: String(r.notes || ''),
    ownerApproved: Number(r.owner_approved) === 1,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapScheduleRow(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    ownerId: String(r.user_id),
    draftId: (r.project_id as string) || null,
    title: String(r.title),
    businessType: String(r.business_type),
    platform: String(r.platform),
    scheduledDate: String(r.scheduled_date),
    scheduledTime: String(r.scheduled_time),
    status: String(r.status),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapAnalyticsRow(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    ownerId: String(r.user_id),
    draftId: (r.project_id as string) || null,
    title: String(r.title),
    businessType: String(r.business_type),
    platform: String(r.platform),
    date: String(r.record_date),
    views: Number(r.views || 0),
    likes: Number(r.likes || 0),
    comments: Number(r.comments || 0),
    shares: Number(r.shares || 0),
    clicks: Number(r.clicks || 0),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapClientRow(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    ownerId: String(r.user_id),
    name: String(r.name),
    businessName: String(r.business_name || ''),
    contactInfo: String(r.contact_info || ''),
    niche: String(r.niche || ''),
    brief: String(r.brief || ''),
    budgetNote: String(r.budget_note || ''),
    status: String(r.status || 'Diskusi'),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapAssetRow(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    ownerId: String(r.user_id),
    projectId: (r.project_id as string) || null,
    fileName: String(r.file_name),
    fileType: String(r.file_type),
    fileSizeBytes: Number(r.file_size_bytes || 0),
    googleDriveUrl: String(r.google_drive_url),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    if (!pathname.startsWith('/api/')) {
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return new Response('AI Creator Studio API aktif (aset statis belum terpasang).', {
        status: 200,
      });
    }

    try {
      // ===== HEALTH CHECKS =====
      if (pathname === '/api/health' && method === 'GET') {
        const d1 = await checkD1Health(env.DB);
        return json({
          status: d1.status === 'ok' ? 'ok' : 'degraded',
          runtime: 'cloudflare-workers',
          geminiConfigured: Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim()),
          d1Connected: d1.d1Connected,
          d1Status: d1.status,
          d1Message: d1.message,
        });
      }

      if (pathname === '/api/health/d1' && method === 'GET') {
        const report = await checkD1Health(env.DB);
        return json(report, report.d1Connected ? 200 : 503);
      }

      // ===== AUTH ROUTES =====
      if (pathname === '/api/auth/register' && method === 'POST') {
        const db = requireDb(env);
        const body = await readJsonBody(request);
        const email = cleanStr(body.identifier ?? body.userId ?? body.email, 254).toLowerCase();
        const displayName = cleanStr(body.displayName, 100);
        const password = typeof body.password === 'string' ? body.password : '';

        if (!isValidUserIdentifier(email)) {
          return json(
            {
              error:
                'User ID atau email tidak valid (User ID minimal 3 karakter huruf/angka/titik/garis bawah, atau email valid).',
            },
            400
          );
        }
        if (!displayName) return json({ error: 'Nama tampilan wajib diisi.' }, 400);
        if (password.length < 8 || password.length > 128) {
          return json({ error: 'Kata sandi harus terdiri dari 8 sampai 128 karakter.' }, 400);
        }

        const existing = await db
          .prepare('SELECT id FROM users WHERE email = ? LIMIT 1')
          .bind(email)
          .first<{ id: string }>();
        if (existing) {
          return json({ error: 'User ID atau email sudah terdaftar. Silakan masuk.' }, 409);
        }

        const userId = generateId('usr');
        const now = new Date().toISOString();
        const { hash, salt } = await hashPassword(password);
        const defaultSettings = { role: 'user' as UserRole };

        await db
          .prepare(
            `INSERT INTO users (id, email, display_name, password_hash, password_salt, settings_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(userId, email, displayName, hash, salt, JSON.stringify(defaultSettings), now, now)
          .run();

        const session = await createSession(db, userId);
        return json(
          {
            token: session.token,
            expiresAt: session.expiresAt,
            user: {
              id: userId,
              email,
              displayName,
              role: 'user' as UserRole,
              settings: defaultSettings,
              createdAt: now,
              updatedAt: now,
            },
          },
          201
        );
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        const db = requireDb(env);
        const body = await readJsonBody(request);
        const email = cleanStr(body.identifier ?? body.userId ?? body.email, 254).toLowerCase();
        const password = typeof body.password === 'string' ? body.password : '';

        if (!email || !password) {
          return json({ error: 'User ID / Email dan kata sandi wajib diisi.' }, 400);
        }

        const row = await db
          .prepare(
            `SELECT id, email, display_name, password_hash, password_salt, settings_json, created_at, updated_at
             FROM users WHERE email = ? LIMIT 1`
          )
          .bind(email)
          .first<{
            id: string;
            email: string;
            display_name: string;
            password_hash: string;
            password_salt: string;
            settings_json: string;
            created_at: string;
            updated_at: string;
          }>();

        if (!row) {
          return json({ error: 'User ID / Email atau kata sandi salah.' }, 401);
        }

        const ok = await verifyPassword(password, row.password_hash, row.password_salt);
        if (!ok) {
          return json({ error: 'User ID / Email atau kata sandi salah.' }, 401);
        }

        const parsedSettings = safeJsonParse<Record<string, unknown>>(row.settings_json, {});
        const role: UserRole = parsedSettings.role === 'admin' ? 'admin' : 'user';
        const session = await createSession(db, row.id);
        return json({
          token: session.token,
          expiresAt: session.expiresAt,
          user: {
            id: row.id,
            email: row.email,
            displayName: row.display_name,
            role,
            settings: parsedSettings,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          },
        });
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        const db = requireDb(env);
        await revokeSession(db, request);
        return json({ ok: true });
      }

      if (pathname === '/api/auth/me' && method === 'GET') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        return json({ user });
      }

      if (pathname === '/api/auth/settings' && method === 'PUT') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const body = await readJsonBody(request);
        const displayName = cleanStr(body.displayName, 100, user.displayName);
        const incoming =
          body.settings && typeof body.settings === 'object' && !Array.isArray(body.settings)
            ? (body.settings as Record<string, unknown>)
            : user.settings ?? {};
        // Pertahankan role asli dari server agar pengguna tidak dapat mengubah hak akses sendiri.
        const mergedSettings: Record<string, unknown> = {
          ...incoming,
          role: user.role,
        };
        const settingsJson = JSON.stringify(mergedSettings);
        const now = new Date().toISOString();

        await db
          .prepare(
            'UPDATE users SET display_name = ?, settings_json = ?, updated_at = ? WHERE id = ?'
          )
          .bind(displayName, settingsJson, now, user.id)
          .run();

        return json({
          user: {
            ...user,
            displayName,
            role: user.role,
            settings: mergedSettings,
            updatedAt: now,
          },
        });
      }

      // ===== PROJECTS (Draft Produksi) =====
      if (pathname === '/api/projects' && method === 'GET') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const res = await db
          .prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC')
          .bind(user.id)
          .all<Record<string, unknown>>();
        return json({ items: (res.results || []).map(mapProjectRow) });
      }

      if (pathname === '/api/projects' && method === 'POST') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const body = await readJsonBody(request);
        const title = cleanStr(body.title, 200);
        if (!title) return json({ error: 'Judul proyek wajib diisi.' }, 400);

        const status = cleanStr(body.status, 60, 'Ide');
        const ownerApproved = body.ownerApproved ? 1 : 0;
        if (status === 'Terbit' && ownerApproved !== 1) {
          return json({ error: 'Persetujuan pemilik wajib dicentang sebelum status Terbit.' }, 400);
        }

        const id = generateId('prj');
        const now = new Date().toISOString();
        await db
          .prepare(
            `INSERT INTO projects (
              id, user_id, title, business_type, platform, status, niche, language,
              target_audience, duration, content_style, content_goal, hook, script, cta,
              storyboard_json, platform_adaptations_json, image_prompts, video_prompts,
              audio_prompts, seo_metadata_json, research_notes, notes, owner_approved,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            id,
            user.id,
            title,
            cleanStr(body.businessType, 100, 'Affiliate Marketing'),
            cleanStr(body.platform, 50, 'TikTok'),
            status,
            cleanStr(body.niche, 200),
            cleanStr(body.language, 60, 'Bahasa Indonesia'),
            cleanStr(body.targetAudience, 300),
            cleanStr(body.duration, 60),
            cleanStr(body.contentStyle, 200),
            cleanStr(body.contentGoal, 200),
            cleanStr(body.hook, 2000),
            cleanStr(body.script, 25000),
            cleanStr(body.cta, 1000),
            JSON.stringify(Array.isArray(body.storyboard) ? body.storyboard : []),
            JSON.stringify(Array.isArray(body.platformAdaptations) ? body.platformAdaptations : []),
            cleanStr(body.imagePrompts, 25000),
            cleanStr(body.videoPrompts, 25000),
            cleanStr(body.audioPrompts, 25000),
            JSON.stringify(body.seoMetadata ?? {}),
            cleanStr(body.researchNotes, 15000),
            cleanStr(body.notes, 5000),
            ownerApproved,
            now,
            now
          )
          .run();

        const created = await db
          .prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?')
          .bind(id, user.id)
          .first<Record<string, unknown>>();
        return json({ item: created ? mapProjectRow(created) : null }, 201);
      }

      const projectMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)$/);
      if (projectMatch) {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const id = projectMatch[1];

        if (method === 'PUT') {
          const body = await readJsonBody(request);
          const title = cleanStr(body.title, 200);
          if (!title) return json({ error: 'Judul proyek wajib diisi.' }, 400);
          const status = cleanStr(body.status, 60, 'Ide');
          const ownerApproved = body.ownerApproved ? 1 : 0;
          if (status === 'Terbit' && ownerApproved !== 1) {
            return json({ error: 'Persetujuan pemilik wajib dicentang sebelum status Terbit.' }, 400);
          }

          const now = new Date().toISOString();
          const result = await db
            .prepare(
              `UPDATE projects SET
                title = ?, business_type = ?, platform = ?, status = ?, niche = ?,
                language = ?, target_audience = ?, duration = ?, content_style = ?,
                content_goal = ?, hook = ?, script = ?, cta = ?, storyboard_json = ?,
                platform_adaptations_json = ?, image_prompts = ?, video_prompts = ?,
                audio_prompts = ?, seo_metadata_json = ?, research_notes = ?, notes = ?,
                owner_approved = ?, updated_at = ?
               WHERE id = ? AND user_id = ?`
            )
            .bind(
              title,
              cleanStr(body.businessType, 100, 'Affiliate Marketing'),
              cleanStr(body.platform, 50, 'TikTok'),
              status,
              cleanStr(body.niche, 200),
              cleanStr(body.language, 60, 'Bahasa Indonesia'),
              cleanStr(body.targetAudience, 300),
              cleanStr(body.duration, 60),
              cleanStr(body.contentStyle, 200),
              cleanStr(body.contentGoal, 200),
              cleanStr(body.hook, 2000),
              cleanStr(body.script, 25000),
              cleanStr(body.cta, 1000),
              JSON.stringify(Array.isArray(body.storyboard) ? body.storyboard : []),
              JSON.stringify(Array.isArray(body.platformAdaptations) ? body.platformAdaptations : []),
              cleanStr(body.imagePrompts, 25000),
              cleanStr(body.videoPrompts, 25000),
              cleanStr(body.audioPrompts, 25000),
              JSON.stringify(body.seoMetadata ?? {}),
              cleanStr(body.researchNotes, 15000),
              cleanStr(body.notes, 5000),
              ownerApproved,
              now,
              id,
              user.id
            )
            .run();

          if (!result.meta?.changes) return json({ error: 'Proyek tidak ditemukan.' }, 404);
          const updated = await db
            .prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .first<Record<string, unknown>>();
          return json({ item: updated ? mapProjectRow(updated) : null });
        }

        if (method === 'DELETE') {
          await db
            .prepare('DELETE FROM projects WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .run();
          return json({ ok: true });
        }
      }

      // ===== IDEAS ARCHIVE =====
      if (pathname === '/api/ideas' && method === 'GET') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const res = await db
          .prepare('SELECT * FROM ideas WHERE user_id = ? ORDER BY created_at DESC LIMIT 200')
          .bind(user.id)
          .all<Record<string, unknown>>();
        return json({ items: res.results || [] });
      }

      // ===== SCRIPTS ARCHIVE =====
      if (pathname === '/api/scripts' && method === 'GET') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const res = await db
          .prepare('SELECT * FROM scripts WHERE user_id = ? ORDER BY created_at DESC LIMIT 200')
          .bind(user.id)
          .all<Record<string, unknown>>();
        return json({ items: res.results || [] });
      }

      // ===== PROMPTS ARCHIVE =====
      if (pathname === '/api/prompts' && method === 'GET') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const category = url.searchParams.get('category');
        if (category && ['image', 'video', 'audio', 'seo'].includes(category)) {
          const res = await db
            .prepare(
              'SELECT * FROM prompts WHERE user_id = ? AND category = ? ORDER BY created_at DESC LIMIT 200'
            )
            .bind(user.id, category)
            .all<Record<string, unknown>>();
          return json({ items: res.results || [] });
        }
        const res = await db
          .prepare('SELECT * FROM prompts WHERE user_id = ? ORDER BY created_at DESC LIMIT 200')
          .bind(user.id)
          .all<Record<string, unknown>>();
        return json({ items: res.results || [] });
      }

      if (pathname === '/api/prompts' && method === 'POST') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const body = await readJsonBody(request);
        const category = cleanStr(body.category, 20, 'image');
        if (!['image', 'video', 'audio', 'seo'].includes(category)) {
          return json({ error: 'Kategori prompt tidak valid.' }, 400);
        }
        const id = generateId('prm');
        const now = new Date().toISOString();
        await db
          .prepare(
            `INSERT INTO prompts (id, user_id, project_id, category, title, business_type, platform, prompt_text, negative_prompt, metadata_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            id,
            user.id,
            body.projectId ? cleanStr(body.projectId, 80) : null,
            category,
            cleanStr(body.title, 200, 'Prompt Tanpa Judul'),
            cleanStr(body.businessType, 100, 'Affiliate Marketing'),
            cleanStr(body.platform, 50, 'TikTok'),
            cleanStr(body.promptText, 25000),
            cleanStr(body.negativePrompt, 5000),
            JSON.stringify(body.metadata ?? {}),
            now,
            now
          )
          .run();
        return json({ id }, 201);
      }

      // ===== CLIENTS (Jasa Video AI UMKM) =====
      if (pathname === '/api/clients' && method === 'GET') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const res = await db
          .prepare('SELECT * FROM clients WHERE user_id = ? ORDER BY updated_at DESC')
          .bind(user.id)
          .all<Record<string, unknown>>();
        return json({ items: (res.results || []).map(mapClientRow) });
      }

      if (pathname === '/api/clients' && method === 'POST') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const body = await readJsonBody(request);
        const name = cleanStr(body.name, 160);
        if (!name) return json({ error: 'Nama klien wajib diisi.' }, 400);

        const id = generateId('cli');
        const now = new Date().toISOString();
        await db
          .prepare(
            `INSERT INTO clients (id, user_id, name, business_name, contact_info, niche, brief, budget_note, status, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            id,
            user.id,
            name,
            cleanStr(body.businessName, 160),
            cleanStr(body.contactInfo, 200),
            cleanStr(body.niche, 200),
            cleanStr(body.brief, 5000),
            cleanStr(body.budgetNote, 200),
            cleanStr(body.status, 60, 'Diskusi'),
            cleanStr(body.notes, 3000),
            now,
            now
          )
          .run();
        const row = await db
          .prepare('SELECT * FROM clients WHERE id = ? AND user_id = ?')
          .bind(id, user.id)
          .first<Record<string, unknown>>();
        return json({ item: row ? mapClientRow(row) : null }, 201);
      }

      const clientMatch = pathname.match(/^\/api\/clients\/([a-zA-Z0-9_-]+)$/);
      if (clientMatch) {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const id = clientMatch[1];

        if (method === 'PUT') {
          const body = await readJsonBody(request);
          const name = cleanStr(body.name, 160);
          if (!name) return json({ error: 'Nama klien wajib diisi.' }, 400);
          const now = new Date().toISOString();
          const res = await db
            .prepare(
              `UPDATE clients SET name = ?, business_name = ?, contact_info = ?, niche = ?, brief = ?, budget_note = ?, status = ?, notes = ?, updated_at = ?
               WHERE id = ? AND user_id = ?`
            )
            .bind(
              name,
              cleanStr(body.businessName, 160),
              cleanStr(body.contactInfo, 200),
              cleanStr(body.niche, 200),
              cleanStr(body.brief, 5000),
              cleanStr(body.budgetNote, 200),
              cleanStr(body.status, 60, 'Diskusi'),
              cleanStr(body.notes, 3000),
              now,
              id,
              user.id
            )
            .run();
          if (!res.meta?.changes) return json({ error: 'Data klien tidak ditemukan.' }, 404);
          const row = await db
            .prepare('SELECT * FROM clients WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .first<Record<string, unknown>>();
          return json({ item: row ? mapClientRow(row) : null });
        }

        if (method === 'DELETE') {
          await db
            .prepare('DELETE FROM clients WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .run();
          return json({ ok: true });
        }
      }

      // ===== CALENDAR =====
      if (pathname === '/api/calendar' && method === 'GET') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const res = await db
          .prepare(
            'SELECT * FROM calendar WHERE user_id = ? ORDER BY scheduled_date ASC, scheduled_time ASC'
          )
          .bind(user.id)
          .all<Record<string, unknown>>();
        return json({ items: (res.results || []).map(mapScheduleRow) });
      }

      if (pathname === '/api/calendar' && method === 'POST') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const body = await readJsonBody(request);
        const title = cleanStr(body.title, 200);
        if (!title) return json({ error: 'Judul jadwal wajib diisi.' }, 400);
        const id = generateId('cal');
        const now = new Date().toISOString();
        await db
          .prepare(
            `INSERT INTO calendar (id, user_id, project_id, title, business_type, platform, scheduled_date, scheduled_time, status, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            id,
            user.id,
            body.draftId ? cleanStr(body.draftId, 80) : null,
            title,
            cleanStr(body.businessType, 100, 'Affiliate Marketing'),
            cleanStr(body.platform, 50, 'TikTok'),
            cleanStr(body.scheduledDate, 20, now.slice(0, 10)),
            cleanStr(body.scheduledTime, 10, '19:00'),
            cleanStr(body.status, 60, 'Direncanakan'),
            cleanStr(body.notes, 2000),
            now,
            now
          )
          .run();
        const row = await db
          .prepare('SELECT * FROM calendar WHERE id = ? AND user_id = ?')
          .bind(id, user.id)
          .first<Record<string, unknown>>();
        return json({ item: row ? mapScheduleRow(row) : null }, 201);
      }

      const calMatch = pathname.match(/^\/api\/calendar\/([a-zA-Z0-9_-]+)$/);
      if (calMatch) {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const id = calMatch[1];

        if (method === 'PUT') {
          const body = await readJsonBody(request);
          const title = cleanStr(body.title, 200);
          if (!title) return json({ error: 'Judul jadwal wajib diisi.' }, 400);
          const now = new Date().toISOString();
          const res = await db
            .prepare(
              `UPDATE calendar SET project_id = ?, title = ?, business_type = ?, platform = ?, scheduled_date = ?, scheduled_time = ?, status = ?, notes = ?, updated_at = ?
               WHERE id = ? AND user_id = ?`
            )
            .bind(
              body.draftId ? cleanStr(body.draftId, 80) : null,
              title,
              cleanStr(body.businessType, 100, 'Affiliate Marketing'),
              cleanStr(body.platform, 50, 'TikTok'),
              cleanStr(body.scheduledDate, 20, now.slice(0, 10)),
              cleanStr(body.scheduledTime, 10, '19:00'),
              cleanStr(body.status, 60, 'Direncanakan'),
              cleanStr(body.notes, 2000),
              now,
              id,
              user.id
            )
            .run();
          if (!res.meta?.changes) return json({ error: 'Jadwal tidak ditemukan.' }, 404);
          const row = await db
            .prepare('SELECT * FROM calendar WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .first<Record<string, unknown>>();
          return json({ item: row ? mapScheduleRow(row) : null });
        }

        if (method === 'DELETE') {
          await db
            .prepare('DELETE FROM calendar WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .run();
          return json({ ok: true });
        }
      }

      // ===== ASSETS (Google Drive Metadata ONLY - NO Binary Blobs!) =====
      if (pathname === '/api/assets' && method === 'GET') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const res = await db
          .prepare('SELECT * FROM assets WHERE user_id = ? ORDER BY created_at DESC')
          .bind(user.id)
          .all<Record<string, unknown>>();
        return json({ items: (res.results || []).map(mapAssetRow) });
      }

      if (pathname === '/api/assets' && method === 'POST') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const body = await readJsonBody(request);
        const fileName = cleanStr(body.fileName, 240);
        const driveUrl = cleanStr(body.googleDriveUrl, 1000);
        if (!fileName) return json({ error: 'Nama file wajib diisi.' }, 400);

        const urlCheck = isValidGoogleDriveUrl(driveUrl);
        if (!urlCheck.ok) {
          return json({ error: urlCheck.reason || 'URL Google Drive tidak valid.' }, 400);
        }

        const id = generateId('ast');
        const now = new Date().toISOString();
        await db
          .prepare(
            `INSERT INTO assets (id, user_id, project_id, file_name, file_type, file_size_bytes, google_drive_url, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            id,
            user.id,
            body.projectId ? cleanStr(body.projectId, 80) : null,
            fileName,
            cleanStr(body.fileType, 100, 'video/mp4'),
            nonNegInt(body.fileSizeBytes),
            driveUrl,
            cleanStr(body.notes, 2000),
            now,
            now
          )
          .run();
        const row = await db
          .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
          .bind(id, user.id)
          .first<Record<string, unknown>>();
        return json({ item: row ? mapAssetRow(row) : null }, 201);
      }

      const assetMatch = pathname.match(/^\/api\/assets\/([a-zA-Z0-9_-]+)$/);
      if (assetMatch) {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const id = assetMatch[1];

        if (method === 'PUT') {
          const body = await readJsonBody(request);
          const fileName = cleanStr(body.fileName, 240);
          const driveUrl = cleanStr(body.googleDriveUrl, 1000);
          if (!fileName) return json({ error: 'Nama file wajib diisi.' }, 400);
          const urlCheck = isValidGoogleDriveUrl(driveUrl);
          if (!urlCheck.ok) {
            return json({ error: urlCheck.reason || 'URL Google Drive tidak valid.' }, 400);
          }
          const now = new Date().toISOString();
          const res = await db
            .prepare(
              `UPDATE assets SET project_id = ?, file_name = ?, file_type = ?, file_size_bytes = ?, google_drive_url = ?, notes = ?, updated_at = ?
               WHERE id = ? AND user_id = ?`
            )
            .bind(
              body.projectId ? cleanStr(body.projectId, 80) : null,
              fileName,
              cleanStr(body.fileType, 100, 'video/mp4'),
              nonNegInt(body.fileSizeBytes),
              driveUrl,
              cleanStr(body.notes, 2000),
              now,
              id,
              user.id
            )
            .run();
          if (!res.meta?.changes) return json({ error: 'Aset tidak ditemukan.' }, 404);
          const row = await db
            .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .first<Record<string, unknown>>();
          return json({ item: row ? mapAssetRow(row) : null });
        }

        if (method === 'DELETE') {
          await db
            .prepare('DELETE FROM assets WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .run();
          return json({ ok: true });
        }
      }

      // ===== ANALYTICS =====
      if (pathname === '/api/analytics' && method === 'GET') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const res = await db
          .prepare('SELECT * FROM analytics WHERE user_id = ? ORDER BY record_date DESC')
          .bind(user.id)
          .all<Record<string, unknown>>();
        return json({ items: (res.results || []).map(mapAnalyticsRow) });
      }

      if (pathname === '/api/analytics' && method === 'POST') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const body = await readJsonBody(request);
        const title = cleanStr(body.title, 200);
        if (!title) return json({ error: 'Judul konten wajib diisi.' }, 400);
        const id = generateId('anl');
        const now = new Date().toISOString();
        await db
          .prepare(
            `INSERT INTO analytics (id, user_id, project_id, title, business_type, platform, record_date, views, likes, comments, shares, clicks, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            id,
            user.id,
            body.draftId ? cleanStr(body.draftId, 80) : null,
            title,
            cleanStr(body.businessType, 100, 'Affiliate Marketing'),
            cleanStr(body.platform, 50, 'TikTok'),
            cleanStr(body.date, 20, now.slice(0, 10)),
            nonNegInt(body.views),
            nonNegInt(body.likes),
            nonNegInt(body.comments),
            nonNegInt(body.shares),
            nonNegInt(body.clicks),
            cleanStr(body.notes, 1000),
            now,
            now
          )
          .run();
        const row = await db
          .prepare('SELECT * FROM analytics WHERE id = ? AND user_id = ?')
          .bind(id, user.id)
          .first<Record<string, unknown>>();
        return json({ item: row ? mapAnalyticsRow(row) : null }, 201);
      }

      const analyticsMatch = pathname.match(/^\/api\/analytics\/([a-zA-Z0-9_-]+)$/);
      if (analyticsMatch && method === 'DELETE') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        await db
          .prepare('DELETE FROM analytics WHERE id = ? AND user_id = ?')
          .bind(analyticsMatch[1], user.id)
          .run();
        return json({ ok: true });
      }

      // ===== CHAT HISTORY =====
      if (pathname === '/api/chat-history' && method === 'GET') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const res = await db
          .prepare(
            'SELECT id, role, content, structured_json, created_at FROM chat_history WHERE user_id = ? ORDER BY created_at ASC LIMIT 200'
          )
          .bind(user.id)
          .all<{
            id: string;
            role: 'user' | 'assistant';
            content: string;
            structured_json: string;
            created_at: string;
          }>();
        const items = (res.results || []).map((r) => ({
          id: r.id,
          role: r.role,
          text: r.content,
          ...safeJsonParse<Record<string, unknown>>(r.structured_json, {}),
          createdAt: r.created_at,
        }));
        return json({ items });
      }

      if (pathname === '/api/chat-history' && method === 'DELETE') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        await db.prepare('DELETE FROM chat_history WHERE user_id = ?').bind(user.id).run();
        return json({ ok: true });
      }

      // ===== GEMINI AI ROUTES (terautentikasi & otomatis simpan riwayat ke D1) =====
      if (pathname.startsWith('/api/ai/') && method === 'POST') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const body = await readJsonBody(request);

        if (pathname === '/api/ai/manager') {
          const message = cleanStr(body.message, 3000);
          if (!message) return json({ error: 'Pesan tidak boleh kosong.' }, 400);

          const histRows = await db
            .prepare(
              'SELECT role, content FROM chat_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 10'
            )
            .bind(user.id)
            .all<{ role: 'user' | 'assistant'; content: string }>();
          const history: ManagerHistoryItem[] = (histRows.results || [])
            .reverse()
            .map((r) => ({ role: r.role, text: r.content }));

          const result = await runAiManagerTurnWorker(env, {
            history,
            message,
            contextSummary: cleanStr(body.contextSummary, 1500),
          });

          const now = new Date().toISOString();
          const assistantNow = new Date(Date.now() + 1).toISOString();
          await db.batch([
            db
              .prepare(
                'INSERT INTO chat_history (id, user_id, role, content, structured_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
              )
              .bind(generateId('msg'), user.id, 'user', message, '{}', now),
            db
              .prepare(
                'INSERT INTO chat_history (id, user_id, role, content, structured_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
              )
              .bind(
                generateId('msg'),
                user.id,
                'assistant',
                result.reply,
                JSON.stringify({
                  clarifyingQuestions: result.clarifyingQuestions,
                  actionPlan: result.actionPlan,
                  suggestedModules: result.suggestedModules,
                  factVsIdeaNote: result.factVsIdeaNote,
                }),
                assistantNow
              ),
          ]);
          return json(result);
        }

        if (pathname === '/api/ai/research') {
          const result = await generateStructuredJsonWorker(env, {
            prompt: `${formatContextBlock(body)}\n\nBuatkan lembar riset sudut pandang konten dan audiens. Jangan mengarang statistik/volume pencarian. Pisahkan fakta umum yang perlu diverifikasi manual dari hipotesis ide kreatif.`,
            systemInstruction: `${HONEST_SYSTEM_BASE} Beri penanda verifikasi manual pada fakta umum.`,
            thinkingLevel: 'low',
            schema: {
              type: 'object',
              properties: {
                summary: { type: 'string' },
                audienceInsights: { type: 'array', items: { type: 'string' } },
                verifiedPatternsToCheck: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      point: { type: 'string' },
                      howToVerify: { type: 'string' },
                    },
                    required: ['point', 'howToVerify'],
                  },
                },
                creativeHypotheses: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      angle: { type: 'string' },
                      whyWorthTesting: { type: 'string' },
                      contentFormat: { type: 'string' },
                    },
                    required: ['angle', 'whyWorthTesting', 'contentFormat'],
                  },
                },
                manualCheckChecklist: { type: 'array', items: { type: 'string' } },
                honestyDisclaimer: { type: 'string' },
              },
              required: [
                'summary',
                'audienceInsights',
                'verifiedPatternsToCheck',
                'creativeHypotheses',
                'manualCheckChecklist',
                'honestyDisclaimer',
              ],
            },
          });
          return json(result);
        }

        if (pathname === '/api/ai/generate-ideas') {
          const count = Math.min(Math.max(Number(body.count) || 4, 2), 6);
          const result = await generateStructuredJsonWorker<{
            ideas: Array<{
              title: string;
              angle: string;
              hook3s: string;
              coreValue: string;
              cta: string;
              visualApproachFaceless: string;
              platformAdaptations: {
                tiktok: string;
                instagram: string;
                youtube: string;
                facebook: string;
              };
            }>;
            antiRepetitionNote: string;
          }>(env, {
            prompt: `${formatContextBlock(body)}\nJumlah ide: ${count} ide orisinal.\nSertakan adaptasi nyata 4 platform (TikTok, Instagram, YouTube, Facebook) dengan perbedaan durasi, hook, dan struktur.`,
            systemInstruction: HONEST_SYSTEM_BASE,
            thinkingLevel: 'low',
            schema: {
              type: 'object',
              properties: {
                ideas: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      angle: { type: 'string' },
                      hook3s: { type: 'string' },
                      coreValue: { type: 'string' },
                      cta: { type: 'string' },
                      visualApproachFaceless: { type: 'string' },
                      platformAdaptations: {
                        type: 'object',
                        properties: {
                          tiktok: { type: 'string' },
                          instagram: { type: 'string' },
                          youtube: { type: 'string' },
                          facebook: { type: 'string' },
                        },
                        required: ['tiktok', 'instagram', 'youtube', 'facebook'],
                      },
                    },
                    required: [
                      'title',
                      'angle',
                      'hook3s',
                      'coreValue',
                      'cta',
                      'visualApproachFaceless',
                      'platformAdaptations',
                    ],
                  },
                },
                antiRepetitionNote: { type: 'string' },
              },
              required: ['ideas', 'antiRepetitionNote'],
            },
          });

          // Simpan permanen ke tabel ideas di D1
          const now = new Date().toISOString();
          const stmts = (result.ideas || []).map((idea) =>
            db
              .prepare(
                `INSERT INTO ideas (id, user_id, title, business_type, platform, angle, hook_3s, core_value, cta, visual_approach, platform_adaptations_json, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .bind(
                generateId('ide'),
                user.id,
                cleanStr(idea.title, 200),
                cleanStr(body.businessType, 100, 'Affiliate Marketing'),
                cleanStr(body.platform, 50, 'TikTok'),
                cleanStr(idea.angle, 500),
                cleanStr(idea.hook3s, 1000),
                cleanStr(idea.coreValue, 2000),
                cleanStr(idea.cta, 600),
                cleanStr(idea.visualApproachFaceless, 1500),
                JSON.stringify(idea.platformAdaptations ?? {}),
                now,
                now
              )
          );
          if (stmts.length > 0) await db.batch(stmts);
          return json(result);
        }

        if (pathname === '/api/ai/generate-script') {
          const includeAdaptation = Boolean(body.includeAdaptation);
          const result = await generateStructuredJsonWorker<{
            title: string;
            estimatedDuration: string;
            hookOptions: string[];
            fullScript: string;
            storytellingNotes: string;
            cta: string;
            storyboard: unknown[];
            platformAdaptations: unknown[];
          }>(env, {
            prompt: `${formatContextBlock(body)}\nTuliskan naskah produksi faceless lengkap (3 hook 3 detik, naskah lengkap, CTA, storyboard per adegan${includeAdaptation ? ', serta adaptasi berbeda untuk TikTok, Instagram, YouTube, dan Facebook' : ''}).`,
            systemInstruction: HONEST_SYSTEM_BASE,
            thinkingLevel: 'low',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                estimatedDuration: { type: 'string' },
                hookOptions: { type: 'array', items: { type: 'string' } },
                fullScript: { type: 'string' },
                storytellingNotes: { type: 'string' },
                cta: { type: 'string' },
                storyboard: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      sceneNumber: { type: 'integer' },
                      duration: { type: 'string' },
                      visual: { type: 'string' },
                      onScreenText: { type: 'string' },
                      voiceOver: { type: 'string' },
                      audioNote: { type: 'string' },
                    },
                    required: ['sceneNumber', 'duration', 'visual', 'onScreenText', 'voiceOver', 'audioNote'],
                  },
                },
                platformAdaptations: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      platform: { type: 'string' },
                      formatAndDuration: { type: 'string' },
                      hook: { type: 'string' },
                      structure: { type: 'string' },
                      styleAndTone: { type: 'string' },
                      cta: { type: 'string' },
                    },
                    required: ['platform', 'formatAndDuration', 'hook', 'structure', 'styleAndTone', 'cta'],
                  },
                },
              },
              required: [
                'title',
                'estimatedDuration',
                'hookOptions',
                'fullScript',
                'storytellingNotes',
                'cta',
                'storyboard',
                'platformAdaptations',
              ],
            },
          });

          const now = new Date().toISOString();
          await db
            .prepare(
              `INSERT INTO scripts (id, user_id, title, business_type, platform, language, estimated_duration, hook_options_json, selected_hook, full_script, storytelling_notes, cta, storyboard_json, platform_adaptations_json, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              generateId('scr'),
              user.id,
              cleanStr(result.title, 200),
              cleanStr(body.businessType, 100, 'Affiliate Marketing'),
              cleanStr(body.platform, 50, 'TikTok'),
              cleanStr(body.language, 60, 'Bahasa Indonesia'),
              cleanStr(result.estimatedDuration, 60),
              JSON.stringify(result.hookOptions || []),
              cleanStr(result.hookOptions?.[0], 1000),
              cleanStr(result.fullScript, 25000),
              cleanStr(result.storytellingNotes, 5000),
              cleanStr(result.cta, 1000),
              JSON.stringify(result.storyboard || []),
              JSON.stringify(result.platformAdaptations || []),
              now,
              now
            )
            .run();

          return json(result);
        }

        if (pathname === '/api/ai/adapt-platforms') {
          const sourceText = cleanStr(body.sourceText, 4000);
          if (!sourceText) return json({ error: 'Isi ide/naskah sumber terlebih dahulu.' }, 400);
          const result = await generateStructuredJsonWorker(env, {
            prompt: `${formatContextBlock(body)}\nSumber:\n${sourceText}\nAdaptasikan untuk TikTok, Instagram, YouTube, dan Facebook (beda durasi, hook, struktur, dan gaya).`,
            systemInstruction: HONEST_SYSTEM_BASE,
            thinkingLevel: 'low',
            schema: {
              type: 'object',
              properties: {
                adaptations: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      platform: { type: 'string' },
                      formatAndDuration: { type: 'string' },
                      hook: { type: 'string' },
                      structure: { type: 'string' },
                      styleAndTone: { type: 'string' },
                      cta: { type: 'string' },
                    },
                    required: ['platform', 'formatAndDuration', 'hook', 'structure', 'styleAndTone', 'cta'],
                  },
                },
              },
              required: ['adaptations'],
            },
          });
          return json(result);
        }

        if (pathname === '/api/ai/generate-image-prompt') {
          const count = Math.min(Math.max(Number(body.count) || 3, 1), 5);
          const result = await generateStructuredJsonWorker<{
            prompts: Array<{
              sceneLabel: string;
              summaryId: string;
              englishPrompt: string;
              negativePrompt: string;
              lightingAndCamera: string;
              recommendedRatio: string;
            }>;
            usageNote: string;
          }>(env, {
            prompt: `${formatContextBlock(body)}\nRasio: ${cleanStr(body.aspectRatio, 20, '9:16')}\nMood: ${cleanStr(body.visualMood, 200)}\nJumlah: ${count}\nBuat prompt gambar faceless terperinci dalam Bahasa Inggris dengan ringkasan Bahasa Indonesia.`,
            systemInstruction: `${HONEST_SYSTEM_BASE} Output hanya berupa prompt teks, bukan file gambar jadi.`,
            thinkingLevel: 'low',
            schema: {
              type: 'object',
              properties: {
                prompts: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      sceneLabel: { type: 'string' },
                      summaryId: { type: 'string' },
                      englishPrompt: { type: 'string' },
                      negativePrompt: { type: 'string' },
                      lightingAndCamera: { type: 'string' },
                      recommendedRatio: { type: 'string' },
                    },
                    required: ['sceneLabel', 'summaryId', 'englishPrompt', 'negativePrompt', 'lightingAndCamera', 'recommendedRatio'],
                  },
                },
                usageNote: { type: 'string' },
              },
              required: ['prompts', 'usageNote'],
            },
          });

          const now = new Date().toISOString();
          const stmts = (result.prompts || []).map((p) =>
            db
              .prepare(
                `INSERT INTO prompts (id, user_id, category, title, business_type, platform, prompt_text, negative_prompt, metadata_json, created_at, updated_at)
                 VALUES (?, ?, 'image', ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .bind(
                generateId('prm'),
                user.id,
                cleanStr(p.sceneLabel, 200),
                cleanStr(body.businessType, 100, 'Affiliate Marketing'),
                cleanStr(body.platform, 50, 'TikTok'),
                cleanStr(p.englishPrompt, 10000),
                cleanStr(p.negativePrompt, 3000),
                JSON.stringify({ summaryId: p.summaryId, lightingAndCamera: p.lightingAndCamera, recommendedRatio: p.recommendedRatio }),
                now,
                now
              )
          );
          if (stmts.length > 0) await db.batch(stmts);
          return json(result);
        }

        if (pathname === '/api/ai/generate-video-prompt') {
          const sceneCount = Math.min(Math.max(Number(body.sceneCount) || 4, 2), 6);
          const result = await generateStructuredJsonWorker<{
            conceptTitle: string;
            scenes: Array<{
              sceneNumber: number;
              duration: string;
              descriptionId: string;
              videoPromptEn: string;
              cameraMovement: string;
              transitionNote: string;
            }>;
            consistencyTips: string;
          }>(env, {
            prompt: `${formatContextBlock(body)}\nRasio: ${cleanStr(body.aspectRatio, 20, '9:16')}\nGerak kamera: ${cleanStr(body.motionStyle, 200)}\nJumlah adegan: ${sceneCount}\nBuat prompt video per adegan dalam Bahasa Inggris dengan penjelasan Bahasa Indonesia.`,
            systemInstruction: `${HONEST_SYSTEM_BASE} Output hanya berupa prompt teks video, bukan file video jadi.`,
            thinkingLevel: 'low',
            schema: {
              type: 'object',
              properties: {
                conceptTitle: { type: 'string' },
                scenes: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      sceneNumber: { type: 'integer' },
                      duration: { type: 'string' },
                      descriptionId: { type: 'string' },
                      videoPromptEn: { type: 'string' },
                      cameraMovement: { type: 'string' },
                      transitionNote: { type: 'string' },
                    },
                    required: ['sceneNumber', 'duration', 'descriptionId', 'videoPromptEn', 'cameraMovement', 'transitionNote'],
                  },
                },
                consistencyTips: { type: 'string' },
              },
              required: ['conceptTitle', 'scenes', 'consistencyTips'],
            },
          });

          const now = new Date().toISOString();
          await db
            .prepare(
              `INSERT INTO prompts (id, user_id, category, title, business_type, platform, prompt_text, negative_prompt, metadata_json, created_at, updated_at)
               VALUES (?, ?, 'video', ?, ?, ?, ?, '', ?, ?, ?)`
            )
            .bind(
              generateId('prm'),
              user.id,
              cleanStr(result.conceptTitle, 200),
              cleanStr(body.businessType, 100, 'Affiliate Marketing'),
              cleanStr(body.platform, 50, 'TikTok'),
              JSON.stringify(result.scenes || []),
              JSON.stringify({ consistencyTips: result.consistencyTips }),
              now,
              now
            )
            .run();
          return json(result);
        }

        if (pathname === '/api/ai/generate-audio-prompt') {
          const result = await generateStructuredJsonWorker<{
            trackTitleSuggestion: string;
            audioPromptEn: string;
            soundLayers: unknown[];
            loopAndStructurePlan: string;
            copyrightSafetyChecklist: string[];
            mixingNotes: string;
          }>(env, {
            prompt: `${formatContextBlock(body)}\nKategori: ${cleanStr(body.audioCategory, 120)}\nMood: ${cleanStr(body.mood, 200)}\nTarget BPM: ${cleanStr(body.targetBpm, 60)}\nBuat konsep & prompt audio/ASMR/instrumental orisinal bebas hak cipta.`,
            systemInstruction: `${HONEST_SYSTEM_BASE} Output hanya berupa konsep & prompt audio, bukan file audio jadi.`,
            thinkingLevel: 'low',
            schema: {
              type: 'object',
              properties: {
                trackTitleSuggestion: { type: 'string' },
                audioPromptEn: { type: 'string' },
                soundLayers: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      layer: { type: 'string' },
                      role: { type: 'string' },
                      levelTip: { type: 'string' },
                    },
                    required: ['layer', 'role', 'levelTip'],
                  },
                },
                loopAndStructurePlan: { type: 'string' },
                copyrightSafetyChecklist: { type: 'array', items: { type: 'string' } },
                mixingNotes: { type: 'string' },
              },
              required: [
                'trackTitleSuggestion',
                'audioPromptEn',
                'soundLayers',
                'loopAndStructurePlan',
                'copyrightSafetyChecklist',
                'mixingNotes',
              ],
            },
          });

          const now = new Date().toISOString();
          await db
            .prepare(
              `INSERT INTO prompts (id, user_id, category, title, business_type, platform, prompt_text, negative_prompt, metadata_json, created_at, updated_at)
               VALUES (?, ?, 'audio', ?, ?, ?, ?, '', ?, ?, ?)`
            )
            .bind(
              generateId('prm'),
              user.id,
              cleanStr(result.trackTitleSuggestion, 200),
              cleanStr(body.businessType, 100, 'YouTube ASMR & Musik USA'),
              cleanStr(body.platform, 50, 'YouTube'),
              cleanStr(result.audioPromptEn, 10000),
              JSON.stringify({
                soundLayers: result.soundLayers,
                loopAndStructurePlan: result.loopAndStructurePlan,
                mixingNotes: result.mixingNotes,
                copyrightSafetyChecklist: result.copyrightSafetyChecklist,
              }),
              now,
              now
            )
            .run();
          return json(result);
        }

        if (pathname === '/api/ai/generate-seo') {
          const result = await generateStructuredJsonWorker<{
            titles: string[];
            description: string;
            hashtags: string[];
            primaryKeywords: string[];
            longTailKeywords: string[];
            thumbnailConcepts: unknown[];
            seoHonestyNote: string;
          }>(env, {
            prompt: `${formatContextBlock(body)}\nRingkasan: ${cleanStr(body.contentSummary, 2000)}\nBuat 5 variasi judul, deskripsi, hashtag, keyword, dan 2 konsep thumbnail.`,
            systemInstruction: HONEST_SYSTEM_BASE,
            thinkingLevel: 'low',
            schema: {
              type: 'object',
              properties: {
                titles: { type: 'array', items: { type: 'string' } },
                description: { type: 'string' },
                hashtags: { type: 'array', items: { type: 'string' } },
                primaryKeywords: { type: 'array', items: { type: 'string' } },
                longTailKeywords: { type: 'array', items: { type: 'string' } },
                thumbnailConcepts: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      visualDescription: { type: 'string' },
                      overlayText: { type: 'string' },
                      focalNote: { type: 'string' },
                    },
                    required: ['visualDescription', 'overlayText', 'focalNote'],
                  },
                },
                seoHonestyNote: { type: 'string' },
              },
              required: [
                'titles',
                'description',
                'hashtags',
                'primaryKeywords',
                'longTailKeywords',
                'thumbnailConcepts',
                'seoHonestyNote',
              ],
            },
          });

          const now = new Date().toISOString();
          await db
            .prepare(
              `INSERT INTO prompts (id, user_id, category, title, business_type, platform, prompt_text, negative_prompt, metadata_json, created_at, updated_at)
               VALUES (?, ?, 'seo', ?, ?, ?, ?, '', ?, ?, ?)`
            )
            .bind(
              generateId('prm'),
              user.id,
              cleanStr(result.titles?.[0] || 'Metadata SEO', 200),
              cleanStr(body.businessType, 100, 'Affiliate Marketing'),
              cleanStr(body.platform, 50, 'YouTube'),
              cleanStr(result.description, 10000),
              JSON.stringify(result),
              now,
              now
            )
            .run();
          return json(result);
        }

        if (pathname === '/api/ai/analyze-metrics') {
          const entries = Array.isArray(body.entries) ? body.entries.slice(0, 100) : [];
          if (entries.length === 0) {
            return json({ error: 'Masukkan minimal 1 data performa manual terlebih dahulu.' }, 400);
          }
          const sanitized = entries.map((item) => {
            const e = (item ?? {}) as Record<string, unknown>;
            return {
              title: cleanStr(e.title, 160, 'Tanpa judul'),
              platform: cleanStr(e.platform, 40, 'TikTok'),
              businessType: cleanStr(e.businessType, 60, 'Affiliate Marketing'),
              date: cleanStr(e.date, 30, ''),
              views: nonNegInt(e.views),
              likes: nonNegInt(e.likes),
              comments: nonNegInt(e.comments),
              shares: nonNegInt(e.shares),
              clicks: nonNegInt(e.clicks),
              notes: cleanStr(e.notes, 300, ''),
            };
          });

          const result = await generateStructuredJsonWorker(env, {
            prompt: `Data performa aktual pengguna:\n${JSON.stringify(sanitized, null, 2)}\nBuat ringkasan, observasi, dan saran hanya berdasarkan angka di atas.`,
            systemInstruction: HONEST_SYSTEM_BASE,
            thinkingLevel: 'low',
            schema: {
              type: 'object',
              properties: {
                summary: { type: 'string' },
                observations: { type: 'array', items: { type: 'string' } },
                recommendations: { type: 'array', items: { type: 'string' } },
                dataCaveat: { type: 'string' },
              },
              required: ['summary', 'observations', 'recommendations', 'dataCaveat'],
            },
          });
          return json(result);
        }

        if (pathname === '/api/ai/production-engine') {
          const topic = cleanStr(body.topic, 1500);
          if (!topic) {
            return json({ error: 'Topik atau ide konten wajib diisi terlebih dahulu.' }, 400);
          }

          const businessType = cleanStr(body.businessType, 100, 'Affiliate Marketing');
          const primaryPlatform = cleanStr(body.primaryPlatform ?? body.platform, 80, 'TikTok');
          const targetAudience = cleanStr(body.targetAudience, 300, 'Audiens dewasa yang relevan');
          const language = cleanStr(body.language, 60, 'Bahasa Indonesia');
          const duration = cleanStr(body.duration, 60, '30-45 detik');
          const visualStyle = cleanStr(body.visualStyle ?? body.contentStyle, 200, 'Visual estetis tanpa wajah');
          const contentGoal = cleanStr(body.contentGoal, 200, 'Konversi / klik tautan');
          const sceneCount = Math.min(8, Math.max(3, Math.floor(Number(body.sceneCount) || 5)));

          type GeneratedEngine = {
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
              scenes: Array<{
                sceneNumber: number;
                duration: string;
                narration: string;
                dialogue: string;
                subtitle: string;
                onScreenText: string;
                visualDirection: string;
              }>;
            };
            visualGenerator: {
              consistencyGuide: string;
              scenes: Array<{
                sceneNumber: number;
                sceneLabel: string;
                imagePromptEn: string;
                negativePrompt: string;
                videoPromptEn: string;
                cameraDescription: string;
                lighting: string;
                objectMotion: string;
                aspectRatio: string;
              }>;
            };
            audioGenerator: {
              musicPromptEn: string;
              asmrPromptEn: string;
              soundEffects: string[];
              voiceOverDirection: string;
              audioMoodRecommendation: string;
              copyrightNotes: string[];
            };
            platformAdapter: Array<{
              platform: 'TikTok' | 'Instagram Reels' | 'YouTube Shorts' | 'Facebook Reels';
              hook: string;
              structure: string;
              caption: string;
              cta: string;
              hashtags: string[];
              formatNote: string;
            }>;
            seo: {
              titles: string[];
              description: string;
              hashtags: string[];
              primaryKeywords: string[];
              longTailKeywords: string[];
              thumbnailConcepts: Array<{
                visualDescription: string;
                overlayText: string;
                focalNote: string;
              }>;
              seoHonestyNote: string;
            };
            honestyNotice: string;
          };

          const generated = await generateStructuredJsonWorker<GeneratedEngine>(env, {
            prompt: buildProductionEnginePrompt({
              businessType,
              topic,
              primaryPlatform,
              targetAudience,
              language,
              duration,
              visualStyle,
              contentGoal,
              sceneCount,
            }),
            systemInstruction: `${HONEST_SYSTEM_BASE}
Anda berperan sebagai AI Content Production Engine yang mengubah 1 ide menjadi 1 paket konten utuh siap produksi (status awal: Draft / menunggu persetujuan pemilik).
Setiap adaptasi platform (TikTok, Instagram Reels, YouTube Shorts, Facebook Reels) WAJIB berbeda secara substansial.`,
            thinkingLevel: 'medium',
            schema: PRODUCTION_ENGINE_SCHEMA,
          });

          const contentId = generateId('cnt');
          const now = new Date().toISOString();
          const requestedProjectId = body.projectId ? cleanStr(body.projectId, 80) : null;
          let projectId: string;
          let isExistingProject = false;

          if (requestedProjectId) {
            const existingProj = await db
              .prepare('SELECT id FROM projects WHERE id = ? AND user_id = ? LIMIT 1')
              .bind(requestedProjectId, user.id)
              .first<{ id: string }>();
            if (existingProj) {
              projectId = existingProj.id;
              isExistingProject = true;
            } else {
              projectId = generateId('prj');
            }
          } else {
            projectId = generateId('prj');
          }

          const fullPackage = {
            contentId,
            projectId,
            generatedAt: now,
            input: {
              businessType,
              topic,
              primaryPlatform,
              targetAudience,
              language,
              duration,
              visualStyle,
              contentGoal,
            },
            ...generated,
          };

          const imagePromptsText = [
            `Konsistensi Visual:\n${generated.visualGenerator.consistencyGuide}`,
            ...generated.visualGenerator.scenes.map(
              (s) =>
                `[Adegan ${s.sceneNumber} - ${s.sceneLabel}]\nRasio: ${s.aspectRatio}\nKamera: ${s.cameraDescription}\nPencahayaan: ${s.lighting}\nGerakan: ${s.objectMotion}\nPrompt Gambar (EN): ${s.imagePromptEn}\nNegative Prompt: ${s.negativePrompt}`
            ),
          ].join('\n\n');

          const videoPromptsText = [
            `Konsistensi Visual:\n${generated.visualGenerator.consistencyGuide}`,
            ...generated.visualGenerator.scenes.map(
              (s) =>
                `[Adegan ${s.sceneNumber} - ${s.sceneLabel}]\nKamera: ${s.cameraDescription}\nGerakan Objek: ${s.objectMotion}\nPrompt Image-to-Video (EN): ${s.videoPromptEn}`
            ),
          ].join('\n\n');

          const audioPromptsText = [
            `Suasana Audio:\n${generated.audioGenerator.audioMoodRecommendation}`,
            `Prompt Musik Orisinal (EN):\n${generated.audioGenerator.musicPromptEn}`,
            `Prompt ASMR (EN):\n${generated.audioGenerator.asmrPromptEn}`,
            `Sound Effects:\n${generated.audioGenerator.soundEffects.map((x) => `- ${x}`).join('\n')}`,
            `Voice-Over:\n${generated.audioGenerator.voiceOverDirection}`,
          ].join('\n\n');

          const mappedPlatform = primaryPlatform.toLowerCase().includes('instagram')
            ? 'Instagram'
            : primaryPlatform.toLowerCase().includes('youtube')
              ? 'YouTube'
              : primaryPlatform.toLowerCase().includes('facebook')
                ? 'Facebook'
                : 'TikTok';

          const storyboardPayload = generated.scriptWriter.scenes.map((s) => ({
            sceneNumber: s.sceneNumber,
            duration: s.duration,
            visual: s.visualDirection,
            onScreenText: s.onScreenText || s.subtitle,
            voiceOver: [s.narration, s.dialogue ? `Dialog: ${s.dialogue}` : ''].filter(Boolean).join('\n'),
            audioNote: generated.audioGenerator.audioMoodRecommendation,
          }));

          const adaptationsPayload = generated.platformAdapter.map((p) => ({
            platform: p.platform,
            formatAndDuration: p.formatNote,
            hook: p.hook,
            structure: p.structure,
            styleAndTone: p.caption,
            cta: `${p.cta} | ${p.hashtags.join(' ')}`,
          }));

          const seoPayload = {
            titles: generated.seo.titles,
            description: generated.seo.description,
            hashtags: generated.seo.hashtags,
            keywords: [...generated.seo.primaryKeywords, ...generated.seo.longTailKeywords],
            thumbnailConcept: generated.seo.thumbnailConcepts[0]
              ? `${generated.seo.thumbnailConcepts[0].visualDescription} | Teks: ${generated.seo.thumbnailConcepts[0].overlayText}`
              : '',
            contentId,
            productionPackage: fullPackage,
          };

          const title = cleanStr(generated.planner.title || topic, 200);
          const researchNotes = `${generated.planner.ideaSummary}\n\n${generated.planner.researchNotes}\n\n${generated.planner.factVsIdeaNote}`;

          const statements = [
            isExistingProject
              ? db
                  .prepare(
                    `UPDATE projects SET
                      title = ?, business_type = ?, platform = ?, status = 'Ide', niche = ?,
                      language = ?, target_audience = ?, duration = ?, content_style = ?,
                      content_goal = ?, hook = ?, script = ?, cta = ?, storyboard_json = ?,
                      platform_adaptations_json = ?, image_prompts = ?, video_prompts = ?,
                      audio_prompts = ?, seo_metadata_json = ?, research_notes = ?, notes = ?,
                      owner_approved = 0, updated_at = ?
                     WHERE id = ? AND user_id = ?`
                  )
                  .bind(
                    title,
                    businessType,
                    mappedPlatform,
                    cleanStr(topic, 200),
                    language,
                    cleanStr(generated.planner.targetAudienceRefined || targetAudience, 300),
                    cleanStr(generated.scriptWriter.totalDuration || duration, 60),
                    visualStyle,
                    contentGoal,
                    cleanStr(generated.planner.openingHook, 2000),
                    cleanStr(generated.scriptWriter.fullScript, 25000),
                    cleanStr(generated.planner.primaryCta, 1000),
                    JSON.stringify(storyboardPayload),
                    JSON.stringify(adaptationsPayload),
                    cleanStr(imagePromptsText, 25000),
                    cleanStr(videoPromptsText, 25000),
                    cleanStr(audioPromptsText, 25000),
                    JSON.stringify(seoPayload),
                    cleanStr(researchNotes, 15000),
                    cleanStr(`Content ID: ${contentId}\n${generated.honestyNotice}`, 5000),
                    now,
                    projectId,
                    user.id
                  )
              : db
                  .prepare(
                    `INSERT INTO projects (
                      id, user_id, title, business_type, platform, status, niche, language,
                      target_audience, duration, content_style, content_goal, hook, script, cta,
                      storyboard_json, platform_adaptations_json, image_prompts, video_prompts,
                      audio_prompts, seo_metadata_json, research_notes, notes, owner_approved,
                      created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, 'Ide', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
                  )
                  .bind(
                    projectId,
                    user.id,
                    title,
                    businessType,
                    mappedPlatform,
                    cleanStr(topic, 200),
                    language,
                    cleanStr(generated.planner.targetAudienceRefined || targetAudience, 300),
                    cleanStr(generated.scriptWriter.totalDuration || duration, 60),
                    visualStyle,
                    contentGoal,
                    cleanStr(generated.planner.openingHook, 2000),
                    cleanStr(generated.scriptWriter.fullScript, 25000),
                    cleanStr(generated.planner.primaryCta, 1000),
                    JSON.stringify(storyboardPayload),
                    JSON.stringify(adaptationsPayload),
                    cleanStr(imagePromptsText, 25000),
                    cleanStr(videoPromptsText, 25000),
                    cleanStr(audioPromptsText, 25000),
                    JSON.stringify(seoPayload),
                    cleanStr(researchNotes, 15000),
                    cleanStr(`Content ID: ${contentId}\n${generated.honestyNotice}`, 5000),
                    now,
                    now
                  ),
            db
              .prepare(
                `INSERT INTO ideas (id, user_id, project_id, title, business_type, platform, angle, hook_3s, core_value, cta, visual_approach, platform_adaptations_json, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .bind(
                generateId('ide'),
                user.id,
                projectId,
                title,
                businessType,
                mappedPlatform,
                cleanStr(generated.planner.contentAngle, 1000),
                cleanStr(generated.planner.openingHook, 1000),
                cleanStr(generated.planner.ideaSummary, 1500),
                cleanStr(generated.planner.primaryCta, 500),
                cleanStr(visualStyle, 500),
                JSON.stringify({ contentId, platforms: generated.platformAdapter }),
                now,
                now
              ),
            db
              .prepare(
                `INSERT INTO scripts (id, user_id, project_id, title, business_type, platform, language, estimated_duration, hook_options_json, selected_hook, full_script, storytelling_notes, cta, storyboard_json, platform_adaptations_json, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .bind(
                generateId('scr'),
                user.id,
                projectId,
                title,
                businessType,
                mappedPlatform,
                language,
                cleanStr(generated.scriptWriter.totalDuration || duration, 60),
                JSON.stringify(generated.planner.hookAlternatives),
                cleanStr(generated.planner.openingHook, 2000),
                cleanStr(generated.scriptWriter.fullScript, 25000),
                cleanStr(generated.scriptWriter.storytellingNotes, 3000),
                cleanStr(generated.planner.primaryCta, 1000),
                JSON.stringify(generated.scriptWriter.scenes),
                JSON.stringify(generated.platformAdapter),
                now,
                now
              ),
            db
              .prepare(
                `INSERT INTO prompts (id, user_id, project_id, category, title, business_type, platform, prompt_text, negative_prompt, metadata_json, created_at, updated_at)
                 VALUES (?, ?, ?, 'image', ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .bind(
                generateId('prm'),
                user.id,
                projectId,
                title,
                businessType,
                mappedPlatform,
                cleanStr(imagePromptsText, 12000),
                cleanStr(generated.visualGenerator.scenes[0]?.negativePrompt || '', 2000),
                JSON.stringify({ contentId, scenes: generated.visualGenerator.scenes, consistencyGuide: generated.visualGenerator.consistencyGuide }),
                now,
                now
              ),
            db
              .prepare(
                `INSERT INTO prompts (id, user_id, project_id, category, title, business_type, platform, prompt_text, negative_prompt, metadata_json, created_at, updated_at)
                 VALUES (?, ?, ?, 'video', ?, ?, ?, ?, '', ?, ?, ?)`
              )
              .bind(
                generateId('prm'),
                user.id,
                projectId,
                title,
                businessType,
                mappedPlatform,
                cleanStr(videoPromptsText, 12000),
                JSON.stringify({ contentId, scenes: generated.visualGenerator.scenes }),
                now,
                now
              ),
            db
              .prepare(
                `INSERT INTO prompts (id, user_id, project_id, category, title, business_type, platform, prompt_text, negative_prompt, metadata_json, created_at, updated_at)
                 VALUES (?, ?, ?, 'audio', ?, ?, ?, ?, '', ?, ?, ?)`
              )
              .bind(
                generateId('prm'),
                user.id,
                projectId,
                title,
                businessType,
                mappedPlatform,
                cleanStr(audioPromptsText, 12000),
                JSON.stringify({ contentId, ...generated.audioGenerator }),
                now,
                now
              ),
            db
              .prepare(
                `INSERT INTO prompts (id, user_id, project_id, category, title, business_type, platform, prompt_text, negative_prompt, metadata_json, created_at, updated_at)
                 VALUES (?, ?, ?, 'seo', ?, ?, ?, ?, '', ?, ?, ?)`
              )
              .bind(
                generateId('prm'),
                user.id,
                projectId,
                title,
                businessType,
                mappedPlatform,
                cleanStr(generated.seo.description, 10000),
                JSON.stringify({ contentId, ...generated.seo }),
                now,
                now
              ),
          ];

          await db.batch(statements);

          const savedProj = await db
            .prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?')
            .bind(projectId, user.id)
            .first<Record<string, unknown>>();

          return json({
            package: fullPackage,
            project: savedProj ? mapProjectRow(savedProj) : null,
          });
        }
      }

      // ===== AI MEDIA PRODUCTION STUDIO (Metadata di D1, TANPA blob base64 / R2) =====
      if (pathname === '/api/media/capabilities' && method === 'GET') {
        const db = requireDb(env);
        await requireUser(db, request);
        return json({
          runtime: 'cloudflare-workers',
          d1Connected: true,
          capabilities: buildMediaCapabilities(Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim())),
        });
      }

      if (pathname === '/api/media/library' && method === 'GET') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const projectIdFilter = cleanStr(url.searchParams.get('projectId') || '', 80);
        const mediaTypeFilter = cleanStr(url.searchParams.get('mediaType') || '', 20);
        const dateFilter = cleanStr(url.searchParams.get('date') || '', 20);

        const res = await db
          .prepare('SELECT * FROM assets WHERE user_id = ? ORDER BY created_at DESC LIMIT 300')
          .bind(user.id)
          .all<{
            id: string;
            user_id: string;
            project_id: string | null;
            file_name: string;
            file_type: string;
            file_size_bytes: number;
            google_drive_url: string;
            notes: string;
            created_at: string;
            updated_at: string;
          }>();

        const items = (res.results || [])
          .map(parseMediaJobFromAssetRow)
          .filter((item): item is MediaJobRecord => item !== null)
          .filter((item) => (!projectIdFilter ? true : item.projectId === projectIdFilter))
          .filter((item) => (!mediaTypeFilter ? true : item.mediaType === mediaTypeFilter))
          .filter((item) => (!dateFilter ? true : item.createdAt.slice(0, 10) === dateFilter));

        return json({ items });
      }

      if (pathname === '/api/media/jobs' && method === 'POST') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const body = await readJsonBody(request);
        const mediaTypeRaw = cleanStr(body.mediaType, 20, 'image');
        const mediaType: MediaType = ['image', 'video', 'voice', 'music'].includes(mediaTypeRaw)
          ? (mediaTypeRaw as MediaType)
          : 'image';
        const externalUrl = cleanStr(body.externalUrl, MEDIA_LIMITS.maxExternalUrlChars);
        const urlCheck = isValidHttpsExternalUrl(externalUrl);
        if (!urlCheck.ok) {
          return json({ error: urlCheck.reason || 'URL eksternal tidak valid.' }, 400);
        }

        const prompt = cleanStr(body.prompt, MEDIA_LIMITS.maxTtsChars);
        if (!prompt) return json({ error: 'Prompt atau naskah wajib diisi.' }, 400);

        const id = generateId('med');
        const now = new Date().toISOString();
        const fileName = cleanStr(body.fileName, 200, `${mediaType}-${id}`);
        const fileType = cleanStr(body.fileType, 80, mediaType === 'image' ? 'image/png' : mediaType === 'video' ? 'video/mp4' : 'audio/wav');
        const meta: MediaJobMetadata = {
          kind: 'media-job',
          mediaType,
          provider: cleanStr(body.provider, 120, 'Eksternal / Manual'),
          model: cleanStr(body.model, 120, '-'),
          prompt,
          status: body.isDemo ? 'demo' : 'completed',
          isDemo: Boolean(body.isDemo),
          externalUrl,
          aspectRatio: cleanStr(body.aspectRatio, 20) || undefined,
          duration: cleanStr(body.duration, 20) || undefined,
          resolution: cleanStr(body.resolution, 20) || undefined,
          style: cleanStr(body.style, 150) || undefined,
          voice: cleanStr(body.voice, 60) || undefined,
          language: cleanStr(body.language, 20) || undefined,
          costNote: cleanStr(body.costNote, 300) || undefined,
          textOutput: cleanStr(body.textOutput, 6000) || undefined,
        };

        await db
          .prepare(
            `INSERT INTO assets (id, user_id, project_id, file_name, file_type, file_size_bytes, google_drive_url, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            id,
            user.id,
            body.projectId ? cleanStr(body.projectId, 80) : null,
            fileName,
            fileType,
            nonNegInt(body.fileSizeBytes),
            externalUrl,
            serializeMediaJobNotes(meta),
            now,
            now
          )
          .run();

        const row = await db
          .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
          .bind(id, user.id)
          .first<{
            id: string;
            user_id: string;
            project_id: string | null;
            file_name: string;
            file_type: string;
            file_size_bytes: number;
            google_drive_url: string;
            notes: string;
            created_at: string;
            updated_at: string;
          }>();
        return json({ item: row ? parseMediaJobFromAssetRow(row) : null }, 201);
      }

      const mediaJobMatch = pathname.match(/^\/api\/media\/jobs\/([a-zA-Z0-9_-]+)$/);
      if (mediaJobMatch) {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const id = mediaJobMatch[1];

        if (method === 'PUT') {
          const existingRow = await db
            .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ? LIMIT 1')
            .bind(id, user.id)
            .first<{
              id: string;
              user_id: string;
              project_id: string | null;
              file_name: string;
              file_type: string;
              file_size_bytes: number;
              google_drive_url: string;
              notes: string;
              created_at: string;
              updated_at: string;
            }>();
          if (!existingRow) return json({ error: 'Item media tidak ditemukan.' }, 404);
          const existingMeta = safeJsonParse<Partial<MediaJobMetadata>>(existingRow.notes, {});
          if (existingMeta.kind !== 'media-job') {
            return json({ error: 'Record bukan item Media Studio.' }, 400);
          }

          const body = await readJsonBody(request);
          const externalUrl =
            typeof body.externalUrl === 'string'
              ? cleanStr(body.externalUrl, MEDIA_LIMITS.maxExternalUrlChars)
              : existingRow.google_drive_url;
          const urlCheck = isValidHttpsExternalUrl(externalUrl);
          if (!urlCheck.ok) {
            return json({ error: urlCheck.reason || 'URL eksternal tidak valid.' }, 400);
          }

          const fileName =
            typeof body.fileName === 'string' && body.fileName.trim()
              ? cleanStr(body.fileName, 200)
              : existingRow.file_name;
          const projectId =
            body.projectId === null
              ? null
              : typeof body.projectId === 'string'
                ? cleanStr(body.projectId, 80) || null
                : existingRow.project_id;
          const mergedMeta: MediaJobMetadata = {
            ...(existingMeta as MediaJobMetadata),
            kind: 'media-job',
            externalUrl,
            // Jangan izinkan klien mengubah label isDemo dari true ke false
            isDemo: Boolean(existingMeta.isDemo),
          };
          const now = new Date().toISOString();

          await db
            .prepare(
              `UPDATE assets SET project_id = ?, file_name = ?, google_drive_url = ?, notes = ?, updated_at = ?
               WHERE id = ? AND user_id = ?`
            )
            .bind(projectId, fileName, externalUrl, serializeMediaJobNotes(mergedMeta), now, id, user.id)
            .run();

          const updated = await db
            .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .first<{
              id: string;
              user_id: string;
              project_id: string | null;
              file_name: string;
              file_type: string;
              file_size_bytes: number;
              google_drive_url: string;
              notes: string;
              created_at: string;
              updated_at: string;
            }>();
          return json({ item: updated ? parseMediaJobFromAssetRow(updated) : null });
        }

        if (method === 'DELETE') {
          await db.prepare('DELETE FROM assets WHERE id = ? AND user_id = ?').bind(id, user.id).run();
          return json({ ok: true });
        }
      }

      if (pathname === '/api/media/image' && method === 'POST') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const body = await readJsonBody(request);
        const prompt = cleanStr(body.prompt, MEDIA_LIMITS.maxPromptChars);
        if (!prompt) return json({ error: 'Prompt gambar wajib diisi.' }, 400);

        const aspectRatio = cleanStr(body.aspectRatio, 10, '1:1');
        const style = cleanStr(body.style, 150, 'Fotorealistis produk studio');
        const modelRequested = cleanStr(body.model, 80, 'gemini-3.1-flash-lite-image');
        const imageSize = cleanStr(body.imageSize, 10, '1K');
        const projectId = body.projectId ? cleanStr(body.projectId, 80) : null;
        const demoMode = Boolean(body.demoMode);
        const confirmPaid = body.confirmPaid === true;

        if (!demoMode && !confirmPaid) {
          return json(
            {
              error:
                'Konfirmasi estimasi biaya wajib disetujui sebelum menjalankan model gambar berbayar. Atau aktifkan Mode Demo.',
            },
            400
          );
        }

        const id = generateId('med');
        const now = new Date().toISOString();

        if (demoMode) {
          const meta: MediaJobMetadata = {
            kind: 'media-job',
            mediaType: 'image',
            provider: 'Mode Demo (Tanpa API Berbayar)',
            model: modelRequested,
            prompt,
            status: 'demo',
            isDemo: true,
            aspectRatio,
            style,
            resolution: modelRequested === 'gemini-nano-banana-3' ? imageSize : undefined,
            costNote: buildDemoMediaNote('image'),
          };
          await db
            .prepare(
              `INSERT INTO assets (id, user_id, project_id, file_name, file_type, file_size_bytes, google_drive_url, notes, created_at, updated_at)
               VALUES (?, ?, ?, ?, 'image/demo', 0, '', ?, ?, ?)`
            )
            .bind(id, user.id, projectId, `demo-image-${id}`, serializeMediaJobNotes(meta), now, now)
            .run();
          const row = await db
            .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .first<{
              id: string;
              user_id: string;
              project_id: string | null;
              file_name: string;
              file_type: string;
              file_size_bytes: number;
              google_drive_url: string;
              notes: string;
              created_at: string;
              updated_at: string;
            }>();
          return json({
            job: row ? parseMediaJobFromAssetRow(row) : null,
            previewDataUrl: null,
            message: buildDemoMediaNote('image'),
          });
        }

        const result = await generateImageAdapter(env.GEMINI_API_KEY, {
          prompt,
          aspectRatio,
          style,
          model: modelRequested,
          imageSize,
        });

        const ext = result.mimeType.includes('jpeg') ? 'jpg' : result.mimeType.includes('webp') ? 'webp' : 'png';
        const meta: MediaJobMetadata = {
          kind: 'media-job',
          mediaType: 'image',
          provider: 'Google Gemini API',
          model: result.model,
          prompt,
          status: 'completed',
          isDemo: false,
          aspectRatio,
          style,
          resolution: result.model === 'gemini-nano-banana-3' ? imageSize : undefined,
          costNote: 'Dijalankan dengan persetujuan biaya pengguna. File biner tidak disimpan di D1.',
        };
        await db
          .prepare(
            `INSERT INTO assets (id, user_id, project_id, file_name, file_type, file_size_bytes, google_drive_url, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?)`
          )
          .bind(
            id,
            user.id,
            projectId,
            `image-${id}.${ext}`,
            result.mimeType,
            result.sizeBytes,
            serializeMediaJobNotes(meta),
            now,
            now
          )
          .run();
        const row = await db
          .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
          .bind(id, user.id)
          .first<{
            id: string;
            user_id: string;
            project_id: string | null;
            file_name: string;
            file_type: string;
            file_size_bytes: number;
            google_drive_url: string;
            notes: string;
            created_at: string;
            updated_at: string;
          }>();
        return json({
          job: row ? parseMediaJobFromAssetRow(row) : null,
          previewDataUrl: `data:${result.mimeType};base64,${result.base64Data}`,
        });
      }

      if (pathname === '/api/media/video' && method === 'POST') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const body = await readJsonBody(request, 6_500_000);
        const prompt = cleanStr(body.prompt, MEDIA_LIMITS.maxPromptChars);
        if (!prompt) return json({ error: 'Prompt video wajib diisi.' }, 400);

        const videoMode: 'text-to-video' | 'image-to-video' =
          body.videoMode === 'image-to-video' ? 'image-to-video' : 'text-to-video';
        const aspectRatio = cleanStr(body.aspectRatio, 10, '16:9');
        const duration = cleanStr(body.duration, 10, '5s');
        const resolution = cleanStr(body.resolution, 10, '720p');
        const projectId = body.projectId ? cleanStr(body.projectId, 80) : null;
        const demoMode = Boolean(body.demoMode);
        const confirmPaid = body.confirmPaid === true;

        if (!demoMode && !confirmPaid) {
          return json(
            {
              error:
                'Konfirmasi estimasi biaya wajib disetujui sebelum menjalankan model video (Veo / Omni Flash). Atau aktifkan Mode Demo.',
            },
            400
          );
        }

        const id = generateId('med');
        const now = new Date().toISOString();

        if (demoMode) {
          const meta: MediaJobMetadata = {
            kind: 'media-job',
            mediaType: 'video',
            provider: 'Mode Demo (Tanpa API Berbayar)',
            model: 'gemini-omni-1.2-flash',
            prompt,
            status: 'demo',
            isDemo: true,
            aspectRatio,
            duration,
            resolution,
            videoMode,
            costNote: buildDemoMediaNote('video'),
          };
          await db
            .prepare(
              `INSERT INTO assets (id, user_id, project_id, file_name, file_type, file_size_bytes, google_drive_url, notes, created_at, updated_at)
               VALUES (?, ?, ?, ?, 'video/demo', 0, '', ?, ?, ?)`
            )
            .bind(id, user.id, projectId, `demo-video-${id}`, serializeMediaJobNotes(meta), now, now)
            .run();
          const row = await db
            .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .first<{
              id: string;
              user_id: string;
              project_id: string | null;
              file_name: string;
              file_type: string;
              file_size_bytes: number;
              google_drive_url: string;
              notes: string;
              created_at: string;
              updated_at: string;
            }>();
          return json({
            job: row ? parseMediaJobFromAssetRow(row) : null,
            previewDataUrl: null,
            message: buildDemoMediaNote('video'),
          });
        }

        const result = await startVideoJobAdapter(env.GEMINI_API_KEY, {
          prompt,
          aspectRatio,
          duration,
          resolution,
          videoMode,
          imageBase64: typeof body.imageBase64 === 'string' ? body.imageBase64 : undefined,
          imageMimeType: typeof body.imageMimeType === 'string' ? body.imageMimeType : undefined,
        });

        const meta: MediaJobMetadata = {
          kind: 'media-job',
          mediaType: 'video',
          provider: 'Google Gemini API',
          model: result.model,
          prompt,
          status: result.status,
          isDemo: false,
          interactionId: result.interactionId,
          aspectRatio,
          duration,
          resolution,
          videoMode,
          costNote: 'Pekerjaan video asynchronous dijalankan dengan persetujuan biaya pengguna.',
        };
        await db
          .prepare(
            `INSERT INTO assets (id, user_id, project_id, file_name, file_type, file_size_bytes, google_drive_url, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?)`
          )
          .bind(
            id,
            user.id,
            projectId,
            `video-${id}.mp4`,
            result.mimeType || 'video/mp4',
            result.sizeBytes || 0,
            serializeMediaJobNotes(meta),
            now,
            now
          )
          .run();
        const row = await db
          .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
          .bind(id, user.id)
          .first<{
            id: string;
            user_id: string;
            project_id: string | null;
            file_name: string;
            file_type: string;
            file_size_bytes: number;
            google_drive_url: string;
            notes: string;
            created_at: string;
            updated_at: string;
          }>();
        return json({
          job: row ? parseMediaJobFromAssetRow(row) : null,
          previewDataUrl: result.base64Data
            ? `data:${result.mimeType || 'video/mp4'};base64,${result.base64Data}`
            : null,
        });
      }

      const videoStatusMatch = pathname.match(/^\/api\/media\/video\/([a-zA-Z0-9_-]+)\/status$/);
      if (videoStatusMatch && method === 'GET') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const jobId = videoStatusMatch[1];

        const row = await db
          .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ? LIMIT 1')
          .bind(jobId, user.id)
          .first<{
            id: string;
            user_id: string;
            project_id: string | null;
            file_name: string;
            file_type: string;
            file_size_bytes: number;
            google_drive_url: string;
            notes: string;
            created_at: string;
            updated_at: string;
          }>();
        if (!row) return json({ error: 'Pekerjaan video tidak ditemukan.' }, 404);
        const job = parseMediaJobFromAssetRow(row);
        if (!job || job.mediaType !== 'video') {
          return json({ error: 'Record bukan pekerjaan video.' }, 400);
        }
        if (job.isDemo) {
          return json({ job, hasVideo: false });
        }
        if (!job.interactionId) {
          return json({ error: 'ID proses video tidak tersedia pada metadata.' }, 400);
        }

        const poll = await pollVideoJobAdapter(env.GEMINI_API_KEY, job.interactionId);
        const existingMeta = safeJsonParse<MediaJobMetadata>(row.notes, {
          kind: 'media-job',
          mediaType: 'video',
          provider: job.provider,
          model: job.model,
          prompt: job.prompt,
          status: job.status,
          isDemo: false,
        });
        const updatedMeta: MediaJobMetadata = {
          ...existingMeta,
          status: poll.status,
          errorMessage: poll.errorMessage,
        };
        const now = new Date().toISOString();
        const nextSize = poll.sizeBytes > 0 ? poll.sizeBytes : row.file_size_bytes;

        await db
          .prepare(
            'UPDATE assets SET file_size_bytes = ?, notes = ?, updated_at = ? WHERE id = ? AND user_id = ?'
          )
          .bind(nextSize, serializeMediaJobNotes(updatedMeta), now, jobId, user.id)
          .run();

        const refreshed = await db
          .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
          .bind(jobId, user.id)
          .first<{
            id: string;
            user_id: string;
            project_id: string | null;
            file_name: string;
            file_type: string;
            file_size_bytes: number;
            google_drive_url: string;
            notes: string;
            created_at: string;
            updated_at: string;
          }>();
        return json({
          job: refreshed ? parseMediaJobFromAssetRow(refreshed) : job,
          hasVideo: poll.hasVideo,
        });
      }

      const videoDownloadMatch = pathname.match(/^\/api\/media\/video\/([a-zA-Z0-9_-]+)\/download$/);
      if (videoDownloadMatch && method === 'GET') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const jobId = videoDownloadMatch[1];

        const row = await db
          .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ? LIMIT 1')
          .bind(jobId, user.id)
          .first<{
            id: string;
            user_id: string;
            project_id: string | null;
            file_name: string;
            file_type: string;
            file_size_bytes: number;
            google_drive_url: string;
            notes: string;
            created_at: string;
            updated_at: string;
          }>();
        if (!row) return json({ error: 'Pekerjaan video tidak ditemukan.' }, 404);
        const job = parseMediaJobFromAssetRow(row);
        if (!job || job.mediaType !== 'video' || job.isDemo || !job.interactionId) {
          return json({ error: 'File video tidak tersedia untuk diunduh.' }, 404);
        }

        const videoBin = await fetchVideoBytesAdapter(env.GEMINI_API_KEY, job.interactionId);
        const safeName = job.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
        return new Response(videoBin.bytes, {
          status: 200,
          headers: {
            'Content-Type': videoBin.mimeType,
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'Content-Disposition': `inline; filename="${safeName}"`,
          },
        });
      }

      if (pathname === '/api/media/voice' && method === 'POST') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const body = await readJsonBody(request);
        const text = cleanStr(body.text ?? body.prompt, MEDIA_LIMITS.maxTtsChars);
        if (!text) return json({ error: 'Naskah voice-over wajib diisi.' }, 400);

        const language = cleanStr(body.language, 20, 'id-ID');
        const voice = cleanStr(body.voice, 40, 'Kore');
        const style = cleanStr(body.style, 200, 'Natural, jelas, tenang, ritme stabil');
        const projectId = body.projectId ? cleanStr(body.projectId, 80) : null;
        const demoMode = Boolean(body.demoMode);

        const id = generateId('med');
        const now = new Date().toISOString();

        if (demoMode) {
          const meta: MediaJobMetadata = {
            kind: 'media-job',
            mediaType: 'voice',
            provider: 'Mode Demo (Tanpa Panggilan TTS)',
            model: 'gemini-3.8-flash-lite-tts',
            prompt: text,
            status: 'demo',
            isDemo: true,
            language,
            voice,
            style,
            costNote: buildDemoMediaNote('voice'),
          };
          await db
            .prepare(
              `INSERT INTO assets (id, user_id, project_id, file_name, file_type, file_size_bytes, google_drive_url, notes, created_at, updated_at)
               VALUES (?, ?, ?, ?, 'audio/demo', 0, '', ?, ?, ?)`
            )
            .bind(id, user.id, projectId, `demo-voice-${id}`, serializeMediaJobNotes(meta), now, now)
            .run();
          const row = await db
            .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .first<{
              id: string;
              user_id: string;
              project_id: string | null;
              file_name: string;
              file_type: string;
              file_size_bytes: number;
              google_drive_url: string;
              notes: string;
              created_at: string;
              updated_at: string;
            }>();
          return json({
            job: row ? parseMediaJobFromAssetRow(row) : null,
            previewDataUrl: null,
            message: buildDemoMediaNote('voice'),
          });
        }

        const result = await generateVoiceAdapter(env.GEMINI_API_KEY, {
          text,
          language,
          voice,
          style,
        });
        const meta: MediaJobMetadata = {
          kind: 'media-job',
          mediaType: 'voice',
          provider: 'Google Gemini API',
          model: result.model,
          prompt: text,
          status: 'completed',
          isDemo: false,
          language: result.language,
          voice: result.voice,
          style,
          costNote: 'Output WAV 24kHz mono. File biner tidak disimpan di D1.',
        };
        await db
          .prepare(
            `INSERT INTO assets (id, user_id, project_id, file_name, file_type, file_size_bytes, google_drive_url, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?)`
          )
          .bind(
            id,
            user.id,
            projectId,
            `voice-${id}.wav`,
            result.mimeType,
            result.sizeBytes,
            serializeMediaJobNotes(meta),
            now,
            now
          )
          .run();
        const row = await db
          .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
          .bind(id, user.id)
          .first<{
            id: string;
            user_id: string;
            project_id: string | null;
            file_name: string;
            file_type: string;
            file_size_bytes: number;
            google_drive_url: string;
            notes: string;
            created_at: string;
            updated_at: string;
          }>();
        return json({
          job: row ? parseMediaJobFromAssetRow(row) : null,
          previewDataUrl: `data:${result.mimeType};base64,${result.base64Data}`,
        });
      }

      if (pathname === '/api/media/music' && method === 'POST') {
        const db = requireDb(env);
        const user = await requireUser(db, request);
        const body = await readJsonBody(request);
        const prompt = cleanStr(body.prompt, MEDIA_LIMITS.maxPromptChars);
        if (!prompt) return json({ error: 'Prompt musik / ASMR wajib diisi.' }, 400);

        const rawMode = cleanStr(body.musicMode, 30, 'prompt-only');
        const musicMode: 'prompt-only' | 'lyria-clip' | 'lyria-full' | 'demo' =
          rawMode === 'lyria-clip' || rawMode === 'lyria-full' || rawMode === 'demo'
            ? rawMode
            : 'prompt-only';
        const projectId = body.projectId ? cleanStr(body.projectId, 80) : null;
        const confirmPaid = body.confirmPaid === true;

        if ((musicMode === 'lyria-clip' || musicMode === 'lyria-full') && !confirmPaid) {
          return json(
            {
              error:
                'Konfirmasi estimasi biaya wajib disetujui sebelum menjalankan Lyria (berbayar). Atau gunakan mode Prompt Saja / Mode Demo.',
            },
            400
          );
        }

        const id = generateId('med');
        const now = new Date().toISOString();

        if (musicMode === 'demo') {
          const meta: MediaJobMetadata = {
            kind: 'media-job',
            mediaType: 'music',
            provider: 'Mode Demo (Tanpa API Berbayar)',
            model: 'lyria-3-clip-preview',
            prompt,
            status: 'demo',
            isDemo: true,
            musicMode: 'demo',
            costNote: buildDemoMediaNote('music'),
          };
          await db
            .prepare(
              `INSERT INTO assets (id, user_id, project_id, file_name, file_type, file_size_bytes, google_drive_url, notes, created_at, updated_at)
               VALUES (?, ?, ?, ?, 'audio/demo', 0, '', ?, ?, ?)`
            )
            .bind(id, user.id, projectId, `demo-music-${id}`, serializeMediaJobNotes(meta), now, now)
            .run();
          const row = await db
            .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .first<{
              id: string;
              user_id: string;
              project_id: string | null;
              file_name: string;
              file_type: string;
              file_size_bytes: number;
              google_drive_url: string;
              notes: string;
              created_at: string;
              updated_at: string;
            }>();
          return json({
            job: row ? parseMediaJobFromAssetRow(row) : null,
            previewDataUrl: null,
            message: buildDemoMediaNote('music'),
          });
        }

        if (musicMode === 'prompt-only') {
          const enriched = await generateStructuredJsonWorker<{
            refinedPromptEn: string;
            ambienceLayers: string[];
            loopingAdvice: string;
            honestyNote: string;
          }>(env, {
            prompt: `Sempurnakan prompt musik instrumental / ambience ASMR orisinal berikut (bebas hak cipta, jangan sebut nama musisi/lagu): "${prompt}".`,
            systemInstruction: `${HONEST_SYSTEM_BASE} Jelaskan dengan tegas bahwa hasil ini hanya teks prompt untuk disalin, BUKAN file audio jadi.`,
            thinkingLevel: 'low',
            schema: {
              type: 'object',
              properties: {
                refinedPromptEn: { type: 'string' },
                ambienceLayers: { type: 'array', items: { type: 'string' } },
                loopingAdvice: { type: 'string' },
                honestyNote: { type: 'string' },
              },
              required: ['refinedPromptEn', 'ambienceLayers', 'loopingAdvice', 'honestyNote'],
            },
          });

          const textOutput = [
            `Prompt Disempurnakan (EN):\n${enriched.refinedPromptEn}`,
            `Lapisan Ambience:\n${enriched.ambienceLayers.map((l) => `- ${l}`).join('\n')}`,
            `Tips Loop & Mixing:\n${enriched.loopingAdvice}`,
            `Catatan: ${enriched.honestyNote}`,
          ].join('\n\n');

          const meta: MediaJobMetadata = {
            kind: 'media-job',
            mediaType: 'music',
            provider: 'Google Gemini API (Prompt Teks Saja)',
            model: env.GEMINI_MODEL || 'gemini-helium',
            prompt,
            status: 'completed',
            isDemo: false,
            musicMode: 'prompt-only',
            costNote: 'Mode Prompt Saja — menghasilkan teks prompt, BUKAN file audio jadi.',
            textOutput,
          };
          await db
            .prepare(
              `INSERT INTO assets (id, user_id, project_id, file_name, file_type, file_size_bytes, google_drive_url, notes, created_at, updated_at)
               VALUES (?, ?, ?, ?, 'text/plain', 0, '', ?, ?, ?)`
            )
            .bind(id, user.id, projectId, `music-prompt-${id}.txt`, serializeMediaJobNotes(meta), now, now)
            .run();
          const row = await db
            .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
            .bind(id, user.id)
            .first<{
              id: string;
              user_id: string;
              project_id: string | null;
              file_name: string;
              file_type: string;
              file_size_bytes: number;
              google_drive_url: string;
              notes: string;
              created_at: string;
              updated_at: string;
            }>();
          return json({
            job: row ? parseMediaJobFromAssetRow(row) : null,
            previewDataUrl: null,
            promptResult: enriched,
            message: 'Prompt musik/ASMR selesai dibuat (teks saja, belum berupa file audio).',
          });
        }

        const result = await generateMusicAdapter(env.GEMINI_API_KEY, {
          prompt,
          mode: musicMode,
        });
        const meta: MediaJobMetadata = {
          kind: 'media-job',
          mediaType: 'music',
          provider: 'Google Gemini API (Lyria)',
          model: result.model,
          prompt,
          status: 'completed',
          isDemo: false,
          musicMode,
          costNote: 'Generasi audio Lyria dijalankan dengan persetujuan biaya pengguna. File biner tidak disimpan di D1.',
          textOutput: result.lyrics,
        };
        await db
          .prepare(
            `INSERT INTO assets (id, user_id, project_id, file_name, file_type, file_size_bytes, google_drive_url, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?)`
          )
          .bind(
            id,
            user.id,
            projectId,
            `music-${id}.mp3`,
            result.mimeType,
            result.sizeBytes,
            serializeMediaJobNotes(meta),
            now,
            now
          )
          .run();
        const row = await db
          .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
          .bind(id, user.id)
          .first<{
            id: string;
            user_id: string;
            project_id: string | null;
            file_name: string;
            file_type: string;
            file_size_bytes: number;
            google_drive_url: string;
            notes: string;
            created_at: string;
            updated_at: string;
          }>();
        return json({
          job: row ? parseMediaJobFromAssetRow(row) : null,
          previewDataUrl: `data:${result.mimeType};base64,${result.base64Data}`,
          lyrics: result.lyrics,
        });
      }

      return json({ error: 'Endpoint API tidak ditemukan.' }, 404);
    } catch (err) {
      const status = typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
      const message =
        err instanceof Error ? err.message : 'Terjadi kesalahan internal pada Worker.';
      return json({ error: message }, status);
    }
  },
};

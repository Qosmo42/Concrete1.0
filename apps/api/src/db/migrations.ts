import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { DEFAULT_TENANT_ID } from './database.service.js';
import { CryptoService } from '../common/crypto.service.js';
import { BUILTIN_PROMPT_SEEDS } from '../lib/prompt-defaults.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_SCENES = [
  { scene: 'intent_router', temperature: 0.1, maxTokens: 512, timeoutMs: 8000 },
  { scene: 'chat_reply', temperature: 0.2, maxTokens: 1536, timeoutMs: 25000 },
  { scene: 'agent_copilot', temperature: 0.3, maxTokens: 800, timeoutMs: 15000 },
  { scene: 'embedding', temperature: 0.0, maxTokens: 512, timeoutMs: 15000 },
  { scene: 'rerank', temperature: 0.0, maxTokens: 256, timeoutMs: 10000 },
  { scene: 'auto_analysis', temperature: 0.1, maxTokens: 1200, timeoutMs: 25000 },
  { scene: 'faq_generation', temperature: 0.3, maxTokens: 2400, timeoutMs: 45000 },
  { scene: 'lead_extraction', temperature: 0.1, maxTokens: 1400, timeoutMs: 25000 },
];

function resolveMigrationsDir(): string {
  const candidates = [
    path.resolve(__dirname, 'migrations'),
    path.resolve(__dirname, '../../src/db/migrations'),
    path.resolve(process.cwd(), 'src/db/migrations'),
    path.resolve(process.cwd(), 'apps/api/src/db/migrations'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  throw new Error(`Migrations directory not found. Checked: ${candidates.join(', ')}`);
}

export async function runMigrations(pool: Pool): Promise<{ applied: string[]; message: string }> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const dir = resolveMigrationsDir();
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const existingRes = await pool.query<{ version: string }>(`SELECT version FROM schema_migrations`);
  const appliedSet = new Set(existingRes.rows.map((r) => r.version));
  const applied: string[] = [];

  for (const file of files) {
    const version = file.split('_')[0];
    if (appliedSet.has(version)) continue;

    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(`INSERT INTO schema_migrations (version, name) VALUES ($1, $2)`, [
        version,
        file,
      ]);
      await client.query('COMMIT');
      applied.push(file);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    applied,
    message:
      applied.length > 0
        ? `Applied ${applied.length} migration(s): ${applied.join(', ')}`
        : 'All database migrations are up to date.',
  };
}

export async function ensureDefaultAdminAndRoutes(pool: Pool, crypto: CryptoService) {
  await pool.query(
    `INSERT INTO tenants (id, name, plan, model_policy_json)
     VALUES ($1, $2, 'enterprise', $3::jsonb)
     ON CONFLICT (id) DO NOTHING`,
    [
      DEFAULT_TENANT_ID,
      process.env.TENANT_NAME || '猎看Agent客服系统 · 生产工作空间',
      JSON.stringify({
        routerModel: 'fast-router',
        reasonerModel: 'reasoner',
        confidenceThreshold: 72,
        refundCapCny: 500,
        supervisorEnabled: true,
      }),
    ],
  );

  // Ensure initial super admin
  const adminCount = await pool.query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM admin_users WHERE tenant_id = $1`,
    [DEFAULT_TENANT_ID],
  );
  if ((adminCount.rows[0]?.cnt ?? 0) === 0) {
    const username = (process.env.ADMIN_INIT_USERNAME || 'admin').trim().toLowerCase();
    const password = process.env.ADMIN_INIT_PASSWORD || 'admin';
    const name = process.env.ADMIN_INIT_NAME || '陈默 · 超级管理员';
    await pool.query(
      `INSERT INTO admin_users (tenant_id, username, name, password_hash, role, status)
       VALUES ($1, $2, $3, $4, 'super_admin', 'active')
       ON CONFLICT (username) DO NOTHING`,
      [DEFAULT_TENANT_ID, username, name, crypto.hashPassword(password)],
    );
  }

  // Ensure 8 default scene routes exist
  for (const s of DEFAULT_SCENES) {
    await pool.query(
      `INSERT INTO ai_scene_routes (tenant_id, site_id, scene, temperature, max_tokens, timeout_ms, enabled)
       VALUES ($1, NULL, $2, $3, $4, $5, TRUE)
       ON CONFLICT (tenant_id, COALESCE(site_id, '00000000-0000-0000-0000-000000000000'::uuid), scene)
       DO NOTHING`,
      [DEFAULT_TENANT_ID, s.scene, s.temperature, s.maxTokens, s.timeoutMs],
    );
  }

  // Seed built-in Agent prompt templates once when tenant has no prompts yet
  const promptCountRes = await pool.query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM agent_prompts WHERE tenant_id = $1`,
    [DEFAULT_TENANT_ID],
  );
  if ((promptCountRes.rows[0]?.cnt ?? 0) === 0) {
    for (const seed of BUILTIN_PROMPT_SEEDS) {
      const inserted = await pool.query<{ id: string }>(
        `INSERT INTO agent_prompts (
           tenant_id, name, slug, category, description, site_ids,
           is_default, is_builtin, enabled, version,
           role_prompt, knowledge_prompt, lead_guide_prompt, guardrail_prompt, output_style_prompt,
           variables_json, updated_by
         ) VALUES (
           $1, $2, $3, $4, $5, '{}'::uuid[],
           $6, TRUE, TRUE, 1,
           $7, $8, $9, $10, $11,
           $12::jsonb, 'system'
         )
         ON CONFLICT (tenant_id, slug) DO NOTHING
         RETURNING id`,
        [
          DEFAULT_TENANT_ID,
          seed.name,
          seed.slug,
          seed.category,
          seed.description,
          seed.isDefault,
          seed.rolePrompt,
          seed.knowledgePrompt,
          seed.leadGuidePrompt,
          seed.guardrailPrompt,
          seed.outputStylePrompt,
          JSON.stringify(seed.variables),
        ],
      );
      if (inserted.rows[0]?.id) {
        await pool.query(
          `INSERT INTO agent_prompt_revisions (
             tenant_id, prompt_id, version, change_note, snapshot_json, created_by
           ) VALUES ($1, $2, 1, '系统初始化内置模板', $3::jsonb, 'system')`,
          [
            DEFAULT_TENANT_ID,
            inserted.rows[0].id,
            JSON.stringify({
              name: seed.name,
              category: seed.category,
              description: seed.description,
              rolePrompt: seed.rolePrompt,
              knowledgePrompt: seed.knowledgePrompt,
              leadGuidePrompt: seed.leadGuidePrompt,
              guardrailPrompt: seed.guardrailPrompt,
              outputStylePrompt: seed.outputStylePrompt,
              variables: seed.variables,
            }),
          ],
        );
      }
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const pool = new Pool({
    connectionString:
      process.env.DATABASE_URL ||
      'postgresql://omnidesk:omnidesk_dev_pass@127.0.0.1:54388/omnidesk',
  });
  const cryptoSvc = new CryptoService();
  runMigrations(pool)
    .then(async (res) => {
      console.log(`[omnidesk-migrate] ${res.message}`);
      await ensureDefaultAdminAndRoutes(pool, cryptoSvc);
      console.log('[omnidesk-migrate] Default admin & AI scene routes ensured.');
    })
    .finally(() => pool.end());
}

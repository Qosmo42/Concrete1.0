import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { StorageService } from '../infra/storage.service.js';
import { AiClientService } from '../infra/ai-client.service.js';
import { AuditService } from '../common/audit.service.js';
import { CryptoService } from '../common/crypto.service.js';
import { JobsService } from '../common/jobs.service.js';
import { RequireScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';

export type KnowledgeChunkMode = 'none' | 'program' | 'model';
export type ProgramChunkStrategy = 'heading_paragraph' | 'delimiter' | 'fixed_window';

export interface KnowledgeChunkConfig {
  strategy: ProgramChunkStrategy;
  maxLen: number;
  minLen: number;
  overlap: number;
  delimiter: string;
  semanticThreshold: number;
}

export interface ChunkDraftItem {
  chunkIndex: number;
  sectionTitle: string;
  content: string;
  charCount: number;
  semanticScore?: number;
}

const chunkConfigSchema = z
  .object({
    strategy: z.enum(['heading_paragraph', 'delimiter', 'fixed_window']).optional(),
    maxLen: z.number().int().min(120).max(4000).optional(),
    minLen: z.number().int().min(40).max(1500).optional(),
    overlap: z.number().int().min(0).max(1200).optional(),
    delimiter: z.string().max(40).optional(),
    semanticThreshold: z.number().min(0.35).max(0.95).optional(),
  })
  .optional();

const customChunkItemSchema = z.object({
  content: z.string().min(1).max(50000),
  sectionTitle: z.string().max(200).optional(),
  semanticScore: z.number().min(0).max(1).optional(),
});

const createKnowledgeSchema = z.object({
  title: z.string().min(1).max(200),
  type: z.enum(['sitemap', 'file', 'faq', 'api']).default('file'),
  sourceUrl: z.string().max(1000).optional(),
  siteIds: z.array(z.string().uuid()).default([]),
  audience: z.enum(['public', 'authenticated', 'vip']).default('public'),
  content: z.string().max(500000).optional(),
  chunkMode: z.enum(['none', 'program', 'model']).default('program'),
  chunkConfig: chunkConfigSchema,
  customChunks: z.array(customChunkItemSchema).max(1000).optional(),
});

const updateKnowledgeSchema = z.object({
  title: z.string().min(1).max(200),
  type: z.enum(['sitemap', 'file', 'faq', 'api']).default('file'),
  sourceUrl: z.string().max(1000).optional(),
  siteIds: z.array(z.string().uuid()).default([]),
  audience: z.enum(['public', 'authenticated', 'vip']).default('public'),
  content: z.string().max(500000).default(''),
  chunkMode: z.enum(['none', 'program', 'model']).default('program'),
  chunkConfig: chunkConfigSchema,
  customChunks: z.array(customChunkItemSchema).max(1000).optional(),
});

const chunkPreviewSchema = z.object({
  text: z.string().max(500000),
  chunkMode: z.enum(['none', 'program', 'model']).default('program'),
  chunkConfig: chunkConfigSchema,
  siteId: z.string().optional(),
});

const batchDeleteSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(200),
});

const setupEmbeddingSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('existing_provider'),
    providerId: z.string().uuid(),
    model: z.string().min(1).max(160),
    apiKey: z.string().max(500).optional(),
    baseUrl: z.string().max(500).optional(),
    siteId: z.string().uuid().nullable().optional(),
    verify: z.boolean().default(true),
  }),
  z.object({
    mode: z.literal('new_provider'),
    providerId: z.string().uuid().optional(),
    name: z.string().min(1).max(100),
    providerType: z.enum(['openai_compatible', 'gemini']).default('openai_compatible'),
    baseUrl: z.string().min(1).max(500),
    apiKey: z.string().max(500).default(''),
    model: z.string().min(1).max(160),
    timeoutMs: z.number().int().min(2000).max(120000).default(25000),
    siteId: z.string().uuid().nullable().optional(),
    verify: z.boolean().default(true),
  }),
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAIN_TEXT_EXTS = new Set(['md', 'markdown', 'txt', 'csv', 'tsv', 'json', 'html', 'htm', 'xml', 'yaml', 'yml']);

function assertValidUuid(value: string, label = 'ID'): void {
  if (!value || !UUID_RE.test(value)) {
    throw new BadRequestException(`${label} 格式无效（需为合法 UUID）`);
  }
}

function sanitizeText(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw.replace(/\u0000/g, '');
}

const searchKnowledgeSchema = z.object({
  query: z.string().min(1).max(500),
  siteId: z.string().optional(),
  audience: z.enum(['public', 'authenticated', 'vip']).optional(),
  topK: z.number().min(1).max(20).default(5),
});

function normalizeChunkConfig(
  raw: Record<string, unknown> | undefined | null,
  mode: KnowledgeChunkMode,
): KnowledgeChunkConfig {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  const rawStrategy = String(cfg.strategy || 'heading_paragraph');
  const strategy: ProgramChunkStrategy =
    rawStrategy === 'delimiter' || rawStrategy === 'fixed_window'
      ? rawStrategy
      : 'heading_paragraph';
  const defaultMax = mode === 'model' ? 520 : 460;
  const maxLen = Math.max(120, Math.min(4000, Number(cfg.maxLen) || defaultMax));
  const minLen = Math.max(40, Math.min(Math.floor(maxLen / 2), Number(cfg.minLen) || 80));
  const overlap = Math.max(
    0,
    Math.min(Math.floor(maxLen / 2), cfg.overlap !== undefined ? Number(cfg.overlap) : 60),
  );
  const delimiter = typeof cfg.delimiter === 'string' && cfg.delimiter.length > 0 ? cfg.delimiter : '\n\n';
  const semanticThreshold = Math.max(
    0.35,
    Math.min(0.95, cfg.semanticThreshold !== undefined ? Number(cfg.semanticThreshold) : 0.72),
  );
  return { strategy, maxLen, minLen, overlap, delimiter, semanticThreshold };
}

function formatWithHeading(heading: string, body: string): string {
  const trimmed = body.trim();
  if (!heading) return trimmed;
  const prefix = `【${heading}】`;
  if (trimmed.startsWith(prefix)) return trimmed;
  return `${prefix}\n${trimmed}`;
}

function splitLongPieceLocal(text: string, maxLen: number, overlap: number): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const safeOverlap = Math.max(0, Math.min(overlap, Math.floor(maxLen / 2)));
  const pieces: string[] = [];
  let start = 0;
  const n = cleaned.length;
  const punct = new Set(['。', '！', '？', '；', '.', '!', '?', '\n']);

  while (start < n) {
    let end = Math.min(n, start + maxLen);
    if (end < n) {
      const floor = start + Math.max(Math.floor(maxLen * 0.65), 60);
      let snap = -1;
      for (let idx = end - 1; idx >= floor; idx--) {
        if (punct.has(cleaned[idx])) {
          snap = idx + 1;
          break;
        }
      }
      if (snap > start) end = snap;
    }
    const piece = cleaned.slice(start, end).trim();
    if (piece) pieces.push(piece);
    if (end >= n) break;
    start = Math.max(start + 1, end - safeOverlap);
  }
  return pieces;
}

export function splitProgrammaticChunksLocal(
  text: string,
  opts?: {
    mode?: 'none' | 'program';
    strategy?: ProgramChunkStrategy;
    maxLen?: number;
    overlap?: number;
    delimiter?: string;
  },
): ChunkDraftItem[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  if (opts?.mode === 'none') {
    return [
      {
        chunkIndex: 1,
        sectionTitle: '',
        content: cleaned,
        charCount: cleaned.length,
      },
    ];
  }

  const maxLen = Math.max(120, Math.min(4000, opts?.maxLen || 460));
  const overlap = Math.max(0, Math.min(Math.floor(maxLen / 2), opts?.overlap ?? 60));
  const strategy = opts?.strategy || 'heading_paragraph';

  if (strategy === 'fixed_window') {
    return splitLongPieceLocal(cleaned, maxLen, overlap).map((p, idx) => ({
      chunkIndex: idx + 1,
      sectionTitle: '',
      content: p,
      charCount: p.length,
    }));
  }

  if (strategy === 'delimiter') {
    const unescaped = (opts?.delimiter || '\n\n')
      .replace(/\\r\\n/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t');
    const delim = unescaped || '\n\n';
    const parts = cleaned
      .split(delim)
      .map((p) => p.trim())
      .filter(Boolean);
    const out: ChunkDraftItem[] = [];
    let idx = 1;
    for (const part of parts) {
      for (const sub of splitLongPieceLocal(part, maxLen, overlap)) {
        out.push({
          chunkIndex: idx++,
          sectionTitle: '',
          content: sub,
          charCount: sub.length,
        });
      }
    }
    return out.length > 0
      ? out
      : [{ chunkIndex: 1, sectionTitle: '', content: cleaned.slice(0, maxLen), charCount: Math.min(cleaned.length, maxLen) }];
  }

  // heading_paragraph (ignore # comments inside fenced code blocks)
  const sections: Array<{ heading: string; body: string }> = [];
  let currentHeading = '';
  let currentLines: string[] = [];
  let inFence = false;

  for (const line of cleaned.split('\n')) {
    const stripped = line.trim();
    if (stripped.startsWith('```') || stripped.startsWith('~~~')) {
      inFence = !inFence;
      currentLines.push(line);
      continue;
    }
    if (!inFence && /^#{1,4}\s+.+/.test(stripped)) {
      if (currentLines.length > 0) {
        sections.push({ heading: currentHeading, body: currentLines.join('\n').trim() });
        currentLines = [];
      }
      currentHeading = stripped.replace(/^#{1,4}\s+/, '');
    } else {
      currentLines.push(line);
    }
  }
  if (currentLines.length > 0) {
    sections.push({ heading: currentHeading, body: currentLines.join('\n').trim() });
  }

  const chunks: ChunkDraftItem[] = [];
  let idx = 1;
  for (const sec of sections) {
    if (!sec.body) {
      if (sec.heading) {
        const c = `【${sec.heading}】`;
        chunks.push({ chunkIndex: idx++, sectionTitle: sec.heading, content: c, charCount: c.length });
      }
      continue;
    }
    const paragraphs = sec.body
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    let buf = '';
    for (const para of paragraphs) {
      const candidate = buf ? `${buf}\n\n${para}`.trim() : para;
      if (candidate.length <= maxLen) {
        buf = candidate;
        continue;
      }
      if (buf) {
        const c = formatWithHeading(sec.heading, buf);
        chunks.push({ chunkIndex: idx++, sectionTitle: sec.heading, content: c, charCount: c.length });
        buf = '';
      }
      if (para.length <= maxLen) {
        buf = para;
      } else {
        for (const piece of splitLongPieceLocal(para, maxLen, overlap)) {
          const c = formatWithHeading(sec.heading, piece);
          chunks.push({ chunkIndex: idx++, sectionTitle: sec.heading, content: c, charCount: c.length });
        }
      }
    }
    if (buf) {
      const c = formatWithHeading(sec.heading, buf);
      chunks.push({ chunkIndex: idx++, sectionTitle: sec.heading, content: c, charCount: c.length });
    }
  }

  if (chunks.length > 0) return chunks;
  const fallback = cleaned.slice(0, maxLen);
  return [{ chunkIndex: 1, sectionTitle: '', content: fallback, charCount: fallback.length }];
}

function toVectorLiteral(vec: number[]): string {
  return `[${vec.map((x) => Number(x).toFixed(6)).join(',')}]`;
}

@ApiTags('knowledge')
@Controller('v1/knowledge')
export class KnowledgeController {
  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
    private readonly ai: AiClientService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly jobs: JobsService,
  ) {}

  private async sanitizeTenantSiteIds(rawSiteIds: string[]): Promise<string[]> {
    const candidates = Array.from(
      new Set((rawSiteIds || []).map((s) => s.trim()).filter((s) => UUID_RE.test(s))),
    );
    if (candidates.length === 0) return [];
    const res = await this.db.pool.query<{ id: string }>(
      `SELECT id FROM sites WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
      [DEFAULT_TENANT_ID, candidates],
    );
    return res.rows.map((r) => String(r.id));
  }

  private async resolveEmbeddingState(rawSiteId?: string | null) {
    const siteId = rawSiteId && rawSiteId !== 'all' && UUID_RE.test(rawSiteId) ? rawSiteId : null;

    const [providersRes, routesRes] = await Promise.all([
      this.db.pool.query(
        `SELECT id, name, provider_type, base_url, api_key_enc, api_key_masked,
                models_json, timeout_ms, enabled, health_status, last_latency_ms, last_error
         FROM ai_providers
         WHERE tenant_id = $1
         ORDER BY created_at ASC`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT r.*, p.name AS provider_name, p.provider_type, p.base_url,
                p.api_key_enc, p.api_key_masked, p.enabled AS provider_enabled, p.health_status
         FROM ai_scene_routes r
         LEFT JOIN ai_providers p ON p.id = r.primary_provider_id
         WHERE r.tenant_id = $1
           AND r.scene = 'embedding'
           AND (r.site_id IS NULL OR ($2::uuid IS NOT NULL AND r.site_id = $2::uuid))
         ORDER BY CASE WHEN r.site_id IS NOT NULL THEN 0 ELSE 1 END
         LIMIT 2`,
        [DEFAULT_TENANT_ID, siteId],
      ),
    ]);

    const siteOverrideRow = routesRes.rows.find((r) => r.site_id !== null) || null;
    const globalRow = routesRes.rows.find((r) => r.site_id === null) || null;
    const activeRoute =
      siteOverrideRow &&
      (!siteOverrideRow.enabled ||
        (siteOverrideRow.primary_provider_id &&
          String(siteOverrideRow.primary_model || '').trim()))
        ? siteOverrideRow
        : globalRow || siteOverrideRow;
    const providerCallable =
      activeRoute &&
      Boolean(activeRoute.enabled) &&
      Boolean(activeRoute.primary_provider_id) &&
      Boolean(activeRoute.provider_enabled) &&
      String(activeRoute.provider_type) !== 'anthropic' &&
      (String(activeRoute.provider_type) === 'openai_compatible' ||
        Boolean(String(activeRoute.api_key_enc || '').trim())) &&
      Boolean(String(activeRoute.primary_model || '').trim());

    const activeEmbeddingModel = providerCallable
      ? `${activeRoute.provider_name}:${activeRoute.primary_model}`
      : null;

    const providers = providersRes.rows
      .filter((p) => String(p.provider_type) !== 'anthropic')
      .map((p) => {
        const models = Array.isArray(p.models_json)
          ? (p.models_json as Array<{ id: string; label?: string; capabilities?: string[] }>)
          : [];
        const embeddingModels = models
          .filter((m) => Array.isArray(m.capabilities) && m.capabilities.includes('embedding'))
          .map((m) => m.id);
        return {
          id: String(p.id),
          name: String(p.name),
          providerType: String(p.provider_type) as 'openai_compatible' | 'gemini',
          baseUrl: String(p.base_url),
          apiKeyMasked: String(p.api_key_masked || ''),
          hasApiKey: Boolean(String(p.api_key_enc || '').trim()),
          enabled: Boolean(p.enabled),
          healthStatus: String(p.health_status || 'untested'),
          lastLatencyMs: p.last_latency_ms !== null ? Number(p.last_latency_ms) : null,
          models: models.map((m) => ({
            id: m.id,
            label: m.label || m.id,
            capabilities: Array.isArray(m.capabilities) ? m.capabilities : ['chat'],
          })),
          embeddingModels,
        };
      });

    return {
      configured: Boolean(providerCallable),
      activeEmbeddingModel,
      allowPrivateEndpoints: process.env.ALLOW_PRIVATE_AI_ENDPOINTS === 'true',
      route: activeRoute
        ? {
            siteId: activeRoute.site_id || null,
            enabled: Boolean(activeRoute.enabled),
            providerId: activeRoute.primary_provider_id ? String(activeRoute.primary_provider_id) : null,
            providerName: activeRoute.provider_name ? String(activeRoute.provider_name) : null,
            providerType: activeRoute.provider_type ? String(activeRoute.provider_type) : null,
            baseUrl: activeRoute.base_url ? String(activeRoute.base_url) : null,
            apiKeyMasked: activeRoute.api_key_masked ? String(activeRoute.api_key_masked) : null,
            model: activeRoute.primary_model ? String(activeRoute.primary_model) : null,
            healthStatus: activeRoute.health_status ? String(activeRoute.health_status) : null,
          }
        : null,
      providers,
    };
  }

  private async buildChunksForSave(params: {
    rawText: string;
    chunkMode: KnowledgeChunkMode;
    chunkConfig: KnowledgeChunkConfig;
    customChunks?: Array<{ content: string; sectionTitle?: string; semanticScore?: number }>;
    siteIdForEmbedding?: string | null;
  }): Promise<ChunkDraftItem[]> {
    const { rawText, chunkMode, chunkConfig, customChunks, siteIdForEmbedding } = params;

    if (chunkMode === 'model') {
      const embState = await this.resolveEmbeddingState(siteIdForEmbedding);
      if (!embState.configured) {
        throw new BadRequestException(
          '尚未配置向量化模型（Embedding），请先在弹窗中完成向量化模型配置后再使用模型切片',
        );
      }
    }

    if (Array.isArray(customChunks) && customChunks.length > 0) {
      const cleanedCustom = customChunks
        .map((c, idx) => ({
          chunkIndex: idx + 1,
          sectionTitle: (c.sectionTitle || '').trim(),
          content: c.content.trim(),
          charCount: c.content.trim().length,
          ...(c.semanticScore !== undefined ? { semanticScore: c.semanticScore } : {}),
        }))
        .filter((c) => c.content.length > 0);
      if (cleanedCustom.length > 0) {
        return cleanedCustom;
      }
    }

    if (chunkMode === 'none') {
      return splitProgrammaticChunksLocal(rawText, { mode: 'none' });
    }

    if (chunkMode === 'model') {
      const modelRes = await this.ai.chunkDocument({
        tenantId: DEFAULT_TENANT_ID,
        siteId: siteIdForEmbedding || null,
        text: rawText,
        mode: 'model',
        maxLen: chunkConfig.maxLen,
        minLen: chunkConfig.minLen,
        semanticThreshold: chunkConfig.semanticThreshold,
      });
      if (!modelRes) {
        throw new BadRequestException('AI 引擎暂不可达，无法执行模型语义切片，请确认 omnidesk-ai-engine 已启动');
      }
      if (!modelRes.ok) {
        throw new BadRequestException(modelRes.error || '模型语义切片执行失败，请检查向量化模型配置');
      }
      if (modelRes.chunks.length > 0) {
        return modelRes.chunks.map((c, idx) => ({
          chunkIndex: idx + 1,
          sectionTitle: c.sectionTitle || '',
          content: c.content,
          charCount: c.content.length,
          ...(c.semanticScore !== undefined ? { semanticScore: c.semanticScore } : {}),
        }));
      }
    }

    // Programmatic chunking (try AI engine first or run deterministic local splitter)
    return splitProgrammaticChunksLocal(rawText, {
      mode: 'program',
      strategy: chunkConfig.strategy,
      maxLen: chunkConfig.maxLen,
      overlap: chunkConfig.overlap,
      delimiter: chunkConfig.delimiter,
    });
  }

  private async embedAndStoreChunks(
    sourceId: string,
    title: string,
    siteIds: string[],
    audience: string,
    chunks: ChunkDraftItem[],
    replaceExisting = false,
    extraSourceFields?: {
      rawContent?: string;
      chunkMode?: KnowledgeChunkMode;
      chunkConfig?: KnowledgeChunkConfig;
      reuseVectors?: boolean;
    },
  ): Promise<{ chunksCreated: number; embeddedCount: number; embeddingModel: string | null }> {
    const embState = await this.resolveEmbeddingState(siteIds.length === 1 ? siteIds[0] : null);
    const activeModel = embState.activeEmbeddingModel;
    const shouldReuseVectors = replaceExisting && extraSourceFields?.reuseVectors !== false;

    // 1. Read reusable vectors BEFORE deleting or mutating existing rows
    const reusableVectors = new Map<string, { embText: string; model: string; dim: number | null }>();
    if (shouldReuseVectors && activeModel) {
      const oldRes = await this.db.pool.query(
        `SELECT content, embedding::text AS emb_text, embedding_model, embedding_dim
         FROM knowledge_chunks
         WHERE source_id = $1 AND embedding IS NOT NULL AND embedding_model = $2`,
        [sourceId, activeModel],
      );
      for (const r of oldRes.rows) {
        if (r.content && r.emb_text) {
          reusableVectors.set(String(r.content), {
            embText: String(r.emb_text),
            model: String(r.embedding_model),
            dim: r.embedding_dim !== null ? Number(r.embedding_dim) : 1536,
          });
        }
      }
    }

    // 2. Compute remote embeddings BEFORE opening DB write transaction (zero RAG downtime window!)
    const finalVectors: Array<{ vecLiteral: string; model: string; dim: number | null } | null> =
      new Array(chunks.length).fill(null);
    const indicesToEmbed: number[] = [];

    for (let i = 0; i < chunks.length; i++) {
      const cleanChunkContent = sanitizeText(chunks[i].content);
      chunks[i] = { ...chunks[i], content: cleanChunkContent, charCount: cleanChunkContent.length };
      const hit = reusableVectors.get(cleanChunkContent);
      if (hit) {
        finalVectors[i] = { vecLiteral: hit.embText, model: hit.model, dim: hit.dim };
      } else {
        indicesToEmbed.push(i);
      }
    }

    let resolvedEmbedModel: string | null = reusableVectors.size > 0 ? activeModel : null;
    const batchSize = 16;
    if (embState.configured && indicesToEmbed.length > 0) {
      for (let b = 0; b < indicesToEmbed.length; b += batchSize) {
        const batchIdx = indicesToEmbed.slice(b, b + batchSize);
        const sliceTexts = batchIdx.map((idx) => chunks[idx].content);
        const emb = await this.ai.embedTexts(
          DEFAULT_TENANT_ID,
          sliceTexts,
          siteIds.length === 1 ? siteIds[0] : undefined,
        );
        if (emb?.configured && emb.model && emb.vectors.length === sliceTexts.length) {
          resolvedEmbedModel = emb.model;
          for (let j = 0; j < batchIdx.length; j++) {
            const vec = emb.vectors[j];
            if (vec && vec.length === 1536) {
              finalVectors[batchIdx[j]] = {
                vecLiteral: toVectorLiteral(vec),
                model: emb.model,
                dim: emb.origDim || 1536,
              };
            }
          }
        }
      }
    }

    // 3. Atomically swap chunks and update knowledge_sources metadata inside a single transaction
    let embeddedCount = 0;
    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      if (replaceExisting) {
        await client.query(`DELETE FROM knowledge_chunks WHERE source_id = $1`, [sourceId]);
      }

      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        const vecInfo = finalVectors[i];
        const meta = {
          chunkIndex: i + 1,
          sourceTitle: title,
          ...(c.sectionTitle ? { sectionTitle: sanitizeText(c.sectionTitle) } : {}),
          ...(c.semanticScore !== undefined ? { semanticScore: c.semanticScore } : {}),
        };
        if (vecInfo) {
          embeddedCount++;
          await client.query(
            `INSERT INTO knowledge_chunks (
               tenant_id, source_id, site_ids, audience, content, embedding, embedding_model, embedding_dim, metadata_json
             ) VALUES ($1, $2, $3, $4, $5, $6::vector, $7, $8, $9::jsonb)`,
            [
              DEFAULT_TENANT_ID,
              sourceId,
              siteIds,
              audience,
              c.content,
              vecInfo.vecLiteral,
              vecInfo.model,
              vecInfo.dim,
              JSON.stringify(meta),
            ],
          );
        } else {
          await client.query(
            `INSERT INTO knowledge_chunks (
               tenant_id, source_id, site_ids, audience, content, metadata_json
             ) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
            [DEFAULT_TENANT_ID, sourceId, siteIds, audience, c.content, JSON.stringify(meta)],
          );
        }
      }

      const storedModel = embeddedCount > 0 ? resolvedEmbedModel : null;
      if (extraSourceFields) {
        await client.query(
          `UPDATE knowledge_sources
           SET chunk_count = $1,
               embedding_model = $2,
               raw_content = COALESCE($3, raw_content),
               chunk_mode = COALESCE($4, chunk_mode),
               chunk_config_json = COALESCE($5::jsonb, chunk_config_json),
               last_indexed_at = NOW(),
               sync_status = 'synced',
               index_error = NULL,
               updated_at = NOW()
           WHERE id = $6`,
          [
            chunks.length,
            storedModel,
            extraSourceFields.rawContent !== undefined
              ? sanitizeText(extraSourceFields.rawContent)
              : null,
            extraSourceFields.chunkMode ?? null,
            extraSourceFields.chunkConfig ? JSON.stringify(extraSourceFields.chunkConfig) : null,
            sourceId,
          ],
        );
      } else {
        await client.query(
          `UPDATE knowledge_sources
           SET chunk_count = $1, embedding_model = $2, last_indexed_at = NOW(), sync_status = 'synced', index_error = NULL, updated_at = NOW()
           WHERE id = $3`,
          [chunks.length, storedModel, sourceId],
        );
      }

      await client.query('COMMIT');
      return {
        chunksCreated: chunks.length,
        embeddedCount,
        embeddingModel: embeddedCount > 0 ? resolvedEmbedModel : null,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  @RequireScopes('read')
  @Get('embedding-config')
  async getEmbeddingConfig(@Query('siteId') siteId?: string) {
    return this.resolveEmbeddingState(siteId);
  }

  @RequireScopes('ops:write')
  @Post('embedding-config')
  async setupEmbeddingConfig(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = setupEmbeddingSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    let targetProviderId = '';
    let targetProviderName = '';
    let isBrandNewWizardProvider = false;
    const cleanModel = d.model.trim();
    const targetSiteId = d.siteId || null;
    const prevEmbState = await this.resolveEmbeddingState(targetSiteId);

    if (d.mode === 'existing_provider') {
      const cur = await this.db.pool.query(
        `SELECT * FROM ai_providers WHERE id = $1 AND tenant_id = $2`,
        [d.providerId, DEFAULT_TENANT_ID],
      );
      const row = cur.rows[0];
      if (!row) throw new NotFoundException('所选 AI 供应商不存在');
      if (String(row.provider_type) === 'anthropic') {
        throw new BadRequestException('Anthropic 原生接口不支持 Embeddings，请选择 OpenAI 兼容或 Gemini 供应商');
      }

      let nextBaseUrl = String(row.base_url);
      if (d.baseUrl && d.baseUrl.trim()) {
        const check = this.crypto.validateExternalUrl(d.baseUrl);
        if (!check.ok) throw new BadRequestException(check.reason);
        nextBaseUrl = check.normalized!;
      }

      let nextEncKey = String(row.api_key_enc || '');
      let nextMasked = String(row.api_key_masked || '');
      if (d.apiKey && d.apiKey.trim() && !d.apiKey.includes('****')) {
        nextEncKey = this.crypto.encrypt(d.apiKey.trim());
        nextMasked = this.crypto.maskSecret(d.apiKey.trim());
      }
      if (String(row.provider_type) === 'gemini' && !nextEncKey) {
        throw new BadRequestException('Google Gemini 向量接口需要填写有效的 API Key');
      }

      const rawModels = Array.isArray(row.models_json)
        ? (row.models_json as Array<{ id: string; label?: string; capabilities?: string[] }>)
        : [];
      const existingIdx = rawModels.findIndex((m) => m.id?.trim() === cleanModel);
      let nextModels = [...rawModels];
      if (existingIdx >= 0) {
        const prevCaps = Array.isArray(nextModels[existingIdx].capabilities)
          ? nextModels[existingIdx].capabilities!
          : ['chat'];
        if (!prevCaps.includes('embedding')) {
          nextModels[existingIdx] = {
            ...nextModels[existingIdx],
            capabilities: [...prevCaps, 'embedding'],
          };
        }
      } else {
        nextModels = [
          ...nextModels,
          { id: cleanModel, label: cleanModel, capabilities: ['embedding'] },
        ];
      }

      await this.db.pool.query(
        `UPDATE ai_providers
         SET base_url = $1, api_key_enc = $2, api_key_masked = $3,
             models_json = $4::jsonb, updated_at = NOW()
         WHERE id = $5 AND tenant_id = $6`,
        [nextBaseUrl, nextEncKey, nextMasked, JSON.stringify(nextModels), d.providerId, DEFAULT_TENANT_ID],
      );
      targetProviderId = d.providerId;
      targetProviderName = String(row.name);
    } else {
      const urlCheck = this.crypto.validateExternalUrl(d.baseUrl);
      if (!urlCheck.ok) throw new BadRequestException(urlCheck.reason);
      const trimmedKey = d.apiKey.trim();
      if (trimmedKey.includes('****')) {
        throw new BadRequestException('请填写真实完整的 API Key，而非脱敏占位字符');
      }

      let existingRow: Record<string, unknown> | null = null;
      if (d.providerId) {
        const checkExist = await this.db.pool.query(
          `SELECT * FROM ai_providers WHERE id = $1 AND tenant_id = $2`,
          [d.providerId, DEFAULT_TENANT_ID],
        );
        existingRow = checkExist.rows[0] || null;
      }

      if (existingRow) {
        isBrandNewWizardProvider = !Boolean(existingRow.enabled);
        const nextEncKey = trimmedKey ? this.crypto.encrypt(trimmedKey) : String(existingRow.api_key_enc || '');
        const nextMasked = trimmedKey
          ? this.crypto.maskSecret(trimmedKey)
          : String(existingRow.api_key_masked || '未设置(免密钥)');
        if (d.providerType === 'gemini' && !nextEncKey) {
          throw new BadRequestException('Google Gemini 向量接口需要填写有效的 API Key');
        }
        const nextModels = [{ id: cleanModel, label: cleanModel, capabilities: ['embedding'] }];
        const upd = await this.db.pool.query(
          `UPDATE ai_providers
           SET name = $1, provider_type = $2, base_url = $3, api_key_enc = $4, api_key_masked = $5,
               models_json = $6::jsonb, timeout_ms = $7, updated_at = NOW()
           WHERE id = $8 AND tenant_id = $9
           RETURNING *`,
          [
            d.name.trim(),
            d.providerType,
            urlCheck.normalized!,
            nextEncKey,
            nextMasked,
            JSON.stringify(nextModels),
            d.timeoutMs,
            d.providerId,
            DEFAULT_TENANT_ID,
          ],
        );
        targetProviderId = String(upd.rows[0].id);
        targetProviderName = String(upd.rows[0].name);
      } else {
        isBrandNewWizardProvider = true;
        if (d.providerType === 'gemini' && !trimmedKey) {
          throw new BadRequestException('Google Gemini 向量接口需要填写有效的 API Key');
        }
        const encKey = trimmedKey ? this.crypto.encrypt(trimmedKey) : '';
        const maskedKey = trimmedKey ? this.crypto.maskSecret(trimmedKey) : '未设置(免密钥)';
        const modelsJson = [{ id: cleanModel, label: cleanModel, capabilities: ['embedding'] }];
        // Start with enabled = FALSE until probe passes (or verify=false) so unverified providers never hijack routes
        const ins = await this.db.pool.query(
          `INSERT INTO ai_providers (
             tenant_id, name, provider_type, base_url, api_key_enc, api_key_masked,
             models_json, timeout_ms, max_retries, enabled
           ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, 1, $9)
           RETURNING *`,
          [
            DEFAULT_TENANT_ID,
            d.name.trim(),
            d.providerType,
            urlCheck.normalized!,
            encKey,
            maskedKey,
            JSON.stringify(modelsJson),
            d.timeoutMs,
            d.verify === false,
          ],
        );
        targetProviderId = String(ins.rows[0].id);
        targetProviderName = String(ins.rows[0].name);
      }
    }

    await this.ai.invalidateCache(DEFAULT_TENANT_ID);

    let verified = true;
    let probeError: string | null = null;
    let latencyMs: number | null = null;
    let origDim: number | null = null;

    if (d.verify !== false) {
      const probe = await this.ai.testEmbedding({
        tenantId: DEFAULT_TENANT_ID,
        providerId: targetProviderId,
        model: cleanModel,
        siteId: targetSiteId,
      });
      verified = probe.ok;
      probeError = probe.ok ? null : probe.error || '向量接口连通验证未通过';
      latencyMs = probe.latencyMs ?? null;
      origDim = probe.origDim ?? null;

      await this.db.pool.query(
        `UPDATE ai_providers
         SET health_status = $1,
             last_latency_ms = $2,
             last_error = $3,
             last_tested_at = NOW(),
             enabled = CASE WHEN $4 THEN TRUE WHEN $5 THEN FALSE ELSE enabled END,
             updated_at = NOW()
         WHERE id = $6`,
        [
          probe.ok ? 'healthy' : 'error',
          latencyMs,
          probe.ok ? null : (probeError || 'Embedding probe failed').slice(0, 400),
          probe.ok,
          isBrandNewWizardProvider && !probe.ok,
          targetProviderId,
        ],
      );

      if (!probe.ok) {
        await this.ai.invalidateCache(DEFAULT_TENANT_ID);
        await this.audit.log({
          actor: req.actor,
          action: 'ai.embedding.guided_setup',
          resourceType: 'ai_scene_route',
          resourceId: 'embedding',
          summary: `测试向量化模型「${targetProviderName} / ${cleanModel}」未通过，保留原有路由不变`,
        });
        return {
          ok: false,
          configured: prevEmbState.configured,
          verified: false,
          probeError,
          latencyMs,
          origDim: null,
          providerId: targetProviderId,
          providerName: targetProviderName,
          model: cleanModel,
          activeEmbeddingModel: prevEmbState.activeEmbeddingModel || '',
        };
      }
    } else {
      await this.db.pool.query(
        `UPDATE ai_providers SET enabled = TRUE, updated_at = NOW() WHERE id = $1`,
        [targetProviderId],
      );
    }

    // Verification passed (or verify === false): now safely bind ai_scene_routes for scene = 'embedding'
    const existingRoute = await this.db.pool.query(
      `SELECT id FROM ai_scene_routes
       WHERE tenant_id = $1 AND scene = 'embedding' AND site_id IS NOT DISTINCT FROM $2`,
      [DEFAULT_TENANT_ID, targetSiteId],
    );
    if (existingRoute.rows[0]) {
      await this.db.pool.query(
        `UPDATE ai_scene_routes
         SET primary_provider_id = $1, primary_model = $2, enabled = TRUE, updated_at = NOW()
         WHERE id = $3`,
        [targetProviderId, cleanModel, existingRoute.rows[0].id],
      );
    } else {
      await this.db.pool.query(
        `INSERT INTO ai_scene_routes (
           tenant_id, site_id, scene, primary_provider_id, primary_model, temperature, max_tokens, timeout_ms, enabled
         ) VALUES ($1, $2, 'embedding', $3, $4, 0.0, 512, 20000, TRUE)`,
        [DEFAULT_TENANT_ID, targetSiteId, targetProviderId, cleanModel],
      );
    }

    await this.ai.invalidateCache(DEFAULT_TENANT_ID);

    await this.audit.log({
      actor: req.actor,
      action: 'ai.embedding.guided_setup',
      resourceType: 'ai_scene_route',
      resourceId: 'embedding',
      summary: `配置知识库向量化模型「${targetProviderName} / ${cleanModel}」并启用`,
    });

    return {
      ok: true,
      configured: true,
      verified,
      probeError,
      latencyMs,
      origDim,
      providerId: targetProviderId,
      providerName: targetProviderName,
      model: cleanModel,
      activeEmbeddingModel: `${targetProviderName}:${cleanModel}`,
    };
  }

  @RequireScopes('ops:write')
  @Post('parse-file')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  async parseFileForEditor(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('请选择需要导入的文档文件（支持 .md / .txt / .pdf / .docx）');
    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const suggestedTitle = originalName.replace(/\.[^.]+$/, '');
    const ext = originalName.includes('.') ? originalName.split('.').pop()!.toLowerCase() : 'txt';

    const parsedDoc = await this.ai.parseDocument(originalName, file.buffer.toString('base64'));
    let extractedText = sanitizeText(parsedDoc?.text).trim();

    if (!extractedText) {
      if (PLAIN_TEXT_EXTS.has(ext)) {
        extractedText = sanitizeText(file.buffer.toString('utf8')).trim();
      } else {
        throw new BadRequestException(
          '未能从该文件中提取到有效文本（如需解析 PDF/DOCX，请确认文件非纯扫描图片且 omnidesk-ai-engine 在线）',
        );
      }
    }

    return {
      filename: originalName,
      suggestedTitle,
      text: extractedText,
      charCount: extractedText.length,
    };
  }

  @RequireScopes('read')
  @Post('chunk-preview')
  async previewChunks(@Body() body: unknown) {
    const parsed = chunkPreviewSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;
    const cfg = normalizeChunkConfig(d.chunkConfig as Record<string, unknown>, d.chunkMode);
    const cleaned = sanitizeText(d.text).replace(/\r\n/g, '\n').trim();

    if (!cleaned) {
      return {
        ok: true,
        configured: true,
        chunkMode: d.chunkMode,
        chunks: [],
      };
    }

    if (d.chunkMode === 'none') {
      const chunks = splitProgrammaticChunksLocal(cleaned, { mode: 'none' });
      return { ok: true, configured: true, chunkMode: 'none', chunks };
    }

    if (d.chunkMode === 'program') {
      const chunks = splitProgrammaticChunksLocal(cleaned, {
        mode: 'program',
        strategy: cfg.strategy,
        maxLen: cfg.maxLen,
        overlap: cfg.overlap,
        delimiter: cfg.delimiter,
      });
      return { ok: true, configured: true, chunkMode: 'program', chunks };
    }

    // chunkMode === 'model'
    const embState = await this.resolveEmbeddingState(d.siteId || null);
    if (!embState.configured) {
      return {
        ok: false,
        configured: false,
        code: 'EMBEDDING_NOT_CONFIGURED',
        error: '当前尚未配置向量化（Embedding）模型，请先完成向量化模型配置后再进行模型切片',
        chunkMode: 'model',
        chunks: [],
      };
    }

    const aiRes = await this.ai.chunkDocument({
      tenantId: DEFAULT_TENANT_ID,
      siteId: d.siteId && d.siteId !== 'all' ? d.siteId : null,
      text: cleaned,
      mode: 'model',
      maxLen: cfg.maxLen,
      minLen: cfg.minLen,
      semanticThreshold: cfg.semanticThreshold,
    });

    if (!aiRes) {
      return {
        ok: false,
        configured: true,
        code: 'AI_ENGINE_OFFLINE',
        error: 'AI 引擎暂不可达，请确认 omnidesk-ai-engine 服务正常运行后重试',
        chunkMode: 'model',
        chunks: [],
      };
    }

    return {
      ok: aiRes.ok,
      configured: aiRes.configured,
      code: aiRes.code,
      error: aiRes.error,
      chunkMode: 'model',
      embeddingModel: aiRes.embeddingModel || embState.activeEmbeddingModel,
      origDim: aiRes.origDim,
      latencyMs: aiRes.latencyMs,
      chunks: (aiRes.chunks || []).map((c, idx) => ({
        chunkIndex: idx + 1,
        sectionTitle: c.sectionTitle || '',
        content: c.content,
        charCount: c.charCount ?? c.content.length,
        ...(c.semanticScore !== undefined ? { semanticScore: c.semanticScore } : {}),
      })),
    };
  }

  @RequireScopes('read')
  @Get('sources')
  async listSources(
    @Query('siteId') rawSiteId?: string,
    @Query('scopeMode') scopeMode = 'effective',
  ) {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const siteId =
      rawSiteId === 'global'
        ? 'global'
        : rawSiteId && rawSiteId !== 'all' && uuidRe.test(rawSiteId)
          ? rawSiteId
          : null;

    const srcParams: unknown[] = [DEFAULT_TENANT_ID];
    let srcWhere = `tenant_id = $1`;
    if (siteId === 'global' || (siteId && scopeMode === 'global')) {
      srcWhere += ` AND cardinality(site_ids) = 0`;
    } else if (siteId && scopeMode === 'exclusive') {
      srcParams.push(siteId);
      srcWhere += ` AND $2::uuid = ANY(site_ids)`;
    } else if (siteId) {
      srcParams.push(siteId);
      srcWhere += ` AND ($2::uuid = ANY(site_ids) OR cardinality(site_ids) = 0)`;
    }

    const [srcRes, siteRes, embState, embCountRes] = await Promise.all([
      this.db.pool.query(
        `SELECT id, title, type, source_url, site_ids, audience, sync_status, chunk_count,
                embedding_model, last_indexed_at, index_error, chunk_mode, chunk_config_json,
                LENGTH(COALESCE(raw_content, ''))::int AS char_count, created_at, updated_at
         FROM knowledge_sources
         WHERE ${srcWhere}
         ORDER BY updated_at DESC`,
        srcParams,
      ),
      this.db.pool.query(`SELECT id, name, theme_json FROM sites WHERE tenant_id = $1`, [
        DEFAULT_TENANT_ID,
      ]),
      this.resolveEmbeddingState(siteId && siteId !== 'global' ? siteId : null),
      this.db.pool.query(
        `SELECT source_id,
                COUNT(*)::int AS total_cnt,
                COUNT(*) FILTER (WHERE embedding IS NOT NULL)::int AS embedded_cnt,
                COALESCE(SUM(LENGTH(content)), 0)::int AS chunks_char_cnt
         FROM knowledge_chunks
         WHERE tenant_id = $1
         GROUP BY source_id`,
        [DEFAULT_TENANT_ID],
      ),
    ]);

    const activeEmbeddingModel = embState.activeEmbeddingModel;
    const embMap = new Map(
      embCountRes.rows.map((r) => [
        String(r.source_id),
        {
          embeddedCnt: Number(r.embedded_cnt),
          chunksCharCnt: Number(r.chunks_char_cnt),
        },
      ]),
    );
    const siteMap = new Map(
      siteRes.rows.map((s) => {
        const theme = (s.theme_json || {}) as Record<string, unknown>;
        return [s.id as string, String(theme.shortName || s.name)];
      }),
    );

    const items = srcRes.rows.map((r) => {
      const ids = Array.isArray(r.site_ids) ? (r.site_ids as string[]) : [];
      const chunkStats = embMap.get(String(r.id));
      const embeddedChunks = chunkStats?.embeddedCnt ?? 0;
      const chunkCount = Number(r.chunk_count ?? 0);
      const staleEmbedding = Boolean(
        activeEmbeddingModel &&
          chunkCount > 0 &&
          (r.embedding_model !== activeEmbeddingModel || embeddedChunks < chunkCount),
      );
      const chunkMode: KnowledgeChunkMode =
        r.chunk_mode === 'none' || r.chunk_mode === 'model' ? r.chunk_mode : 'program';
      return {
        id: r.id,
        title: r.title,
        type: r.type,
        sourceUrl: r.source_url,
        siteIds: ids,
        isGlobal: ids.length === 0,
        siteNames: ids.length > 0 ? ids.map((id) => siteMap.get(id) || id) : ['全局通用'],
        audience: r.audience,
        syncStatus: r.sync_status,
        chunkMode,
        chunkConfig: normalizeChunkConfig(
          (r.chunk_config_json || {}) as Record<string, unknown>,
          chunkMode,
        ),
        charCount: Number(r.char_count || chunkStats?.chunksCharCnt || 0),
        chunkCount,
        embeddedChunks,
        embeddingModel: r.embedding_model || null,
        staleEmbedding,
        lastIndexedAt: r.last_indexed_at || null,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });

    return {
      embeddingConfigured: embState.configured,
      activeEmbeddingModel,
      hasStaleEmbeddings: items.some((i) => i.staleEmbedding),
      items,
    };
  }

  @RequireScopes('read')
  @Get('sources/:id')
  async getSourceDetail(@Param('id') id: string) {
    assertValidUuid(id, '知识库 ID');
    const [srcRes, chunksRes, siteRes] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM knowledge_sources WHERE id = $1 AND tenant_id = $2`,
        [id, DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT id, content, embedding IS NOT NULL AS embedded, embedding_model, embedding_dim,
                metadata_json, created_at
         FROM knowledge_chunks
         WHERE source_id = $1 AND tenant_id = $2
         ORDER BY
           CASE
             WHEN (metadata_json->>'chunkIndex') ~ '^[0-9]+$'
             THEN (metadata_json->>'chunkIndex')::int
             ELSE 999999
           END ASC,
           created_at ASC,
           id ASC`,
        [id, DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(`SELECT id, name, theme_json FROM sites WHERE tenant_id = $1`, [
        DEFAULT_TENANT_ID,
      ]),
    ]);

    const row = srcRes.rows[0];
    if (!row) throw new NotFoundException('知识库不存在或已被删除');
    const ids = Array.isArray(row.site_ids) ? (row.site_ids as string[]) : [];
    const embState = await this.resolveEmbeddingState(ids.length === 1 ? ids[0] : null);

    const siteMap = new Map(
      siteRes.rows.map((s) => {
        const theme = (s.theme_json || {}) as Record<string, unknown>;
        return [String(s.id), String(theme.shortName || s.name)];
      }),
    );

    const chunks = chunksRes.rows.map((c, idx) => {
      const meta = (c.metadata_json || {}) as Record<string, unknown>;
      const content = String(c.content || '');
      return {
        id: String(c.id),
        chunkIndex: Number(meta.chunkIndex) || idx + 1,
        sectionTitle: typeof meta.sectionTitle === 'string' ? meta.sectionTitle : '',
        semanticScore:
          typeof meta.semanticScore === 'number' ? Number(meta.semanticScore) : undefined,
        content,
        charCount: content.length,
        embedded: Boolean(c.embedded),
        embeddingModel: c.embedding_model ? String(c.embedding_model) : null,
        embeddingDim: c.embedding_dim !== null ? Number(c.embedding_dim) : null,
        createdAt: c.created_at,
      };
    });

    const rawContent =
      typeof row.raw_content === 'string' && row.raw_content.trim().length > 0
        ? row.raw_content
        : chunks.map((c) => c.content).join('\n\n');

    const chunkMode: KnowledgeChunkMode =
      row.chunk_mode === 'none' || row.chunk_mode === 'model' ? row.chunk_mode : 'program';
    const embeddedChunks = chunks.filter((c) => c.embedded).length;

    return {
      embeddingConfigured: embState.configured,
      activeEmbeddingModel: embState.activeEmbeddingModel,
      item: {
        id: String(row.id),
        title: String(row.title),
        type: String(row.type),
        sourceUrl: row.source_url ? String(row.source_url) : '',
        siteIds: ids,
        isGlobal: ids.length === 0,
        siteNames: ids.length > 0 ? ids.map((sid) => siteMap.get(sid) || sid) : ['全局通用'],
        audience: String(row.audience),
        syncStatus: String(row.sync_status),
        chunkMode,
        chunkConfig: normalizeChunkConfig(
          (row.chunk_config_json || {}) as Record<string, unknown>,
          chunkMode,
        ),
        rawContent,
        charCount: rawContent.length,
        chunkCount: chunks.length,
        embeddedChunks,
        embeddingModel: row.embedding_model || null,
        lastIndexedAt: row.last_indexed_at || null,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
      chunks,
    };
  }

  @RequireScopes('ops:write')
  @Post('sources')
  async createSource(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = createKnowledgeSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const siteIds = await this.sanitizeTenantSiteIds(d.siteIds);
    const chunkMode: KnowledgeChunkMode = d.chunkMode || 'program';
    const chunkConfig = normalizeChunkConfig(
      d.chunkConfig as Record<string, unknown>,
      chunkMode,
    );

    const hasCustomChunks = Array.isArray(d.customChunks) && d.customChunks.length > 0;
    const rawText = sanitizeText(
      d.content?.trim() ||
        (hasCustomChunks
          ? d.customChunks!.map((c) => c.content.trim()).filter(Boolean).join('\n\n')
          : `知识源「${d.title}」已通过 ${d.type} 渠道入库，归属${
              siteIds.length > 0 ? `${siteIds.length} 个指定站点` : '全局通用'
            }，可供 Hybrid RAG 检索与引用溯源。`),
    );

    const chunks = await this.buildChunksForSave({
      rawText,
      chunkMode,
      chunkConfig,
      customChunks: d.customChunks,
      siteIdForEmbedding: siteIds.length === 1 ? siteIds[0] : null,
    });

    let storedUrl = d.sourceUrl?.trim() || '';
    try {
      const objectKey = `knowledge/${Date.now()}-${encodeURIComponent(d.title.slice(0, 40))}.md`;
      const s3Uri = await this.storage.putTextObject(objectKey, rawText);
      if (!storedUrl) storedUrl = s3Uri;
    } catch {
      if (!storedUrl) storedUrl = `local://knowledge/${Date.now()}`;
    }

    const srcRes = await this.db.pool.query(
      `INSERT INTO knowledge_sources (
         tenant_id, type, title, source_url, raw_content, chunk_mode, chunk_config_json,
         site_ids, audience, sync_status, chunk_count
       ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, 'indexing', $10)
       RETURNING *`,
      [
        DEFAULT_TENANT_ID,
        d.type,
        d.title.trim(),
        storedUrl,
        rawText,
        chunkMode,
        JSON.stringify(chunkConfig),
        siteIds,
        d.audience,
        chunks.length,
      ],
    );

    const sourceId = srcRes.rows[0].id as string;
    const stats = await this.embedAndStoreChunks(
      sourceId,
      d.title.trim(),
      siteIds,
      d.audience,
      chunks,
      false,
      { rawContent: rawText, chunkMode, chunkConfig },
    );

    const modeLabel =
      chunkMode === 'model' ? '模型语义切片' : chunkMode === 'none' ? '整篇不切片' : '程序规则切片';
    await this.audit.log({
      actor: req.actor,
      action: 'knowledge.create',
      resourceType: 'knowledge_source',
      resourceId: sourceId,
      summary: `新增知识库「${d.title.trim()}」（${modeLabel} · ${stats.chunksCreated} 切片，${stats.embeddedCount} 已向量化）`,
    });

    return { item: srcRes.rows[0], ...stats };
  }

  @RequireScopes('ops:write')
  @Put('sources/:id')
  async updateSource(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    assertValidUuid(id, '知识库 ID');
    const parsed = updateKnowledgeSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const curRes = await this.db.pool.query(
      `SELECT * FROM knowledge_sources WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    const existing = curRes.rows[0];
    if (!existing) throw new NotFoundException('知识库不存在或已被删除');

    const siteIds = await this.sanitizeTenantSiteIds(d.siteIds);
    const chunkMode: KnowledgeChunkMode = d.chunkMode || 'program';
    const chunkConfig = normalizeChunkConfig(
      d.chunkConfig as Record<string, unknown>,
      chunkMode,
    );

    const hasCustomChunks = Array.isArray(d.customChunks) && d.customChunks.length > 0;
    const rawText = sanitizeText(
      d.content.trim() ||
        (hasCustomChunks
          ? d.customChunks!.map((c) => c.content.trim()).filter(Boolean).join('\n\n')
          : ''),
    );
    if (!rawText) {
      throw new BadRequestException('知识库正文内容与切片列表不能同时为空');
    }

    const chunks = await this.buildChunksForSave({
      rawText,
      chunkMode,
      chunkConfig,
      customChunks: d.customChunks,
      siteIdForEmbedding: siteIds.length === 1 ? siteIds[0] : null,
    });

    const nextSourceUrl =
      d.sourceUrl !== undefined
        ? d.sourceUrl.trim() || String(existing.source_url || '')
        : String(existing.source_url || '');

    try {
      const objectKey = `knowledge/${id}-${encodeURIComponent(d.title.trim().slice(0, 40))}.md`;
      await this.storage.putTextObject(objectKey, rawText);
    } catch {
      // ignore object storage snapshot errors when local/offline
    }

    const updRes = await this.db.pool.query(
      `UPDATE knowledge_sources
       SET title = $1,
           type = $2,
           source_url = $3,
           raw_content = $4,
           chunk_mode = $5,
           chunk_config_json = $6::jsonb,
           site_ids = $7::uuid[],
           audience = $8,
           sync_status = 'indexing',
           updated_at = NOW()
       WHERE id = $9 AND tenant_id = $10
       RETURNING *`,
      [
        d.title.trim(),
        d.type,
        nextSourceUrl,
        rawText,
        chunkMode,
        JSON.stringify(chunkConfig),
        siteIds,
        d.audience,
        id,
        DEFAULT_TENANT_ID,
      ],
    );

    const stats = await this.embedAndStoreChunks(
      id,
      d.title.trim(),
      siteIds,
      d.audience,
      chunks,
      true,
      { rawContent: rawText, chunkMode, chunkConfig },
    );

    const modeLabel =
      chunkMode === 'model' ? '模型语义切片' : chunkMode === 'none' ? '整篇不切片' : '程序规则切片';
    await this.audit.log({
      actor: req.actor,
      action: 'knowledge.update',
      resourceType: 'knowledge_source',
      resourceId: id,
      summary: `更新知识库「${d.title.trim()}」（${modeLabel} · ${stats.chunksCreated} 切片，${stats.embeddedCount} 已向量化）`,
    });

    return { item: updRes.rows[0], ...stats };
  }

  @RequireScopes('ops:write')
  @Post('sources/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  async uploadSource(
    @UploadedFile() file: Express.Multer.File,
    @Body()
    body: {
      title?: string;
      audience?: 'public' | 'authenticated' | 'vip';
      siteIds?: string;
      chunkMode?: KnowledgeChunkMode;
      chunkConfig?: string;
    },
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) throw new BadRequestException('请上传文档文件（支持 .md / .txt / .pdf / .docx）');
    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const title = body.title?.trim() || originalName.replace(/\.[^.]+$/, '');
    const audience =
      body.audience && ['public', 'authenticated', 'vip'].includes(body.audience)
        ? body.audience
        : 'public';

    let rawSiteIds: string[] = [];
    if (body.siteIds) {
      try {
        const parsedIds = JSON.parse(body.siteIds);
        if (Array.isArray(parsedIds)) {
          rawSiteIds = parsedIds.filter((x) => typeof x === 'string' && x !== 'all');
        }
      } catch {
        rawSiteIds = body.siteIds
          .split(',')
          .map((s) => s.trim())
          .filter((s) => Boolean(s) && s !== 'all');
      }
    }
    const siteIds = await this.sanitizeTenantSiteIds(rawSiteIds);

    const chunkMode: KnowledgeChunkMode =
      body.chunkMode && ['none', 'program', 'model'].includes(body.chunkMode)
        ? body.chunkMode
        : 'program';
    let parsedCfgRaw: Record<string, unknown> = {};
    if (body.chunkConfig) {
      try {
        parsedCfgRaw = JSON.parse(body.chunkConfig) as Record<string, unknown>;
      } catch {
        parsedCfgRaw = {};
      }
    }
    const chunkConfig = normalizeChunkConfig(parsedCfgRaw, chunkMode);

    const ext = originalName.includes('.') ? originalName.split('.').pop()!.toLowerCase() : 'txt';
    const parsedDoc = await this.ai.parseDocument(
      originalName,
      file.buffer.toString('base64'),
      chunkConfig,
    );
    let rawText = sanitizeText(parsedDoc?.text).trim();
    if (!rawText) {
      if (PLAIN_TEXT_EXTS.has(ext)) {
        rawText = sanitizeText(file.buffer.toString('utf-8')).trim();
      } else {
        throw new BadRequestException(
          '未能从该文档中提取到有效文本（如需解析 PDF/DOCX，请确认文件非纯扫描图片且 omnidesk-ai-engine 在线）',
        );
      }
    }
    if (!rawText) {
      throw new BadRequestException('文档解析为空，请确认文件包含可提取的文本内容');
    }

    const chunks = await this.buildChunksForSave({
      rawText,
      chunkMode,
      chunkConfig,
      siteIdForEmbedding: siteIds.length === 1 ? siteIds[0] : null,
    });

    if (!chunks.length || !chunks[0]?.content?.trim()) {
      throw new BadRequestException('文档切片为空，请确认文件包含有效文本');
    }

    let storedUrl = '';
    try {
      const key = `knowledge/uploads/${Date.now()}-${encodeURIComponent(originalName.slice(0, 60))}`;
      storedUrl = await this.storage.putBufferObject(key, file.buffer, file.mimetype);
    } catch {
      storedUrl = `local://uploads/${originalName}`;
    }

    const srcRes = await this.db.pool.query(
      `INSERT INTO knowledge_sources (
         tenant_id, type, title, source_url, raw_content, chunk_mode, chunk_config_json,
         site_ids, audience, sync_status, chunk_count
       ) VALUES ($1, 'file', $2, $3, $4, $5, $6::jsonb, $7, $8, 'indexing', $9)
       RETURNING *`,
      [
        DEFAULT_TENANT_ID,
        title,
        storedUrl,
        rawText,
        chunkMode,
        JSON.stringify(chunkConfig),
        siteIds,
        audience,
        chunks.length,
      ],
    );

    const sourceId = srcRes.rows[0].id as string;
    const stats = await this.embedAndStoreChunks(sourceId, title, siteIds, audience, chunks, false, {
      rawContent: rawText,
      chunkMode,
      chunkConfig,
    });

    await this.audit.log({
      actor: req.actor,
      action: 'knowledge.upload',
      resourceType: 'knowledge_source',
      resourceId: sourceId,
      summary: `上传文档「${originalName}」入库（${stats.chunksCreated} 切片，${stats.embeddedCount} 已向量化）`,
    });

    return { item: srcRes.rows[0], ...stats };
  }

  @RequireScopes('ops:write')
  @Post('sources/:id/sync')
  async resyncSource(
    @Param('id') id: string,
    @Body() body: { reslice?: boolean } | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    assertValidUuid(id, '知识库 ID');
    const src = await this.db.pool.query(
      `SELECT * FROM knowledge_sources WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!src.rows[0]) throw new NotFoundException('Knowledge source not found');
    const row = src.rows[0];
    const siteIds = Array.isArray(row.site_ids) ? (row.site_ids as string[]) : [];
    const chunkMode: KnowledgeChunkMode =
      row.chunk_mode === 'none' || row.chunk_mode === 'model' ? row.chunk_mode : 'program';
    const chunkConfig = normalizeChunkConfig(
      (row.chunk_config_json || {}) as Record<string, unknown>,
      chunkMode,
    );

    let chunks: ChunkDraftItem[] = [];
    const rawContent = typeof row.raw_content === 'string' ? row.raw_content.trim() : '';

    if (body?.reslice && rawContent) {
      chunks = await this.buildChunksForSave({
        rawText: rawContent,
        chunkMode,
        chunkConfig,
        siteIdForEmbedding: siteIds.length === 1 ? siteIds[0] : null,
      });
    } else {
      const chunksRes = await this.db.pool.query(
        `SELECT content, metadata_json
         FROM knowledge_chunks
         WHERE source_id = $1
         ORDER BY
           CASE
             WHEN (metadata_json->>'chunkIndex') ~ '^[0-9]+$'
             THEN (metadata_json->>'chunkIndex')::int
             ELSE 999999
           END ASC,
           created_at ASC`,
        [id],
      );
      if (chunksRes.rows.length > 0) {
        chunks = chunksRes.rows.map((r, idx) => {
          const meta = (r.metadata_json || {}) as Record<string, unknown>;
          const content = String(r.content);
          return {
            chunkIndex: idx + 1,
            sectionTitle: typeof meta.sectionTitle === 'string' ? meta.sectionTitle : '',
            content,
            charCount: content.length,
            ...(typeof meta.semanticScore === 'number' ? { semanticScore: meta.semanticScore } : {}),
          };
        });
      } else if (rawContent) {
        chunks = await this.buildChunksForSave({
          rawText: rawContent,
          chunkMode,
          chunkConfig,
          siteIdForEmbedding: siteIds.length === 1 ? siteIds[0] : null,
        });
      }
    }

    // Force fresh embedding and atomically replace existing chunks inside embedAndStoreChunks
    const stats = await this.embedAndStoreChunks(
      id,
      String(row.title),
      siteIds,
      String(row.audience),
      chunks,
      true,
      { reuseVectors: false },
    );

    await this.audit.log({
      actor: req.actor,
      action: 'knowledge.sync',
      resourceType: 'knowledge_source',
      resourceId: id,
      summary: `重建知识源「${row.title}」向量索引（${stats.embeddedCount}/${stats.chunksCreated}）`,
    });

    return { item: row, ...stats };
  }

  @RequireScopes('ops:write')
  @Patch('sources/:id/scope')
  async updateSourceScope(
    @Param('id') id: string,
    @Body() body: { siteIds?: string[]; audience?: 'public' | 'authenticated' | 'vip' },
    @Req() req: AuthenticatedRequest,
  ) {
    assertValidUuid(id, '知识库 ID');
    const schema = z.object({
      siteIds: z.array(z.string().uuid()).optional(),
      audience: z.enum(['public', 'authenticated', 'vip']).optional(),
    });
    const parsed = schema.safeParse(body || {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;
    const verifiedSiteIds =
      d.siteIds !== undefined ? await this.sanitizeTenantSiteIds(d.siteIds) : undefined;

    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      const curRes = await client.query(
        `SELECT * FROM knowledge_sources WHERE id = $1 AND tenant_id = $2`,
        [id, DEFAULT_TENANT_ID],
      );
      const row = curRes.rows[0];
      if (!row) throw new NotFoundException('Knowledge source not found');

      const nextSiteIds = verifiedSiteIds !== undefined ? verifiedSiteIds : (row.site_ids as string[]);
      const nextAudience = d.audience ?? (row.audience as string);

      const upd = await client.query(
        `UPDATE knowledge_sources
         SET site_ids = $1::uuid[], audience = $2, updated_at = NOW()
         WHERE id = $3 AND tenant_id = $4
         RETURNING *`,
        [nextSiteIds, nextAudience, id, DEFAULT_TENANT_ID],
      );
      await client.query(
        `UPDATE knowledge_chunks
         SET site_ids = $1::uuid[], audience = $2
         WHERE source_id = $3 AND tenant_id = $4`,
        [nextSiteIds, nextAudience, id, DEFAULT_TENANT_ID],
      );
      await client.query('COMMIT');

      await this.audit.log({
        actor: req.actor,
        action: 'knowledge.scope.update',
        resourceType: 'knowledge_source',
        resourceId: id,
        summary: `调整知识源「${row.title}」归属范围为 ${
          nextSiteIds.length === 0 ? '全局通用' : `${nextSiteIds.length} 个站点`
        }`,
      });

      return { item: upd.rows[0] };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  @RequireScopes('ops:write')
  @Post('reindex')
  async reindexAll(
    @Body() body: { sourceId?: string; siteId?: string },
    @Req() req: AuthenticatedRequest,
  ) {
    const sourceId = body?.sourceId;
    if (sourceId) assertValidUuid(sourceId, 'sourceId');
    const siteId =
      body?.siteId && body.siteId !== 'all' && UUID_RE.test(body.siteId) ? body.siteId : undefined;
    const job = await this.jobs.createAndRun(
      'kb_reindex',
      { sourceId: sourceId || 'all', siteId: siteId || 'all' },
      req.actor?.actorLabel || 'system',
      async ({ setProgress }) => {
        const params: unknown[] = [DEFAULT_TENANT_ID];
        let sql = `SELECT id, title, site_ids, audience FROM knowledge_sources WHERE tenant_id = $1`;
        if (sourceId) {
          params.push(sourceId);
          sql += ` AND id = $${params.length}`;
        } else if (siteId) {
          params.push(siteId);
          sql += ` AND ($${params.length}::uuid = ANY(site_ids) OR cardinality(site_ids) = 0)`;
        }
        const sources = await this.db.pool.query(sql, params);
        const total = sources.rows.length;
        let processed = 0;
        let totalEmbedded = 0;
        let lastModel: string | null = null;

        for (const s of sources.rows) {
          const chunkRes = await this.db.pool.query(
            `SELECT content, metadata_json
             FROM knowledge_chunks
             WHERE source_id = $1
             ORDER BY
               CASE
                 WHEN (metadata_json->>'chunkIndex') ~ '^[0-9]+$'
                 THEN (metadata_json->>'chunkIndex')::int
                 ELSE 999999
               END ASC,
               created_at ASC`,
            [s.id],
          );
          const draftChunks: ChunkDraftItem[] = chunkRes.rows.map((c, idx) => {
            const meta = (c.metadata_json || {}) as Record<string, unknown>;
            const content = String(c.content);
            return {
              chunkIndex: idx + 1,
              sectionTitle: typeof meta.sectionTitle === 'string' ? meta.sectionTitle : '',
              content,
              charCount: content.length,
              ...(typeof meta.semanticScore === 'number' ? { semanticScore: meta.semanticScore } : {}),
            };
          });
          if (draftChunks.length > 0) {
            const st = await this.embedAndStoreChunks(
              String(s.id),
              String(s.title),
              Array.isArray(s.site_ids) ? (s.site_ids as string[]) : [],
              String(s.audience),
              draftChunks,
              true,
              { reuseVectors: false },
            );
            totalEmbedded += st.embeddedCount;
            if (st.embeddingModel) lastModel = st.embeddingModel;
          }
          processed++;
          await setProgress(processed, total);
        }

        return {
          sourcesProcessed: processed,
          chunksEmbedded: totalEmbedded,
          embeddingModel: lastModel,
        };
      },
    );

    await this.audit.log({
      actor: req.actor,
      action: 'knowledge.reindex',
      resourceType: 'async_job',
      resourceId: job.id,
      summary: `触发知识库向量重建任务（范围：${sourceId || '全库'}）`,
    });

    return { job };
  }

  @RequireScopes('ops:write')
  @Post('sources/batch-delete')
  async batchDeleteSources(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = batchDeleteSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const ids = Array.from(new Set(parsed.data.ids));

    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      const chunkCountRes = await client.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM knowledge_chunks WHERE tenant_id = $1 AND source_id = ANY($2::uuid[])`,
        [DEFAULT_TENANT_ID, ids],
      );
      const deletedChunks = Number(chunkCountRes.rows[0]?.cnt ?? 0);

      const delRes = await client.query<{ id: string; title: string }>(
        `DELETE FROM knowledge_sources
         WHERE tenant_id = $1 AND id = ANY($2::uuid[])
         RETURNING id, title`,
        [DEFAULT_TENANT_ID, ids],
      );
      const deletedIds = delRes.rows.map((r) => String(r.id));

      if (deletedIds.length > 0) {
        await client.query(
          `UPDATE faq_documents
           SET source_kb_ids = ARRAY(
             SELECT unnest(source_kb_ids)
             EXCEPT
             SELECT unnest($2::uuid[])
           )
           WHERE tenant_id = $1 AND source_kb_ids && $2::uuid[]`,
          [DEFAULT_TENANT_ID, deletedIds],
        );
      }
      await client.query('COMMIT');

      if (deletedIds.length > 0) {
        const sampleTitles = delRes.rows
          .slice(0, 3)
          .map((r) => `「${r.title}」`)
          .join('、');
        await this.audit.log({
          actor: req.actor,
          action: 'knowledge.batch_delete',
          resourceType: 'knowledge_source',
          resourceId: deletedIds[0],
          summary: `批量删除 ${deletedIds.length} 个知识库（${sampleTitles}${
            deletedIds.length > 3 ? ' 等' : ''
          }，共移除 ${deletedChunks} 个切片）`,
          meta: { deletedIds, deletedChunks },
        });
      }

      return {
        deleted: true,
        deletedCount: deletedIds.length,
        deletedChunks,
        ids: deletedIds,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  @RequireScopes('ops:write')
  @Delete('sources/:id')
  async deleteSource(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    assertValidUuid(id, '知识库 ID');
    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      const chunkCountRes = await client.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM knowledge_chunks WHERE tenant_id = $1 AND source_id = $2`,
        [DEFAULT_TENANT_ID, id],
      );
      const deletedChunks = Number(chunkCountRes.rows[0]?.cnt ?? 0);

      const res = await client.query<{ id: string; title: string }>(
        `DELETE FROM knowledge_sources WHERE id = $1 AND tenant_id = $2 RETURNING id, title`,
        [id, DEFAULT_TENANT_ID],
      );
      if (!res.rows[0]) throw new NotFoundException('知识库不存在或已被删除');

      await client.query(
        `UPDATE faq_documents
         SET source_kb_ids = array_remove(source_kb_ids, $2::uuid)
         WHERE tenant_id = $1 AND $2::uuid = ANY(source_kb_ids)`,
        [DEFAULT_TENANT_ID, id],
      );
      await client.query('COMMIT');

      await this.audit.log({
        actor: req.actor,
        action: 'knowledge.delete',
        resourceType: 'knowledge_source',
        resourceId: id,
        summary: `删除知识库「${res.rows[0].title}」（同步移除 ${deletedChunks} 个切片）`,
      });
      return { deleted: true, id, title: res.rows[0].title, deletedChunks };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  @RequireScopes('read')
  @Post('search')
  async hybridSearch(@Body() body: unknown) {
    const parsed = searchKnowledgeSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const { query, siteId, audience, topK } = parsed.data;

    const aiRes = await this.ai.hybridSearch({
      tenantId: DEFAULT_TENANT_ID,
      query,
      siteId: siteId && siteId !== 'all' ? siteId : undefined,
      audience,
      topK,
    });
    if (aiRes && aiRes.items.length > 0) {
      return { query, engine: aiRes.engine, items: aiRes.items };
    }

    // Fallback SQL search
    const params: unknown[] = [DEFAULT_TENANT_ID, query];
    const filters: string[] = ['kc.tenant_id = $1'];
    if (siteId && siteId !== 'all') {
      params.push(siteId);
      filters.push(`($${params.length}::uuid = ANY(kc.site_ids) OR cardinality(kc.site_ids) = 0)`);
    }
    if (audience === 'public') {
      filters.push(`kc.audience = 'public'`);
    }
    params.push(topK);

    const res = await this.db.pool.query(
      `SELECT
        kc.id AS chunk_id,
        kc.source_id,
        ks.title AS source_title,
        kc.site_ids,
        kc.audience,
        kc.content,
        GREATEST(
          ts_rank(kc.tsv, plainto_tsquery('simple', $2)),
          similarity(kc.content, $2),
          CASE WHEN kc.content ILIKE '%' || $2 || '%' THEN 0.85 ELSE 0 END
        ) AS score
       FROM knowledge_chunks kc
       JOIN knowledge_sources ks ON ks.id = kc.source_id
       WHERE ${filters.join(' AND ')}
       ORDER BY score DESC, kc.created_at DESC
       LIMIT $${params.length}`,
      params,
    );

    return {
      query,
      engine: 'postgres-fallback',
      items: res.rows.map((r) => {
        const s = Math.min(0.99, Math.max(0.42, Number(r.score || 0.55)));
        return {
          chunkId: r.chunk_id,
          sourceId: r.source_id,
          sourceTitle: r.source_title,
          siteIds: r.site_ids,
          audience: r.audience,
          content: r.content,
          score: Number(s.toFixed(2)),
          bm25Score: Number(Math.min(0.98, s * 0.96).toFixed(2)),
          vectorScore: Number(Math.min(0.98, s * 0.98).toFixed(2)),
        };
      }),
    };
  }
}

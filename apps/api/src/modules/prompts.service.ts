import { Injectable } from '@nestjs/common';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import {
  AgentPromptProfile,
  normalizePromptCategory,
  normalizePromptVariables,
  type PromptCategory,
  type PromptVariablesConfig,
} from '../lib/prompt-defaults.js';

export interface FormattedAgentPrompt {
  id: string;
  name: string;
  slug: string;
  category: PromptCategory;
  description: string;
  siteIds: string[];
  isGlobal: boolean;
  siteNames: string[];
  boundSiteIds: string[];
  boundSiteNames: string[];
  isDefault: boolean;
  isBuiltin: boolean;
  enabled: boolean;
  version: number;
  rolePrompt: string;
  knowledgePrompt: string;
  leadGuidePrompt: string;
  guardrailPrompt: string;
  outputStylePrompt: string;
  variables: PromptVariablesConfig;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class PromptsService {
  constructor(private readonly db: DatabaseService) {}

  toProfile(row: Record<string, unknown>): AgentPromptProfile {
    const category = normalizePromptCategory(row.category);
    return {
      id: String(row.id),
      name: String(row.name || '默认提示词'),
      slug: String(row.slug || ''),
      category,
      description: String(row.description || ''),
      version: Number(row.version ?? 1),
      rolePrompt: String(row.role_prompt || ''),
      knowledgePrompt: String(row.knowledge_prompt || ''),
      leadGuidePrompt: String(row.lead_guide_prompt || ''),
      guardrailPrompt: String(row.guardrail_prompt || ''),
      outputStylePrompt: String(row.output_style_prompt || ''),
      variables: normalizePromptVariables(row.variables_json, category),
    };
  }

  formatRow(
    row: Record<string, unknown>,
    siteNameMap: Map<string, string>,
    boundSitesByPrompt: Map<string, Array<{ id: string; name: string }>>,
  ): FormattedAgentPrompt {
    const id = String(row.id);
    const category = normalizePromptCategory(row.category);
    const siteIds = Array.isArray(row.site_ids) ? (row.site_ids as string[]) : [];
    const boundSites = boundSitesByPrompt.get(id) || [];
    return {
      id,
      name: String(row.name || ''),
      slug: String(row.slug || ''),
      category,
      description: String(row.description || ''),
      siteIds,
      isGlobal: siteIds.length === 0,
      siteNames: siteIds.length > 0 ? siteIds.map((sid) => siteNameMap.get(sid) || sid) : ['全局通用'],
      boundSiteIds: boundSites.map((s) => s.id),
      boundSiteNames: boundSites.map((s) => s.name),
      isDefault: Boolean(row.is_default),
      isBuiltin: Boolean(row.is_builtin),
      enabled: Boolean(row.enabled),
      version: Number(row.version ?? 1),
      rolePrompt: String(row.role_prompt || ''),
      knowledgePrompt: String(row.knowledge_prompt || ''),
      leadGuidePrompt: String(row.lead_guide_prompt || ''),
      guardrailPrompt: String(row.guardrail_prompt || ''),
      outputStylePrompt: String(row.output_style_prompt || ''),
      variables: normalizePromptVariables(row.variables_json, category),
      updatedBy: String(row.updated_by || 'system'),
      createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
      updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
    };
  }

  /**
   * Resolves the effective active prompt for a given site:
   * 1) Explicit `sites.prompt_id` (if enabled)
   * 2) Site-scoped enabled prompt (`siteId = ANY(site_ids)`)
   * 3) Tenant default enabled prompt (`is_default = TRUE`)
   * 4) Any enabled global prompt as fallback
   */
  async resolveEffectivePromptForSite(
    siteId: string,
    explicitPromptId?: string | null,
    queryable?: { query: (text: string, values?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> },
  ): Promise<{ profile: AgentPromptProfile | null; source: 'site_bound' | 'site_scoped' | 'tenant_default' | 'fallback' | 'none' }> {
    const runner = queryable || this.db.pool;
    if (explicitPromptId) {
      const boundRes = await runner.query(
        `SELECT * FROM agent_prompts WHERE id = $1 AND tenant_id = $2 AND enabled = TRUE LIMIT 1`,
        [explicitPromptId, DEFAULT_TENANT_ID],
      );
      if (boundRes.rows[0]) {
        return { profile: this.toProfile(boundRes.rows[0]), source: 'site_bound' };
      }
    }

    const scopedRes = await runner.query(
      `SELECT * FROM agent_prompts
       WHERE tenant_id = $1 AND enabled = TRUE AND $2::uuid = ANY(site_ids)
       ORDER BY is_default DESC, updated_at DESC
       LIMIT 1`,
      [DEFAULT_TENANT_ID, siteId],
    );
    if (scopedRes.rows[0]) {
      return { profile: this.toProfile(scopedRes.rows[0]), source: 'site_scoped' };
    }

    const defaultRes = await runner.query(
      `SELECT * FROM agent_prompts
       WHERE tenant_id = $1 AND enabled = TRUE AND is_default = TRUE
       ORDER BY updated_at DESC
       LIMIT 1`,
      [DEFAULT_TENANT_ID],
    );
    if (defaultRes.rows[0]) {
      return { profile: this.toProfile(defaultRes.rows[0]), source: 'tenant_default' };
    }

    const anyRes = await runner.query(
      `SELECT * FROM agent_prompts
       WHERE tenant_id = $1 AND enabled = TRUE AND cardinality(site_ids) = 0
       ORDER BY created_at ASC
       LIMIT 1`,
      [DEFAULT_TENANT_ID],
    );
    if (anyRes.rows[0]) {
      return { profile: this.toProfile(anyRes.rows[0]), source: 'fallback' };
    }

    return { profile: null, source: 'none' };
  }

  async resolveRuntimeReadiness(siteId?: string | null): Promise<{
    llmReady: boolean;
    activeProviderName: string | null;
    activeModel: string | null;
    routeBound: boolean;
    autoFallbackProvider: boolean;
    enabledProvidersCount: number;
    kbSourcesCount: number;
    publishedFaqsCount: number;
  }> {
    const [providersRes, routesRes, kbRes, faqRes] = await Promise.all([
      this.db.pool.query(
        `SELECT id, name, provider_type, base_url, api_key_enc, models_json, enabled, health_status
         FROM ai_providers
         WHERE tenant_id = $1
         ORDER BY CASE WHEN health_status = 'healthy' THEN 0 ELSE 1 END, created_at ASC`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT scene, site_id, primary_provider_id, primary_model, fallback_provider_id, fallback_model, enabled
         FROM ai_scene_routes
         WHERE tenant_id = $1 AND scene = 'chat_reply'
           AND (site_id IS NULL ${siteId ? 'OR site_id = $2::uuid' : ''})
         ORDER BY site_id NULLS LAST`,
        siteId ? [DEFAULT_TENANT_ID, siteId] : [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        siteId
          ? `SELECT COUNT(*)::int AS cnt FROM knowledge_sources
             WHERE tenant_id = $1 AND ($2::uuid = ANY(site_ids) OR cardinality(site_ids) = 0)`
          : `SELECT COUNT(*)::int AS cnt FROM knowledge_sources WHERE tenant_id = $1`,
        siteId ? [DEFAULT_TENANT_ID, siteId] : [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        siteId
          ? `SELECT COUNT(*)::int AS cnt FROM faq_documents
             WHERE tenant_id = $1 AND status = 'published' AND (site_id = $2::uuid OR site_id IS NULL)`
          : `SELECT COUNT(*)::int AS cnt FROM faq_documents WHERE tenant_id = $1 AND status = 'published'`,
        siteId ? [DEFAULT_TENANT_ID, siteId] : [DEFAULT_TENANT_ID],
      ),
    ]);

    const isProviderCallable = (p: Record<string, unknown> | undefined | null): boolean => {
      if (!p || !Boolean(p.enabled) || !String(p.base_url || '').trim()) return false;
      const pType = String(p.provider_type || 'openai_compatible');
      if ((pType === 'anthropic' || pType === 'gemini') && !String(p.api_key_enc || '').trim()) {
        return false;
      }
      return true;
    };

    const enabledProviders = providersRes.rows.filter((p) => Boolean(p.enabled));
    const callableProviders = enabledProviders.filter((p) => isProviderCallable(p));
    const providerMap = new Map(callableProviders.map((p) => [String(p.id), p]));
    const route = routesRes.rows[0] || null;
    const routeEnabled = route ? Boolean(route.enabled) : true;

    let llmReady = false;
    let activeProviderName: string | null = null;
    let activeModel: string | null = null;
    let routeBound = false;
    let autoFallbackProvider = false;

    if (routeEnabled && route) {
      const prim = route.primary_provider_id ? providerMap.get(String(route.primary_provider_id)) : null;
      if (prim && route.primary_model) {
        llmReady = true;
        routeBound = true;
        activeProviderName = String(prim.name);
        activeModel = String(route.primary_model);
      } else {
        const fb = route.fallback_provider_id ? providerMap.get(String(route.fallback_provider_id)) : null;
        if (fb && route.fallback_model) {
          llmReady = true;
          routeBound = true;
          activeProviderName = String(fb.name);
          activeModel = String(route.fallback_model);
        }
      }
    }

    if (routeEnabled && !llmReady && callableProviders.length > 0) {
      for (const p of callableProviders) {
        const models = Array.isArray(p.models_json)
          ? (p.models_json as Array<{ id?: string; capabilities?: string[] }>)
          : [];
        const chatModel = models.find((m) => {
          const caps = Array.isArray(m.capabilities) && m.capabilities.length > 0 ? m.capabilities : ['chat'];
          return Boolean(m.id) && caps.includes('chat');
        })?.id;
        if (chatModel) {
          llmReady = true;
          autoFallbackProvider = true;
          activeProviderName = String(p.name);
          activeModel = String(chatModel);
          break;
        }
      }
    }

    if (routeEnabled && !llmReady && (process.env.LLM_API_KEY || process.env.OPENAI_API_KEY)) {
      llmReady = true;
      activeProviderName = 'ENV_DEFAULT';
      activeModel = process.env.LLM_MODEL || 'gpt-4o-mini';
    }

    return {
      llmReady,
      activeProviderName,
      activeModel,
      routeBound,
      autoFallbackProvider,
      enabledProvidersCount: enabledProviders.length,
      kbSourcesCount: Number(kbRes.rows[0]?.cnt ?? 0),
      publishedFaqsCount: Number(faqRes.rows[0]?.cnt ?? 0),
    };
  }
}

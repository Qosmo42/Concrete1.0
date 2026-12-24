import { Injectable } from '@nestjs/common';

export interface AiReplyPayload {
  tenantId: string;
  siteId: string;
  siteName: string;
  conversationId: string;
  message: string;
  hmacVerified: boolean;
  currentUrl?: string;
  history?: Array<{ sender: string; content: string }>;
  procedures?: Array<{
    name: string;
    triggerDesc: string;
    stepsMd: string;
    requireAuth: boolean;
    guardrailSummary: string;
    toolNames: string[];
  }>;
  policy: {
    routerModel: string;
    reasonerModel: string;
    confidenceThreshold: number;
    refundCapCny: number;
    supervisorEnabled: boolean;
  };
  chatMode?: 'service' | 'marketing' | 'hybrid';
  marketingConfig?: Record<string, unknown>;
  promptProfile?: Record<string, unknown> | null;
  leadCaptured?: boolean;
  detectedLeadNow?: { phone?: string; wechat?: string } | null;
  turnCount?: number;
}

export interface AiReplyResult {
  reply: string;
  confidence: number;
  sentiment: string;
  handoff: boolean;
  handoffReason?: string | null;
  summary: string;
  copilotSuggestion: string;
  citations: Array<{ title: string; score: number }>;
  toolCalls: Array<{ name: string; args: string; result: string; status: string }>;
  engineMode: string;
  followups?: string[];
  showLeadCard?: boolean;
  detectedLead?: { phone?: string; wechat?: string } | null;
  personaName?: string;
  personaTitle?: string;
  promptId?: string | null;
  promptName?: string | null;
  promptVersion?: number | null;
  kbHitCount?: number;
}

export interface PromptTestPayload extends AiReplyPayload {
  dryRunOnly?: boolean;
}

export interface PromptTestResult extends AiReplyResult {
  compiledSystemPrompt: string;
  ragEngine: string;
  ragHits: Array<{
    chunkId: string;
    sourceId: string;
    sourceTitle: string;
    content: string;
    score: number;
    sourceType?: string;
  }>;
  llmConfigured: boolean;
  activeModel?: string | null;
  activeProviderName?: string | null;
  latencyMs: number;
}

export interface HybridSearchResultItem {
  chunkId: string;
  sourceId: string;
  sourceTitle: string;
  siteIds: string[];
  audience: string;
  content: string;
  score: number;
  bm25Score: number;
  vectorScore: number;
}

export interface ConversationAnalysisResult {
  summary: string;
  intentCategory: string;
  tags: string[];
  sentiment: string;
  accuracyScore: number;
  toneScore: number;
  complianceScore: number;
  resolved: boolean;
  knowledgeGapTopic: string | null;
  suggestedFaqQuestion: string | null;
  reasoning: string;
  analysisMode: string;
}

export interface GeneratedFaqItem {
  question: string;
  similarQuestions: string[];
  answer: string;
  duplicateChunkId: string | null;
  duplicateScore: number;
}

export interface FaqAnalyzeCandidate {
  id: string;
  slug: string;
  question: string;
  similarity: number;
  version: number;
  status: string;
}

export interface FaqAnalyzeTopicResult {
  extractedQuestion: string;
  matchedKeywords: string[];
  matchedKeywordIds: string[];
  candidateFaqs: FaqAnalyzeCandidate[];
  decision: 'create' | 'update' | 'skip';
  decisionReason: string;
  targetFaqId: string | null;
  question?: string;
  summary?: string;
  answerMd?: string;
  category?: string;
  changeSummary?: string;
  confidence: number;
  audience: 'public' | 'authenticated' | 'vip';
  sourceKbIds: string[];
  engineMode: string;
}

export interface FaqAnalyzeResponse {
  mode: string;
  engineMode: string;
  topicCount: number;
  items: FaqAnalyzeTopicResult[];
}

export interface LeadCleanPayload {
  tenantId: string;
  siteId?: string | null;
  siteName: string;
  rawText?: string;
  rawForm?: Record<string, unknown>;
  messages?: Array<{ senderType?: string; sender?: string; content: string; internalNote?: boolean }>;
  existingLead?: Record<string, unknown>;
  customFieldDefs?: Array<{
    key: string;
    label: string;
    type?: string;
    options?: string[];
    required?: boolean;
    extractionHint?: string;
  }>;
}

export interface LeadCleanResult {
  phone: string;
  wechat: string;
  name: string;
  company: string;
  email: string;
  city: string;
  budget: string;
  intentSummary: string;
  intentLevel: 'A' | 'B' | 'C';
  leadScore: number;
  tags: string[];
  customFields: Record<string, string>;
  cleanStatus: 'cleaned' | 'needs_review' | 'invalid';
  confidence: number;
  cleanNotes: string;
  cleanMode: string;
}

export type LeadAttributionType =
  | 'human_closer_win'
  | 'agent_persuaded'
  | 'spontaneous_high_intent';

export interface LeadInsightAnalyzeResult {
  attributionType: LeadAttributionType;
  buyerCoreIntent: string;
  convertedAtTurn: number;
  winningUtterance: string;
  visitorTriggerQuote: string;
  effectiveHook: string;
  objectionResolved: string;
  tacticTags: string[];
  coachingTakeaway: string;
  confidence: number;
  engineMode: string;
}

export interface ProposedPromptPatchItem {
  targetScope: 'agent_prompt' | 'site_marketing';
  targetField: string;
  patchMode: 'append_snippet' | 'replace_section' | 'update_value';
  title: string;
  diagnosisSummary: string;
  expectedImpact: string;
  beforeValue: string;
  suggestedValue: string;
  snippetOnly: string;
  replayTestMessage: string;
  fingerprint: string;
  confidence: number;
  engineMode: string;
}

@Injectable()
export class AiClientService {
  private readonly baseUrl: string;
  private readonly internalToken: string;

  constructor() {
    this.baseUrl = (process.env.AI_ENGINE_URL || 'http://127.0.0.1:8100').replace(/\/+$/, '');
    this.internalToken =
      process.env.INTERNAL_API_TOKEN || 'omnidesk_dev_internal_token_replace_in_prod';
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'X-Internal-Token': this.internalToken,
    };
  }

  async health(): Promise<{ status: string; mode?: string; version?: string }> {
    try {
      const res = await fetch(`${this.baseUrl}/health`, { signal: AbortSignal.timeout(2500) });
      if (!res.ok) return { status: 'degraded' };
      return (await res.json()) as { status: string; mode?: string; version?: string };
    } catch {
      return { status: 'offline' };
    }
  }

  async invalidateCache(tenantId?: string): Promise<void> {
    try {
      await fetch(`${this.baseUrl}/v1/runtime/cache/invalidate`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ tenantId: tenantId || null }),
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      // Ignore if ai-engine is momentarily restarting
    }
  }

  async testProvider(tenantId: string, providerId: string, testModel?: string): Promise<{
    ok: boolean;
    latencyMs?: number;
    sample?: string;
    modelCount?: number;
    error?: string;
  }> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/runtime/test-provider`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ tenantId, providerId, testModel: testModel || null }),
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) {
        return (await res.json()) as {
          ok: boolean;
          latencyMs?: number;
          sample?: string;
          modelCount?: number;
          error?: string;
        };
      }
      return { ok: false, error: `AI Engine HTTP ${res.status}` };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'AI Engine unreachable' };
    }
  }

  async fetchModels(tenantId: string, providerId: string): Promise<{
    ok: boolean;
    models: Array<{ id: string; label: string; capabilities: string[] }>;
    error?: string;
  }> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/runtime/fetch-models`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ tenantId, providerId }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        return (await res.json()) as {
          ok: boolean;
          models: Array<{ id: string; label: string; capabilities: string[] }>;
          error?: string;
        };
      }
      return { ok: false, models: [], error: `AI Engine HTTP ${res.status}` };
    } catch (err) {
      return {
        ok: false,
        models: [],
        error: err instanceof Error ? err.message : 'AI Engine unreachable',
      };
    }
  }

  async parseDocument(
    filename: string,
    contentBase64: string,
    opts?: { strategy?: string; maxLen?: number; overlap?: number; delimiter?: string },
  ): Promise<{
    text: string;
    chunks: Array<{ chunkIndex: number; sectionTitle: string; content: string; charCount?: number }>;
  } | null> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/documents/parse`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          filename,
          contentBase64,
          strategy: opts?.strategy || 'heading_paragraph',
          maxLen: opts?.maxLen ?? 460,
          overlap: opts?.overlap ?? 60,
          delimiter: opts?.delimiter ?? '\n\n',
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) {
        return (await res.json()) as {
          text: string;
          chunks: Array<{ chunkIndex: number; sectionTitle: string; content: string; charCount?: number }>;
        };
      }
    } catch {
      // fallback in controller
    }
    return null;
  }

  async chunkDocument(payload: {
    tenantId: string;
    siteId?: string | null;
    text: string;
    mode: 'none' | 'program' | 'model';
    strategy?: string;
    maxLen?: number;
    minLen?: number;
    overlap?: number;
    delimiter?: string;
    semanticThreshold?: number;
  }): Promise<{
    ok: boolean;
    configured: boolean;
    mode: string;
    code?: string;
    error?: string;
    embeddingModel?: string | null;
    origDim?: number;
    latencyMs?: number;
    chunks: Array<{
      chunkIndex: number;
      sectionTitle: string;
      content: string;
      charCount?: number;
      semanticScore?: number;
    }>;
  } | null> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/documents/chunk`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          tenantId: payload.tenantId,
          siteId: payload.siteId || null,
          text: payload.text,
          mode: payload.mode,
          strategy: payload.strategy || 'heading_paragraph',
          maxLen: payload.maxLen ?? (payload.mode === 'model' ? 520 : 460),
          minLen: payload.minLen ?? 80,
          overlap: payload.overlap ?? 60,
          delimiter: payload.delimiter ?? '\n\n',
          semanticThreshold: payload.semanticThreshold ?? 0.72,
        }),
        signal: AbortSignal.timeout(45000),
      });
      if (res.ok) {
        return (await res.json()) as {
          ok: boolean;
          configured: boolean;
          mode: string;
          code?: string;
          error?: string;
          embeddingModel?: string | null;
          origDim?: number;
          latencyMs?: number;
          chunks: Array<{
            chunkIndex: number;
            sectionTitle: string;
            content: string;
            charCount?: number;
            semanticScore?: number;
          }>;
        };
      }
    } catch {
      // fallback in controller
    }
    return null;
  }

  async testEmbedding(payload: {
    tenantId: string;
    providerId?: string | null;
    model?: string | null;
    siteId?: string | null;
  }): Promise<{
    ok: boolean;
    configured?: boolean;
    latencyMs?: number;
    providerId?: string;
    providerName?: string;
    model?: string;
    fullModel?: string;
    origDim?: number;
    normalizedDim?: number;
    error?: string;
  }> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/runtime/test-embedding`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          tenantId: payload.tenantId,
          providerId: payload.providerId || null,
          model: payload.model || null,
          siteId: payload.siteId || null,
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        return (await res.json()) as {
          ok: boolean;
          configured?: boolean;
          latencyMs?: number;
          providerId?: string;
          providerName?: string;
          model?: string;
          fullModel?: string;
          origDim?: number;
          normalizedDim?: number;
          error?: string;
        };
      }
      return { ok: false, error: `AI Engine HTTP ${res.status}` };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'AI 引擎暂不可达，请确认 omnidesk-ai-engine 服务正常运行',
      };
    }
  }

  async embedTexts(
    tenantId: string,
    texts: string[],
    siteId?: string,
  ): Promise<{
    configured: boolean;
    vectors: number[][];
    model: string | null;
    origDim: number;
  } | null> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/embeddings`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ tenantId, texts, siteId: siteId || null }),
        signal: AbortSignal.timeout(45000),
      });
      if (res.ok) {
        return (await res.json()) as {
          configured: boolean;
          vectors: number[][];
          model: string | null;
          origDim: number;
        };
      }
    } catch {
      // fallback
    }
    return null;
  }

  async generateReply(payload: AiReplyPayload): Promise<AiReplyResult> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/chat/respond`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) {
        return (await res.json()) as AiReplyResult;
      }
    } catch {
      // Fallback handled below when AI engine is restarting
    }

    return {
      reply:
        '您好，我已经收到您的问题了！当前顾问正在为您接入处理，您也可以先留下手机号或补充一下具体情况，我们马上为您跟进解答。',
      confidence: 0.6,
      sentiment: '平和',
      handoff: true,
      handoffReason: 'AI 引擎临时降级兜底，已自动转接人工坐席',
      summary: `访客在 ${payload.siteName} 提问：${payload.message.slice(0, 60)}`,
      copilotSuggestion: '您好，已看到您刚才的问题，我现在为您直接核实处理。',
      citations: [],
      toolCalls: [],
      engineMode: 'api-fallback',
      followups: ['预约专属顾问免费沟通', '了解一下核心服务流程'],
      showLeadCard: payload.chatMode !== 'service' && !payload.leadCaptured,
      detectedLead: null,
    };
  }

  async streamReply(payload: AiReplyPayload): Promise<Response | null> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/chat/stream`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(45000),
      });
      if (res.ok && res.body) {
        return res;
      }
    } catch {
      // handled by caller fallback
    }
    return null;
  }

  async testPrompt(payload: PromptTestPayload): Promise<PromptTestResult> {
    const start = Date.now();
    try {
      const res = await fetch(`${this.baseUrl}/v1/prompts/test`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(45000),
      });
      if (res.ok) {
        return (await res.json()) as PromptTestResult;
      }
    } catch {
      // fallback below
    }
    return {
      reply: 'AI 引擎暂不可达，请确认 omnidesk-ai-engine 服务正常运行后重试。',
      confidence: 0,
      sentiment: '平和',
      handoff: false,
      handoffReason: null,
      summary: '',
      copilotSuggestion: '',
      citations: [],
      toolCalls: [],
      engineMode: 'ai-engine-offline',
      followups: [],
      showLeadCard: false,
      detectedLead: null,
      compiledSystemPrompt: '（AI 引擎暂未响应，无法实时编译系统提示词）',
      ragEngine: 'offline',
      ragHits: [],
      llmConfigured: false,
      activeModel: null,
      activeProviderName: null,
      latencyMs: Date.now() - start,
    };
  }

  async generateCopilot(payload: {
    tenantId: string;
    siteId: string;
    conversationId: string;
    history: Array<{ sender: string; content: string }>;
  }): Promise<{ suggestion: string; citations: Array<{ title: string; score: number }>; model?: string }> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/copilot/suggest`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) {
        return (await res.json()) as {
          suggestion: string;
          citations: Array<{ title: string; score: number }>;
          model?: string;
        };
      }
    } catch {
      // fallback
    }
    return {
      suggestion:
        '您好，感谢耐心等待。我已经调取了您当前会话的上下文记录，正在为您核实最新处理进度，请稍候片刻。',
      citations: [],
      model: 'api-fallback',
    };
  }

  async hybridSearch(payload: {
    tenantId: string;
    query: string;
    siteId?: string;
    audience?: string;
    topK?: number;
  }): Promise<{ engine: string; items: HybridSearchResultItem[] } | null> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/rag/search`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const data = (await res.json()) as { engine?: string; items: HybridSearchResultItem[] };
        return { engine: data.engine || 'ai-engine-hybrid', items: data.items };
      }
    } catch {
      // fall back to SQL search in NestJS service
    }
    return null;
  }

  async analyzeConversation(payload: {
    tenantId: string;
    siteId?: string;
    siteName: string;
    conversationId: string;
    messages: Array<{
      senderType: string;
      content: string;
      confidence?: number | null;
      internalNote?: boolean;
    }>;
  }): Promise<ConversationAnalysisResult> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/analyze/conversation`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) {
        return (await res.json()) as ConversationAnalysisResult;
      }
    } catch {
      // fallback
    }
    return {
      summary: `${payload.siteName} 会话已归档（AI 引擎暂不可达，使用基线评估）。`,
      intentCategory: '常规咨询',
      tags: ['待复核'],
      sentiment: '平和',
      accuracyScore: 88,
      toneScore: 92,
      complianceScore: 96,
      resolved: true,
      knowledgeGapTopic: null,
      suggestedFaqQuestion: null,
      reasoning: 'AI 分析引擎降级兜底结果',
      analysisMode: 'api-fallback',
    };
  }

  async generateFaqFromSource(payload: {
    tenantId: string;
    sourceId: string;
    sourceTitle: string;
    chunks: string[];
    count: number;
  }): Promise<{ mode: string; items: GeneratedFaqItem[] }> {
    const res = await fetch(`${this.baseUrl}/v1/faq/generate-from-source`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) {
      throw new Error(`AI FAQ generation failed: HTTP ${res.status}`);
    }
    return (await res.json()) as { mode: string; items: GeneratedFaqItem[] };
  }

  async mineFaqFromConversations(payload: {
    tenantId: string;
    transcripts: Array<{
      conversationId: string;
      knowledgeGapTopic?: string | null;
      messages: Array<{ senderType: string; content: string; internalNote?: boolean }>;
    }>;
    maxItems: number;
  }): Promise<{ mode: string; items: GeneratedFaqItem[] }> {
    const res = await fetch(`${this.baseUrl}/v1/faq/mine-from-conversations`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) {
      throw new Error(`AI FAQ mining failed: HTTP ${res.status}`);
    }
    return (await res.json()) as { mode: string; items: GeneratedFaqItem[] };
  }

  async analyzeForFaq(payload: {
    tenantId: string;
    siteId?: string | null;
    siteName: string;
    mode: 'conversation' | 'question' | 'keyword_gap';
    conversationId?: string;
    buyerConverted?: boolean;
    messages?: Array<{ sender: string; content: string }>;
    questionText?: string;
    keywordText?: string;
    keywordCategory?: string;
    keywordHint?: string;
    policy: {
      duplicateSimilarityThreshold: number;
      autoPublishConfidence: number;
    };
  }): Promise<FaqAnalyzeResponse | null> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/faq/analyze`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        return (await res.json()) as FaqAnalyzeResponse;
      }
    } catch {
      // handled by caller fallback
    }
    return null;
  }

  async cleanLead(payload: LeadCleanPayload): Promise<LeadCleanResult | null> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/leads/clean`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        return (await res.json()) as LeadCleanResult;
      }
    } catch {
      // fallback handled by LeadsService
    }
    return null;
  }

  async analyzeLeadInsight(payload: {
    tenantId: string;
    siteId?: string | null;
    siteName: string;
    conversationId: string;
    messages: Array<{ sender: string; content: string; leadCardShown?: boolean }>;
    leadMeta: {
      captureChannel: string;
      intentLevel: string;
      leadScore: number;
      intentSummary: string;
      leadObjectionHit: boolean;
      visitorTurnCount: number;
      resolvedBy?: string | null;
    };
    currentValueHook?: string;
  }): Promise<LeadInsightAnalyzeResult | null> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/evolution/lead-insight`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) {
        return (await res.json()) as LeadInsightAnalyzeResult;
      }
    } catch {
      // fallback handled in EvolutionService
    }
    return null;
  }

  async proposePromptPatches(payload: {
    tenantId: string;
    siteId?: string | null;
    siteName: string;
    chatMode: string;
    currentPrompt: Record<string, unknown>;
    currentMarketing: Record<string, unknown>;
    positiveInsights: Array<Record<string, unknown>>;
    negativeSamples: Array<Record<string, unknown>>;
    rejectedFingerprints: string[];
    maxProposals?: number;
  }): Promise<{ engineMode: string; items: ProposedPromptPatchItem[] } | null> {
    try {
      const res = await fetch(`${this.baseUrl}/v1/evolution/propose-patches`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(45000),
      });
      if (res.ok) {
        return (await res.json()) as { engineMode: string; items: ProposedPromptPatchItem[] };
      }
    } catch {
      // fallback handled in EvolutionService
    }
    return null;
  }
}

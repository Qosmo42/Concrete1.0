const TOKEN_KEY = 'omnidesk_admin_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((init?.headers as Record<string, string>) || {}),
  };

  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers,
  });

  if (res.status === 401) {
    setStoredToken(null);
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.href = `/login?next=${next}`;
    }
    throw new Error('请先登录管理后台');
  }

  if (!res.ok) {
    const errText = await res.text();
    try {
      const parsed = JSON.parse(errText) as { message?: string | string[] };
      const msg = Array.isArray(parsed.message) ? parsed.message.join('; ') : parsed.message;
      throw new Error(msg || `HTTP ${res.status}`);
    } catch (e) {
      if (e instanceof Error && e.message && !e.message.startsWith('Unexpected')) throw e;
      throw new Error(errText || `HTTP ${res.status}`);
    }
  }
  return res.json() as Promise<T>;
}

export async function downloadWithAuth(url: string, fallbackFilename: string): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(url, {
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(`下载失败 (HTTP ${res.status})`);
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const match = cd.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackFilename;
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objUrl);
}

export interface ActorInfo {
  actorType: string;
  id: string;
  username?: string | null;
  name: string;
  role: string;
  scopes: string[];
}

export interface HealthStatus {
  status: string;
  service: string;
  dependencies: {
    postgres: string;
    redis: string;
    minio: string;
    aiEngine: string;
    aiEngineMode: string;
  };
}

export type ScopeMode = 'effective' | 'exclusive' | 'global';

export type UnconvertedReasonKey =
  | 'objection'
  | 'gap_or_handoff'
  | 'card_ignored'
  | 'no_invite';

export type ConversationLeadFilter =
  | 'all'
  | 'captured'
  | 'unconverted'
  | 'unconverted_objection'
  | 'unconverted_gap_handoff'
  | 'unconverted_card_ignored'
  | 'unconverted_no_invite'
  | 'shallow_bounce'
  | 'active_chat';

export interface UnconvertedRootCauseItem {
  key: UnconvertedReasonKey;
  label: string;
  shortLabel: string;
  color: string;
  count: number;
  sharePct: number;
  prescription: string;
  actionLabel: string;
  actionTarget:
    | 'prompts_objection'
    | 'analytics_or_flow'
    | 'prompts_lead_guide'
    | 'prompts_timing';
}

export interface UnconvertedSampleItem {
  id: string;
  siteId: string;
  siteName: string;
  siteShortName: string;
  siteColor: string;
  chatMode: 'service' | 'marketing' | 'hybrid';
  visitorName: string;
  visitorTurnCount: number;
  leadCardShownCount: number;
  leadCardFirstTurn: number | null;
  reasonKey: UnconvertedReasonKey;
  reasonLabel: string;
  entryChannel: string;
  lastVisitorMessage: string;
  summary: string;
  updatedAt: string;
}

export interface UnconvertedScopeView {
  totalConversations: number;
  convertedCount: number;
  unconvertedCount: number;
  shallowBounceCount: number;
  activeInProgressCount: number;
  engagedCompletedTotal: number;
  unconvertedRatePct: number | null;
  conversionRatePct: number | null;
  prevUnconvertedRatePct: number | null;
  rateDeltaPct: number | null;
  cardShownCompletedTotal: number;
  cardIgnoredTotal: number;
  cardDropRatePct: number | null;
  shallowBounceRatePct: number | null;
  avgTurnsUnconverted: number | null;
  turnDepth: {
    turn1HighIntent: number;
    turn2: number;
    turn3To4: number;
    turn5Plus: number;
  };
  entryComparison: Array<{
    group: 'embedded' | 'standalone';
    label: string;
    engagedTotal: number;
    unconvertedCount: number;
    convertedCount: number;
    unconvertedRatePct: number | null;
  }>;
  reasons: UnconvertedRootCauseItem[];
  recentSamples: UnconvertedSampleItem[];
}

export interface UnconvertedAnalyticsPayload {
  range: string;
  idleThresholdMinutes: number;
  defaultScope: 'marketing' | 'all';
  activeSiteChatMode: 'service' | 'marketing' | 'hybrid' | null;
  marketingSitesCount: number;
  serviceSitesCount: number;
  marketing: UnconvertedScopeView;
  all: UnconvertedScopeView;
}

export interface OverviewResponse {
  activeSiteId?: string | null;
  activeSiteName?: string | null;
  metrics: {
    aiResolutionRate: { value: string; delta: string; tone: string; note: string };
    todaySessions: { value: string; delta: string; tone: string; note: string };
    avgFirstResponse: { value: string; delta: string; tone: string; note: string };
    handoffRate: { value: string; delta: string; tone: string; note: string };
  };
  summaryCounts: {
    pendingHandoff: number;
    totalSites: number;
    totalKnowledgeSources: number;
    totalKnowledgeChunks: number;
    activeProcedures: number;
    aiProviders?: number;
    totalPrompts?: number;
    faqDrafts?: number;
    cliDevices?: number;
    totalUsers?: number;
    totalLeads?: number;
    newLeads?: number;
    unconvertedChats?: number;
    knowledgeGaps?: number;
    tokens7d?: number;
    totalKeywords?: number;
    totalFaqs?: number;
    publishedFaqs?: number;
    pendingFaqReviews?: number;
    pendingPromptProposals?: number;
    leadInsightsCount?: number;
  };
  moduleFlags?: {
    faqModuleEnabled: boolean;
    faqHideMenuWhenDisabled: boolean;
    faqPublicPortalEnabled: boolean;
    faqGlobalHubEnabled: boolean;
    faqDefaultThemeKey: string;
  };
  healthScore?: {
    score: number | null;
    grade: 'S' | 'A' | 'B' | 'C' | null;
    headline: string;
    description: string;
    weakestPillarLabel: string | null;
    subScores: {
      resolution: number | null;
      quality: number | null;
      knowledge: number | null;
      responsiveness: number | null;
    };
    rings: Array<{
      key: string;
      label: string;
      score: number | null;
      color: string;
      detail: string;
    }>;
  };
  conversationBreakdown?: {
    total: number;
    todayTotal: number;
    aiActive: number;
    resolvedAi: number;
    pendingHandoff: number;
    humanActive: number;
    resolvedHuman: number;
    leadCapturedConvs: number;
    avgConfidencePct: number | null;
    totalMessages: number;
    avgMessagesPerConv: number;
    sentiment: {
      positive: number;
      neutral: number;
      negative: number;
    };
  };
  leadFunnel?: {
    totalVisitors: number;
    engagedVisitors?: number;
    totalConversations: number;
    leadsCaptured: number;
    totalLeadsRaw?: number;
    contactedOrBeyond: number;
    qualifiedOrWon: number;
    closedWon: number;
    invalidCount: number;
    avgLeadScore: number | null;
    cleanedAvgLeadScore?: number | null;
    intentLevels: { A: number; B: number; C: number };
    cleanStats: { cleaned: number; pending: number; needsReview: number; invalid: number };
    captureChannels: Array<{ channel: string; label: string; count: number }>;
  };
  qaRadar?: {
    totalEvaluations: number;
    evaluatedConversations?: number;
    gapCount: number;
    benchmark: number;
    dimensions: Array<{ key: string; label: string; value: number | null }>;
  };
  rankings?: {
    intents: Array<{ intent: string; count: number; sharePct: number }>;
    keywords: Array<{
      id: string;
      keyword: string;
      category: string;
      priority: 'high' | 'medium' | 'low';
      hitCount: number;
      coveredFaqCount: number;
      covered: boolean;
    }>;
    knowledgeGaps: Array<{
      topic: string;
      occurrences: number;
      suggestedQuestion: string | null;
    }>;
  };
  knowledgeReadiness?: {
    keywordTotal: number;
    keywordCovered: number;
    keywordCoveragePct: number | null;
    totalKbSources?: number;
    syncedKbSources?: number;
    kbSyncedPct?: number | null;
    totalChunks: number;
    embeddedChunks: number;
    embeddingPct: number | null;
    waffleMetricType?: 'keyword_faq' | 'chunk_embedding' | 'none';
    waffleReadinessPct: number;
    sourcesByType: Array<{ type: string; label: string; count: number; chunks: number }>;
    faqStatus: {
      published: number;
      pendingReview: number;
      draft: number;
      archived: number;
      totalViews: number;
      helpfulYes: number;
      helpfulNo: number;
      helpfulRatePct: number | null;
    };
  };
  aiCenter?: {
    providers: { total: number; enabled: number; healthy: number; error: number; untested: number };
    procedures: { total: number; enabled: number };
    connectors: { total: number; enabled: number };
    configuredRoutes: number;
    totalRoutes: number;
    usageSummary: {
      totalCalls: number;
      totalTokens: number;
      avgLatencyMs: number | null;
      successRatePct: number | null;
      fallbackCalls: number;
      errorCalls: number;
    };
    sceneRoutes: Array<{
      scene: string;
      label: string;
      group: string;
      configured: boolean;
      providerName: string | null;
      model: string | null;
      calls: number;
      tokens: number;
      avgLatencyMs: number;
      errorCalls: number;
      fallbackCalls: number;
    }>;
  };
  activityHeatmap?: {
    slotLabels: string[];
    maxValue: number;
    rows: Array<{
      dayLabel: string;
      cells: Array<{ slot: string; messages: number; conversations: number; total: number }>;
    }>;
  };
  systemPulse?: {
    cliDevicesActive: number;
    adminUsersTotal: number;
    adminUsersActive: number;
    activeReleases: Array<{
      target: string;
      releaseNo: string;
      themeKey: string;
      note: string;
      deployedBy: string;
      createdAt: string;
    }>;
    recentAudits: Array<{
      id: string;
      actorType: string;
      actorLabel: string;
      action: string;
      resourceType: string;
      summary: string;
      createdAt: string;
    }>;
    recentJobs: Array<{
      id: string;
      type: string;
      status: string;
      progressPct: number;
      totalItems: number;
      processedItems: number;
      createdAt: string;
    }>;
  };
  trends: {
    range: string;
    labels: string[];
    aiSolved: number[];
    humanHandoff: number[];
    leadsCaptured?: number[];
    unconvertedChats?: number[];
    unconvertedChatsMarketing?: number[];
    unconvertedChatsAll?: number[];
  };
  unconvertedAnalytics?: UnconvertedAnalyticsPayload;
  sites: Array<{
    id: string;
    name: string;
    shortName: string;
    isDemo?: boolean;
    siteKey: string;
    domain: string;
    themeColor: string;
    status: string;
    chatMode?: 'service' | 'marketing' | 'hybrid';
    todayCount: number;
    liveConversations: number;
    pendingCount: number;
    aiRate: number;
    hasConversations?: boolean;
    avgConfidencePct?: number | null;
    qaAccuracy?: number | null;
    leadsCount?: number;
    convertedConvCount?: number;
    unconvertedCount?: number;
    convConversionRatePct?: number | null;
    faqCount?: number;
    knowledgeCount?: number;
    healthScore?: number | null;
  }>;
}

export type ChatMode = 'service' | 'marketing' | 'hybrid';

export interface QuickActionButton {
  id: string;
  label: string;
  icon: string;
  actionType: 'instant_reply' | 'send_question' | 'open_lead_card' | 'open_link';
  payload: string;
  phoneNumber?: string;
  serviceHours?: string;
  enabled: boolean;
}

export interface LeadCustomField {
  key: string;
  label: string;
  type: 'text' | 'select' | 'number' | 'textarea';
  placeholder?: string;
  options?: string[];
  required?: boolean;
  extractionHint?: string;
}

export interface LeadFormConfig {
  enabled: boolean;
  title: string;
  subtitle: string;
  phoneLabel: string;
  phonePlaceholder: string;
  askName: boolean;
  askWechat: boolean;
  submitText: string;
  privacyNote: string;
  customFields?: LeadCustomField[];
}

export interface MarketingConfig {
  personaName: string;
  personaTitle: string;
  personaAvatar: string;
  personaTone: string;
  valueHook: string;
  slaText: string;
  leadTriggerTiming: 'first_turn' | 'after_answer' | 'intent_or_turn2';
  highIntentKeywords: string[];
  customSystemPrompt: string;
  leadFormConfig: LeadFormConfig;
  quickActions: QuickActionButton[];
  persistVisitorHistory: boolean;
  showCitations: boolean;
}

export interface SiteAssetCounts {
  knowledge: number;
  knowledgeExclusive: number;
  faqs: number;
  faqsExclusive: number;
  faqsPublished?: number;
  keywords: number;
  keywordsExclusive: number;
  conversations: number;
  conversationsToday?: number;
  aiRate?: number | null;
  pendingHandoff: number;
  leads?: number;
  leadsNew?: number;
  visitors?: number;
  procedures: number;
  proceduresExclusive: number;
  connectors: number;
  connectorsExclusive: number;
}

export interface SiteInstallationTelemetry {
  status: 'connected' | 'preview_only' | 'not_installed';
  lastSeenAt: string | null;
  lastOrigin: string | null;
  lastPageUrl: string | null;
  sdkVersion: string | null;
  bootCount: number;
}

export type ChatLaunchMode = 'embedded' | 'standalone_redirect' | 'responsive_hybrid';
export type ChatOpenTarget = 'new_tab' | 'popup_window' | 'same_tab';
export type ChatMobileLaunchMode = 'embedded' | 'same_tab' | 'new_tab';
export type ChatDomainMode = 'platform' | 'custom_domain' | 'custom_url';
export type ChatLayoutMode = 'centered_card' | 'fullscreen';
export type ChatEntryChannel =
  | 'widget_embedded'
  | 'widget_redirect'
  | 'widget_popout'
  | 'standalone_direct'
  | 'faq_portal';

export interface ChatSidebarSlide {
  id: string;
  imageUrl: string;
  caption?: string;
  linkUrl?: string;
}

export interface PlatformChatSettings {
  publicBaseUrl: string;
  cnameTarget: string;
  defaultFooterText: string;
}

export interface SiteChatPageConfig {
  enabled: boolean;
  launchMode: ChatLaunchMode;
  openTarget: ChatOpenTarget;
  mobileLaunchMode: ChatMobileLaunchMode;
  showPopoutButtonInWidget: boolean;
  domainMode: ChatDomainMode;
  customUrl: string;
  allowPlatformPathAccess: boolean;
  forcePrimaryDomain: boolean;
  layoutMode: ChatLayoutMode;
  pageTitle: string;
  headerTitle: string;
  headerColor: string;
  logoUrl: string;
  hotlinePhone: string;
  soundEnabledDefault: boolean;
  showPoweredBy: boolean;
  poweredByText: string;
  showNoticeBanner: boolean;
  noticeText: string;
  showStatusTip: boolean;
  statusTipText: string;
  openingMessage: string;
  showQuickPromptsBar: boolean;
  quickPrompts: string[];
  showInlinePhoneBar: boolean;
  inlinePhonePlaceholder: string;
  inlinePhoneButtonText: string;
  showSidebar: boolean;
  sidebarSlides: ChatSidebarSlide[];
  companyIntro: string;
  wechatQrUrl: string;
  wechatQrCaption: string;
  showSidebarHotline: boolean;
  showSidebarFaqs: boolean;
}

export interface SiteDiagnosticCheck {
  key: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
  actionTab?: 'embed' | 'chatpage' | 'strategy' | 'theme' | 'triggers' | 'faq';
  actionPath?: string;
  actionLabel?: string;
}

export interface SiteDiagnosticsResponse {
  siteId: string;
  siteKey: string;
  status: string;
  hmacEnabled: boolean;
  hasVerifiedFaqDomain: boolean;
  conversationsTotal: number;
  widgetReleaseNo: string | null;
  installation: SiteInstallationTelemetry;
  readinessPct: number;
  checks: SiteDiagnosticCheck[];
  checkedAt: string;
}

export interface SiteItem {
  id: string;
  siteKey: string;
  name: string;
  shortName: string;
  isDemo?: boolean;
  domain: string;
  allowedDomains: string[];
  hmacSecret: string;
  status: 'active' | 'paused';
  chatMode?: ChatMode;
  promptId?: string | null;
  promptName?: string | null;
  effectivePromptName?: string | null;
  effectivePromptSource?: string;
  marketingConfig?: MarketingConfig;
  faqConfig?: import('./faq-types').SiteFaqConfig;
  faqDomains?: import('./faq-types').SiteFaqDomainInfo[];
  primaryFaqDomain?: {
    id: string;
    domain: string;
    protocol: 'http' | 'https';
    verificationStatus: 'pending' | 'verified' | 'failed';
    url: string;
  } | null;
  chatPageConfig?: SiteChatPageConfig;
  chatDomains?: import('./faq-types').SiteFaqDomainInfo[];
  primaryChatDomain?: {
    id: string;
    domain: string;
    protocol: 'http' | 'https';
    verificationStatus: 'pending' | 'verified' | 'failed';
    url: string;
  } | null;
  standaloneChatUrl?: string;
  themeColor: string;
  position: 'right' | 'left';
  brandTitle: string;
  welcome: string;
  quickPrompts: string[];
  spaTracking: boolean;
  hmacEnabled: boolean;
  kbScope: string;
  hostStyle: string;
  routes: Array<{ path: string; title: string }>;
  proactiveRules: Array<{
    id: string;
    path?: string;
    pathPattern?: string;
    dwellSec?: number;
    dwellSeconds?: number;
    message: string;
    enabled: boolean;
  }>;
  installation?: SiteInstallationTelemetry;
  assetCounts?: SiteAssetCounts;
  updatedAt?: string;
}

export interface ConversationSummary {
  id: string;
  siteId: string;
  siteName: string;
  siteShortName: string;
  siteColor: string;
  siteChatMode?: ChatMode | string;
  status: 'ai_active' | 'handoff_pending' | 'human_active' | 'resolved';
  assigneeAgentId: string | null;
  confidence: number;
  sentiment: string;
  summary: string;
  visitorName: string;
  visitorEmail: string;
  hmacVerified: boolean;
  leadCaptured?: boolean;
  convLeadState?: 'converted' | 'unconverted' | 'shallow_bounce' | 'active_chat' | string;
  unconvertedReason?: UnconvertedReasonKey | null;
  unconvertedReasonLabel?: string | null;
  visitorTurnCount?: number;
  aiTurnCount?: number;
  leadCardShownCount?: number;
  leadCardFirstTurn?: number | null;
  highIntentHit?: boolean;
  leadObjectionHit?: boolean;
  lastVisitorMessage?: string;
  entryChannel?: ChatEntryChannel | string;
  visitCount?: number;
  plan: string;
  dwellTime: string;
  currentUrl: string;
  lastMessage: string;
  updatedAt: string;
}

export interface ConversationsListResponse {
  items: ConversationSummary[];
  leadFilterCounts?: Record<ConversationLeadFilter, number>;
}

export interface VisitorHistoryItem {
  id: string;
  status: string;
  summary: string;
  sentiment: string;
  leadCaptured: boolean;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface LeadItem {
  id: string;
  siteId: string;
  siteName: string;
  siteShortName: string;
  siteColor: string;
  conversationId: string | null;
  visitorId: string | null;
  phone: string;
  wechat: string;
  name: string;
  company: string;
  email: string;
  city: string;
  budget: string;
  sourceUrl: string;
  captureChannel:
    | 'inline_card'
    | 'chat_auto_extract'
    | 'quick_button'
    | 'standalone_bar'
    | 'webhook_ingest'
    | 'ai_paste'
    | 'manual'
    | string;
  entryChannel?: ChatEntryChannel | string;
  intentSummary: string;
  intentLevel: 'A' | 'B' | 'C';
  leadScore: number;
  tags: string[];
  customFields: Record<string, string>;
  rawPayload: Record<string, unknown>;
  cleanStatus: 'pending' | 'cleaned' | 'needs_review' | 'invalid';
  aiConfidence: number | null;
  aiCleanedAt: string | null;
  cleanNotes: string;
  cleanMode: string;
  ownerName: string;
  nextFollowUpAt: string | null;
  status: 'new' | 'contacted' | 'qualified' | 'closed' | 'invalid' | string;
  submitCount: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeadsListResponse {
  items: LeadItem[];
  summary: {
    total: number;
    newCount: number;
    contactedCount: number;
    qualifiedCount: number;
    wonCount: number;
    invalidCount?: number;
    highIntentCount?: number;
    cleanedCount?: number;
    pendingCleanCount?: number;
    needsReviewCount?: number;
  };
}

export interface LeadActivityItem {
  id: string;
  activityType: string;
  actorLabel: string;
  summary: string;
  detail: Record<string, unknown>;
  createdAt: string;
}

export interface LeadDetailResponse {
  item: LeadItem;
  leadInsight?: LeadConversationInsight | null;
  customFieldDefs: LeadCustomField[];
  activities: LeadActivityItem[];
}

export interface LeadCleanPreview {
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

export interface ConversationMessage {
  id: string;
  senderType: 'visitor' | 'ai' | 'agent' | 'system';
  content: string;
  citations: Array<{ title: string; score?: number }>;
  toolCalls: Array<{ name: string; args: string; result: string; status?: string }>;
  confidence: number | null;
  internalNote: boolean;
  leadCardShown?: boolean;
  createdAt: string;
}

export interface ConversationQaInfo {
  id: string;
  accuracyScore: number;
  toneScore: number;
  complianceScore: number | null;
  resolved: boolean;
  intentCategory: string | null;
  tags: string[];
  knowledgeGapTopic: string | null;
  suggestedFaqQuestion: string | null;
  reasoning: string | null;
  analysisMode: string;
  createdAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  visitorUid?: string | null;
  unconvertedDiagnosis?: {
    key: UnconvertedReasonKey;
    label: string;
    shortLabel: string;
    color: string;
    prescription: string;
    actionLabel: string;
    actionTarget:
      | 'prompts_objection'
      | 'analytics_or_flow'
      | 'prompts_lead_guide'
      | 'prompts_timing';
  } | null;
  lead?: {
    id: string;
    phone: string;
    wechat: string;
    name: string;
    company?: string;
    city?: string;
    budget?: string;
    intentLevel?: 'A' | 'B' | 'C' | string;
    leadScore?: number;
    tags?: string[];
    customFields?: Record<string, string>;
    cleanStatus?: string;
    cleanNotes?: string;
    status: string;
    captureChannel: string;
    submitCount: number;
    intentSummary: string;
    notes: string;
    updatedAt: string;
  } | null;
  visitorHistory?: VisitorHistoryItem[];
  qaEvaluation?: ConversationQaInfo | null;
  leadInsight?: LeadConversationInsight | null;
  messages: ConversationMessage[];
}

export interface AiPolicy {
  routerModel: string;
  reasonerModel: string;
  confidenceThreshold: number;
  refundCapCny: number;
  supervisorEnabled: boolean;
}

export interface ProcedureItem {
  id: string;
  name: string;
  siteIds: string[];
  isGlobal?: boolean;
  siteNames: string[];
  requireAuth: boolean;
  triggerDesc: string;
  stepsMd: string;
  enabled: boolean;
  guardrailSummary: string;
  hitCount: number;
  toolNames: string[];
}

export interface ConnectorItem {
  id: string;
  name: string;
  type: 'mcp' | 'rest';
  protocolLabel: string;
  endpoint: string;
  authConfig: string;
  timeoutMs: number;
  enabled: boolean;
  siteIds?: string[];
  isGlobal?: boolean;
  siteNames?: string[];
  latencyMs: number | null;
  callsToday: number;
  health: string;
  lastHttpStatus?: number | null;
  lastError?: string | null;
  description: string;
}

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

export interface KnowledgeChunkItem {
  id?: string;
  chunkIndex: number;
  sectionTitle: string;
  content: string;
  charCount: number;
  semanticScore?: number;
  embedded?: boolean;
  embeddingModel?: string | null;
  embeddingDim?: number | null;
  createdAt?: string;
}

export interface KnowledgeSourceItem {
  id: string;
  title: string;
  type: 'sitemap' | 'file' | 'faq' | 'api';
  sourceUrl: string;
  siteIds: string[];
  isGlobal?: boolean;
  siteNames: string[];
  audience: 'public' | 'authenticated' | 'vip';
  syncStatus: string;
  chunkMode?: KnowledgeChunkMode;
  chunkConfig?: KnowledgeChunkConfig;
  charCount?: number;
  chunkCount: number;
  embeddedChunks?: number;
  embeddingModel?: string | null;
  staleEmbedding?: boolean;
  lastIndexedAt?: string | null;
  createdAt?: string;
  updatedAt: string;
}

export interface KnowledgeSourceDetail extends KnowledgeSourceItem {
  rawContent: string;
  chunkMode: KnowledgeChunkMode;
  chunkConfig: KnowledgeChunkConfig;
}

export interface EmbeddingProviderOption {
  id: string;
  name: string;
  providerType: 'openai_compatible' | 'gemini';
  baseUrl: string;
  apiKeyMasked: string;
  hasApiKey: boolean;
  enabled: boolean;
  healthStatus: string;
  lastLatencyMs: number | null;
  models: Array<{ id: string; label: string; capabilities: string[] }>;
  embeddingModels: string[];
}

export interface EmbeddingConfigResponse {
  configured: boolean;
  activeEmbeddingModel: string | null;
  allowPrivateEndpoints?: boolean;
  route: {
    siteId: string | null;
    enabled: boolean;
    providerId: string | null;
    providerName: string | null;
    providerType: string | null;
    baseUrl: string | null;
    apiKeyMasked: string | null;
    model: string | null;
    healthStatus: string | null;
  } | null;
  providers: EmbeddingProviderOption[];
}

export interface EmbeddingSetupResponse {
  ok: boolean;
  configured: boolean;
  verified: boolean;
  probeError: string | null;
  latencyMs: number | null;
  origDim: number | null;
  providerId: string;
  providerName: string;
  model: string;
  activeEmbeddingModel: string;
}

export interface ChunkPreviewResponse {
  ok: boolean;
  configured: boolean;
  code?: string;
  error?: string;
  chunkMode: KnowledgeChunkMode;
  embeddingModel?: string | null;
  origDim?: number;
  latencyMs?: number;
  chunks: KnowledgeChunkItem[];
}

export interface RagChunkHit {
  chunkId: string;
  sourceId: string;
  sourceTitle: string;
  audience: string;
  content: string;
  score: number;
  bm25Score: number;
  vectorScore: number;
}

export interface AiProviderItem {
  id: string;
  name: string;
  providerType: 'openai_compatible' | 'anthropic' | 'gemini';
  baseUrl: string;
  apiKeyMasked: string;
  models: Array<{ id: string; label?: string; capabilities: string[] }>;
  timeoutMs: number;
  maxRetries: number;
  enabled: boolean;
  healthStatus: 'untested' | 'healthy' | 'error';
  lastLatencyMs: number | null;
  lastError: string | null;
  lastTestedAt: string | null;
}

export interface AiSceneRouteItem {
  id: string;
  siteId: string | null;
  isOverride?: boolean;
  scene: string;
  primaryProviderId: string | null;
  primaryProviderName: string | null;
  primaryModel: string | null;
  fallbackProviderId: string | null;
  fallbackProviderName: string | null;
  fallbackModel: string | null;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
  dailyTokenLimit: number | null;
  enabled: boolean;
}

export interface AiUsageResponse {
  range: string;
  summary: {
    totalCalls: number;
    successRatePct: number;
    fallbackCalls: number;
    errorCalls: number;
    totalTokens: number;
    avgLatencyMs: number;
  };
  byScene: Array<{ scene: string; calls: number; tokens: number; avgLatencyMs: number }>;
  recent: Array<{
    id: string;
    scene: string;
    providerName: string;
    model: string;
    totalTokens: number;
    latencyMs: number;
    status: string;
    errorCode: string | null;
    createdAt: string;
  }>;
}

export type PromptCategory = 'hybrid' | 'marketing' | 'service' | 'custom';
export type PhoneGuideLevel = 'gentle' | 'balanced' | 'proactive';
export type PromptLeadTimingOverride = 'inherit' | 'first_turn' | 'after_answer' | 'intent_or_turn2';

export interface PromptVariablesConfig {
  phoneGuideEnabled: boolean;
  phoneGuideLevel: PhoneGuideLevel;
  leadTriggerTiming: PromptLeadTimingOverride;
  maxReplyChars: number;
  objectionHandling: string;
  valueHookOverride?: string;
  slaTextOverride?: string;
  temperature?: number | null;
}

export interface AgentPromptItem {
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

export interface PromptVariableMeta {
  key: string;
  token: string;
  label: string;
  example: string;
}

export interface PromptRuntimeReadiness {
  llmReady: boolean;
  activeProviderName: string | null;
  activeModel: string | null;
  routeBound: boolean;
  autoFallbackProvider: boolean;
  enabledProvidersCount: number;
  kbSourcesCount: number;
  publishedFaqsCount: number;
}

export interface PromptRevisionItem {
  id: string;
  version: number;
  changeNote: string;
  snapshot: Record<string, unknown>;
  createdBy: string;
  createdAt: string;
}

export interface PromptTestResponse {
  reply: string;
  confidence: number;
  sentiment: string;
  handoff: boolean;
  handoffReason?: string | null;
  citations: Array<{ title: string; score: number }>;
  toolCalls: Array<{ name: string; args: string; result: string; status: string }>;
  engineMode: string;
  followups: string[];
  showLeadCard: boolean;
  detectedLead?: { phone?: string; wechat?: string } | null;
  personaName?: string;
  personaTitle?: string;
  promptId?: string | null;
  promptName?: string | null;
  promptVersion?: number | null;
  kbHitCount?: number;
  compiledSystemPrompt: string;
  ragEngine: string;
  ragHits: Array<{
    chunkId: string;
    sourceId: string;
    sourceTitle: string;
    sourceType?: string;
    content: string;
    score: number;
  }>;
  llmConfigured: boolean;
  activeModel?: string | null;
  activeProviderName?: string | null;
  latencyMs: number;
  siteId?: string | null;
  siteName?: string;
  chatMode?: ChatMode;
  readiness?: PromptRuntimeReadiness;
}

export interface FaqCandidateItem {
  id: string;
  siteIds: string[];
  isGlobal?: boolean;
  siteNames?: string[];
  audience: 'public' | 'authenticated' | 'vip';
  question: string;
  similarQuestions: string[];
  answer: string;
  originType: string;
  duplicateScore: number | null;
  status: 'draft' | 'approved' | 'published' | 'rejected';
  publishedSourceId: string | null;
  reviewedBy: string | null;
  createdAt: string;
}

export interface QaReportResponse {
  summary: {
    totalEvaluations: number;
    avgAccuracy: number;
    avgTone: number;
    avgCompliance: number;
    resolutionRatePct: number;
    gapCount: number;
  };
  intents: Array<{ intent: string; count: number }>;
  items: Array<{
    id: string;
    conversationId: string;
    siteName: string;
    visitorName: string;
    accuracyScore: number;
    toneScore: number;
    complianceScore: number | null;
    resolved: boolean;
    intentCategory: string;
    tags: string[];
    summary: string;
    knowledgeGapTopic: string | null;
    suggestedFaqQuestion: string | null;
    reasoning: string | null;
    analysisMode: string;
    createdAt: string;
  }>;
}

export interface KnowledgeGapItem {
  topic: string;
  occurrences: number;
  suggestedQuestion: string | null;
  conversationIds: string[];
  siteIds?: string[];
  siteNames?: string[];
  lastSeenAt: string;
}

export interface CliDeviceItem {
  id: string;
  name: string;
  hostname: string | null;
  platform: string | null;
  tokenPrefix: string;
  scopes: string[];
  status: 'active' | 'revoked';
  lastUsedAt: string | null;
  lastIp: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface PendingPairItem {
  code: string;
  deviceName: string;
  hostname: string | null;
  platform: string | null;
  requestedScopes: string[];
  status: string;
  clientIp: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface WebReleaseItem {
  id: string;
  target: 'console' | 'widget' | 'faq-portal';
  themeKey?: string;
  releaseNo: string;
  sha256: string;
  fileCount: number;
  totalBytes: number;
  note: string;
  gitCommit: string | null;
  isActive: boolean;
  deployedByType: string;
  deployedByLabel: string | null;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  actorType: string;
  actorId?: string | null;
  actorLabel: string;
  action: string;
  category?: 'login' | 'operation';
  resourceType: string;
  resourceId: string | null;
  summary: string;
  meta?: Record<string, unknown>;
  ip: string | null;
  createdAt: string;
}

export interface UserItem {
  id: string;
  username: string;
  name: string;
  role: 'super_admin' | 'ops' | 'agent';
  roleLabel: string;
  status: 'active' | 'disabled';
  scopes: string[];
  isCurrentUser: boolean;
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  lastActiveAt: string | null;
  loginCount: number;
  failedLoginCount: number;
  operationCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface UsersListResponse {
  canManageUsers: boolean;
  summary: {
    totalUsers: number;
    activeUsers: number;
    adminUsers: number;
    regularUsers: number;
    totalLogs: number;
    loginLogs: number;
    operationLogs: number;
  };
  items: UserItem[];
}

export interface AsyncJobItem {
  id: string;
  type: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  progressPct: number;
  totalItems: number;
  processedItems: number;
  result: Record<string, unknown>;
  errorMessage: string | null;
  createdAt: string;
}

export interface SkillMetaResponse {
  skillName: string;
  version: string;
  minCompatibleCliVersion: string;
  serverUrl: string;
  webUrl: string;
  bundleAvailable: boolean;
  cliBundleSha256: string | null;
  downloadPath: string;
}

export type LeadAttributionType =
  | 'human_closer_win'
  | 'agent_persuaded'
  | 'spontaneous_high_intent';

export interface LeadConversationInsight {
  id: string;
  siteId: string;
  siteName: string;
  conversationId: string;
  leadId: string | null;
  attributionType: LeadAttributionType;
  attributionLabel: string;
  buyerCoreIntent: string;
  convertedAtTurn: number;
  winningUtterance: string;
  visitorTriggerQuote: string;
  effectiveHook: string;
  objectionResolved: string;
  tacticTags: string[];
  coachingTakeaway: string;
  extractedFaqCount: number;
  confidence: number;
  engineMode: string;
  usedInProposal: boolean;
  analyzedTurnCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProposalConversionMetrics {
  convertedCount?: number;
  unconvertedCount?: number;
  sampleCount?: number;
  conversionRatePct?: number | null;
  cardConversionPct?: number | null;
  elapsedHours?: number;
  deltaPct?: number | null;
}

export interface PromptOptimizationProposal {
  id: string;
  siteId: string | null;
  siteName: string;
  siteFullName: string;
  promptId: string | null;
  promptName: string | null;
  promptVersion: number | null;
  promptSharedAcrossSites: boolean;
  targetScope: 'agent_prompt' | 'site_marketing';
  targetField: string;
  targetFieldLabel: string;
  patchMode: 'append_snippet' | 'replace_section' | 'update_value' | string;
  title: string;
  diagnosisSummary: string;
  expectedImpact: string;
  beforeValue: string;
  suggestedValue: string;
  snippetOnly: string;
  replayTestMessage: string;
  replayHistory: Array<{ sender: string; content: string }>;
  evidence: {
    positiveCount: number;
    negativeCount: number;
    positiveSamples: Array<{
      insightId: string;
      conversationId: string;
      leadId?: string | null;
      attributionType: LeadAttributionType;
      attributionLabel: string;
      buyerCoreIntent: string;
      convertedAtTurn: number;
      winningUtterance: string;
      effectiveHook: string;
    }>;
    negativeSamples: Array<{
      conversationId: string;
      unconvertedReason: string;
      reasonLabel: string;
      visitorTurns: number;
      lastVisitorMessage: string;
    }>;
  };
  sourceConversationIds: string[];
  confidence: number;
  engineMode: string;
  status: 'pending' | 'applied' | 'rejected' | 'rolled_back';
  appliedValue: string | null;
  canRollback: boolean;
  baselineMetrics: ProposalConversionMetrics;
  postMetrics: ProposalConversionMetrics | null;
  rejectReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EvolutionSummaryResponse {
  proposals: {
    pending: number;
    applied: number;
    rejected: number;
    rolledBack: number;
  };
  insights: {
    total: number;
    humanCloserWin: number;
    agentPersuaded: number;
    spontaneousHighIntent: number;
    unusedTeachingCount: number;
  };
  queue: {
    pendingConvertedConversations: number;
    pendingSettledConversations: number;
  };
}

export interface ProposalAbTestResponse {
  testMessage: string;
  siteName: string;
  before: PromptTestResponse;
  after: PromptTestResponse;
}

export * from './faq-types';

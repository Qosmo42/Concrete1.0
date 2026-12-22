import type {
  AnalyticsEntry,
  AssetRecord,
  AuthUserInfo,
  ChatMessage,
  ClientRecord,
  ContentDraft,
  GeneratorFormValues,
  PlatformAdaptation,
  ScheduleItem,
  StoryboardScene,
} from '../types/studio';

/**
 * Token sesi disimpan HANYA di memori JavaScript/React (tidak di localStorage/sessionStorage).
 */
let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

function buildHeaders(hasJson = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (hasJson) headers['Content-Type'] = 'application/json';
  if (memoryAuthToken) headers.Authorization = `Bearer ${memoryAuthToken}`;
  return headers;
}

async function requestJson<T>(
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  body?: unknown
): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: buildHeaders(body !== undefined),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(
      data?.error || `Permintaan gagal (status ${res.status}). Periksa koneksi atau coba lagi.`
    );
  }
  return data;
}

function postJson<T>(url: string, body: unknown): Promise<T> {
  return requestJson<T>(url, 'POST', body);
}

export interface HealthResponse {
  status: string;
  runtime?: 'cloudflare-workers' | 'preview-node';
  geminiConfigured: boolean;
  d1Connected?: boolean;
  d1Status?: 'ok' | 'degraded' | 'unavailable';
  d1Message?: string;
}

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

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error('Tidak dapat memeriksa status server.');
  }
  return res.json() as Promise<HealthResponse>;
}

export async function fetchD1Health(): Promise<D1HealthReport> {
  const res = await fetch('/api/health/d1');
  const data = (await res.json().catch(() => ({
    status: 'unavailable',
    d1Connected: false,
    runtime: 'preview-node',
    tablesFound: [],
    missingTables: [],
    message: 'Endpoint /api/health/d1 tidak merespons format JSON valid.',
    checkedAt: new Date().toISOString(),
  }))) as D1HealthReport;
  return data;
}

// ===== AUTH API (Cloudflare D1) =====
export function registerAccount(params: {
  email: string;
  displayName: string;
  password: string;
}): Promise<{ token: string; expiresAt: string; user: AuthUserInfo }> {
  return requestJson('/api/auth/register', 'POST', params);
}

export function loginAccount(params: {
  email: string;
  password: string;
}): Promise<{ token: string; expiresAt: string; user: AuthUserInfo }> {
  return requestJson('/api/auth/login', 'POST', params);
}

export function logoutAccount(): Promise<{ ok: boolean }> {
  return requestJson('/api/auth/logout', 'POST');
}

export function fetchCurrentUser(): Promise<{ user: AuthUserInfo }> {
  return requestJson('/api/auth/me', 'GET');
}

export function updateRemoteSettings(params: {
  displayName: string;
  settings: Record<string, unknown>;
}): Promise<{ user: AuthUserInfo }> {
  return requestJson('/api/auth/settings', 'PUT', params);
}

// ===== D1 CRUD API =====
export const d1Api = {
  async listProjects(): Promise<ContentDraft[]> {
    const r = await requestJson<{ items: ContentDraft[] }>('/api/projects', 'GET');
    return r.items || [];
  },
  async saveProject(
    draft: Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<ContentDraft> {
    if (draft.id) {
      const r = await requestJson<{ item: ContentDraft }>(`/api/projects/${draft.id}`, 'PUT', draft);
      return r.item;
    }
    const r = await requestJson<{ item: ContentDraft }>('/api/projects', 'POST', draft);
    return r.item;
  },
  async deleteProject(id: string): Promise<void> {
    await requestJson(`/api/projects/${id}`, 'DELETE');
  },

  async listSchedules(): Promise<ScheduleItem[]> {
    const r = await requestJson<{ items: ScheduleItem[] }>('/api/calendar', 'GET');
    return r.items || [];
  },
  async saveSchedule(
    item: Omit<ScheduleItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<ScheduleItem> {
    if (item.id) {
      const r = await requestJson<{ item: ScheduleItem }>(`/api/calendar/${item.id}`, 'PUT', item);
      return r.item;
    }
    const r = await requestJson<{ item: ScheduleItem }>('/api/calendar', 'POST', item);
    return r.item;
  },
  async deleteSchedule(id: string): Promise<void> {
    await requestJson(`/api/calendar/${id}`, 'DELETE');
  },

  async listAnalytics(): Promise<AnalyticsEntry[]> {
    const r = await requestJson<{ items: AnalyticsEntry[] }>('/api/analytics', 'GET');
    return r.items || [];
  },
  async saveAnalytics(
    entry: Omit<AnalyticsEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<AnalyticsEntry> {
    const r = await requestJson<{ item: AnalyticsEntry }>('/api/analytics', 'POST', entry);
    return r.item;
  },
  async deleteAnalytics(id: string): Promise<void> {
    await requestJson(`/api/analytics/${id}`, 'DELETE');
  },

  async listClients(): Promise<ClientRecord[]> {
    const r = await requestJson<{ items: ClientRecord[] }>('/api/clients', 'GET');
    return r.items || [];
  },
  async saveClient(
    client: Omit<ClientRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<ClientRecord> {
    if (client.id) {
      const r = await requestJson<{ item: ClientRecord }>(`/api/clients/${client.id}`, 'PUT', client);
      return r.item;
    }
    const r = await requestJson<{ item: ClientRecord }>('/api/clients', 'POST', client);
    return r.item;
  },
  async deleteClient(id: string): Promise<void> {
    await requestJson(`/api/clients/${id}`, 'DELETE');
  },

  async listAssets(): Promise<AssetRecord[]> {
    const r = await requestJson<{ items: AssetRecord[] }>('/api/assets', 'GET');
    return r.items || [];
  },
  async saveAsset(
    asset: Omit<AssetRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<AssetRecord> {
    if (asset.id) {
      const r = await requestJson<{ item: AssetRecord }>(`/api/assets/${asset.id}`, 'PUT', asset);
      return r.item;
    }
    const r = await requestJson<{ item: AssetRecord }>('/api/assets', 'POST', asset);
    return r.item;
  },
  async deleteAsset(id: string): Promise<void> {
    await requestJson(`/api/assets/${id}`, 'DELETE');
  },

  async listChatHistory(): Promise<ChatMessage[]> {
    const r = await requestJson<{ items: ChatMessage[] }>('/api/chat-history', 'GET');
    return r.items || [];
  },
  async clearChatHistory(): Promise<void> {
    await requestJson('/api/chat-history', 'DELETE');
  },
};

// ===== AI ROUTES =====
export interface ManagerApiResponse {
  reply: string;
  clarifyingQuestions: string[];
  actionPlan: string[];
  suggestedModules: Array<{
    moduleId: string;
    label: string;
    reason: string;
  }>;
  factVsIdeaNote: string;
}

export function callAiManager(params: {
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  message: string;
  contextSummary?: string;
}): Promise<ManagerApiResponse> {
  return postJson<ManagerApiResponse>('/api/ai/manager', params);
}

export interface ResearchApiResponse {
  summary: string;
  audienceInsights: string[];
  verifiedPatternsToCheck: Array<{ point: string; howToVerify: string }>;
  creativeHypotheses: Array<{ angle: string; whyWorthTesting: string; contentFormat: string }>;
  manualCheckChecklist: string[];
  honestyDisclaimer: string;
}

export function callResearch(form: GeneratorFormValues): Promise<ResearchApiResponse> {
  return postJson<ResearchApiResponse>('/api/ai/research', form);
}

export interface IdeaItem {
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
}

export interface IdeasApiResponse {
  ideas: IdeaItem[];
  antiRepetitionNote: string;
}

export function callGenerateIdeas(
  form: GeneratorFormValues,
  count: number
): Promise<IdeasApiResponse> {
  return postJson<IdeasApiResponse>('/api/ai/generate-ideas', { ...form, count });
}

export interface ScriptApiResponse {
  title: string;
  estimatedDuration: string;
  hookOptions: string[];
  fullScript: string;
  storytellingNotes: string;
  cta: string;
  storyboard: StoryboardScene[];
  platformAdaptations: PlatformAdaptation[];
}

export function callGenerateScript(
  form: GeneratorFormValues,
  includeAdaptation: boolean
): Promise<ScriptApiResponse> {
  return postJson<ScriptApiResponse>('/api/ai/generate-script', { ...form, includeAdaptation });
}

export function callAdaptPlatforms(
  form: GeneratorFormValues,
  sourceText: string
): Promise<{ adaptations: PlatformAdaptation[] }> {
  return postJson<{ adaptations: PlatformAdaptation[] }>('/api/ai/adapt-platforms', {
    ...form,
    sourceText,
  });
}

export interface ImagePromptApiResponse {
  prompts: Array<{
    sceneLabel: string;
    summaryId: string;
    englishPrompt: string;
    negativePrompt: string;
    lightingAndCamera: string;
    recommendedRatio: string;
  }>;
  usageNote: string;
}

export function callGenerateImagePrompts(
  form: GeneratorFormValues,
  options: { aspectRatio: string; visualMood: string; count: number }
): Promise<ImagePromptApiResponse> {
  return postJson<ImagePromptApiResponse>('/api/ai/generate-image-prompt', {
    ...form,
    ...options,
  });
}

export interface VideoPromptApiResponse {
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
}

export function callGenerateVideoPrompts(
  form: GeneratorFormValues,
  options: { aspectRatio: string; motionStyle: string; sceneCount: number }
): Promise<VideoPromptApiResponse> {
  return postJson<VideoPromptApiResponse>('/api/ai/generate-video-prompt', {
    ...form,
    ...options,
  });
}

export interface AudioPromptApiResponse {
  trackTitleSuggestion: string;
  audioPromptEn: string;
  soundLayers: Array<{
    layer: string;
    role: string;
    levelTip: string;
  }>;
  loopAndStructurePlan: string;
  copyrightSafetyChecklist: string[];
  mixingNotes: string;
}

export function callGenerateAudioPrompts(
  form: GeneratorFormValues,
  options: { audioCategory: string; mood: string; targetBpm: string }
): Promise<AudioPromptApiResponse> {
  return postJson<AudioPromptApiResponse>('/api/ai/generate-audio-prompt', {
    ...form,
    ...options,
  });
}

export interface SeoApiResponse {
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
}

export function callGenerateSeo(
  form: GeneratorFormValues,
  contentSummary: string
): Promise<SeoApiResponse> {
  return postJson<SeoApiResponse>('/api/ai/generate-seo', { ...form, contentSummary });
}

export interface MetricsReviewApiResponse {
  summary: string;
  observations: string[];
  recommendations: string[];
  dataCaveat: string;
}

export function callAnalyzeMetrics(
  entries: Array<{
    title: string;
    platform: string;
    businessType: string;
    date: string;
    views: number;
    likes: number;
    comments: number;
    shares: number;
    clicks: number;
    notes: string;
  }>
): Promise<MetricsReviewApiResponse> {
  return postJson<MetricsReviewApiResponse>('/api/ai/analyze-metrics', { entries });
}

export interface ProductionEngineRequest {
  businessType: string;
  topic: string;
  primaryPlatform: string;
  targetAudience: string;
  language: string;
  duration: string;
  visualStyle: string;
  contentGoal: string;
  sceneCount?: number;
  projectId?: string | null;
}

export interface ProductionEngineResponse {
  package: import('../types/studio').ProductionPackage;
  project?: ContentDraft | null;
}

export function callProductionEngine(
  params: ProductionEngineRequest
): Promise<ProductionEngineResponse> {
  return postJson<ProductionEngineResponse>('/api/ai/production-engine', params);
}

// ===== AI MEDIA PRODUCTION STUDIO API =====
export interface MediaCapabilitiesResponse {
  runtime: 'cloudflare-workers' | 'preview-node';
  d1Connected: boolean;
  capabilities: import('../../shared/mediaProviders').MediaProviderCapability[];
}

export interface MediaGenerationResponse {
  job: import('../../shared/mediaProviders').MediaJobRecord | null;
  previewDataUrl: string | null;
  message?: string;
  lyrics?: string;
  promptResult?: {
    refinedPromptEn: string;
    ambienceLayers: string[];
    loopingAdvice: string;
    honestyNote: string;
  };
}

export function fetchMediaCapabilities(): Promise<MediaCapabilitiesResponse> {
  return requestJson<MediaCapabilitiesResponse>('/api/media/capabilities', 'GET');
}

export function listMediaLibrary(filters?: {
  projectId?: string;
  mediaType?: string;
  date?: string;
}): Promise<{ items: import('../../shared/mediaProviders').MediaJobRecord[] }> {
  const qs = new URLSearchParams();
  if (filters?.projectId) qs.set('projectId', filters.projectId);
  if (filters?.mediaType) qs.set('mediaType', filters.mediaType);
  if (filters?.date) qs.set('date', filters.date);
  const query = qs.toString();
  return requestJson<{ items: import('../../shared/mediaProviders').MediaJobRecord[] }>(
    `/api/media/library${query ? `?${query}` : ''}`,
    'GET'
  );
}

export function saveMediaJobMetadata(params: {
  mediaType: import('../../shared/mediaProviders').MediaType;
  fileName?: string;
  fileType?: string;
  fileSizeBytes?: number;
  externalUrl?: string;
  provider?: string;
  model?: string;
  prompt: string;
  projectId?: string | null;
  isDemo?: boolean;
  costNote?: string;
  textOutput?: string;
}): Promise<{ item: import('../../shared/mediaProviders').MediaJobRecord | null }> {
  return postJson('/api/media/jobs', params);
}

export function updateMediaJobMetadata(
  id: string,
  params: {
    externalUrl?: string;
    fileName?: string;
    projectId?: string | null;
  }
): Promise<{ item: import('../../shared/mediaProviders').MediaJobRecord | null }> {
  return requestJson(`/api/media/jobs/${encodeURIComponent(id)}`, 'PUT', params);
}

export function deleteMediaJob(id: string): Promise<{ ok: boolean }> {
  return requestJson(`/api/media/jobs/${encodeURIComponent(id)}`, 'DELETE');
}

export function generateMediaImage(params: {
  prompt: string;
  aspectRatio: string;
  style: string;
  model: string;
  imageSize?: string;
  projectId?: string | null;
  demoMode?: boolean;
  confirmPaid?: boolean;
}): Promise<MediaGenerationResponse> {
  return postJson<MediaGenerationResponse>('/api/media/image', params);
}

export function startMediaVideo(params: {
  prompt: string;
  aspectRatio: string;
  duration: string;
  resolution: string;
  videoMode: 'text-to-video' | 'image-to-video';
  imageBase64?: string;
  imageMimeType?: string;
  projectId?: string | null;
  demoMode?: boolean;
  confirmPaid?: boolean;
}): Promise<MediaGenerationResponse> {
  return postJson<MediaGenerationResponse>('/api/media/video', params);
}

export function pollMediaVideoStatus(jobId: string): Promise<{
  job: import('../../shared/mediaProviders').MediaJobRecord;
  hasVideo: boolean;
}> {
  return requestJson(`/api/media/video/${encodeURIComponent(jobId)}/status`, 'GET');
}

export async function fetchMediaVideoBlob(jobId: string): Promise<Blob> {
  const res = await fetch(`/api/media/video/${encodeURIComponent(jobId)}/download`, {
    method: 'GET',
    headers: buildHeaders(false),
  });
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || `Gagal mengambil file video (status ${res.status}).`);
  }
  return res.blob();
}

export function generateMediaVoice(params: {
  text: string;
  language: string;
  voice: string;
  style: string;
  projectId?: string | null;
  demoMode?: boolean;
}): Promise<MediaGenerationResponse> {
  return postJson<MediaGenerationResponse>('/api/media/voice', params);
}

export function generateMediaMusic(params: {
  prompt: string;
  musicMode: 'prompt-only' | 'lyria-clip' | 'lyria-full' | 'demo';
  projectId?: string | null;
  confirmPaid?: boolean;
}): Promise<MediaGenerationResponse> {
  return postJson<MediaGenerationResponse>('/api/media/music', params);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

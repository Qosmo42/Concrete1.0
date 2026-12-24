import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  ListPlus,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { AiProviderItem, AiSceneRouteItem, AiUsageResponse, apiFetch } from '../lib/api';
import { useSiteContext } from '../context/SiteContext';

type ProviderType = 'openai_compatible' | 'anthropic' | 'gemini';
type ModelCapability = 'chat' | 'embedding' | 'rerank';

interface EditableModel {
  uid: string;
  id: string;
  label: string;
  capabilities: ModelCapability[];
}

interface EditableHeader {
  uid: string;
  key: string;
  value: string;
}

const SCENE_META: Record<string, { label: string; desc: string; cap: ModelCapability }> = {
  intent_router: { label: '意图路由与情绪初判', desc: '低延迟识别意图与 AOP 触发', cap: 'chat' },
  chat_reply: { label: 'AI 客服主回复', desc: '多轮 RAG 问答、工具调用与引用溯源', cap: 'chat' },
  agent_copilot: { label: '人工坐席 Copilot', desc: '工作台推荐回复草稿与话术润色', cap: 'chat' },
  embedding: { label: '知识库向量化 (Embedding)', desc: '切片入库与查询语义向量（1536维规范）', cap: 'embedding' },
  rerank: { label: '检索结果精排 (Rerank)', desc: '可选：对 Hybrid RAG Top 候选二次精排', cap: 'rerank' },
  auto_analysis: { label: '自动质检与会话分析', desc: '摘要、意图分类、质检打分与知识缺口识别', cap: 'chat' },
  faq_generation: { label: 'AI 自动生成与挖掘 FAQ', desc: '文档提炼 FAQ 与脱敏会话问答挖掘', cap: 'chat' },
  lead_extraction: { label: '线索结构化清洗与评级', desc: '清洗表单/对话手机号、微信、画像与自定义字段并打分', cap: 'chat' },
};

const PROVIDER_TYPE_META: Record<
  ProviderType,
  { short: string; label: string; hint: string; defaultBaseUrl: string }
> = {
  openai_compatible: {
    short: 'OpenAI 兼容',
    label: 'OpenAI 兼容协议',
    hint: '/chat/completions · DeepSeek / 通义 / Ollama',
    defaultBaseUrl: 'https://api.openai.com/v1',
  },
  anthropic: {
    short: 'Anthropic',
    label: 'Anthropic (Claude)',
    hint: '/v1/messages · Claude 原生接口',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
  },
  gemini: {
    short: 'Google Gemini',
    label: 'Google Gemini',
    hint: 'generateContent · Gemini 原生接口',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  },
};

const CAPABILITY_META: Record<ModelCapability, { label: string; short: string; badgeCls: string }> = {
  chat: { label: '对话 / 推理', short: 'chat', badgeCls: 'cap-chat' },
  embedding: { label: '向量化', short: 'embedding', badgeCls: 'cap-embedding' },
  rerank: { label: '结果精排', short: 'rerank', badgeCls: 'cap-rerank' },
};

const PROVIDER_PRESETS = [
  {
    label: 'DeepSeek (OpenAI 兼容)',
    type: 'openai_compatible' as ProviderType,
    baseUrl: 'https://api.deepseek.com/v1',
    models: 'deepseek-chat:chat,deepseek-reasoner:chat',
  },
  {
    label: 'OpenAI 官方',
    type: 'openai_compatible' as ProviderType,
    baseUrl: 'https://api.openai.com/v1',
    models: 'gpt-4o-mini:chat,gpt-4.1:chat,text-embedding-3-small:embedding',
  },
  {
    label: '通义千问 DashScope',
    type: 'openai_compatible' as ProviderType,
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: 'qwen-plus:chat,qwen-turbo:chat,text-embedding-v3:embedding',
  },
  {
    label: 'Anthropic Claude',
    type: 'anthropic' as ProviderType,
    baseUrl: 'https://api.anthropic.com/v1',
    models: 'claude-3-7-sonnet-latest:chat',
  },
  {
    label: 'Google Gemini',
    type: 'gemini' as ProviderType,
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    models: 'gemini-2.5-flash:chat,text-embedding-004:embedding',
  },
  {
    label: '本地 Ollama',
    type: 'openai_compatible' as ProviderType,
    baseUrl: 'http://127.0.0.1:11434/v1',
    models: 'qwen2.5:chat,bge-m3:embedding',
  },
] as const;

const TIMEOUT_PRESETS = [10000, 20000, 45000, 60000, 90000] as const;
const RETRY_PRESETS = [0, 1, 2, 3] as const;

let uidSeq = 0;
function nextUid(prefix = 'item') {
  uidSeq += 1;
  return `${prefix}-${Date.now()}-${uidSeq}`;
}

function inferCapabilities(modelId: string): ModelCapability[] {
  const low = modelId.toLowerCase();
  if (low.includes('rerank')) return ['rerank'];
  if (low.includes('embed') || low.includes('bge-')) return ['embedding'];
  return ['chat'];
}

function normalizeCapabilities(raw?: string[]): ModelCapability[] {
  const valid = (raw || []).filter(
    (c): c is ModelCapability => c === 'chat' || c === 'embedding' || c === 'rerank',
  );
  return valid.length > 0 ? Array.from(new Set(valid)) : ['chat'];
}

function parseModelsText(rawText: string): EditableModel[] {
  const tokens = rawText
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const list: EditableModel[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    const colonIdx = token.lastIndexOf(':');
    let id = token;
    let caps: ModelCapability[] | null = null;
    if (colonIdx > 0) {
      const suffix = token.slice(colonIdx + 1).trim();
      const parts = suffix
        .split(/[|+/]/)
        .map((p) => p.trim().toLowerCase())
        .filter((p): p is ModelCapability => p === 'chat' || p === 'embedding' || p === 'rerank');
      if (parts.length > 0) {
        id = token.slice(0, colonIdx).trim();
        caps = Array.from(new Set(parts));
      }
    }
    if (!id || seen.has(id)) continue;
    seen.add(id);
    list.push({
      uid: nextUid('model'),
      id,
      label: id,
      capabilities: caps || inferCapabilities(id),
    });
  }
  return list;
}

export function AiProvidersPage() {
  const queryClient = useQueryClient();
  const { sites, selectedSiteId, selectedSite } = useSiteContext();
  const [tab, setTab] = useState<'providers' | 'routes' | 'usage'>('providers');
  const [routeScopeSiteId, setRouteScopeSiteId] = useState<string>(
    selectedSiteId !== 'all' ? selectedSiteId : 'default',
  );
  const [toast, setToast] = useState('');
  const [usageRange, setUsageRange] = useState<'1d' | '7d' | '30d'>('7d');

  useEffect(() => {
    setRouteScopeSiteId(selectedSiteId !== 'all' ? selectedSiteId : 'default');
    setRouteDrafts({});
  }, [selectedSiteId]);

  // Unified Centered Widescreen Modal (Create & Edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [providerType, setProviderType] = useState<ProviderType>('openai_compatible');
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1');
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [timeoutMsInput, setTimeoutMsInput] = useState('20000');
  const [maxRetriesInput, setMaxRetriesInput] = useState('1');
  const [enabled, setEnabled] = useState(true);
  const [modelsList, setModelsList] = useState<EditableModel[]>([]);

  // Custom extra headers
  const [overrideHeaders, setOverrideHeaders] = useState(false);
  const [extraHeaders, setExtraHeaders] = useState<EditableHeader[]>([]);

  // Model editor helpers inside modal
  const [newModelId, setNewModelId] = useState('');
  const [newModelLabel, setNewModelLabel] = useState('');
  const [newModelCaps, setNewModelCaps] = useState<ModelCapability[]>(['chat']);
  const [newModelCapTouched, setNewModelCapTouched] = useState(false);
  const [modelCapFilter, setModelCapFilter] = useState<'all' | ModelCapability>('all');
  const [modelSearch, setModelSearch] = useState('');
  const [showBatchImport, setShowBatchImport] = useState(false);
  const [batchModelsText, setBatchModelsText] = useState('');
  const [showPresetsInEdit, setShowPresetsInEdit] = useState(false);

  // In-modal probe feedback & per-row loading states
  const [probeBanner, setProbeBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);
  const [testingModelId, setTestingModelId] = useState<string | null>(null);
  const [fetchingProviderId, setFetchingProviderId] = useState<string | null>(null);

  // Delete confirmation target
  const [deleteTarget, setDeleteTarget] = useState<AiProviderItem | null>(null);

  // Editable route drafts keyed by scene
  const [routeDrafts, setRouteDrafts] = useState<Record<string, Partial<AiSceneRouteItem>>>({});
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast('');
      toastTimerRef.current = null;
    }, 3000);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const { data: provData } = useQuery({
    queryKey: ['ai-providers'],
    queryFn: () => apiFetch<{ items: AiProviderItem[] }>('/api/v1/ai/providers'),
  });

  const { data: routeData } = useQuery({
    queryKey: ['ai-routes', routeScopeSiteId],
    queryFn: () =>
      apiFetch<{ items: AiSceneRouteItem[] }>(
        `/api/v1/ai/routes${
          routeScopeSiteId !== 'default' ? `?siteId=${encodeURIComponent(routeScopeSiteId)}` : ''
        }`,
      ),
  });

  const { data: usageData } = useQuery({
    queryKey: ['ai-usage', usageRange, selectedSiteId],
    queryFn: () =>
      apiFetch<AiUsageResponse>(
        `/api/v1/ai/usage?range=${usageRange}${
          selectedSiteId !== 'all' ? `&siteId=${encodeURIComponent(selectedSiteId)}` : ''
        }`,
      ),
    enabled: tab === 'usage',
  });

  const providers = provData?.items || [];
  const routes = routeData?.items || [];

  const editingProvider = useMemo(
    () => (editingId ? providers.find((p) => p.id === editingId) || null : null),
    [editingId, providers],
  );

  // Map providerId -> list of bound scenes (primary or fallback)
  const providerRouteBindings = useMemo(() => {
    const map = new Map<
      string,
      Array<{ scene: string; role: 'primary' | 'fallback'; model: string | null }>
    >();
    for (const r of routes) {
      if (r.primaryProviderId) {
        const arr = map.get(r.primaryProviderId) || [];
        arr.push({ scene: r.scene, role: 'primary', model: r.primaryModel });
        map.set(r.primaryProviderId, arr);
      }
      if (r.fallbackProviderId) {
        const arr = map.get(r.fallbackProviderId) || [];
        arr.push({ scene: r.scene, role: 'fallback', model: r.fallbackModel });
        map.set(r.fallbackProviderId, arr);
      }
    }
    return map;
  }, [routes]);

  // Escape key to close modal / delete confirm
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deleteTarget) {
        setDeleteTarget(null);
      } else if (modalOpen) {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteTarget, modalOpen]);

  const resetModalHelpers = () => {
    setShowApiKey(false);
    setNewModelId('');
    setNewModelLabel('');
    setNewModelCaps(['chat']);
    setNewModelCapTouched(false);
    setModelCapFilter('all');
    setModelSearch('');
    setShowBatchImport(false);
    setBatchModelsText('');
    setShowPresetsInEdit(false);
    setProbeBanner(null);
  };

  const syncFormFromProvider = (p: AiProviderItem) => {
    setName(p.name);
    setProviderType(p.providerType);
    setBaseUrl(p.baseUrl);
    setApiKey('');
    setTimeoutMsInput(String(p.timeoutMs || 20000));
    setMaxRetriesInput(String(p.maxRetries ?? 1));
    setEnabled(p.enabled ?? true);
    setModelsList(
      (p.models || []).map((m) => ({
        uid: nextUid('model'),
        id: m.id,
        label: m.label || m.id,
        capabilities: normalizeCapabilities(m.capabilities),
      })),
    );
    setOverrideHeaders(false);
    setExtraHeaders([]);
  };

  const openCreateModal = () => {
    setEditingId(null);
    setName('');
    setProviderType('openai_compatible');
    setBaseUrl('https://api.openai.com/v1');
    setApiKey('');
    setTimeoutMsInput('20000');
    setMaxRetriesInput('1');
    setEnabled(true);
    setModelsList(parseModelsText('gpt-4o-mini:chat,text-embedding-3-small:embedding'));
    setOverrideHeaders(false);
    setExtraHeaders([]);
    resetModalHelpers();
    setModalOpen(true);
  };

  const openEditModal = (p: AiProviderItem) => {
    setEditingId(p.id);
    syncFormFromProvider(p);
    resetModalHelpers();
    setModalOpen(true);
  };

  const buildPayloadModels = () => {
    const seen = new Set<string>();
    const normalized: Array<{ id: string; label: string; capabilities: ModelCapability[] }> = [];
    for (const m of modelsList) {
      const cleanId = m.id.trim();
      if (!cleanId || seen.has(cleanId)) continue;
      seen.add(cleanId);
      normalized.push({
        id: cleanId,
        label: m.label.trim() || cleanId,
        capabilities: normalizeCapabilities(m.capabilities),
      });
    }
    return normalized;
  };

  const buildExtraHeadersRecord = (): Record<string, string> => {
    const rec: Record<string, string> = {};
    for (const h of extraHeaders) {
      const k = h.key.trim();
      const v = h.value.trim();
      if (k) rec[k] = v;
    }
    return rec;
  };

  const parsedTimeoutMs = useMemo(() => {
    const trimmed = timeoutMsInput.trim();
    if (!trimmed) return NaN;
    return Number(trimmed);
  }, [timeoutMsInput]);

  const parsedMaxRetries = useMemo(() => {
    const trimmed = maxRetriesInput.trim();
    if (!trimmed) return NaN;
    return Number(trimmed);
  }, [maxRetriesInput]);

  const timeoutError = useMemo(() => {
    if (!Number.isFinite(parsedTimeoutMs) || !Number.isInteger(parsedTimeoutMs)) {
      return '请输入整数超时时间（2000 ~ 120000 ms）';
    }
    if (parsedTimeoutMs < 2000 || parsedTimeoutMs > 120000) {
      return '超时时间需在 2000 ~ 120000 ms 之间';
    }
    return '';
  }, [parsedTimeoutMs]);

  const retriesError = useMemo(() => {
    if (!Number.isFinite(parsedMaxRetries) || !Number.isInteger(parsedMaxRetries)) {
      return '请输入整数重试次数（0 ~ 5）';
    }
    if (parsedMaxRetries < 0 || parsedMaxRetries > 5) {
      return '重试次数需在 0 ~ 5 之间';
    }
    return '';
  }, [parsedMaxRetries]);

  const baseUrlError = useMemo(() => {
    const trimmed = baseUrl.trim();
    if (!trimmed) return '';
    try {
      const u = new URL(trimmed);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        return '仅支持 http:// 或 https:// 协议';
      }
      return '';
    } catch {
      return 'Base URL 格式无效，请填写完整的 http(s) 地址';
    }
  }, [baseUrl]);

  const emptyModelCount = useMemo(
    () => modelsList.filter((m) => !m.id.trim()).length,
    [modelsList],
  );

  const isEditDirty = useMemo(() => {
    if (!editingProvider) return true;
    if (name.trim() !== editingProvider.name) return true;
    if (providerType !== editingProvider.providerType) return true;
    if (baseUrl.trim() !== editingProvider.baseUrl) return true;
    if (apiKey.trim().length > 0) return true;
    if (parsedTimeoutMs !== Number(editingProvider.timeoutMs)) return true;
    if (parsedMaxRetries !== Number(editingProvider.maxRetries)) return true;
    if (Boolean(enabled) !== Boolean(editingProvider.enabled)) return true;
    if (overrideHeaders) return true;
    if (emptyModelCount > 0) return true;

    const currentModels = buildPayloadModels();
    const origModels = (editingProvider.models || []).map((m) => ({
      id: m.id.trim(),
      label: (m.label || m.id).trim(),
      capabilities: normalizeCapabilities(m.capabilities),
    }));
    if (currentModels.length !== origModels.length) return true;
    for (let i = 0; i < currentModels.length; i += 1) {
      const a = currentModels[i];
      const b = origModels[i];
      if (
        a.id !== b.id ||
        a.label !== b.label ||
        a.capabilities.join(',') !== b.capabilities.join(',')
      ) {
        return true;
      }
    }
    return false;
  }, [
    editingProvider,
    name,
    providerType,
    baseUrl,
    apiKey,
    parsedTimeoutMs,
    parsedMaxRetries,
    enabled,
    overrideHeaders,
    emptyModelCount,
    modelsList,
  ]);

  const modelStats = useMemo(() => {
    let chat = 0;
    let embedding = 0;
    let rerank = 0;
    for (const m of modelsList) {
      if (m.capabilities.includes('chat')) chat += 1;
      if (m.capabilities.includes('embedding')) embedding += 1;
      if (m.capabilities.includes('rerank')) rerank += 1;
    }
    return { total: modelsList.length, chat, embedding, rerank };
  }, [modelsList]);

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return modelsList.filter((m) => {
      if (modelCapFilter !== 'all' && !m.capabilities.includes(modelCapFilter)) return false;
      if (q && !m.id.toLowerCase().includes(q) && !m.label.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [modelsList, modelCapFilter, modelSearch]);

  const duplicateModelIds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of modelsList) {
      const id = m.id.trim();
      if (!id) continue;
      counts.set(id, (counts.get(id) || 0) + 1);
    }
    return Array.from(counts.entries())
      .filter(([, count]) => count > 1)
      .map(([id]) => id);
  }, [modelsList]);

  const saveProviderMutation = useMutation({
    mutationFn: async (opts?: {
      closeOnSuccess?: boolean;
      runProbeAfter?: boolean;
      runFetchAfter?: boolean;
    }) => {
      if (timeoutError) throw new Error(timeoutError);
      if (retriesError) throw new Error(retriesError);
      if (baseUrlError) throw new Error(baseUrlError);
      if (emptyModelCount > 0) throw new Error('请补全或删除未填写模型 ID 的空行');
      if (duplicateModelIds.length > 0) {
        throw new Error(`存在重复模型 ID：${duplicateModelIds.join('、')}`);
      }
      const trimmedKey = apiKey.trim();
      if (trimmedKey.includes('****')) {
        throw new Error('请填写完整的真实 API Key，而非脱敏占位符');
      }
      const normalizedModels = buildPayloadModels();

      if (editingId) {
        const payload: Record<string, unknown> = {
          name: name.trim(),
          providerType,
          baseUrl: baseUrl.trim(),
          models: normalizedModels,
          timeoutMs: parsedTimeoutMs,
          maxRetries: parsedMaxRetries,
          enabled,
        };
        if (trimmedKey) {
          payload.apiKey = trimmedKey;
        }
        if (overrideHeaders) {
          payload.extraHeaders = buildExtraHeadersRecord();
        }
        const res = await apiFetch<{ item: AiProviderItem; autoBoundScenes?: string[] }>(`/api/v1/ai/providers/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        return { item: res.item, autoBoundScenes: res.autoBoundScenes || [], mode: 'edit' as const, opts };
      }

      const headersRec = buildExtraHeadersRecord();
      const createPayload: Record<string, unknown> = {
        name: name.trim(),
        providerType,
        baseUrl: baseUrl.trim(),
        apiKey: trimmedKey,
        models: normalizedModels,
        timeoutMs: parsedTimeoutMs,
        maxRetries: parsedMaxRetries,
        enabled,
        ...(Object.keys(headersRec).length > 0 ? { extraHeaders: headersRec } : {}),
      };
      const res = await apiFetch<{ item: AiProviderItem; autoBoundScenes?: string[] }>('/api/v1/ai/providers', {
        method: 'POST',
        body: JSON.stringify(createPayload),
      });
      return { item: res.item, autoBoundScenes: res.autoBoundScenes || [], mode: 'create' as const, opts };
    },
    onSuccess: (result) => {
      queryClient.setQueryData<{ items: AiProviderItem[] }>(['ai-providers'], (old) => {
        if (!old) return { items: [result.item] };
        const exists = old.items.some((p) => p.id === result.item.id);
        return {
          items: exists
            ? old.items.map((p) => (p.id === result.item.id ? result.item : p))
            : [...old.items, result.item],
        };
      });
      queryClient.invalidateQueries({ queryKey: ['ai-providers'] });
      queryClient.invalidateQueries({ queryKey: ['ai-routes'] });
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });

      const closeOnSuccess = result.opts?.closeOnSuccess ?? true;
      if (result.opts?.runProbeAfter) {
        setEditingId(result.item.id);
        syncFormFromProvider(result.item);
        showToast('配置已保存，正在发起探活测试…');
        testProviderMutation.mutate({ id: result.item.id });
        return;
      }
      if (result.opts?.runFetchAfter) {
        setEditingId(result.item.id);
        syncFormFromProvider(result.item);
        showToast('配置已保存，正在拉取远程模型…');
        fetchModelsMutation.mutate(result.item.id);
        return;
      }
      if (closeOnSuccess) {
        setModalOpen(false);
        setEditingId(null);
        setApiKey('');
      } else {
        syncFormFromProvider(result.item);
      }
      const autoBoundSuffix =
        result.autoBoundScenes && result.autoBoundScenes.includes('chat_reply')
          ? ' · 已自动绑定至在线客服主回复等场景，前台 Agent 已启用 AI'
          : '';
      showToast(
        (result.mode === 'edit'
          ? `供应商「${result.item.name}」配置已更新并热生效`
          : `AI 供应商「${result.item.name}」已加密保存并热生效`) + autoBoundSuffix,
      );
    },
    onError: (err: Error) => {
      if (modalOpen) {
        setProbeBanner({ ok: false, text: `保存失败：${err.message}` });
      }
      showToast(`保存失败：${err.message}`);
    },
  });

  const testProviderMutation = useMutation({
    mutationFn: async ({ id, testModel }: { id: string; testModel?: string }) => {
      setTestingProviderId(id);
      if (testModel) setTestingModelId(testModel);
      try {
        return await apiFetch<{ ok: boolean; latencyMs?: number; sample?: string; error?: string }>(
          `/api/v1/ai/providers/${id}/test`,
          { method: 'POST', body: JSON.stringify(testModel ? { testModel } : {}) },
        );
      } finally {
        setTestingProviderId(null);
        setTestingModelId(null);
      }
    },
    onSuccess: (res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['ai-providers'] });
      const targetLabel = vars.testModel ? `模型 ${vars.testModel}` : '接口';
      const msg = res.ok
        ? `${targetLabel}探活成功 (${res.latencyMs ?? 0}ms)${res.sample ? `：${res.sample}` : ''}`
        : `${targetLabel}探活失败：${res.error || '未知错误'}`;
      if (modalOpen && editingId === vars.id) {
        setProbeBanner({ ok: res.ok, text: msg });
      }
      showToast(msg);
    },
    onError: (err: Error, vars) => {
      if (modalOpen && editingId === vars.id) {
        setProbeBanner({ ok: false, text: `探活异常：${err.message}` });
      }
      showToast(`探活失败：${err.message}`);
    },
  });

  const fetchModelsMutation = useMutation({
    mutationFn: async (id: string) => {
      setFetchingProviderId(id);
      try {
        return await apiFetch<{
          ok: boolean;
          models: Array<{ id: string; label?: string; capabilities?: string[] }>;
          autoBoundScenes?: string[];
          error?: string;
        }>(`/api/v1/ai/providers/${id}/fetch-models`, { method: 'POST', body: '{}' });
      } finally {
        setFetchingProviderId(null);
      }
    },
    onSuccess: (res, id) => {
      if (res.ok && Array.isArray(res.models) && res.models.length > 0) {
        const normalizedFetched = res.models.map((m) => ({
          id: m.id,
          label: m.label || m.id,
          capabilities: normalizeCapabilities(m.capabilities),
        }));
        queryClient.setQueryData<{ items: AiProviderItem[] }>(['ai-providers'], (old) => {
          if (!old) return old;
          return {
            items: old.items.map((p) => (p.id === id ? { ...p, models: normalizedFetched } : p)),
          };
        });
        const boundHint =
          res.autoBoundScenes && res.autoBoundScenes.includes('chat_reply')
            ? '，已自动绑定至在线客服主回复'
            : '';
        if (modalOpen && editingId === id) {
          setModelsList(
            normalizedFetched.map((m) => ({
              uid: nextUid('model'),
              id: m.id,
              label: m.label,
              capabilities: m.capabilities,
            })),
          );
          setProbeBanner({
            ok: true,
            text: `已从远端拉取并同步 ${normalizedFetched.length} 个可用模型${boundHint}`,
          });
        }
        showToast(`已自动同步 ${normalizedFetched.length} 个可用模型${boundHint}`);
        queryClient.invalidateQueries({ queryKey: ['ai-routes'] });
        queryClient.invalidateQueries({ queryKey: ['agent-prompts'] });
      } else if (res.ok) {
        if (modalOpen && editingId === id) {
          setProbeBanner({ ok: false, text: '远端接口未返回可用模型，原有模型清单已保留' });
        }
        showToast('远端接口未返回可用模型，原有模型清单已保留');
      } else {
        if (modalOpen && editingId === id) {
          setProbeBanner({ ok: false, text: `拉取模型失败：${res.error || '远端接口无响应'}` });
        }
        showToast(`拉取失败：${res.error}`);
      }
      queryClient.invalidateQueries({ queryKey: ['ai-providers'] });
    },
    onError: (err: Error, id) => {
      if (modalOpen && editingId === id) {
        setProbeBanner({ ok: false, text: `拉取异常：${err.message}` });
      }
      showToast(`拉取失败：${err.message}`);
    },
  });

  const bindDefaultMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: boolean; providerName: string; model: string; boundScenes: string[] }>(
        `/api/v1/ai/providers/${id}/bind-default`,
        { method: 'POST', body: '{}' },
      ),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['ai-routes'] });
      queryClient.invalidateQueries({ queryKey: ['agent-prompts'] });
      showToast(`已将「${res.providerName} · ${res.model}」设为在线 Agent 客服默认主模型`);
    },
    onError: (err: Error) => showToast(`设为默认失败：${err.message}`),
  });

  const deleteProviderMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/ai/providers/${id}`, { method: 'DELETE' }),
    onSuccess: (_, deletedId) => {
      if (editingId === deletedId) {
        setModalOpen(false);
        setEditingId(null);
      }
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['ai-providers'] });
      queryClient.invalidateQueries({ queryKey: ['ai-routes'] });
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
      showToast('供应商已删除');
    },
    onError: (err: Error) => showToast(`删除失败：${err.message}`),
  });

  const saveRouteMutation = useMutation({
    mutationFn: (scene: string) => {
      const base = routes.find((r) => r.scene === scene);
      const draft = routeDrafts[scene] || {};
      return apiFetch(`/api/v1/ai/routes/${scene}`, {
        method: 'PUT',
        body: JSON.stringify({
          siteId: routeScopeSiteId === 'default' ? null : routeScopeSiteId,
          primaryProviderId: draft.primaryProviderId !== undefined ? draft.primaryProviderId : base?.primaryProviderId,
          primaryModel: draft.primaryModel !== undefined ? draft.primaryModel : base?.primaryModel,
          fallbackProviderId: draft.fallbackProviderId !== undefined ? draft.fallbackProviderId : base?.fallbackProviderId,
          fallbackModel: draft.fallbackModel !== undefined ? draft.fallbackModel : base?.fallbackModel,
          temperature: draft.temperature ?? base?.temperature ?? 0.2,
          dailyTokenLimit: draft.dailyTokenLimit !== undefined ? draft.dailyTokenLimit : base?.dailyTokenLimit,
          enabled: draft.enabled ?? base?.enabled ?? true,
        }),
      });
    },
    onSuccess: (_, scene) => {
      setRouteDrafts((prev) => {
        const next = { ...prev };
        delete next[scene];
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ['ai-routes'] });
      showToast(
        `场景路由「${SCENE_META[scene]?.label || scene}」${
          routeScopeSiteId === 'default' ? '（租户全局默认）' : '（当前站点覆写）'
        }已热更新`,
      );
    },
    onError: (err: Error) => showToast(`更新失败：${err.message}`),
  });

  const resetRouteOverrideMutation = useMutation({
    mutationFn: (scene: string) =>
      apiFetch(
        `/api/v1/ai/routes/${scene}?siteId=${encodeURIComponent(routeScopeSiteId)}`,
        { method: 'DELETE' },
      ),
    onSuccess: (_, scene) => {
      setRouteDrafts((prev) => {
        const next = { ...prev };
        delete next[scene];
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ['ai-routes'] });
      showToast(`已移除单站覆写，「${SCENE_META[scene]?.label || scene}」恢复继承租户默认`);
    },
    onError: (err: Error) => showToast(`恢复失败：${err.message}`),
  });

  const getDraftRoute = (r: AiSceneRouteItem): AiSceneRouteItem => ({
    ...r,
    ...(routeDrafts[r.scene] || {}),
  });

  const patchRouteDraft = (scene: string, patch: Partial<AiSceneRouteItem>) => {
    setRouteDrafts((prev) => ({
      ...prev,
      [scene]: { ...(prev[scene] || {}), ...patch },
    }));
  };

  // Model list manipulation helpers
  const toggleNewModelCap = (cap: ModelCapability) => {
    setNewModelCapTouched(true);
    setNewModelCaps((prev) => {
      if (prev.includes(cap)) {
        return prev.length > 1 ? prev.filter((c) => c !== cap) : prev;
      }
      return [...prev, cap];
    });
  };

  const handleAddModel = () => {
    const cleanId = newModelId.trim();
    if (!cleanId) return;
    if (modelsList.some((m) => m.id.trim() === cleanId)) {
      showToast(`模型「${cleanId}」已在列表中`);
      return;
    }
    setModelsList((prev) => [
      {
        uid: nextUid('model'),
        id: cleanId,
        label: newModelLabel.trim() || cleanId,
        capabilities: normalizeCapabilities(newModelCaps),
      },
      ...prev,
    ]);
    setNewModelId('');
    setNewModelLabel('');
    setNewModelCaps(['chat']);
    setNewModelCapTouched(false);
  };

  const handleBatchImportModels = () => {
    const parsed = parseModelsText(batchModelsText);
    if (parsed.length === 0) {
      showToast('请输入至少一个有效模型 ID');
      return;
    }
    const existing = new Set(modelsList.map((m) => m.id.trim()));
    const fresh = parsed.filter((m) => !existing.has(m.id.trim()));
    if (fresh.length > 0) {
      setModelsList((prev) => {
        const latestExisting = new Set(prev.map((m) => m.id.trim()));
        const toAdd = fresh.filter((m) => !latestExisting.has(m.id.trim()));
        return [...toAdd, ...prev];
      });
    }
    setBatchModelsText('');
    setShowBatchImport(false);
    showToast(fresh.length > 0 ? `已批量添加 ${fresh.length} 个模型` : '输入的模型均已在列表中');
  };

  const updateModelField = (uid: string, patch: Partial<EditableModel>) => {
    setModelsList((prev) => prev.map((m) => (m.uid === uid ? { ...m, ...patch } : m)));
  };

  const toggleModelCap = (uid: string, cap: ModelCapability) => {
    setModelsList((prev) =>
      prev.map((m) => {
        if (m.uid !== uid) return m;
        if (m.capabilities.includes(cap)) {
          if (m.capabilities.length <= 1) return m;
          return { ...m, capabilities: m.capabilities.filter((c) => c !== cap) };
        }
        return { ...m, capabilities: [...m.capabilities, cap] };
      }),
    );
  };

  const removeModel = (uid: string) => {
    setModelsList((prev) => prev.filter((m) => m.uid !== uid));
  };

  const applyPreset = (pr: (typeof PROVIDER_PRESETS)[number]) => {
    setName(pr.label);
    setProviderType(pr.type);
    setBaseUrl(pr.baseUrl);
    const parsed = parseModelsText(pr.models);
    setModelsList((prev) => {
      if (!editingId || prev.length === 0) return parsed;
      const existing = new Set(prev.map((m) => m.id.trim()));
      const additions = parsed.filter((m) => !existing.has(m.id.trim()));
      return [...prev, ...additions];
    });
  };

  const canSubmitModal =
    Boolean(name.trim()) &&
    Boolean(baseUrl.trim()) &&
    !baseUrlError &&
    !timeoutError &&
    !retriesError &&
    !apiKey.includes('****') &&
    (Boolean(editingId) || providerType === 'openai_compatible' || Boolean(apiKey.trim())) &&
    emptyModelCount === 0 &&
    duplicateModelIds.length === 0 &&
    !saveProviderMutation.isPending;

  const activeProtoMeta = PROVIDER_TYPE_META[providerType] || PROVIDER_TYPE_META.openai_compatible;
  const editingBindings = editingId ? providerRouteBindings.get(editingId) || [] : [];

  const chatReplyRoute = useMemo(
    () => routes.find((r) => r.scene === 'chat_reply') || null,
    [routes],
  );

  return (
    <Layout
      toolbarActions={
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="seg-tabs">
            <button type="button" className={`seg-tab ${tab === 'providers' ? 'on' : ''}`} onClick={() => setTab('providers')}>
              模型供应商 ({providers.length})
            </button>
            <button type="button" className={`seg-tab ${tab === 'routes' ? 'on' : ''}`} onClick={() => setTab('routes')}>
              8 大场景路由
            </button>
            <button type="button" className={`seg-tab ${tab === 'usage' ? 'on' : ''}`} onClick={() => setTab('usage')}>
              Token 与调用日志
            </button>
          </div>
          {tab === 'providers' && (
            <button type="button" className="btn btn-primary" onClick={openCreateModal}>
              <Plus size={15} /> 添加 AI API
            </button>
          )}
        </div>
      }
    >
      {tab === 'providers' && (
        <section className="panel">
          <div className="panel-head">
            <h2>AI API 供应商</h2>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {chatReplyRoute?.primaryProviderName && chatReplyRoute?.primaryModel ? (
                <span className="badge badge-green">
                  在线 Agent 客服主模型：{chatReplyRoute.primaryProviderName} · {chatReplyRoute.primaryModel}
                </span>
              ) : (
                <span className="badge badge-amber">
                  新增启用供应商后将自动绑定至「在线客服主回复」
                </span>
              )}
            </div>
          </div>
          <table className="data-table provider-table">
            <thead>
              <tr>
                <th>供应商名称</th>
                <th>协议 / Base URL</th>
                <th>API Key</th>
                <th>可用模型与能力</th>
                <th>连通状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {providers.map((p) => {
                const bindings = providerRouteBindings.get(p.id) || [];
                const isTesting = testingProviderId === p.id;
                const isFetching = fetchingProviderId === p.id;
                const protoMeta = PROVIDER_TYPE_META[p.providerType] || {
                  short: p.providerType,
                  label: p.providerType,
                };
                return (
                  <tr key={p.id} className={!p.enabled ? 'provider-row-disabled' : undefined}>
                    <td style={{ minWidth: 168 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="provider-name-btn"
                          onClick={() => openEditModal(p)}
                          title="点击编辑该供应商配置"
                        >
                          {p.name}
                        </button>
                        {!p.enabled && <span className="badge badge-gray">已停用</span>}
                        {bindings.length > 0 && (
                          <span className="badge badge-blue" title="已绑定到场景路由">
                            {bindings.length} 场景
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--color-faint)', marginTop: 2, whiteSpace: 'nowrap' }}>
                        超时 {p.timeoutMs}ms · 重试 {p.maxRetries} 次
                      </div>
                    </td>
                    <td>
                      <div style={{ marginBottom: 4 }}>
                        <span className="badge badge-purple" title={p.providerType}>{protoMeta.short}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--color-sub)', wordBreak: 'break-all', maxWidth: 250 }}>
                        {p.baseUrl}
                      </div>
                    </td>
                    <td>
                      <span className="provider-key-chip">
                        <KeyRound size={11} style={{ color: 'var(--color-faint)', flexShrink: 0 }} />
                        {p.apiKeyMasked}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', maxWidth: 290 }}>
                        {p.models.slice(0, 5).map((m) => {
                          const caps = normalizeCapabilities(m.capabilities);
                          return (
                            <span
                              key={m.id}
                              className="provider-model-pill"
                              title={`${m.id} · 支持：${caps.join(' / ')}`}
                            >
                              <i className={`provider-cap-dot ${caps[0]}`} />
                              <span>{m.id}</span>
                            </span>
                          );
                        })}
                        {p.models.length > 5 && (
                          <button
                            type="button"
                            className="badge badge-blue"
                            style={{ border: 'none', cursor: 'pointer' }}
                            onClick={() => openEditModal(p)}
                            title="点击查看与编辑全部模型"
                          >
                            +{p.models.length - 5}
                          </button>
                        )}
                        {p.models.length === 0 && (
                          <span style={{ fontSize: 11.5, color: 'var(--color-faint)' }}>暂未配置模型</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          p.healthStatus === 'healthy'
                            ? 'badge-green'
                            : p.healthStatus === 'error'
                              ? 'badge-amber'
                              : 'badge-gray'
                        }`}
                      >
                        {p.healthStatus === 'healthy'
                          ? `健康 · ${p.lastLatencyMs ?? 0}ms`
                          : p.healthStatus === 'error'
                            ? '异常'
                            : '未测试'}
                      </span>
                      {p.lastError && (
                        <div style={{ fontSize: 11, color: '#CF1322', maxWidth: 200, marginTop: 3 }} title={p.lastError}>
                          {p.lastError.slice(0, 60)}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="provider-actions-cell">
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          onClick={() => openEditModal(p)}
                          title="编辑密钥、参数与支持模型"
                        >
                          <Pencil size={13} /> 编辑
                        </button>
                        {p.enabled &&
                          p.models.some((m) => normalizeCapabilities(m.capabilities).includes('chat')) &&
                          chatReplyRoute?.primaryProviderId !== p.id && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={bindDefaultMutation.isPending}
                              onClick={() => bindDefaultMutation.mutate(p.id)}
                              title="一键将该供应商设为在线 Agent 客服默认主模型"
                            >
                              <Sparkles size={13} /> 设为客服主模型
                            </button>
                          )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isTesting}
                          onClick={() => testProviderMutation.mutate({ id: p.id })}
                        >
                          <Activity size={13} /> {isTesting ? '探活中' : '探活'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isFetching}
                          onClick={() => fetchModelsMutation.mutate(p.id)}
                          title="自动拉取远程模型清单"
                        >
                          <RefreshCw size={13} className={isFetching ? 'spin-icon' : undefined} />{' '}
                          {isFetching ? '拉取中' : '拉取模型'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          title="删除该供应商"
                          onClick={() => setDeleteTarget(p)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {providers.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 36, color: 'var(--color-faint)' }}>
                    <KeyRound size={24} style={{ opacity: 0.4, marginBottom: 6 }} />
                    <div>尚未配置外部 AI API（系统当前运行在本地确定性降级模式）。点击右上角「添加 AI API」即刻开启全链路大模型能力。</div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      {tab === 'routes' && (
        <section className="panel">
          <div className="panel-head" style={{ flexWrap: 'wrap', gap: 10 }}>
            <h2>场景化模型路由</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--color-sub)' }}>配置作用域：</span>
              <select
                className="select"
                style={{ width: 220, height: 32 }}
                value={routeScopeSiteId}
                onChange={(e) => {
                  setRouteScopeSiteId(e.target.value);
                  setRouteDrafts({});
                }}
              >
                <option value="default">租户全局默认（所有站点继承）</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    站点覆写：{s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>业务场景</th>
                <th>主供应商 & 模型</th>
                <th>备用兜底（可选）</th>
                <th>温度 / 日 Token 上限</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {routes.map((raw) => {
                const r = getDraftRoute(raw);
                const meta = SCENE_META[r.scene] || { label: r.scene, desc: '', cap: 'chat' };
                const primaryProv = providers.find((p) => p.id === r.primaryProviderId);
                const fallbackProv = providers.find((p) => p.id === r.fallbackProviderId);
                return (
                  <tr key={r.scene}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 600 }}>{meta.label}</span>
                        {routeScopeSiteId !== 'default' && (
                          <span className={`badge ${raw.isOverride ? 'badge-blue' : 'badge-gray'}`}>
                            {raw.isOverride ? '单站覆写' : '继承全局'}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--color-faint)' }}>
                        <code>{r.scene}</code>
                      </div>
                    </td>
                    <td style={{ minWidth: 190 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <select
                          className="select"
                          value={r.primaryProviderId || ''}
                          onChange={(e) => {
                            const pid = e.target.value || null;
                            const chosen = providers.find((p) => p.id === pid);
                            const autoModel =
                              !r.primaryModel && chosen
                                ? chosen.models.find((m) => m.capabilities.includes(meta.cap))?.id ||
                                  chosen.models[0]?.id ||
                                  ''
                                : undefined;
                            patchRouteDraft(r.scene, {
                              primaryProviderId: pid,
                              ...(autoModel ? { primaryModel: autoModel } : {}),
                            });
                          }}
                        >
                          <option value="">-- 未绑定 --</option>
                          {providers.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                              {!p.enabled ? '（已停用）' : ''}
                            </option>
                          ))}
                        </select>
                        <input
                          className="input"
                          list={`models-${r.scene}-p`}
                          placeholder="输入或选择模型 ID"
                          value={r.primaryModel || ''}
                          onChange={(e) => patchRouteDraft(r.scene, { primaryModel: e.target.value })}
                        />
                        <datalist id={`models-${r.scene}-p`}>
                          {(primaryProv?.models || []).map((m) => (
                            <option key={m.id} value={m.id} />
                          ))}
                        </datalist>
                      </div>
                    </td>
                    <td style={{ minWidth: 160 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <select
                          className="select"
                          value={r.fallbackProviderId || ''}
                          onChange={(e) =>
                            patchRouteDraft(r.scene, { fallbackProviderId: e.target.value || null })
                          }
                        >
                          <option value="">无备用</option>
                          {providers.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                              {!p.enabled ? '（已停用）' : ''}
                            </option>
                          ))}
                        </select>
                        <input
                          className="input"
                          list={`models-${r.scene}-f`}
                          placeholder="备用模型 ID"
                          value={r.fallbackModel || ''}
                          onChange={(e) => patchRouteDraft(r.scene, { fallbackModel: e.target.value })}
                        />
                        <datalist id={`models-${r.scene}-f`}>
                          {(fallbackProv?.models || []).map((m) => (
                            <option key={m.id} value={m.id} />
                          ))}
                        </datalist>
                      </div>
                    </td>
                    <td style={{ minWidth: 150 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <input
                          className="input num"
                          type="number"
                          step="0.1"
                          min="0"
                          max="2"
                          value={r.temperature}
                          onChange={(e) => patchRouteDraft(r.scene, { temperature: Number(e.target.value) })}
                          title="Temperature"
                        />
                        <input
                          className="input num"
                          type="number"
                          placeholder="日 Token 上限"
                          value={r.dailyTokenLimit ?? ''}
                          onChange={(e) =>
                            patchRouteDraft(r.scene, {
                              dailyTokenLimit: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                        />
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={saveRouteMutation.isPending}
                          onClick={() => saveRouteMutation.mutate(r.scene)}
                        >
                          <Save size={13} /> {routeScopeSiteId === 'default' ? '保存' : '保存覆写'}
                        </button>
                        {routeScopeSiteId !== 'default' && raw.isOverride && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            title="移除该站点的独立覆写，恢复继承租户全局默认"
                            disabled={resetRouteOverrideMutation.isPending}
                            onClick={() => resetRouteOverrideMutation.mutate(r.scene)}
                          >
                            <RotateCcw size={13} /> 恢复继承
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {tab === 'usage' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <span style={{ fontSize: 12.5, color: 'var(--color-sub)' }}>
              统计范围：{selectedSite ? `当前站点「${selectedSite.name}」` : '全部站点（全租户汇总）'}
            </span>
            <div className="seg-tabs">
              {(['1d', '7d', '30d'] as const).map((rng) => (
                <button
                  key={rng}
                  type="button"
                  className={`seg-tab ${usageRange === rng ? 'on' : ''}`}
                  onClick={() => setUsageRange(rng)}
                >
                  近 {rng === '1d' ? '24小时' : rng === '7d' ? '7天' : '30天'}
                </button>
              ))}
            </div>
          </div>

          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">
                <span>总调用次数</span>
                <span className="badge badge-green num">
                  成功率 {usageData?.summary.successRatePct ?? 100}%
                </span>
              </div>
              <div className="kpi-value num">{usageData?.summary.totalCalls ?? 0}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">总 Token 消耗</div>
              <div className="kpi-value num">{(usageData?.summary.totalTokens ?? 0).toLocaleString()}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">平均响应延迟</div>
              <div className="kpi-value num">{usageData?.summary.avgLatencyMs ?? 0}ms</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">备用切换 / 报错</div>
              <div className="kpi-value num">
                {usageData?.summary.fallbackCalls ?? 0} / {usageData?.summary.errorCalls ?? 0}
              </div>
            </div>
          </div>

          <section className="panel">
            <div className="panel-head">
              <h2>最近 30 条 AI 调用明细</h2>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>场景</th>
                  <th>供应商 / 模型</th>
                  <th>Token</th>
                  <th>延迟</th>
                  <th>状态</th>
                  <th>时间</th>
                </tr>
              </thead>
              <tbody>
                {(usageData?.recent || []).map((u) => (
                  <tr key={u.id}>
                    <td><code>{u.scene}</code></td>
                    <td>{u.providerName} · <code>{u.model}</code></td>
                    <td className="num">{u.totalTokens}</td>
                    <td className="num">{u.latencyMs}ms</td>
                    <td>
                      <span className={`badge ${u.status === 'ok' ? 'badge-green' : u.status === 'fallback_ok' ? 'badge-blue' : 'badge-amber'}`}>
                        {u.status}
                      </span>
                      {u.errorCode && <div style={{ fontSize: 11, color: '#CF1322' }}>{u.errorCode}</div>}
                    </td>
                    <td className="num" style={{ fontSize: 11.5, color: 'var(--color-faint)' }}>
                      {new Date(u.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
                {(!usageData || usageData.recent.length === 0) && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 24, color: 'var(--color-faint)' }}>
                      暂无 AI API 调用记录
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* Centered Widescreen Provider Editor Modal (Create & Edit) */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div
            className="modal-card provider-editor-modal"
            role="dialog"
            aria-modal="true"
            aria-label={editingId ? '编辑 AI 模型供应商' : '添加 AI 模型供应商'}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Modal Header */}
            <div className="provider-modal-header">
              <div className="provider-modal-identity">
                <div className="provider-modal-icon">
                  {editingId ? <SlidersHorizontal size={18} /> : <KeyRound size={18} />}
                </div>
                <div className="provider-modal-title-wrap">
                  <div className="provider-modal-title-row">
                    <h3>{editingId ? `编辑 AI 供应商：${editingProvider?.name || name}` : '添加 AI 模型供应商 API'}</h3>
                    <span className="badge badge-purple">{activeProtoMeta.short}</span>
                    <span className={`badge ${enabled ? 'badge-green' : 'badge-gray'}`}>
                      {enabled ? '启用中' : '已停用'}
                    </span>
                    {editingProvider && (
                      <span
                        className={`badge ${
                          editingProvider.healthStatus === 'healthy'
                            ? 'badge-green'
                            : editingProvider.healthStatus === 'error'
                              ? 'badge-amber'
                              : 'badge-gray'
                        }`}
                      >
                        {editingProvider.healthStatus === 'healthy'
                          ? `健康 · ${editingProvider.lastLatencyMs ?? 0}ms`
                          : editingProvider.healthStatus === 'error'
                            ? '探活异常'
                            : '未测试'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="provider-modal-header-actions">
                {editingId && (
                  <>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      disabled={
                        testingProviderId === editingId ||
                        saveProviderMutation.isPending ||
                        (isEditDirty && !canSubmitModal)
                      }
                      onClick={() => {
                        if (isEditDirty) {
                          saveProviderMutation.mutate({ closeOnSuccess: false, runProbeAfter: true });
                        } else {
                          testProviderMutation.mutate({ id: editingId });
                        }
                      }}
                      title={isEditDirty ? '先保存当前修改，再发起接口探活测试' : '使用当前已保存配置发起探活测试'}
                    >
                      <Activity size={13} />{' '}
                      {testingProviderId === editingId
                        ? '探活中…'
                        : isEditDirty
                          ? '保存并探活'
                          : '探活测试'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={
                        fetchingProviderId === editingId ||
                        saveProviderMutation.isPending ||
                        (isEditDirty && !canSubmitModal)
                      }
                      onClick={() => {
                        if (isEditDirty) {
                          saveProviderMutation.mutate({ closeOnSuccess: false, runFetchAfter: true });
                        } else {
                          fetchModelsMutation.mutate(editingId);
                        }
                      }}
                      title={
                        isEditDirty
                          ? '先保存当前修改，再从远端拉取最新可用模型'
                          : '从供应商远端接口拉取最新可用模型'
                      }
                    >
                      <RefreshCw
                        size={13}
                        className={fetchingProviderId === editingId ? 'spin-icon' : undefined}
                      />{' '}
                      {fetchingProviderId === editingId
                        ? '拉取中…'
                        : isEditDirty
                          ? '保存并拉取'
                          : '拉取远程模型'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  title="关闭窗口 (Esc)"
                  onClick={() => setModalOpen(false)}
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            {/* Widescreen Split Body */}
            <div className="provider-modal-split">
              {/* Left Column: Basic Info, Protocol, API Key & Runtime Options */}
              <div className="provider-modal-left">
                {/* Quick Presets (expanded on Create, collapsible on Edit to keep key & options above fold) */}
                {(!editingId || showPresetsInEdit) ? (
                  <div className="provider-section">
                    <div className="provider-section-head">
                      <span className="provider-section-title">
                        <Sparkles size={14} style={{ color: 'var(--color-brand)' }} /> 快捷填充主流厂商预设
                      </span>
                      {editingId && (
                        <button
                          type="button"
                          className="provider-quick-pill"
                          onClick={() => setShowPresetsInEdit(false)}
                        >
                          收起预设
                        </button>
                      )}
                    </div>
                    <div className="provider-preset-strip">
                      {PROVIDER_PRESETS.map((pr) => (
                        <button
                          key={pr.label}
                          type="button"
                          className="provider-preset-chip"
                          onClick={() => applyPreset(pr)}
                        >
                          {pr.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10 }}>
                    <button
                      type="button"
                      className="provider-quick-pill"
                      onClick={() => setShowPresetsInEdit(true)}
                    >
                      <Sparkles size={11} />
                      套用厂商预设
                    </button>
                  </div>
                )}

                {/* Basic Connection & Protocol */}
                <div className="provider-section">
                  <div className="provider-section-head">
                    <span className="provider-section-title">
                      <Server size={14} style={{ color: 'var(--color-brand)' }} /> 基础信息与接口协议
                    </span>
                  </div>

                  <div className="grid-2" style={{ gap: 12 }}>
                    <div>
                      <label className="field-label">供应商名称 *</label>
                      <input
                        className="input"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="如：DeepSeek 生产环境"
                      />
                    </div>
                    <div>
                      <label className="field-label">服务启用状态</label>
                      <div className="provider-switch-row" style={{ height: 38, padding: '0 11px' }}>
                        <span style={{ fontSize: 12.5, fontWeight: 500, color: enabled ? 'var(--color-ink)' : 'var(--color-sub)' }}>
                          {enabled ? '已启用（参与路由调度）' : '已停用（自动跳过并兜底）'}
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          aria-label="切换供应商启用状态"
                          className={`provider-switch ${enabled ? 'is-on' : ''}`}
                          onClick={() => setEnabled((v) => !v)}
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="field-label">接口协议类型</label>
                    <div className="provider-proto-grid">
                      {(['openai_compatible', 'anthropic', 'gemini'] as const).map((pt) => {
                        const info = PROVIDER_TYPE_META[pt];
                        const active = providerType === pt;
                        return (
                          <button
                            key={pt}
                            type="button"
                            className={`provider-proto-card ${active ? 'is-active' : ''}`}
                            onClick={() => {
                              setProviderType(pt);
                              if (!baseUrl.trim()) setBaseUrl(info.defaultBaseUrl);
                            }}
                          >
                            <strong>{info.short}</strong>
                            <small>{info.hint}</small>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="field-label">Base URL *</label>
                    <input
                      className="input"
                      style={baseUrlError ? { borderColor: 'var(--status-red)' } : undefined}
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder={activeProtoMeta.defaultBaseUrl}
                    />
                    {baseUrlError && (
                      <div style={{ fontSize: 11.5, color: 'var(--status-red)', marginTop: 4 }}>
                        {baseUrlError}
                      </div>
                    )}
                  </div>
                </div>

                {/* API Key Credential */}
                <div className="provider-section">
                  <div className="provider-section-head">
                    <span className="provider-section-title">
                      <KeyRound size={14} style={{ color: 'var(--color-brand)' }} /> API Key 安全凭据
                    </span>
                  </div>

                  {editingProvider && (
                    <div className="provider-key-banner">
                      <span>
                        当前已存储密钥：<code style={{ color: 'var(--color-ink)', fontWeight: 600 }}>{editingProvider.apiKeyMasked}</code>
                      </span>
                      <span style={{ color: 'var(--color-faint)' }}>留空则保持原密钥不变</span>
                    </div>
                  )}

                  <div className="provider-key-wrap">
                    <input
                      className="input"
                      type={showApiKey ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder={
                        editingId
                          ? '输入新的 API Key 以更换（留空不修改原密钥）'
                          : providerType === 'openai_compatible'
                            ? 'sk-...（本地 Ollama 等免鉴权接口可留空）'
                            : '请输入 API Key（必填）'
                      }
                    />
                    <button
                      type="button"
                      className="provider-key-eye"
                      onClick={() => setShowApiKey((v) => !v)}
                      title={showApiKey ? '隐藏密钥' : '明文查看输入内容'}
                      aria-label={showApiKey ? '隐藏密钥' : '明文查看输入内容'}
                    >
                      {showApiKey ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  {apiKey.includes('****') && (
                    <div style={{ fontSize: 11.5, color: 'var(--status-amber)' }}>
                      检测到输入内容包含脱敏星号 `****`，请粘贴完整的真实密钥，或清空以保留原密钥。
                    </div>
                  )}
                </div>

                {/* Runtime Support Options: Timeout, Retries & Custom Headers */}
                <div className="provider-section">
                  <div className="provider-section-head">
                    <span className="provider-section-title">
                      <SlidersHorizontal size={14} style={{ color: 'var(--color-brand)' }} /> 支持项与运行参数
                    </span>
                  </div>

                  <div className="grid-2" style={{ gap: 12 }}>
                    <div>
                      <label className="field-label">请求超时时间 (ms)</label>
                      <input
                        className="input num"
                        style={timeoutError ? { borderColor: 'var(--status-red)' } : undefined}
                        type="number"
                        min={2000}
                        max={120000}
                        step={1000}
                        value={timeoutMsInput}
                        onChange={(e) => setTimeoutMsInput(e.target.value)}
                      />
                      {timeoutError && (
                        <div style={{ fontSize: 11, color: 'var(--status-red)', marginTop: 4 }}>
                          {timeoutError}
                        </div>
                      )}
                      <div className="provider-quick-pills">
                        {TIMEOUT_PRESETS.map((ms) => (
                          <button
                            key={ms}
                            type="button"
                            className={`provider-quick-pill num ${parsedTimeoutMs === ms ? 'is-active' : ''}`}
                            onClick={() => setTimeoutMsInput(String(ms))}
                          >
                            {ms / 1000}s
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="field-label">失败自动重试次数</label>
                      <input
                        className="input num"
                        style={retriesError ? { borderColor: 'var(--status-red)' } : undefined}
                        type="number"
                        min={0}
                        max={5}
                        step={1}
                        value={maxRetriesInput}
                        onChange={(e) => setMaxRetriesInput(e.target.value)}
                      />
                      {retriesError && (
                        <div style={{ fontSize: 11, color: 'var(--status-red)', marginTop: 4 }}>
                          {retriesError}
                        </div>
                      )}
                      <div className="provider-quick-pills">
                        {RETRY_PRESETS.map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            className={`provider-quick-pill num ${parsedMaxRetries === cnt ? 'is-active' : ''}`}
                            onClick={() => setMaxRetriesInput(String(cnt))}
                          >
                            {cnt} 次
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Custom Extra Headers */}
                  <div className="provider-headers-box">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-ink)' }}>
                        自定义请求头 (Extra Headers)
                      </div>
                      {editingId ? (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={overrideHeaders}
                          aria-label="是否覆盖自定义请求头"
                          className={`provider-switch ${overrideHeaders ? 'is-on' : ''}`}
                          onClick={() => {
                            setOverrideHeaders((prev) => {
                              const next = !prev;
                              if (next && extraHeaders.length === 0) {
                                setExtraHeaders([{ uid: nextUid('hdr'), key: '', value: '' }]);
                              }
                              return next;
                            });
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setExtraHeaders((prev) => [...prev, { uid: nextUid('hdr'), key: '', value: '' }])
                          }
                        >
                          <Plus size={12} /> 添加 Header
                        </button>
                      )}
                    </div>

                    {(!editingId || overrideHeaders) && (
                      <>
                        {extraHeaders.map((h) => (
                          <div key={h.uid} className="provider-header-kv">
                            <input
                              className="input"
                              style={{ height: 32, fontSize: 12 }}
                              placeholder="Header 名（如 HTTP-Referer）"
                              value={h.key}
                              onChange={(e) =>
                                setExtraHeaders((prev) =>
                                  prev.map((item) => (item.uid === h.uid ? { ...item, key: e.target.value } : item)),
                                )
                              }
                            />
                            <input
                              className="input"
                              style={{ height: 32, fontSize: 12 }}
                              placeholder="Header 值"
                              value={h.value}
                              onChange={(e) =>
                                setExtraHeaders((prev) =>
                                  prev.map((item) => (item.uid === h.uid ? { ...item, value: e.target.value } : item)),
                                )
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              title="移除该 Header"
                              onClick={() =>
                                setExtraHeaders((prev) => prev.filter((item) => item.uid !== h.uid))
                              }
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                        {editingId && (
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: 11, color: 'var(--color-faint)' }}>
                              {extraHeaders.filter((h) => h.key.trim()).length === 0
                                ? '保存时将清空原有自定义请求头'
                                : `将加密写入 ${extraHeaders.filter((h) => h.key.trim()).length} 条请求头`}
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                setExtraHeaders((prev) => [...prev, { uid: nextUid('hdr'), key: '', value: '' }])
                              }
                            >
                              <Plus size={12} /> 新增一行
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Column: Supported Models & Capabilities Manager */}
              <div className="provider-modal-right">
                <div className="provider-section-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="provider-section-title">
                      <Cpu size={14} style={{ color: 'var(--color-brand)' }} /> 支持的模型与能力配置
                    </span>
                    <span className="badge badge-blue num">共 {modelStats.total} 个</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${showBatchImport ? 'btn-soft' : ''}`}
                      onClick={() => setShowBatchImport((v) => !v)}
                    >
                      <ListPlus size={13} /> 批量导入
                    </button>
                  </div>
                </div>

                {/* Add New Model Card */}
                <div className="provider-add-model-card">
                  <div className="provider-add-model-inputs">
                    <input
                      className="input"
                      style={{ height: 34 }}
                      placeholder="输入新模型 ID（如 deepseek-chat / text-embedding-3-small）"
                      value={newModelId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewModelId(val);
                        if (!newModelCapTouched && val.trim()) {
                          setNewModelCaps(inferCapabilities(val));
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddModel();
                        }
                      }}
                    />
                    <input
                      className="input"
                      style={{ height: 34 }}
                      placeholder="显示别名（可选，默认同模型 ID）"
                      value={newModelLabel}
                      onChange={(e) => setNewModelLabel(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddModel();
                        }
                      }}
                    />
                  </div>
                  <div className="provider-add-model-bar">
                    <div className="provider-cap-group">
                      <span style={{ fontSize: 11.5, color: 'var(--color-sub)', marginRight: 2 }}>支持能力：</span>
                      {(['chat', 'embedding', 'rerank'] as const).map((cap) => {
                        const active = newModelCaps.includes(cap);
                        return (
                          <button
                            key={cap}
                            type="button"
                            aria-pressed={active}
                            className={`cap-chip ${CAPABILITY_META[cap].badgeCls} ${active ? 'is-active' : ''}`}
                            onClick={() => toggleNewModelCap(cap)}
                          >
                            <i className={`provider-cap-dot ${cap}`} />
                            {CAPABILITY_META[cap].label}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!newModelId.trim()}
                      onClick={handleAddModel}
                    >
                      <Plus size={13} /> 添加模型
                    </button>
                  </div>
                </div>

                {/* Optional Batch Import Area */}
                {showBatchImport && (
                  <div className="provider-add-model-card" style={{ borderColor: 'var(--color-brand-line)', background: '#F4F8FF' }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-ink)' }}>
                      批量粘贴模型清单（逗号或换行分隔，支持 `模型ID:chat|embedding|rerank`）
                    </div>
                    <textarea
                      className="textarea"
                      rows={3}
                      style={{ height: 'auto', padding: '8px 10px', fontFamily: 'ui-monospace, monospace', fontSize: 12 }}
                      placeholder={'deepseek-chat:chat\ndeepseek-reasoner:chat\ntext-embedding-3-small:embedding'}
                      value={batchModelsText}
                      onChange={(e) => setBatchModelsText(e.target.value)}
                    />
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                      <button type="button" className="btn btn-sm" onClick={() => setShowBatchImport(false)}>
                        收起
                      </button>
                      <button type="button" className="btn btn-primary btn-sm" onClick={handleBatchImportModels}>
                        解析并追加
                      </button>
                    </div>
                  </div>
                )}

                {/* Filter & Search Bar */}
                {modelsList.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <div className="provider-cap-group">
                      <button
                        type="button"
                        className={`provider-quick-pill ${modelCapFilter === 'all' ? 'is-active' : ''}`}
                        onClick={() => setModelCapFilter('all')}
                      >
                        全部 ({modelStats.total})
                      </button>
                      <button
                        type="button"
                        className={`provider-quick-pill ${modelCapFilter === 'chat' ? 'is-active' : ''}`}
                        onClick={() => setModelCapFilter('chat')}
                      >
                        对话 ({modelStats.chat})
                      </button>
                      <button
                        type="button"
                        className={`provider-quick-pill ${modelCapFilter === 'embedding' ? 'is-active' : ''}`}
                        onClick={() => setModelCapFilter('embedding')}
                      >
                        向量 ({modelStats.embedding})
                      </button>
                      <button
                        type="button"
                        className={`provider-quick-pill ${modelCapFilter === 'rerank' ? 'is-active' : ''}`}
                        onClick={() => setModelCapFilter('rerank')}
                      >
                        精排 ({modelStats.rerank})
                      </button>
                    </div>

                    {modelsList.length >= 4 && (
                      <div style={{ position: 'relative', width: 190 }}>
                        <Search
                          size={13}
                          style={{
                            position: 'absolute',
                            left: 9,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            color: 'var(--color-faint)',
                            pointerEvents: 'none',
                          }}
                        />
                        <input
                          className="input"
                          style={{ height: 28, paddingLeft: 28, fontSize: 12 }}
                          placeholder="筛选模型 ID…"
                          value={modelSearch}
                          onChange={(e) => setModelSearch(e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                )}

                {emptyModelCount > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--status-red-bg)',
                      color: 'var(--status-red)',
                      fontSize: 12,
                      fontWeight: 500,
                    }}
                  >
                    <AlertTriangle size={14} /> 存在 {emptyModelCount} 条未填写模型 ID 的空行，请补全或删除后再保存。
                  </div>
                )}

                {duplicateModelIds.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--status-amber-bg)',
                      color: 'var(--status-amber)',
                      fontSize: 12,
                      fontWeight: 500,
                    }}
                  >
                    <AlertTriangle size={14} /> 检测到重复模型 ID：{duplicateModelIds.join('、')}，请修改或删除重复项后再保存。
                  </div>
                )}

                {/* Editable Model List */}
                <div className="provider-model-list">
                  {filteredModels.map((m) => {
                    const isEmpty = !m.id.trim();
                    const isDup = !isEmpty && duplicateModelIds.includes(m.id.trim());
                    const canProbeThisModel = Boolean(editingId && !isEmpty && m.capabilities.includes('chat'));
                    const isProbingThis = testingProviderId === editingId && testingModelId === m.id.trim();
                    return (
                      <div
                        key={m.uid}
                        className="provider-model-row"
                        style={
                          isEmpty
                            ? { borderColor: 'var(--status-red)' }
                            : isDup
                              ? { borderColor: 'var(--status-amber)' }
                              : undefined
                        }
                      >
                        <div className="provider-model-row-top">
                          <input
                            className="input"
                            style={{
                              fontFamily: 'ui-monospace, monospace',
                              ...(isEmpty ? { borderColor: 'var(--status-red)' } : {}),
                            }}
                            value={m.id}
                            placeholder="模型 ID（必填）"
                            onChange={(e) => updateModelField(m.uid, { id: e.target.value })}
                          />
                          <input
                            className="input"
                            value={m.label}
                            placeholder="显示别名（可选）"
                            onChange={(e) => updateModelField(m.uid, { label: e.target.value })}
                          />
                          <div style={{ display: 'flex', gap: 5 }}>
                            {canProbeThisModel && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ height: 32, padding: '0 8px' }}
                                disabled={Boolean(testingProviderId) || isEditDirty}
                                title={
                                  isEditDirty
                                    ? '请先点击底部保存修改后再单独测试模型'
                                    : `使用模型 ${m.id} 发起单次探活`
                                }
                                onClick={() =>
                                  editingId &&
                                  testProviderMutation.mutate({ id: editingId, testModel: m.id.trim() })
                                }
                              >
                                <Activity size={12} /> {isProbingThis ? '测试中' : '测通'}
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              style={{ height: 32, padding: '0 8px' }}
                              title="移除该模型"
                              onClick={() => removeModel(m.uid)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>

                        <div className="provider-model-row-bottom">
                          <div className="provider-cap-group">
                            {(['chat', 'embedding', 'rerank'] as const).map((cap) => {
                              const active = m.capabilities.includes(cap);
                              return (
                                <button
                                  key={cap}
                                  type="button"
                                  aria-pressed={active}
                                  className={`cap-chip ${CAPABILITY_META[cap].badgeCls} ${active ? 'is-active' : ''}`}
                                  onClick={() => toggleModelCap(m.uid, cap)}
                                >
                                  <i className={`provider-cap-dot ${cap}`} />
                                  {CAPABILITY_META[cap].label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {modelsList.length === 0 && (
                    <div
                      style={{
                        textAlign: 'center',
                        padding: '28px 16px',
                        borderRadius: 10,
                        border: '1px dashed var(--color-control-line)',
                        background: 'var(--color-surface)',
                        color: 'var(--color-faint)',
                        fontSize: 12,
                      }}
                    >
                      当前模型清单为空。可在上方手动添加模型、批量导入，或点击右上角「拉取远程模型」自动同步。
                    </div>
                  )}

                  {modelsList.length > 0 && filteredModels.length === 0 && (
                    <div
                      style={{
                        textAlign: 'center',
                        padding: 20,
                        color: 'var(--color-faint)',
                        fontSize: 12,
                      }}
                    >
                      没有符合当前筛选条件的模型
                    </div>
                  )}
                </div>

                {/* Bound Scene Routes Info (Edit Mode) */}
                {editingId && editingBindings.length > 0 && (
                  <div className="provider-bound-scenes">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--color-ink)' }}>
                      <Layers size={13} style={{ color: 'var(--color-brand)' }} /> 当前关联的场景路由 ({editingBindings.length})
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {editingBindings.map((b, idx) => (
                        <span key={`${b.scene}-${b.role}-${idx}`} className={`badge ${b.role === 'primary' ? 'badge-blue' : 'badge-gray'}`}>
                          {SCENE_META[b.scene]?.label || b.scene}
                          {b.role === 'fallback' ? ' (备用)' : ''}
                          {b.model ? ` · ${b.model}` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Sticky Modal Footer */}
            <div className="provider-modal-footer">
              <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {probeBanner ? (
                  <span className={`provider-probe-banner ${probeBanner.ok ? 'ok' : 'err'}`}>
                    {probeBanner.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                    {probeBanner.text}
                  </span>
                ) : editingId && isEditDirty ? (
                  <span style={{ fontSize: 12, color: 'var(--color-sub)' }}>有未保存修改</span>
                ) : null}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!canSubmitModal}
                  onClick={() => saveProviderMutation.mutate({ closeOnSuccess: true })}
                >
                  <Save size={14} />{' '}
                  {saveProviderMutation.isPending
                    ? '保存中…'
                    : editingId
                      ? '保存修改'
                      : '加密保存'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Safe Delete Confirmation Dialog */}
      {deleteTarget && (
        <div
          className="modal-backdrop modal-confirm-backdrop"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="modal-card"
            role="alertdialog"
            aria-modal="true"
            style={{ width: 'min(440px, 100%)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-head">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <AlertTriangle size={16} style={{ color: 'var(--status-red)' }} /> 确认删除 AI 供应商
              </h3>
              <button type="button" className="btn btn-sm" onClick={() => setDeleteTarget(null)}>
                <X size={14} />
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 13, color: 'var(--color-ink)', lineHeight: 1.6 }}>
                确定要删除供应商 <strong>「{deleteTarget.name}」</strong> 吗？该操作不可恢复，其加密密钥与模型清单将被永久移除。
              </div>
              {(providerRouteBindings.get(deleteTarget.id)?.length || 0) > 0 && (
                <div
                  style={{
                    padding: '9px 11px',
                    borderRadius: 8,
                    background: 'var(--status-amber-bg)',
                    color: 'var(--status-amber)',
                    fontSize: 12,
                  }}
                >
                  注意：该供应商在当前作用域下已绑定 {providerRouteBindings.get(deleteTarget.id)?.length} 个业务场景路由，删除后对应场景将自动解除绑定。
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button type="button" className="btn" onClick={() => setDeleteTarget(null)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={deleteProviderMutation.isPending}
                  onClick={() => deleteProviderMutation.mutate(deleteTarget.id)}
                >
                  <Trash2 size={13} /> {deleteProviderMutation.isPending ? '删除中…' : '确认删除'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </Layout>
  );
}

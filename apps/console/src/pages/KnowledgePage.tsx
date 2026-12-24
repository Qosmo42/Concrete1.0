import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Cpu,
  DatabaseZap,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  Layers,
  Merge,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Scissors,
  Search,
  SlidersHorizontal,
  Sparkles,
  Split,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import {
  apiFetch,
  AsyncJobItem,
  ChunkPreviewResponse,
  EmbeddingConfigResponse,
  EmbeddingSetupResponse,
  FaqCandidateItem,
  KnowledgeChunkConfig,
  KnowledgeChunkItem,
  KnowledgeChunkMode,
  KnowledgeSourceDetail,
  KnowledgeSourceItem,
  ProgramChunkStrategy,
  RagChunkHit,
  ScopeMode,
} from '../lib/api';
import { useSiteContext } from '../context/SiteContext';

const TYPE_LABELS: Record<string, string> = {
  file: '文档 / Markdown',
  faq: 'FAQ 集合',
  sitemap: '站点网页',
  api: '外部同步',
};

const CHUNK_MODE_META: Record<
  KnowledgeChunkMode,
  { label: string; short: string; badgeCls: string; desc: string }
> = {
  none: {
    label: '不切片（整篇）',
    short: '整篇入库',
    badgeCls: 'badge-gray',
    desc: '整篇作为单条完整知识检索，适合短公告、单条规则或精简问答',
  },
  program: {
    label: '程序切片',
    short: '程序切片',
    badgeCls: 'badge-blue',
    desc: '按标题层级、段落、分隔符或固定字数快速切分，无需依赖模型',
  },
  model: {
    label: '模型切片',
    short: '模型语义切片',
    badgeCls: 'badge-purple',
    desc: '调用向量化模型计算句段语义相似度，自动识别话题切换点并向量化',
  },
};

const EMBEDDING_PRESETS = [
  {
    key: 'dashscope',
    label: '通义千问 DashScope',
    name: '通义千问 Embedding',
    providerType: 'openai_compatible' as const,
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'text-embedding-v3',
    hint: '阿里云百炼 API Key · 原生支持中英多语种语义向量',
  },
  {
    key: 'openai',
    label: 'OpenAI 官方',
    name: 'OpenAI Embedding',
    providerType: 'openai_compatible' as const,
    baseUrl: 'https://api.openai.com/v1',
    model: 'text-embedding-3-small',
    hint: '标准 1536 维向量 · 高性价比通用语义检索',
  },
  {
    key: 'siliconflow',
    label: '硅基流动 SiliconFlow',
    name: 'SiliconFlow Embedding',
    providerType: 'openai_compatible' as const,
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'BAAI/bge-m3',
    hint: '支持 BAAI/bge-m3 与 BAAI/bge-large-zh-v1.5',
  },
  {
    key: 'zhipu',
    label: '智谱 BigModel',
    name: '智谱 Embedding',
    providerType: 'openai_compatible' as const,
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'embedding-3',
    hint: '智谱开放平台中文向量模型',
  },
  {
    key: 'gemini',
    label: 'Google Gemini',
    name: 'Google Gemini Embedding',
    providerType: 'gemini' as const,
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'text-embedding-004',
    hint: 'Google AI Studio API Key · 原生 embedContent 接口',
  },
  {
    key: 'ollama',
    label: '本地 Ollama',
    name: '本地 Ollama Embedding',
    providerType: 'openai_compatible' as const,
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'bge-m3',
    hint: '免 API Key（需开启 ALLOW_PRIVATE_AI_ENDPOINTS=true）',
  },
] as const;

interface EditableChunkDraft extends KnowledgeChunkItem {
  uid: string;
}

let chunkUidSeq = 0;
function nextChunkUid() {
  chunkUidSeq += 1;
  return `chunk-${Date.now()}-${chunkUidSeq}`;
}

function formatWithHeadingClient(heading: string, body: string): string {
  const trimmed = body.trim();
  if (!heading) return trimmed;
  const prefix = `【${heading}】`;
  if (trimmed.startsWith(prefix)) return trimmed;
  return `${prefix}\n${trimmed}`;
}

function splitLongPieceClient(text: string, maxLen: number, overlap: number): string[] {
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

function computeClientProgramChunks(
  rawText: string,
  mode: 'none' | 'program',
  cfg: KnowledgeChunkConfig,
): EditableChunkDraft[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  if (mode === 'none') {
    return [
      {
        uid: nextChunkUid(),
        chunkIndex: 1,
        sectionTitle: '',
        content: cleaned,
        charCount: cleaned.length,
      },
    ];
  }

  const maxLen = Math.max(120, Math.min(4000, Number(cfg.maxLen) || 460));
  const overlap = Math.max(0, Math.min(Math.floor(maxLen / 2), Number(cfg.overlap ?? 60)));

  if (cfg.strategy === 'fixed_window') {
    return splitLongPieceClient(cleaned, maxLen, overlap).map((p, idx) => ({
      uid: nextChunkUid(),
      chunkIndex: idx + 1,
      sectionTitle: '',
      content: p,
      charCount: p.length,
    }));
  }

  if (cfg.strategy === 'delimiter') {
    const unescaped = (cfg.delimiter || '\n\n')
      .replace(/\\r\\n/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t');
    const delim = unescaped || '\n\n';
    const parts = cleaned
      .split(delim)
      .map((p) => p.trim())
      .filter(Boolean);
    const out: EditableChunkDraft[] = [];
    let idx = 1;
    for (const part of parts) {
      for (const sub of splitLongPieceClient(part, maxLen, overlap)) {
        out.push({
          uid: nextChunkUid(),
          chunkIndex: idx++,
          sectionTitle: '',
          content: sub,
          charCount: sub.length,
        });
      }
    }
    return out.length > 0
      ? out
      : [
          {
            uid: nextChunkUid(),
            chunkIndex: 1,
            sectionTitle: '',
            content: cleaned.slice(0, maxLen),
            charCount: Math.min(cleaned.length, maxLen),
          },
        ];
  }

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

  const chunks: EditableChunkDraft[] = [];
  let idx = 1;
  for (const sec of sections) {
    if (!sec.body) {
      if (sec.heading) {
        const c = `【${sec.heading}】`;
        chunks.push({
          uid: nextChunkUid(),
          chunkIndex: idx++,
          sectionTitle: sec.heading,
          content: c,
          charCount: c.length,
        });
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
        const c = formatWithHeadingClient(sec.heading, buf);
        chunks.push({
          uid: nextChunkUid(),
          chunkIndex: idx++,
          sectionTitle: sec.heading,
          content: c,
          charCount: c.length,
        });
        buf = '';
      }
      if (para.length <= maxLen) {
        buf = para;
      } else {
        for (const piece of splitLongPieceClient(para, maxLen, overlap)) {
          const c = formatWithHeadingClient(sec.heading, piece);
          chunks.push({
            uid: nextChunkUid(),
            chunkIndex: idx++,
            sectionTitle: sec.heading,
            content: c,
            charCount: c.length,
          });
        }
      }
    }
    if (buf) {
      const c = formatWithHeadingClient(sec.heading, buf);
      chunks.push({
        uid: nextChunkUid(),
        chunkIndex: idx++,
        sectionTitle: sec.heading,
        content: c,
        charCount: c.length,
      });
    }
  }

  if (chunks.length > 0) return chunks;
  const fallback = cleaned.slice(0, maxLen);
  return [
    {
      uid: nextChunkUid(),
      chunkIndex: 1,
      sectionTitle: '',
      content: fallback,
      charCount: fallback.length,
    },
  ];
}

function renderSimpleMarkdown(md: string): React.ReactNode {
  if (!md.trim()) {
    return <div style={{ color: 'var(--color-faint)' }}>暂无正文内容</div>;
  }
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const elements: React.ReactNode[] = [];
  let listBuf: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listBuf.length === 0) return;
    elements.push(
      <ul key={`ul-${keyPrefix}`}>
        {listBuf.map((item, idx) => (
          <li key={idx}>{item}</li>
        ))}
      </ul>,
    );
    listBuf = [];
  };

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList(String(idx));
      return;
    }
    if (/^-{3,}$/.test(trimmed) || /^={3,}$/.test(trimmed)) {
      flushList(String(idx));
      elements.push(<hr key={`hr-${idx}`} />);
      return;
    }
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      flushList(String(idx));
      const level = hMatch[1].length;
      const text = hMatch[2];
      if (level === 1) elements.push(<h1 key={`h-${idx}`}>{text}</h1>);
      else if (level === 2) elements.push(<h2 key={`h-${idx}`}>{text}</h2>);
      else if (level === 3) elements.push(<h3 key={`h-${idx}`}>{text}</h3>);
      else elements.push(<h4 key={`h-${idx}`}>{text}</h4>);
      return;
    }
    const liMatch = trimmed.match(/^[-*•]\s+(.+)$/) || trimmed.match(/^\d+\.\s+(.+)$/);
    if (liMatch) {
      listBuf.push(liMatch[1]);
      return;
    }
    flushList(String(idx));
    elements.push(<p key={`p-${idx}`}>{line}</p>);
  });
  flushList('end');
  return elements;
}

interface GuidedEmbeddingFormProps {
  embConfig: EmbeddingConfigResponse | undefined;
  onConfigured: (res: EmbeddingSetupResponse) => void;
  onCancel?: () => void;
  compact?: boolean;
}

function GuidedEmbeddingForm({
  embConfig,
  onConfigured,
  onCancel,
  compact = false,
}: GuidedEmbeddingFormProps) {
  const existingProviders = embConfig?.providers || [];
  const hasExisting = existingProviders.length > 0;

  const [setupMode, setSetupMode] = useState<'existing_provider' | 'new_provider'>(
    hasExisting ? 'existing_provider' : 'new_provider',
  );
  const [selectedProviderId, setSelectedProviderId] = useState<string>(
    embConfig?.route?.providerId || existingProviders[0]?.id || '',
  );
  const [existingModel, setExistingModel] = useState<string>(embConfig?.route?.model || '');
  const [existingApiKey, setExistingApiKey] = useState('');

  // New provider fields
  const [createdProviderId, setCreatedProviderId] = useState<string | undefined>(undefined);
  const [provName, setProvName] = useState<string>(EMBEDDING_PRESETS[0].name);
  const [provType, setProvType] = useState<'openai_compatible' | 'gemini'>(
    EMBEDDING_PRESETS[0].providerType,
  );
  const [baseUrl, setBaseUrl] = useState<string>(EMBEDDING_PRESETS[0].baseUrl);
  const [apiKey, setApiKey] = useState('');
  const [newModel, setNewModel] = useState<string>(EMBEDDING_PRESETS[0].model);
  const [showKey, setShowKey] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!hasExisting && setupMode === 'existing_provider') {
      setSetupMode('new_provider');
    }
    if (hasExisting && !selectedProviderId && existingProviders[0]?.id) {
      setSelectedProviderId(existingProviders[0].id);
    }
  }, [hasExisting, setupMode, selectedProviderId, existingProviders]);

  const currentExistingProvider = useMemo(
    () => existingProviders.find((p) => p.id === selectedProviderId) || null,
    [existingProviders, selectedProviderId],
  );

  useEffect(() => {
    if (!currentExistingProvider) return;
    if (
      embConfig?.route?.providerId === currentExistingProvider.id &&
      embConfig?.route?.model
    ) {
      setExistingModel(embConfig.route.model);
      return;
    }
    if (currentExistingProvider.embeddingModels.length > 0) {
      setExistingModel(currentExistingProvider.embeddingModels[0]);
    } else if (currentExistingProvider.providerType === 'gemini') {
      setExistingModel('text-embedding-004');
    } else if (currentExistingProvider.baseUrl.includes('dashscope')) {
      setExistingModel('text-embedding-v3');
    } else if (currentExistingProvider.baseUrl.includes('siliconflow')) {
      setExistingModel('BAAI/bge-m3');
    } else {
      setExistingModel('text-embedding-3-small');
    }
  }, [currentExistingProvider, embConfig?.route?.providerId, embConfig?.route?.model]);

  const fetchRemoteModelsMutation = useMutation({
    mutationFn: (providerId: string) =>
      apiFetch<{
        ok: boolean;
        models: Array<{ id: string; label?: string; capabilities?: string[] }>;
        error?: string;
      }>(`/api/v1/ai/providers/${providerId}/fetch-models`, {
        method: 'POST',
        body: '{}',
      }),
    onSuccess: (res) => {
      if (!res.ok) {
        setFeedback({ ok: false, text: `拉取模型列表失败：${res.error || '远端无响应'}` });
        return;
      }
      const embModels = (res.models || []).filter(
        (m) =>
          (m.capabilities || []).includes('embedding') ||
          m.id.toLowerCase().includes('embed') ||
          m.id.toLowerCase().includes('bge-'),
      );
      if (embModels.length > 0) {
        setExistingModel(embModels[0].id);
        setFeedback({
          ok: true,
          text: `已发现 ${embModels.length} 个向量化模型，已自动填入 ${embModels[0].id}`,
        });
      } else {
        setFeedback({
          ok: true,
          text: `已拉取 ${res.models.length} 个模型，请手动确认或输入该供应商支持的向量模型 ID`,
        });
      }
    },
    onError: (err: Error) => setFeedback({ ok: false, text: `拉取失败：${err.message}` }),
  });

  const setupMutation = useMutation({
    mutationFn: () => {
      setFeedback(null);
      if (setupMode === 'existing_provider') {
        return apiFetch<EmbeddingSetupResponse>('/api/v1/knowledge/embedding-config', {
          method: 'POST',
          body: JSON.stringify({
            mode: 'existing_provider',
            providerId: selectedProviderId,
            model: existingModel.trim(),
            ...(existingApiKey.trim() ? { apiKey: existingApiKey.trim() } : {}),
            verify: true,
          }),
        });
      }
      return apiFetch<EmbeddingSetupResponse>('/api/v1/knowledge/embedding-config', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'new_provider',
          ...(createdProviderId ? { providerId: createdProviderId } : {}),
          name: provName.trim(),
          providerType: provType,
          baseUrl: baseUrl.trim(),
          apiKey: apiKey.trim(),
          model: newModel.trim(),
          verify: true,
        }),
      });
    },
    onSuccess: (res) => {
      if (setupMode === 'new_provider' && res.providerId) {
        setCreatedProviderId(res.providerId);
      }
      if (res.verified) {
        setFeedback({
          ok: true,
          text: `验证通过：${res.activeEmbeddingModel}（原始 ${res.origDim || 1536} 维 → 1536 维，耗时 ${
            res.latencyMs ?? 0
          }ms）`,
        });
        onConfigured(res);
      } else {
        setFeedback({
          ok: false,
          text: `向量接口验证未通过（原有生效路由未受影响）：${
            res.probeError || '请检查 API Key、Base URL 与向量模型名称是否正确'
          }`,
        });
      }
    },
    onError: (err: Error) => {
      setFeedback({ ok: false, text: err.message });
    },
  });

  const canSubmit =
    setupMode === 'existing_provider'
      ? Boolean(selectedProviderId && existingModel.trim())
      : Boolean(provName.trim() && baseUrl.trim() && newModel.trim());

  return (
    <div className={`kb-embed-guide-card ${embConfig?.configured ? 'is-ready' : ''}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
            <Cpu size={15} style={{ color: 'var(--color-brand)' }} />
            <span>
              {embConfig?.configured ? '向量化（Embedding）模型配置' : '配置向量化模型以启用模型语义切片'}
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--color-sub)', marginTop: 3 }}>
            模型切片会调用向量化模型计算相邻句段的余弦相似度，自动识别语义边界并同步生成 1536 维检索向量。
          </div>
        </div>
        {onCancel && (
          <button type="button" className="btn btn-sm" onClick={onCancel}>
            收起
          </button>
        )}
      </div>

      {hasExisting && (
        <div className="seg-tabs" style={{ alignSelf: 'flex-start' }}>
          <button
            type="button"
            className={`seg-tab ${setupMode === 'existing_provider' ? 'on' : ''}`}
            onClick={() => {
              setSetupMode('existing_provider');
              setFeedback(null);
            }}
          >
            复用已有供应商 ({existingProviders.length})
          </button>
          <button
            type="button"
            className={`seg-tab ${setupMode === 'new_provider' ? 'on' : ''}`}
            onClick={() => {
              setSetupMode('new_provider');
              setFeedback(null);
            }}
          >
            接入新向量供应商
          </button>
        </div>
      )}

      {setupMode === 'existing_provider' && currentExistingProvider ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className={compact ? '' : 'grid-2'} style={{ display: 'grid', gap: 10 }}>
            <div>
              <label className="field-label">选择 AI 供应商</label>
              <select
                className="select"
                style={{ height: 34 }}
                value={selectedProviderId}
                onChange={(e) => setSelectedProviderId(e.target.value)}
              >
                {existingProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}（{p.providerType === 'gemini' ? 'Gemini' : 'OpenAI 兼容'}）
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="field-label">向量化模型 ID (Embedding Model)</label>
                <button
                  type="button"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--color-brand)',
                    fontSize: 11,
                    cursor: 'pointer',
                    padding: 0,
                    marginBottom: 5,
                  }}
                  disabled={fetchRemoteModelsMutation.isPending}
                  onClick={() => fetchRemoteModelsMutation.mutate(currentExistingProvider.id)}
                >
                  {fetchRemoteModelsMutation.isPending ? '拉取中…' : '自动探测远端模型'}
                </button>
              </div>
              <input
                className="input"
                style={{ height: 34 }}
                value={existingModel}
                onChange={(e) => setExistingModel(e.target.value)}
                placeholder="例如 text-embedding-v3 或 text-embedding-3-small"
              />
            </div>
          </div>

          {currentExistingProvider.embeddingModels.length > 0 && (
            <div className="provider-quick-pills" style={{ marginTop: 0 }}>
              <span style={{ fontSize: 11, color: 'var(--color-faint)', alignSelf: 'center' }}>已登记向量模型：</span>
              {currentExistingProvider.embeddingModels.map((mid) => (
                <button
                  key={mid}
                  type="button"
                  className={`provider-quick-pill ${existingModel === mid ? 'is-active' : ''}`}
                  onClick={() => setExistingModel(mid)}
                >
                  {mid}
                </button>
              ))}
            </div>
          )}

          {!currentExistingProvider.hasApiKey && (
            <div>
              <label className="field-label">补充该供应商 API Key（本地免密服务可留空）</label>
              <div className="provider-key-wrap">
                <input
                  className="input"
                  style={{ height: 34 }}
                  type={showKey ? 'text' : 'password'}
                  value={existingApiKey}
                  onChange={(e) => setExistingApiKey(e.target.value)}
                  placeholder="sk-..."
                />
                <button
                  type="button"
                  className="provider-key-eye"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label="切换密钥可见"
                >
                  {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>
          )}

          <div style={{ fontSize: 11, color: 'var(--color-faint)' }}>
            接口地址：<code>{currentExistingProvider.baseUrl}</code> · 密钥状态：
            {currentExistingProvider.apiKeyMasked || '未设置'}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <label className="field-label">常用向量化服务一键预设</label>
            <div className="provider-preset-strip">
              {EMBEDDING_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  className="provider-preset-chip"
                  title={preset.hint}
                  onClick={() => {
                    setProvName(preset.name);
                    setProvType(preset.providerType);
                    setBaseUrl(preset.baseUrl);
                    setNewModel(preset.model);
                    setFeedback(null);
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <div>
              <label className="field-label">供应商名称</label>
              <input
                className="input"
                style={{ height: 34 }}
                value={provName}
                onChange={(e) => setProvName(e.target.value)}
                placeholder="例如：通义千问 Embedding"
              />
            </div>
            <div>
              <label className="field-label">接口协议类型</label>
              <select
                className="select"
                style={{ height: 34 }}
                value={provType}
                onChange={(e) => setProvType(e.target.value as 'openai_compatible' | 'gemini')}
              >
                <option value="openai_compatible">OpenAI 兼容 (/embeddings)</option>
                <option value="gemini">Google Gemini (:embedContent)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="field-label">接口 Base URL</label>
            <input
              className="input"
              style={{ height: 34 }}
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1"
            />
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <div>
              <label className="field-label">API Key（AES-256-GCM 加密存储）</label>
              <div className="provider-key-wrap">
                <input
                  className="input"
                  style={{ height: 34 }}
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={baseUrl.includes('11434') ? '本地 Ollama 可留空' : '粘贴 API Key...'}
                />
                <button
                  type="button"
                  className="provider-key-eye"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label="切换密钥可见"
                >
                  {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>
            <div>
              <label className="field-label">向量化模型名称 (Model ID)</label>
              <input
                className="input"
                style={{ height: 34 }}
                value={newModel}
                onChange={(e) => setNewModel(e.target.value)}
                placeholder="text-embedding-v3 / text-embedding-3-small"
              />
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`provider-probe-banner ${feedback.ok ? 'ok' : 'err'}`}
          style={{ width: '100%', lineHeight: 1.45 }}
        >
          {feedback.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        {onCancel && (
          <button type="button" className="btn btn-sm" onClick={onCancel}>
            取消
          </button>
        )}
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={!canSubmit || setupMutation.isPending}
          onClick={() => setupMutation.mutate()}
        >
          <CheckCircle2 size={13} />
          {setupMutation.isPending ? '正在验证向量接口…' : '验证连通性并保存配置'}
        </button>
      </div>
    </div>
  );
}

export function KnowledgePage() {
  const queryClient = useQueryClient();
  const { sites, selectedSiteId: globalSiteId, selectedSite: globalSite } = useSiteContext();
  const quickUploadInputRef = useRef<HTMLInputElement | null>(null);
  const editorImportInputRef = useRef<HTMLInputElement | null>(null);
  const docTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const detailReqSeqRef = useRef<number>(0);

  const [tab, setTab] = useState<'sources' | 'faq' | 'search'>('sources');
  const [scopeMode, setScopeMode] = useState<ScopeMode>('effective');
  const [faqFilter, setFaqFilter] = useState<'all' | 'draft' | 'approved' | 'published'>('all');

  // Table filter & batch selection states
  const [searchKeyword, setSearchKeyword] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Delete confirmation modal state (supports single or batch deletion)
  const [deleteConfirmTargets, setDeleteConfirmTargets] = useState<KnowledgeSourceItem[] | null>(
    null,
  );

  // Standalone Guided Embedding Modal (opened from table header badge)
  const [showEmbeddingModal, setShowEmbeddingModal] = useState(false);

  // Widescreen Knowledge Editor & Chunking Workbench state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [edTitle, setEdTitle] = useState('');
  const [edType, setEdType] = useState<'sitemap' | 'file' | 'faq' | 'api'>('file');
  const [edAudience, setEdAudience] = useState<'public' | 'authenticated' | 'vip'>('public');
  const [edSiteIds, setEdSiteIds] = useState<string[]>([]);
  const [edSourceUrl, setEdSourceUrl] = useState('');
  const [edContent, setEdContent] = useState('');
  const [docViewTab, setDocViewTab] = useState<'write' | 'preview'>('write');

  // Chunking states inside Editor
  const [edChunkMode, setEdChunkMode] = useState<KnowledgeChunkMode>('program');
  const [edStrategy, setEdStrategy] = useState<ProgramChunkStrategy>('heading_paragraph');
  const [edMaxLenInput, setEdMaxLenInput] = useState<string>('460');
  const [edOverlapInput, setEdOverlapInput] = useState<string>('60');
  const [edDelimiter, setEdDelimiter] = useState<string>('\\n\\n');
  const [edSemanticThreshold, setEdSemanticThreshold] = useState<number>(0.72);
  const [chunkDrafts, setChunkDrafts] = useState<EditableChunkDraft[]>([]);
  const [chunksLocked, setChunksLocked] = useState(false);
  const [needsModelReslice, setNeedsModelReslice] = useState(false);
  const [activeEditChunkUid, setActiveEditChunkUid] = useState<string | null>(null);
  const [showInlineEmbedSetup, setShowInlineEmbedSetup] = useState(false);
  const [modelSliceBanner, setModelSliceBanner] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [syncingSourceId, setSyncingSourceId] = useState<string | null>(null);

  // Hybrid search test
  const [query, setQuery] = useState('如何用一行代码接入官网？');
  const [searchSiteId, setSearchSiteId] = useState(globalSiteId);

  const [hits, setHits] = useState<RagChunkHit[]>([]);
  const [searchEngine, setSearchEngine] = useState('');
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [editingFaq, setEditingFaq] = useState<FaqCandidateItem | null>(null);
  const [editFaqQ, setEditFaqQ] = useState('');
  const [editFaqSimilar, setEditFaqSimilar] = useState('');
  const [editFaqA, setEditFaqA] = useState('');
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast('');
      toastTimerRef.current = null;
    }, 3200);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setSearchSiteId(globalSiteId);
    setSelectedIds([]);
  }, [globalSiteId, scopeMode]);

  // Escape shortcut for modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deleteConfirmTargets) {
        setDeleteConfirmTargets(null);
      } else if (showEmbeddingModal) {
        setShowEmbeddingModal(false);
      } else if (editingFaq) {
        setEditingFaq(null);
      } else if (editorOpen) {
        detailReqSeqRef.current += 1;
        setEditorOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteConfirmTargets, showEmbeddingModal, editingFaq, editorOpen]);

  const scopeQs =
    globalSiteId !== 'all'
      ? `siteId=${encodeURIComponent(globalSiteId)}&scopeMode=${scopeMode}`
      : '';

  const { data: srcData } = useQuery({
    queryKey: ['knowledge-sources', globalSiteId, scopeMode],
    queryFn: () =>
      apiFetch<{
        embeddingConfigured: boolean;
        activeEmbeddingModel: string | null;
        hasStaleEmbeddings: boolean;
        items: KnowledgeSourceItem[];
      }>(`/api/v1/knowledge/sources${scopeQs ? `?${scopeQs}` : ''}`),
  });

  const { data: embConfig, refetch: refetchEmbConfig } = useQuery({
    queryKey: ['knowledge-embedding-config', globalSiteId],
    queryFn: () =>
      apiFetch<EmbeddingConfigResponse>(
        `/api/v1/knowledge/embedding-config${
          globalSiteId !== 'all' ? `?siteId=${encodeURIComponent(globalSiteId)}` : ''
        }`,
      ),
  });

  const { data: faqData } = useQuery({
    queryKey: ['faq-candidates', faqFilter, globalSiteId, scopeMode],
    queryFn: () =>
      apiFetch<{ items: FaqCandidateItem[] }>(
        `/api/v1/faq/candidates?status=${faqFilter}${scopeQs ? `&${scopeQs}` : ''}`,
      ),
  });

  const { data: jobData } = useQuery({
    queryKey: ['kb-job', activeJobId],
    queryFn: () => apiFetch<{ item: AsyncJobItem }>(`/api/v1/jobs/${activeJobId}`),
    enabled: Boolean(activeJobId),
    refetchInterval: (q) => {
      const st = q.state.data?.item?.status;
      if (st === 'succeeded' || st === 'failed') {
        queryClient.invalidateQueries({ queryKey: ['knowledge-sources'] });
        queryClient.invalidateQueries({ queryKey: ['faq-candidates'] });
        queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
        queryClient.invalidateQueries({ queryKey: ['sites'] });
        return false;
      }
      return 1200;
    },
  });

  const allSources = srcData?.items || [];
  const filteredSources = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return allSources.filter((s) => {
      if (typeFilter !== 'all' && s.type !== typeFilter) return false;
      const sMode = s.chunkMode || 'program';
      if (modeFilter !== 'all' && sMode !== modeFilter) return false;
      if (
        kw &&
        !s.title.toLowerCase().includes(kw) &&
        !(s.sourceUrl || '').toLowerCase().includes(kw)
      ) {
        return false;
      }
      return true;
    });
  }, [allSources, searchKeyword, typeFilter, modeFilter]);

  const selectedSources = useMemo(() => {
    const set = new Set(selectedIds);
    return allSources.filter((s) => set.has(s.id));
  }, [allSources, selectedIds]);

  const allVisibleSelected =
    filteredSources.length > 0 && filteredSources.every((s) => selectedIds.includes(s.id));

  const edMaxLen = useMemo(() => {
    const num = Number(edMaxLenInput);
    const fallback = edChunkMode === 'model' ? 520 : 460;
    if (!Number.isFinite(num) || num <= 0) return fallback;
    return Math.max(120, Math.min(4000, Math.round(num)));
  }, [edMaxLenInput, edChunkMode]);

  const edOverlap = useMemo(() => {
    const num = Number(edOverlapInput);
    if (!Number.isFinite(num) || edOverlapInput.trim() === '') return 60;
    return Math.max(0, Math.min(Math.floor(edMaxLen / 2), Math.round(num)));
  }, [edOverlapInput, edMaxLen]);

  const currentChunkConfig = useMemo<KnowledgeChunkConfig>(
    () => ({
      strategy: edStrategy,
      maxLen: edMaxLen,
      minLen: 80,
      overlap: edOverlap,
      delimiter: edDelimiter || '\\n\\n',
      semanticThreshold: edSemanticThreshold,
    }),
    [edStrategy, edMaxLen, edOverlap, edDelimiter, edSemanticThreshold],
  );

  // Auto-update client programmatic / whole chunks when content or programmatic parameters change
  useEffect(() => {
    if (!editorOpen || loadingDetail) return;
    if (edChunkMode === 'model') return;
    if (chunksLocked) return;
    const timer = window.setTimeout(() => {
      const next = computeClientProgramChunks(edContent, edChunkMode, currentChunkConfig);
      setChunkDrafts(next);
    }, 140);
    return () => window.clearTimeout(timer);
  }, [editorOpen, loadingDetail, edContent, edChunkMode, currentChunkConfig, chunksLocked]);

  const invalidateKnowledgeQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['knowledge-sources'] });
    queryClient.invalidateQueries({ queryKey: ['knowledge-embedding-config'] });
    queryClient.invalidateQueries({ queryKey: ['ai-providers'] });
    queryClient.invalidateQueries({ queryKey: ['ai-routes'] });
    queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
    queryClient.invalidateQueries({ queryKey: ['sites'] });
  };

  const closeEditor = () => {
    detailReqSeqRef.current += 1;
    setLoadingDetail(false);
    setEditorOpen(false);
  };

  const openCreateEditor = () => {
    detailReqSeqRef.current += 1;
    setEditingSourceId(null);
    setLoadingDetail(false);
    setEdTitle('');
    setEdType('file');
    setEdAudience('public');
    setEdSiteIds(globalSiteId !== 'all' ? [globalSiteId] : []);
    setEdSourceUrl('');
    setEdContent('');
    setDocViewTab('write');
    setEdChunkMode('program');
    setEdStrategy('heading_paragraph');
    setEdMaxLenInput('460');
    setEdOverlapInput('60');
    setEdDelimiter('\\n\\n');
    setEdSemanticThreshold(0.72);
    setChunkDrafts([]);
    setChunksLocked(false);
    setNeedsModelReslice(false);
    setActiveEditChunkUid(null);
    setShowInlineEmbedSetup(false);
    setModelSliceBanner(null);
    setEditorOpen(true);
  };

  const openEditEditor = async (source: KnowledgeSourceItem) => {
    const reqSeq = ++detailReqSeqRef.current;
    setEditingSourceId(source.id);
    setEdTitle(source.title);
    setEdType(source.type);
    setEdAudience(source.audience);
    setEdSiteIds(source.siteIds || []);
    setEdSourceUrl(source.sourceUrl || '');
    setEdContent('');
    setDocViewTab('write');
    setChunkDrafts([]);
    setChunksLocked(true);
    setNeedsModelReslice(false);
    setActiveEditChunkUid(null);
    setShowInlineEmbedSetup(false);
    setModelSliceBanner(null);
    setLoadingDetail(true);
    setEditorOpen(true);

    try {
      const detail = await apiFetch<{
        embeddingConfigured: boolean;
        activeEmbeddingModel: string | null;
        item: KnowledgeSourceDetail;
        chunks: KnowledgeChunkItem[];
      }>(`/api/v1/knowledge/sources/${source.id}`);
      if (reqSeq !== detailReqSeqRef.current) return;

      const d = detail.item;
      setEdTitle(d.title);
      setEdType(d.type);
      setEdAudience(d.audience);
      setEdSiteIds(d.siteIds || []);
      setEdSourceUrl(d.sourceUrl || '');
      setEdContent(d.rawContent || '');
      const mode: KnowledgeChunkMode = d.chunkMode || 'program';
      setEdChunkMode(mode);
      if (d.chunkConfig) {
        setEdStrategy(d.chunkConfig.strategy || 'heading_paragraph');
        setEdMaxLenInput(String(d.chunkConfig.maxLen || (mode === 'model' ? 520 : 460)));
        setEdOverlapInput(String(d.chunkConfig.overlap ?? 60));
        setEdDelimiter(
          (d.chunkConfig.delimiter || '\n\n')
            .replace(/\n/g, '\\n')
            .replace(/\t/g, '\\t'),
        );
        setEdSemanticThreshold(d.chunkConfig.semanticThreshold ?? 0.72);
      }
      setChunkDrafts(
        (detail.chunks || []).map((c, idx) => ({
          ...c,
          uid: nextChunkUid(),
          chunkIndex: idx + 1,
        })),
      );
      setChunksLocked(true);
      setNeedsModelReslice(false);
      if (mode === 'model' && !detail.embeddingConfigured) {
        setShowInlineEmbedSetup(true);
      }
    } catch (err) {
      if (reqSeq !== detailReqSeqRef.current) return;
      showToast(`加载知识库详情失败：${err instanceof Error ? err.message : '未知错误'}`);
      setEditorOpen(false);
    } finally {
      if (reqSeq === detailReqSeqRef.current) {
        setLoadingDetail(false);
      }
    }
  };

  const updateEditorContent = (nextText: string) => {
    setEdContent(nextText);
    if (edChunkMode === 'model') {
      setNeedsModelReslice(true);
    } else {
      setChunksLocked(false);
    }
  };

  const handleSelectChunkMode = (nextMode: KnowledgeChunkMode) => {
    setEdChunkMode(nextMode);
    setModelSliceBanner(null);
    if (nextMode === 'model') {
      if (edMaxLenInput === '460') setEdMaxLenInput('520');
      setNeedsModelReslice(true);
      if (!isEmbeddingConfigured) {
        setShowInlineEmbedSetup(true);
      } else {
        setShowInlineEmbedSetup(false);
      }
    } else {
      setShowInlineEmbedSetup(false);
      setNeedsModelReslice(false);
      setChunksLocked(false);
      if (edContent.trim()) {
        setChunkDrafts(computeClientProgramChunks(edContent, nextMode, currentChunkConfig));
      }
    }
  };

  const modelChunkPreviewMutation = useMutation({
    mutationFn: (overrideText?: string) => {
      const textToSlice = (overrideText ?? edContent).trim();
      setModelSliceBanner(null);
      return apiFetch<ChunkPreviewResponse>('/api/v1/knowledge/chunk-preview', {
        method: 'POST',
        body: JSON.stringify({
          text: textToSlice,
          chunkMode: 'model',
          siteId: edSiteIds.length === 1 ? edSiteIds[0] : undefined,
          chunkConfig: {
            maxLen: currentChunkConfig.maxLen,
            minLen: 80,
            semanticThreshold: edSemanticThreshold,
          },
        }),
      });
    },
    onSuccess: (res) => {
      if (!res.configured || res.code === 'EMBEDDING_NOT_CONFIGURED') {
        setShowInlineEmbedSetup(true);
        setModelSliceBanner({
          ok: false,
          text: '尚未配置向量化模型，请先在下方引导卡片中填写并验证向量化模型配置',
        });
        return;
      }
      if (!res.ok) {
        setModelSliceBanner({
          ok: false,
          text: res.error || '模型语义切片失败，请检查向量化模型配置',
        });
        return;
      }
      const mapped = (res.chunks || []).map((c, idx) => ({
        ...c,
        uid: nextChunkUid(),
        chunkIndex: idx + 1,
      }));
      setChunkDrafts(mapped);
      setChunksLocked(true);
      setNeedsModelReslice(false);
      setModelSliceBanner({
        ok: true,
        text: `模型语义切片完成：共生成 ${mapped.length} 个语义切片（模型：${
          res.embeddingModel || embConfig?.activeEmbeddingModel
        }${res.latencyMs ? ` · ${res.latencyMs}ms` : ''}）`,
      });
    },
    onError: (err: Error) => {
      setModelSliceBanner({ ok: false, text: `模型切片请求失败：${err.message}` });
    },
  });

  const importFileToEditorMutation = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return apiFetch<{
        filename: string;
        suggestedTitle: string;
        text: string;
        charCount: number;
      }>('/api/v1/knowledge/parse-file', {
        method: 'POST',
        body: form,
      });
    },
    onSuccess: (res) => {
      if (!edTitle.trim()) {
        setEdTitle(res.suggestedTitle);
      }
      setEdContent(res.text);
      setDocViewTab('write');
      if (edChunkMode !== 'model') {
        setChunksLocked(false);
        setNeedsModelReslice(false);
        setChunkDrafts(computeClientProgramChunks(res.text, edChunkMode, currentChunkConfig));
      } else {
        setNeedsModelReslice(true);
        if (embConfig?.configured) {
          modelChunkPreviewMutation.mutate(res.text);
        }
      }
      showToast(`已导入「${res.filename}」（${res.charCount} 字），可继续编辑或调整切片`);
    },
    onError: (err: Error) => showToast(`解析文档失败：${err.message}`),
  });

  const saveKnowledgeMutation = useMutation({
    mutationFn: async () => {
      if (edChunkMode === 'model' && !embConfig?.configured) {
        setShowInlineEmbedSetup(true);
        throw new Error('模型切片需要先配置向量化模型，请在右侧完成向量化模型配置');
      }

      const cleanTitle = edTitle.trim();
      const cleanContent = edContent.trim();
      const validCustomChunks = chunkDrafts
        .map((c) => ({
          content: c.content.trim(),
          sectionTitle: (c.sectionTitle || '').trim() || undefined,
          ...(c.semanticScore !== undefined ? { semanticScore: c.semanticScore } : {}),
        }))
        .filter((c) => c.content.length > 0);

      if (!cleanContent && validCustomChunks.length === 0) {
        throw new Error('请填写知识库正文内容或至少添加 1 条有效切片');
      }

      // Send customChunks unless model chunking needs a fresh server-side semantic reslice
      const shouldSendCustomChunks =
        validCustomChunks.length > 0 && !(edChunkMode === 'model' && needsModelReslice);

      const payload = {
        title: cleanTitle,
        type: edType,
        audience: edAudience,
        siteIds: edSiteIds,
        sourceUrl: edSourceUrl.trim() || undefined,
        content: cleanContent,
        chunkMode: edChunkMode,
        chunkConfig: {
          ...currentChunkConfig,
          delimiter: edDelimiter.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').replace(/\\t/g, '\t'),
        },
        ...(shouldSendCustomChunks ? { customChunks: validCustomChunks } : {}),
      };

      if (editingSourceId) {
        return apiFetch<{ chunksCreated: number; embeddedCount: number }>(
          `/api/v1/knowledge/sources/${editingSourceId}`,
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          },
        );
      }
      return apiFetch<{ chunksCreated: number; embeddedCount: number }>(
        '/api/v1/knowledge/sources',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
    },
    onSuccess: (res) => {
      setEditorOpen(false);
      setEditingSourceId(null);
      invalidateKnowledgeQueries();
      showToast(
        `${editingSourceId ? '知识库已更新' : '知识库入库成功'}：共 ${res.chunksCreated} 个切片（已向量化 ${res.embeddedCount} 个）`,
      );
    },
    onError: (err: Error) => {
      showToast(`保存失败：${err.message}`);
    },
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      if (globalSiteId !== 'all') {
        form.append('siteIds', JSON.stringify([globalSiteId]));
      }
      return apiFetch<{ chunksCreated: number; embeddedCount: number }>(
        '/api/v1/knowledge/sources/upload',
        { method: 'POST', body: form },
      );
    },
    onSuccess: (res) => {
      invalidateKnowledgeQueries();
      showToast(
        `文档解析入库完成（归属${globalSite ? `「${globalSite.shortName}」` : '全局通用'}）：${res.chunksCreated} 切片（${res.embeddedCount} 已向量化）`,
      );
    },
    onError: (err: Error) => showToast(`上传失败：${err.message}`),
  });

  const updateScopeMutation = useMutation({
    mutationFn: ({ id, siteIds }: { id: string; siteIds: string[] }) =>
      apiFetch(`/api/v1/knowledge/sources/${id}/scope`, {
        method: 'PATCH',
        body: JSON.stringify({ siteIds }),
      }),
    onSuccess: () => {
      invalidateKnowledgeQueries();
      showToast('知识库及关联切片的生效站点已同步更新');
    },
    onError: (err: Error) => showToast(`更新失败：${err.message}`),
  });

  const syncMutation = useMutation({
    mutationFn: async (id: string) => {
      setSyncingSourceId(id);
      try {
        return await apiFetch<{ embeddedCount: number; chunksCreated: number }>(
          `/api/v1/knowledge/sources/${id}/sync`,
          { method: 'POST', body: '{}' },
        );
      } finally {
        setSyncingSourceId(null);
      }
    },
    onSuccess: (res) => {
      invalidateKnowledgeQueries();
      showToast(`索引已更新（向量化 ${res.embeddedCount}/${res.chunksCreated}）`);
    },
    onError: (err: Error) => showToast(`重建失败：${err.message}`),
  });

  const reindexMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ job: AsyncJobItem }>('/api/v1/knowledge/reindex', {
        method: 'POST',
        body: JSON.stringify(globalSiteId !== 'all' ? { siteId: globalSiteId } : {}),
      }),
    onSuccess: (res) => {
      setActiveJobId(res.job.id);
      showToast(
        globalSite
          ? `已启动「${globalSite.shortName}」知识库向量重建任务`
          : '已启动全库向量重建异步任务',
      );
    },
    onError: (err: Error) => showToast(`启动重建失败：${err.message}`),
  });

  const confirmDeleteMutation = useMutation({
    mutationFn: async (targets: KnowledgeSourceItem[]) => {
      if (targets.length === 1) {
        const res = await apiFetch<{ deleted: boolean; deletedChunks?: number }>(
          `/api/v1/knowledge/sources/${targets[0].id}`,
          { method: 'DELETE' },
        );
        return { count: 1, chunks: res.deletedChunks ?? targets[0].chunkCount, ids: [targets[0].id] };
      }
      const res = await apiFetch<{
        deletedCount: number;
        deletedChunks: number;
        ids: string[];
      }>('/api/v1/knowledge/sources/batch-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: targets.map((t) => t.id) }),
      });
      return { count: res.deletedCount, chunks: res.deletedChunks, ids: res.ids };
    },
    onSuccess: (res) => {
      if (editingSourceId && res.ids.includes(editingSourceId)) {
        setEditorOpen(false);
        setEditingSourceId(null);
      }
      setSelectedIds((prev) => prev.filter((id) => !res.ids.includes(id)));
      setDeleteConfirmTargets(null);
      invalidateKnowledgeQueries();
      showToast(`已删除 ${res.count} 个知识库（同步清理 ${res.chunks} 个切片与向量索引）`);
    },
    onError: (err: Error) => {
      showToast(`删除失败：${err.message}`);
    },
  });

  const generateFaqMutation = useMutation({
    mutationFn: (sourceId: string) =>
      apiFetch<{ job: AsyncJobItem }>('/api/v1/faq/generate-from-source', {
        method: 'POST',
        body: JSON.stringify({ sourceId, count: 6 }),
      }),
    onSuccess: (res) => {
      setActiveJobId(res.job.id);
      setTab('faq');
      showToast('已触发 AI 从知识源提炼 FAQ 草稿');
    },
    onError: (err: Error) => showToast(`生成 FAQ 失败：${err.message}`),
  });

  const mineFaqMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ job: AsyncJobItem }>('/api/v1/faq/mine-from-conversations', {
        method: 'POST',
        body: JSON.stringify({
          days: 30,
          maxItems: 8,
          ...(globalSiteId !== 'all' ? { siteId: globalSiteId } : {}),
        }),
      }),
    onSuccess: (res) => {
      setActiveJobId(res.job.id);
      showToast(
        globalSite
          ? `正在从「${globalSite.shortName}」历史会话脱敏挖掘 FAQ 草稿...`
          : '正在对历史会话脱敏并挖掘高频 FAQ 草稿...',
      );
    },
  });

  const publishFaqMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/faq/candidates/${id}/publish`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['faq-candidates'] });
      invalidateKnowledgeQueries();
      showToast('FAQ 已发布至知识库并完成向量化，AI 客服即时生效');
    },
  });

  const updateFaqMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/faq/candidates/${editingFaq!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          question: editFaqQ.trim(),
          similarQuestions: editFaqSimilar
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          answer: editFaqA.trim(),
        }),
      }),
    onSuccess: () => {
      setEditingFaq(null);
      queryClient.invalidateQueries({ queryKey: ['faq-candidates'] });
      showToast('FAQ 草稿已保存');
    },
    onError: (err: Error) => showToast(`保存失败：${err.message}`),
  });

  const rejectFaqMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/faq/candidates/${id}/reject`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['faq-candidates'] });
      showToast('已忽略该 FAQ 草稿');
    },
  });

  const searchMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ engine: string; items: RagChunkHit[] }>('/api/v1/knowledge/search', {
        method: 'POST',
        body: JSON.stringify({
          query: query.trim(),
          siteId: searchSiteId === 'all' ? undefined : searchSiteId,
          topK: 5,
        }),
      }),
    onSuccess: (res) => {
      setHits(res.items);
      setSearchEngine(res.engine);
    },
  });

  // Markdown editor insert helper
  const insertMarkdownSnippet = (prefix: string, suffix = '', placeholder = '') => {
    const el = docTextareaRef.current;
    setDocViewTab('write');
    if (!el) {
      updateEditorContent(`${edContent}${edContent ? '\n' : ''}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? edContent.length;
    const end = el.selectionEnd ?? edContent.length;
    const selected = edContent.slice(start, end) || placeholder;
    const next =
      edContent.slice(0, start) + prefix + selected + suffix + edContent.slice(end);
    updateEditorContent(next);
    window.setTimeout(() => {
      el.focus();
      const cursor = start + prefix.length + selected.length;
      el.setSelectionRange(cursor, cursor);
    }, 0);
  };

  // Chunk workbench operations
  const reindexChunkDrafts = (list: EditableChunkDraft[]): EditableChunkDraft[] =>
    list.map((c, idx) => ({
      ...c,
      chunkIndex: idx + 1,
      charCount: c.content.length,
    }));

  const handleUpdateChunkContent = (uid: string, nextText: string) => {
    setChunksLocked(true);
    setNeedsModelReslice(false);
    setChunkDrafts((prev) =>
      reindexChunkDrafts(
        prev.map((c) => (c.uid === uid ? { ...c, content: nextText, embedded: false } : c)),
      ),
    );
  };

  const handleDeleteChunk = (uid: string) => {
    setChunksLocked(true);
    setNeedsModelReslice(false);
    setChunkDrafts((prev) => reindexChunkDrafts(prev.filter((c) => c.uid !== uid)));
    if (activeEditChunkUid === uid) setActiveEditChunkUid(null);
  };

  const handleMergeChunkDown = (idx: number) => {
    if (idx < 0 || idx >= chunkDrafts.length - 1) return;
    setChunksLocked(true);
    setNeedsModelReslice(false);
    setChunkDrafts((prev) => {
      const a = prev[idx];
      const b = prev[idx + 1];
      const merged: EditableChunkDraft = {
        uid: a.uid,
        chunkIndex: idx + 1,
        sectionTitle: a.sectionTitle || b.sectionTitle || '',
        content: `${a.content.trim()}\n\n${b.content.trim()}`,
        charCount: 0,
        embedded: false,
      };
      const copy = [...prev];
      copy.splice(idx, 2, merged);
      return reindexChunkDrafts(copy);
    });
  };

  const handleSplitChunk = (idx: number) => {
    const target = chunkDrafts[idx];
    if (!target || target.content.trim().length < 20) {
      showToast('该切片内容较短，无需继续拆分');
      return;
    }
    const text = target.content.trim();
    const mid = Math.floor(text.length / 2);
    let splitPos = text.indexOf('\n\n', Math.max(0, mid - Math.floor(text.length * 0.25)));
    if (splitPos <= 0 || splitPos >= text.length - 8) {
      splitPos = text.indexOf('\n', Math.max(0, mid - Math.floor(text.length * 0.2)));
    }
    if (splitPos <= 0 || splitPos >= text.length - 8) {
      for (let i = mid; i < Math.min(text.length - 6, mid + 120); i++) {
        if ('。！？；.!?'.includes(text[i])) {
          splitPos = i + 1;
          break;
        }
      }
    }
    if (splitPos <= 0 || splitPos >= text.length - 4) {
      splitPos = mid;
    }

    const firstPart = text.slice(0, splitPos).trim();
    const secondPart = text.slice(splitPos).trim();
    if (!firstPart || !secondPart) return;

    setChunksLocked(true);
    setNeedsModelReslice(false);
    setChunkDrafts((prev) => {
      const copy = [...prev];
      copy.splice(
        idx,
        1,
        {
          ...target,
          content: firstPart,
          embedded: false,
        },
        {
          uid: nextChunkUid(),
          chunkIndex: idx + 2,
          sectionTitle: target.sectionTitle,
          content: secondPart,
          charCount: secondPart.length,
          embedded: false,
        },
      );
      return reindexChunkDrafts(copy);
    });
  };

  const handleAddManualChunk = () => {
    const newUid = nextChunkUid();
    setChunksLocked(true);
    setNeedsModelReslice(false);
    setChunkDrafts((prev) =>
      reindexChunkDrafts([
        ...prev,
        {
          uid: newUid,
          chunkIndex: prev.length + 1,
          sectionTitle: '',
          content: '在此输入新增的知识切片内容...',
          charCount: 16,
          embedded: false,
        },
      ]),
    );
    setActiveEditChunkUid(newUid);
  };

  const handleResliceFromContent = () => {
    if (!edContent.trim()) {
      showToast('请先在左侧输入或导入知识正文内容');
      return;
    }
    if (edChunkMode === 'model') {
      if (!embConfig?.configured) {
        setShowInlineEmbedSetup(true);
        showToast('请先完成向量化模型配置后再执行模型语义切片');
        return;
      }
      modelChunkPreviewMutation.mutate();
      return;
    }
    setChunksLocked(false);
    const next = computeClientProgramChunks(edContent, edChunkMode, currentChunkConfig);
    setChunkDrafts(next);
    showToast(`已按当前策略生成 ${next.length} 个切片`);
  };

  const toggleEditorSite = (siteId: string) => {
    setEdSiteIds((prev) =>
      prev.includes(siteId) ? prev.filter((x) => x !== siteId) : [...prev, siteId],
    );
  };

  const docStats = useMemo(() => {
    const trimmed = edContent.trim();
    const chars = trimmed.length;
    const paras = trimmed ? trimmed.split(/\n{2,}/).filter((p) => p.trim()).length : 0;
    return { chars, paras };
  }, [edContent]);

  const chunkStats = useMemo(() => {
    const count = chunkDrafts.length;
    const totalChars = chunkDrafts.reduce((acc, c) => acc + c.content.length, 0);
    const avgChars = count > 0 ? Math.round(totalChars / count) : 0;
    return { count, totalChars, avgChars };
  }, [chunkDrafts]);

  const activeEmbeddingModel =
    embConfig?.activeEmbeddingModel ?? srcData?.activeEmbeddingModel ?? null;
  const isEmbeddingConfigured = Boolean(
    embConfig?.configured ?? srcData?.embeddingConfigured ?? activeEmbeddingModel,
  );

  return (
    <Layout
      toolbarActions={
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div className="seg-tabs">
            <button
              type="button"
              className={`seg-tab ${tab === 'sources' ? 'on' : ''}`}
              onClick={() => setTab('sources')}
            >
              知识库 ({allSources.length})
            </button>
            <button
              type="button"
              className={`seg-tab ${tab === 'faq' ? 'on' : ''}`}
              onClick={() => setTab('faq')}
            >
              问答候选挖掘 ({faqData?.items.length || 0})
            </button>
            <button
              type="button"
              className={`seg-tab ${tab === 'search' ? 'on' : ''}`}
              onClick={() => setTab('search')}
            >
              Hybrid 检索测试
            </button>
          </div>
          {tab === 'sources' && (
            <>
              <input
                ref={quickUploadInputRef}
                type="file"
                accept=".md,.txt,.pdf,.docx"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadMutation.mutate(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn"
                disabled={uploadMutation.isPending}
                onClick={() => quickUploadInputRef.current?.click()}
              >
                <Upload size={14} /> 快速上传文档
              </button>
              <button
                type="button"
                className="btn"
                disabled={reindexMutation.isPending}
                onClick={() => reindexMutation.mutate()}
              >
                <DatabaseZap size={14} /> 重建向量索引
              </button>
              <button type="button" className="btn btn-primary" onClick={openCreateEditor}>
                <Plus size={15} /> 新建知识库
              </button>
            </>
          )}
          {tab === 'faq' && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={mineFaqMutation.isPending}
              onClick={() => mineFaqMutation.mutate()}
            >
              <Sparkles size={14} /> 从历史会话挖掘 FAQ
            </button>
          )}
        </div>
      }
    >
      {jobData?.item && (
        <div
          className="panel"
          style={{
            padding: '10px 16px',
            marginBottom: 14,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>
            异步任务 <code>{jobData.item.type}</code> · 状态：
            <strong>{jobData.item.status}</strong>（{jobData.item.progressPct}%）
            {jobData.item.errorMessage && ` · 错误: ${jobData.item.errorMessage}`}
          </span>
          {(jobData.item.status === 'succeeded' || jobData.item.status === 'failed') && (
            <button type="button" className="btn btn-sm" onClick={() => setActiveJobId(null)}>
              关闭
            </button>
          )}
        </div>
      )}

      {srcData?.hasStaleEmbeddings && (
        <div
          className="panel"
          style={{
            padding: '10px 16px',
            marginBottom: 14,
            background: '#FFFBE6',
            borderColor: '#FFE58F',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <span>
            检测到当前向量化模型为 <code>{activeEmbeddingModel}</code>
            ，部分知识切片尚未按当前模型同步向量。
          </span>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => reindexMutation.mutate()}
          >
            立即重建全库向量
          </button>
        </div>
      )}

      {tab === 'sources' && (
        <section className="panel">
          <div className="panel-head" style={{ flexWrap: 'wrap', gap: 10 }}>
            <h2>知识库台账 ({filteredSources.length})</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {globalSiteId !== 'all' && (
                <div className="scope-pills">
                  {(
                    [
                      ['effective', '全部生效'],
                      ['exclusive', '仅本站专属'],
                      ['global', '仅全局通用'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={`scope-pill-btn ${scopeMode === k ? 'active' : ''}`}
                      onClick={() => setScopeMode(k)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                className={`kb-embed-pill-btn ${isEmbeddingConfigured ? '' : 'is-warn'}`}
                title="点击配置或切换知识库向量化（Embedding）模型"
                onClick={() => setShowEmbeddingModal(true)}
              >
                <Cpu size={13} />
                <span>
                  向量模型：
                  {activeEmbeddingModel || '未配置（点击配置）'}
                </span>
              </button>
            </div>
          </div>

          <div className="kb-filter-bar">
            <div className="kb-filter-left">
              <div className="kb-search-wrap">
                <Search size={14} />
                <input
                  className="input"
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  placeholder="搜索知识库名称或来源 URL…"
                />
              </div>
              <select
                className="select"
                style={{ width: 'auto', height: 34 }}
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="all">全部类型</option>
                <option value="file">文档 / Markdown</option>
                <option value="faq">FAQ 集合</option>
                <option value="sitemap">站点网页</option>
                <option value="api">外部同步</option>
              </select>
              <select
                className="select"
                style={{ width: 'auto', height: 34 }}
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value)}
              >
                <option value="all">全部切片方式</option>
                <option value="none">不切片（整篇）</option>
                <option value="program">程序切片</option>
                <option value="model">模型语义切片</option>
              </select>
              {(searchKeyword || typeFilter !== 'all' || modeFilter !== 'all') && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setSearchKeyword('');
                    setTypeFilter('all');
                    setModeFilter('all');
                  }}
                >
                  重置筛选
                </button>
              )}
            </div>
            <div className="num" style={{ fontSize: 12, color: 'var(--color-sub)' }}>
              总计 {allSources.reduce((s, x) => s + (x.chunkCount || 0), 0)} 切片 · 已向量化{' '}
              {allSources.reduce((s, x) => s + (x.embeddedChunks || 0), 0)}
            </div>
          </div>

          {selectedSources.length > 0 && (
            <div className="kb-batch-bar">
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--color-brand)' }}>
                已选中 <span className="num">{selectedSources.length}</span> 个知识库（共{' '}
                <span className="num">
                  {selectedSources.reduce((acc, s) => acc + (s.chunkCount || 0), 0)}
                </span>{' '}
                个切片）
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setSelectedIds([])}
                >
                  取消选择
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => setDeleteConfirmTargets(selectedSources)}
                >
                  <Trash2 size={13} /> 批量删除 ({selectedSources.length})
                </button>
              </div>
            </div>
          )}

          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 38, paddingRight: 4 }}>
                  <input
                    type="checkbox"
                    aria-label="全选当前列表知识库"
                    checked={allVisibleSelected}
                    onChange={(e) => {
                      if (e.target.checked) {
                        const visibleIds = filteredSources.map((s) => s.id);
                        setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
                      } else {
                        const visibleSet = new Set(filteredSources.map((s) => s.id));
                        setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
                      }
                    }}
                  />
                </th>
                <th>知识库名称</th>
                <th>类型 / 权限</th>
                <th>生效站点</th>
                <th>切片方式 / 向量状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredSources.map((s) => {
                const isChecked = selectedIds.includes(s.id);
                const modeInfo = CHUNK_MODE_META[s.chunkMode || 'program'] || CHUNK_MODE_META.program;
                return (
                  <tr key={s.id} className={isChecked ? 'is-selected' : ''}>
                    <td style={{ paddingRight: 4 }}>
                      <input
                        type="checkbox"
                        aria-label={`选择知识库 ${s.title}`}
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedIds((prev) => [...prev, s.id]);
                          } else {
                            setSelectedIds((prev) => prev.filter((id) => id !== s.id));
                          }
                        }}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="kb-title-btn"
                        title="点击打开知识库与切片编辑器"
                        onClick={() => openEditEditor(s)}
                      >
                        <FileText size={14} style={{ color: 'var(--color-brand)', flexShrink: 0 }} />
                        <span>{s.title}</span>
                      </button>
                      <div
                        className="num"
                        style={{
                          fontSize: 11,
                          color: 'var(--color-faint)',
                          marginTop: 2,
                          wordBreak: 'break-all',
                        }}
                      >
                        {s.charCount ? `${s.charCount.toLocaleString()} 字 · ` : ''}
                        {s.sourceUrl || '本地知识文档'}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                        <span className="badge badge-gray">{TYPE_LABELS[s.type] || s.type}</span>
                        <span
                          className={`badge ${
                            s.audience === 'public'
                              ? 'badge-green'
                              : s.audience === 'vip'
                                ? 'badge-amber'
                                : 'badge-purple'
                          }`}
                        >
                          {s.audience === 'public'
                            ? '公开访客'
                            : s.audience === 'vip'
                              ? 'VIP 专属'
                              : '已认证客户'}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {s.siteIds.length === 0 ? (
                            <span className="badge badge-gray">全局通用</span>
                          ) : (
                            s.siteNames.map((sn) => (
                              <span key={sn} className="badge badge-blue">
                                {sn}
                              </span>
                            ))
                          )}
                        </div>
                        <select
                          className="select"
                          style={{
                            height: 26,
                            fontSize: 11,
                            padding: '0 26px 0 7px',
                            width: 'auto',
                            maxWidth: 150,
                          }}
                          title="快速调整生效站点（多站点可在编辑器中勾选）"
                          value={
                            s.siteIds.length === 0
                              ? 'all'
                              : s.siteIds.length > 1
                                ? '__multi__'
                                : s.siteIds[0]
                          }
                          onChange={(e) => {
                            if (e.target.value === '__multi__') return;
                            updateScopeMutation.mutate({
                              id: s.id,
                              siteIds: e.target.value === 'all' ? [] : [e.target.value],
                            });
                          }}
                        >
                          {s.siteIds.length > 1 && (
                            <option value="__multi__" disabled>
                              多站点 ({s.siteIds.length})
                            </option>
                          )}
                          <option value="all">全局通用</option>
                          {sites.map((st) => (
                            <option key={st.id} value={st.id}>
                              仅 {st.shortName}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="num" style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontWeight: 600 }}>{s.chunkCount} 切片</span>
                        <span className={`badge ${modeInfo.badgeCls}`}>{modeInfo.short}</span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--color-faint)', marginTop: 3 }}>
                        已向量化 {s.embeddedChunks ?? 0}/{s.chunkCount}
                      </div>
                      {s.staleEmbedding && (
                        <span className="badge badge-amber" style={{ marginTop: 3 }}>
                          待重建向量
                        </span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="打开知识库编辑器修改正文与切片"
                          onClick={() => openEditEditor(s)}
                        >
                          <Pencil size={13} /> 编辑
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-soft"
                          title="用 AI 从该知识库生成 FAQ 草稿"
                          onClick={() => generateFaqMutation.mutate(s.id)}
                        >
                          <Sparkles size={13} /> 生成 FAQ
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="重新同步向量索引"
                          disabled={syncingSourceId === s.id}
                          onClick={() => syncMutation.mutate(s.id)}
                        >
                          <RefreshCw
                            size={13}
                            className={syncingSourceId === s.id ? 'spin-icon' : ''}
                          />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          title="删除该知识库及关联切片"
                          onClick={() => setDeleteConfirmTargets([s])}
                        >
                          <Trash2 size={13} /> 删除
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredSources.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    style={{ textAlign: 'center', padding: 36, color: 'var(--color-faint)' }}
                  >
                    {allSources.length === 0
                      ? '尚未入库任何知识库。点击右上角「新建知识库」打开知识与切片编辑器，或点击「快速上传文档」（支持 MD/TXT/PDF/DOCX）。'
                      : '当前筛选条件下没有匹配的知识库'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      {tab === 'faq' && (
        <section className="panel">
          <div className="panel-head">
            <h2>问答候选挖掘池</h2>
            <div className="seg-tabs">
              {(['all', 'draft', 'published'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`seg-tab ${faqFilter === st ? 'on' : ''}`}
                  onClick={() => setFaqFilter(st)}
                >
                  {st === 'all' ? '全部' : st === 'draft' ? '待审核' : '已发布'}
                </button>
              ))}
            </div>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>标准问题与相似问</th>
                <th>标准答复</th>
                <th>归属站点 / 来源</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {(faqData?.items || []).map((f) => (
                <tr key={f.id}>
                  <td style={{ maxWidth: 260 }}>
                    <div style={{ fontWeight: 600 }}>{f.question}</div>
                    {f.similarQuestions.length > 0 && (
                      <div style={{ fontSize: 11, color: 'var(--color-faint)', marginTop: 4 }}>
                        相似问：{f.similarQuestions.join(' / ')}
                      </div>
                    )}
                  </td>
                  <td style={{ maxWidth: 360, fontSize: 12, lineHeight: 1.5 }}>{f.answer}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 4 }}>
                      {!f.siteIds || f.siteIds.length === 0 ? (
                        <span className="badge badge-gray">全局通用</span>
                      ) : (
                        (f.siteNames || f.siteIds).map((sn) => (
                          <span key={sn} className="badge badge-blue">
                            {sn}
                          </span>
                        ))
                      )}
                    </div>
                    <span className="badge badge-gray">{f.originType}</span>
                    {f.duplicateScore !== null && f.duplicateScore >= 0.85 && (
                      <div style={{ marginTop: 4 }}>
                        <span className="badge badge-amber num">
                          疑似重复 {(f.duplicateScore * 100).toFixed(0)}%
                        </span>
                      </div>
                    )}
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        f.status === 'published'
                          ? 'badge-green'
                          : f.status === 'rejected'
                            ? 'badge-gray'
                            : 'badge-amber'
                      }`}
                    >
                      {f.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {f.status !== 'published' && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setEditingFaq(f);
                              setEditFaqQ(f.question);
                              setEditFaqSimilar(f.similarQuestions.join('\n'));
                              setEditFaqA(f.answer);
                            }}
                          >
                            编辑
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => publishFaqMutation.mutate(f.id)}
                          >
                            <CheckCircle2 size={13} /> 发布入库
                          </button>
                        </>
                      )}
                      {f.status === 'draft' && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => rejectFaqMutation.mutate(f.id)}
                        >
                          <XCircle size={13} /> 忽略
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {(!faqData || faqData.items.length === 0) && (
                <tr>
                  <td
                    colSpan={5}
                    style={{ textAlign: 'center', padding: 30, color: 'var(--color-faint)' }}
                  >
                    暂无 FAQ 候选记录。可在「知识库」中对任意文档点击「生成 FAQ」，或点击右上角「从历史会话挖掘 FAQ」。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      {tab === 'search' && (
        <section className="panel">
          <div className="panel-head">
            <h2>Hybrid Search 检索测试台</h2>
            {searchEngine && <span className="badge badge-green">{searchEngine}</span>}
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="field-label">检索问题</label>
              <input
                className="input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && query.trim()) searchMutation.mutate();
                }}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8 }}>
              <select
                className="select"
                value={searchSiteId}
                onChange={(e) => setSearchSiteId(e.target.value)}
              >
                <option value="all">全部站点范围</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    仅限站点：{s.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!query.trim() || searchMutation.isPending}
                onClick={() => searchMutation.mutate()}
              >
                <Search size={14} /> 执行混合检索
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
              {hits.map((h) => (
                <div
                  key={h.chunkId}
                  style={{
                    border: '1px solid var(--color-line)',
                    borderRadius: 10,
                    padding: 12,
                    background: '#FAFBFD',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <strong style={{ fontSize: 12.5 }}>{h.sourceTitle}</strong>
                    <span className="badge badge-blue num">综合分 {h.score}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--color-ink)', lineHeight: 1.55 }}>
                    {h.content}
                  </div>
                  <div className="num" style={{ fontSize: 11, color: 'var(--color-faint)' }}>
                    BM25: {h.bm25Score} · 语义相似度: {h.vectorScore} · 权限: {h.audience}
                  </div>
                </div>
              ))}
              {hits.length === 0 && (
                <div style={{ color: 'var(--color-faint)', textAlign: 'center', padding: 24 }}>
                  点击「执行混合检索」，实时测试站点隔离下的 pgvector + BM25 Hybrid RAG 命中结果
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Widescreen Split-Pane Knowledge Base & Chunking Editor Modal */}
      {editorOpen && (
        <div className="modal-backdrop" onClick={closeEditor}>
          <div
            className="modal-card kb-editor-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="provider-modal-header">
              <div className="provider-modal-identity">
                <div className="provider-modal-icon">
                  <BookOpen size={18} />
                </div>
                <div className="provider-modal-title-wrap">
                  <div className="provider-modal-title-row">
                    <h3>{editingSourceId ? '编辑知识库与切片' : '新建知识库与切片'}</h3>
                    <span className={`badge ${CHUNK_MODE_META[edChunkMode].badgeCls}`}>
                      {CHUNK_MODE_META[edChunkMode].label}
                    </span>
                    {isEmbeddingConfigured ? (
                      <span className="badge badge-green">向量模型：{activeEmbeddingModel}</span>
                    ) : (
                      <span className="badge badge-amber">未配置向量模型（BM25 检索）</span>
                    )}
                  </div>
                  <div className="provider-modal-sub num">
                    <span>正文 {docStats.chars.toLocaleString()} 字</span>
                    <span>·</span>
                    <span>{chunkStats.count} 个切片</span>
                    {chunkStats.count > 0 && (
                      <>
                        <span>·</span>
                        <span>平均 {chunkStats.avgChars} 字/片</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="provider-modal-header-actions">
                <input
                  ref={editorImportInputRef}
                  type="file"
                  accept=".md,.txt,.pdf,.docx,.csv,.json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) importFileToEditorMutation.mutate(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={importFileToEditorMutation.isPending}
                  onClick={() => editorImportInputRef.current?.click()}
                  title="从本地 MD / TXT / PDF / DOCX 文件提取文本填入编辑器"
                >
                  <FileUp size={13} />
                  {importFileToEditorMutation.isPending ? '正在解析文档…' : '导入本地文档'}
                </button>
                {editingSourceId && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => {
                      const target = allSources.find((s) => s.id === editingSourceId);
                      if (target) {
                        setDeleteConfirmTargets([target]);
                      } else {
                        setDeleteConfirmTargets([
                          {
                            id: editingSourceId,
                            title: edTitle || '当前知识库',
                            type: edType,
                            sourceUrl: edSourceUrl,
                            siteIds: edSiteIds,
                            siteNames: [],
                            audience: edAudience,
                            syncStatus: 'synced',
                            chunkCount: chunkDrafts.length,
                            updatedAt: new Date().toISOString(),
                          },
                        ]);
                      }
                    }}
                  >
                    <Trash2 size={13} /> 删除知识库
                  </button>
                )}
                <button type="button" className="btn btn-sm" onClick={closeEditor}>
                  <X size={14} /> 关闭
                </button>
              </div>
            </div>

            {loadingDetail ? (
              <div
                style={{
                  flex: 1,
                  display: 'grid',
                  placeItems: 'center',
                  color: 'var(--color-sub)',
                  padding: 40,
                }}
              >
                正在加载知识库原文与切片详情…
              </div>
            ) : (
              <div className="kb-editor-split">
                {/* Left Pane: Metadata & Rich Markdown Document Editor */}
                <div className="kb-editor-left">
                  <div className="provider-section-head">
                    <span className="provider-section-title">
                      <FileText size={14} /> 基本信息与文档编辑器
                    </span>
                    <span className="provider-section-hint">支持 Markdown 层级标题与段落排版</span>
                  </div>

                  <div>
                    <label className="field-label">知识库名称 *</label>
                    <input
                      className="input"
                      value={edTitle}
                      onChange={(e) => setEdTitle(e.target.value)}
                      placeholder="例如：2026 企业版产品报价与私有化部署指南"
                    />
                  </div>

                  <div className="grid-3">
                    <div>
                      <label className="field-label">来源类型</label>
                      <select
                        className="select"
                        style={{ height: 34 }}
                        value={edType}
                        onChange={(e) => setEdType(e.target.value as any)}
                      >
                        <option value="file">文档 / Markdown</option>
                        <option value="faq">FAQ 问答集合</option>
                        <option value="sitemap">站点网页</option>
                        <option value="api">外部同步</option>
                      </select>
                    </div>
                    <div>
                      <label className="field-label">访问可见权限</label>
                      <select
                        className="select"
                        style={{ height: 34 }}
                        value={edAudience}
                        onChange={(e) => setEdAudience(e.target.value as any)}
                      >
                        <option value="public">公开访客可见</option>
                        <option value="authenticated">仅已认证客户</option>
                        <option value="vip">VIP 专属</option>
                      </select>
                    </div>
                    <div>
                      <label className="field-label">来源链接（可选）</label>
                      <input
                        className="input"
                        style={{ height: 34 }}
                        value={edSourceUrl}
                        onChange={(e) => setEdSourceUrl(e.target.value)}
                        placeholder="https://..."
                      />
                    </div>
                  </div>

                  <div>
                    <label className="field-label">
                      生效站点范围（不选指定站点则默认「全部站点通用」）
                    </label>
                    <div className="kb-site-pills">
                      <button
                        type="button"
                        className={`kb-site-pill ${edSiteIds.length === 0 ? 'is-active' : ''}`}
                        onClick={() => setEdSiteIds([])}
                      >
                        全局通用（含未来新站点）
                      </button>
                      {sites.map((st) => {
                        const on = edSiteIds.includes(st.id);
                        return (
                          <button
                            key={st.id}
                            type="button"
                            className={`kb-site-pill ${on ? 'is-active' : ''}`}
                            onClick={() => toggleEditorSite(st.id)}
                          >
                            <i
                              className="dot"
                              style={{ background: st.themeColor, marginRight: 2 }}
                            />
                            {st.shortName || st.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="kb-doc-box">
                    <div className="kb-md-toolbar">
                      <div className="kb-md-tools">
                        <button
                          type="button"
                          className="kb-md-tool-btn"
                          onClick={() => insertMarkdownSnippet('# ', '', '一级章节标题')}
                        >
                          H1
                        </button>
                        <button
                          type="button"
                          className="kb-md-tool-btn"
                          onClick={() => insertMarkdownSnippet('## ', '', '二级小节标题')}
                        >
                          H2
                        </button>
                        <button
                          type="button"
                          className="kb-md-tool-btn"
                          onClick={() => insertMarkdownSnippet('### ', '', '三级要点标题')}
                        >
                          H3
                        </button>
                        <button
                          type="button"
                          className="kb-md-tool-btn"
                          onClick={() => insertMarkdownSnippet('**', '**', '重点内容')}
                        >
                          加粗
                        </button>
                        <button
                          type="button"
                          className="kb-md-tool-btn"
                          onClick={() => insertMarkdownSnippet('- ', '', '列表条目')}
                        >
                          列表
                        </button>
                        <button
                          type="button"
                          className="kb-md-tool-btn"
                          onClick={() =>
                            insertMarkdownSnippet('\n## 常见问题\n问：', '\n答：在此填写标准回答\n', '客户常见提问？')
                          }
                        >
                          + 问答块
                        </button>
                        <button
                          type="button"
                          className="kb-md-tool-btn"
                          title="插入切片分隔线 ---"
                          onClick={() => insertMarkdownSnippet('\n\n---\n\n', '', '')}
                        >
                          + 分隔线
                        </button>
                      </div>

                      <div className="seg-tabs">
                        <button
                          type="button"
                          className={`seg-tab ${docViewTab === 'write' ? 'on' : ''}`}
                          onClick={() => setDocViewTab('write')}
                        >
                          编辑正文
                        </button>
                        <button
                          type="button"
                          className={`seg-tab ${docViewTab === 'preview' ? 'on' : ''}`}
                          onClick={() => setDocViewTab('preview')}
                        >
                          排版预览
                        </button>
                      </div>
                    </div>

                    {docViewTab === 'write' ? (
                      <textarea
                        ref={docTextareaRef}
                        className="kb-doc-textarea"
                        value={edContent}
                        onChange={(e) => updateEditorContent(e.target.value)}
                        placeholder={
                          '# 产品与服务说明\n\n在此输入或粘贴知识库正文（支持 Markdown 标题、段落、问答对，也可点击右上角「导入本地文档」提取 PDF/DOCX/MD 文本）...'
                        }
                      />
                    ) : (
                      <div className="kb-md-preview">{renderSimpleMarkdown(edContent)}</div>
                    )}

                    <div className="kb-doc-foot num">
                      <span>
                        共 {docStats.chars.toLocaleString()} 字符 · {docStats.paras} 个自然段
                      </span>
                      <span>
                        {edChunkMode === 'model'
                          ? needsModelReslice
                            ? '正文已变更：点击右侧「执行模型语义切片」预览，或直接保存自动重新切片'
                            : '当前显示最新模型语义切片'
                          : chunksLocked
                            ? '已锁定切片列表，点击右侧「按正文重新切片」可按最新正文重切'
                            : '右侧切片预览已随正文实时同步'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Pane: Chunking Strategy, Guided Embedding Setup & Chunk Workbench */}
                <div className="kb-editor-right">
                  <div className="provider-section-head">
                    <span className="provider-section-title">
                      <Scissors size={14} /> 切片策略与切片工作台
                    </span>
                    <span className="provider-section-hint">支持整篇不切片、程序切片与模型语义切片</span>
                  </div>

                  {/* 3-Card Chunking Mode Selector */}
                  <div className="kb-mode-grid">
                    {(
                      [
                        ['none', Layers],
                        ['program', SlidersHorizontal],
                        ['model', Sparkles],
                      ] as const
                    ).map(([mKey, IconComp]) => {
                      const meta = CHUNK_MODE_META[mKey];
                      const active = edChunkMode === mKey;
                      return (
                        <button
                          key={mKey}
                          type="button"
                          className={`kb-mode-card ${active ? 'is-active' : ''}`}
                          onClick={() => handleSelectChunkMode(mKey)}
                        >
                          <div className="kb-mode-card-top">
                            <strong>
                              <IconComp size={13} />
                              {meta.label}
                            </strong>
                            {active && (
                              <CheckCircle2 size={13} style={{ color: 'var(--color-brand)' }} />
                            )}
                          </div>
                          <small>{meta.desc}</small>
                        </button>
                      );
                    })}
                  </div>

                  {/* Programmatic Chunking Parameters */}
                  {edChunkMode === 'program' && (
                    <div className="kb-config-card">
                      <div className="grid-3">
                        <div>
                          <label className="field-label">程序切分规则</label>
                          <select
                            className="select"
                            style={{ height: 34 }}
                            value={edStrategy}
                            onChange={(e) => {
                              setEdStrategy(e.target.value as ProgramChunkStrategy);
                              setChunksLocked(false);
                            }}
                          >
                            <option value="heading_paragraph">标题 + 段落自适应</option>
                            <option value="delimiter">按自定义分隔符</option>
                            <option value="fixed_window">固定字数滑动窗口</option>
                          </select>
                        </div>
                        <div>
                          <label className="field-label">单片目标字数上限</label>
                          <input
                            type="number"
                            className="input num"
                            style={{ height: 34 }}
                            min={120}
                            max={4000}
                            step={40}
                            value={edMaxLenInput}
                            onChange={(e) => {
                              setEdMaxLenInput(e.target.value);
                              setChunksLocked(false);
                            }}
                            onBlur={() => setEdMaxLenInput(String(edMaxLen))}
                          />
                        </div>
                        <div>
                          <label className="field-label">上下文重叠字数</label>
                          <input
                            type="number"
                            className="input num"
                            style={{ height: 34 }}
                            min={0}
                            max={1000}
                            step={20}
                            value={edOverlapInput}
                            onChange={(e) => {
                              setEdOverlapInput(e.target.value);
                              setChunksLocked(false);
                            }}
                            onBlur={() => setEdOverlapInput(String(edOverlap))}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <div className="provider-quick-pills" style={{ marginTop: 0 }}>
                          <span style={{ fontSize: 11, color: 'var(--color-faint)', alignSelf: 'center' }}>
                            快捷字数：
                          </span>
                          {[300, 460, 800, 1200].map((len) => (
                            <button
                              key={len}
                              type="button"
                              className={`provider-quick-pill num ${edMaxLen === len ? 'is-active' : ''}`}
                              onClick={() => {
                                setEdMaxLenInput(String(len));
                                setChunksLocked(false);
                              }}
                            >
                              {len} 字
                            </button>
                          ))}
                        </div>

                        {edStrategy === 'delimiter' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 11.5, color: 'var(--color-sub)' }}>分隔符：</span>
                            <input
                              className="input"
                              style={{ height: 28, width: 96, fontSize: 12 }}
                              value={edDelimiter}
                              onChange={(e) => {
                                setEdDelimiter(e.target.value);
                                setChunksLocked(false);
                              }}
                              placeholder="\n\n 或 ---"
                            />
                            {[
                              ['空行', '\\n\\n'],
                              ['---', '---'],
                            ].map(([lbl, val]) => (
                              <button
                                key={val}
                                type="button"
                                className={`provider-quick-pill ${edDelimiter === val ? 'is-active' : ''}`}
                                onClick={() => {
                                  setEdDelimiter(val);
                                  setChunksLocked(false);
                                }}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Model Semantic Chunking & Guided Embedding Setup */}
                  {edChunkMode === 'model' && (
                    <>
                      {!isEmbeddingConfigured || showInlineEmbedSetup ? (
                        <GuidedEmbeddingForm
                          embConfig={embConfig}
                          compact
                          onCancel={
                            isEmbeddingConfigured ? () => setShowInlineEmbedSetup(false) : undefined
                          }
                          onConfigured={() => {
                            setShowInlineEmbedSetup(false);
                            refetchEmbConfig();
                            invalidateKnowledgeQueries();
                            if (edContent.trim()) {
                              modelChunkPreviewMutation.mutate(edContent);
                            }
                          }}
                        />
                      ) : (
                        <div className="kb-embed-ready-bar">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <CheckCircle2 size={15} style={{ color: 'var(--status-green)' }} />
                            <div>
                              <div style={{ fontSize: 12, fontWeight: 600 }}>
                                当前向量化模型：<code>{activeEmbeddingModel}</code>
                              </div>
                              <div style={{ fontSize: 11, color: 'var(--color-sub)' }}>
                                已就绪 · 支持句段语义相似度断点识别与 1536 维 pgvector 自动入库
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setShowInlineEmbedSetup(true)}
                          >
                            <Cpu size={13} /> 配置/切换向量模型
                          </button>
                        </div>
                      )}

                      <div className="kb-config-card">
                        <div className="grid-2">
                          <div>
                            <label className="field-label">
                              语义切分灵敏度（相似度阈值：{edSemanticThreshold.toFixed(2)}）
                            </label>
                            <div className="provider-quick-pills" style={{ marginTop: 2 }}>
                              {(
                                [
                                  [0.58, '宽松聚合 (0.58)'],
                                  [0.72, '标准均衡 (0.72)'],
                                  [0.84, '精细切分 (0.84)'],
                                ] as const
                              ).map(([val, lbl]) => (
                                <button
                                  key={val}
                                  type="button"
                                  className={`provider-quick-pill num ${
                                    Math.abs(edSemanticThreshold - val) < 0.02 ? 'is-active' : ''
                                  }`}
                                  onClick={() => {
                                    setEdSemanticThreshold(val);
                                    setNeedsModelReslice(true);
                                  }}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <label className="field-label">单片最大字数上限</label>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <input
                                type="number"
                                className="input num"
                                style={{ height: 34 }}
                                min={160}
                                max={4000}
                                step={40}
                                value={edMaxLenInput}
                                onChange={(e) => {
                                  setEdMaxLenInput(e.target.value);
                                  setNeedsModelReslice(true);
                                }}
                                onBlur={() => setEdMaxLenInput(String(edMaxLen))}
                              />
                              <button
                                type="button"
                                className="btn btn-primary"
                                style={{ height: 34 }}
                                disabled={
                                  !edContent.trim() || modelChunkPreviewMutation.isPending
                                }
                                onClick={() => {
                                  if (!isEmbeddingConfigured) {
                                    setShowInlineEmbedSetup(true);
                                    return;
                                  }
                                  modelChunkPreviewMutation.mutate();
                                }}
                              >
                                <Sparkles size={13} />
                                {modelChunkPreviewMutation.isPending
                                  ? '语义切片中…'
                                  : '执行模型语义切片'}
                              </button>
                            </div>
                          </div>
                        </div>

                        {modelSliceBanner && (
                          <div
                            className={`provider-probe-banner ${
                              modelSliceBanner.ok ? 'ok' : 'err'
                            }`}
                          >
                            {modelSliceBanner.ok ? (
                              <CheckCircle2 size={14} />
                            ) : (
                              <AlertTriangle size={14} />
                            )}
                            <span>{modelSliceBanner.text}</span>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* Interactive Chunk Workbench */}
                  <div className="kb-chunk-workbench-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 12.5 }}>
                        切片预览与精修（<span className="num">{chunkDrafts.length}</span> 片）
                      </strong>
                      {edChunkMode === 'model' && needsModelReslice && chunkDrafts.length > 0 && (
                        <span className="badge badge-amber">待刷新语义切片</span>
                      )}
                      {chunksLocked && !needsModelReslice && (
                        <span className="badge badge-gray">支持单条编辑 / 拆分 / 合并</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={handleAddManualChunk}
                      >
                        <Plus size={12} /> 新增切片
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={!edContent.trim() || modelChunkPreviewMutation.isPending}
                        onClick={handleResliceFromContent}
                      >
                        <RefreshCw size={12} /> 按正文重新切片
                      </button>
                    </div>
                  </div>

                  <div className="kb-chunk-list">
                    {chunkDrafts.map((chunk, idx) => {
                      const isEditingCard = activeEditChunkUid === chunk.uid;
                      return (
                        <div
                          key={chunk.uid}
                          className={`kb-chunk-card ${isEditingCard ? 'is-editing' : ''}`}
                        >
                          <div className="kb-chunk-head">
                            <div className="kb-chunk-meta">
                              <span className="kb-chunk-idx num">#{idx + 1}</span>
                              {chunk.sectionTitle && (
                                <span className="badge badge-gray">{chunk.sectionTitle}</span>
                              )}
                              <span className="num" style={{ fontSize: 11, color: 'var(--color-faint)' }}>
                                {chunk.content.length} 字
                              </span>
                              {chunk.semanticScore !== undefined && (
                                <span className="badge badge-purple num">
                                  语义内聚 {chunk.semanticScore}
                                </span>
                              )}
                              {chunk.embedded && (
                                <span className="badge badge-green">已向量化</span>
                              )}
                            </div>

                            <div className="kb-chunk-actions">
                              <button
                                type="button"
                                className="kb-chunk-icon-btn"
                                onClick={() =>
                                  setActiveEditChunkUid(isEditingCard ? null : chunk.uid)
                                }
                              >
                                <Pencil size={11} />
                                {isEditingCard ? '完成' : '编辑'}
                              </button>
                              {edChunkMode !== 'none' && (
                                <>
                                  <button
                                    type="button"
                                    className="kb-chunk-icon-btn"
                                    title="将该切片拆分为两片"
                                    onClick={() => handleSplitChunk(idx)}
                                  >
                                    <Split size={11} /> 拆分
                                  </button>
                                  {idx < chunkDrafts.length - 1 && (
                                    <button
                                      type="button"
                                      className="kb-chunk-icon-btn"
                                      title="与下一条切片合并"
                                      onClick={() => handleMergeChunkDown(idx)}
                                    >
                                      <Merge size={11} /> 合并
                                    </button>
                                  )}
                                </>
                              )}
                              {chunkDrafts.length > 1 && (
                                <button
                                  type="button"
                                  className="kb-chunk-icon-btn danger"
                                  title="删除该切片"
                                  onClick={() => handleDeleteChunk(chunk.uid)}
                                >
                                  <Trash2 size={11} />
                                </button>
                              )}
                            </div>
                          </div>

                          {isEditingCard ? (
                            <textarea
                              className="textarea"
                              rows={5}
                              style={{ fontSize: 12, lineHeight: 1.55 }}
                              value={chunk.content}
                              onChange={(e) => handleUpdateChunkContent(chunk.uid, e.target.value)}
                            />
                          ) : (
                            <div className="kb-chunk-body">{chunk.content}</div>
                          )}
                        </div>
                      );
                    })}

                    {chunkDrafts.length === 0 && (
                      <div
                        style={{
                          background: 'var(--color-surface)',
                          border: '1px dashed var(--color-control-line)',
                          borderRadius: 10,
                          padding: 26,
                          textAlign: 'center',
                          color: 'var(--color-faint)',
                          fontSize: 12,
                        }}
                      >
                        {edContent.trim()
                          ? edChunkMode === 'model'
                            ? isEmbeddingConfigured
                              ? '点击上方「执行模型语义切片」预览 AI 语义切分结果，或直接点击右下角保存自动完成模型切片与向量化。'
                              : '请先在上方卡片完成向量化模型配置，随后即可执行模型语义切片。'
                            : '点击「按正文重新切片」生成切片预览'
                          : '在左侧输入正文或导入本地文档后，此处将展示切片列表，并支持逐片微调、拆分、合并与删除。'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="provider-modal-footer">
              <div style={{ fontSize: 11.5, color: 'var(--color-sub)' }}>
                {isEmbeddingConfigured
                  ? `保存时将自动使用「${activeEmbeddingModel}」为切片生成 1536 维检索向量（未变更切片自动秒级复用已有向量）`
                  : '当前未配置向量化模型，保存后仍可通过 BM25 + Trigram 混合全文检索即时生效'}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn" onClick={closeEditor}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={
                    !edTitle.trim() ||
                    loadingDetail ||
                    saveKnowledgeMutation.isPending ||
                    (edChunkMode === 'model' && !isEmbeddingConfigured)
                  }
                  onClick={() => saveKnowledgeMutation.mutate()}
                >
                  <Save size={14} />
                  {saveKnowledgeMutation.isPending
                    ? '正在切片向量化并保存…'
                    : editingSourceId
                      ? '保存修改并更新索引'
                      : '保存并写入知识库'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Standalone Guided Embedding Model Configuration Modal */}
      {showEmbeddingModal && (
        <div className="modal-backdrop" onClick={() => setShowEmbeddingModal(false)}>
          <div
            className="modal-card"
            style={{ width: 'min(680px, 94vw)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-head">
              <h3>知识库向量化（Embedding）模型配置</h3>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowEmbeddingModal(false)}
              >
                关闭
              </button>
            </div>
            <div className="panel-body">
              <GuidedEmbeddingForm
                embConfig={embConfig}
                onCancel={() => setShowEmbeddingModal(false)}
                onConfigured={(res) => {
                  refetchEmbConfig();
                  invalidateKnowledgeQueries();
                  showToast(`向量化模型已就绪：${res.activeEmbeddingModel}`);
                  setShowEmbeddingModal(false);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Safe Delete Confirmation Modal (Single & Batch) */}
      {deleteConfirmTargets && deleteConfirmTargets.length > 0 && (
        <div
          className="modal-backdrop modal-confirm-backdrop"
          onClick={() => setDeleteConfirmTargets(null)}
        >
          <div
            className="modal-card"
            style={{ width: 'min(460px, 92vw)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-head">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 7, color: 'var(--status-red)' }}>
                <AlertTriangle size={16} />
                {deleteConfirmTargets.length === 1
                  ? '确认删除知识库'
                  : `确认批量删除 ${deleteConfirmTargets.length} 个知识库`}
              </h3>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setDeleteConfirmTargets(null)}
              >
                关闭
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-ink)' }}>
                {deleteConfirmTargets.length === 1 ? (
                  <>
                    确定要永久删除知识库 <strong>「{deleteConfirmTargets[0].title}」</strong> 吗？
                  </>
                ) : (
                  <>
                    确定要永久删除选中的 <strong>{deleteConfirmTargets.length} 个知识库</strong> 吗？
                  </>
                )}
              </div>
              <div
                style={{
                  background: '#FAFBFD',
                  border: '1px solid var(--color-line)',
                  borderRadius: 9,
                  padding: '10px 12px',
                  fontSize: 12,
                  color: 'var(--color-sub)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div className="num">
                  • 将同步清理关联的{' '}
                  <strong>
                    {deleteConfirmTargets.reduce((acc, s) => acc + (s.chunkCount || 0), 0)}
                  </strong>{' '}
                  个知识切片及 pgvector 向量索引
                </div>
                <div>• 删除后 AI 客服将立即停止检索和引用上述知识内容，此操作不可撤销</div>
                {deleteConfirmTargets.length > 1 && (
                  <div style={{ color: 'var(--color-faint)', marginTop: 2 }}>
                    包含：
                    {deleteConfirmTargets
                      .slice(0, 4)
                      .map((t) => `「${t.title}」`)
                      .join('、')}
                    {deleteConfirmTargets.length > 4
                      ? ` 等 ${deleteConfirmTargets.length} 项`
                      : ''}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  disabled={confirmDeleteMutation.isPending}
                  onClick={() => setDeleteConfirmTargets(null)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{
                    background: 'var(--status-red)',
                    borderColor: 'var(--status-red)',
                  }}
                  disabled={confirmDeleteMutation.isPending}
                  onClick={() => confirmDeleteMutation.mutate(deleteConfirmTargets)}
                >
                  <Trash2 size={13} />
                  {confirmDeleteMutation.isPending ? '正在删除…' : '确认永久删除'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {editingFaq && (
        <div className="modal-backdrop" onClick={() => setEditingFaq(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3>编辑 FAQ 草稿</h3>
              <button type="button" className="btn btn-sm" onClick={() => setEditingFaq(null)}>
                关闭
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="field-label">标准问题</label>
                <input
                  className="input"
                  value={editFaqQ}
                  onChange={(e) => setEditFaqQ(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">相似问法（每行一条）</label>
                <textarea
                  className="textarea"
                  rows={3}
                  value={editFaqSimilar}
                  onChange={(e) => setEditFaqSimilar(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">标准答复</label>
                <textarea
                  className="textarea"
                  rows={5}
                  value={editFaqA}
                  onChange={(e) => setEditFaqA(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setEditingFaq(null)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!editFaqQ.trim() || !editFaqA.trim() || updateFaqMutation.isPending}
                  onClick={() => updateFaqMutation.mutate()}
                >
                  保存修改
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

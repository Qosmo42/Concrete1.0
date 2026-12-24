import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import {
  Sparkles,
  Send,
  ShieldCheck,
  CheckCircle2,
  RotateCcw,
  UserCheck,
  FileText,
  ExternalLink,
  Phone,
  Copy,
  History,
  ArrowLeft,
  Info,
  AlertTriangle,
  Sliders,
  X,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import {
  apiFetch,
  ConversationDetail,
  ConversationLeadFilter,
  ConversationsListResponse,
  FaqGenerateTopicOutput,
  getStoredToken,
  LeadsListResponse,
} from '../lib/api';
import { useSiteContext } from '../context/SiteContext';

const STATUS_META: Record<string, { label: string; cls: string }> = {
  handoff_pending: { label: '待人工接管', cls: 'badge-amber' },
  human_active: { label: '人工跟进中', cls: 'badge-blue' },
  ai_active: { label: 'AI 托管中', cls: 'badge-green' },
  resolved: { label: '已解决', cls: 'badge-gray' },
};

const CHANNEL_LABELS: Record<string, string> = {
  inline_card: '内联留电卡',
  chat_auto_extract: '对话自动识别',
  chat_text: '对话自动识别',
  quick_button: '快捷预约按钮',
  standalone_bar: '独立页极速留电',
  webhook_ingest: '外部表单/Agent',
  ai_paste: 'AI 文本解析',
  manual: '人工录入',
};

const ENTRY_LABELS: Record<string, string> = {
  widget_embedded: '页内浮窗',
  widget_redirect: '官网跳独立页',
  widget_popout: '浮窗切独立页',
  standalone_direct: '独立页直链',
  faq_portal: 'FAQ 门户',
};

function stripMarkdownPreview(raw: string): string {
  return String(raw || '')
    .replace(/(\d)\*{4}(\d)/g, '$1\uE000$2')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\uE000/g, '****')
    .replace(/\s+/g, ' ')
    .trim();
}

function renderInboxMarkdown(raw: string): React.ReactNode {
  const lines = String(raw || '').split('\n');
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={idx} style={{ height: 5 }} />;
    const safeLine = line.replace(/(\d)\*{4}(\d)/g, '$1\uE000$2');
    const parts = safeLine.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g);
    const nodes = parts.map((p, i) => {
      if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
        return <strong key={i}>{p.slice(2, -2).replace(/\uE000/g, '****')}</strong>;
      }
      if (p.startsWith('`') && p.endsWith('`') && p.length > 2) {
        return (
          <code
            key={i}
            style={{
              background: 'rgba(15, 23, 42, 0.07)',
              padding: '1px 5px',
              borderRadius: 4,
              fontSize: 12,
            }}
          >
            {p.slice(1, -1).replace(/\uE000/g, '****')}
          </code>
        );
      }
      return <React.Fragment key={i}>{p.replace(/\uE000/g, '****')}</React.Fragment>;
    });
    if (/^[-•*]\s+/.test(trimmed)) {
      return (
        <div key={idx} style={{ display: 'flex', gap: 6, marginBottom: 2 }}>
          <span>•</span>
          <span>{nodes}</span>
        </div>
      );
    }
    return (
      <div key={idx} style={{ marginBottom: 2 }}>
        {nodes}
      </div>
    );
  });
}

const VALID_LEAD_FILTERS = new Set<ConversationLeadFilter>([
  'all',
  'captured',
  'unconverted',
  'unconverted_objection',
  'unconverted_gap_handoff',
  'unconverted_card_ignored',
  'unconverted_no_invite',
  'shallow_bounce',
  'active_chat',
]);

function parseLeadFilterParam(raw: string | null): ConversationLeadFilter {
  return raw && VALID_LEAD_FILTERS.has(raw as ConversationLeadFilter)
    ? (raw as ConversationLeadFilter)
    : 'all';
}

export function InboxPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { selectedSiteId, selectedSite } = useSiteContext();
  const [statusFilter, setStatusFilter] = useState('all');
  const [leadFilter, setLeadFilter] = useState<ConversationLeadFilter>(() =>
    parseLeadFilterParam(searchParams.get('leadFilter')),
  );
  const [timeRange, setTimeRange] = useState<'all' | '7d' | '30d'>(
    searchParams.get('range') === '7d' || searchParams.get('range') === '30d'
      ? (searchParams.get('range') as '7d' | '30d')
      : 'all',
  );
  const [modeScope, setModeScope] = useState<'all' | 'marketing'>(
    searchParams.get('modeScope') === 'marketing' ? 'marketing' : 'all',
  );
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(searchParams.get('id') || '');
  const [mobilePane, setMobilePane] = useState<'list' | 'chat' | 'info'>(
    searchParams.get('id') ? 'chat' : 'list',
  );
  const [composerMode, setComposerMode] = useState<'reply' | 'note'>('reply');
  const [draft, setDraft] = useState('');
  const [copilotText, setCopilotText] = useState('');
  const [faqResults, setFaqResults] = useState<FaqGenerateTopicOutput[] | null>(null);
  const [toast, setToast] = useState('');

  const updateInboxFilters = (patch: {
    leadFilter?: ConversationLeadFilter;
    range?: 'all' | '7d' | '30d';
    modeScope?: 'all' | 'marketing';
  }) => {
    const nextLf = patch.leadFilter ?? leadFilter;
    const nextRange = patch.range ?? timeRange;
    const nextMode = patch.modeScope ?? modeScope;
    setLeadFilter(nextLf);
    setTimeRange(nextRange);
    setModeScope(nextMode);

    const nextParams = new URLSearchParams(searchParams);
    if (nextLf === 'all') nextParams.delete('leadFilter');
    else nextParams.set('leadFilter', nextLf);
    if (nextRange === 'all') nextParams.delete('range');
    else nextParams.set('range', nextRange);
    if (nextMode === 'all') nextParams.delete('modeScope');
    else nextParams.set('modeScope', nextMode);
    setSearchParams(nextParams, { replace: true });
  };

  useEffect(() => {
    if (searchParams.get('tab') === 'leads') {
      navigate('/leads', { replace: true });
      return;
    }
    setLeadFilter(parseLeadFilterParam(searchParams.get('leadFilter')));
    const rParam = searchParams.get('range');
    setTimeRange(rParam === '7d' || rParam === '30d' ? rParam : 'all');
    setModeScope(searchParams.get('modeScope') === 'marketing' ? 'marketing' : 'all');
    if (searchParams.get('id')) {
      setSelectedId(searchParams.get('id') || '');
      setMobilePane('chat');
    }
  }, [searchParams, navigate]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2200);
  };

  useEffect(() => {
    const token = getStoredToken();
    const socket = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      auth: token ? { token } : undefined,
    });
    socket.on('conversation:updated', () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      queryClient.invalidateQueries({ queryKey: ['conversation-detail'] });
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
    });
    socket.on('lead:captured', (payload: { siteName?: string; phone?: string; wechat?: string }) => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      queryClient.invalidateQueries({ queryKey: ['conversation-detail'] });
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      showToast(
        `新留电线索：${payload?.phone || payload?.wechat || '客户留资'} (${payload?.siteName || '站点'})`,
      );
    });
    return () => {
      socket.disconnect();
    };
  }, [queryClient]);

  const { data: leadsData } = useQuery({
    queryKey: ['leads-summary-only', selectedSiteId],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (selectedSiteId !== 'all') qs.set('siteId', selectedSiteId);
      return apiFetch<LeadsListResponse>(`/api/v1/leads?${qs.toString()}`);
    },
    staleTime: 15_000,
  });

  const leadSummary = leadsData?.summary || {
    total: 0,
    newCount: 0,
    contactedCount: 0,
    qualifiedCount: 0,
    wonCount: 0,
  };

  const cleanLeadMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/leads/${id}/clean`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['leads-summary-only'] });
      queryClient.invalidateQueries({ queryKey: ['conversation-detail'] });
      showToast('AI 已完成该线索的结构化清洗');
    },
    onError: (err: Error) => showToast(`清洗失败：${err.message}`),
  });

  const { data: listData } = useQuery({
    queryKey: ['conversations', statusFilter, leadFilter, timeRange, modeScope, search, selectedSiteId],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (leadFilter !== 'all') qs.set('leadFilter', leadFilter);
      if (timeRange !== 'all') qs.set('range', timeRange);
      if (modeScope !== 'all' && selectedSiteId === 'all') qs.set('modeScope', modeScope);
      if (selectedSiteId !== 'all') qs.set('siteId', selectedSiteId);
      if (search.trim()) qs.set('q', search.trim());
      return apiFetch<ConversationsListResponse>(`/api/v1/conversations?${qs.toString()}`);
    },
  });

  const items = listData?.items || [];
  const lfCounts = listData?.leadFilterCounts;

  const jumpToPromptTuning = (conv: ConversationDetail) => {
    const diag = conv.unconvertedDiagnosis;
    const visitorMsgs = (conv.messages || []).filter(
      (m) => m.senderType === 'visitor' && !m.internalNote,
    );
    const sampleQuestion =
      conv.lastVisitorMessage ||
      visitorMsgs[visitorMsgs.length - 1]?.content ||
      visitorMsgs[0]?.content ||
      '';
    const qs = new URLSearchParams();
    qs.set('siteId', conv.siteId);
    if (sampleQuestion.trim()) {
      qs.set('sampleMsg', sampleQuestion.trim().slice(0, 220));
    }
    qs.set('turn', String(Math.max(1, conv.visitorTurnCount || visitorMsgs.length || 2)));

    if (diag?.actionTarget === 'prompts_objection') {
      qs.set('focus', 'objectionHandling');
      navigate(`/prompts?${qs.toString()}`);
    } else if (diag?.actionTarget === 'prompts_timing') {
      qs.set('focus', 'leadTiming');
      navigate(`/prompts?${qs.toString()}`);
    } else {
      qs.set('focus', 'leadGuidePrompt');
      navigate(`/prompts?${qs.toString()}`);
    }
  };
  const activeId =
    selectedId && items.some((c) => c.id === selectedId) ? selectedId : items[0]?.id || '';

  const { data: detailData } = useQuery({
    queryKey: ['conversation-detail', activeId],
    queryFn: () => apiFetch<{ item: ConversationDetail }>(`/api/v1/conversations/${activeId}`),
    enabled: Boolean(activeId),
  });

  const activeConv = detailData?.item;

  useEffect(() => {
    setCopilotText('');
    setFaqResults(null);
  }, [activeId]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['conversations'] });
    queryClient.invalidateQueries({ queryKey: ['conversation-detail', activeId] });
    queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
    queryClient.invalidateQueries({ queryKey: ['sites'] });
  };

  const sendMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/conversations/${activeId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content: draft.trim(), internalNote: composerMode === 'note' }),
      }),
    onSuccess: () => {
      setDraft('');
      invalidateAll();
      showToast(composerMode === 'note' ? '已保存内部协作备注' : '坐席回复已发送');
    },
  });

  const takeoverMutation = useMutation({
    mutationFn: () => apiFetch(`/api/v1/conversations/${activeId}/takeover`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      invalidateAll();
      showToast('已接管会话，AI 切换至后台 Copilot 模式');
    },
  });

  const handbackMutation = useMutation({
    mutationFn: () => apiFetch(`/api/v1/conversations/${activeId}/handback`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      invalidateAll();
      showToast('已交回 AI Agent 自动托管');
    },
  });

  const resolveMutation = useMutation({
    mutationFn: () => apiFetch(`/api/v1/conversations/${activeId}/resolve`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      invalidateAll();
      showToast('会话已解决并写入质检记录');
    },
  });

  const copilotMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ suggestion: string }>(`/api/v1/conversations/${activeId}/copilot`, {
        method: 'POST',
        body: '{}',
      }),
    onSuccess: (res) => {
      setCopilotText(res.suggestion);
      showToast('AI Copilot 建议已更新');
    },
  });

  const analyzeMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/conversations/${activeId}/analyze`, {
        method: 'POST',
        body: '{}',
      }),
    onSuccess: () => {
      invalidateAll();
      showToast('AI 自动质检与会话分析已更新');
    },
    onError: (err: Error) => showToast(`分析失败：${err.message}`),
  });

  const evolutionExtractMutation = useMutation({
    mutationFn: (generateProposalImmediate: boolean) =>
      apiFetch<{
        skippedByLock?: boolean;
        faqMutatedCount: number;
        insight: ConversationDetail['leadInsight'];
        generatedProposals: Array<{ id: string }>;
      }>(`/api/v1/evolution/conversations/${activeId}/extract`, {
        method: 'POST',
        body: JSON.stringify({ force: true, generateProposalImmediate }),
      }),
    onSuccess: (res, generateProposalImmediate) => {
      if (res.skippedByLock) {
        showToast('当前会话正在后台提炼中，请稍候再试');
        return;
      }
      invalidateAll();
      queryClient.invalidateQueries({ queryKey: ['faqs-list'] });
      queryClient.invalidateQueries({ queryKey: ['faqs-pending-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['faqs-jobs'] });
      queryClient.invalidateQueries({ queryKey: ['evolution-summary'] });
      queryClient.invalidateQueries({ queryKey: ['evolution-proposals'] });
      queryClient.invalidateQueries({ queryKey: ['evolution-insights'] });
      if (generateProposalImmediate && activeConv?.siteId) {
        showToast(
          `已提炼留资洞察并生成 ${res.generatedProposals.length} 条待审话术建议，正在跳转审阅…`,
        );
        navigate(`/prompts?tab=insights&siteId=${encodeURIComponent(activeConv.siteId)}`);
      } else {
        showToast(
          `提炼完成：${res.insight ? `归因「${res.insight.attributionLabel}」` : '已更新'} · FAQ 沉淀 ${res.faqMutatedCount} 条`,
        );
      }
    },
    onError: (err: Error) => showToast(`提炼失败：${err.message}`),
  });

  const extractFaqMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ results: FaqGenerateTopicOutput[] }>(
        `/api/v1/faqs/generate/from-conversation/${activeId}`,
        {
          method: 'POST',
          body: JSON.stringify({ force: true }),
        },
      ),
    onSuccess: (res) => {
      setFaqResults(res.results || []);
      queryClient.invalidateQueries({ queryKey: ['faqs-list'] });
      queryClient.invalidateQueries({ queryKey: ['faqs-jobs'] });
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
      const first = res.results?.[0];
      if (!first) {
        showToast('已完成分析，未产生 FAQ 变更');
        return;
      }
      const lbl =
        first.decision === 'create'
          ? 'AI 已新增 FAQ 文档与页面'
          : first.decision === 'update'
            ? 'AI 已完善已有 FAQ 文档'
            : '已有 FAQ 已覆盖，已累计热度';
      showToast(lbl);
    },
    onError: (err: Error) => showToast(`提炼失败：${err.message}`),
  });

  return (
    <Layout
      fullHeight
      toolbarActions={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="seg-tabs">
            {[
              ['all', '全部'],
              ['handoff_pending', '待接管'],
              ['human_active', '人工中'],
              ['ai_active', 'AI 托管'],
              ['resolved', '已解决'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`seg-tab ${statusFilter === key ? 'on' : ''}`}
                onClick={() => setStatusFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => navigate('/leads')}
          >
            <Phone size={13} /> 线索管理 ({leadSummary.total}
            {leadSummary.newCount > 0 ? ` · ${leadSummary.newCount}待回电` : ''})
          </button>
        </div>
      }
    >
      <div className="inbox-mobile-bar" role="tablist" aria-label="移动端会话视图切换">
        <button
          type="button"
          className={`inbox-mobile-tab ${mobilePane === 'list' ? 'active' : ''}`}
          onClick={() => setMobilePane('list')}
        >
          会话列表 ({items.length})
        </button>
        <button
          type="button"
          className={`inbox-mobile-tab ${mobilePane === 'chat' ? 'active' : ''}`}
          disabled={!activeConv}
          onClick={() => setMobilePane('chat')}
        >
          当前对话
        </button>
        <button
          type="button"
          className={`inbox-mobile-tab ${mobilePane === 'info' ? 'active' : ''}`}
          disabled={!activeConv}
          onClick={() => setMobilePane('info')}
        >
          客户档案 & AI
        </button>
      </div>
      <div className="inbox-grid" data-mobile-pane={mobilePane}>
        {/* Column 1: Session List */}
        <section className="inbox-col inbox-col-list">
          <div style={{ padding: '10px 12px', borderBottom: '1px solid var(--color-line)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              className="input"
              placeholder="搜索访客、站点、末轮提问或摘要…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }} aria-label="留资转化筛选">
              {(
                [
                  ['all', `全部${lfCounts ? ` (${lfCounts.all})` : ''}`],
                  ['unconverted', `聊完未留${lfCounts ? ` (${lfCounts.unconverted})` : ''}`],
                  ['captured', `已留电${lfCounts ? ` (${lfCounts.captured})` : ''}`],
                  ['shallow_bounce', `首轮浅跳${lfCounts ? ` (${lfCounts.shallow_bounce})` : ''}`],
                ] as Array<[ConversationLeadFilter, string]>
              ).map(([key, label]) => {
                const isActive =
                  key === 'unconverted'
                    ? leadFilter.startsWith('unconverted')
                    : leadFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`btn btn-sm ${isActive ? 'btn-soft' : ''}`}
                    style={{
                      height: 25,
                      padding: '0 8px',
                      fontSize: 11.5,
                      borderColor: isActive ? 'var(--color-brand)' : undefined,
                      color: isActive ? 'var(--color-brand)' : undefined,
                    }}
                    onClick={() => updateInboxFilters({ leadFilter: key })}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {leadFilter.startsWith('unconverted') && (
              <div
                style={{
                  display: 'flex',
                  gap: 4,
                  flexWrap: 'wrap',
                  padding: '6px 8px',
                  borderRadius: 8,
                  background: 'var(--color-wash)',
                }}
              >
                {(
                  [
                    ['unconverted', '全部原因'],
                    ['unconverted_card_ignored', `弹卡未填 (${lfCounts?.unconverted_card_ignored ?? 0})`],
                    ['unconverted_no_invite', `未触发引导 (${lfCounts?.unconverted_no_invite ?? 0})`],
                    ['unconverted_objection', `婉拒留电 (${lfCounts?.unconverted_objection ?? 0})`],
                    ['unconverted_gap_handoff', `缺口/转接 (${lfCounts?.unconverted_gap_handoff ?? 0})`],
                  ] as Array<[ConversationLeadFilter, string]>
                ).map(([subKey, subLabel]) => (
                  <button
                    key={subKey}
                    type="button"
                    onClick={() => updateInboxFilters({ leadFilter: subKey })}
                    style={{
                      border:
                        leadFilter === subKey
                          ? '1px solid #FDA4AF'
                          : '1px solid var(--color-line)',
                      background: leadFilter === subKey ? '#FFF1F2' : '#FFFFFF',
                      color: leadFilter === subKey ? '#BE123C' : 'var(--color-sub)',
                      borderRadius: 6,
                      padding: '2px 7px',
                      fontSize: 11,
                      fontWeight: leadFilter === subKey ? 700 : 500,
                      cursor: 'pointer',
                    }}
                  >
                    {subLabel}
                  </button>
                ))}
              </div>
            )}

            {(timeRange !== 'all' || (modeScope === 'marketing' && selectedSiteId === 'all')) && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {timeRange !== 'all' && (
                  <button
                    type="button"
                    className="badge badge-blue"
                    style={{ border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                    onClick={() => updateInboxFilters({ range: 'all' })}
                    title="点击切换回全量历史时间范围"
                  >
                    时间：{timeRange === '30d' ? '近 30 天' : '近 7 天'} <X size={10} />
                  </button>
                )}
                {modeScope === 'marketing' && selectedSiteId === 'all' && (
                  <button
                    type="button"
                    className="badge badge-blue"
                    style={{ border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                    onClick={() => updateInboxFilters({ modeScope: 'all' })}
                    title="点击显示包含纯客服站点的全部会话"
                  >
                    仅获客站点 <X size={10} />
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="inbox-scroll">
            {items.map((c) => {
              const st = STATUS_META[c.status] || { label: c.status, cls: 'badge-gray' };
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`conv-item ${c.id === activeId ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedId(c.id);
                    setMobilePane('chat');
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <strong style={{ fontSize: 13 }}>{c.visitorName}</strong>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {c.leadCaptured && <span className="badge badge-green">已留电</span>}
                      {!c.leadCaptured && c.convLeadState === 'unconverted' && c.unconvertedReasonLabel && (
                        <span
                          className={`badge ${
                            c.unconvertedReason === 'objection' ? 'badge-red' : 'badge-amber'
                          }`}
                        >
                          {c.unconvertedReasonLabel}
                        </span>
                      )}
                      <span className={`badge ${st.cls}`}>{st.label}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--color-sub)', flexWrap: 'wrap' }}>
                    <i className="dot" style={{ background: c.siteColor, marginRight: 0 }} />
                    <span>{c.siteShortName}</span>
                    <span>·</span>
                    <span className="num">{c.visitorTurnCount || 1} 轮</span>
                    {(c.leadCardShownCount ?? 0) > 0 && (
                      <>
                        <span>·</span>
                        <span className="num" style={{ color: 'var(--color-brand)' }}>
                          弹卡 {c.leadCardShownCount}
                        </span>
                      </>
                    )}
                    <span>·</span>
                    <span>{c.sentiment}</span>
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--color-sub)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {stripMarkdownPreview(c.lastMessage || c.summary)}
                  </div>
                </button>
              );
            })}
            {items.length === 0 && (
              <div style={{ textAlign: 'center', color: 'var(--color-faint)', padding: 24 }}>
                {selectedSite ? `「${selectedSite.shortName}」暂无匹配会话` : '暂无匹配会话'}
              </div>
            )}
          </div>
        </section>

        {/* Column 2: Chat Stream & Composer */}
        <section className="inbox-col inbox-col-chat">
          {activeConv ? (
            <>
              <div className="panel-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <button
                    type="button"
                    className="btn btn-sm inbox-mobile-back"
                    style={{ padding: '0 8px' }}
                    onClick={() => setMobilePane('list')}
                  >
                    <ArrowLeft size={14} /> 列表
                  </button>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong>{activeConv.visitorName}</strong>
                      <span className={`badge ${(STATUS_META[activeConv.status] || { cls: 'badge-gray' }).cls}`}>
                        {(STATUS_META[activeConv.status] || { label: activeConv.status }).label}
                      </span>
                      {activeConv.hmacVerified && (
                        <span className="badge badge-green">
                          <ShieldCheck size={12} /> HMAC 已验签
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--color-sub)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {activeConv.siteName} · {activeConv.currentUrl}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm inbox-mobile-back"
                    onClick={() => setMobilePane('info')}
                  >
                    <Info size={13} /> 档案
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={extractFaqMutation.isPending}
                    onClick={() => extractFaqMutation.mutate()}
                    title="基于当前对话、知识库与业务核心词，自动查重并新增或完善 FAQ"
                  >
                    <FileText size={14} /> {extractFaqMutation.isPending ? '提炼中…' : '提炼 FAQ'}
                  </button>
                  {activeConv.status !== 'human_active' && activeConv.status !== 'resolved' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={takeoverMutation.isPending}
                      onClick={() => takeoverMutation.mutate()}
                    >
                      <UserCheck size={14} /> 一键接管
                    </button>
                  )}
                  {activeConv.status === 'human_active' && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={handbackMutation.isPending}
                      onClick={() => handbackMutation.mutate()}
                    >
                      <RotateCcw size={14} /> 交回 AI
                    </button>
                  )}
                  {activeConv.status !== 'resolved' && (
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      disabled={resolveMutation.isPending}
                      onClick={() => resolveMutation.mutate()}
                    >
                      <CheckCircle2 size={14} /> 标记解决
                    </button>
                  )}
                </div>
              </div>

              <div className="inbox-scroll" style={{ padding: 16, gap: 12 }}>
                {activeConv.messages.map((m) => {
                  if (m.senderType === 'system') {
                    return (
                      <div key={m.id} className="msg-system">
                        {m.content}
                      </div>
                    );
                  }
                  const cls = m.internalNote
                    ? 'msg-note'
                    : m.senderType === 'visitor'
                      ? 'msg-visitor'
                      : m.senderType === 'agent'
                        ? 'msg-agent'
                        : 'msg-ai';
                  return (
                    <div key={m.id} className={`msg-bubble ${cls}`}>
                      {m.toolCalls && m.toolCalls.length > 0 && (
                        <div>
                          {m.toolCalls.map((tc, idx) => {
                            const rec = tc as unknown as Record<string, unknown>;
                            const toolName = tc.name || String(rec.tool || 'tool');
                            const toolArgs = tc.args || (rec.args ? String(rec.args) : '');
                            const toolResult = tc.result || String(rec.detail || '');
                            const isHandoff = tc.status === 'handoff_triggered';
                            return (
                              <div key={idx} className="tool-card">
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
                                  <span className="badge badge-purple" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>工具调用 · {toolName}</span>
                                  <span
                                    style={{
                                      color: isHandoff ? 'var(--status-amber)' : 'var(--status-green)',
                                      fontWeight: 600,
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {isHandoff ? '触发护栏' : '执行成功'}
                                  </span>
                                </div>
                                {toolArgs && (
                                  <div style={{ color: 'var(--color-sub)', fontFamily: 'monospace', fontSize: 11 }}>
                                    args: {toolArgs}
                                  </div>
                                )}
                                {toolResult && (
                                  <div style={{ color: 'var(--color-ink)', fontFamily: 'monospace', fontSize: 11 }}>
                                    result: {toolResult}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {m.internalNote && (
                        <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>内部备注</div>
                      )}
                      <div style={{ lineHeight: 1.6 }}>
                        {m.senderType === 'visitor' ? m.content : renderInboxMarkdown(m.content)}
                      </div>
                      {m.citations && m.citations.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                          {m.citations.map((ct, idx) => {
                            const rec = ct as unknown as Record<string, unknown>;
                            const label = ct.title || String(rec.sourceTitle || '知识库引用');
                            return (
                              <span key={idx} className="badge badge-blue">
                                溯源：{label}
                              </span>
                            );
                          })}
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: 10.5,
                          opacity: 0.7,
                          marginTop: 6,
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 12,
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {m.senderType === 'visitor' ? activeConv.visitorName : m.senderType === 'ai' ? 'AI Agent' : '人工坐席'}
                          {m.leadCardShown && (
                            <span
                              className="badge badge-purple"
                              style={{ fontSize: 10, padding: '1px 6px' }}
                              title="本轮回复下方已向访客弹出内联留电引导卡片（仅后台回放可见）"
                            >
                              已弹留电卡
                            </span>
                          )}
                        </span>
                        {m.confidence !== null && <span className="num">置信度 {Math.round(m.confidence * 100)}%</span>}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ borderTop: '1px solid var(--color-line)', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="seg-tabs">
                    <button
                      type="button"
                      className={`seg-tab ${composerMode === 'reply' ? 'on' : ''}`}
                      onClick={() => setComposerMode('reply')}
                    >
                      发送给访客
                    </button>
                    <button
                      type="button"
                      className={`seg-tab ${composerMode === 'note' ? 'on' : ''}`}
                      onClick={() => setComposerMode('note')}
                    >
                      内部备注
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    disabled={copilotMutation.isPending}
                    onClick={() => copilotMutation.mutate()}
                  >
                    <Sparkles size={14} /> {copilotMutation.isPending ? '生成中…' : 'AI 生成 Copilot 建议'}
                  </button>
                </div>
                <textarea
                  className="textarea"
                  rows={3}
                  placeholder={composerMode === 'note' ? '输入仅团队内部可见的流转备注…' : '输入坐席回复内容…'}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!draft.trim() || sendMutation.isPending}
                    onClick={() => sendMutation.mutate()}
                  >
                    <Send size={14} /> {composerMode === 'note' ? '保存备注' : '发送回复'}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div style={{ padding: 32, color: 'var(--color-faint)' }}>请选择左侧会话</div>
          )}
        </section>

        {/* Column 3: Visitor Context & Copilot */}
        <section className="inbox-col inbox-col-info">
          <div className="panel-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm inbox-mobile-back"
                style={{ padding: '0 8px' }}
                onClick={() => setMobilePane('chat')}
              >
                <ArrowLeft size={14} /> 对话
              </button>
              <h3>实时上下文 & Copilot</h3>
            </div>
          </div>
          {activeConv && (
            <div className="inbox-scroll" style={{ gap: 14 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
                <div className="field-label" style={{ marginBottom: 0 }}>访客档案</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <strong>{activeConv.visitorName}</strong>
                  <span className="badge badge-gray">第 {activeConv.visitCount || 1} 次来访</span>
                  {activeConv.leadCaptured && <span className="badge badge-green">已留电</span>}
                </div>
                <div style={{ color: 'var(--color-sub)' }}>{activeConv.visitorEmail}</div>
                <div style={{ color: 'var(--color-sub)', wordBreak: 'break-all' }}>
                  当前页面：{activeConv.currentUrl || '/'}
                </div>
                <div style={{ color: 'var(--color-sub)' }}>
                  停留时长：{activeConv.dwellTime} · 后台参考匹配分：
                  <strong className="num">{Math.round(activeConv.confidence * 100)}%</strong>
                </div>
              </div>

              {!activeConv.lead && activeConv.unconvertedDiagnosis && (
                <div
                  style={{
                    borderRadius: 10,
                    padding: 11,
                    background: '#FFF9FA',
                    border: '1px solid #FECDD3',
                    fontSize: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong style={{ color: '#BE123C', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <AlertTriangle size={13} /> 聊完未留资 · {activeConv.unconvertedDiagnosis.shortLabel}
                    </strong>
                    <span className="badge badge-amber num" style={{ fontSize: 10.5 }}>
                      访客 {activeConv.visitorTurnCount || 1} 轮 ·{' '}
                      {(activeConv.leadCardShownCount ?? 0) > 0
                        ? `已弹卡 ${activeConv.leadCardShownCount} 次`
                        : '未触发弹卡'}
                    </span>
                  </div>
                  <div style={{ color: '#881337', lineHeight: 1.48 }}>
                    {activeConv.unconvertedDiagnosis.prescription}
                  </div>
                  {activeConv.lastVisitorMessage && (
                    <div
                      style={{
                        fontSize: 11.5,
                        color: 'var(--color-sub)',
                        background: '#FFFFFF',
                        border: '1px solid #FFE4E6',
                        borderRadius: 7,
                        padding: '6px 8px',
                      }}
                    >
                      <strong>流失前末轮提问：</strong>
                      {activeConv.lastVisitorMessage}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ height: 26, fontSize: 11.5 }}
                      onClick={() => jumpToPromptTuning(activeConv)}
                    >
                      <Sliders size={12} /> 带此问题去调优话术
                    </button>
                    {activeConv.unconvertedDiagnosis.actionTarget === 'analytics_or_flow' ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 26, fontSize: 11.5, background: '#FFFFFF' }}
                        onClick={() =>
                          navigate(`/ai?siteId=${encodeURIComponent(activeConv.siteId)}`)
                        }
                      >
                        检查流程护栏 →
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 26, fontSize: 11.5, background: '#FFFFFF' }}
                        disabled={extractFaqMutation.isPending}
                        onClick={() => extractFaqMutation.mutate()}
                      >
                        <FileText size={12} /> 提炼为 FAQ
                      </button>
                    )}
                  </div>
                </div>
              )}

              {activeConv.lead && (
                <div
                  style={{
                    borderRadius: 10,
                    padding: 11,
                    background: '#F0FDF4',
                    border: '1px solid #86EFAC',
                    fontSize: 12.5,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <strong style={{ color: '#15803D', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Phone size={13} /> 已留电线索
                      {activeConv.lead.intentLevel && (
                        <span className="badge badge-green" style={{ fontSize: 10.5 }}>
                          {activeConv.lead.intentLevel}类 · {activeConv.lead.leadScore ?? 60}分
                        </span>
                      )}
                    </strong>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 22, padding: '0 7px' }}
                        disabled={cleanLeadMutation.isPending}
                        onClick={() => cleanLeadMutation.mutate(activeConv.lead!.id)}
                      >
                        <Sparkles size={11} /> {cleanLeadMutation.isPending ? '清洗中' : 'AI 清洗'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 22, padding: '0 7px' }}
                        onClick={() => {
                          navigator.clipboard?.writeText(activeConv.lead!.phone || activeConv.lead!.wechat);
                          showToast('已复制客户联系方式');
                        }}
                      >
                        <Copy size={11} />
                      </button>
                    </div>
                  </div>
                  <div className="num" style={{ fontSize: 14, fontWeight: 700, color: '#0F172A' }}>
                    {activeConv.lead.phone || activeConv.lead.wechat}
                  </div>
                  <div style={{ color: '#166534', fontSize: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {activeConv.lead.name && <span>称呼：{activeConv.lead.name}</span>}
                    {activeConv.lead.wechat && activeConv.lead.phone && (
                      <span>微信：{activeConv.lead.wechat === activeConv.lead.phone ? '同号' : activeConv.lead.wechat}</span>
                    )}
                    {activeConv.lead.company && <span>公司：{activeConv.lead.company}</span>}
                    {activeConv.lead.city && <span>城市：{activeConv.lead.city}</span>}
                    {activeConv.lead.budget && <span>预算：{activeConv.lead.budget}</span>}
                  </div>
                  {activeConv.lead.cleanNotes && (
                    <div style={{ fontSize: 11, color: '#15803D', opacity: 0.9 }}>
                      AI 清洗：{activeConv.lead.cleanNotes}
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, color: '#166534', marginTop: 2 }}>
                    <span>
                      {CHANNEL_LABELS[activeConv.lead.captureChannel] || activeConv.lead.captureChannel}
                      {activeConv.entryChannel && ENTRY_LABELS[activeConv.entryChannel]
                        ? ` · ${ENTRY_LABELS[activeConv.entryChannel]}`
                        : ''}{' '}
                      · 提交 {activeConv.lead.submitCount} 次
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ height: 22, padding: '0 8px', fontSize: 11 }}
                      onClick={() => navigate(`/leads?id=${activeConv.lead!.id}`)}
                    >
                      线索档案 →
                    </button>
                  </div>

                  {/* Converted Lead Winning Insight & Prompt Proposal Trigger */}
                  <div
                    style={{
                      marginTop: 4,
                      paddingTop: 8,
                      borderTop: '1px dashed #86EFAC',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    {activeConv.leadInsight ? (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          <span className="badge badge-blue">
                            {activeConv.leadInsight.attributionLabel}
                          </span>
                          <span className="badge badge-gray num">
                            第 {activeConv.leadInsight.convertedAtTurn} 轮转化
                          </span>
                          {activeConv.leadInsight.tacticTags.slice(0, 2).map((t) => (
                            <span key={t} className="badge badge-gray">
                              {t}
                            </span>
                          ))}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#14532D', lineHeight: 1.5 }}>
                          {activeConv.leadInsight.coachingTakeaway}
                        </div>
                      </>
                    ) : (
                      <div style={{ fontSize: 11.5, color: '#15803D' }}>
                        可基于本通留资对话提炼买家 FAQ 与促单话术基因，供提示词迭代参考。
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 25, fontSize: 11 }}
                        disabled={evolutionExtractMutation.isPending}
                        onClick={() => evolutionExtractMutation.mutate(false)}
                      >
                        {evolutionExtractMutation.isPending ? '提炼中…' : '提炼洞察与FAQ'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ height: 25, fontSize: 11 }}
                        disabled={evolutionExtractMutation.isPending}
                        onClick={() => evolutionExtractMutation.mutate(true)}
                      >
                        生成话术建议去审批 →
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeConv.visitorHistory && activeConv.visitorHistory.length > 0 && (
                <div style={{ borderTop: '1px solid var(--color-line)', paddingTop: 12 }}>
                  <div className="field-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <History size={12} /> 该访客历史会话记录（共 {activeConv.visitorHistory.length} 次）
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {activeConv.visitorHistory.map((h, idx) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => setSelectedId(h.id)}
                        style={{
                          textAlign: 'left',
                          padding: '8px 10px',
                          borderRadius: 9,
                          border:
                            h.id === activeConv.id
                              ? '1px solid var(--color-brand)'
                              : '1px solid var(--color-line)',
                          background: h.id === activeConv.id ? 'var(--color-brand-soft)' : '#FAFBFD',
                          cursor: 'pointer',
                          fontSize: 11.5,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                          <strong>
                            第 {activeConv.visitorHistory!.length - idx} 次咨询 · {h.messageCount} 条消息
                          </strong>
                          {h.leadCaptured && <span className="badge badge-green">留电</span>}
                        </div>
                        <div style={{ color: 'var(--color-sub)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {h.summary || '历史会话'}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ borderTop: '1px solid var(--color-line)', paddingTop: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span className="field-label" style={{ marginBottom: 0 }}>AI 会话摘要与自动质检</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={analyzeMutation.isPending}
                    onClick={() => analyzeMutation.mutate()}
                  >
                    {analyzeMutation.isPending ? '分析中…' : 'AI 自动质检'}
                  </button>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--color-ink)', background: 'var(--color-wash)', padding: 10, borderRadius: 9 }}>
                  {activeConv.summary || '等待首轮摘要生成'}
                  {activeConv.qaEvaluation && (
                    <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed var(--color-line)', fontSize: 11.5, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {activeConv.qaEvaluation.intentCategory && (
                          <span className="badge badge-blue">{activeConv.qaEvaluation.intentCategory}</span>
                        )}
                        <span className="badge badge-green num">
                          准确 {activeConv.qaEvaluation.accuracyScore} · 语气 {activeConv.qaEvaluation.toneScore}
                        </span>
                      </div>
                      {activeConv.qaEvaluation.knowledgeGapTopic && (
                        <div style={{ color: 'var(--status-amber)' }}>
                          知识缺口：{activeConv.qaEvaluation.knowledgeGapTopic}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--color-line)', paddingTop: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span className="field-label" style={{ marginBottom: 0 }}>AI Copilot 推荐话术</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={copilotMutation.isPending}
                    onClick={() => copilotMutation.mutate()}
                  >
                    刷新建议
                  </button>
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    background: 'var(--color-brand-soft)',
                    border: '1px solid var(--color-brand-line)',
                    borderRadius: 10,
                    padding: 11,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div>
                    {copilotText || '点击「刷新建议」生成推荐回复'}
                  </div>
                  {copilotText && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        setComposerMode('reply');
                        setDraft(copilotText);
                        showToast('已一键填入回复框');
                      }}
                    >
                      一键填入输入框
                    </button>
                  )}
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--color-line)', paddingTop: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span className="field-label" style={{ marginBottom: 0 }}>对话沉淀 FAQ 判重结果</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={extractFaqMutation.isPending}
                    onClick={() => extractFaqMutation.mutate()}
                  >
                    {extractFaqMutation.isPending ? '分析中…' : '立即提炼'}
                  </button>
                </div>
                {faqResults && faqResults.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {faqResults.map((r) => (
                      <div
                        key={r.jobId}
                        style={{
                          fontSize: 12,
                          background: '#FAFBFD',
                          border: '1px solid var(--color-line)',
                          borderRadius: 10,
                          padding: 10,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <span
                            className={`badge ${
                              r.decision === 'create'
                                ? 'badge-green'
                                : r.decision === 'update'
                                  ? 'badge-blue'
                                  : 'badge-gray'
                            }`}
                          >
                            {r.decision === 'create'
                              ? '新增 FAQ 页面'
                              : r.decision === 'update'
                                ? '完善已有 FAQ'
                                : '已有覆盖 / 跳过'}
                          </span>
                          <span className="num" style={{ fontSize: 11, color: 'var(--color-faint)' }}>
                            置信度 {Math.round(r.confidence * 100)}%
                          </span>
                        </div>
                        <div style={{ fontWeight: 600 }}>{r.targetFaq?.question || r.extractedQuestion}</div>
                        <div style={{ color: 'var(--color-sub)', lineHeight: 1.45 }}>{r.decisionReason}</div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {r.targetFaq?.publicUrl && (
                            <a
                              className="btn btn-soft btn-sm"
                              href={r.targetFaq.publicUrl}
                              target="_blank"
                              rel="noreferrer"
                              style={{ textDecoration: 'none' }}
                            >
                              <ExternalLink size={12} /> 打开 FAQ 页面
                            </a>
                          )}
                          <Link className="btn btn-sm" to="/faqs" style={{ textDecoration: 'none' }}>
                            前往 FAQ 中心
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: 'var(--color-faint)', background: 'var(--color-wash)', padding: 10, borderRadius: 9 }}>
                    点击「立即提炼」生成或完善 FAQ
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </Layout>
  );
}

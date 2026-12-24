import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Sparkles,
  ExternalLink,
  RefreshCw,
  Settings,
  CheckCircle2,
  XCircle,
  Eye,
  RotateCcw,
  Trash2,
  Download,
  MessageSquarePlus,
  Archive,
  Send,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import {
  apiFetch,
  DisabledPortalAction,
  downloadWithAuth,
  FaqAutomationSettings,
  FaqDetail,
  FaqGenerateTopicOutput,
  FaqJobItem,
  FaqListResponse,
  FaqPortalThemeItem,
  PendingRevisionItem,
  ScopeMode,
} from '../lib/api';
import { useSiteContext } from '../context/SiteContext';

const STATUS_META: Record<string, { label: string; cls: string }> = {
  published: { label: '已发布上线', cls: 'badge-green' },
  pending_review: { label: '待人工审核', cls: 'badge-amber' },
  draft: { label: '草稿', cls: 'badge-gray' },
  archived: { label: '已下线', cls: 'badge-gray' },
};

const DECISION_META: Record<string, { label: string; cls: string }> = {
  create: { label: '新增 FAQ 页面', cls: 'badge-green' },
  update: { label: '完善已有 FAQ', cls: 'badge-blue' },
  skip: { label: '已有覆盖 / 跳过', cls: 'badge-gray' },
};

const TRIGGER_LABELS: Record<string, string> = {
  auto_on_resolve: '会话解决自动触发',
  auto_idle_sweep: '静默完结自动巡检',
  auto_on_lead: '留资买家优先沉淀',
  manual_conversation: '工作台一键提炼',
  batch_scan: '批量扫描历史对话',
  manual_question: '直接输入问题',
  keyword_gap: '业务词缺口补全',
};

export function FaqsPage() {
  const queryClient = useQueryClient();
  const { sites, selectedSiteId: globalSiteId, selectedSite: globalSite } = useSiteContext();
  const [activeTab, setActiveTab] = useState<'docs' | 'reviews' | 'jobs'>('docs');
  const [siteFilter, setSiteFilter] = useState(globalSiteId);
  const [scopeMode, setScopeMode] = useState<ScopeMode>('effective');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    setSiteFilter(globalSiteId);
  }, [globalSiteId]);

  // Selected FAQ detail modal
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'edit' | 'preview' | 'history'>('edit');
  const [editQuestion, setEditQuestion] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editCategory, setEditCategory] = useState('常见问题');
  const [editKeywords, setEditKeywords] = useState('');
  const [editAudience, setEditAudience] = useState<'public' | 'authenticated' | 'vip'>('public');
  const [editAnswerMd, setEditAnswerMd] = useState('');
  const [editChangeNote, setEditChangeNote] = useState('');

  // Direct question modal
  const [showQuestionModal, setShowQuestionModal] = useState(false);
  const [directSiteId, setDirectSiteId] = useState('global');
  const [directQuestion, setDirectQuestion] = useState('');
  const [directResult, setDirectResult] = useState<FaqGenerateTopicOutput[] | null>(null);

  // Manual create FAQ modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newSiteId, setNewSiteId] = useState('global');
  const [newQuestion, setNewQuestion] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newCategory, setNewCategory] = useState('常见问题');
  const [newKeywords, setNewKeywords] = useState('');
  const [newAudience, setNewAudience] = useState<'public' | 'authenticated' | 'vip'>('public');
  const [newAnswerMd, setNewAnswerMd] = useState('');

  // Settings modal
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'module' | 'automation'>('module');
  const [policyForm, setPolicyForm] = useState<FaqAutomationSettings | null>(null);

  const [toast, setToast] = useState('');
  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const sitesData = { items: sites };

  const { data: faqData } = useQuery({
    queryKey: ['faqs-list', siteFilter, scopeMode, statusFilter, search],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (siteFilter !== 'all') {
        qs.set('siteId', siteFilter);
        qs.set('scopeMode', scopeMode);
      }
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (search.trim()) qs.set('q', search.trim());
      return apiFetch<FaqListResponse>(`/api/v1/faqs?${qs.toString()}`);
    },
  });

  const siteFilterQs =
    siteFilter !== 'all' && siteFilter !== 'global'
      ? `?siteId=${encodeURIComponent(siteFilter)}`
      : '';

  const { data: pendingData } = useQuery({
    queryKey: ['faqs-pending-reviews', siteFilter],
    queryFn: () =>
      apiFetch<{ items: PendingRevisionItem[] }>(`/api/v1/faqs/reviews/pending${siteFilterQs}`),
  });

  const { data: jobsData } = useQuery({
    queryKey: ['faqs-jobs', siteFilter],
    queryFn: () =>
      apiFetch<{ items: FaqJobItem[] }>(
        `/api/v1/faqs/jobs?limit=50${
          siteFilter !== 'all' && siteFilter !== 'global'
            ? `&siteId=${encodeURIComponent(siteFilter)}`
            : ''
        }`,
      ),
  });

  const { data: detailData } = useQuery({
    queryKey: ['faq-detail', detailId],
    queryFn: () => apiFetch<{ item: FaqDetail }>(`/api/v1/faqs/${detailId}`),
    enabled: Boolean(detailId),
  });

  const { data: settingsData } = useQuery({
    queryKey: ['faq-settings'],
    queryFn: () => apiFetch<{ settings: FaqAutomationSettings }>('/api/v1/faqs/settings'),
  });

  const { data: themesData } = useQuery({
    queryKey: ['faq-portal-themes'],
    queryFn: () => apiFetch<{ items: FaqPortalThemeItem[] }>('/api/v1/releases/faq-portal/themes'),
    enabled: showSettingsModal,
  });

  useEffect(() => {
    if (detailData?.item) {
      const f = detailData.item;
      setEditQuestion(f.question);
      setEditSummary(f.summary);
      setEditCategory(f.category);
      setEditKeywords(f.keywords.join(', '));
      setEditAudience(f.audience);
      setEditAnswerMd(f.answerMd);
      setEditChangeNote('');
    }
  }, [detailData?.item]);

  useEffect(() => {
    if (settingsData?.settings) {
      setPolicyForm(settingsData.settings);
    }
  }, [settingsData?.settings]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['faqs-list'] });
    queryClient.invalidateQueries({ queryKey: ['faqs-pending-reviews'] });
    queryClient.invalidateQueries({ queryKey: ['faqs-jobs'] });
    queryClient.invalidateQueries({ queryKey: ['faq-detail'] });
    queryClient.invalidateQueries({ queryKey: ['business-keywords'] });
    queryClient.invalidateQueries({ queryKey: ['knowledge-sources'] });
    queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
    queryClient.invalidateQueries({ queryKey: ['sites'] });
  };

  const batchScanMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        scannedConversations: number;
        skippedUnchanged: number;
        created: number;
        updated: number;
        skippedByAi: number;
      }>('/api/v1/faqs/generate/batch', {
        method: 'POST',
        body: JSON.stringify({
          limit: 25,
          force: false,
          ...(siteFilter !== 'all' && siteFilter !== 'global' ? { siteId: siteFilter } : {}),
        }),
      }),
    onSuccess: (res) => {
      invalidateAll();
      setActiveTab('jobs');
      showToast(
        `批量扫描完成：分析 ${res.scannedConversations} 条对话（新增 ${res.created} 篇 · 完善 ${res.updated} 篇 · 跳过 ${res.skippedByAi} 条 · 无新消息 ${res.skippedUnchanged} 条）`,
      );
    },
    onError: (err: Error) => showToast(`扫描失败：${err.message}`),
  });

  const directQuestionMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ results: FaqGenerateTopicOutput[] }>('/api/v1/faqs/generate/from-question', {
        method: 'POST',
        body: JSON.stringify({
          siteId: directSiteId === 'global' ? null : directSiteId,
          questionText: directQuestion.trim(),
        }),
      }),
    onSuccess: (res) => {
      setDirectResult(res.results || []);
      invalidateAll();
      showToast('AI 已完成查重判断并处理该问题');
    },
    onError: (err: Error) => showToast(`处理失败：${err.message}`),
  });

  const createFaqMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/faqs', {
        method: 'POST',
        body: JSON.stringify({
          siteId: newSiteId === 'global' ? null : newSiteId,
          question: newQuestion.trim(),
          summary: newSummary.trim(),
          category: newCategory.trim() || '常见问题',
          keywords: newKeywords
            .split(/[,，、;；]/)
            .map((s) => s.trim())
            .filter(Boolean),
          audience: newAudience,
          answerMd: newAnswerMd.trim(),
          status: 'published',
        }),
      }),
    onSuccess: () => {
      setShowCreateModal(false);
      setNewQuestion('');
      setNewSummary('');
      setNewKeywords('');
      setNewAnswerMd('');
      invalidateAll();
      showToast('新 FAQ 文档已创建、生成公开页面并同步知识库');
    },
    onError: (err: Error) => showToast(`创建失败：${err.message}`),
  });

  const saveEditMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/faqs/${detailId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          question: editQuestion.trim(),
          summary: editSummary.trim(),
          category: editCategory.trim() || '常见问题',
          keywords: editKeywords
            .split(/[,，、;；]/)
            .map((s) => s.trim())
            .filter(Boolean),
          audience: editAudience,
          answerMd: editAnswerMd.trim(),
          changeSummary: editChangeNote.trim() || undefined,
        }),
      }),
    onSuccess: () => {
      invalidateAll();
      showToast('FAQ 文档已保存并同步更新页面与知识库');
    },
  });

  const publishMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/faqs/${id}/publish`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      invalidateAll();
      showToast('FAQ 已发布上线并同步回写知识库');
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/faqs/${id}/archive`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      invalidateAll();
      showToast('FAQ 已下线并移除公开页面');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/faqs/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDetailId(null);
      invalidateAll();
      showToast('FAQ 及关联知识库回写切片已删除');
    },
  });

  const approveRevMutation = useMutation({
    mutationFn: ({ faqId, revId }: { faqId: string; revId: string }) =>
      apiFetch(`/api/v1/faqs/${faqId}/revisions/${revId}/approve`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      invalidateAll();
      showToast('已采纳 AI 完善方案并发布至公开 FAQ 页面');
    },
  });

  const rejectRevMutation = useMutation({
    mutationFn: ({ faqId, revId }: { faqId: string; revId: string }) =>
      apiFetch(`/api/v1/faqs/${faqId}/revisions/${revId}/reject`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      invalidateAll();
      showToast('已驳回该条修订建议');
    },
  });

  const rollbackMutation = useMutation({
    mutationFn: ({ faqId, revId }: { faqId: string; revId: string }) =>
      apiFetch(`/api/v1/faqs/${faqId}/revisions/${revId}/rollback`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      invalidateAll();
      showToast('已成功回滚至所选历史版本');
    },
  });

  const savePolicyMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/faqs/settings', {
        method: 'PUT',
        body: JSON.stringify(policyForm),
      }),
    onSuccess: () => {
      setShowSettingsModal(false);
      queryClient.invalidateQueries({ queryKey: ['faq-settings'] });
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
      showToast('FAQ 模块开关与自动化策略已保存');
    },
    onError: (err: Error) => showToast(`保存失败：${err.message}`),
  });

  const summary = faqData?.summary;
  const faqs = faqData?.items || [];
  const pendingRevisions = pendingData?.items || [];
  const jobs = jobsData?.items || [];
  const activeDetail = detailData?.item;

  const effectiveSiteId = siteFilter !== 'all' ? siteFilter : globalSiteId;
  const effectiveSite =
    effectiveSiteId !== 'all' && effectiveSiteId !== 'global'
      ? sites.find((s) => s.id === effectiveSiteId) || globalSite
      : globalSite;

  return (
    <Layout
      toolbarActions={
        <>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setNewSiteId(effectiveSiteId === 'all' ? 'global' : effectiveSiteId);
              setShowCreateModal(true);
            }}
          >
            <Plus size={14} /> 新建 FAQ
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setDirectSiteId(effectiveSiteId === 'all' ? 'global' : effectiveSiteId);
              setDirectResult(null);
              setDirectQuestion('');
              setShowQuestionModal(true);
            }}
          >
            <MessageSquarePlus size={14} /> 输入问题生成 FAQ
          </button>
          <button
            type="button"
            className="btn btn-soft"
            disabled={batchScanMutation.isPending}
            onClick={() => batchScanMutation.mutate()}
          >
            <RefreshCw size={14} /> {batchScanMutation.isPending ? '批量扫描中…' : '批量扫描对话沉淀'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setSettingsTab('module');
              setShowSettingsModal(true);
            }}
          >
            <Settings size={14} /> 模块与策略设置
          </button>
          <a
            className="btn btn-primary"
            href={
              effectiveSite?.primaryFaqDomain?.url
                ? effectiveSite.primaryFaqDomain.url
                : effectiveSite
                  ? `/faq/site/${effectiveSite.siteKey}`
                  : '/faq'
            }
            target="_blank"
            rel="noreferrer"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={14} />{' '}
            {effectiveSite?.primaryFaqDomain?.domain
              ? `${effectiveSite.shortName} (${effectiveSite.primaryFaqDomain.domain})`
              : effectiveSite
                ? `${effectiveSite.shortName} FAQ 页`
                : '公开 FAQ 页面'}
          </a>
        </>
      }
    >
      {settingsData?.settings && (!settingsData.settings.moduleEnabled || !settingsData.settings.publicPortalEnabled) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '12px 16px',
            borderRadius: 12,
            background: '#fff7ed',
            border: '1px solid #fed7aa',
            color: '#9a3412',
            fontSize: 13,
            marginBottom: 14,
          }}
        >
          <div>
            <strong>
              {!settingsData.settings.moduleEnabled
                ? 'FAQ 模块总开关已关闭'
                : '全局前台 FAQ 页面已关闭'}
            </strong>
            ：
            {!settingsData.settings.moduleEnabled
              ? '会话自动沉淀与全部对外公开 FAQ 页面均已暂停，历史文档数据已完整保留。'
              : '后台仍可维护 FAQ 文档与知识库回写，但对外公开帮助页已按兜底策略处理。'}
          </div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              setSettingsTab('module');
              setShowSettingsModal(true);
            }}
          >
            前往模块设置
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="metrics-grid">
        <div className="metric-card">
          <div className="metric-top">
            <span>FAQ 文档总数</span>
            <span className="badge badge-blue">含草稿与已发布</span>
          </div>
          <div className="metric-val num">{summary?.total ?? 0}</div>
        </div>
        <div className="metric-card">
          <div className="metric-top">
            <span>已上线 FAQ</span>
            <span className="badge badge-green">SEO / GEO 就绪</span>
          </div>
          <div className="metric-val num">{summary?.publicPages ?? 0}</div>
        </div>
        <div className="metric-card">
          <div className="metric-top">
            <span>待审核新增/完善</span>
            <span className={`badge ${(summary?.pendingReview ?? 0) > 0 ? 'badge-amber' : 'badge-green'}`}>
              {(summary?.pendingReview ?? 0) > 0 ? '待处理' : '已清空'}
            </span>
          </div>
          <div className="metric-val num">{summary?.pendingReview ?? 0}</div>
        </div>
        <div className="metric-card">
          <div className="metric-top">
            <span>公开页浏览 / 对话归并</span>
            <span className="badge badge-purple">资产热度</span>
          </div>
          <div className="metric-val num">
            {summary?.totalViews ?? 0} <span style={{ fontSize: 13, color: 'var(--color-faint)' }}>/ {summary?.totalQuestionHits ?? 0} 次提问</span>
          </div>
        </div>
      </div>

      {/* Main Tab Switcher */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div className="seg-tabs">
          <button
            type="button"
            className={`seg-tab ${activeTab === 'docs' ? 'on' : ''}`}
            onClick={() => setActiveTab('docs')}
          >
            FAQ 文档与页面台账 ({faqs.length})
          </button>
          <button
            type="button"
            className={`seg-tab ${activeTab === 'reviews' ? 'on' : ''}`}
            onClick={() => setActiveTab('reviews')}
          >
            待审核更新队列 ({pendingRevisions.length})
          </button>
          <button
            type="button"
            className={`seg-tab ${activeTab === 'jobs' ? 'on' : ''}`}
            onClick={() => setActiveTab('jobs')}
          >
            AI 查重与决策日志 ({jobs.length})
          </button>
        </div>

        {activeTab === 'docs' && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ width: 220, height: 32 }}
              placeholder="搜索问题标题、Slug 或关键词…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="select"
              style={{ width: 155, height: 32 }}
              value={siteFilter}
              onChange={(e) => setSiteFilter(e.target.value)}
            >
              <option value="all">全部站点</option>
              <option value="global">仅全局通用</option>
              {(sitesData?.items || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shortName}
                  {s.isDemo ? ' [示例]' : ''}
                </option>
              ))}
            </select>
            {siteFilter !== 'all' && siteFilter !== 'global' && (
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
            <select
              className="select"
              style={{ width: 138, height: 32 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">全部状态</option>
              <option value="published">已发布上线</option>
              <option value="pending_review">待人工审核</option>
              <option value="draft">草稿</option>
              <option value="archived">已下线</option>
            </select>
          </div>
        )}
      </div>

      {/* Tab 1: FAQ Documents Table */}
      {activeTab === 'docs' && (
        <section className="panel">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: '34%' }}>FAQ 问题与独立页面路径</th>
                <th>站点 / 分类</th>
                <th>命中核心关键词</th>
                <th>状态 / 权限</th>
                <th>版本与热度</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {faqs.map((f) => {
                const st = STATUS_META[f.status] || { label: f.status, cls: 'badge-gray' };
                return (
                  <tr key={f.id}>
                    <td>
                      <div style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.4 }}>{f.question}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--color-sub)', marginTop: 3 }}>
                        {f.summary.slice(0, 88)}
                        {f.summary.length > 88 ? '…' : ''}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--color-faint)', marginTop: 4, fontFamily: 'monospace' }}>
                        /faq/p/{f.slug}
                        {f.knowledgeSourceId && (
                          <span className="badge badge-green" style={{ marginLeft: 8 }}>
                            已反哺知识库
                          </span>
                        )}
                        {f.buyerSourced && (
                          <span className="badge badge-blue" style={{ marginLeft: 6 }}>
                            留资买家提问
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span className="badge badge-blue" style={{ width: 'fit-content' }}>
                          {f.siteName}
                        </span>
                        <span className="badge badge-gray" style={{ width: 'fit-content' }}>
                          {f.category}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', maxWidth: 200 }}>
                        {f.keywords.slice(0, 4).map((k) => (
                          <span key={k} className="badge badge-purple">
                            {k}
                          </span>
                        ))}
                        {f.keywords.length === 0 && (
                          <span style={{ fontSize: 11.5, color: 'var(--color-faint)' }}>—</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span className={`badge ${st.cls}`} style={{ width: 'fit-content' }}>
                          {st.label}
                        </span>
                        {f.pendingRevisionCount > 0 && (
                          <button
                            type="button"
                            className="badge badge-amber"
                            style={{ width: 'fit-content', border: 0, cursor: 'pointer' }}
                            onClick={() => setActiveTab('reviews')}
                          >
                            待审完善 ({f.pendingRevisionCount})
                          </button>
                        )}
                        <span
                          className={`badge ${f.audience === 'public' ? 'badge-green' : 'badge-amber'}`}
                          style={{ width: 'fit-content' }}
                        >
                          {f.audience === 'public' ? '公开网页可见' : '仅已认证内部'}
                        </span>
                      </div>
                    </td>
                    <td className="num" style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 700 }}>v{f.version}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--color-sub)' }}>
                        浏览 {f.pageViews} · 提问 {f.questionHitCount}
                      </div>
                      {f.helpfulRate !== null && (
                        <div style={{ fontSize: 11, color: 'var(--status-green)' }}>
                          有用率 {f.helpfulRate}%
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {f.publicUrl && (
                          <a
                            className="btn btn-soft btn-sm"
                            href={f.publicUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{ textDecoration: 'none' }}
                            title="打开公开 FAQ 页面"
                          >
                            <ExternalLink size={13} /> 页面
                          </a>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setDetailId(f.id);
                            setDetailTab('edit');
                          }}
                        >
                          <Eye size={13} /> 管理
                        </button>
                        {f.status !== 'published' ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => publishMutation.mutate(f.id)}
                          >
                            <Send size={12} /> 发布
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm"
                            title="下线"
                            onClick={() => archiveMutation.mutate(f.id)}
                          >
                            <Archive size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {faqs.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--color-faint)', padding: 32 }}>
                    暂无 FAQ 文档，点击右上角「批量扫描对话沉淀」或「输入问题生成 FAQ」开始体验
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      {/* Tab 2: Pending Revision Diff Queue */}
      {activeTab === 'reviews' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {pendingRevisions.map((rev) => (
            <section key={rev.id} className="panel">
              <div className="panel-head">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="badge badge-amber">
                      {rev.action === 'create' ? '待审新增 FAQ' : `待审增量完善 v${rev.version}`}
                    </span>
                    {rev.buyerConverted && (
                      <span className="badge badge-green">留资客户高优提问</span>
                    )}
                    <strong>{rev.newQuestion}</strong>
                    <span className="badge badge-blue">{rev.siteName}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--color-sub)', marginTop: 4 }}>
                    AI 变更说明：{rev.changeSummary}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => rejectRevMutation.mutate({ faqId: rev.faqId, revId: rev.id })}
                  >
                    <XCircle size={13} /> 驳回
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => approveRevMutation.mutate({ faqId: rev.faqId, revId: rev.id })}
                  >
                    <CheckCircle2 size={13} /> 采纳并发布上线
                  </button>
                </div>
              </div>
              <div className="panel-body grid-2">
                <div>
                  <div className="field-label">原 FAQ 内容</div>
                  <pre
                    style={{
                      margin: 0,
                      padding: 12,
                      background: 'var(--color-wash)',
                      border: '1px solid var(--color-line)',
                      borderRadius: 10,
                      whiteSpace: 'pre-wrap',
                      fontSize: 12,
                      maxHeight: 280,
                      overflowY: 'auto',
                    }}
                  >
                    {rev.prevAnswerMd || '（全新 FAQ，尚无旧版本）'}
                  </pre>
                </div>
                <div>
                  <div className="field-label">AI 生成 / 完善后内容</div>
                  <pre
                    style={{
                      margin: 0,
                      padding: 12,
                      background: '#F4F8FF',
                      border: '1px solid var(--color-brand-line)',
                      borderRadius: 10,
                      whiteSpace: 'pre-wrap',
                      fontSize: 12,
                      maxHeight: 280,
                      overflowY: 'auto',
                    }}
                  >
                    {rev.newAnswerMd}
                  </pre>
                </div>
              </div>
            </section>
          ))}
          {pendingRevisions.length === 0 && (
            <section className="panel">
              <div className="panel-body" style={{ textAlign: 'center', color: 'var(--color-faint)', padding: 36 }}>
                当前没有待审核的 FAQ 新增或完善提案（可在「自动化策略」中切换是否强制人工审核）
              </div>
            </section>
          )}
        </div>
      )}

      {/* Tab 3: AI Decision Audit Log */}
      {activeTab === 'jobs' && (
        <section className="panel">
          <div className="panel-head">
            <h2>AI 查重与新增/完善决策审计日志</h2>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>触发来源 / 站点</th>
                <th style={{ width: '24%' }}>提炼的核心问题 & 命中词</th>
                <th>AI 查重候选</th>
                <th>最终决策与理由</th>
                <th>关联 FAQ</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => {
                const dm = DECISION_META[j.decision] || DECISION_META.skip;
                const topCand = j.candidateFaqs?.[0];
                return (
                  <tr key={j.id}>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                        {TRIGGER_LABELS[j.triggerType] || j.triggerType}
                      </div>
                      <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                        <span className="badge badge-blue">{j.siteName}</span>
                        <span className="badge badge-gray">{j.engineMode}</span>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 12.5 }}>{j.extractedQuestion}</div>
                      {j.matchedKeywords.length > 0 && (
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 5 }}>
                          {j.matchedKeywords.map((kw) => (
                            <span key={kw} className="badge badge-purple">
                              {kw}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      {topCand ? (
                        <div style={{ fontSize: 12 }}>
                          <div style={{ fontWeight: 600 }}>最高相似 {Math.round(topCand.similarity * 100)}%</div>
                          <div style={{ color: 'var(--color-sub)', maxWidth: 200 }}>
                            《{topCand.question.slice(0, 34)}…》
                          </div>
                        </div>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--color-faint)' }}>无相似已有 FAQ</span>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${dm.cls}`}>{dm.label}</span>
                      <div style={{ fontSize: 12, color: 'var(--color-sub)', marginTop: 5, lineHeight: 1.45 }}>
                        {j.decisionReason}
                      </div>
                    </td>
                    <td>
                      {j.targetFaqId ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setDetailId(j.targetFaqId);
                              setDetailTab('edit');
                            }}
                          >
                            查看文档
                          </button>
                          {j.targetPublicUrl && (
                            <a
                              className="btn btn-soft btn-sm"
                              href={j.targetPublicUrl}
                              target="_blank"
                              rel="noreferrer"
                              style={{ textDecoration: 'none' }}
                            >
                              <ExternalLink size={12} /> 公开页
                            </a>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--color-faint)', fontSize: 12 }}>—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {jobs.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', color: 'var(--color-faint)', padding: 28 }}>
                    暂无分析日志
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      {/* Modal 1: Direct Question -> FAQ */}
      {showQuestionModal && (
        <div className="modal-backdrop" onClick={() => setShowQuestionModal(false)}>
          <div className="modal-card" style={{ width: 'min(620px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3>输入用户关心的问题 · AI 判重并生成/完善 FAQ</h3>
              <button type="button" className="btn btn-sm" onClick={() => setShowQuestionModal(false)}>
                关闭
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="field-label">目标站点范围</label>
                <select className="select" value={directSiteId} onChange={(e) => setDirectSiteId(e.target.value)}>
                  <option value="global">全部站点通用</option>
                  {(sitesData?.items || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label">用户关心的问题 / 客户原话</label>
                <textarea
                  className="textarea"
                  rows={4}
                  value={directQuestion}
                  onChange={(e) => setDirectQuestion(e.target.value)}
                  placeholder="例如：遇到 HTTP 429 限流报错怎么办？默认每分钟限制多少次请求？或者粘贴一段用户咨询原话…"
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setShowQuestionModal(false)}>
                  关闭
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!directQuestion.trim() || directQuestionMutation.isPending}
                  onClick={() => directQuestionMutation.mutate()}
                >
                  <Sparkles size={14} /> {directQuestionMutation.isPending ? 'AI 分析中…' : 'AI 判重并处理'}
                </button>
              </div>

              {directResult && directResult.length > 0 && (
                <div
                  style={{
                    borderTop: '1px solid var(--color-line)',
                    paddingTop: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  {directResult.map((r) => {
                    const dm = DECISION_META[r.decision] || DECISION_META.skip;
                    return (
                      <div
                        key={r.jobId}
                        style={{
                          background: '#F4F8FF',
                          border: '1px solid var(--color-brand-line)',
                          borderRadius: 10,
                          padding: 12,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <span className={`badge ${dm.cls}`}>{dm.label}</span>
                          <span className="num" style={{ fontSize: 11.5, color: 'var(--color-sub)' }}>
                            置信度 {Math.round(r.confidence * 100)}%
                          </span>
                        </div>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{r.targetFaq?.question || r.extractedQuestion}</div>
                        <div style={{ fontSize: 12, color: 'var(--color-sub)' }}>{r.decisionReason}</div>
                        {r.targetFaq && (
                          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                setShowQuestionModal(false);
                                setDetailId(r.targetFaq!.id);
                                setDetailTab('edit');
                              }}
                            >
                              编辑 FAQ 文档
                            </button>
                            {r.targetFaq.publicUrl && (
                              <a
                                className="btn btn-primary btn-sm"
                                href={r.targetFaq.publicUrl}
                                target="_blank"
                                rel="noreferrer"
                                style={{ textDecoration: 'none' }}
                              >
                                <ExternalLink size={12} /> 打开生成的 FAQ 页面
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: FAQ Detail, Editor, Preview & Version History */}
      {detailId && activeDetail && (
        <div className="modal-backdrop" onClick={() => setDetailId(null)}>
          <div
            className="modal-card"
            style={{ width: 'min(860px, 96vw)', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h3>FAQ 文档管理 · v{activeDetail.version}</h3>
                  <span className={`badge ${(STATUS_META[activeDetail.status] || STATUS_META.draft).cls}`}>
                    {(STATUS_META[activeDetail.status] || STATUS_META.draft).label}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--color-faint)', marginTop: 2, fontFamily: 'monospace' }}>
                  Slug: /faq/p/{activeDetail.slug}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {activeDetail.publicUrl && (
                  <a
                    className="btn btn-soft btn-sm"
                    href={activeDetail.publicUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ textDecoration: 'none' }}
                  >
                    <ExternalLink size={13} /> 打开公开页
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    downloadWithAuth(
                      `/api/v1/faqs/${activeDetail.id}/export?format=html`,
                      `${activeDetail.slug}.html`,
                    ).catch((err: Error) => showToast(err.message))
                  }
                >
                  <Download size={13} /> 导出 HTML
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    downloadWithAuth(
                      `/api/v1/faqs/${activeDetail.id}/export?format=md`,
                      `${activeDetail.slug}.md`,
                    ).catch((err: Error) => showToast(err.message))
                  }
                >
                  <Download size={13} /> 导出 MD
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setDetailId(null)}>
                  关闭
                </button>
              </div>
            </div>

            <div style={{ padding: '10px 18px', borderBottom: '1px solid var(--color-line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="seg-tabs">
                <button
                  type="button"
                  className={`seg-tab ${detailTab === 'edit' ? 'on' : ''}`}
                  onClick={() => setDetailTab('edit')}
                >
                  编辑文档
                </button>
                <button
                  type="button"
                  className={`seg-tab ${detailTab === 'preview' ? 'on' : ''}`}
                  onClick={() => setDetailTab('preview')}
                >
                  HTML 渲染预览
                </button>
                <button
                  type="button"
                  className={`seg-tab ${detailTab === 'history' ? 'on' : ''}`}
                  onClick={() => setDetailTab('history')}
                >
                  版本演进 ({activeDetail.revisions.length}) & 来源对话 ({activeDetail.linkedConversations.length})
                </button>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  if (window.confirm(`确定要删除 FAQ「${activeDetail.question}」及其关联的知识库回写切片吗？`)) {
                    deleteMutation.mutate(activeDetail.id);
                  }
                }}
              >
                <Trash2 size={13} /> 删除 FAQ
              </button>
            </div>

            <div style={{ padding: 18, overflowY: 'auto', flex: 1 }}>
              {detailTab === 'edit' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <label className="field-label">标准问题标题</label>
                    <input className="input" value={editQuestion} onChange={(e) => setEditQuestion(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">直答摘要</label>
                    <textarea
                      className="textarea"
                      rows={2}
                      value={editSummary}
                      onChange={(e) => setEditSummary(e.target.value)}
                    />
                  </div>
                  <div className="grid-2">
                    <div>
                      <label className="field-label">分类</label>
                      <input className="input" value={editCategory} onChange={(e) => setEditCategory(e.target.value)} />
                    </div>
                    <div>
                      <label className="field-label">可见权限</label>
                      <select
                        className="select"
                        value={editAudience}
                        onChange={(e) => setEditAudience(e.target.value as 'public' | 'authenticated' | 'vip')}
                      >
                        <option value="public">公开访客（生成公开 FAQ 网页）</option>
                        <option value="authenticated">仅已认证内部客户（仅限知识库与后台）</option>
                        <option value="vip">VIP 专属</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="field-label">关联业务关键词（逗号分隔）</label>
                    <input className="input" value={editKeywords} onChange={(e) => setEditKeywords(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">FAQ 正文（Markdown）</label>
                    <textarea
                      className="textarea"
                      rows={10}
                      style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12 }}
                      value={editAnswerMd}
                      onChange={(e) => setEditAnswerMd(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label">本次修改备注（可选）</label>
                    <input
                      className="input"
                      value={editChangeNote}
                      onChange={(e) => setEditChangeNote(e.target.value)}
                      placeholder="例如：补充最新价格政策与操作步骤"
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    {activeDetail.status !== 'published' && (
                      <button
                        type="button"
                        className="btn btn-soft"
                        onClick={() => publishMutation.mutate(activeDetail.id)}
                      >
                        直接发布上线
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={saveEditMutation.isPending}
                      onClick={() => saveEditMutation.mutate()}
                    >
                      保存并更新页面
                    </button>
                  </div>
                </div>
              )}

              {detailTab === 'preview' && (
                <div style={{ border: '1px solid var(--color-line)', borderRadius: 12, padding: 20, background: '#fff' }}>
                  <h2 style={{ marginTop: 0 }}>{activeDetail.question}</h2>
                  {activeDetail.summary && (
                    <div
                      style={{
                        background: 'var(--color-brand-soft)',
                        borderLeft: '3px solid var(--color-brand)',
                        padding: '10px 14px',
                        borderRadius: '0 8px 8px 0',
                        marginBottom: 16,
                      }}
                    >
                      <strong>快速结论：</strong>
                      {activeDetail.summary}
                    </div>
                  )}
                  <div dangerouslySetInnerHTML={{ __html: activeDetail.answerHtml }} />
                </div>
              )}

              {detailTab === 'history' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div>
                    <div className="field-label">版本演进时间线</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {activeDetail.revisions.map((r) => (
                        <div
                          key={r.id}
                          style={{
                            border: '1px solid var(--color-line)',
                            borderRadius: 10,
                            padding: 12,
                            background: '#FAFBFD',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span className="badge badge-blue num">v{r.version}</span>
                              <span className="badge badge-gray">{r.action}</span>
                              <span className="badge badge-purple">{r.createdBy}</span>
                              <span style={{ fontSize: 11.5, color: 'var(--color-faint)' }}>
                                {new Date(r.createdAt).toLocaleString()}
                              </span>
                            </div>
                            {r.version !== activeDetail.version && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => rollbackMutation.mutate({ faqId: activeDetail.id, revId: r.id })}
                              >
                                <RotateCcw size={12} /> 回滚到此版本
                              </button>
                            )}
                          </div>
                          <div style={{ fontSize: 12.5, marginTop: 6, color: 'var(--color-ink)' }}>
                            {r.changeSummary}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {activeDetail.linkedConversations.length > 0 && (
                    <div>
                      <div className="field-label">关联的来源客户对话</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {activeDetail.linkedConversations.map((c) => (
                          <div
                            key={c.id}
                            style={{
                              border: '1px solid var(--color-line)',
                              borderRadius: 10,
                              padding: 10,
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 10,
                            }}
                          >
                            <div>
                              <strong style={{ fontSize: 12.5 }}>{c.visitorName}</strong>
                              <div style={{ fontSize: 12, color: 'var(--color-sub)' }}>{c.summary}</div>
                            </div>
                            <Link className="btn btn-sm" to={`/inbox?id=${c.id}`} style={{ textDecoration: 'none' }}>
                              查看对话
                            </Link>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Module Switch & Automation Policy */}
      {showSettingsModal && policyForm && (
        <div className="modal-backdrop" onClick={() => setShowSettingsModal(false)}>
          <div className="modal-card" style={{ width: 'min(640px, 96vw)' }} onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3>FAQ 模块开关与自动化策略</h3>
              <button type="button" className="btn btn-sm" onClick={() => setShowSettingsModal(false)}>
                关闭
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="seg-tabs" style={{ width: 'fit-content' }}>
                <button
                  type="button"
                  className={`seg-tab ${settingsTab === 'module' ? 'on' : ''}`}
                  onClick={() => setSettingsTab('module')}
                >
                  模块总控与前台策略
                </button>
                <button
                  type="button"
                  className={`seg-tab ${settingsTab === 'automation' ? 'on' : ''}`}
                  onClick={() => setSettingsTab('automation')}
                >
                  AI 自动沉淀策略
                </button>
              </div>

              {settingsTab === 'module' ? (
                <>
                  <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                    <span style={{ fontWeight: 600 }}>开启 FAQ 功能模块（平台总开关）</span>
                    <input
                      type="checkbox"
                      checked={policyForm.moduleEnabled}
                      onChange={(e) => setPolicyForm({ ...policyForm, moduleEnabled: e.target.checked })}
                    />
                  </label>

                  <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                    <span style={{ fontWeight: 600 }}>关闭模块时隐藏「FAQ 中心」页签</span>
                    <input
                      type="checkbox"
                      checked={policyForm.hideMenuWhenDisabled}
                      onChange={(e) => setPolicyForm({ ...policyForm, hideMenuWhenDisabled: e.target.checked })}
                    />
                  </label>

                  <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                    <span style={{ fontWeight: 600 }}>全局开放前台公开 FAQ 帮助页面</span>
                    <input
                      type="checkbox"
                      checked={policyForm.publicPortalEnabled}
                      onChange={(e) => setPolicyForm({ ...policyForm, publicPortalEnabled: e.target.checked })}
                    />
                  </label>

                  <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                    <span style={{ fontWeight: 600 }}>开放跨站聚合总入口（/faq）</span>
                    <input
                      type="checkbox"
                      checked={policyForm.globalHubEnabled}
                      onChange={(e) => setPolicyForm({ ...policyForm, globalHubEnabled: e.target.checked })}
                    />
                  </label>

                  <div style={{ padding: 12, borderRadius: 10, background: 'var(--color-wash)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ fontWeight: 600, fontSize: 12.5 }}>平台级关闭前台或聚合页时的兜底动作</div>
                    <div className="grid-2">
                      <div>
                        <label className="field-label">响应方式</label>
                        <select
                          className="select"
                          value={policyForm.disabledPortalAction}
                          onChange={(e) =>
                            setPolicyForm({
                              ...policyForm,
                              disabledPortalAction: e.target.value as DisabledPortalAction,
                            })
                          }
                        >
                          <option value="not_found">返回 404（禁止收录）</option>
                          <option value="redirect">跳转到指定域名 / URL</option>
                          <option value="maintenance">显示暂未开放提示页（HTTP 503）</option>
                        </select>
                      </div>
                      {policyForm.disabledPortalAction === 'redirect' && (
                        <div>
                          <label className="field-label">跳转状态码</label>
                          <select
                            className="select"
                            value={String(policyForm.disabledRedirectStatus)}
                            onChange={(e) =>
                              setPolicyForm({
                                ...policyForm,
                                disabledRedirectStatus: Number(e.target.value) === 301 ? 301 : 302,
                              })
                            }
                          >
                            <option value="302">302 临时跳转（推荐）</option>
                            <option value="301">301 永久跳转</option>
                          </select>
                        </div>
                      )}
                    </div>
                    {policyForm.disabledPortalAction === 'redirect' && (
                      <div>
                        <label className="field-label">跳转目标 URL *</label>
                        <input
                          className="input"
                          value={policyForm.disabledRedirectUrl}
                          onChange={(e) =>
                            setPolicyForm({ ...policyForm, disabledRedirectUrl: e.target.value })
                          }
                          placeholder="https://www.example.com/help"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid-2">
                    <div>
                      <label className="field-label">客户 CNAME 解析指向目标域名</label>
                      <input
                        className="input"
                        value={policyForm.cnameTarget}
                        onChange={(e) => setPolicyForm({ ...policyForm, cnameTarget: e.target.value })}
                        placeholder="faq-edge.yourcompany.com"
                      />
                    </div>
                    <div>
                      <label className="field-label">默认前台 UI 主题</label>
                      <select
                        className="select"
                        value={policyForm.defaultThemeKey}
                        onChange={(e) => setPolicyForm({ ...policyForm, defaultThemeKey: e.target.value })}
                      >
                        <option value="default">default · AIChat 经典帮助中心</option>
                        {(themesData?.items || [])
                          .filter((t) => t.themeKey !== 'default')
                          .map((t) => (
                            <option key={t.themeKey} value={t.themeKey}>
                              {t.themeKey} · {t.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                    <span style={{ fontWeight: 600 }}>会话标记“已解决”时自动触发分析</span>
                    <input
                      type="checkbox"
                      checked={policyForm.autoTriggerOnResolve}
                      onChange={(e) => setPolicyForm({ ...policyForm, autoTriggerOnResolve: e.target.checked })}
                    />
                  </label>

                  <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                    <span style={{ fontWeight: 600 }}>高置信度自动发布公开 FAQ 页面</span>
                    <input
                      type="checkbox"
                      checked={policyForm.autoPublishEnabled}
                      onChange={(e) => setPolicyForm({ ...policyForm, autoPublishEnabled: e.target.checked })}
                    />
                  </label>

                  <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                    <span style={{ fontWeight: 600 }}>已有 FAQ 增量完善强制人工审核</span>
                    <input
                      type="checkbox"
                      checked={policyForm.requireReviewForUpdates}
                      onChange={(e) => setPolicyForm({ ...policyForm, requireReviewForUpdates: e.target.checked })}
                    />
                  </label>

                  <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                    <span style={{ fontWeight: 600 }}>发布后自动回写同步到知识库</span>
                    <input
                      type="checkbox"
                      checked={policyForm.syncToKnowledgeBase}
                      onChange={(e) => setPolicyForm({ ...policyForm, syncToKnowledgeBase: e.target.checked })}
                    />
                  </label>

                  <div className="grid-2">
                    <div>
                      <label className="field-label">
                        自动发布置信度阈值 ({Math.round(policyForm.autoPublishConfidence * 100)}%)
                      </label>
                      <input
                        type="range"
                        min={0.55}
                        max={0.98}
                        step={0.01}
                        value={policyForm.autoPublishConfidence}
                        onChange={(e) =>
                          setPolicyForm({ ...policyForm, autoPublishConfidence: Number(e.target.value) })
                        }
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <label className="field-label">
                        已有 FAQ 判重相似度阈值 ({Math.round(policyForm.duplicateSimilarityThreshold * 100)}%)
                      </label>
                      <input
                        type="range"
                        min={0.4}
                        max={0.85}
                        step={0.02}
                        value={policyForm.duplicateSimilarityThreshold}
                        onChange={(e) =>
                          setPolicyForm({ ...policyForm, duplicateSimilarityThreshold: Number(e.target.value) })
                        }
                        style={{ width: '100%' }}
                      />
                    </div>
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setShowSettingsModal(false)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={savePolicyMutation.isPending}
                  onClick={() => savePolicyMutation.mutate()}
                >
                  保存设置
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Manual Create FAQ */}
      {showCreateModal && (
        <div className="modal-backdrop" onClick={() => setShowCreateModal(false)}>
          <div className="modal-card" style={{ width: 'min(680px, 96vw)' }} onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3>手动新建 FAQ 文档与独立页面</h3>
              <button type="button" className="btn btn-sm" onClick={() => setShowCreateModal(false)}>
                关闭
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="field-label">标准问题标题 *</label>
                <input
                  className="input"
                  value={newQuestion}
                  onChange={(e) => setNewQuestion(e.target.value)}
                  placeholder="例如：支持配置企业微信或飞书单点登录（SSO）吗？"
                />
              </div>
              <div className="grid-2">
                <div>
                  <label className="field-label">所属站点</label>
                  <select className="select" value={newSiteId} onChange={(e) => setNewSiteId(e.target.value)}>
                    <option value="global">全部站点通用</option>
                    {(sitesData?.items || []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">可见权限</label>
                  <select
                    className="select"
                    value={newAudience}
                    onChange={(e) => setNewAudience(e.target.value as 'public' | 'authenticated' | 'vip')}
                  >
                    <option value="public">公开访客（自动生成公开网页）</option>
                    <option value="authenticated">仅已认证客户（不对外公开）</option>
                    <option value="vip">VIP 专属</option>
                  </select>
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label className="field-label">分类</label>
                  <input className="input" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">关联核心关键词（逗号分隔）</label>
                  <input
                    className="input"
                    value={newKeywords}
                    onChange={(e) => setNewKeywords(e.target.value)}
                    placeholder="例如：私有化部署, SSO单点登录"
                  />
                </div>
              </div>
              <div>
                <label className="field-label">直答摘要（选填）</label>
                <input
                  className="input"
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="用于 SEO Meta Description 与 GEO 首段直答"
                />
              </div>
              <div>
                <label className="field-label">FAQ 正文（Markdown）*</label>
                <textarea
                  className="textarea"
                  rows={7}
                  value={newAnswerMd}
                  onChange={(e) => setNewAnswerMd(e.target.value)}
                  placeholder={`## 核心结论\n\n支持，可在管理后台配置...\n\n## 配置步骤\n\n1. ...`}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setShowCreateModal(false)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!newQuestion.trim() || !newAnswerMd.trim() || createFaqMutation.isPending}
                  onClick={() => createFaqMutation.mutate()}
                >
                  创建并发布上线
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

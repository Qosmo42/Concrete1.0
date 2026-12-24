import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Upload,
  Sparkles,
  Trash2,
  Pencil,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import {
  apiFetch,
  BusinessKeywordItem,
  FaqGenerateTopicOutput,
  KeywordsListResponse,
  ScopeMode,
} from '../lib/api';
import { useSiteContext } from '../context/SiteContext';

const PRIORITY_META: Record<string, { label: string; cls: string }> = {
  high: { label: '高优核心词', cls: 'badge-red' },
  medium: { label: '标准业务词', cls: 'badge-blue' },
  low: { label: '长尾扩展词', cls: 'badge-gray' },
};

const DEFAULT_CATEGORIES = ['产品能力', '价格方案', '技术接入', '售后政策', '转化核心词'];

export function KeywordsPage() {
  const queryClient = useQueryClient();
  const { sites, selectedSiteId: globalSiteId } = useSiteContext();
  const [siteFilter, setSiteFilter] = useState(globalSiteId);
  const [scopeMode, setScopeMode] = useState<ScopeMode>('effective');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [coverageFilter, setCoverageFilter] = useState('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    setSiteFilter(globalSiteId);
  }, [globalSiteId]);

  // Create / Edit modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [kwText, setKwText] = useState('');
  const [kwSiteId, setKwSiteId] = useState('global');
  const [kwCategory, setKwCategory] = useState('产品能力');
  const [kwPriority, setKwPriority] = useState<'high' | 'medium' | 'low'>('high');
  const [kwSynonyms, setKwSynonyms] = useState('');
  const [kwHint, setKwHint] = useState('');

  // Batch import modal
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchSiteId, setBatchSiteId] = useState('global');
  const [batchCategory, setBatchCategory] = useState('产品能力');
  const [batchPriority, setBatchPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [batchRaw, setBatchRaw] = useState('');

  const [generatingKwId, setGeneratingKwId] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const sitesData = { items: sites };

  const { data: kwData } = useQuery({
    queryKey: [
      'business-keywords',
      siteFilter,
      scopeMode,
      categoryFilter,
      priorityFilter,
      coverageFilter,
      search,
    ],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (siteFilter !== 'all') {
        qs.set('siteId', siteFilter);
        qs.set('scopeMode', scopeMode);
      }
      if (categoryFilter !== 'all') qs.set('category', categoryFilter);
      if (priorityFilter !== 'all') qs.set('priority', priorityFilter);
      if (coverageFilter !== 'all') qs.set('coverage', coverageFilter);
      if (search.trim()) qs.set('q', search.trim());
      return apiFetch<KeywordsListResponse>(`/api/v1/keywords?${qs.toString()}`);
    },
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['business-keywords'] });
    queryClient.invalidateQueries({ queryKey: ['faqs-list'] });
    queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
    queryClient.invalidateQueries({ queryKey: ['sites'] });
  };

  const effectiveSiteId = siteFilter !== 'all' ? siteFilter : globalSiteId;

  const openCreateModal = () => {
    setEditingId(null);
    setKwText('');
    setKwSiteId(effectiveSiteId === 'all' ? 'global' : effectiveSiteId);
    setKwCategory('产品能力');
    setKwPriority('high');
    setKwSynonyms('');
    setKwHint('');
    setShowModal(true);
  };

  const openEditModal = (item: BusinessKeywordItem) => {
    setEditingId(item.id);
    setKwText(item.keyword);
    setKwSiteId(item.siteId || 'global');
    setKwCategory(item.category);
    setKwPriority(item.priority);
    setKwSynonyms(item.synonyms.join(', '));
    setKwHint(item.intentHint);
    setShowModal(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        siteId: kwSiteId === 'global' ? null : kwSiteId,
        keyword: kwText.trim(),
        category: kwCategory.trim() || '产品能力',
        priority: kwPriority,
        synonyms: kwSynonyms
          .split(/[,，、;；]/)
          .map((s) => s.trim())
          .filter(Boolean),
        intentHint: kwHint.trim(),
      };
      if (editingId) {
        return apiFetch(`/api/v1/keywords/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/api/v1/keywords', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      setShowModal(false);
      invalidateAll();
      showToast(editingId ? '业务关键词已更新' : '新业务关键词已入库');
    },
    onError: (err: Error) => {
      showToast(`保存失败：${err.message}`);
    },
  });

  const batchMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ created: number; skipped: number }>('/api/v1/keywords/batch', {
        method: 'POST',
        body: JSON.stringify({
          siteId: batchSiteId === 'global' ? null : batchSiteId,
          category: batchCategory,
          priority: batchPriority,
          rawLines: batchRaw,
        }),
      }),
    onSuccess: (res) => {
      setShowBatchModal(false);
      setBatchRaw('');
      invalidateAll();
      showToast(`批量导入完成：新增 ${res.created} 个，跳过重复 ${res.skipped} 个`);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/keywords/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidateAll();
      showToast('关键词已删除');
    },
  });

  const toggleEnabledMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      apiFetch(`/api/v1/keywords/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    onSuccess: (_res, vars) => {
      invalidateAll();
      showToast(vars.enabled ? '关键词已重新启用' : '关键词已暂停参与 AI 匹配');
    },
  });

  const generateFromGapMutation = useMutation({
    mutationFn: (id: string) => {
      setGeneratingKwId(id);
      return apiFetch<{ keyword: string; results: FaqGenerateTopicOutput[] }>(
        `/api/v1/faqs/generate/from-keyword/${id}`,
        { method: 'POST', body: '{}' },
      );
    },
    onSuccess: (res) => {
      setGeneratingKwId(null);
      invalidateAll();
      const first = res.results?.[0];
      if (!first) {
        showToast('分析完成，未产生变更');
        return;
      }
      const actionLabel =
        first.decision === 'create'
          ? '已自动新增 FAQ 页面'
          : first.decision === 'update'
            ? '已基于知识库完善已有 FAQ'
            : '已有 FAQ 已完整覆盖该词';
      showToast(`「${res.keyword}」${actionLabel}`);
    },
    onError: (err: Error) => {
      setGeneratingKwId(null);
      showToast(`生成失败：${err.message}`);
    },
  });

  const summary = kwData?.summary;
  const items = kwData?.items || [];
  const allCategories = Array.from(new Set([...DEFAULT_CATEGORIES, ...(kwData?.categories || [])]));

  return (
    <Layout
      toolbarActions={
        <>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setBatchSiteId(effectiveSiteId === 'all' ? 'global' : effectiveSiteId);
              setShowBatchModal(true);
            }}
          >
            <Upload size={14} /> 批量导入
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={15} /> 新增核心关键词
          </button>
        </>
      }
    >
      {/* KPI Metrics */}
      <div className="metrics-grid">
        <div className="metric-card">
          <div className="metric-top">
            <span>核心业务词总数</span>
            <span className="badge badge-blue">词库生效中</span>
          </div>
          <div className="metric-val num">{summary?.total ?? 0}</div>
        </div>
        <div className="metric-card">
          <div className="metric-top">
            <span>高优先级核心词</span>
            <span className="badge badge-red">重点覆盖</span>
          </div>
          <div className="metric-val num">{summary?.highPriority ?? 0}</div>
        </div>
        <div className="metric-card">
          <div className="metric-top">
            <span>FAQ 页面覆盖率</span>
            <span className="badge badge-green num">{summary?.coverageRate ?? 0}%</span>
          </div>
          <div className="metric-val num">
            {summary?.covered ?? 0} / {summary?.total ?? 0}
          </div>
          <div className="prog">
            <i
              style={{
                width: `${summary?.coverageRate ?? 0}%`,
                background: 'var(--status-green)',
              }}
            />
          </div>
        </div>
        <div className="metric-card">
          <div className="metric-top">
            <span>待建 FAQ 词缺口</span>
            <span className="badge badge-amber">可一键生成</span>
          </div>
          <div className="metric-val num">{summary?.uncovered ?? 0}</div>
        </div>
      </div>

      {/* Filters & Table */}
      <section className="panel">
        <div className="panel-head" style={{ flexWrap: 'wrap' }}>
          <h2>业务关键词台账 ({items.length})</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              className="input"
              style={{ width: 210, height: 32 }}
              placeholder="搜索关键词、同义词或口径…"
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
              <option value="global">全局通用词</option>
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
              style={{ width: 132, height: 32 }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">全部分类</option>
              {allCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              className="select"
              style={{ width: 136, height: 32 }}
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
            >
              <option value="all">全部优先级</option>
              <option value="high">高优核心词</option>
              <option value="medium">标准业务词</option>
              <option value="low">长尾扩展词</option>
            </select>
            <div className="seg-tabs">
              {[
                ['all', '全部'],
                ['gap', '缺口词'],
                ['covered', '已覆盖'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`seg-tab ${coverageFilter === key ? 'on' : ''}`}
                  onClick={() => setCoverageFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <table className="data-table data-table-compact">
          <thead>
            <tr>
              <th style={{ width: '24%' }}>核心关键词与同义词</th>
              <th>分类 / 站点</th>
              <th>优先级</th>
              <th style={{ width: '24%' }}>业务口径提示</th>
              <th>FAQ 覆盖状态</th>
              <th>命中</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const pMeta = PRIORITY_META[item.priority] || PRIORITY_META.medium;
              const isGenerating = generatingKwId === item.id;
              return (
                <tr key={item.id} style={item.enabled ? undefined : { opacity: 0.55 }}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontWeight: 700, fontSize: 13 }}>{item.keyword}</span>
                      {!item.enabled && <span className="badge badge-gray">已暂停</span>}
                    </div>
                    {item.synonyms.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 }}>
                        {item.synonyms.map((syn) => (
                          <span key={syn} className="badge badge-gray" style={{ fontWeight: 500 }}>
                            {syn}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span className="badge badge-purple" style={{ width: 'fit-content' }}>
                        {item.category}
                      </span>
                      <span className="badge badge-blue" style={{ width: 'fit-content' }}>
                        {item.siteName}
                      </span>
                    </div>
                  </td>
                  <td>
                    <span className={`badge ${pMeta.cls}`}>{pMeta.label}</span>
                  </td>
                  <td>
                    <div style={{ fontSize: 12, color: 'var(--color-sub)', lineHeight: 1.5 }}>
                      {item.intentHint || <span style={{ color: 'var(--color-faint)' }}>未填写参考口径</span>}
                    </div>
                  </td>
                  <td>
                    {item.coveredFaqCount > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span className="badge badge-green" style={{ width: 'fit-content' }}>
                          <CheckCircle2 size={12} /> 已覆盖 {item.coveredFaqCount} 篇
                        </span>
                        {item.linkedFaqs.slice(0, 2).map((f) => (
                          <a
                            key={f.id}
                            href={f.status === 'published' ? `/faq/p/${f.slug}` : '/faqs'}
                            target={f.status === 'published' ? '_blank' : undefined}
                            rel="noreferrer"
                            style={{
                              fontSize: 11.5,
                              color: 'var(--color-brand)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3,
                              textDecoration: 'none',
                            }}
                          >
                            <span
                              style={{
                                maxWidth: 160,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {f.question}
                            </span>
                            {f.status === 'published' && <ExternalLink size={11} />}
                          </a>
                        ))}
                      </div>
                    ) : (
                      <span className="badge badge-amber">
                        <AlertCircle size={12} /> 暂无 FAQ 覆盖
                      </span>
                    )}
                  </td>
                  <td className="num" style={{ fontWeight: 600 }}>
                    {item.hitCount}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'nowrap', alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        disabled={isGenerating}
                        onClick={() => generateFromGapMutation.mutate(item.id)}
                        title="结合知识库与该关键词自动判重并新增或完善 FAQ"
                      >
                        <Sparkles size={13} /> {isGenerating ? '生成中…' : item.coveredFaqCount > 0 ? 'AI 完善' : 'AI 建 FAQ'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title={item.enabled ? '暂停此词参与 AI 匹配' : '重新启用此词'}
                        onClick={() => toggleEnabledMutation.mutate({ id: item.id, enabled: !item.enabled })}
                      >
                        {item.enabled ? '暂停' : '启用'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="编辑"
                        onClick={() => openEditModal(item)}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        title="删除"
                        onClick={() => {
                          if (window.confirm(`确定要删除核心关键词「${item.keyword}」吗？`)) {
                            deleteMutation.mutate(item.id);
                          }
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {items.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', color: 'var(--color-faint)', padding: 28 }}>
                  暂无匹配的业务关键词
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="modal-backdrop" onClick={() => setShowModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3>{editingId ? '编辑业务核心关键词' : '新增业务核心关键词'}</h3>
              <button type="button" className="btn btn-sm" onClick={() => setShowModal(false)}>
                关闭
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="field-label">核心关键词 *</label>
                <input
                  className="input"
                  value={kwText}
                  onChange={(e) => setKwText(e.target.value)}
                  placeholder="例如：私有化部署、HMAC-SHA256 身份验签、七天无理由退款"
                />
              </div>
              <div className="grid-2">
                <div>
                  <label className="field-label">归属站点</label>
                  <select className="select" value={kwSiteId} onChange={(e) => setKwSiteId(e.target.value)}>
                    <option value="global">全部站点通用</option>
                    {(sitesData?.items || []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">优先级</label>
                  <select
                    className="select"
                    value={kwPriority}
                    onChange={(e) => setKwPriority(e.target.value as 'high' | 'medium' | 'low')}
                  >
                    <option value="high">高优核心词</option>
                    <option value="medium">标准业务词</option>
                    <option value="low">长尾扩展词</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="field-label">业务分类</label>
                <select className="select" value={kwCategory} onChange={(e) => setKwCategory(e.target.value)}>
                  {allCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label">同义词 / 口语变体（用逗号分隔）</label>
                <input
                  className="input"
                  value={kwSynonyms}
                  onChange={(e) => setKwSynonyms(e.target.value)}
                  placeholder="例如：本地部署, 内网部署, 独立部署, Kubernetes交付"
                />
              </div>
              <div>
                <label className="field-label">业务口径提示</label>
                <textarea
                  className="textarea"
                  rows={3}
                  value={kwHint}
                  onChange={(e) => setKwHint(e.target.value)}
                  placeholder="描述该词在对外 FAQ 中的核心卖点、政策边界或标准回答要点…"
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setShowModal(false)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!kwText.trim() || saveMutation.isPending}
                  onClick={() => saveMutation.mutate()}
                >
                  {editingId ? '保存修改' : '确认添加'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Batch Import Modal */}
      {showBatchModal && (
        <div className="modal-backdrop" onClick={() => setShowBatchModal(false)}>
          <div className="modal-card" style={{ width: 'min(600px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3>批量导入业务核心关键词</h3>
              <button type="button" className="btn btn-sm" onClick={() => setShowBatchModal(false)}>
                关闭
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="grid-2">
                <div>
                  <label className="field-label">生效站点</label>
                  <select className="select" value={batchSiteId} onChange={(e) => setBatchSiteId(e.target.value)}>
                    <option value="global">全部站点通用</option>
                    {(sitesData?.items || []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">默认分类与优先级</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select className="select" value={batchCategory} onChange={(e) => setBatchCategory(e.target.value)}>
                      {allCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      className="select"
                      value={batchPriority}
                      onChange={(e) => setBatchPriority(e.target.value as 'high' | 'medium' | 'low')}
                    >
                      <option value="high">高优</option>
                      <option value="medium">标准</option>
                      <option value="low">长尾</option>
                    </select>
                  </div>
                </div>
              </div>
              <div>
                <label className="field-label">
                  每行一个关键词，支持格式：<code>关键词 | 同义词1,同义词2 | 回答口径提示</code>
                </label>
                <textarea
                  className="textarea"
                  rows={7}
                  value={batchRaw}
                  onChange={(e) => setBatchRaw(e.target.value)}
                  placeholder={`SSO 单点登录 | SAML, OIDC, 企业微信登录 | 企业版支持 SAML 2.0 与 OIDC 单点登录\n数据加密与合规 | SOC2, 等保三级, 传输加密 | 全链路 TLS 1.3 + AES-256 静态加密`}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setShowBatchModal(false)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!batchRaw.trim() || batchMutation.isPending}
                  onClick={() => batchMutation.mutate()}
                >
                  开始导入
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

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles, Play, AlertTriangle } from 'lucide-react';
import { Layout } from '../components/Layout';
import { apiFetch, AsyncJobItem, KnowledgeGapItem, QaReportResponse } from '../lib/api';
import { useSiteContext } from '../context/SiteContext';

export function AnalyticsPage() {
  const queryClient = useQueryClient();
  const { selectedSiteId, selectedSite } = useSiteContext();
  const [toast, setToast] = useState('');
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const siteQs = selectedSiteId !== 'all' ? `?siteId=${encodeURIComponent(selectedSiteId)}` : '';

  const { data: qaData } = useQuery({
    queryKey: ['analytics-qa', selectedSiteId],
    queryFn: () => apiFetch<QaReportResponse>(`/api/v1/analytics/qa${siteQs}`),
  });

  const { data: gapsData } = useQuery({
    queryKey: ['analytics-gaps', selectedSiteId],
    queryFn: () => apiFetch<{ items: KnowledgeGapItem[] }>(`/api/v1/analytics/gaps${siteQs}`),
  });

  const { data: jobData } = useQuery({
    queryKey: ['job-watch', activeJobId],
    queryFn: () => apiFetch<{ item: AsyncJobItem }>(`/api/v1/jobs/${activeJobId}`),
    enabled: Boolean(activeJobId),
    refetchInterval: (q) => {
      const st = q.state.data?.item?.status;
      if (st === 'succeeded' || st === 'failed') {
        queryClient.invalidateQueries({ queryKey: ['analytics-qa'] });
        queryClient.invalidateQueries({ queryKey: ['analytics-gaps'] });
        return false;
      }
      return 1200;
    },
  });

  const batchMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ job: AsyncJobItem }>('/api/v1/analytics/run-batch', {
        method: 'POST',
        body: JSON.stringify({
          limit: 20,
          ...(selectedSiteId !== 'all' ? { siteId: selectedSiteId } : {}),
        }),
      }),
    onSuccess: (res) => {
      setActiveJobId(res.job.id);
      showToast(
        selectedSite
          ? `已启动「${selectedSite.shortName}」批量 AI 质检与缺口挖掘任务`
          : '已启动批量 AI 质检与缺口挖掘任务',
      );
    },
  });

  const mineGapMutation = useMutation({
    mutationFn: (gap: KnowledgeGapItem) =>
      apiFetch<{ job: AsyncJobItem }>('/api/v1/faq/mine-from-conversations', {
        method: 'POST',
        body: JSON.stringify({
          conversationIds: gap.conversationIds,
          maxItems: 5,
          ...(selectedSiteId !== 'all'
            ? { siteId: selectedSiteId }
            : gap.siteIds?.length === 1
              ? { siteId: gap.siteIds[0] }
              : {}),
        }),
      }),
    onSuccess: (res) => {
      setActiveJobId(res.job.id);
      showToast('已根据该知识缺口触发 AI 生成 FAQ 草稿（已自动绑定所属站点，请在「知识中心 → 问答候选挖掘」查看）');
    },
  });

  const s = qaData?.summary;

  return (
    <Layout
      toolbarActions={
        <button
          type="button"
          className="btn btn-primary"
          disabled={batchMutation.isPending}
          onClick={() => batchMutation.mutate()}
        >
          <Play size={14} /> 批量执行 AI 自动分析
        </button>
      }
    >
      {jobData?.item && (
        <div
          className="panel"
          style={{ padding: '10px 16px', marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <span>
            后台任务 <code>{jobData.item.type}</code> · 状态：<strong>{jobData.item.status}</strong>（{jobData.item.progressPct}%）
          </span>
          {jobData.item.status === 'succeeded' && (
            <button type="button" className="btn btn-sm" onClick={() => setActiveJobId(null)}>知道了</button>
          )}
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>已质检会话数</span>
            <span className="badge badge-blue num">解决率 {s?.resolutionRatePct ?? 0}%</span>
          </div>
          <div className="kpi-value num">{s?.totalEvaluations ?? 0}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">平均回答准确度</div>
          <div className="kpi-value num">{s?.avgAccuracy ?? 0}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">服务语气 / 合规分</div>
          <div className="kpi-value num">
            {s?.avgTone ?? 0} / {s?.avgCompliance ?? 0}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">识别知识缺口</div>
          <div className="kpi-value num">{s?.gapCount ?? 0}</div>
        </div>
      </div>

      <div className="grid-2" style={{ marginTop: 16 }}>
        <section className="panel">
          <div className="panel-head">
            <h2><AlertTriangle size={15} style={{ verticalAlign: -2, marginRight: 6 }} />知识缺口榜单</h2>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>缺口主题与建议问法</th>
                <th>频次</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {(gapsData?.items || []).map((g) => (
                <tr key={g.topic}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{g.topic}</div>
                    {g.suggestedQuestion && (
                      <div style={{ fontSize: 11.5, color: 'var(--color-sub)' }}>
                        建议 FAQ：{g.suggestedQuestion}
                      </div>
                    )}
                    {g.siteNames && g.siteNames.length > 0 && (
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                        {g.siteNames.map((sn) => (
                          <span key={sn} className="badge badge-blue">
                            {sn}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="num">
                    <span className="badge badge-amber">{g.occurrences} 次</span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm btn-soft"
                      disabled={mineGapMutation.isPending}
                      onClick={() => mineGapMutation.mutate(g)}
                    >
                      <Sparkles size={13} /> 生成 FAQ 草稿
                    </button>
                  </td>
                </tr>
              ))}
              {(!gapsData || gapsData.items.length === 0) && (
                <tr>
                  <td colSpan={3} style={{ textAlign: 'center', padding: 24, color: 'var(--color-faint)' }}>
                    暂无知识缺口记录，点击右上角「批量执行 AI 自动分析」开始挖掘
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>访客意图分布</h2>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(qaData?.intents || []).map((it) => {
              const total = Math.max(1, s?.totalEvaluations || 1);
              const pct = Math.round((it.count / total) * 100);
              return (
                <div key={it.intent} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                    <strong>{it.intent}</strong>
                    <span className="num">{it.count} 次 ({pct}%)</span>
                  </div>
                  <div style={{ height: 8, background: 'var(--color-wash)', borderRadius: 99, overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: 'var(--color-brand)', borderRadius: 99 }} />
                  </div>
                </div>
              );
            })}
            {(!qaData || qaData.intents.length === 0) && (
              <div style={{ color: 'var(--color-faint)', textAlign: 'center', padding: 24 }}>暂无意图统计</div>
            )}
          </div>
        </section>
      </div>

      <section className="panel" style={{ marginTop: 16 }}>
        <div className="panel-head">
          <h2>最新会话 AI 自动质检明细</h2>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>站点 / 访客</th>
              <th>意图与摘要</th>
              <th>准确 / 语气 / 合规</th>
              <th>知识缺口</th>
              <th>分析引擎</th>
            </tr>
          </thead>
          <tbody>
            {(qaData?.items || []).map((item) => (
              <tr key={item.id}>
                <td>
                  <div style={{ fontWeight: 600 }}>{item.siteName}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--color-faint)' }}>{item.visitorName}</div>
                </td>
                <td>
                  <span className="badge badge-blue" style={{ marginBottom: 4 }}>{item.intentCategory}</span>
                  <div style={{ fontSize: 12 }}>{item.summary || item.reasoning || '—'}</div>
                </td>
                <td className="num">
                  <strong>{item.accuracyScore}</strong> / {item.toneScore} / {item.complianceScore ?? '-'}
                </td>
                <td>
                  {item.knowledgeGapTopic ? (
                    <span className="badge badge-amber">{item.knowledgeGapTopic}</span>
                  ) : (
                    <span className="badge badge-green">无缺口</span>
                  )}
                </td>
                <td><code style={{ fontSize: 11 }}>{item.analysisMode}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {toast && <div className="toast">{toast}</div>}
    </Layout>
  );
}

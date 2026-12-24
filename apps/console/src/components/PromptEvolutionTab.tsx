import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  apiFetch,
  EvolutionSummaryResponse,
  LeadConversationInsight,
  PromptOptimizationProposal,
  ProposalAbTestResponse,
  SiteItem,
} from '../lib/api';

interface PromptEvolutionTabProps {
  sites: SiteItem[];
  selectedSiteId: string;
  onNotify: (msg: string) => void;
  onPromptMutated: () => void;
}

const REJECT_PRESETS = ['不符合品牌调性', '引导节奏偏激进', '偶发个案无需迭代', '已有同类规则覆盖'];

const SITE_TIMING_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'first_turn', label: '首轮回复即顺势引导留电 (first_turn)' },
  { value: 'intent_or_turn2', label: '命中高意向词或第 2 轮起引导 (intent_or_turn2)' },
  { value: 'after_answer', label: '充分解答后温和引导 (after_answer)' },
];

const PROMPT_TIMING_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'inherit', label: '跟随站点默认配置 (inherit)' },
  ...SITE_TIMING_OPTIONS,
];

export function PromptEvolutionTab({
  sites,
  selectedSiteId,
  onNotify,
  onPromptMutated,
}: PromptEvolutionTabProps) {
  const queryClient = useQueryClient();
  const [viewMode, setViewMode] = useState<'pending' | 'applied' | 'insights' | 'archived'>('pending');
  const [targetGenSiteId, setTargetGenSiteId] = useState<string>(
    selectedSiteId !== 'all' ? selectedSiteId : sites[0]?.id || '',
  );
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [forkChecks, setForkChecks] = useState<Record<string, boolean>>({});
  const [expandedEvidence, setExpandedEvidence] = useState<Record<string, boolean>>({});
  const [abInputs, setAbInputs] = useState<Record<string, string>>({});
  const [abResults, setAbResults] = useState<Record<string, ProposalAbTestResponse>>({});
  const [abLoadingId, setAbLoadingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('不符合品牌调性');

  useEffect(() => {
    if (selectedSiteId !== 'all') {
      setTargetGenSiteId(selectedSiteId);
    } else if ((!targetGenSiteId || !sites.some((s) => s.id === targetGenSiteId)) && sites[0]?.id) {
      setTargetGenSiteId(sites[0].id);
    }
  }, [selectedSiteId, sites, targetGenSiteId]);

  const siteQueryParam = selectedSiteId !== 'all' ? `&siteId=${encodeURIComponent(selectedSiteId)}` : '';

  const { data: summaryData } = useQuery({
    queryKey: ['evolution-summary', selectedSiteId],
    queryFn: () =>
      apiFetch<EvolutionSummaryResponse>(
        `/api/v1/evolution/summary${
          selectedSiteId !== 'all' ? `?siteId=${encodeURIComponent(selectedSiteId)}` : ''
        }`,
      ),
  });

  const statusParam =
    viewMode === 'pending'
      ? 'pending'
      : viewMode === 'applied'
        ? 'applied'
        : viewMode === 'archived'
          ? 'archived'
          : 'all';

  const { data: proposalsData, isLoading: proposalsLoading } = useQuery({
    queryKey: ['evolution-proposals', selectedSiteId, statusParam],
    queryFn: () =>
      apiFetch<{
        items: PromptOptimizationProposal[];
        counts: { pending: number; applied: number; rejected: number; rolledBack: number };
      }>(`/api/v1/evolution/proposals?status=${statusParam}${siteQueryParam}`),
    enabled: viewMode !== 'insights',
  });

  const { data: insightsData, isLoading: insightsLoading } = useQuery({
    queryKey: ['evolution-insights', selectedSiteId],
    queryFn: () =>
      apiFetch<{
        items: LeadConversationInsight[];
        summary: {
          total: number;
          humanCloserWin: number;
          agentPersuaded: number;
          spontaneousHighIntent: number;
          unusedTeachingCount: number;
        };
      }>(
        `/api/v1/evolution/insights?limit=40${siteQueryParam}`,
      ),
    enabled: viewMode === 'insights',
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['evolution-summary'] });
    queryClient.invalidateQueries({ queryKey: ['evolution-proposals'] });
    queryClient.invalidateQueries({ queryKey: ['evolution-insights'] });
    queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    queryClient.invalidateQueries({ queryKey: ['faqs-list'] });
    queryClient.invalidateQueries({ queryKey: ['faqs-pending-reviews'] });
    queryClient.invalidateQueries({ queryKey: ['faqs-jobs'] });
    queryClient.invalidateQueries({ queryKey: ['agent-prompts-selector'] });
  };

  const sweepMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        processedConversations: number;
        faqCreatedOrUpdated: number;
        insightsExtracted: number;
        proposalsGenerated: number;
      }>('/api/v1/evolution/sweep', {
        method: 'POST',
        body: JSON.stringify({
          siteId: selectedSiteId !== 'all' ? selectedSiteId : undefined,
          limit: 15,
          autoPropose: true,
          includeActiveConverted: true,
        }),
      }),
    onSuccess: (res) => {
      refreshAll();
      onNotify(
        `巡检完成：扫描 ${res.processedConversations} 通会话，沉淀 FAQ ${res.faqCreatedOrUpdated} 条，提炼留资洞察 ${res.insightsExtracted} 条，生成话术建议 ${res.proposalsGenerated} 条`,
      );
    },
    onError: (err: Error) => onNotify(`巡检失败：${err.message}`),
  });

  const generateMutation = useMutation({
    mutationFn: (siteIdToRun: string) =>
      apiFetch<{ created: PromptOptimizationProposal[]; message: string }>(
        '/api/v1/evolution/proposals/generate',
        {
          method: 'POST',
          body: JSON.stringify({ siteId: siteIdToRun, maxProposals: 2 }),
        },
      ),
    onSuccess: (res) => {
      refreshAll();
      setViewMode('pending');
      onNotify(res.message || `已生成 ${res.created.length} 条话术建议`);
    },
    onError: (err: Error) => onNotify(`生成失败：${err.message}`),
  });

  const applyMutation = useMutation({
    mutationFn: (p: PromptOptimizationProposal) => {
      const editedValue = draftEdits[p.id] !== undefined ? draftEdits[p.id] : p.suggestedValue;
      const forkSiteExclusive =
        forkChecks[p.id] !== undefined ? forkChecks[p.id] : p.promptSharedAcrossSites;
      return apiFetch<{ item: PromptOptimizationProposal }>(
        `/api/v1/evolution/proposals/${p.id}/apply`,
        {
          method: 'POST',
          body: JSON.stringify({
            editedValue,
            forkSiteExclusive: p.targetScope === 'agent_prompt' ? Boolean(forkSiteExclusive) : false,
          }),
        },
      );
    },
    onSuccess: (res) => {
      refreshAll();
      onPromptMutated();
      onNotify(`已采纳并上线：「${res.item.title}」（支持随时一键撤回）`);
    },
    onError: (err: Error) => onNotify(`采纳失败：${err.message}`),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiFetch(`/api/v1/evolution/proposals/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    onSuccess: () => {
      setRejectingId(null);
      refreshAll();
      onNotify('已驳回该建议，后续聚合将自动规避同类提案');
    },
    onError: (err: Error) => onNotify(`驳回失败：${err.message}`),
  });

  const rollbackMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/evolution/proposals/${id}/rollback`, {
        method: 'POST',
      }),
    onSuccess: () => {
      refreshAll();
      onPromptMutated();
      onNotify('已撤回该次话术改动并恢复至采纳前版本');
    },
    onError: (err: Error) => onNotify(`撤回失败：${err.message}`),
  });

  const runAbTest = async (p: PromptOptimizationProposal) => {
    setAbLoadingId(p.id);
    try {
      const msg = (abInputs[p.id] ?? p.replayTestMessage).trim();
      const editedValue = draftEdits[p.id] !== undefined ? draftEdits[p.id] : p.suggestedValue;
      const out = await apiFetch<ProposalAbTestResponse>(
        `/api/v1/evolution/proposals/${p.id}/ab-test`,
        {
          method: 'POST',
          body: JSON.stringify({
            message: msg || undefined,
            editedValue,
          }),
        },
      );
      setAbResults((prev) => ({ ...prev, [p.id]: out }));
    } catch (err) {
      onNotify(`沙盒回测失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setAbLoadingId(null);
    }
  };

  const counts = proposalsData?.counts || summaryData?.proposals || {
    pending: 0,
    applied: 0,
    rejected: 0,
    rolledBack: 0,
  };
  const queueInfo = summaryData?.queue;
  const insightStats = summaryData?.insights;

  const rawItems = proposalsData?.items || [];
  const displayedProposals =
    viewMode === 'archived'
      ? rawItems.filter((i) => i.status === 'rejected' || i.status === 'rolled_back')
      : rawItems;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Watchtower Control Strip */}
      <div
        style={{
          padding: '12px 14px',
          borderRadius: 12,
          background: 'var(--color-wash)',
          border: '1px solid var(--color-line)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 13 }}>留资对话制胜分析 & 话术进化工作台</strong>
            <span className="badge badge-blue num">
              已提炼留资洞察 {insightStats?.total ?? 0} 通
            </span>
            {(insightStats?.humanCloserWin ?? 0) > 0 && (
              <span className="badge badge-green num">
                含真人接管成交 {insightStats!.humanCloserWin} 通
              </span>
            )}
            {((queueInfo?.pendingConvertedConversations ?? 0) +
              (queueInfo?.pendingSettledConversations ?? 0)) >
              0 && (
              <span className="badge badge-amber num">
                待巡检会话{' '}
                {(queueInfo?.pendingConvertedConversations ?? 0) +
                  (queueInfo?.pendingSettledConversations ?? 0)}{' '}
                通
              </span>
            )}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--color-sub)' }}>
            后台每 5 分钟自动巡检完结与留资会话（脱敏提炼 FAQ + 正反样本对比），所有话术建议均需管理员确认后才生效。
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={sweepMutation.isPending}
            onClick={() => sweepMutation.mutate()}
          >
            <RefreshCw size={13} />{' '}
            {sweepMutation.isPending ? '巡检提炼中…' : '立即巡检未沉淀会话'}
          </button>

          {selectedSiteId === 'all' && sites.length > 0 && (
            <select
              className="select"
              style={{ height: 32, width: 148, fontSize: 12 }}
              value={targetGenSiteId}
              onChange={(e) => setTargetGenSiteId(e.target.value)}
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={
              generateMutation.isPending ||
              !(selectedSiteId !== 'all' ? selectedSiteId : targetGenSiteId)
            }
            onClick={() => {
              const sid = selectedSiteId !== 'all' ? selectedSiteId : targetGenSiteId;
              if (sid) generateMutation.mutate(sid);
            }}
          >
            <Sparkles size={13} />{' '}
            {generateMutation.isPending ? '对比分析中…' : '对比留资样本生成建议'}
          </button>
        </div>
      </div>

      {/* Sub-mode Filter Pills */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div className="seg-tabs">
          <button
            type="button"
            className={`seg-tab ${viewMode === 'pending' ? 'on' : ''}`}
            onClick={() => setViewMode('pending')}
          >
            待我审批 ({counts.pending})
          </button>
          <button
            type="button"
            className={`seg-tab ${viewMode === 'applied' ? 'on' : ''}`}
            onClick={() => setViewMode('applied')}
          >
            已采纳 & 转化追踪 ({counts.applied})
          </button>
          <button
            type="button"
            className={`seg-tab ${viewMode === 'insights' ? 'on' : ''}`}
            onClick={() => setViewMode('insights')}
          >
            留资制胜洞察 ({insightStats?.total ?? 0})
          </button>
          <button
            type="button"
            className={`seg-tab ${viewMode === 'archived' ? 'on' : ''}`}
            onClick={() => setViewMode('archived')}
          >
            已驳回 / 已撤回 ({counts.rejected + counts.rolledBack})
          </button>
        </div>

        <Link
          to="/faqs"
          className="btn btn-soft btn-sm"
          style={{ textDecoration: 'none', fontSize: 12 }}
        >
          查看自动沉淀 FAQ 待审池 →
        </Link>
      </div>

      {/* Mode 1 / 2 / 4: Proposal Cards */}
      {viewMode !== 'insights' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {proposalsLoading && (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--color-faint)', fontSize: 12.5 }}>
              正在加载话术进化建议…
            </div>
          )}

          {!proposalsLoading && displayedProposals.length === 0 && (
            <div
              style={{
                padding: '36px 20px',
                textAlign: 'center',
                borderRadius: 12,
                border: '1px dashed var(--color-line)',
                color: 'var(--color-sub)',
                fontSize: 12.5,
              }}
            >
              {viewMode === 'pending'
                ? '当前暂无待审批的话术建议。可点击上方「立即巡检未沉淀会话」→「对比留资样本生成建议」基于真实对话提炼。'
                : '暂无对应状态的提案记录'}
            </div>
          )}

          {displayedProposals.map((p) => {
            const currentDraft = draftEdits[p.id] !== undefined ? draftEdits[p.id] : p.suggestedValue;
            const isForkChecked =
              forkChecks[p.id] !== undefined ? forkChecks[p.id] : p.promptSharedAcrossSites;
            const isEvidenceOpen = Boolean(expandedEvidence[p.id]);
            const abRes = abResults[p.id];
            const abMsg = abInputs[p.id] !== undefined ? abInputs[p.id] : p.replayTestMessage;
            const posSamples = p.evidence?.positiveSamples || [];
            const negSamples = p.evidence?.negativeSamples || [];

            return (
              <div
                key={p.id}
                style={{
                  border: '1px solid var(--color-line)',
                  borderRadius: 12,
                  background: '#FFFFFF',
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                {/* Card Top Meta */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span
                        className={`badge ${
                          p.targetScope === 'agent_prompt' ? 'badge-blue' : 'badge-purple'
                        }`}
                      >
                        {p.targetScope === 'agent_prompt' ? '提示词字段' : '站点留电配置'} ·{' '}
                        {p.targetFieldLabel}
                      </span>
                      <span className="badge badge-gray">{p.siteName}</span>
                      <span className="badge badge-green num">
                        置信度 {Math.round(p.confidence * 100)}%
                      </span>
                      {p.status === 'applied' && <span className="badge badge-green">已采纳生效</span>}
                      {p.status === 'rejected' && <span className="badge badge-gray">已驳回</span>}
                      {p.status === 'rolled_back' && <span className="badge badge-amber">已撤回恢复</span>}
                    </div>
                    <strong style={{ fontSize: 14, color: 'var(--color-ink)' }}>{p.title}</strong>
                  </div>

                  {/* Post-adoption 7d Conversion Tracking Pill */}
                  {p.status === 'applied' && (
                    <div
                      style={{
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: '#F0FDF4',
                        border: '1px solid #BBF7D0',
                        fontSize: 11.5,
                        color: '#166534',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <TrendingUp size={13} />
                      <span className="num">
                        采纳前7日留资率：
                        <strong>
                          {p.baselineMetrics?.conversionRatePct !== null &&
                          p.baselineMetrics?.conversionRatePct !== undefined
                            ? `${p.baselineMetrics.conversionRatePct}%`
                            : '--'}
                        </strong>
                        {' → '}
                        采纳后：
                        <strong>
                          {p.postMetrics &&
                          p.postMetrics.conversionRatePct !== null &&
                          p.postMetrics.conversionRatePct !== undefined
                            ? `${p.postMetrics.conversionRatePct}%`
                            : `观测积累中（已运行 ${p.postMetrics?.elapsedHours ?? 0}h）`}
                        </strong>
                        {p.postMetrics &&
                          typeof p.postMetrics.deltaPct === 'number' && (
                            <span
                              style={{
                                marginLeft: 4,
                                color: p.postMetrics.deltaPct >= 0 ? '#15803D' : '#DC2626',
                                fontWeight: 700,
                              }}
                            >
                              ({p.postMetrics.deltaPct >= 0 ? '+' : ''}
                              {p.postMetrics.deltaPct}%)
                            </span>
                          )}
                      </span>
                    </div>
                  )}
                </div>

                {/* Diagnosis & Evidence Toggle */}
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 9,
                    background: 'var(--color-wash)',
                    fontSize: 12,
                    lineHeight: 1.55,
                    color: 'var(--color-ink)',
                  }}
                >
                  <div>
                    <strong>归因依据：</strong>
                    {p.diagnosisSummary}
                  </div>
                  {p.expectedImpact && (
                    <div style={{ color: 'var(--color-brand)', marginTop: 3, fontWeight: 500 }}>
                      预期收益：{p.expectedImpact}
                    </div>
                  )}

                  {(posSamples.length > 0 || negSamples.length > 0) && (
                    <div style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedEvidence((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                        }
                        style={{
                          border: 'none',
                          background: 'transparent',
                          padding: 0,
                          color: 'var(--color-brand)',
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        {isEvidenceOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        {isEvidenceOpen ? '收起样本依据' : '展开真实对话证据'}（已留资制胜样本{' '}
                        {posSamples.length} 通 · 未留资流失对照 {negSamples.length} 通）
                      </button>

                      {isEvidenceOpen && (
                        <div className="grid-2" style={{ marginTop: 8, gap: 10 }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: '#166534' }}>
                              正向留资制胜样本
                            </div>
                            {posSamples.length === 0 && (
                              <div style={{ fontSize: 11.5, color: 'var(--color-faint)' }}>
                                本次基于流失痛点冷启动诊断
                              </div>
                            )}
                            {posSamples.map((s) => (
                              <div
                                key={s.conversationId}
                                style={{
                                  padding: 8,
                                  borderRadius: 8,
                                  background: '#FFFFFF',
                                  border: '1px solid #DCFCE7',
                                  fontSize: 11.5,
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                                  <span className="badge badge-green">{s.attributionLabel}</span>
                                  <Link
                                    to={`/inbox?id=${s.conversationId}`}
                                    style={{ fontSize: 11, color: 'var(--color-brand)', textDecoration: 'none' }}
                                  >
                                    第 {s.convertedAtTurn} 轮留资 · 查看原对话 <ExternalLink size={10} />
                                  </Link>
                                </div>
                                <div style={{ marginTop: 4, color: 'var(--color-sub)' }}>
                                  诉求：{s.buyerCoreIntent}
                                </div>
                                {s.winningUtterance && (
                                  <div style={{ marginTop: 3, color: 'var(--color-ink)' }}>
                                    制胜原话：「{s.winningUtterance.slice(0, 110)}
                                    {s.winningUtterance.length > 110 ? '…' : ''}」
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: '#B45309' }}>
                              同站点未留资流失对照
                            </div>
                            {negSamples.length === 0 && (
                              <div style={{ fontSize: 11.5, color: 'var(--color-faint)' }}>
                                近期暂无未留资流失样本
                              </div>
                            )}
                            {negSamples.map((n) => (
                              <div
                                key={n.conversationId}
                                style={{
                                  padding: 8,
                                  borderRadius: 8,
                                  background: '#FFFFFF',
                                  border: '1px solid #FDE68A',
                                  fontSize: 11.5,
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                                  <span className="badge badge-amber">{n.reasonLabel}</span>
                                  <Link
                                    to={`/inbox?id=${n.conversationId}`}
                                    style={{ fontSize: 11, color: 'var(--color-brand)', textDecoration: 'none' }}
                                  >
                                    互动 {n.visitorTurns} 轮 · 原对话 <ExternalLink size={10} />
                                  </Link>
                                </div>
                                {n.lastVisitorMessage && (
                                  <div style={{ marginTop: 4, color: 'var(--color-sub)' }}>
                                    流失前末句：「{n.lastVisitorMessage}」
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Before vs Editable After Diff */}
                <div className="grid-2" style={{ gap: 12 }}>
                  <div>
                    <div className="field-label">
                      采纳前配置（{p.promptName ? `模板：${p.promptName}` : p.siteName}）
                    </div>
                    <pre
                      style={{
                        margin: 0,
                        padding: 10,
                        borderRadius: 8,
                        background: 'var(--color-wash)',
                        border: '1px solid var(--color-line)',
                        whiteSpace: 'pre-wrap',
                        fontSize: 12,
                        lineHeight: 1.55,
                        maxHeight: 220,
                        overflowY: 'auto',
                        color: 'var(--color-sub)',
                      }}
                    >
                      {p.beforeValue || '（原字段为空）'}
                    </pre>
                  </div>

                  <div>
                    <div className="field-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>
                        {p.status === 'pending'
                          ? '建议新配置（可直接在框内微调后采纳）'
                          : '最终采纳配置'}
                      </span>
                      {p.patchMode === 'append_snippet' && (
                        <span style={{ color: 'var(--color-brand)', fontWeight: 500 }}>
                          无损追加范例
                        </span>
                      )}
                    </div>
                    {p.status === 'pending' ? (
                      p.targetField === 'leadTriggerTiming' ? (
                        <select
                          className="select"
                          value={currentDraft}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftEdits((prev) => ({ ...prev, [p.id]: val }));
                            setAbResults((prev) => {
                              if (!prev[p.id]) return prev;
                              const next = { ...prev };
                              delete next[p.id];
                              return next;
                            });
                          }}
                        >
                          {(p.targetScope === 'agent_prompt'
                            ? PROMPT_TIMING_OPTIONS
                            : SITE_TIMING_OPTIONS
                          ).map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <textarea
                          className="textarea"
                          rows={p.targetScope === 'site_marketing' ? 3 : 7}
                          style={{
                            background: '#F8FAFF',
                            borderColor: 'var(--color-brand-line)',
                            fontSize: 12,
                            lineHeight: 1.55,
                          }}
                          value={currentDraft}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftEdits((prev) => ({ ...prev, [p.id]: val }));
                            setAbResults((prev) => {
                              if (!prev[p.id]) return prev;
                              const next = { ...prev };
                              delete next[p.id];
                              return next;
                            });
                          }}
                        />
                      )
                    ) : (
                      <pre
                        style={{
                          margin: 0,
                          padding: 10,
                          borderRadius: 8,
                          background: '#F4F8FF',
                          border: '1px solid var(--color-brand-line)',
                          whiteSpace: 'pre-wrap',
                          fontSize: 12,
                          lineHeight: 1.55,
                          maxHeight: 220,
                          overflowY: 'auto',
                        }}
                      >
                        {p.appliedValue || p.suggestedValue}
                      </pre>
                    )}
                  </div>
                </div>

                {/* Inline Sandbox A/B Replay */}
                {p.status === 'pending' && (
                  <div
                    style={{
                      padding: 11,
                      borderRadius: 10,
                      border: '1px solid var(--color-line)',
                      background: '#FAFBFD',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--color-sub)' }}>
                        真实访客原话 A/B 沙盒回测：
                      </span>
                      <input
                        className="input"
                        style={{ flex: 1, minWidth: 220, height: 32, fontSize: 12 }}
                        value={abMsg}
                        onChange={(e) => {
                          const val = e.target.value;
                          setAbInputs((prev) => ({ ...prev, [p.id]: val }));
                          setAbResults((prev) => {
                            if (!prev[p.id]) return prev;
                            const next = { ...prev };
                            delete next[p.id];
                            return next;
                          });
                        }}
                        placeholder="输入客户真实提问对比改前与改后 AI 回复…"
                      />
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        disabled={abLoadingId === p.id}
                        onClick={() => void runAbTest(p)}
                      >
                        <Play size={12} />{' '}
                        {abLoadingId === p.id ? '并排推理中…' : '对比新旧话术回复'}
                      </button>
                    </div>

                    {abRes && (
                      <div className="grid-2" style={{ gap: 10 }}>
                        <div
                          style={{
                            padding: 10,
                            borderRadius: 8,
                            background: '#FFFFFF',
                            border: '1px solid var(--color-line)',
                            fontSize: 12,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                            <strong style={{ color: 'var(--color-sub)' }}>A · 当前线上话术回复</strong>
                            <span className={`badge ${abRes.before.showLeadCard ? 'badge-blue' : 'badge-gray'}`}>
                              {abRes.before.showLeadCard ? '弹出留电卡' : '未弹留电卡'}
                            </span>
                          </div>
                          <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>
                            {abRes.before.reply}
                          </div>
                        </div>

                        <div
                          style={{
                            padding: 10,
                            borderRadius: 8,
                            background: '#F4F8FF',
                            border: '1px solid var(--color-brand-line)',
                            fontSize: 12,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                            <strong style={{ color: 'var(--color-brand)' }}>B · 采纳本建议后回复</strong>
                            <span className={`badge ${abRes.after.showLeadCard ? 'badge-green' : 'badge-gray'}`}>
                              {abRes.after.showLeadCard ? '弹出留电卡' : '未弹留电卡'}
                            </span>
                          </div>
                          <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>
                            {abRes.after.reply}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Action Footer */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                    paddingTop: 4,
                  }}
                >
                  <div style={{ fontSize: 11.5, color: 'var(--color-sub)' }}>
                    {p.status === 'pending' && p.promptSharedAcrossSites && p.siteId ? (
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: '#B45309', fontWeight: 500 }}>
                        <input
                          type="checkbox"
                          checked={Boolean(isForkChecked)}
                          onChange={(e) =>
                            setForkChecks((prev) => ({ ...prev, [p.id]: e.target.checked }))
                          }
                        />
                        当前模板为全局共享，勾选后自动派生为「{p.siteName}」专属模板生效（不影响其他站点）
                      </label>
                    ) : p.rejectReason ? (
                      <span>驳回原因：{p.rejectReason}</span>
                    ) : (
                      <span>
                        生成引擎：{p.engineMode} · {new Date(p.createdAt).toLocaleString()}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    {p.status === 'pending' && (
                      <>
                        {rejectingId === p.id ? (
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <select
                              className="select"
                              style={{ height: 30, width: 156, fontSize: 12 }}
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                            >
                              {REJECT_PRESETS.map((rp) => (
                                <option key={rp} value={rp}>
                                  {rp}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={rejectMutation.isPending}
                              onClick={() =>
                                rejectMutation.mutate({ id: p.id, reason: rejectReason })
                              }
                            >
                              确认驳回
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setRejectingId(null)}
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setRejectingId(p.id)}
                          >
                            <XCircle size={13} /> 驳回
                          </button>
                        )}

                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={applyMutation.isPending}
                          onClick={() => applyMutation.mutate(p)}
                        >
                          <CheckCircle2 size={13} />{' '}
                          {draftEdits[p.id] !== undefined && draftEdits[p.id] !== p.suggestedValue
                            ? '按微调内容采纳上线'
                            : '采纳并发布上线'}
                        </button>
                      </>
                    )}

                    {p.status === 'applied' && p.canRollback && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        disabled={rollbackMutation.isPending}
                        onClick={() => {
                          if (window.confirm(`确认撤回已采纳的建议「${p.title}」并恢复采纳前配置？`)) {
                            rollbackMutation.mutate(p.id);
                          }
                        }}
                      >
                        <RotateCcw size={13} /> 一键撤回本次采纳
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Mode 3: Extracted Lead Winning Insights Library */}
      {viewMode === 'insights' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {insightsLoading && (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--color-faint)', fontSize: 12.5 }}>
              正在加载留资对话制胜洞察库…
            </div>
          )}
          {!insightsLoading && (insightsData?.items || []).length === 0 && (
            <div
              style={{
                padding: '36px 20px',
                textAlign: 'center',
                borderRadius: 12,
                border: '1px dashed var(--color-line)',
                color: 'var(--color-sub)',
                fontSize: 12.5,
              }}
            >
              暂无已提炼的留资制胜洞察，点击上方「立即巡检未沉淀会话」即可自动分析历史留资对话。
            </div>
          )}
          {(insightsData?.items || []).map((ins) => (
            <div
              key={ins.id}
              style={{
                padding: 13,
                borderRadius: 11,
                border: '1px solid var(--color-line)',
                background: '#FFFFFF',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span
                    className={`badge ${
                      ins.attributionType === 'human_closer_win'
                        ? 'badge-green'
                        : ins.attributionType === 'agent_persuaded'
                          ? 'badge-blue'
                          : 'badge-gray'
                    }`}
                  >
                    {ins.attributionLabel}
                  </span>
                  <span className="badge badge-gray">{ins.siteName}</span>
                  <span className="badge badge-purple num">第 {ins.convertedAtTurn} 轮达成留资</span>
                  {ins.tacticTags.map((t) => (
                    <span key={t} className="badge badge-gray">
                      {t}
                    </span>
                  ))}
                </div>
                <Link
                  to={`/inbox?id=${ins.conversationId}`}
                  className="btn btn-sm"
                  style={{ textDecoration: 'none', height: 26, fontSize: 11.5 }}
                >
                  回放原对话 <ExternalLink size={11} />
                </Link>
              </div>

              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--color-ink)' }}>
                客户核心诉求：{ins.buyerCoreIntent}
              </div>
              {ins.winningUtterance && (
                <div
                  style={{
                    fontSize: 12,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'var(--color-wash)',
                    color: 'var(--color-ink)',
                  }}
                >
                  <strong>关键促单/确认话术（已脱敏）：</strong>「{ins.winningUtterance}」
                </div>
              )}
              <div style={{ fontSize: 12, color: 'var(--color-sub)' }}>
                <strong>实战经验提炼：</strong>
                {ins.coachingTakeaway}
                {ins.effectiveHook ? ` · 生效钩子：「${ins.effectiveHook}」` : ''}
                {ins.objectionResolved ? ` · ${ins.objectionResolved}` : ''}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

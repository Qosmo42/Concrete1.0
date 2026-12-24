import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  Cpu,
  ExternalLink,
  Layers,
  MessageSquareDashed,
  Phone,
  ShieldCheck,
  Sliders,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { ActorInfo, apiFetch, OverviewResponse, UnconvertedRootCauseItem } from '../lib/api';
import { useSiteContext } from '../context/SiteContext';
import {
  ActivityHeatmapSvg,
  ActivityRingsSvg,
  ChartTooltipProvider,
  HealthGaugeSvg,
  LeadFunnelViz,
  QaRadarSvg,
  SiteGroupedBarSvg,
  Stacked100Bar,
  StatusDonutSvg,
  TrendComboSvg,
  useChartTip,
  WaffleGridSvg,
} from '../components/OverviewCharts';

const CHAT_MODE_META: Record<string, { label: string; cls: string }> = {
  service: { label: '客服模式', cls: 'badge-blue' },
  marketing: { label: '营销留电', cls: 'badge-purple' },
  hybrid: { label: '双模协同', cls: 'badge-green' },
};

const KB_TYPE_COLORS: Record<string, string> = {
  sitemap: '#0F62FE',
  file: '#7C5CFC',
  faq: '#0E9F6E',
  api: '#F97316',
};

const CHANNEL_COLORS: Record<string, string> = {
  inline_card: '#0F62FE',
  chat_auto_extract: '#0E9F6E',
  quick_button: '#F97316',
  manual: '#7C5CFC',
  webhook_ingest: '#06B6D4',
  ai_paste: '#EC4899',
};

function formatCompactTime(iso?: string | null): string {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return '刚刚';
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

function RankedInteractiveList({
  tab,
  rankings,
  onNavigate,
}: {
  tab: 'intents' | 'keywords' | 'gaps';
  rankings: NonNullable<OverviewResponse['rankings']>;
  onNavigate: (path: string) => void;
}) {
  const { showTip, moveTip, hideTip } = useChartTip();

  if (tab === 'intents') {
    const list = rankings.intents;
    const maxCnt = Math.max(1, ...list.map((i) => i.count));
    if (!list.length) {
      return (
        <div className="od-viz-empty">
          <span>暂无质检意图聚类数据</span>
          <button type="button" className="btn btn-sm btn-soft" onClick={() => onNavigate('/analytics')}>
            前往质检分析
          </button>
        </div>
      );
    }
    return (
      <div className="od-rank-list">
        {list.map((it, idx) => {
          const pct = Math.max(8, Math.round((it.count / maxCnt) * 100));
          const payload = {
            title: `访客意图 · ${it.intent}`,
            color: '#0F62FE',
            rows: [
              { label: '命中会话', value: `${it.count} 次` },
              { label: '意图占比', value: `${it.sharePct}%` },
            ],
          };
          return (
            <div
              key={`${it.intent}-${idx}`}
              className="od-rank-row"
              onMouseEnter={(e) => showTip(e, payload)}
              onMouseMove={(e) => moveTip(e, payload)}
              onMouseLeave={hideTip}
            >
              <div className="od-rank-top">
                <span className="od-rank-name">
                  <em className="od-rank-idx num">{String(idx + 1).padStart(2, '0')}</em>
                  {it.intent}
                </span>
                <span className="od-rank-val num">
                  <strong>{it.count}</strong> 次 · {it.sharePct}%
                </span>
              </div>
              <div className="od-rank-track">
                <div className="od-rank-bar" style={{ width: `${pct}%`, background: '#0F62FE' }} />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (tab === 'keywords') {
    const list = rankings.keywords;
    const maxHit = Math.max(1, ...list.map((k) => Math.max(k.hitCount, k.coveredFaqCount)));
    if (!list.length) {
      return (
        <div className="od-viz-empty">
          <span>暂无启用中的核心业务词</span>
          <button type="button" className="btn btn-sm btn-soft" onClick={() => onNavigate('/keywords')}>
            维护关键词库
          </button>
        </div>
      );
    }
    return (
      <div className="od-rank-list">
        {list.map((kw, idx) => {
          const barVal = kw.hitCount > 0 ? kw.hitCount : kw.coveredFaqCount;
          const pct = Math.max(10, Math.round((barVal / maxHit) * 100));
          const payload = {
            title: `核心词 · ${kw.keyword}`,
            subtitle: `${kw.category} · 优先级 ${kw.priority.toUpperCase()}`,
            color: kw.covered ? '#0E9F6E' : '#F97316',
            rows: [
              { label: '对话命中次数', value: `${kw.hitCount} 次` },
              { label: '已关联 FAQ', value: `${kw.coveredFaqCount} 篇` },
              { label: '覆盖状态', value: kw.covered ? '已覆盖' : '待补齐 FAQ' },
            ],
          };
          return (
            <div
              key={kw.id}
              className="od-rank-row"
              onMouseEnter={(e) => showTip(e, payload)}
              onMouseMove={(e) => moveTip(e, payload)}
              onMouseLeave={hideTip}
            >
              <div className="od-rank-top">
                <span className="od-rank-name">
                  <em className="od-rank-idx num">{String(idx + 1).padStart(2, '0')}</em>
                  {kw.keyword}
                  <span className={`badge ${kw.covered ? 'badge-green' : 'badge-amber'}`}>
                    {kw.covered ? `FAQ ${kw.coveredFaqCount}` : '缺 FAQ'}
                  </span>
                </span>
                <span className="od-rank-val num">
                  <strong>{kw.hitCount}</strong> 命中
                </span>
              </div>
              <div className="od-rank-track">
                <div
                  className="od-rank-bar"
                  style={{ width: `${pct}%`, background: kw.covered ? '#0E9F6E' : '#F97316' }}
                />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  const gaps = rankings.knowledgeGaps;
  const maxOcc = Math.max(1, ...gaps.map((g) => g.occurrences));
  if (!gaps.length) {
    return (
      <div className="od-viz-empty">
        <span>当前未识别到知识缺口，知识库覆盖良好</span>
        <button type="button" className="btn btn-sm btn-soft" onClick={() => onNavigate('/analytics')}>
          执行批量质检
        </button>
      </div>
    );
  }
  return (
    <div className="od-rank-list">
      {gaps.map((g, idx) => {
        const pct = Math.max(12, Math.round((g.occurrences / maxOcc) * 100));
        const payload = {
          title: `知识缺口 · ${g.topic}`,
          color: '#F04452',
          rows: [
            { label: '出现频次', value: `${g.occurrences} 次` },
            ...(g.suggestedQuestion ? [{ label: '建议补充', value: g.suggestedQuestion }] : []),
          ],
        };
        return (
          <div
            key={`${g.topic}-${idx}`}
            className="od-rank-row"
            onMouseEnter={(e) => showTip(e, payload)}
            onMouseMove={(e) => moveTip(e, payload)}
            onMouseLeave={hideTip}
          >
            <div className="od-rank-top">
              <span className="od-rank-name">
                <em className="od-rank-idx num">{String(idx + 1).padStart(2, '0')}</em>
                {g.topic}
              </span>
              <span className="od-rank-val num" style={{ color: 'var(--status-red)' }}>
                <strong>{g.occurrences}</strong> 次
              </span>
            </div>
            <div className="od-rank-track">
              <div className="od-rank-bar" style={{ width: `${pct}%`, background: '#F04452' }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AiSceneMatrixList({
  routes,
  range,
}: {
  routes: NonNullable<OverviewResponse['aiCenter']>['sceneRoutes'];
  range: '7d' | '30d';
}) {
  const { showTip, moveTip, hideTip } = useChartTip();
  const maxLat = Math.max(1500, ...routes.map((r) => r.avgLatencyMs));

  return (
    <div className="od-scene-list">
      {routes.map((r) => {
        const latPct = r.avgLatencyMs > 0 ? Math.min(100, Math.round((r.avgLatencyMs / maxLat) * 100)) : 0;
        const benchPct = Math.round((1500 / maxLat) * 100);
        const latColor =
          r.avgLatencyMs === 0
            ? '#CBD5E1'
            : r.avgLatencyMs <= 1200
              ? '#0E9F6E'
              : r.avgLatencyMs <= 2200
                ? '#F97316'
                : '#F04452';
        const payload = {
          title: `${r.label} (${r.scene})`,
          subtitle: r.configured
            ? `${r.providerName || '已绑定供应商'} · ${r.model || ''}`
            : '尚未绑定主模型路由（当前走 RAG/规则兜底）',
          color: r.configured ? '#0F62FE' : '#9AA3B2',
          rows: [
            { label: `${range === '30d' ? '30日' : '7日'}调用量`, value: `${r.calls} 次` },
            { label: 'Token 消耗', value: r.tokens.toLocaleString() },
            { label: '平均响应耗时', value: r.avgLatencyMs > 0 ? `${r.avgLatencyMs} ms` : '待调用' },
            { label: '降级 / 异常', value: `${r.fallbackCalls} / ${r.errorCalls}` },
          ],
        };
        return (
          <div
            key={r.scene}
            className="od-scene-row"
            onMouseEnter={(e) => showTip(e, payload)}
            onMouseMove={(e) => moveTip(e, payload)}
            onMouseLeave={hideTip}
          >
            <div className="od-scene-info">
              <span className={`od-scene-dot ${r.configured ? 'on' : ''}`} />
              <span className="od-scene-name">{r.label}</span>
              <span className="od-scene-tag">{r.group}</span>
            </div>
            <div className="od-scene-bar-wrap">
              <div className="od-scene-bar-track">
                <div className="od-scene-bench" style={{ left: `${benchPct}%` }} />
                <div
                  className="od-scene-bar-fill"
                  style={{ width: `${r.calls > 0 ? Math.max(8, latPct) : 0}%`, background: latColor }}
                />
              </div>
            </div>
            <div className="od-scene-nums num">
              {r.calls > 0 ? (
                <>
                  <strong>{r.avgLatencyMs}ms</strong>
                  <span>{r.calls}次</span>
                </>
              ) : (
                <span className="od-scene-idle">{r.configured ? '待调用' : '未绑定'}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function OverviewContent() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { selectedSiteId, selectedSite, setSelectedSiteId, navigateWithSite, refreshSites } =
    useSiteContext();
  const [range, setRange] = useState<'7d' | '30d'>('7d');
  const [rankTab, setRankTab] = useState<'intents' | 'keywords' | 'gaps'>('intents');
  const [unconvScope, setUnconvScope] = useState<'marketing' | 'all'>('marketing');
  const [showUnconvTrend, setShowUnconvTrend] = useState<boolean>(true);

  const { data: meData } = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ actor: ActorInfo | null }>('/api/v1/auth/me'),
    staleTime: 60_000,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-overview', range, selectedSiteId],
    queryFn: () =>
      apiFetch<OverviewResponse>(
        `/api/v1/dashboard/overview?range=${range}${
          selectedSiteId !== 'all' ? `&siteId=${encodeURIComponent(selectedSiteId)}` : ''
        }`,
      ),
  });

  const initDemoMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ siteId: string }>('/api/v1/sites/demo/init', {
        method: 'POST',
        body: '{}',
      }),
    onSuccess: (res) => {
      refreshSites();
      queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      setSelectedSiteId(res.siteId);
    },
  });

  const m = data?.metrics;
  const sc = data?.summaryCounts;
  const hs = data?.healthScore;
  const cb = data?.conversationBreakdown;
  const lf = data?.leadFunnel;
  const qr = data?.qaRadar;
  const rk = data?.rankings;
  const kr = data?.knowledgeReadiness;
  const ac = data?.aiCenter;
  const hm = data?.activityHeatmap;
  const sp = data?.systemPulse;
  const ua = data?.unconvertedAnalytics;
  const isAgent = meData?.actor?.role === 'agent';
  const hideFaqTab =
    data?.moduleFlags?.faqModuleEnabled === false &&
    Boolean(data?.moduleFlags?.faqHideMenuWhenDisabled);

  const effectiveUnconvScope: 'marketing' | 'all' =
    selectedSiteId !== 'all' ? 'all' : unconvScope;
  const uv =
    effectiveUnconvScope === 'all' ? ua?.all : (ua?.marketing ?? ua?.all);

  const trendUnconvSeries =
    selectedSiteId !== 'all'
      ? data?.trends.unconvertedChatsAll || data?.trends.unconvertedChats || []
      : effectiveUnconvScope === 'all'
        ? data?.trends.unconvertedChatsAll || data?.trends.unconvertedChats || []
        : data?.trends.unconvertedChatsMarketing || data?.trends.unconvertedChats || [];

  const trendAiSum = (data?.trends.aiSolved || []).reduce((a, b) => a + b, 0);
  const trendHuSum = (data?.trends.humanHandoff || []).reduce((a, b) => a + b, 0);
  const trendLeadSum = (data?.trends.leadsCaptured || []).reduce((a, b) => a + b, 0);
  const trendUnconvSum = trendUnconvSeries.reduce((a, b) => a + b, 0);

  const buildInboxUnconvLink = (filterKey = 'unconverted', convId?: string) => {
    const qs = new URLSearchParams();
    qs.set('leadFilter', filterKey);
    qs.set('range', range);
    if (selectedSiteId !== 'all') {
      qs.set('siteId', selectedSiteId);
    } else if (effectiveUnconvScope === 'marketing') {
      qs.set('modeScope', 'marketing');
    }
    if (convId) {
      qs.set('id', convId);
    }
    return `/inbox?${qs.toString()}`;
  };

  const handleOptimizationAction = (reason: UnconvertedRootCauseItem) => {
    const qs = new URLSearchParams();
    const matchedSample = uv?.recentSamples.find((s) => s.reasonKey === reason.key);
    if (selectedSiteId !== 'all') {
      qs.set('siteId', selectedSiteId);
    } else if (matchedSample?.siteId) {
      qs.set('testSiteId', matchedSample.siteId);
    }
    const sampleQuestion = matchedSample?.lastVisitorMessage || '';
    if (sampleQuestion.trim()) {
      qs.set('sampleMsg', sampleQuestion.trim().slice(0, 220));
      qs.set('turn', String(Math.max(1, matchedSample?.visitorTurnCount || 2)));
    }
    if (reason.actionTarget === 'prompts_objection') {
      qs.set('focus', 'objectionHandling');
      navigate(`/prompts?${qs.toString()}`);
    } else if (reason.actionTarget === 'prompts_lead_guide') {
      qs.set('focus', 'leadGuidePrompt');
      navigate(`/prompts?${qs.toString()}`);
    } else if (reason.actionTarget === 'prompts_timing') {
      qs.set('focus', 'leadTiming');
      navigate(`/prompts?${qs.toString()}`);
    } else {
      const siteSuffix =
        selectedSiteId !== 'all' ? `?siteId=${encodeURIComponent(selectedSiteId)}` : '';
      if ((sc?.knowledgeGaps ?? 0) > 0) {
        navigate(`/analytics${siteSuffix}`);
      } else {
        navigate(`/ai${siteSuffix}`);
      }
    }
  };

  const donutSegments = cb
    ? [
        { key: 'ai_active', label: 'AI 服务中', value: cb.aiActive, color: '#0F62FE' },
        { key: 'resolved_ai', label: 'AI 已解决', value: cb.resolvedAi, color: '#0E9F6E' },
        { key: 'pending', label: '待人工接管', value: cb.pendingHandoff, color: '#F97316' },
        { key: 'human', label: '人工协同/解决', value: cb.humanActive + cb.resolvedHuman, color: '#7C5CFC' },
      ]
    : [];

  const funnelStages = lf
    ? [
        {
          key: 'visitors',
          label: '独立访客',
          value: lf.totalVisitors,
          color: '#94A3B8',
          extraNote: 'visitors 表按访客去重统计',
        },
        {
          key: 'engaged',
          label: '发起对话访客',
          value: lf.engagedVisitors ?? Math.min(lf.totalVisitors, lf.totalConversations),
          color: '#3B82F6',
          extraNote: `累计产生 ${lf.totalConversations} 条会话`,
        },
        {
          key: 'leads',
          label: '有效留资线索',
          value: lf.leadsCaptured,
          color: '#0F62FE',
          extraNote:
            lf.invalidCount > 0
              ? `已排除 ${lf.invalidCount} 条无效线索 · AI 已清洗 ${lf.cleanStats.cleaned} 条`
              : `AI 已清洗 ${lf.cleanStats.cleaned} 条 · 待清洗 ${lf.cleanStats.pending} 条`,
        },
        {
          key: 'contacted',
          label: '已跟进触达',
          value: lf.contactedOrBeyond,
          color: '#7C5CFC',
          extraNote: '状态进入 contacted / qualified / closed',
        },
        {
          key: 'won',
          label: '高意向 / 成交',
          value: lf.qualifiedOrWon,
          color: '#0E9F6E',
          extraNote: `高意向 ${Math.max(0, lf.qualifiedOrWon - lf.closedWon)} 条 · 已成交 ${lf.closedWon} 条`,
        },
      ]
    : [];

  const intentSegments = lf
    ? [
        { key: 'A', label: 'A 级高意向', value: lf.intentLevels.A, color: '#0E9F6E' },
        { key: 'B', label: 'B 级中意向', value: lf.intentLevels.B, color: '#0F62FE' },
        { key: 'C', label: 'C 级观察', value: lf.intentLevels.C, color: '#9AA3B2' },
      ]
    : [];

  const kbTypeSegments = (kr?.sourcesByType || []).map((s) => ({
    key: s.type,
    label: s.label,
    value: s.count,
    color: KB_TYPE_COLORS[s.type] || '#64748B',
    extra: `${s.chunks} 个知识切片`,
  }));

  const channelSegments = (lf?.captureChannels || []).map((c) => ({
    key: c.channel,
    label: c.label,
    value: c.count,
    color: CHANNEL_COLORS[c.channel] || '#64748B',
  }));

  const siteBars = (data?.sites || []).map((s) => ({
    id: s.id,
    name: s.shortName || s.name,
    aiRate: s.hasConversations === false ? null : s.aiRate,
    avgConfidencePct: s.avgConfidencePct ?? null,
    qaAccuracy: s.qaAccuracy ?? null,
    liveConversations: s.liveConversations,
    leadsCount: s.leadsCount ?? 0,
  }));

  const waffleHeading =
    kr?.waffleMetricType === 'chunk_embedding'
      ? `每 100 条知识切片约 ${Math.round(kr.waffleReadinessPct)} 条已完成向量化`
      : kr?.waffleMetricType === 'none'
        ? '尚未配置核心业务词与知识切片'
        : `每 100 个核心业务词约 ${Math.round(kr?.waffleReadinessPct ?? 0)} 个已覆盖 FAQ`;

  const waffleLabel =
    kr?.waffleMetricType === 'chunk_embedding'
      ? '知识切片向量化率'
      : kr?.waffleMetricType === 'none'
        ? '知识覆盖待建设'
        : '核心词 FAQ 覆盖率';

  return (
    <Layout
      toolbarActions={
        <>
          <div className="seg-tabs" aria-label="统计时间窗口">
            <button
              type="button"
              className={`seg-tab ${range === '7d' ? 'on' : ''}`}
              onClick={() => setRange('7d')}
            >
              近 7 天
            </button>
            <button
              type="button"
              className={`seg-tab ${range === '30d' ? 'on' : ''}`}
              onClick={() => setRange('30d')}
            >
              近 30 天
            </button>
          </div>
          <button type="button" className="btn" onClick={() => navigate('/leads')}>
            <Phone size={14} /> 线索管理
            {(sc?.totalLeads ?? 0) > 0 && (
              <span className="badge badge-green num" style={{ marginLeft: 2 }}>
                {sc?.totalLeads}
              </span>
            )}
          </button>
          <button type="button" className="btn" onClick={() => navigate('/inbox')}>
            进入协同工作台
          </button>
          <button type="button" className="btn btn-soft" onClick={() => navigate('/sandbox')}>
            多端沙盒联调
          </button>
        </>
      }
    >
      {isLoading || !data || !m ? (
        <div className="panel">
          <div className="panel-body">正在加载多维度实时运营看板…</div>
        </div>
      ) : (
        <div className="od-dashboard">
          {/* ================================================================
           * 维度 01: 综合智能服务健康度 Hero (Gauge + 结论诊断 + 4 格核心 KPI)
           * ================================================================ */}
          <section className="panel od-hero-panel">
            <div className="od-hero-top">
              <div className="od-hero-gauge-col">
                <HealthGaugeSvg
                  score={hs?.score ?? null}
                  grade={hs?.grade ?? null}
                  subScores={
                    hs?.subScores ?? {
                      resolution: null,
                      quality: null,
                      knowledge: null,
                      responsiveness: null,
                    }
                  }
                />
              </div>

              <div className="od-hero-insight-col">
                <div className="od-hero-eyebrow">
                  <span className="od-hero-pill">实时体检</span>
                  <span className="od-hero-scope">
                    {selectedSite ? `当前视角：${selectedSite.name}` : `全租户全景 · 覆盖 ${sc?.totalSites ?? 0} 个站点`}
                  </span>
                </div>
                <h2 className="od-hero-title">{hs?.headline || '智能客服运行概览'}</h2>
                <div className="od-hero-meta-strip">
                  <span>
                    会话消息 <strong className="num">{cb?.totalMessages ?? 0}</strong> 条
                  </span>
                  <span>
                    场均轮次 <strong className="num">{cb?.avgMessagesPerConv ?? 0}</strong>
                  </span>
                  <span>
                    知识切片 <strong className="num">{sc?.totalKnowledgeChunks ?? 0}</strong>
                  </span>
                  <span>
                    已发布 FAQ <strong className="num">{sc?.publishedFaqs ?? 0}</strong>/{sc?.totalFaqs ?? 0}
                  </span>
                  <span>
                    启用流程 <strong className="num">{sc?.activeProcedures ?? 0}</strong>
                  </span>
                  <span>
                    AI 路由 <strong className="num">{ac?.configuredRoutes ?? 0}</strong>/{ac?.totalRoutes ?? 8}
                  </span>
                </div>
              </div>
            </div>

            <div className="od-hero-kpi-strip">
              <button type="button" className="od-hero-kpi" onClick={() => navigate('/inbox')}>
                <div className="od-hero-kpi-top">
                  <span>AI 解决率</span>
                  <span className={`badge badge-${m.aiResolutionRate.tone}`}>{m.aiResolutionRate.delta}</span>
                </div>
                <div className="od-hero-kpi-val num">{m.aiResolutionRate.value}</div>
                {m.aiResolutionRate.note && !m.aiResolutionRate.note.includes('尚未执行') && (
                  <div className="od-hero-kpi-note">{m.aiResolutionRate.note}</div>
                )}
              </button>

              <button type="button" className="od-hero-kpi" onClick={() => navigate('/inbox')}>
                <div className="od-hero-kpi-top">
                  <span>今日会话 / 累计</span>
                  <span className={`badge badge-${m.todaySessions.tone}`}>{m.todaySessions.delta}</span>
                </div>
                <div className="od-hero-kpi-val num">{m.todaySessions.value}</div>
              </button>

              <button type="button" className="od-hero-kpi" onClick={() => navigate('/leads')}>
                <div className="od-hero-kpi-top">
                  <span>有效线索总量</span>
                  <span className={`badge ${(sc?.newLeads ?? 0) > 0 ? 'badge-amber' : 'badge-green'}`}>
                    {(sc?.newLeads ?? 0) > 0 ? `${sc?.newLeads} 待跟进` : '已全部跟进'}
                  </span>
                </div>
                <div className="od-hero-kpi-val num">
                  {lf?.leadsCaptured ?? sc?.totalLeads ?? 0}
                  {uv && uv.conversionRatePct !== null && (
                    <small className="od-hero-kpi-subval">· 转化 {uv.conversionRatePct}%</small>
                  )}
                </div>
                {uv && uv.unconvertedCount > 0 ? (
                  <div className="od-hero-kpi-note">
                    {range === '30d' ? '30日' : '7日'}未留资 {uv.unconvertedCount} 条 · A级 {lf?.intentLevels.A ?? 0}
                  </div>
                ) : lf?.avgLeadScore !== null && lf?.avgLeadScore !== undefined ? (
                  <div className="od-hero-kpi-note">
                    均分 {lf.avgLeadScore} · 已清洗 {lf.cleanStats.cleaned}/{lf.totalLeadsRaw ?? lf.leadsCaptured} · A级{' '}
                    {lf.intentLevels.A}
                  </div>
                ) : null}
              </button>

              <button type="button" className="od-hero-kpi" onClick={() => navigate('/ai-providers')}>
                <div className="od-hero-kpi-top">
                  <span>响应耗时 / 人机转接</span>
                  <span className={`badge badge-${m.handoffRate.tone}`}>{m.handoffRate.delta}</span>
                </div>
                <div className="od-hero-kpi-val num">
                  {m.avgFirstResponse.value}{' '}
                  <small className="od-hero-kpi-subval">· {m.handoffRate.value}</small>
                </div>
                {m.avgFirstResponse.note && (
                  <div className="od-hero-kpi-note">{m.avgFirstResponse.note}</div>
                )}
              </button>
            </div>
          </section>

          {/* ================================================================
           * 维度 02 / 03 / 04: 猎看式三列总览图表（活动环图 · 会话状态环形图 · 站点效能分组柱）
           * ================================================================ */}
          <section className="od-grid-3">
            <div className="panel od-viz-card">
              <div className="od-viz-head">
                <div>
                  <h3>
                    {hs?.weakestPillarLabel
                      ? `「${hs.weakestPillarLabel}」是三力中最需加强项`
                      : '智能服务三力同心环'}
                  </h3>
                </div>
              </div>
              <div className="od-viz-body">
                <ActivityRingsSvg rings={hs?.rings || []} />
              </div>
            </div>

            <div className="panel od-viz-card">
              <div className="od-viz-head">
                <div>
                  <h3>
                    {cb?.total ?? 0} 条会话中 {cb?.pendingHandoff ?? 0} 条待人工接管
                  </h3>
                </div>
                <button type="button" className="od-text-link" onClick={() => navigate('/inbox')}>
                  工作台 <ArrowUpRight size={13} />
                </button>
              </div>
              <div className="od-viz-body">
                <StatusDonutSvg
                  segments={donutSegments}
                  centerValue={cb?.total ?? 0}
                  centerLabel="累计会话"
                />
                {cb && (
                  <div className="od-mini-pills">
                    <span className="badge badge-green">正向/高意向 {cb.sentiment.positive}</span>
                    <span className="badge badge-gray">中性 {cb.sentiment.neutral}</span>
                    <span className={`badge ${cb.sentiment.negative > 0 ? 'badge-red' : 'badge-gray'}`}>
                      焦急/负向 {cb.sentiment.negative}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="panel od-viz-card">
              <div className="od-viz-head">
                <div>
                  <h3>各站点核心服务效能对比</h3>
                </div>
                <button type="button" className="od-text-link" onClick={() => navigate('/sites')}>
                  站点管理 <ArrowUpRight size={13} />
                </button>
              </div>
              <div className="od-viz-body">
                <SiteGroupedBarSvg sites={siteBars} benchmark={75} />
              </div>
            </div>
          </section>

          {/* ================================================================
           * 维度 05 / 06: 会话与留资组合趋势图 + 营销留资转化漏斗与意向构成
           * ================================================================ */}
          <section className="od-grid-main-side">
            <div className="panel od-viz-card">
              <div className="od-viz-head">
                <div>
                  <h3>
                    {range === '30d' ? '近 30 天' : '近 7 天'} AI 解决 {trendAiSum} 条 · 留资{' '}
                    {trendLeadSum} 条 · 聊完未留 {trendUnconvSum} 条
                  </h3>
                </div>
                <div className="od-inline-legend" style={{ margin: 0 }}>
                  <span className="od-legend-item">
                    <i className="od-legend-dot" style={{ background: '#0F62FE' }} />
                    AI 解决
                  </span>
                  <span className="od-legend-item">
                    <i className="od-legend-dot" style={{ background: '#F97316' }} />
                    人工接管
                  </span>
                  <span className="od-legend-item">
                    <i className="od-legend-dot" style={{ background: '#0E9F6E' }} />
                    新增线索
                  </span>
                  <button
                    type="button"
                    className={`od-legend-toggle ${showUnconvTrend ? 'on' : ''}`}
                    onClick={() => setShowUnconvTrend((v) => !v)}
                    title="点击显隐「聊完未留资」对比曲线"
                  >
                    <i className="od-legend-dot" style={{ background: '#E11D48' }} />
                    聊完未留资
                  </button>
                </div>
              </div>
              <div className="od-viz-body">
                <TrendComboSvg
                  labels={data.trends.labels}
                  aiSolved={data.trends.aiSolved}
                  humanHandoff={data.trends.humanHandoff}
                  leadsCaptured={data.trends.leadsCaptured || data.trends.labels.map(() => 0)}
                  unconvertedChats={trendUnconvSeries}
                  showUnconverted={showUnconvTrend}
                />
              </div>
            </div>

            <div className="panel od-viz-card">
              <div className="od-viz-head">
                <div>
                  <h3>
                    营销留资转化漏斗 · 沉淀 {lf?.leadsCaptured ?? 0} 条线索
                  </h3>
                </div>
                <button type="button" className="od-text-link" onClick={() => navigate('/leads')}>
                  线索池 <ArrowUpRight size={13} />
                </button>
              </div>
              <div className="od-viz-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <LeadFunnelViz stages={funnelStages} />
                <div className="od-divider" />
                <Stacked100Bar title="线索意向分级（A/B/C）" segments={intentSegments} unit="条" />
                {channelSegments.length > 0 && (
                  <Stacked100Bar title="留资采集渠道构成" segments={channelSegments} unit="条" />
                )}
              </div>
            </div>
          </section>

           {/* ================================================================
           * 维度 06A: AI 自进化飞轮待办条（自动沉淀 FAQ 待审 + 留资制胜话术建议待审）
           * ================================================================ */}
          <section
            className="panel"
            style={{
              padding: '12px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              background: '#F8FAFF',
              borderColor: 'var(--color-brand-line)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12.5 }}>
              <span className="badge badge-blue">AI 自进化闭环</span>
              <strong style={{ color: 'var(--color-ink)' }}>
                完结会话自动沉淀 FAQ · 留资会话提炼制胜话术供管理员拍板迭代
              </strong>
              <span style={{ color: 'var(--color-sub)' }}>
                已提炼留资洞察 <strong className="num">{sc?.leadInsightsCount ?? 0}</strong> 通
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => navigateWithSite('/faqs', selectedSiteId)}
              >
                待审 FAQ ({sc?.pendingFaqReviews ?? 0})
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  navigate(
                    `/prompts?tab=insights${
                      selectedSiteId !== 'all' ? `&siteId=${encodeURIComponent(selectedSiteId)}` : ''
                    }`,
                  )
                }
              >
                留资话术建议 ({sc?.pendingPromptProposals ?? 0}) <ArrowUpRight size={13} />
              </button>
            </div>
          </section>

          {/* ================================================================
           * 维度 06B: 「聊完但未留资」流失诊断与 Agent 话术/流程调优工作台
           * ================================================================ */}
          {ua && uv && (
            <section id="od-unconverted-section" className="panel od-viz-card od-unconv-panel">
              <div className="od-viz-head od-unconv-head">
                <div>
                  <div className="od-unconv-title-row">
                    <h3>
                      <MessageSquareDashed
                        size={15}
                        style={{ verticalAlign: -2.5, marginRight: 6, color: '#E11D48' }}
                      />
                      {range === '30d' ? '近 30 天' : '近 7 天'}「聊完但未留资」流失诊断 · 共{' '}
                      <span className="num">{uv.unconvertedCount}</span> 条
                      {uv.unconvertedRatePct !== null && (
                        <span>（有效对话未留资率 {uv.unconvertedRatePct}%）</span>
                      )}
                    </h3>
                    {uv.rateDeltaPct !== null && (
                      <span
                        className={`badge num ${uv.rateDeltaPct <= 0 ? 'badge-green' : 'badge-amber'}`}
                        title="与上一等长周期的有效对话未留资率对比（负值代表流失下降、话术调优见效）"
                      >
                        较上周期 {uv.rateDeltaPct > 0 ? `+${uv.rateDeltaPct}` : uv.rateDeltaPct}%
                      </span>
                    )}
                    {ua.activeSiteChatMode === 'service' && (
                      <span className="badge badge-blue">纯客服模式</span>
                    )}
                  </div>
                </div>

                <div className="od-unconv-controls">
                  {selectedSiteId === 'all' && (
                    <div className="seg-tabs" aria-label="未留资统计站点范围">
                      <button
                        type="button"
                        className={`seg-tab ${unconvScope === 'marketing' ? 'on' : ''}`}
                        onClick={() => setUnconvScope('marketing')}
                        title="仅统计开启营销留电或双模协同的站点，排除纯售后答疑站点干扰"
                      >
                        获客站点 ({ua.marketingSitesCount})
                      </button>
                      <button
                        type="button"
                        className={`seg-tab ${unconvScope === 'all' ? 'on' : ''}`}
                        onClick={() => setUnconvScope('all')}
                      >
                        全部站点
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    onClick={() => navigate(buildInboxUnconvLink('unconverted'))}
                  >
                    回放未留资会话 ({uv.unconvertedCount}) <ArrowUpRight size={13} />
                  </button>
                </div>
              </div>

              <div className="od-viz-body od-unconv-grid">
                {/* 左栏：会话去向分层、轮次深度与入口触点对比 */}
                <div className="od-unconv-col">
                  <div className="od-unconv-kpi-row">
                    <button
                      type="button"
                      className="od-unconv-kpi-box is-highlight"
                      onClick={() => navigate(buildInboxUnconvLink('unconverted'))}
                    >
                      <span className="od-unconv-kpi-label">有效对话未留资率</span>
                      <strong className="od-unconv-kpi-num num" style={{ color: uv.unconvertedCount > 0 ? '#E11D48' : 'var(--color-ink)' }}>
                        {uv.unconvertedRatePct !== null ? `${uv.unconvertedRatePct}%` : '--'}
                      </strong>
                      <small className="num">
                        未留 {uv.unconvertedCount} / 有效完结 {uv.engagedCompletedTotal} 场
                      </small>
                    </button>

                    <button
                      type="button"
                      className="od-unconv-kpi-box"
                      onClick={() => navigate(buildInboxUnconvLink('unconverted_card_ignored'))}
                    >
                      <span className="od-unconv-kpi-label">弹卡未填流失率</span>
                      <strong className="od-unconv-kpi-num num">
                        {uv.cardDropRatePct !== null ? `${uv.cardDropRatePct}%` : '--'}
                      </strong>
                      <small className="num">
                        已弹卡 {uv.cardShownCompletedTotal} 场 · 未填 {uv.cardIgnoredTotal} 场
                      </small>
                    </button>

                    <button
                      type="button"
                      className="od-unconv-kpi-box"
                      onClick={() => navigate(buildInboxUnconvLink('shallow_bounce'))}
                    >
                      <span className="od-unconv-kpi-label">平均流失轮次 / 首轮浅跳</span>
                      <strong className="od-unconv-kpi-num num">
                        {uv.avgTurnsUnconverted !== null ? `${uv.avgTurnsUnconverted} 轮` : '--'}
                      </strong>
                      <small className="num">
                        首轮浅跳 {uv.shallowBounceCount} 场 · 进行中 {uv.activeInProgressCount} 场
                      </small>
                    </button>
                  </div>

                  <Stacked100Bar
                    title={`${range === '30d' ? '30日' : '7日'}会话去向拆解`}
                    unit="场"
                    segments={[
                      {
                        key: 'converted',
                        label: '已成功留资',
                        value: uv.convertedCount,
                        color: '#0E9F6E',
                        extra: '对话内提取、留电卡或同访客 2 小时内极速留电',
                      },
                      {
                        key: 'unconverted',
                        label: '聊完未留资',
                        value: uv.unconvertedCount,
                        color: '#E11D48',
                        extra: '已有效沟通并结束对话，但未沉淀有效联系方式',
                      },
                      {
                        key: 'shallow',
                        label: '首轮浅层跳出',
                        value: uv.shallowBounceCount,
                        color: '#94A3B8',
                        extra: '仅 1 轮普通发言即离开（可优化开场欢迎语与快捷提问）',
                      },
                      {
                        key: 'active',
                        label: '沟通进行中',
                        value: uv.activeInProgressCount,
                        color: '#3B82F6',
                        extra: `近 ${ua.idleThresholdMinutes} 分钟内仍在活跃交互，不计入流失`,
                      },
                    ]}
                  />

                  <Stacked100Bar
                    title="「聊完未留资」流失停留轮次深度"
                    unit="场"
                    segments={[
                      {
                        key: 't1',
                        label: '首轮高意向/强弹流失',
                        value: uv.turnDepth.turn1HighIntent,
                        color: '#F43F5E',
                        extra: '首轮问报价或首轮弹卡后立即离开，警惕过早强索手机号',
                      },
                      {
                        key: 't2',
                        label: '第 2 轮答疑后流失',
                        value: uv.turnDepth.turn2,
                        color: '#F97316',
                        extra: '初步答疑结束未顺势抛出高价值钩子',
                      },
                      {
                        key: 't34',
                        label: '第 3–4 轮深聊流失',
                        value: uv.turnDepth.turn3To4,
                        color: '#7C5CFC',
                        extra: '已进入方案/细节深聊但临门一脚未转化',
                      },
                      {
                        key: 't5',
                        label: '≥5 轮久聊未转化',
                        value: uv.turnDepth.turn5Plus,
                        color: '#0F62FE',
                        extra: 'AI 答疑过满或缺少明确专家回电诊断收口',
                      },
                    ]}
                  />

                  <div className="od-entry-compare-grid">
                    {uv.entryComparison.map((ec) => (
                      <div key={ec.group} className="od-entry-compare-card">
                        <div className="od-entry-compare-top">
                          <span>{ec.label}</span>
                          <strong className="num">
                            {ec.unconvertedRatePct !== null ? `未留率 ${ec.unconvertedRatePct}%` : '暂无样本'}
                          </strong>
                        </div>
                        <div className="od-entry-compare-sub num">
                          未留资 {ec.unconvertedCount} 场 · 已留资 {ec.convertedCount} 场（共 {ec.engagedTotal} 场有效完结）
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 右栏：四大流失根因诊断处方 & 一键调优 + 近期样本直达 */}
                <div className="od-unconv-col">
                  <div className="od-unconv-sec-head">
                    <span>流失根因拆解与话术 / 流程调优处方</span>
                    <button
                      type="button"
                      className="od-text-link"
                      onClick={() =>
                        navigate(
                          `/prompts${selectedSiteId !== 'all' ? `?siteId=${encodeURIComponent(selectedSiteId)}` : ''}`,
                        )
                      }
                    >
                      <Sliders size={12} /> 提示词中心
                    </button>
                  </div>

                  <div className="od-reason-list">
                    {uv.reasons.map((r) => (
                      <div key={r.key} className="od-reason-card">
                        <div className="od-reason-top">
                          <div className="od-reason-title">
                            <i className="od-legend-dot" style={{ background: r.color }} />
                            <strong>{r.label}</strong>
                            <span className="num od-reason-count">
                              {r.count} 条 ({r.sharePct}%)
                            </span>
                          </div>
                          <div className="od-reason-actions">
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ height: 24, padding: '0 8px', fontSize: 11.5 }}
                              onClick={() => navigate(buildInboxUnconvLink(`unconverted_${r.key}`))}
                            >
                              回放 ({r.count})
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-soft"
                              style={{ height: 24, padding: '0 8px', fontSize: 11.5 }}
                              onClick={() => handleOptimizationAction(r)}
                            >
                              <Sparkles size={11} /> {r.actionLabel}
                            </button>
                          </div>
                        </div>
                        <div className="od-rank-track" style={{ height: 5 }}>
                          <div
                            className="od-rank-bar"
                            style={{
                              width: `${r.count > 0 ? Math.max(6, r.sharePct) : 0}%`,
                              background: r.color,
                            }}
                          />
                        </div>
                        <div className="od-reason-desc">{r.prescription}</div>
                      </div>
                    ))}
                  </div>

                  {uv.recentSamples.length > 0 ? (
                    <div className="od-unconv-samples">
                      <div className="od-unconv-sec-head" style={{ marginBottom: 6 }}>
                        <span>近期未留资会话样本</span>
                      </div>
                      <div className="od-sample-list">
                        {uv.recentSamples.slice(0, 3).map((smp) => (
                          <button
                            key={smp.id}
                            type="button"
                            className="od-sample-item"
                            onClick={() => navigate(buildInboxUnconvLink('unconverted', smp.id))}
                          >
                            <div className="od-sample-top">
                              <span className="od-sample-who">
                                <i className="dot" style={{ background: smp.siteColor, marginRight: 0 }} />
                                <strong>{smp.siteShortName}</strong>
                                <span>·</span>
                                <span>{smp.visitorName}</span>
                              </span>
                              <span className="od-sample-badges num">
                                <span className="badge badge-gray">{smp.visitorTurnCount} 轮</span>
                                <span className={`badge ${smp.leadCardShownCount > 0 ? 'badge-amber' : 'badge-purple'}`}>
                                  {smp.leadCardShownCount > 0 ? `弹卡 ${smp.leadCardShownCount} 次` : '未弹卡'}
                                </span>
                                <span className="badge badge-red">{smp.reasonLabel}</span>
                              </span>
                            </div>
                            <div className="od-sample-msg">
                              <span>末轮提问：{smp.lastVisitorMessage || smp.summary || '点击查看完整对话'}</span>
                              <em className="num">{formatCompactTime(smp.updatedAt)}</em>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="od-unconv-clean-banner">
                      <AlertCircle size={14} />
                      <span>当前时间窗口内暂无「聊完未留资」流失样本，可在「嵌入沙盒」发起多轮测试体验完整诊断链路。</span>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* ================================================================
           * 维度 07 / 08: AI 质检五维雷达图 + 意图/关键词/知识缺口三合一榜单
           * ================================================================ */}
          <section className="grid-2">
            <div className="panel od-viz-card">
              <div className="od-viz-head">
                <div>
                  <h3>
                    AI 质检五维能力雷达 · 已评估 {qr?.totalEvaluations ?? 0} 条会话
                  </h3>
                </div>
                <button type="button" className="od-text-link" onClick={() => navigate('/analytics')}>
                  质检中心 <ArrowUpRight size={13} />
                </button>
              </div>
              <div className="od-viz-body">
                <QaRadarSvg dimensions={qr?.dimensions || []} benchmark={qr?.benchmark ?? 80} />
                <div className="od-radar-scores">
                  {(qr?.dimensions || []).map((d) => (
                    <div key={d.key} className="od-radar-chip">
                      <span>{d.label}</span>
                      <strong
                        className="num"
                        style={{
                          color:
                            d.value === null
                              ? 'var(--color-faint)'
                              : d.value >= (qr?.benchmark ?? 80)
                                ? 'var(--status-green)'
                                : d.value >= 60
                                  ? 'var(--color-brand)'
                                  : 'var(--status-amber)',
                        }}
                      >
                        {d.value !== null ? d.value : '--'}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="panel od-viz-card">
              <div className="od-viz-head">
                <div>
                  <h3>访客意图 · 核心词命中 · 知识缺口排行</h3>
                </div>
                <div className="seg-tabs">
                  <button
                    type="button"
                    className={`seg-tab ${rankTab === 'intents' ? 'on' : ''}`}
                    onClick={() => setRankTab('intents')}
                  >
                    意图 ({rk?.intents.length ?? 0})
                  </button>
                  <button
                    type="button"
                    className={`seg-tab ${rankTab === 'keywords' ? 'on' : ''}`}
                    onClick={() => setRankTab('keywords')}
                  >
                    关键词 ({rk?.keywords.length ?? 0})
                  </button>
                  <button
                    type="button"
                    className={`seg-tab ${rankTab === 'gaps' ? 'on' : ''}`}
                    onClick={() => setRankTab('gaps')}
                  >
                    缺口 ({rk?.knowledgeGaps.length ?? 0})
                  </button>
                </div>
              </div>
              <div className="od-viz-body">
                {rk && (
                  <RankedInteractiveList
                    tab={rankTab}
                    rankings={rk}
                    onNavigate={(p) => navigate(p)}
                  />
                )}
              </div>
            </div>
          </section>

          {/* ================================================================
           * 维度 09 / 10: 知识库与 FAQ 就绪华夫图 + AI 能力中台 8 大场景路由监控
           * ================================================================ */}
          <section className="grid-2">
            <div className="panel od-viz-card">
              <div className="od-viz-head">
                <div>
                  <h3>{waffleHeading}</h3>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button type="button" className="od-text-link" onClick={() => navigate('/knowledge')}>
                    <BookOpen size={13} /> 知识库
                  </button>
                  {!hideFaqTab && (
                    <button type="button" className="od-text-link" onClick={() => navigate('/faqs')}>
                      FAQ 中心
                    </button>
                  )}
                </div>
              </div>
              <div className="od-viz-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <WaffleGridSvg
                  pct={kr?.waffleReadinessPct ?? 0}
                  primaryColor="#0F62FE"
                  label={waffleLabel}
                  subLabel={`已发布 FAQ ${kr?.faqStatus.published ?? 0} 篇 · 待审核 ${sc?.pendingFaqReviews ?? 0} 项 · 候选草稿 ${sc?.faqDrafts ?? 0} 篇`}
                />
                <Stacked100Bar
                  title="知识源类型构成"
                  segments={
                    kbTypeSegments.length > 0
                      ? kbTypeSegments
                      : [{ key: 'none', label: '暂无知识源', value: 0, color: '#CBD5E1' }]
                  }
                  unit="个"
                />
                <div className="od-stat-strip-4">
                  <div className="od-stat-cell">
                    <span>FAQ 公开浏览</span>
                    <strong className="num">{kr?.faqStatus.totalViews ?? 0}</strong>
                  </div>
                  <div className="od-stat-cell">
                    <span>帮助有用率</span>
                    <strong className="num">
                      {kr?.faqStatus.helpfulRatePct !== null && kr?.faqStatus.helpfulRatePct !== undefined
                        ? `${kr.faqStatus.helpfulRatePct}%`
                        : '--'}
                    </strong>
                  </div>
                  <div className="od-stat-cell">
                    <span>向量化完成</span>
                    <strong className="num">
                      {kr?.embeddingPct !== null && kr?.embeddingPct !== undefined
                        ? `${kr.embeddingPct}%`
                        : '--'}
                    </strong>
                  </div>
                  <div className="od-stat-cell">
                    <span>知识源就绪</span>
                    <strong className="num">
                      {kr?.syncedKbSources ?? 0}/{kr?.totalKbSources ?? 0}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            <div className="panel od-viz-card">
              <div className="od-viz-head">
                <div>
                  <h3>
                    AI 能力中台 · {ac?.configuredRoutes ?? 0}/{ac?.totalRoutes ?? 8} 个场景已配置模型路由
                  </h3>
                </div>
                <button type="button" className="od-text-link" onClick={() => navigate('/ai-providers')}>
                  <Cpu size={13} /> 模型配置
                </button>
              </div>
              <div className="od-viz-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <AiSceneMatrixList routes={ac?.sceneRoutes || []} range={range} />
                <div className="od-stat-strip-4">
                  <div className="od-stat-cell">
                    <span>在线供应商</span>
                    <strong className="num">
                      {ac?.providers.healthy ?? 0}/{ac?.providers.enabled ?? 0}
                    </strong>
                  </div>
                  <div className="od-stat-cell">
                    <span>调用成功率</span>
                    <strong className="num">
                      {ac?.usageSummary.successRatePct !== null &&
                      ac?.usageSummary.successRatePct !== undefined
                        ? `${ac.usageSummary.successRatePct}%`
                        : '--'}
                    </strong>
                  </div>
                  <div className="od-stat-cell">
                    <span>AOP 业务流程</span>
                    <strong className="num">
                      {ac?.procedures.enabled ?? 0}/{ac?.procedures.total ?? 0}
                    </strong>
                  </div>
                  <div className="od-stat-cell">
                    <span>MCP / 连接器</span>
                    <strong className="num">
                      {ac?.connectors.enabled ?? 0}/{ac?.connectors.total ?? 0}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ================================================================
           * 维度 11 / 12: 近 7 日时段活跃热力矩阵 + 系统底座与近期审计发布动态
           * ================================================================ */}
          <section className="od-grid-main-side">
            <div className="panel od-viz-card">
              <div className="od-viz-head">
                <div>
                  <h3>近 7 日 × 6 时段消息与会话活跃热力矩阵</h3>
                </div>
                <span className="badge badge-blue">
                  <Activity size={12} /> 实时热度
                </span>
              </div>
              <div className="od-viz-body">
                {hm && (
                  <ActivityHeatmapSvg
                    slotLabels={hm.slotLabels}
                    maxValue={hm.maxValue}
                    rows={hm.rows}
                  />
                )}
              </div>
            </div>

            <div className="panel od-viz-card">
              <div className="od-viz-head">
                <div>
                  <h3>运维发布与审计脉搏</h3>
                </div>
                <button
                  type="button"
                  className="od-text-link"
                  onClick={() => navigate(isAgent ? '/users' : '/cli')}
                >
                  <Terminal size={13} /> {isAgent ? '系统运维' : 'CLI 发布'}
                </button>
              </div>
              <div className="od-viz-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="od-pulse-chips">
                  <span className="od-pulse-chip">
                    <ShieldCheck size={13} />
                    管理员 <strong className="num">{sp?.adminUsersActive ?? 0}</strong>/{sp?.adminUsersTotal ?? 0}
                  </span>
                  <span className="od-pulse-chip">
                    <Terminal size={13} />
                    CLI 设备 <strong className="num">{sp?.cliDevicesActive ?? 0}</strong>
                  </span>
                  {(sp?.activeReleases || []).map((rel) => (
                    <span key={`${rel.target}-${rel.releaseNo}`} className="od-pulse-chip blue">
                      <Layers size={12} />
                      {rel.target} <code className="num">{rel.releaseNo}</code>
                    </span>
                  ))}
                </div>

                <div className="od-audit-feed">
                  {(sp?.recentAudits || []).map((log) => (
                    <div key={log.id} className="od-audit-item">
                      <span className="od-audit-dot" />
                      <div className="od-audit-main">
                        <div className="od-audit-summary">{log.summary || log.action}</div>
                        <div className="od-audit-meta">
                          <span>{log.actorLabel}</span>
                          <span>·</span>
                          <code>{log.action}</code>
                          <span className="num" style={{ marginLeft: 'auto' }}>
                            {formatCompactTime(log.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                  {(!sp || sp.recentAudits.length === 0) && (
                    <div className="od-viz-empty" style={{ padding: 18 }}>
                      暂无近期审计操作记录
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* ================================================================
           * 底部运行台账: 接入站点多维运行台账
           * ================================================================ */}
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>接入站点运行台账</h2>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {data.sites.length === 0 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    disabled={initDemoMutation.isPending}
                    onClick={() => initDemoMutation.mutate()}
                  >
                    <Sparkles size={13} /> {initDemoMutation.isPending ? '初始化中…' : '一键加载示例站点'}
                  </button>
                )}
                <button type="button" className="btn btn-sm" onClick={() => navigate('/sites')}>
                  管理全部站点
                </button>
              </div>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>站点名称 / 模式</th>
                  <th>主域名与 Site Key</th>
                  <th>会话 / 待接管</th>
                  <th>留资 / 聊完未留</th>
                  <th>AI 解决率</th>
                  <th>综合分</th>
                  <th>状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {data.sites.map((s) => {
                  const modeMeta = CHAT_MODE_META[s.chatMode || 'hybrid'] || CHAT_MODE_META.hybrid;
                  return (
                    <tr key={s.id}>
                      <td>
                        <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <i className="dot" style={{ background: s.themeColor, marginRight: 0 }} />
                          <span>{s.name}</span>
                          <span className={`badge ${modeMeta.cls}`}>{modeMeta.label}</span>
                          {s.isDemo && <span className="badge badge-amber">示例</span>}
                        </div>
                      </td>
                      <td>
                        <div style={{ color: 'var(--color-sub)', fontSize: 12 }}>{s.domain || '--'}</div>
                        <code style={{ fontSize: 11, color: 'var(--color-faint)' }}>{s.siteKey}</code>
                      </td>
                      <td className="num">
                        <strong>{s.liveConversations}</strong> 条
                        {s.pendingCount > 0 && (
                          <span className="badge badge-amber" style={{ marginLeft: 6 }}>
                            {s.pendingCount} 待接管
                          </span>
                        )}
                      </td>
                      <td className="num">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span>
                            <strong>{s.leadsCount ?? 0}</strong> 留资
                          </span>
                          {(s.unconvertedCount ?? 0) > 0 ? (
                            <button
                              type="button"
                              className="badge badge-amber"
                              style={{ border: 'none', cursor: 'pointer' }}
                              title="点击查看该站点「聊完但未留资」会话明细"
                              onClick={() => navigateWithSite('/inbox?leadFilter=unconverted', s.id)}
                            >
                              {s.unconvertedCount} 未留
                            </button>
                          ) : (
                            <span style={{ color: 'var(--color-faint)', fontSize: 11.5 }}>0 未留</span>
                          )}
                        </div>
                        {s.convConversionRatePct !== null && s.convConversionRatePct !== undefined && (
                          <div style={{ fontSize: 11, color: 'var(--color-sub)', marginTop: 2 }}>
                            有效对话转化 {s.convConversionRatePct}%
                          </div>
                        )}
                      </td>
                      <td className="num">
                        {s.hasConversations === false ? (
                          <span style={{ color: 'var(--color-faint)' }}>--</span>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 110 }}>
                            <div className="prog" style={{ flex: 1 }}>
                              <i style={{ width: `${s.aiRate}%`, background: s.themeColor }} />
                            </div>
                            <strong style={{ width: 38, textAlign: 'right' }}>{s.aiRate}%</strong>
                          </div>
                        )}
                      </td>
                      <td className="num">
                        {s.healthScore !== null && s.healthScore !== undefined ? (
                          <span
                            className={`badge ${
                              s.healthScore >= 85
                                ? 'badge-blue'
                                : s.healthScore >= 70
                                  ? 'badge-green'
                                  : 'badge-amber'
                            }`}
                          >
                            {s.healthScore} 分
                          </span>
                        ) : (
                          <span className="badge badge-gray">待采集</span>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${s.status === 'active' ? 'badge-green' : 'badge-gray'}`}>
                          {s.status === 'active' ? '在线运行' : '已暂停'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {selectedSite?.id !== s.id ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-soft"
                              onClick={() => setSelectedSiteId(s.id)}
                            >
                              聚焦视角
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setSelectedSiteId('all')}
                            >
                              看全部
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => navigateWithSite('/sandbox', s.id)}
                          >
                            沙盒测试
                          </button>
                          <a
                            href={`/widget/preview.html?siteKey=${encodeURIComponent(s.siteKey)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-sm"
                            style={{ textDecoration: 'none' }}
                          >
                            <ExternalLink size={12} /> 体验对话
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {data.sites.length === 0 && (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--color-faint)' }}>
                      暂无接入站点 · 点击右上角「管理全部站点」添加您的第一个业务网站
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </Layout>
  );
}

export function OverviewPage() {
  return (
    <ChartTooltipProvider>
      <OverviewContent />
    </ChartTooltipProvider>
  );
}

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, KeyRound, Plus, Save, ShieldAlert, Trash2 } from 'lucide-react';
import { Layout } from '../components/Layout';
import { AiPolicy, apiFetch, ConnectorItem, ProcedureItem, ScopeMode } from '../lib/api';
import { useSiteContext } from '../context/SiteContext';

export function AiOpsPage() {
  const queryClient = useQueryClient();
  const { sites, selectedSiteId } = useSiteContext();
  const [tab, setTab] = useState<'procedures' | 'guardrails' | 'connectors'>('procedures');
  const [scopeMode, setScopeMode] = useState<ScopeMode>('effective');
  const [toast, setToast] = useState('');

  // Guardrail form
  const [routerModel, setRouterModel] = useState('');
  const [reasonerModel, setReasonerModel] = useState('');
  const [confidenceThreshold, setConfidenceThreshold] = useState(72);
  const [refundCapCny, setRefundCapCny] = useState(500);
  const [supervisorEnabled, setSupervisorEnabled] = useState(true);

  // Create procedure modal
  const [showProcModal, setShowProcModal] = useState(false);
  const [procName, setProcName] = useState('');
  const [procSiteScope, setProcSiteScope] = useState<string>('all');
  const [procTrigger, setProcTrigger] = useState('');
  const [procSteps, setProcSteps] = useState('');
  const [procGuardrail, setProcGuardrail] = useState('');
  const [procRequireAuth, setProcRequireAuth] = useState(false);

  // Create connector modal
  const [showConnModal, setShowConnModal] = useState(false);
  const [connName, setConnName] = useState('');
  const [connType, setConnType] = useState<'mcp' | 'rest'>('rest');
  const [connSiteScope, setConnSiteScope] = useState<string>('all');
  const [connEndpoint, setConnEndpoint] = useState('');
  const [connAuth, setConnAuth] = useState('Bearer Token');
  const [connDesc, setConnDesc] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2200);
  };

  const { data: policyData } = useQuery({
    queryKey: ['ai-policy'],
    queryFn: () => apiFetch<{ policy: AiPolicy }>('/api/v1/ai/policy'),
  });

  const scopeQuery =
    selectedSiteId !== 'all'
      ? `?siteId=${encodeURIComponent(selectedSiteId)}&scopeMode=${scopeMode}`
      : '';

  const { data: procData } = useQuery({
    queryKey: ['procedures', selectedSiteId, scopeMode],
    queryFn: () => apiFetch<{ items: ProcedureItem[] }>(`/api/v1/procedures${scopeQuery}`),
  });

  const { data: connData } = useQuery({
    queryKey: ['connectors', selectedSiteId, scopeMode],
    queryFn: () => apiFetch<{ items: ConnectorItem[] }>(`/api/v1/connectors${scopeQuery}`),
  });

  useEffect(() => {
    if (policyData?.policy) {
      setRouterModel(policyData.policy.routerModel);
      setReasonerModel(policyData.policy.reasonerModel);
      setConfidenceThreshold(policyData.policy.confidenceThreshold);
      setRefundCapCny(policyData.policy.refundCapCny);
      setSupervisorEnabled(policyData.policy.supervisorEnabled);
    }
  }, [policyData]);

  const savePolicyMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/ai/policy', {
        method: 'PATCH',
        body: JSON.stringify({
          routerModel,
          reasonerModel,
          confidenceThreshold,
          refundCapCny,
          supervisorEnabled,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ai-policy'] });
      showToast('AI 模型路由与护栏策略已生效');
    },
  });

  const toggleProcMutation = useMutation({
    mutationFn: (p: ProcedureItem) =>
      apiFetch(`/api/v1/procedures/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !p.enabled }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['procedures'] });
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      showToast('AOP 流程状态已更新');
    },
  });

  const createProcMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/procedures', {
        method: 'POST',
        body: JSON.stringify({
          name: procName.trim(),
          siteIds: procSiteScope === 'all' ? [] : [procSiteScope],
          requireAuth: procRequireAuth,
          triggerDesc: procTrigger.trim(),
          stepsMd: procSteps.trim(),
          guardrailSummary: procGuardrail.trim() || '低置信度自动转人工',
        }),
      }),
    onSuccess: () => {
      setShowProcModal(false);
      setProcName('');
      setProcTrigger('');
      setProcSteps('');
      setProcGuardrail('');
      queryClient.invalidateQueries({ queryKey: ['procedures'] });
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      showToast('新 AOP 业务流程已创建');
    },
  });

  const updateProcScopeMutation = useMutation({
    mutationFn: ({ id, siteIds }: { id: string; siteIds: string[] }) =>
      apiFetch(`/api/v1/procedures/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ siteIds }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['procedures'] });
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
      showToast('流程归属站点已更新');
    },
  });

  const deleteProcMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/procedures/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['procedures'] });
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      showToast('AOP 流程已删除');
    },
  });

  const createConnMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/connectors', {
        method: 'POST',
        body: JSON.stringify({
          name: connName.trim(),
          type: connType,
          siteIds: connSiteScope === 'all' ? [] : [connSiteScope],
          endpoint: connEndpoint.trim(),
          authConfig: connAuth.trim(),
          description: connDesc.trim(),
        }),
      }),
    onSuccess: () => {
      setShowConnModal(false);
      setConnName('');
      setConnEndpoint('');
      setConnDesc('');
      queryClient.invalidateQueries({ queryKey: ['connectors'] });
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      showToast('外部工具连接器已创建');
    },
  });

  const updateConnScopeMutation = useMutation({
    mutationFn: ({ id, siteIds }: { id: string; siteIds: string[] }) =>
      apiFetch(`/api/v1/connectors/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ siteIds }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['connectors'] });
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      showToast('连接器归属站点已更新');
    },
  });

  const deleteConnMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/connectors/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['connectors'] });
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      showToast('外部工具连接器已删除');
    },
  });

  const testConnMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{
        ok: boolean;
        name: string;
        latencyMs: number;
        httpStatus?: number | null;
        health: string;
        error?: string | null;
      }>(`/api/v1/connectors/${id}/test`, {
        method: 'POST',
        body: '{}',
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['connectors'] });
      if (res.ok) {
        showToast(
          `${res.name} 探活成功 · HTTP ${res.httpStatus ?? 200} · ${res.latencyMs}ms${res.error ? `（${res.error}）` : ''}`,
        );
      } else {
        showToast(`${res.name} 探活失败 (${res.latencyMs}ms)：${res.error || '不可达'}`);
      }
    },
    onError: (err: Error) => showToast(`探活请求失败：${err.message}`),
  });

  return (
    <Layout
      toolbarActions={
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="seg-tabs">
            <button type="button" className={`seg-tab ${tab === 'procedures' ? 'on' : ''}`} onClick={() => setTab('procedures')}>
              AOP 业务流程 ({procData?.items.length || 0})
            </button>
            <button type="button" className={`seg-tab ${tab === 'guardrails' ? 'on' : ''}`} onClick={() => setTab('guardrails')}>
              安全护栏阈值
            </button>
            <button type="button" className={`seg-tab ${tab === 'connectors' ? 'on' : ''}`} onClick={() => setTab('connectors')}>
              MCP / REST 连接器 ({connData?.items.length || 0})
            </button>
          </div>
          {tab === 'procedures' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setProcSiteScope(selectedSiteId);
                setShowProcModal(true);
              }}
            >
              <Plus size={15} /> 新建 AOP 流程
            </button>
          )}
          {tab === 'connectors' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setConnSiteScope(selectedSiteId);
                setShowConnModal(true);
              }}
            >
              <Plus size={15} /> 注册连接器
            </button>
          )}
        </div>
      }
    >
      {selectedSiteId !== 'all' && tab !== 'guardrails' && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          <span style={{ fontSize: 12, color: 'var(--color-sub)' }}>站点作用域：</span>
          <div className="scope-pills">
            {(
              [
                ['effective', '全部生效（本站+全局）'],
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
        </div>
      )}

      {tab === 'procedures' && (
        (procData?.items || []).length === 0 ? (
          <section className="panel">
            <div className="panel-body" style={{ textAlign: 'center', padding: '42px 20px', color: 'var(--color-sub)' }}>
              <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--color-ink)', marginBottom: 6 }}>
                尚未配置 AOP 自然语言业务流程
              </div>
              <div style={{ fontSize: 12.5, marginBottom: 14 }}>
                通过自然语言定义触发条件、执行步骤与护栏红线，AI 客服将自动按流程调度业务工具与人工审批。
              </div>
              <button type="button" className="btn btn-primary" onClick={() => setShowProcModal(true)}>
                <Plus size={14} /> 新建第一条 AOP 流程
              </button>
            </div>
          </section>
        ) : (
        <div className="grid-2">
          {(procData?.items || []).map((p) => (
            <section key={p.id} className="panel">
              <div className="panel-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <h3>{p.name}</h3>
                  {p.siteIds.length === 0 ? (
                    <span className="badge badge-gray">全局通用</span>
                  ) : (
                    p.siteNames.map((sn) => (
                      <span key={sn} className="badge badge-blue">
                        {sn}
                      </span>
                    ))
                  )}
                  {p.requireAuth && <span className="badge badge-purple">需 HMAC 认证</span>}
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <select
                    className="select"
                    style={{ height: 28, fontSize: 11.5, padding: '0 30px 0 8px', width: 'auto', minWidth: 112 }}
                    title="切换该流程的生效站点归属"
                    value={
                      p.siteIds.length === 0
                        ? 'all'
                        : p.siteIds.length > 1
                          ? '__multi__'
                          : p.siteIds[0]
                    }
                    onChange={(e) => {
                      if (e.target.value === '__multi__') return;
                      updateProcScopeMutation.mutate({
                        id: p.id,
                        siteIds: e.target.value === 'all' ? [] : [e.target.value],
                      });
                    }}
                  >
                    {p.siteIds.length > 1 && (
                      <option value="__multi__" disabled>
                        多站点 ({p.siteIds.length})
                      </option>
                    )}
                    <option value="all">全局通用</option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        仅 {s.shortName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className={`btn btn-sm ${p.enabled ? 'btn-soft' : ''}`}
                    onClick={() => toggleProcMutation.mutate(p)}
                  >
                    {p.enabled ? '运行中' : '已停用'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => deleteProcMutation.mutate(p.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
              <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 12, color: 'var(--color-sub)' }}>
                  <strong>触发条件：</strong>
                  {p.triggerDesc}
                </div>
                <pre
                  style={{
                    margin: 0,
                    whiteSpace: 'pre-wrap',
                    background: 'var(--color-wash)',
                    padding: 10,
                    borderRadius: 8,
                    fontSize: 12,
                    fontFamily: 'inherit',
                  }}
                >
                  {p.stepsMd}
                </pre>
                {p.guardrailSummary && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--status-amber)' }}>
                    <ShieldAlert size={14} /> 护栏：{p.guardrailSummary}
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {p.toolNames.map((t) => (
                      <span key={t} className="badge badge-purple">
                        {t}
                      </span>
                    ))}
                  </div>
                  <span className="num" style={{ color: 'var(--color-faint)' }}>
                    近 7 日命中 {p.hitCount} 次
                  </span>
                </div>
              </div>
            </section>
          ))}
        </div>
        )
      )}

      {tab === 'guardrails' && (
        <section className="panel">
          <div className="panel-head">
            <h2>Supervisor 安全护栏与转人工阈值</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <Link to="/ai-providers" className="btn btn-sm btn-soft" style={{ textDecoration: 'none' }}>
                <KeyRound size={13} /> 配置真实 AI API 与 7 场景路由
              </Link>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={savePolicyMutation.isPending}
                onClick={() => savePolicyMutation.mutate()}
              >
                <Save size={14} /> 保存并即时生效
              </button>
            </div>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="grid-2">
              <div>
                <label className="field-label">意图路由与情绪识别模型（Fast LLM）</label>
                <input className="input" value={routerModel} onChange={(e) => setRouterModel(e.target.value)} />
              </div>
              <div>
                <label className="field-label">主推理与工具调用模型（Reasoner LLM）</label>
                <input className="input" value={reasonerModel} onChange={(e) => setReasonerModel(e.target.value)} />
              </div>
            </div>
            <div className="grid-2">
              <div>
                <label className="field-label">
                  RAG 置信度最低阈值：<strong className="num">{confidenceThreshold}%</strong>（低于此值触发转人工）
                </label>
                <input
                  type="range"
                  min={40}
                  max={95}
                  value={confidenceThreshold}
                  onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <label className="field-label">AI 自动减免 / 退款金额红线（人民币元）</label>
                <input
                  className="input num"
                  type="number"
                  value={refundCapCny}
                  onChange={(e) => setRefundCapCny(Number(e.target.value))}
                />
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 500 }}>
              <input
                type="checkbox"
                checked={supervisorEnabled}
                onChange={(e) => setSupervisorEnabled(e.target.checked)}
              />
              开启 Supervisor 输出护栏（拦截越权金额承诺、内部密钥泄露与低置信度幻觉）
            </label>
          </div>
        </section>
      )}

      {tab === 'connectors' && (
        <section className="panel">
          <table className="data-table">
            <thead>
              <tr>
                <th>工具名称</th>
                <th>归属站点</th>
                <th>协议</th>
                <th>Endpoint</th>
                <th>鉴权方式</th>
                <th>延迟 / 调用</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {(connData?.items || []).map((c) => (
                <tr key={c.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{c.name}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--color-faint)' }}>{c.description}</div>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {!c.siteIds || c.siteIds.length === 0 ? (
                          <span className="badge badge-gray">全局通用</span>
                        ) : (
                          (c.siteNames || c.siteIds).map((sn) => (
                            <span key={sn} className="badge badge-blue">
                              {sn}
                            </span>
                          ))
                        )}
                      </div>
                      <select
                        className="select"
                        style={{ height: 26, fontSize: 11, padding: '0 30px 0 8px', width: 'auto', minWidth: 116 }}
                        title="调整该连接器生效站点范围"
                        value={
                          !c.siteIds || c.siteIds.length === 0
                            ? 'all'
                            : c.siteIds.length > 1
                              ? '__multi__'
                              : c.siteIds[0]
                        }
                        onChange={(e) => {
                          if (e.target.value === '__multi__') return;
                          updateConnScopeMutation.mutate({
                            id: c.id,
                            siteIds: e.target.value === 'all' ? [] : [e.target.value],
                          });
                        }}
                      >
                        {c.siteIds && c.siteIds.length > 1 && (
                          <option value="__multi__" disabled>
                            多站点 ({c.siteIds.length})
                          </option>
                        )}
                        <option value="all">全局通用</option>
                        {sites.map((s) => (
                          <option key={s.id} value={s.id}>
                            仅 {s.shortName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </td>
                  <td>
                    <span className={`badge ${c.type === 'mcp' ? 'badge-purple' : 'badge-blue'}`}>
                      {c.protocolLabel}
                    </span>
                  </td>
                  <td style={{ maxWidth: 220, wordBreak: 'break-all' }}>
                    <code style={{ fontSize: 11.5 }}>{c.endpoint}</code>
                  </td>
                  <td>{c.authConfig}</td>
                  <td className="num">
                    {c.latencyMs !== null ? `${c.latencyMs}ms` : '未测试'} · {c.callsToday} 次
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        c.health === 'healthy'
                          ? 'badge-green'
                          : c.health === 'degraded'
                            ? 'badge-amber'
                            : c.health === 'unreachable'
                              ? 'badge-red'
                              : 'badge-gray'
                      }`}
                    >
                      {c.health === 'healthy'
                        ? `健康${c.lastHttpStatus ? ` (${c.lastHttpStatus})` : ''}`
                        : c.health === 'degraded'
                          ? `异常${c.lastHttpStatus ? ` (${c.lastHttpStatus})` : ''}`
                          : c.health === 'unreachable'
                            ? '不可达'
                            : '未测试'}
                    </span>
                    {c.lastError && (
                      <div style={{ fontSize: 11, color: 'var(--color-faint)', marginTop: 2, maxWidth: 180 }}>
                        {c.lastError.slice(0, 50)}
                      </div>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={testConnMutation.isPending}
                        onClick={() => testConnMutation.mutate(c.id)}
                      >
                        <Activity size={13} /> 探活测试
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        title="删除连接器"
                        onClick={() => deleteConnMutation.mutate(c.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {(connData?.items || []).length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 32, color: 'var(--color-faint)' }}>
                    尚未注册 MCP / REST 业务工具连接器，点击右上角「注册连接器」接入真实订单、账单或 CRM 接口
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      {showProcModal && (
        <div className="modal-backdrop" onClick={() => setShowProcModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3>新建 AOP 自然语言业务流程</h3>
              <button type="button" className="btn btn-sm" onClick={() => setShowProcModal(false)}>
                关闭
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="grid-2">
                <div>
                  <label className="field-label">流程名称</label>
                  <input className="input" value={procName} onChange={(e) => setProcName(e.target.value)} placeholder="例如：企业开票资料核验与催办" />
                </div>
                <div>
                  <label className="field-label">生效站点范围</label>
                  <select className="select" value={procSiteScope} onChange={(e) => setProcSiteScope(e.target.value)}>
                    <option value="all">全部站点通用（含未来新增站点）</option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        仅 {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="field-label">自然语言触发条件</label>
                <input className="input" value={procTrigger} onChange={(e) => setProcTrigger(e.target.value)} placeholder="当客户询问开票进度或修改税号时触发" />
              </div>
              <div>
                <label className="field-label">执行步骤（Markdown）</label>
                <textarea className="textarea" rows={4} value={procSteps} onChange={(e) => setProcSteps(e.target.value)} placeholder="1. 校验登录态..." />
              </div>
              <div>
                <label className="field-label">安全护栏边界</label>
                <input className="input" value={procGuardrail} onChange={(e) => setProcGuardrail(e.target.value)} placeholder="涉及红冲重开需转财务人工审核" />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={procRequireAuth} onChange={(e) => setProcRequireAuth(e.target.checked)} />
                要求访客通过 HMAC-SHA256 认证后方可执行
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setShowProcModal(false)}>取消</button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!procName.trim() || !procTrigger.trim() || !procSteps.trim()}
                  onClick={() => createProcMutation.mutate()}
                >
                  保存流程
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showConnModal && (
        <div className="modal-backdrop" onClick={() => setShowConnModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3>注册外部工具连接器</h3>
              <button type="button" className="btn btn-sm" onClick={() => setShowConnModal(false)}>
                关闭
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="grid-2">
                <div>
                  <label className="field-label">工具标识名</label>
                  <input className="input" value={connName} onChange={(e) => setConnName(e.target.value)} placeholder="invoice_query_status" />
                </div>
                <div>
                  <label className="field-label">协议类型</label>
                  <select className="select" value={connType} onChange={(e) => setConnType(e.target.value as 'mcp' | 'rest')}>
                    <option value="rest">REST API</option>
                    <option value="mcp">MCP Server</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="field-label">生效站点范围</label>
                <select className="select" value={connSiteScope} onChange={(e) => setConnSiteScope(e.target.value)}>
                  <option value="all">全部站点通用（含未来新增站点）</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      仅 {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label">Endpoint 地址</label>
                <input className="input" value={connEndpoint} onChange={(e) => setConnEndpoint(e.target.value)} placeholder="https://internal.liekan.ai/v1/invoice" />
              </div>
              <div className="grid-2">
                <div>
                  <label className="field-label">鉴权方式</label>
                  <input className="input" value={connAuth} onChange={(e) => setConnAuth(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">用途描述</label>
                  <input className="input" value={connDesc} onChange={(e) => setConnDesc(e.target.value)} placeholder="查询企业专票开具状态" />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setShowConnModal(false)}>取消</button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!connName.trim() || !connEndpoint.trim()}
                  onClick={() => createConnMutation.mutate()}
                >
                  注册连接器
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

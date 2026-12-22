import { useEffect, useState } from 'react';
import { Code2, Play } from 'lucide-react';
import { apiRequest, formatDateTime, humanizeLabel } from '../lib/api';
import {
  EmptyState,
  ErrorBanner,
  FilterTabs,
  LoadingRows,
  NoticeBanner,
  PageHeading,
  PrimaryButton,
  SecondaryButton,
  StatusText,
  SuccessBanner,
} from '../components/SharedUI';
import type { AgentMeta, AgentRun, CaseRecord, StructuredFinding } from '../types/sentrix';

export function AiCommandPage({
  onNotify,
}: {
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState<string>('');
  const [agents, setAgents] = useState<AgentMeta[]>([]);
  const [selectedAgents, setSelectedAgents] = useState<Set<string>>(
    new Set(['intake_agent', 'triage_agent', 'evidence_agent', 'correlation_agent', 'contradiction_agent'])
  );
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [findings, setFindings] = useState<StructuredFinding[]>([]);
  const [tab, setTab] = useState<'agents' | 'queue' | 'history'>('agents');
  const [expandedJsonId, setExpandedJsonId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const loadData = async () => {
    try {
      const [invRes, caseRes] = await Promise.all([
        apiRequest<{ runs: AgentRun[]; findings: StructuredFinding[]; agents: AgentMeta[] }>('/api/v1/investigations'),
        apiRequest<{ cases: CaseRecord[] }>('/api/v1/cases'),
      ]);
      setRuns(invRes.runs);
      setFindings(invRes.findings);
      setAgents(invRes.agents);
      setCases(caseRes.cases);
      if (!selectedCaseId && caseRes.cases.length > 0) setSelectedCaseId(caseRes.cases[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load AI command center.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleAgent = (id: string) => {
    setSelectedAgents((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleRunWorkflow = async () => {
    if (!selectedCaseId) return;
    if (selectedAgents.size === 0) {
      setError('Select at least one agent to execute.');
      return;
    }
    setExecuting(true);
    setError('');
    setStatusMessage('');
    try {
      const res = await apiRequest<{
        runs: AgentRun[];
        findings: StructuredFinding[];
        errors: Array<{ agentId: string; error: string }>;
      }>(`/api/v1/cases/${selectedCaseId}/investigate`, {
        method: 'POST',
        body: JSON.stringify({ agentIds: [...selectedAgents] }),
      });
      const msg = `Completed ${res.runs.length} agent run(s) producing ${res.findings.length} finding(s) for review.${res.errors.length ? ` (${res.errors.length} failed)` : ''}`;
      setStatusMessage(msg);
      onNotify?.(msg, 'success');
      setTab('queue');
      await loadData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Agent workflow failed.';
      setError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setExecuting(false);
    }
  };

  const handleReview = async (id: string, reviewStatus: 'approved' | 'rejected' | 'needs_verification') => {
    try {
      await apiRequest(`/api/v1/findings/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ reviewStatus, reviewNote: 'Reviewed via AI Command Center' }),
      });
      onNotify?.(`Finding marked ${humanizeLabel(reviewStatus)}.`, 'success');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review update failed.');
    }
  };

  if (loading) return <LoadingRows count={8} />;
  const pendingCount = findings.filter((f) => f.reviewStatus === 'pending_review').length;

  return (
    <div className="space-y-5">
      <PageHeading
        title="AI Command Center"
        subtitle="Workflow monitor for the ten specialized investigation agents, execution history, structured JSON outputs, and human finding approvals."
      />

      <NoticeBanner
        title="Governance"
        message="All agent runs execute server-side on authorized case records only. Uploaded evidence is treated strictly as untrusted data. Confidence reflects model relevance estimate — never guilt."
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {statusMessage && <SuccessBanner message={statusMessage} onDismiss={() => setStatusMessage('')} />}

      <div className="bg-white border border-[#E2E6EA] rounded-md p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex-1 max-w-md">
          <label htmlFor="ai-case-select" className="block text-[12px] font-medium text-[#202C39] mb-1">
            Target Investigation Case
          </label>
          <select
            id="ai-case-select"
            value={selectedCaseId}
            onChange={(e) => setSelectedCaseId(e.target.value)}
            className="w-full bg-white border border-[#CBD5E1] rounded-md px-3 py-2 text-[13px] text-[#202C39]"
          >
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.caseNumber} — {c.title}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SecondaryButton onClick={() => setSelectedAgents(new Set(agents.map((a) => a.id)))}>
            Select All (10)
          </SecondaryButton>
          <SecondaryButton onClick={() => setSelectedAgents(new Set(['intake_agent', 'triage_agent', 'evidence_agent']))}>
            Core Triage (3)
          </SecondaryButton>
          <PrimaryButton onClick={handleRunWorkflow} disabled={executing || !selectedCaseId}>
            <Play className="w-3.5 h-3.5" />
            <span>{executing ? 'Running Workflow...' : `Run Selected (${selectedAgents.size})`}</span>
          </PrimaryButton>
        </div>
      </div>

      <FilterTabs
        items={[
          { key: 'agents', label: `Agent Registry (${agents.length})` },
          { key: 'queue', label: `Review Queue (${pendingCount})` },
          { key: 'history', label: `Execution History (${runs.length})` },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'agents' && (
        <div className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E6EA] bg-[#FAFBFC] text-[11px] font-semibold text-[#64748B]">
                <th className="py-2.5 px-4 w-12">Run</th>
                <th className="py-2.5 px-3">Agent Process</th>
                <th className="py-2.5 px-3">Responsibility</th>
                <th className="py-2.5 px-3">Last State</th>
                <th className="py-2.5 px-3 text-right">Findings</th>
                <th className="py-2.5 px-4 text-right">Last Completed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F3F5] text-[13px]">
              {agents.map((agent) => {
                const isSelected = selectedAgents.has(agent.id);
                const lastRun = runs.find((r) => r.agentId === agent.id);
                return (
                  <tr
                    key={agent.id}
                    onClick={() => toggleAgent(agent.id)}
                    className={`cursor-pointer transition-colors ${isSelected ? 'bg-[#F0F5FA]' : 'hover:bg-[#F5F7FA]'}`}
                  >
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}}
                        aria-label={`Select ${agent.name}`}
                        className="accent-[#2865A6] w-4 h-4 cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3 font-medium text-[#202C39] whitespace-nowrap">{agent.name}</td>
                    <td className="py-3 px-3 text-[12px] text-[#64748B] max-w-md">{agent.description}</td>
                    <td className="py-3 px-3">{lastRun ? <StatusText value={lastRun.status} /> : <span className="text-[12px] text-[#94A3B8]">Idle</span>}</td>
                    <td className="py-3 px-3 text-right font-mono text-[12px] text-[#202C39]">{lastRun ? lastRun.findingsCount : '—'}</td>
                    <td className="py-3 px-4 text-right font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                      {lastRun?.completedAt ? formatDateTime(lastRun.completedAt) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'queue' && (
        <div className="space-y-3">
          {findings.length === 0 ? (
            <EmptyState title="No findings awaiting review" description="Execute an agent workflow on a case to generate findings." />
          ) : (
            findings.map((f) => (
              <div key={f.id} className="bg-white border border-[#E2E6EA] rounded-md p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#64748B]">
                    <span className="font-semibold text-[#202C39]">{humanizeLabel(f.agentId)}</span>
                    <span>·</span>
                    <span className="font-mono text-[#2865A6]">{f.evidenceId}</span>
                    <span>·</span>
                    <span>{humanizeLabel(f.classification)}</span>
                    <span>·</span>
                    <span className="font-mono">Est. {Math.round(f.confidence * 100)}%</span>
                  </div>
                  <StatusText value={f.reviewStatus} />
                </div>
                <p className="mt-2 text-[13px] text-[#202C39] leading-relaxed">{f.finding}</p>
                <div className="mt-1.5 text-[11px] text-[#64748B]">
                  Source: {f.sourceLocation} · {formatDateTime(f.createdAt)}
                  {f.reviewerName ? ` · Decision by ${f.reviewerName}` : ''}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <SecondaryButton onClick={() => handleReview(f.id, 'approved')}>Approve</SecondaryButton>
                  <SecondaryButton onClick={() => handleReview(f.id, 'needs_verification')}>Needs Verification</SecondaryButton>
                  <SecondaryButton onClick={() => handleReview(f.id, 'rejected')}>Reject</SecondaryButton>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="space-y-3">
          {runs.map((r) => (
            <div key={r.id} className="bg-white border border-[#E2E6EA] rounded-md p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-semibold text-[#202C39]">{r.agentName}</div>
                  <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
                    {r.modelUsed} · Start: {formatDateTime(r.startedAt)} · {r.findingsCount} findings · {r.durationMs ? `${r.durationMs}ms` : '—'}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <StatusText value={r.status} />
                  {r.rawStructuredJson && (
                    <SecondaryButton onClick={() => setExpandedJsonId(expandedJsonId === r.id ? null : r.id)}>
                      <Code2 className="w-3.5 h-3.5" />
                      <span>{expandedJsonId === r.id ? 'Hide Output' : 'Inspect JSON'}</span>
                    </SecondaryButton>
                  )}
                </div>
              </div>
              {r.errorMessage && <div className="mt-2 text-[12px] text-[#B94D4D]">{r.errorMessage}</div>}
              {r.limitations.length > 0 && (
                <div className="mt-1.5 text-[12px] text-[#64748B]">Limitations: {r.limitations.join(' · ')}</div>
              )}
              {expandedJsonId === r.id && r.rawStructuredJson && (
                <pre className="mt-3 bg-[#F8FAFC] border border-[#E2E6EA] rounded-md p-3 text-[11px] font-mono text-[#202C39] overflow-x-auto max-h-72">
                  {JSON.stringify(r.rawStructuredJson, null, 2)}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

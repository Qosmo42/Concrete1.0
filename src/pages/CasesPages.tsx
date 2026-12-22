import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpDown, FileUp, Play, Plus, Search } from 'lucide-react';
import { apiRequest, fileToBase64, formatBytes, formatDateTime, formatInr, humanizeLabel } from '../lib/api';
import {
  EmptyState,
  ErrorBanner,
  FilterTabs,
  LoadingRows,
  MetricTile,
  PageHeading,
  PrimaryButton,
  SecondaryButton,
  StatusText,
  SuccessBanner,
} from '../components/SharedUI';
import type {
  AgentRun,
  AuditEvent,
  CaseRecord,
  ContradictionItem,
  EvidenceItem,
  FinancialTransaction,
  Indicator,
  LegalRequestRecord,
  PageId,
  ReportRecord,
  StructuredFinding,
  TaskRecord,
  ThreatIntelRecord,
  TimelineEvent,
} from '../types/sentrix';

type SortField = 'caseNumber' | 'title' | 'priority' | 'status' | 'reportedLossInr' | 'updatedAt';
const PRIORITY_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const PAGE_SIZE = 7;

export function CasesListPage({
  onOpenCase,
  onNavigate,
}: {
  onOpenCase: (caseId: string) => void;
  onNavigate: (page: PageId) => void;
}) {
  const [cases, setCases] = useState<CaseRecord[] | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [sortField, setSortField] = useState<SortField>('updatedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('q', search.trim());
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (priorityFilter !== 'all') params.set('priority', priorityFilter);
    apiRequest<{ cases: CaseRecord[] }>(`/api/v1/cases?${params.toString()}`)
      .then((res) => {
        setCases(res.cases);
        setPage(1);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load cases.'));
  }, [search, statusFilter, priorityFilter]);

  const sorted = useMemo(() => {
    if (!cases) return [];
    const copy = cases.slice();
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'priority') {
        cmp = (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
      } else if (sortField === 'reportedLossInr') {
        cmp = a.reportedLossInr - b.reportedLossInr;
      } else {
        cmp = String(a[sortField]).localeCompare(String(b[sortField]));
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [cases, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const paginated = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(field);
      setSortDir(field === 'priority' ? 'asc' : 'desc');
    }
  };

  return (
    <div>
      <PageHeading
        title="Case Management"
        subtitle="Search, sort, filter, and open cybercrime investigation files within your authorized agency scope."
        action={
          <PrimaryButton onClick={() => onNavigate('new-case')}>
            <Plus className="w-3.5 h-3.5" />
            <span>New Investigation</span>
          </PrimaryButton>
        }
      />
      {error && <ErrorBanner message={error} />}

      <div className="bg-white border border-[#E2E6EA] rounded-md p-3 mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by case ID, title, category, or narrative..."
            className="w-full bg-[#F5F6F7] border border-[#E2E6EA] rounded-md pl-9 pr-3 py-1.5 text-[13px] text-[#202C39] placeholder:text-[#64748B] focus:bg-white focus:border-[#2865A6]"
          />
        </div>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-white border border-[#CBD5E1] rounded-md px-3 py-1.5 text-[12px] text-[#202C39]"
        >
          <option value="all">All Statuses</option>
          <option value="open">Open</option>
          <option value="triage">Triage</option>
          <option value="under_investigation">Under Investigation</option>
          <option value="pending_review">Pending Review</option>
          <option value="report_draft">Report Draft</option>
          <option value="approved">Approved</option>
          <option value="closed">Closed</option>
        </select>
        <select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="bg-white border border-[#CBD5E1] rounded-md px-3 py-1.5 text-[12px] text-[#202C39]"
        >
          <option value="all">All Priorities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <span className="text-[12px] text-[#64748B] ml-auto">{sorted.length} record(s)</span>
      </div>

      {!cases ? (
        <LoadingRows count={6} />
      ) : sorted.length === 0 ? (
        <EmptyState
          title="No matching cases"
          description="Adjust your search criteria or register a new synthetic cybercrime investigation."
          action={<PrimaryButton onClick={() => onNavigate('new-case')}>New Investigation</PrimaryButton>}
        />
      ) : (
        <div className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E6EA] bg-[#FAFBFC] text-[11px] font-semibold text-[#64748B]">
                  <SortableTh label="Case ID" active={sortField === 'caseNumber'} onClick={() => toggleSort('caseNumber')} />
                  <SortableTh label="Title" active={sortField === 'title'} onClick={() => toggleSort('title')} />
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Assigned Investigator</th>
                  <SortableTh label="Priority" active={sortField === 'priority'} onClick={() => toggleSort('priority')} />
                  <SortableTh label="Status" active={sortField === 'status'} onClick={() => toggleSort('status')} />
                  <SortableTh label="Reported Loss" active={sortField === 'reportedLossInr'} onClick={() => toggleSort('reportedLossInr')} align="right" />
                  <SortableTh label="Updated" active={sortField === 'updatedAt'} onClick={() => toggleSort('updatedAt')} align="right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F3F5] text-[13px]">
                {paginated.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => onOpenCase(c.id)}
                    className="hover:bg-[#F5F7FA] transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono text-[12px] text-[#2865A6] whitespace-nowrap">{c.caseNumber}</td>
                    <td className="py-3 px-3 font-medium text-[#202C39] max-w-[260px] truncate">{c.title}</td>
                    <td className="py-3 px-3 text-[12px] text-[#64748B] whitespace-nowrap">{c.category}</td>
                    <td className="py-3 px-3 text-[12px] text-[#202C39] whitespace-nowrap">{c.assignedInvestigatorName}</td>
                    <td className="py-3 px-3"><StatusText value={c.priority} /></td>
                    <td className="py-3 px-3"><StatusText value={c.status} /></td>
                    <td className="py-3 px-3 text-right font-mono text-[12px] tabular-nums text-[#202C39] whitespace-nowrap">
                      {formatInr(c.reportedLossInr)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                      {formatDateTime(c.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 border-t border-[#E2E6EA] bg-[#FAFBFC] flex items-center justify-between text-[12px] text-[#64748B]">
            <span>
              Page <strong className="text-[#202C39]">{page}</strong> of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <SecondaryButton disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="py-1 px-2.5">
                Previous
              </SecondaryButton>
              <SecondaryButton disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="py-1 px-2.5">
                Next
              </SecondaryButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SortableTh({
  label,
  active,
  onClick,
  align = 'left',
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  align?: 'left' | 'right';
}) {
  return (
    <th className={`py-2.5 px-3 whitespace-nowrap ${align === 'right' ? 'text-right' : 'text-left'}`}>
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 cursor-pointer hover:text-[#202C39] ${
          active ? 'text-[#2865A6]' : 'text-[#64748B]'
        }`}
      >
        <span>{label}</span>
        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
      </button>
    </th>
  );
}

export function NewCasePage({
  onCreated,
  onCancel,
}: {
  onCreated: (caseId: string) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('UPI & Banking Phishing');
  const [priority, setPriority] = useState<'critical' | 'high' | 'medium' | 'low'>('high');
  const [reportedLossInr, setReportedLossInr] = useState('0');
  const [incidentDate, setIncidentDate] = useState('2026-12-20T10:00');
  const [incidentTimezone, setIncidentTimezone] = useState('IST (UTC+05:30)');
  const [complainantLabel, setComplainantLabel] = useState('Synthetic Complainant');
  const [complaintSummary, setComplaintSummary] = useState('');
  const [affectedSystems, setAffectedSystems] = useState('Mobile Banking App, UPI App');
  const [campaignTag, setCampaignTag] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ caseRecord: CaseRecord }>('/api/v1/cases', {
        method: 'POST',
        body: JSON.stringify({
          title,
          category,
          priority,
          reportedLossInr: Number(reportedLossInr) || 0,
          incidentDate,
          incidentTimezone,
          complainantLabel,
          complaintSummary,
          affectedSystems: affectedSystems.split(',').map((s) => s.trim()).filter(Boolean),
          campaignTag: campaignTag.trim() || undefined,
        }),
      });
      onCreated(res.caseRecord.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register case.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <PageHeading
        title="New Investigation"
        subtitle="Register a synthetic cybercrime complaint. Digital indicators (URLs, domains, phones, UPI handles, emails, IPs) are extracted deterministically on intake."
      />
      {error && <ErrorBanner message={error} />}

      <form onSubmit={handleSubmit} className="bg-white border border-[#E2E6EA] rounded-md divide-y divide-[#E2E6EA]">
        <div className="p-5 space-y-4">
          <h2 className="text-[13px] font-semibold text-[#202C39]">1. Case Classification</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="nc-title" className="block text-[12px] font-medium text-[#202C39] mb-1">Case Title</label>
              <input
                id="nc-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Synthetic Phishing Link & UPI Transfer Inquiry"
                className="w-full bg-white border border-[#CBD5E1] rounded-md px-3 py-2 text-[13px] text-[#202C39]"
              />
            </div>
            <div>
              <label htmlFor="nc-category" className="block text-[12px] font-medium text-[#202C39] mb-1">Category</label>
              <select
                id="nc-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-white border border-[#CBD5E1] rounded-md px-3 py-2 text-[13px] text-[#202C39]"
              >
                <option>UPI &amp; Banking Phishing</option>
                <option>Investment &amp; Task Fraud</option>
                <option>Impersonation &amp; Extortion</option>
                <option>Business Email Compromise</option>
                <option>Credential Theft</option>
                <option>Malware &amp; Account Takeover</option>
              </select>
            </div>
            <div>
              <label htmlFor="nc-priority" className="block text-[12px] font-medium text-[#202C39] mb-1">Priority</label>
              <select
                id="nc-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'critical' | 'high' | 'medium' | 'low')}
                className="w-full bg-white border border-[#CBD5E1] rounded-md px-3 py-2 text-[13px] text-[#202C39]"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <h2 className="text-[13px] font-semibold text-[#202C39]">2. Incident Details &amp; Reported Impact</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="nc-complainant" className="block text-[12px] font-medium text-[#202C39] mb-1">Complainant Label (Synthetic)</label>
              <input
                id="nc-complainant"
                required
                value={complainantLabel}
                onChange={(e) => setComplainantLabel(e.target.value)}
                className="w-full bg-white border border-[#CBD5E1] rounded-md px-3 py-2 text-[13px] text-[#202C39]"
              />
            </div>
            <div>
              <label htmlFor="nc-loss" className="block text-[12px] font-medium text-[#202C39] mb-1">Reported Loss (INR)</label>
              <input
                id="nc-loss"
                type="number"
                min="0"
                value={reportedLossInr}
                onChange={(e) => setReportedLossInr(e.target.value)}
                className="w-full bg-white border border-[#CBD5E1] rounded-md px-3 py-2 text-[13px] font-mono text-[#202C39]"
              />
            </div>
            <div>
              <label htmlFor="nc-date" className="block text-[12px] font-medium text-[#202C39] mb-1">Incident Date &amp; Time</label>
              <input
                id="nc-date"
                type="datetime-local"
                value={incidentDate}
                onChange={(e) => setIncidentDate(e.target.value)}
                className="w-full bg-white border border-[#CBD5E1] rounded-md px-3 py-2 text-[13px] font-mono text-[#202C39]"
              />
            </div>
            <div>
              <label htmlFor="nc-tz" className="block text-[12px] font-medium text-[#202C39] mb-1">Original Timezone</label>
              <input
                id="nc-tz"
                value={incidentTimezone}
                onChange={(e) => setIncidentTimezone(e.target.value)}
                className="w-full bg-white border border-[#CBD5E1] rounded-md px-3 py-2 text-[13px] text-[#202C39]"
              />
            </div>
          </div>
          <div>
            <label htmlFor="nc-summary" className="block text-[12px] font-medium text-[#202C39] mb-1">Complaint Narrative</label>
            <textarea
              id="nc-summary"
              required
              rows={5}
              value={complaintSummary}
              onChange={(e) => setComplaintSummary(e.target.value)}
              placeholder="Summarize the reported incident using fictional data only. Include synthetic URLs, emails, phone numbers, or UPI IDs for automatic parsing."
              className="w-full bg-white border border-[#CBD5E1] rounded-md px-3 py-2 text-[13px] text-[#202C39] leading-relaxed"
            />
          </div>
        </div>

        <div className="p-5 space-y-4">
          <h2 className="text-[13px] font-semibold text-[#202C39]">3. Technical Scope</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="nc-systems" className="block text-[12px] font-medium text-[#202C39] mb-1">Affected Systems (comma separated)</label>
              <input
                id="nc-systems"
                value={affectedSystems}
                onChange={(e) => setAffectedSystems(e.target.value)}
                className="w-full bg-white border border-[#CBD5E1] rounded-md px-3 py-2 text-[13px] text-[#202C39]"
              />
            </div>
            <div>
              <label htmlFor="nc-tag" className="block text-[12px] font-medium text-[#202C39] mb-1">Campaign Tag (optional)</label>
              <input
                id="nc-tag"
                value={campaignTag}
                onChange={(e) => setCampaignTag(e.target.value)}
                placeholder="e.g., KYC-EXPIRY-WAVE-12"
                className="w-full bg-white border border-[#CBD5E1] rounded-md px-3 py-2 text-[13px] font-mono text-[#202C39]"
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-[#FAFBFC] flex items-center justify-end gap-2.5">
          <SecondaryButton onClick={onCancel}>Cancel</SecondaryButton>
          <PrimaryButton type="submit" disabled={submitting}>
            {submitting ? 'Creating Case...' : 'Register Investigation'}
          </PrimaryButton>
        </div>
      </form>
    </div>
  );
}

interface CaseDetailBundle {
  caseRecord: CaseRecord;
  evidence: EvidenceItem[];
  indicators: Indicator[];
  transactions: FinancialTransaction[];
  threatIntel: ThreatIntelRecord[];
  timeline: TimelineEvent[];
  contradictions: ContradictionItem[];
  crossCaseOverlaps: Array<{ indicator: string; type: string; matchedCaseNumbers: string[] }>;
  agentRuns: AgentRun[];
  findings: StructuredFinding[];
  tasks: TaskRecord[];
  legalRequests: LegalRequestRecord[];
  reports: ReportRecord[];
}

type WorkspaceTab =
  | 'overview'
  | 'complaint'
  | 'evidence'
  | 'indicators'
  | 'relationships'
  | 'financial'
  | 'timeline'
  | 'findings'
  | 'tasks'
  | 'reports'
  | 'audit';

export function CaseWorkspacePage({
  caseId,
  onBack,
  onOpenEvidence,
  onNavigate,
  onNotify,
}: {
  caseId: string;
  onBack: () => void;
  onOpenEvidence: (evidenceId: string) => void;
  onNavigate: (page: PageId) => void;
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [bundle, setBundle] = useState<CaseDetailBundle | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [tab, setTab] = useState<WorkspaceTab>('overview');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [noteText, setNoteText] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [runningAgents, setRunningAgents] = useState(false);

  const load = () => {
    apiRequest<CaseDetailBundle>(`/api/v1/cases/${caseId}`)
      .then((res) => {
        setBundle(res);
        setError('');
        apiRequest<{ auditEvents: AuditEvent[] }>(`/api/v1/admin/audit?q=${encodeURIComponent(res.caseRecord.caseNumber)}`)
          .then((a) => setAuditEvents(a.auditEvents))
          .catch(() => {});
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load case workspace.'));
  };

  useEffect(() => {
    load();
  }, [caseId]);

  const handleUpload = async (file: File) => {
    setUploading(true);
    setError('');
    setInfo('');
    try {
      const base64Data = await fileToBase64(file);
      const ext = file.name.toLowerCase();
      const category = ext.endsWith('.csv')
        ? 'financial_csv'
        : ext.endsWith('.eml')
          ? 'email'
          : ext.endsWith('.json')
            ? 'log_json'
            : ext.endsWith('.png') || ext.endsWith('.jpg') || ext.endsWith('.jpeg')
              ? 'screenshot'
              : ext.endsWith('.txt')
                ? 'text_note'
                : 'document';
      const res = await apiRequest<{ evidence: EvidenceItem; indicatorCount: number }>(`/api/v1/cases/${caseId}/evidence`, {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
          category,
          sourceLabel: 'Case Workspace Upload',
        }),
      });
      const msg = `Preserved ${res.evidence.evidenceCode} (SHA-256 computed, ${res.indicatorCount} indicators extracted).`;
      setInfo(msg);
      onNotify?.(msg, 'success');
      load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleRunAgents = async () => {
    setRunningAgents(true);
    setError('');
    setInfo('');
    try {
      const res = await apiRequest<{ runs: AgentRun[]; findings: StructuredFinding[] }>(
        `/api/v1/cases/${caseId}/investigate`,
        {
          method: 'POST',
          body: JSON.stringify({
            agentIds: ['intake_agent', 'triage_agent', 'evidence_agent', 'correlation_agent', 'contradiction_agent'],
          }),
        }
      );
      const msg = `Completed ${res.runs.length} agent run(s) producing ${res.findings.length} finding(s) awaiting human review.`;
      setInfo(msg);
      onNotify?.(msg, 'success');
      setTab('findings');
      load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Multi-agent investigation failed.';
      setError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setRunningAgents(false);
    }
  };

  const handleReviewFinding = async (findingId: string, reviewStatus: 'approved' | 'rejected' | 'needs_verification') => {
    try {
      await apiRequest(`/api/v1/findings/${findingId}/review`, {
        method: 'POST',
        body: JSON.stringify({ reviewStatus, reviewNote: 'Reviewed from Case Workspace' }),
      });
      onNotify?.(`Finding marked ${humanizeLabel(reviewStatus)}.`, 'success');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review update failed.');
    }
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    try {
      await apiRequest(`/api/v1/cases/${caseId}/notes`, {
        method: 'POST',
        body: JSON.stringify({ content: noteText }),
      });
      setNoteText('');
      onNotify?.('Investigator note saved.', 'success');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save note.');
    }
  };

  const handleAddTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    try {
      await apiRequest('/api/v1/tasks', {
        method: 'POST',
        body: JSON.stringify({ caseId, title: newTaskTitle.trim(), priority: 'medium' }),
      });
      setNewTaskTitle('');
      onNotify?.('Task added to case.', 'success');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add task.');
    }
  };

  const handleGenerateReport = async () => {
    try {
      await apiRequest(`/api/v1/cases/${caseId}/reports`, {
        method: 'POST',
        body: JSON.stringify({ useAi: false }),
      });
      onNotify?.('Deterministic draft report created.', 'success');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create report.');
    }
  };

  const handleStatusChange = async (status: string) => {
    try {
      await apiRequest(`/api/v1/cases/${caseId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onNotify?.(`Case status updated to ${humanizeLabel(status)}.`, 'success');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  if (error && !bundle) return <ErrorBanner message={error} />;
  if (!bundle) return <LoadingRows count={8} />;

  const { caseRecord } = bundle;
  const txnTotal = bundle.transactions.reduce((acc, t) => acc + t.amountInr, 0);

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#64748B] hover:text-[#202C39] cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Cases</span>
      </button>

      {/* Case Header Card */}
      <div className="bg-white border border-[#E2E6EA] rounded-md p-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#64748B]">
              <span className="font-mono font-semibold text-[#2865A6]">{caseRecord.caseNumber}</span>
              <span>·</span>
              <span>{caseRecord.category}</span>
              <span>·</span>
              <span>Created {formatDateTime(caseRecord.createdAt)}</span>
              {caseRecord.campaignTag && (
                <>
                  <span>·</span>
                  <span className="font-mono text-[#202C39]">{caseRecord.campaignTag}</span>
                </>
              )}
            </div>
            <h1 className="mt-1.5 text-[21px] font-semibold text-[#202C39]">{caseRecord.title}</h1>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px]">
              <StatusText value={caseRecord.priority} />
              <StatusText value={caseRecord.status} />
              <span className="text-[#64748B]">
                Investigator: <strong className="font-medium text-[#202C39]">{caseRecord.assignedInvestigatorName}</strong>
              </span>
              <span className="text-[#64748B]">
                Supervisor: <strong className="font-medium text-[#202C39]">{caseRecord.supervisorName}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Update case status"
              value={caseRecord.status}
              onChange={(e) => handleStatusChange(e.target.value)}
              className="bg-white border border-[#CBD5E1] rounded-md px-3 py-2 text-[12px] text-[#202C39]"
            >
              <option value="open">Open</option>
              <option value="triage">Triage</option>
              <option value="under_investigation">Under Investigation</option>
              <option value="pending_review">Pending Review</option>
              <option value="report_draft">Report Draft</option>
              <option value="approved">Approved</option>
              <option value="closed">Closed</option>
            </select>
            <SecondaryButton onClick={() => onNavigate('reports')}>Open Reports</SecondaryButton>
            <PrimaryButton onClick={handleRunAgents} disabled={runningAgents}>
              <Play className="w-3.5 h-3.5" />
              <span>{runningAgents ? 'Running...' : 'Run AI Analysis'}</span>
            </PrimaryButton>
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {info && <SuccessBanner message={info} onDismiss={() => setInfo('')} />}

      {/* 11-Tab Navigation */}
      <FilterTabs<WorkspaceTab>
        items={[
          { key: 'overview', label: 'Overview' },
          { key: 'complaint', label: 'Complaint' },
          { key: 'evidence', label: `Evidence (${bundle.evidence.length})` },
          { key: 'indicators', label: `Extracted Indicators (${bundle.indicators.length})` },
          { key: 'relationships', label: `Identity Relationships (${bundle.crossCaseOverlaps.length})` },
          { key: 'financial', label: `Financial Analysis (${bundle.transactions.length})` },
          { key: 'timeline', label: `Timeline (${bundle.timeline.length})` },
          { key: 'findings', label: `AI Findings (${bundle.findings.length})` },
          { key: 'tasks', label: `Tasks & Approvals (${bundle.tasks.length})` },
          { key: 'reports', label: `Reports (${bundle.reports.length})` },
          { key: 'audit', label: 'Audit History' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <MetricTile label="Reported Loss" value={formatInr(caseRecord.reportedLossInr)} />
            <MetricTile label="Preserved Evidence" value={bundle.evidence.length} tone="success" />
            <MetricTile label="Extracted Indicators" value={bundle.indicators.length} tone="blue" />
            <MetricTile label="Open Gaps & Conflicts" value={bundle.contradictions.length} tone={bundle.contradictions.length > 0 ? 'warning' : 'default'} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <section className="lg:col-span-2 bg-white border border-[#E2E6EA] rounded-md p-5 space-y-4">
              <h2 className="text-[14px] font-semibold text-[#202C39]">Executive Case Brief</h2>
              <p className="text-[13px] text-[#202C39] leading-relaxed">{caseRecord.complaintSummary}</p>
              <div className="pt-4 border-t border-[#E2E6EA] grid sm:grid-cols-3 gap-3 text-[12px]">
                <div>
                  <div className="text-[#64748B]">Complainant</div>
                  <div className="font-medium text-[#202C39] mt-0.5">{caseRecord.complainantLabel}</div>
                </div>
                <div>
                  <div className="text-[#64748B]">Reported Incident Time</div>
                  <div className="font-mono text-[#202C39] mt-0.5">{caseRecord.incidentDate}</div>
                </div>
                <div>
                  <div className="text-[#64748B]">Affected Systems</div>
                  <div className="font-medium text-[#202C39] mt-0.5">{caseRecord.affectedSystems.join(', ') || '—'}</div>
                </div>
              </div>
            </section>

            <section className="bg-white border border-[#E2E6EA] rounded-md p-5">
              <h2 className="text-[14px] font-semibold text-[#202C39] mb-3">Contradictions &amp; Gaps</h2>
              {bundle.contradictions.length === 0 ? (
                <p className="text-[12px] text-[#64748B]">No open discrepancies flagged.</p>
              ) : (
                <div className="space-y-3">
                  {bundle.contradictions.map((c) => (
                    <div key={c.id} className="pb-3 border-b border-[#F1F3F5] last:border-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[12px] font-semibold text-[#202C39]">{c.title}</div>
                        <StatusText value={c.severity} />
                      </div>
                      <p className="text-[12px] text-[#64748B] mt-1 leading-relaxed">{c.verificationQuestion}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {tab === 'complaint' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white border border-[#E2E6EA] rounded-md p-5 space-y-4">
            <h2 className="text-[14px] font-semibold text-[#202C39]">Original Complaint Record (Reported Claims)</h2>
            <p className="text-[13px] text-[#202C39] leading-relaxed whitespace-pre-wrap">{caseRecord.complaintSummary}</p>
            <div className="pt-4 border-t border-[#E2E6EA] text-[12px] text-[#64748B]">
              Note: Complaint statements represent reported claims and are kept distinct from directly observed forensic artifacts.
            </div>
          </div>

          <div className="bg-white border border-[#E2E6EA] rounded-md p-5 space-y-4">
            <h2 className="text-[14px] font-semibold text-[#202C39]">Investigator Notes</h2>
            <form onSubmit={handleAddNote} className="space-y-2.5">
              <textarea
                rows={3}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Add structured handoff or verification note..."
                className="w-full bg-white border border-[#CBD5E1] rounded-md px-3 py-2 text-[13px] text-[#202C39]"
              />
              <PrimaryButton type="submit" className="w-full">Save Note</PrimaryButton>
            </form>
            <div className="divide-y divide-[#F1F3F5] pt-2">
              {caseRecord.notes.map((n) => (
                <div key={n.id} className="py-2.5">
                  <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                    <span className="font-medium text-[#202C39]">{n.authorName}</span>
                    <span className="font-mono">{formatDateTime(n.createdAt)}</span>
                  </div>
                  <p className="text-[12px] text-[#202C39] mt-1">{n.content}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'evidence' && (
        <div className="space-y-4">
          <div className="bg-white border border-dashed border-[#CBD5E1] rounded-md p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-[13px] font-semibold text-[#202C39]">Add Digital Evidence Artifact</div>
              <div className="text-[12px] text-[#64748B] mt-0.5">
                PNG, JPG, PDF, TXT, CSV, EML, JSON, WAV, MP3 (max 10 MB). Signature-checked and hashed on receipt.
              </div>
            </div>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#2865A6] text-white text-[12px] font-medium hover:bg-[#1F538C] cursor-pointer whitespace-nowrap">
              <FileUp className="w-3.5 h-3.5" />
              <span>{uploading ? 'Preserving...' : 'Upload Evidence'}</span>
              <input
                type="file"
                className="hidden"
                accept=".png,.jpg,.jpeg,.pdf,.txt,.csv,.eml,.json,.wav,.mp3"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUpload(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {bundle.evidence.length === 0 ? (
            <EmptyState title="No evidence attached" description="Upload a synthetic email, CSV statement, or screenshot." />
          ) : (
            <div className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E6EA] bg-[#FAFBFC] text-[11px] font-semibold text-[#64748B]">
                    <th className="py-2.5 px-4">Evidence ID</th>
                    <th className="py-2.5 px-3">File Name</th>
                    <th className="py-2.5 px-3">SHA-256 Digest</th>
                    <th className="py-2.5 px-3">Integrity</th>
                    <th className="py-2.5 px-4 text-right">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F3F5] text-[13px]">
                  {bundle.evidence.map((ev) => (
                    <tr key={ev.id} onClick={() => onOpenEvidence(ev.id)} className="hover:bg-[#F5F7FA] cursor-pointer">
                      <td className="py-2.5 px-4 font-mono text-[12px] text-[#2865A6] whitespace-nowrap">{ev.evidenceCode}</td>
                      <td className="py-2.5 px-3 font-medium text-[#202C39]">{ev.fileName}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-[#64748B]">{ev.sha256Original.slice(0, 22)}…</td>
                      <td className="py-2.5 px-3"><StatusText value={ev.verificationStatus} /></td>
                      <td className="py-2.5 px-4 text-right font-mono text-[12px] text-[#64748B]">{formatBytes(ev.sizeBytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'indicators' && (
        <div className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E6EA] bg-[#FAFBFC] text-[11px] font-semibold text-[#64748B]">
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-3">Normalized Indicator</th>
                <th className="py-2.5 px-3">Method</th>
                <th className="py-2.5 px-3">Source</th>
                <th className="py-2.5 px-4">Review Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F3F5] text-[12px]">
              {bundle.indicators.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-[#64748B]">No extracted indicators recorded.</td></tr>
              ) : (
                bundle.indicators.map((ind) => (
                  <tr key={ind.id}>
                    <td className="py-2.5 px-4 font-mono text-[#64748B] uppercase">{ind.type}</td>
                    <td className="py-2.5 px-3 font-mono text-[#202C39] break-all">{ind.normalizedValue}</td>
                    <td className="py-2.5 px-3 text-[#64748B]">{humanizeLabel(ind.discoveryMethod)}</td>
                    <td className="py-2.5 px-3 font-mono text-[#2865A6]">{ind.evidenceId}</td>
                    <td className="py-2.5 px-4"><StatusText value={ind.reviewStatus} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'relationships' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-[13px] text-[#64748B]">
              Normalized indicator overlaps detected within your authorized agency scope.
            </p>
            <SecondaryButton onClick={() => onNavigate('identity-graph')}>Open Full Relationship Graph</SecondaryButton>
          </div>
          {bundle.crossCaseOverlaps.length === 0 ? (
            <EmptyState title="No cross-case links detected" description="No repeated indicators connect this case to other cases in your agency." />
          ) : (
            <div className="bg-white border border-[#E2E6EA] rounded-md divide-y divide-[#F1F3F5]">
              {bundle.crossCaseOverlaps.map((o, i) => (
                <div key={i} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-[13px] font-medium text-[#2865A6] break-all">{o.indicator}</div>
                    <div className="text-[12px] text-[#64748B] mt-0.5">
                      Type: {o.type.toUpperCase()} · Matched cases: {o.matchedCaseNumbers.join(', ')}
                    </div>
                  </div>
                  <span className="text-[11px] text-[#64748B]">Shared indicator — requires corroboration</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'financial' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <MetricTile label="Transactions Supplied" value={bundle.transactions.length} />
            <MetricTile label="CSV Ledger Total" value={formatInr(txnTotal)} tone="blue" />
            <MetricTile label="Variance vs Complaint" value={formatInr(Math.abs(txnTotal - caseRecord.reportedLossInr))} tone={Math.abs(txnTotal - caseRecord.reportedLossInr) > 500 ? 'warning' : 'success'} />
          </div>
          {bundle.transactions.length === 0 ? (
            <EmptyState title="No transactions attached" description="Upload a synthetic bank CSV ledger in the Evidence tab or Financial Intelligence module." />
          ) : (
            <div className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E6EA] bg-[#FAFBFC] text-[11px] font-semibold text-[#64748B]">
                    <th className="py-2.5 px-4">UTR Reference</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Beneficiary</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F3F5] text-[12px]">
                  {bundle.transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2.5 px-4 font-mono text-[#2865A6]">{t.utrReference}</td>
                      <td className="py-2.5 px-3 font-mono text-[#64748B]">{t.transactionDate}</td>
                      <td className="py-2.5 px-3 font-mono text-[#202C39]">{t.beneficiaryUpi || t.beneficiaryAccount}</td>
                      <td className="py-2.5 px-3"><StatusText value={t.status} /></td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#202C39]">{formatInr(t.amountInr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'timeline' && (
        <div className="bg-white border border-[#E2E6EA] rounded-md divide-y divide-[#F1F3F5]">
          {bundle.timeline.length === 0 ? (
            <div className="p-6 text-[13px] text-[#64748B]">No timeline events recorded yet.</div>
          ) : (
            bundle.timeline.map((t) => (
              <div key={t.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <div className="text-[13px] font-semibold text-[#202C39]">{t.title}</div>
                  <p className="text-[12px] text-[#64748B] mt-0.5 leading-relaxed">{t.description}</p>
                  {t.conflictNote && <p className="text-[12px] text-[#996D27] mt-1">Conflict: {t.conflictNote}</p>}
                </div>
                <div className="sm:text-right shrink-0 text-[12px]">
                  <div className="font-mono text-[#202C39]">{t.originalTimestamp}</div>
                  <div className="text-[11px] text-[#64748B]">{t.originalTimezone}</div>
                  <div className="mt-1"><StatusText value={t.verificationStatus} /></div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'findings' && (
        <div className="space-y-3.5">
          {bundle.findings.length === 0 ? (
            <EmptyState
              title="No AI findings recorded"
              description="Run AI Analysis from the case header to evaluate evidence and generate structured findings for review."
              action={<PrimaryButton onClick={handleRunAgents} disabled={runningAgents}>Run AI Analysis</PrimaryButton>}
            />
          ) : (
            bundle.findings.map((f) => (
              <div key={f.id} className="bg-white border border-[#E2E6EA] rounded-md p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#64748B]">
                    <span className="font-semibold text-[#202C39]">{humanizeLabel(f.agentId)}</span>
                    <span>·</span>
                    <span className="font-mono text-[#2865A6]">{f.evidenceId}</span>
                    <span>·</span>
                    <span>{humanizeLabel(f.classification)}</span>
                    <span>·</span>
                    <span className="font-mono">Relevance est. {Math.round(f.confidence * 100)}%</span>
                  </div>
                  <StatusText value={f.reviewStatus} />
                </div>
                <p className="mt-2 text-[13px] text-[#202C39] leading-relaxed">{f.finding}</p>
                <div className="mt-1.5 text-[11px] text-[#64748B]">
                  Source: {f.sourceLocation}{f.reviewerName ? ` · Reviewed by ${f.reviewerName}` : ''}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <SecondaryButton onClick={() => handleReviewFinding(f.id, 'approved')}>Approve</SecondaryButton>
                  <SecondaryButton onClick={() => handleReviewFinding(f.id, 'needs_verification')}>Needs Verification</SecondaryButton>
                  <SecondaryButton onClick={() => handleReviewFinding(f.id, 'rejected')}>Reject</SecondaryButton>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'tasks' && (
        <div className="space-y-4">
          <form onSubmit={handleAddTask} className="bg-white border border-[#E2E6EA] rounded-md p-4 flex flex-wrap gap-2.5">
            <input
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Add follow-up task for this case..."
              className="flex-1 min-w-[220px] bg-white border border-[#CBD5E1] rounded-md px-3 py-1.5 text-[13px] text-[#202C39]"
            />
            <PrimaryButton type="submit">Add Task</PrimaryButton>
          </form>
          <div className="bg-white border border-[#E2E6EA] rounded-md divide-y divide-[#F1F3F5]">
            {bundle.tasks.length === 0 ? (
              <div className="p-6 text-[13px] text-[#64748B]">No tasks assigned to this case.</div>
            ) : (
              bundle.tasks.map((t) => (
                <div key={t.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[13px] font-medium text-[#202C39]">{t.title}</div>
                    <div className="text-[11px] font-mono text-[#64748B] mt-0.5">{t.assigneeName} · Due {t.dueDate}</div>
                  </div>
                  <StatusText value={t.status} />
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-[13px] text-[#64748B]">Draft and approved intelligence reports linked to {caseRecord.caseNumber}.</p>
            <PrimaryButton onClick={handleGenerateReport}>Generate Draft Report</PrimaryButton>
          </div>
          {bundle.reports.length === 0 ? (
            <EmptyState title="No reports generated yet" description="Create a draft report to compile the evidence register and findings." />
          ) : (
            <div className="bg-white border border-[#E2E6EA] rounded-md divide-y divide-[#F1F3F5]">
              {bundle.reports.map((r) => (
                <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[13px] font-semibold text-[#202C39]">{r.title}</div>
                    <div className="text-[11px] font-mono text-[#64748B] mt-0.5">{r.reportCode} · v{r.version} · Updated {formatDateTime(r.updatedAt)}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusText value={r.status} />
                    <SecondaryButton onClick={() => onNavigate('reports')}>Open Editor</SecondaryButton>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E6EA] bg-[#FAFBFC] text-[11px] font-semibold text-[#64748B]">
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-3">Actor</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F3F5] text-[12px]">
              {auditEvents.length === 0 ? (
                <tr><td colSpan={4} className="p-6 text-center text-[#64748B]">No case-specific audit records matched yet.</td></tr>
              ) : (
                auditEvents.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 px-4 font-mono text-[#64748B] whitespace-nowrap">{formatDateTime(a.timestamp)}</td>
                    <td className="py-2.5 px-3 text-[#202C39] whitespace-nowrap">{a.actorName}</td>
                    <td className="py-2.5 px-3 font-mono text-[#2865A6] whitespace-nowrap">{a.action}</td>
                    <td className="py-2.5 px-4 text-[#202C39]">{a.details}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

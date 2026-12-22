import { useEffect, useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import { apiRequest, formatDateTime, humanizeLabel } from '../lib/api';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  NoticeBanner,
  PageHeading,
  PrimaryButton,
  SecondaryButton,
  StatusText,
  SuccessBanner,
} from '../components/SharedUI';
import {
  ROLE_LABELS,
  type AuditEvent,
  type CaseRecord,
  type LegalRequestRecord,
  type PublicUser,
  type TaskRecord,
} from '../types/sentrix';

export function TasksPage({
  onNotify,
}: {
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [tasks, setTasks] = useState<TaskRecord[] | null>(null);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [caseId, setCaseId] = useState('');
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<'critical' | 'high' | 'medium' | 'low'>('medium');
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const [tRes, cRes] = await Promise.all([
        apiRequest<{ tasks: TaskRecord[] }>('/api/v1/tasks'),
        apiRequest<{ cases: CaseRecord[] }>('/api/v1/cases'),
      ]);
      setTasks(tRes.tasks);
      setCases(cRes.cases);
      if (!caseId && cRes.cases[0]) setCaseId(cRes.cases[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tasks.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!caseId || !title.trim()) return;
    try {
      await apiRequest('/api/v1/tasks', {
        method: 'POST',
        body: JSON.stringify({ caseId, title: title.trim(), priority }),
      });
      setTitle('');
      onNotify?.('Investigation task added.');
      load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Task creation failed.';
      setError(msg);
      onNotify?.(msg, 'error');
    }
  };

  const updateStatus = async (id: string, status: string) => {
    try {
      await apiRequest(`/api/v1/tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onNotify?.(`Task status updated to ${humanizeLabel(status)}.`);
      load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Update failed.';
      setError(msg);
      onNotify?.(msg, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeading
        title="Tasks & Approvals"
        subtitle="Coordinate investigator follow-ups, verification checks, and supervisory approval steps."
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      <form
        onSubmit={handleCreate}
        className="bg-white border border-[#E2E6EA] rounded-md p-4 flex flex-wrap gap-2.5 items-center"
      >
        <select
          value={caseId}
          onChange={(e) => setCaseId(e.target.value)}
          aria-label="Case"
          className="bg-white border border-[#D4DBE2] rounded-md px-3 py-2 text-[12px] font-mono text-[#202C39] focus:outline-none focus:border-[#2865A6]"
        >
          {cases.map((c) => (
            <option key={c.id} value={c.id}>
              {c.caseNumber}
            </option>
          ))}
        </select>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add investigative task or verification step..."
          className="flex-1 min-w-[220px] bg-white border border-[#D4DBE2] rounded-md px-3 py-2 text-[13px] text-[#202C39] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2865A6] focus:ring-1 focus:ring-[#2865A6]"
        />
        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value as 'critical' | 'high' | 'medium' | 'low')}
          aria-label="Priority"
          className="bg-white border border-[#D4DBE2] rounded-md px-3 py-2 text-[12px] text-[#202C39] focus:outline-none focus:border-[#2865A6]"
        >
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <PrimaryButton type="submit">Add Task</PrimaryButton>
      </form>

      {!tasks ? (
        <LoadingRows count={4} />
      ) : tasks.length === 0 ? (
        <EmptyState title="No tasks recorded" description="Create an investigation task above to track follow-ups." />
      ) : (
        <div className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8F9FA] border-b border-[#E2E6EA] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <th className="py-2.5 px-4">Task</th>
                  <th className="py-2.5 px-3">Case</th>
                  <th className="py-2.5 px-3">Assignee</th>
                  <th className="py-2.5 px-3">Due</th>
                  <th className="py-2.5 px-3">Priority</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFF2] text-[12px]">
                {tasks.map((t) => (
                  <tr key={t.id} className="hover:bg-[#F8F9FA] transition-colors">
                    <td className="py-3 px-4 font-medium text-[#202C39]">{t.title}</td>
                    <td className="py-3 px-3 font-mono text-[#2865A6] whitespace-nowrap">{t.caseNumber}</td>
                    <td className="py-3 px-3 text-[#475569] whitespace-nowrap">{t.assigneeName}</td>
                    <td className="py-3 px-3 font-mono text-[#64748B] whitespace-nowrap tabular-nums">{t.dueDate}</td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusText value={t.priority} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <select
                        value={t.status}
                        onChange={(e) => updateStatus(t.id, e.target.value)}
                        aria-label={`Status for ${t.title}`}
                        className="bg-white border border-[#D4DBE2] rounded-md px-2.5 py-1 text-[12px] text-[#202C39] focus:outline-none focus:border-[#2865A6]"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="awaiting_approval">Awaiting Approval</option>
                        <option value="completed">Completed</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function LegalRequestsPage({
  onNotify,
}: {
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [items, setItems] = useState<LegalRequestRecord[] | null>(null);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [caseId, setCaseId] = useState('');
  const [authorizationRef, setAuthorizationRef] = useState('');
  const [recipientOrganization, setRecipientOrganization] = useState('');
  const [requestType, setRequestType] = useState('Preservation Notice');
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const [lRes, cRes] = await Promise.all([
        apiRequest<{ legalRequests: LegalRequestRecord[] }>('/api/v1/legal-requests'),
        apiRequest<{ cases: CaseRecord[] }>('/api/v1/cases'),
      ]);
      setItems(lRes.legalRequests);
      setCases(cRes.cases);
      if (!caseId && cRes.cases[0]) setCaseId(cRes.cases[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load legal request records.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleLog = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/v1/legal-requests', {
        method: 'POST',
        body: JSON.stringify({ caseId, authorizationRef, recipientOrganization, requestType }),
      });
      setAuthorizationRef('');
      setRecipientOrganization('');
      onNotify?.('Manual legal request record logged.');
      load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to log request.';
      setError(msg);
      onNotify?.(msg, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeading
        title="Legal Request Tracker"
        subtitle="Manual tracking log for authorization references, external requests, and response statuses."
      />
      <NoticeBanner
        title="No Automated Dispatch"
        message="SENTRIX AI strictly records manual preservation/request metadata. It never automatically sends notices or contacts external organizations."
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      <form
        onSubmit={handleLog}
        className="bg-white border border-[#E2E6EA] rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5"
      >
        <select
          value={caseId}
          onChange={(e) => setCaseId(e.target.value)}
          aria-label="Case"
          className="bg-white border border-[#D4DBE2] rounded-md px-3 py-2 text-[12px] font-mono text-[#202C39] focus:outline-none focus:border-[#2865A6]"
        >
          {cases.map((c) => (
            <option key={c.id} value={c.id}>
              {c.caseNumber}
            </option>
          ))}
        </select>
        <select
          value={requestType}
          onChange={(e) => setRequestType(e.target.value)}
          aria-label="Request Type"
          className="bg-white border border-[#D4DBE2] rounded-md px-3 py-2 text-[12px] text-[#202C39] focus:outline-none focus:border-[#2865A6]"
        >
          <option value="Preservation Notice">Preservation Notice</option>
          <option value="Bank Statement Request">Bank Statement Request</option>
          <option value="ISP Subscriber Request">ISP Subscriber Request</option>
          <option value="Domain Registrar Hold">Domain Registrar Hold</option>
        </select>
        <input
          required
          value={authorizationRef}
          onChange={(e) => setAuthorizationRef(e.target.value)}
          placeholder="Auth reference code"
          className="bg-white border border-[#D4DBE2] rounded-md px-3 py-2 text-[12px] font-mono text-[#202C39] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2865A6]"
        />
        <input
          required
          value={recipientOrganization}
          onChange={(e) => setRecipientOrganization(e.target.value)}
          placeholder="Recipient organization"
          className="bg-white border border-[#D4DBE2] rounded-md px-3 py-2 text-[12px] text-[#202C39] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2865A6]"
        />
        <PrimaryButton type="submit">Log Request Record</PrimaryButton>
      </form>

      {!items ? (
        <LoadingRows count={4} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No legal requests logged"
          description="Use the form above to record manual authorization references and external correspondence statuses."
        />
      ) : (
        <div className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8F9FA] border-b border-[#E2E6EA] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <th className="py-2.5 px-4">Reference</th>
                  <th className="py-2.5 px-3">Case &amp; Auth Ref</th>
                  <th className="py-2.5 px-3">Recipient &amp; Type</th>
                  <th className="py-2.5 px-3">Submission</th>
                  <th className="py-2.5 px-4">Response</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFF2] text-[12px]">
                {items.map((l) => (
                  <tr key={l.id} className="align-top hover:bg-[#F8F9FA] transition-colors">
                    <td className="py-3 px-4 font-mono font-medium text-[#2865A6] whitespace-nowrap">
                      {l.referenceCode}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-mono text-[#202C39]">{l.caseNumber}</div>
                      <div className="font-mono text-[11px] text-[#64748B] mt-0.5">{l.authorizationRef}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-[#202C39]">{l.recipientOrganization}</div>
                      <div className="text-[11px] text-[#64748B] mt-0.5">
                        {l.requestType}
                        {l.summary ? ` · ${l.summary}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusText value={l.submissionStatus} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText value={l.responseStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function AuditCenterPage() {
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState('all');
  const [error, setError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('q', search.trim());
    if (outcome !== 'all') params.set('outcome', outcome);
    apiRequest<{ auditEvents: AuditEvent[] }>(`/api/v1/admin/audit?${params.toString()}`)
      .then((res) => setEvents(res.auditEvents))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load audit events.'));
  }, [search, outcome]);

  return (
    <div className="space-y-5">
      <PageHeading
        title="Security & Audit Center"
        subtitle="Immutable trail covering sign-ins, agency access denials, evidence downloads, integrity checks, and report exports."
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      <div className="bg-white border border-[#E2E6EA] rounded-md p-3.5 flex flex-wrap gap-2.5 items-center">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter action, actor, or resource..."
            className="w-full bg-white border border-[#D4DBE2] rounded-md pl-9 pr-3 py-1.5 text-[13px] text-[#202C39] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2865A6]"
          />
        </div>
        <select
          value={outcome}
          onChange={(e) => setOutcome(e.target.value)}
          aria-label="Filter outcome"
          className="bg-white border border-[#D4DBE2] rounded-md px-3 py-1.5 text-[12px] text-[#202C39] focus:outline-none focus:border-[#2865A6]"
        >
          <option value="all">All Outcomes</option>
          <option value="success">Success</option>
          <option value="denied">Denied</option>
          <option value="warning">Warning</option>
          <option value="error">Error</option>
        </select>
        {events && (
          <div className="font-mono text-[11px] text-[#64748B] tabular-nums ml-auto">
            {events.length} event{events.length === 1 ? '' : 's'}
          </div>
        )}
      </div>

      {!events ? (
        <LoadingRows count={6} />
      ) : events.length === 0 ? (
        <EmptyState title="No audit events match filter" description="Adjust search text or outcome selection." />
      ) : (
        <div className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8F9FA] border-b border-[#E2E6EA] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Details</th>
                  <th className="py-2.5 px-4">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFF2] text-[12px]">
                {events.map((a) => (
                  <tr key={a.id} className="align-top hover:bg-[#F8F9FA] transition-colors">
                    <td className="py-3 px-4 font-mono text-[11px] text-[#64748B] whitespace-nowrap tabular-nums">
                      {formatDateTime(a.timestamp)}
                    </td>
                    <td className="py-3 px-3 font-medium text-[#202C39] whitespace-nowrap">{a.actorName}</td>
                    <td className="py-3 px-3 font-mono text-[11px] text-[#2865A6] whitespace-nowrap">{a.action}</td>
                    <td className="py-3 px-3 text-[#475569]">{a.details}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText value={a.outcome} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function AgenciesPage() {
  const [agencies, setAgencies] = useState<
    Array<{
      id: string;
      name: string;
      code: string;
      jurisdiction: string;
      units: string[];
      retentionDays: number;
      isCurrent: boolean;
      caseCount: number | null;
    }> | null
  >(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ agencies: typeof agencies }>('/api/v1/admin/agencies')
      .then((res) => setAgencies(res.agencies))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load agencies.'));
  }, []);

  return (
    <div className="space-y-5">
      <PageHeading
        title="Agency Management"
        subtitle="Multi-agency partitioning policies. External agencies expose metadata only — never unauthorized case counts or evidence contents."
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {!agencies ? (
        <LoadingRows count={2} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {agencies.map((a) => (
            <div key={a.id} className="bg-white border border-[#E2E6EA] rounded-md p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#202C39]">{a.name}</h3>
                  <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
                    {a.code} · {a.jurisdiction}
                  </div>
                </div>
                <StatusText value={a.isCurrent ? 'active' : 'restricted'} />
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B] mb-1">
                  Authorized Units
                </div>
                <div className="text-[12px] text-[#334155]">{a.units.join(' · ')}</div>
              </div>

              <div className="text-[12px] text-[#64748B] pt-3 border-t border-[#ECEFF2] flex items-center justify-between">
                <span>Retention Policy: {a.retentionDays} days</span>
                <span className="font-mono font-medium text-[#202C39] tabular-nums">
                  {a.caseCount !== null ? `${a.caseCount} cases` : 'Restricted'}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function UsersPage() {
  const [users, setUsers] = useState<PublicUser[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ users: PublicUser[] }>('/api/v1/admin/users')
      .then((res) => setUsers(res.users))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load users.'));
  }, []);

  return (
    <div className="space-y-5">
      <PageHeading
        title="User Management"
        subtitle="Role-based access permissions enforced exclusively on the backend API."
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {!users ? (
        <LoadingRows count={4} />
      ) : (
        <div className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8F9FA] border-b border-[#E2E6EA] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <th className="py-2.5 px-4">Investigator</th>
                  <th className="py-2.5 px-3">Badge</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Unit</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFF2] text-[12px]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F8F9FA] transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#202C39]">{u.fullName}</div>
                      <div className="text-[11px] text-[#64748B]">{u.email}</div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[#2865A6] whitespace-nowrap">{u.badgeNumber}</td>
                    <td className="py-3 px-3 text-[#334155] whitespace-nowrap">{ROLE_LABELS[u.role]}</td>
                    <td className="py-3 px-3 text-[#64748B] whitespace-nowrap">{u.unit}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText value={u.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function SettingsPage({
  onNotify,
}: {
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [settings, setSettings] = useState<{
    maxUploadSizeMb: number;
    retentionPolicyDays: number;
    requireDualApprovalForExport: boolean;
    defangUrlsByDefault: boolean;
    aiModelLabel: string;
    syntheticBannerVisible: boolean;
  } | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ settings: typeof settings; geminiConfigured: boolean }>('/api/v1/admin/settings')
      .then((res) => {
        setSettings(res.settings);
        setGeminiConfigured(res.geminiConfigured);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load settings.'));
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    setMsg('');
    setError('');
    try {
      await apiRequest('/api/v1/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      setMsg('Agency policy settings updated.');
      onNotify?.('Agency policy settings updated.');
    } catch (err) {
      const m = err instanceof Error ? err.message : 'Saving policy requires Agency Administrator privileges.';
      setError(m);
      onNotify?.(m, 'error');
    }
  };

  if (!settings) return <LoadingRows count={4} />;

  return (
    <div className="max-w-2xl space-y-5">
      <PageHeading
        title="Application Settings"
        subtitle="Configure evidence retention, export approval rules, and defanging defaults for your agency."
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {msg && <SuccessBanner message={msg} onDismiss={() => setMsg('')} />}

      <div className="bg-white border border-[#E2E6EA] rounded-md divide-y divide-[#ECEFF2] text-[13px]">
        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <div className="font-semibold text-[#202C39]">AI Investigation Provider</div>
            <div className="text-[12px] text-[#64748B] mt-0.5">
              {settings.aiModelLabel} · Server-side key management only
            </div>
          </div>
          <StatusText value={geminiConfigured ? 'active' : 'pending'} />
        </div>

        <label className="p-5 flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <div className="font-semibold text-[#202C39]">Defang URLs &amp; Domains by Default</div>
            <div className="text-[12px] text-[#64748B] mt-0.5">
              Render suspicious indicators using <span className="font-mono">hxxps://</span> and{' '}
              <span className="font-mono">[.]</span> notation.
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.defangUrlsByDefault}
            onChange={(e) => setSettings({ ...settings, defangUrlsByDefault: e.target.checked })}
            className="accent-[#2865A6] w-4 h-4 shrink-0"
          />
        </label>

        <label className="p-5 flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <div className="font-semibold text-[#202C39]">Require Supervisor Approval for Export</div>
            <div className="text-[12px] text-[#64748B] mt-0.5">
              Enforces human approval before final report release.
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.requireDualApprovalForExport}
            onChange={(e) => setSettings({ ...settings, requireDualApprovalForExport: e.target.checked })}
            className="accent-[#2865A6] w-4 h-4 shrink-0"
          />
        </label>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="retention-days" className="block text-[12px] font-medium text-[#202C39] mb-1.5">
              Evidence Retention Policy (Days)
            </label>
            <input
              id="retention-days"
              type="number"
              min={30}
              max={3650}
              value={settings.retentionPolicyDays}
              onChange={(e) => setSettings({ ...settings, retentionPolicyDays: Number(e.target.value) })}
              className="w-full sm:w-44 bg-white border border-[#D4DBE2] rounded-md px-3 py-2 text-[13px] font-mono text-[#202C39] focus:outline-none focus:border-[#2865A6]"
            />
          </div>
          <div>
            <div className="text-[12px] font-medium text-[#202C39] mb-1.5">Maximum Upload Size</div>
            <div className="font-mono text-[13px] text-[#64748B] py-2 tabular-nums">
              {settings.maxUploadSizeMb} MB per artifact
            </div>
          </div>
        </div>

        <div className="px-5 py-4 bg-[#F8F9FA] flex justify-end">
          <PrimaryButton onClick={handleSave}>Save Policy Changes</PrimaryButton>
        </div>
      </div>
    </div>
  );
}

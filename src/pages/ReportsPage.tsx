import { useEffect, useState } from 'react';
import { CheckCircle2, Download, FilePlus2, Printer } from 'lucide-react';
import { apiRequest, formatDateTime, triggerAuthorizedDownload } from '../lib/api';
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
import type { CaseRecord, ReportRecord } from '../types/sentrix';

export function ReportsPage({
  onNotify,
}: {
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [activeReport, setActiveReport] = useState<ReportRecord | null>(null);
  const [comments, setComments] = useState('');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const load = async (selectId?: string) => {
    try {
      const [repRes, caseRes] = await Promise.all([
        apiRequest<{ reports: ReportRecord[] }>('/api/v1/reports'),
        apiRequest<{ cases: CaseRecord[] }>('/api/v1/cases'),
      ]);
      setReports(repRes.reports);
      setCases(caseRes.cases);
      if (!selectedCaseId && caseRes.cases[0]) setSelectedCaseId(caseRes.cases[0].id);
      const nextActive = selectId
        ? repRes.reports.find((r) => r.id === selectId) ?? repRes.reports[0] ?? null
        : activeReport
          ? repRes.reports.find((r) => r.id === activeReport.id) ?? repRes.reports[0] ?? null
          : repRes.reports[0] ?? null;
      setActiveReport(nextActive);
      setComments(nextActive?.investigatorComments ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleGenerate = async (useAi: boolean) => {
    if (!selectedCaseId) return;
    setGenerating(true);
    setError('');
    setInfo('');
    try {
      const res = await apiRequest<{ report: ReportRecord }>(`/api/v1/cases/${selectedCaseId}/reports`, {
        method: 'POST',
        body: JSON.stringify({ useAi }),
      });
      const msg = `Generated draft ${res.report.reportCode} (${useAi ? 'AI-assisted synthesis' : 'deterministic register'}).`;
      setInfo(msg);
      onNotify?.(msg);
      await load(res.report.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Report generation failed.';
      setError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveComments = async () => {
    if (!activeReport) return;
    setError('');
    try {
      await apiRequest(`/api/v1/reports/${activeReport.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ investigatorComments: comments, status: 'in_review' }),
      });
      const msg = 'Saved investigator comments and incremented report version.';
      setInfo(msg);
      onNotify?.(msg);
      await load(activeReport.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save comments.';
      setError(msg);
      onNotify?.(msg, 'error');
    }
  };

  const handleApprove = async () => {
    if (!activeReport) return;
    setError('');
    try {
      await apiRequest(`/api/v1/reports/${activeReport.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ investigatorComments: comments, status: 'approved_for_export' }),
      });
      const msg = `Report ${activeReport.reportCode} approved for controlled export.`;
      setInfo(msg);
      onNotify?.(msg);
      await load(activeReport.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Approval requires Supervisor or Agency Administrator role.';
      setError(msg);
      onNotify?.(msg, 'error');
    }
  };

  const handleExport = async (format: 'doc' | 'json' | 'csv') => {
    if (!activeReport) return;
    const ext = format === 'csv' ? '_evidence.csv' : `.${format}`;
    try {
      await triggerAuthorizedDownload(
        `/api/v1/reports/${activeReport.id}/export?format=${format}`,
        `${activeReport.reportCode}${ext}`
      );
      const msg = `Exported ${activeReport.reportCode}${ext}. Audit log updated.`;
      setInfo(msg);
      onNotify?.(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed.';
      setError(msg);
      onNotify?.(msg, 'error');
    }
  };

  if (loading) return <LoadingRows count={6} />;

  const isApproved = activeReport?.status === 'approved_for_export';

  return (
    <div className="space-y-5">
      <div className="no-print space-y-4">
        <PageHeading
          title="Intelligence Reports & Exports"
          subtitle="Generate structured, versioned investigation drafts clearly distinguishing reported claims, observed evidence, deterministic results, AI hypotheses, and human-confirmed findings."
        />

        <NoticeBanner
          title="Legal Disclaimer"
          message="AI-generated report drafts are investigation-assistance documents containing synthetic demonstration records. They must not be represented as certified legal findings."
        />

        {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
        {info && <SuccessBanner message={info} onDismiss={() => setInfo('')} />}

        <div className="bg-white border border-[#E2E6EA] rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedCaseId}
              onChange={(e) => setSelectedCaseId(e.target.value)}
              aria-label="Select case for report generation"
              className="bg-white border border-[#D4DBE2] rounded-md px-3 py-1.5 text-[12px] text-[#202C39] focus:outline-none focus:border-[#2865A6]"
            >
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.caseNumber} — {c.title}
                </option>
              ))}
            </select>
            <SecondaryButton onClick={() => handleGenerate(false)} disabled={generating}>
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Generate Deterministic Draft</span>
            </SecondaryButton>
            <PrimaryButton onClick={() => handleGenerate(true)} disabled={generating}>
              <span>{generating ? 'Drafting...' : 'Generate AI-Assisted Draft'}</span>
            </PrimaryButton>
          </div>
          <div className="font-mono text-[11px] text-[#64748B] tabular-nums">
            {reports.length} report record{reports.length === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 items-start">
        <aside className="bg-white border border-[#E2E6EA] rounded-md divide-y divide-[#ECEFF2] no-print">
          <div className="px-4 py-2.5 bg-[#F8F9FA] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
            Saved Reports
          </div>
          {reports.length === 0 ? (
            <div className="p-4 text-[12px] text-[#64748B]">No saved reports yet.</div>
          ) : (
            reports.map((r) => {
              const selected = activeReport?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setActiveReport(r);
                    setComments(r.investigatorComments);
                  }}
                  className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                    selected ? 'bg-[#F0F5FA]' : 'hover:bg-[#F8F9FA]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[#2865A6]">
                      {r.reportCode} · v{r.version}
                    </span>
                    <span className="font-mono text-[10px] text-[#64748B]">{r.caseNumber}</span>
                  </div>
                  <div className="text-[12px] font-medium text-[#202C39] mt-1 line-clamp-2 leading-snug">
                    {r.title}
                  </div>
                  <div className="mt-2">
                    <StatusText value={r.status} />
                  </div>
                </button>
              );
            })
          )}
        </aside>

        <div className="lg:col-span-3 space-y-4">
          {!activeReport ? (
            <EmptyState
              title="No reports selected"
              description="Generate a draft report above to inspect, comment, approve, and export."
            />
          ) : (
            <>
              <div className="bg-white border border-[#E2E6EA] rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-2 no-print">
                <div className="flex flex-wrap gap-2">
                  <SecondaryButton onClick={() => window.print()}>
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print / Save PDF</span>
                  </SecondaryButton>
                  <SecondaryButton onClick={() => handleExport('doc')}>
                    <Download className="w-3.5 h-3.5" />
                    <span>Export DOC</span>
                  </SecondaryButton>
                  <SecondaryButton onClick={() => handleExport('csv')}>
                    <Download className="w-3.5 h-3.5" />
                    <span>Evidence CSV</span>
                  </SecondaryButton>
                  <SecondaryButton onClick={() => handleExport('json')}>
                    <Download className="w-3.5 h-3.5" />
                    <span>JSON</span>
                  </SecondaryButton>
                </div>
                <PrimaryButton onClick={handleApprove} disabled={isApproved}>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isApproved ? 'Approved for Export' : 'Approve Export'}</span>
                </PrimaryButton>
              </div>

              <article className="print-surface bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
                <div
                  className={`px-6 py-2 text-[11px] font-medium border-b ${
                    isApproved
                      ? 'bg-[#F1F7F4] border-[#C6DDD3] text-[#2F5C4A]'
                      : 'bg-[#FBF6EC] border-[#EAD9B7] text-[#7B561B]'
                  }`}
                >
                  {isApproved
                    ? `Controlled Export Approved · Version ${activeReport.version}${
                        activeReport.approvedByName ? ` · Approved by ${activeReport.approvedByName}` : ''
                      }`
                    : `Working Draft · Not Approved for External Release · Version ${activeReport.version}`}
                </div>

                <div className="p-6 sm:p-7 space-y-6">
                  <header className="border-b border-[#E2E6EA] pb-4">
                    <div className="text-[11px] font-mono text-[#64748B]">
                      SENTRIX AI · {activeReport.reportCode} · v{activeReport.version} · Case {activeReport.caseNumber}
                    </div>
                    <h2 className="mt-1.5 text-[20px] font-semibold text-[#202C39] leading-snug">
                      {activeReport.title}
                    </h2>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-[12px] text-[#64748B]">
                      <StatusText value={activeReport.status} />
                      <span aria-hidden="true">·</span>
                      <span>Updated {formatDateTime(activeReport.updatedAt)}</span>
                      {activeReport.approvedByName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Approved by {activeReport.approvedByName}</span>
                        </>
                      )}
                    </div>
                  </header>

                  <Section title="1. Executive Summary" body={activeReport.executiveSummary} />
                  <Section title="2. Investigation Scope" body={activeReport.investigationScope} />
                  <BulletSection title="3. Reported Claims (Unverified Complainant Statements)" items={activeReport.reportedClaims} />
                  <BulletSection
                    title="4. Observed Evidence Register & SHA-256 Status"
                    items={activeReport.observedEvidenceSummary}
                    mono
                  />
                  <BulletSection
                    title="5. Deterministic Analytical Results"
                    items={activeReport.deterministicResultsSummary}
                  />
                  <BulletSection
                    title="6. AI-Generated Hypotheses (Human Review Required)"
                    items={activeReport.aiHypothesesSummary}
                    subtleBox
                  />
                  <BulletSection
                    title="7. Investigator-Confirmed Findings"
                    items={activeReport.investigatorConfirmedFindings}
                  />
                  <Section title="8. Financial Analysis (Supplied Records Only)" body={activeReport.financialSummary} />
                  <Section title="9. Threat Intelligence Assessment" body={activeReport.threatIntelSummary} />
                  <BulletSection title="10. Contradictions & Discrepancies" items={activeReport.contradictionsSummary} />
                  <BulletSection
                    title="11. Missing Evidence & Verification Gaps"
                    items={activeReport.missingEvidenceGaps}
                  />
                  <BulletSection title="12. Methodological Limitations" items={activeReport.limitations} />

                  <div className="border-t border-[#E2E6EA] pt-5 space-y-2.5">
                    <h3 className="text-[13px] font-semibold text-[#202C39]">13. Investigator Comments</h3>
                    {activeReport.investigatorComments && (
                      <p className="text-[12px] text-[#475569] bg-[#F8F9FA] border border-[#E2E6EA] rounded-md px-3.5 py-2.5 hidden print:block">
                        {activeReport.investigatorComments}
                      </p>
                    )}
                    <textarea
                      rows={3}
                      value={comments}
                      onChange={(e) => setComments(e.target.value)}
                      placeholder="Add investigator notes prior to supervisory review..."
                      className="w-full bg-white border border-[#D4DBE2] rounded-md px-3 py-2 text-[13px] text-[#202C39] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2865A6] focus:ring-1 focus:ring-[#2865A6] no-print"
                    />
                    <div className="flex justify-end no-print">
                      <SecondaryButton onClick={handleSaveComments}>Save Comments (New Version)</SecondaryButton>
                    </div>
                  </div>
                </div>
              </article>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Section({ title, body }: { title: string; body: string }) {
  return (
    <section>
      <h3 className="text-[13px] font-semibold text-[#202C39] mb-1.5">{title}</h3>
      <p className="text-[13px] text-[#334155] leading-relaxed">{body}</p>
    </section>
  );
}

function BulletSection({
  title,
  items,
  mono = false,
  subtleBox = false,
}: {
  title: string;
  items: string[];
  mono?: boolean;
  subtleBox?: boolean;
}) {
  return (
    <section className={subtleBox ? 'bg-[#F8F9FA] border border-[#E2E6EA] rounded-md p-4' : ''}>
      <h3 className="text-[13px] font-semibold text-[#202C39] mb-2">{title}</h3>
      {items.length === 0 ? (
        <p className="text-[12px] text-[#64748B]">None recorded.</p>
      ) : (
        <ul
          className={`space-y-1.5 list-disc pl-5 text-[#334155] ${
            mono ? 'font-mono text-[11.5px]' : 'text-[13px]'
          }`}
        >
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {item}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

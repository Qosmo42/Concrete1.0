import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, Search, ShieldAlert } from 'lucide-react';
import { apiRequest, formatDateTime, humanizeLabel } from '../lib/api';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  NoticeBanner,
  PageHeading,
  PrimaryButton,
  StatusText,
} from '../components/SharedUI';
import type { CaseRecord, ThreatIntelRecord, TimelineEvent } from '../types/sentrix';

export function ThreatIntelPage({
  onNotify,
}: {
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [records, setRecords] = useState<ThreatIntelRecord[] | null>(null);
  const [providerStatus, setProviderStatus] = useState<{ localCatalog: string; externalFeeds: string } | null>(null);
  const [indicator, setIndicator] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const load = () => {
    apiRequest<{ records: ThreatIntelRecord[]; providerStatus: { localCatalog: string; externalFeeds: string } }>(
      '/api/v1/intelligence/threat'
    )
      .then((res) => {
        setRecords(res.records);
        setProviderStatus(res.providerStatus);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load threat intelligence.'));
  };

  useEffect(() => {
    load();
  }, []);

  const handleAnalyze = async (e: FormEvent) => {
    e.preventDefault();
    if (!indicator.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      await apiRequest('/api/v1/intelligence/threat/analyze', {
        method: 'POST',
        body: JSON.stringify({ indicator: indicator.trim() }),
      });
      setIndicator('');
      onNotify?.('Indicator normalized, defanged, and evaluated against local threat catalog.');
      load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Analysis failed.';
      setError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = (records ?? []).filter((r) => typeFilter === 'all' || r.indicatorType === typeFilter);

  return (
    <div className="space-y-5">
      <PageHeading
        title="Threat Intelligence Center"
        subtitle="Normalize, defang, and evaluate submitted URLs, domains, and IP indicators with transparent source attribution."
      />

      <NoticeBanner
        title="Provider Status"
        message={
          providerStatus
            ? `Local Catalog: ${providerStatus.localCatalog} · External Reputation Feeds: ${providerStatus.externalFeeds}. SENTRIX AI never labels an indicator malicious solely from an LLM output.`
            : 'External reputation feeds are not connected in this synthetic environment.'
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      <form
        onSubmit={handleAnalyze}
        className="bg-white border border-[#E2E6EA] rounded-md p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={indicator}
            onChange={(e) => setIndicator(e.target.value)}
            placeholder="Enter URL, domain, or IPv4 indicator (e.g., https://secure-kyc-update-demo.test/login)"
            className="w-full bg-white border border-[#D4DBE2] rounded-md pl-9 pr-3 py-2 text-[13px] font-mono text-[#202C39] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2865A6] focus:ring-1 focus:ring-[#2865A6]"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="Filter indicator type"
          className="bg-white border border-[#D4DBE2] rounded-md px-3 py-2 text-[12px] text-[#202C39] focus:outline-none focus:border-[#2865A6]"
        >
          <option value="all">All Types</option>
          <option value="url">URL</option>
          <option value="domain">Domain</option>
          <option value="ip">IP Address</option>
        </select>
        <PrimaryButton type="submit" disabled={submitting}>
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>{submitting ? 'Analyzing...' : 'Analyze Indicator'}</span>
        </PrimaryButton>
      </form>

      {!records ? (
        <LoadingRows count={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No threat indicators match filter"
          description="Submit a URL, domain, or IP address above or switch the indicator type filter."
        />
      ) : (
        <div className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8F9FA] border-b border-[#E2E6EA] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <th className="py-2.5 px-4">Defanged Indicator</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Source &amp; Freshness</th>
                  <th className="py-2.5 px-3">Observed Patterns</th>
                  <th className="py-2.5 px-4">Assessment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFF2] text-[12px]">
                {filtered.map((r) => (
                  <tr key={r.id} className="align-top hover:bg-[#F8F9FA] transition-colors">
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="font-mono text-[12px] font-medium text-[#202C39] break-all">
                        {r.defangedValue}
                      </div>
                      {r.caseNumber && (
                        <div className="mt-1 font-mono text-[11px] text-[#2865A6]">Case {r.caseNumber}</div>
                      )}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-[11px] text-[#64748B] whitespace-nowrap uppercase">
                      {r.indicatorType}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <div className="text-[#202C39] font-medium">{r.providerName}</div>
                      <div className="font-mono text-[11px] text-[#64748B] mt-0.5">{formatDateTime(r.lookedUpAt)}</div>
                    </td>
                    <td className="py-3.5 px-3 min-w-[220px]">
                      <div className="text-[#202C39] leading-relaxed">{r.matchedPatterns.join(' · ')}</div>
                      <div className="text-[11px] text-[#64748B] mt-1 leading-relaxed">{r.limitations}</div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusText value={r.riskAssessment} />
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

export function TimelinePage({ onOpenEvidence }: { onOpenEvidence: (id: string) => void }) {
  const [events, setEvents] = useState<TimelineEvent[] | null>(null);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [caseFilter, setCaseFilter] = useState('all');
  const [sourceType, setSourceType] = useState('all');
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ cases: CaseRecord[] }>('/api/v1/cases')
      .then((res) => setCases(res.cases))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    if (caseFilter !== 'all') params.set('caseId', caseFilter);
    if (sourceType !== 'all') params.set('sourceType', sourceType);
    apiRequest<{ events: TimelineEvent[] }>(`/api/v1/intelligence/timeline?${params.toString()}`)
      .then((res) => setEvents(res.events))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load timeline.'));
  }, [caseFilter, sourceType]);

  return (
    <div className="space-y-5">
      <PageHeading
        title="Investigation Timeline"
        subtitle="Chronological event reconstruction preserving original reported timestamps and timezones alongside normalized UTC values."
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      <div className="bg-white border border-[#E2E6EA] rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={caseFilter}
            onChange={(e) => setCaseFilter(e.target.value)}
            aria-label="Filter by case"
            className="bg-white border border-[#D4DBE2] rounded-md px-3 py-1.5 text-[12px] text-[#202C39] focus:outline-none focus:border-[#2865A6]"
          >
            <option value="all">All Authorized Cases</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.caseNumber} — {c.title}
              </option>
            ))}
          </select>
          <select
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value)}
            aria-label="Filter by event source"
            className="bg-white border border-[#D4DBE2] rounded-md px-3 py-1.5 text-[12px] text-[#202C39] focus:outline-none focus:border-[#2865A6]"
          >
            <option value="all">All Event Sources</option>
            <option value="complaint">Complaint (Reported)</option>
            <option value="communication">Communication</option>
            <option value="transaction">Transaction</option>
            <option value="evidence_upload">Evidence Upload (System)</option>
            <option value="extracted_timestamp">Extracted Timestamp</option>
          </select>
        </div>
        {events && (
          <div className="font-mono text-[11px] text-[#64748B] tabular-nums">
            {events.length} event{events.length === 1 ? '' : 's'}
          </div>
        )}
      </div>

      {!events ? (
        <LoadingRows count={6} />
      ) : events.length === 0 ? (
        <EmptyState
          title="No timeline events found"
          description="Adjust the case or source filters to inspect recorded investigation events."
        />
      ) : (
        <div className="bg-white border border-[#E2E6EA] rounded-md divide-y divide-[#ECEFF2]">
          {events.map((ev) => {
            const dotColor = ev.conflictNote
              ? 'bg-[#B94D4D]'
              : ev.sourceType === 'complaint'
                ? 'bg-[#BD8B3F]'
                : ev.sourceType === 'evidence_upload'
                  ? 'bg-[#49836C]'
                  : 'bg-[#2865A6]';

            return (
              <div key={ev.id} className="p-4 sm:p-5 flex flex-col md:flex-row md:items-start justify-between gap-4 hover:bg-[#F8F9FA] transition-colors">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="mt-1.5 flex flex-col items-center shrink-0">
                    <span className={`w-2.5 h-2.5 rounded-full ${dotColor}`} aria-hidden="true" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#64748B]">
                      <span className="font-mono font-medium text-[#2865A6]">{ev.caseNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span>{humanizeLabel(ev.sourceType)}</span>
                      {ev.evidenceCode && ev.evidenceId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => onOpenEvidence(ev.evidenceId!)}
                            className="inline-flex items-center gap-1 font-mono text-[#2865A6] hover:underline cursor-pointer"
                          >
                            <span>{ev.evidenceCode}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                    <h3 className="text-[13px] font-semibold text-[#202C39]">{ev.title}</h3>
                    <p className="text-[12px] text-[#475569] leading-relaxed">{ev.description}</p>
                    {ev.conflictNote && (
                      <div className="mt-1.5 bg-[#FDF4F4] border border-[#EBCACA] rounded px-2.5 py-1.5 text-[11px] text-[#7D2E2E]">
                        <strong className="font-semibold">Timestamp Conflict:</strong> {ev.conflictNote}
                      </div>
                    )}
                  </div>
                </div>
                <div className="md:text-right shrink-0 pl-6 md:pl-0 space-y-0.5 text-[11px]">
                  <div className="font-mono font-medium text-[#202C39] tabular-nums">{ev.originalTimestamp}</div>
                  <div className={ev.timezoneKnown ? 'text-[#64748B]' : 'text-[#996D27] font-medium'}>
                    {ev.originalTimezone}
                  </div>
                  <div className="font-mono text-[10px] text-[#64748B] tabular-nums">UTC: {ev.normalizedUtc}</div>
                  <div className="pt-1">
                    <StatusText value={ev.verificationStatus} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

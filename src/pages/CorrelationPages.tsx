import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { apiRequest, formatInr } from '../lib/api';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  NoticeBanner,
  PageHeading,
  StatusText,
} from '../components/SharedUI';
import type { Indicator } from '../types/sentrix';

interface CrossCaseMatch {
  type: string;
  indicator: string;
  caseCount: number;
  cases: Array<{ id: string; caseNumber: string; title: string; priority: string }>;
  evidenceIds: string[];
  explanation: string;
}

export function CrossCasePage({ onOpenCase }: { onOpenCase: (caseId: string) => void }) {
  const [matches, setMatches] = useState<CrossCaseMatch[] | null>(null);
  const [isolatedCount, setIsolatedCount] = useState(0);
  const [typeFilter, setTypeFilter] = useState('all');
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ matches: CrossCaseMatch[]; isolatedAgencyCount: number }>('/api/v1/intelligence/cross-case')
      .then((res) => {
        setMatches(res.matches);
        setIsolatedCount(res.isolatedAgencyCount);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load cross-case matches.'));
  }, []);

  const types = Array.from(new Set((matches ?? []).map((m) => m.type))).sort();
  const filtered = (matches ?? []).filter((m) => typeFilter === 'all' || m.type === typeFilter);

  return (
    <div className="space-y-5">
      <PageHeading
        title="Cross-Case Intelligence"
        subtitle="Detect repeated digital indicators strictly across cases authorized within your agency."
      />
      <NoticeBanner
        title="Agency Isolation Enforced"
        message={`Matching excludes ${isolatedCount} external agency partition(s) to ensure restricted cases are never disclosed through indicator overlap.`}
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {matches && matches.length > 0 && (
        <div className="bg-white border border-[#E2E6EA] rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <label htmlFor="cross-type-filter" className="text-[12px] font-medium text-[#64748B]">
              Indicator Type
            </label>
            <select
              id="cross-type-filter"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="bg-white border border-[#D4DBE2] rounded-md px-3 py-1.5 text-[12px] text-[#202C39] focus:outline-none focus:border-[#2865A6]"
            >
              <option value="all">All Types ({matches.length})</option>
              {types.map((t) => (
                <option key={t} value={t}>
                  {t.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          <div className="font-mono text-[11px] text-[#64748B] tabular-nums">
            Showing {filtered.length} repeated indicator{filtered.length === 1 ? '' : 's'}
          </div>
        </div>
      )}

      {!matches ? (
        <LoadingRows count={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No cross-case indicator overlaps"
          description="No repeated indicators appear across two or more cases within your agency scope."
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filtered.map((m, idx) => (
            <div key={idx} className="bg-white border border-[#E2E6EA] rounded-md p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-[13px] font-semibold text-[#202C39] break-all">{m.indicator}</div>
                    <div className="text-[11px] text-[#64748B] mt-0.5">
                      {m.type.toUpperCase()} · Appears in {m.caseCount} authorized case{m.caseCount === 1 ? '' : 's'}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-[#2865A6] shrink-0 tabular-nums">
                    {m.caseCount} cases
                  </span>
                </div>
                <p className="mt-2.5 text-[12px] text-[#475569] leading-relaxed">{m.explanation}</p>
              </div>
              <div className="pt-3 border-t border-[#ECEFF2] flex flex-wrap gap-x-4 gap-y-1.5">
                {m.cases.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onOpenCase(c.id)}
                    className="inline-flex items-center gap-1 text-[12px] text-[#2865A6] hover:underline cursor-pointer"
                  >
                    <span className="font-mono font-medium">{c.caseNumber}</span>
                    <span className="text-[#64748B]">· {c.title}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface CampaignCluster {
  campaignId: string;
  caseCount: number;
  totalReportedLossInr: number;
  templateSimilarity: number;
  cases: Array<{ id: string; caseNumber: string; title: string; incidentDate: string; reportedLossInr: number }>;
  explanation: string;
}

export function ScamCampaignsPage({ onOpenCase }: { onOpenCase: (caseId: string) => void }) {
  const [clusters, setClusters] = useState<CampaignCluster[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ clusters: CampaignCluster[] }>('/api/v1/intelligence/campaigns')
      .then((res) => setClusters(res.clusters))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load scam campaigns.'));
  }, []);

  return (
    <div className="space-y-5">
      <PageHeading
        title="Scam Campaign Discovery"
        subtitle="Cluster similar synthetic complaint narratives, reused domains, and repeated modus operandi tags across permitted cases."
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {!clusters ? (
        <LoadingRows count={4} />
      ) : clusters.length === 0 ? (
        <EmptyState
          title="No campaign clusters found"
          description="Assign campaign tags or extract overlapping indicators across multiple cases."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {clusters.map((cl) => (
            <div key={cl.campaignId} className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden flex flex-col">
              <div className="p-4 border-b border-[#ECEFF2] flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-mono text-[13px] font-semibold text-[#2865A6]">{cl.campaignId}</h3>
                  <div className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">
                    {cl.caseCount} linked case{cl.caseCount === 1 ? '' : 's'} · Lexical overlap {Math.round(cl.templateSimilarity * 100)}%
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] uppercase tracking-wide text-[#64748B] font-medium">Reported Loss</div>
                  <div className="font-mono text-[14px] font-semibold text-[#202C39] tabular-nums">
                    {formatInr(cl.totalReportedLossInr)}
                  </div>
                </div>
              </div>
              <div className="px-4 py-3 text-[12px] text-[#475569] leading-relaxed bg-[#F8F9FA] border-b border-[#ECEFF2]">
                {cl.explanation}
              </div>
              <div className="divide-y divide-[#ECEFF2] flex-1">
                {cl.cases.map((c) => (
                  <div
                    key={c.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-[12px] hover:bg-[#F8F9FA] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenCase(c.id)}
                      className="text-left text-[#202C39] hover:text-[#2865A6] cursor-pointer min-w-0 truncate"
                    >
                      <span className="font-mono font-medium text-[#2865A6] mr-2">{c.caseNumber}</span>
                      <span>{c.title}</span>
                    </button>
                    <span className="font-mono text-[11px] text-[#64748B] whitespace-nowrap tabular-nums">
                      {formatInr(c.reportedLossInr)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface CommRecord {
  id: string;
  evidenceCode: string;
  caseId: string;
  caseNumber: string;
  fileName: string;
  headers: Record<string, string>;
  body: string;
  indicators: Indicator[];
  sha256Original: string;
}

export function CommunicationsPage({ onOpenEvidence }: { onOpenEvidence: (id: string) => void }) {
  const [records, setRecords] = useState<CommRecord[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ communications: CommRecord[] }>('/api/v1/intelligence/communications')
      .then((res) => setRecords(res.communications))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load communications.'));
  }, []);

  return (
    <div className="space-y-5">
      <PageHeading
        title="Digital Communication Analysis"
        subtitle="Inspect parsed EML email headers, Reply-To mismatches, originating relay IPs, message bodies, and embedded indicators."
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {!records ? (
        <LoadingRows count={4} />
      ) : records.length === 0 ? (
        <EmptyState
          title="No email artifacts preserved"
          description="Upload .eml files in any Case Workspace to parse headers and relay metadata."
        />
      ) : (
        <div className="space-y-4">
          {records.map((rec) => {
            const fromVal = rec.headers.From || rec.headers.from || '';
            const replyToVal = rec.headers['Reply-To'] || rec.headers['reply-to'] || '';
            const hasReplyMismatch = Boolean(fromVal && replyToVal && fromVal.toLowerCase() !== replyToVal.toLowerCase());

            return (
              <div key={rec.id} className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
                <div className="px-4 py-3.5 bg-[#F8F9FA] border-b border-[#E2E6EA] flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-[#202C39]">
                      {rec.headers.Subject || rec.fileName}
                    </div>
                    <div className="text-[11px] text-[#64748B] mt-0.5 font-mono">
                      {rec.evidenceCode} · {rec.caseNumber} · {rec.fileName}
                    </div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    {hasReplyMismatch && <StatusText value="conflict" />}
                    <button
                      type="button"
                      onClick={() => onOpenEvidence(rec.id)}
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-[#2865A6] hover:underline cursor-pointer"
                    >
                      <span>Open in Evidence Vault</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="p-4 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-[12px] bg-[#F8F9FA] border border-[#E2E6EA] rounded-md p-3.5">
                    {Object.entries(rec.headers).map(([k, v]) => (
                      <div key={k} className="min-w-0 flex gap-2">
                        <span className="font-mono font-medium text-[#64748B] shrink-0">{k}:</span>
                        <span className="font-mono text-[#202C39] break-all">{v}</span>
                      </div>
                    ))}
                  </div>

                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B] mb-1.5">
                      Preserved Message Body
                    </div>
                    <pre className="text-[12px] font-mono text-[#202C39] whitespace-pre-wrap leading-relaxed bg-[#F8F9FA] border border-[#E2E6EA] rounded-md p-3.5">
                      {rec.body}
                    </pre>
                  </div>

                  {rec.indicators.length > 0 && (
                    <div className="pt-3 border-t border-[#ECEFF2]">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B] mb-2">
                        Extracted Indicators ({rec.indicators.length})
                      </div>
                      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[12px]">
                        {rec.indicators.map((i) => (
                          <span key={i.id} className="inline-flex items-center gap-2 font-mono text-[#202C39]">
                            <span>{i.normalizedValue}</span>
                            <StatusText value={i.reviewStatus} />
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

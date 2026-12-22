import { useEffect, useState } from 'react';
import { ArrowLeft, Download, FileSearch, Search, ShieldCheck } from 'lucide-react';
import {
  apiRequest,
  fetchAuthorizedBlob,
  formatBytes,
  formatDateTime,
  humanizeLabel,
  triggerAuthorizedDownload,
} from '../lib/api';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  PageHeading,
  PrimaryButton,
  SecondaryButton,
  StatusText,
  SuccessBanner,
} from '../components/SharedUI';
import type { CaseRecord, CustodyEvent, EvidenceItem, Indicator } from '../types/sentrix';

interface EvidenceDetailData {
  evidence: EvidenceItem;
  caseRecord: CaseRecord;
  custody: CustodyEvent[];
  indicators: Indicator[];
}

export function EvidenceVaultPage({
  initialEvidenceId,
  onOpenCase,
  onNotify,
}: {
  initialEvidenceId?: string;
  onOpenCase?: (caseId: string) => void;
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [items, setItems] = useState<EvidenceItem[] | null>(null);
  const [selectedId, setSelectedId] = useState<string>(initialEvidenceId || '');
  const [detail, setDetail] = useState<EvidenceDetailData | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [extracting, setExtracting] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('q', search.trim());
    if (category !== 'all') params.set('category', category);
    apiRequest<{ evidence: EvidenceItem[] }>(`/api/v1/evidence?${params.toString()}`)
      .then((res) => {
        setItems(res.evidence);
        if (!selectedId && res.evidence[0]) {
          setSelectedId(res.evidence[0].id);
        } else if (selectedId && res.evidence.length > 0 && !res.evidence.some((e) => e.id === selectedId)) {
          setSelectedId(res.evidence[0].id);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load evidence vault.'));
  }, [search, category]);

  const loadDetail = (id: string) => {
    if (!id) {
      setDetail(null);
      return;
    }
    apiRequest<EvidenceDetailData>(`/api/v1/evidence/${id}`)
      .then((res) => {
        setDetail(res);
        setPreviewUrl('');
        if (['.png', '.jpg', '.jpeg'].includes(res.evidence.extension)) {
          fetchAuthorizedBlob(`/api/v1/evidence/${id}/file`)
            .then((blob) => setPreviewUrl(URL.createObjectURL(blob)))
            .catch(() => {});
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load evidence artifact.'));
  };

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId]);

  const handleVerify = async () => {
    if (!selectedId) return;
    setVerifying(true);
    setMessage('');
    setError('');
    try {
      const res = await apiRequest<{ matched: boolean; actualHash: string }>(`/api/v1/evidence/${selectedId}/verify`, {
        method: 'POST',
      });
      const msg = res.matched
        ? `SHA-256 verified against preserved original (${res.actualHash.slice(0, 18)}…).`
        : 'Integrity mismatch detected between disk file and original SHA-256.';
      setMessage(msg);
      onNotify?.(msg, res.matched ? 'success' : 'error');
      loadDetail(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hash verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const handleExtract = async () => {
    if (!selectedId) return;
    setExtracting(true);
    setMessage('');
    setError('');
    try {
      const res = await apiRequest<{ newIndicatorsCount: number; method: string }>(`/api/v1/evidence/${selectedId}/extract`, {
        method: 'POST',
      });
      const msg = `Extraction completed via ${res.method} (${res.newIndicatorsCount} new indicator(s)).`;
      setMessage(msg);
      onNotify?.(msg, 'success');
      loadDetail(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  const handleDownload = async () => {
    if (!detail) return;
    try {
      await triggerAuthorizedDownload(`/api/v1/evidence/${detail.evidence.id}/file?download=1`, detail.evidence.fileName);
      onNotify?.(`Exported ${detail.evidence.fileName}.`, 'success');
      loadDetail(detail.evidence.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeading
        title="Evidence Vault"
        subtitle="Three-panel forensic workspace separating preserved read-only originals from derived text extraction and custody metadata."
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {message && <SuccessBanner message={message} onDismiss={() => setMessage('')} />}

      {!items ? (
        <LoadingRows count={6} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT PANEL: Collection & Evidence List */}
          <aside className="lg:col-span-3 bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
            <div className="p-3 border-b border-[#E2E6EA] bg-[#FAFBFC] space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search evidence..."
                  className="w-full bg-white border border-[#CBD5E1] rounded-md pl-8 pr-2.5 py-1.5 text-[12px] text-[#202C39]"
                />
              </div>
              <select
                aria-label="Filter evidence category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-white border border-[#CBD5E1] rounded-md px-2.5 py-1.5 text-[12px] text-[#202C39]"
              >
                <option value="all">All Categories</option>
                <option value="email">Email (EML)</option>
                <option value="financial_csv">Financial CSV</option>
                <option value="screenshot">Screenshots</option>
                <option value="document">Documents</option>
                <option value="log_json">JSON Logs</option>
                <option value="text_note">Text Transcripts</option>
              </select>
            </div>
            <div className="max-h-[680px] overflow-y-auto divide-y divide-[#F1F3F5]">
              {items.length === 0 ? (
                <div className="p-4 text-[12px] text-[#64748B] text-center">No matching evidence items.</div>
              ) : (
                items.map((ev) => {
                  const isActive = ev.id === selectedId;
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => setSelectedId(ev.id)}
                      className={`w-full text-left px-3.5 py-3 transition-colors cursor-pointer ${
                        isActive ? 'bg-[#EDF3FA]' : 'hover:bg-[#F5F7FA]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-medium text-[#2865A6]">{ev.evidenceCode}</span>
                        <span className="font-mono text-[10px] text-[#64748B]">{formatBytes(ev.sizeBytes)}</span>
                      </div>
                      <div className="text-[12px] font-medium text-[#202C39] truncate mt-0.5">{ev.fileName}</div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                        <span className="truncate">{ev.caseNumber}</span>
                        <StatusText value={ev.verificationStatus} />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* CENTER PANEL: Original Preview & Derived Extraction */}
          <section className="lg:col-span-5 space-y-4">
            {!detail ? (
              <EmptyState title="Select an evidence artifact" description="Choose an item from the vault list to inspect its preserved contents." />
            ) : (
              <>
                <div className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E2E6EA] bg-[#FAFBFC] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-[13px] font-semibold text-[#202C39] truncate">{detail.evidence.fileName}</h2>
                      <div className="text-[11px] text-[#64748B]">
                        Original preserved artifact · {detail.evidence.sourceLabel}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[#64748B] shrink-0">v{detail.evidence.version}</span>
                  </div>
                  <div className="p-4">
                    {previewUrl && (
                      <div className="mb-4 border border-[#E2E6EA] rounded-md overflow-hidden bg-[#F5F6F7]">
                        <img src={previewUrl} alt={detail.evidence.fileName} className="max-h-80 mx-auto object-contain" />
                      </div>
                    )}
                    <div className="text-[11px] font-semibold text-[#64748B] mb-2">
                      Derived Extracted Content ({detail.evidence.extractionMethod ?? 'Not yet extracted'})
                    </div>
                    <pre className="bg-[#F8FAFC] border border-[#E2E6EA] rounded-md p-3.5 text-[12px] font-mono text-[#202C39] overflow-x-auto whitespace-pre-wrap max-h-[420px] leading-relaxed">
                      {detail.evidence.extractedText || 'No extracted text recorded. Click "Run Extraction" in the right panel.'}
                    </pre>
                  </div>
                </div>

                {detail.evidence.parsedHeaders && Object.keys(detail.evidence.parsedHeaders).length > 0 && (
                  <div className="bg-white border border-[#E2E6EA] rounded-md p-4">
                    <h3 className="text-[13px] font-semibold text-[#202C39] mb-2.5">Parsed Email Headers</h3>
                    <div className="divide-y divide-[#F1F3F5] text-[12px]">
                      {Object.entries(detail.evidence.parsedHeaders).map(([k, v]) => (
                        <div key={k} className="py-1.5 grid grid-cols-1 sm:grid-cols-3 gap-1">
                          <div className="font-mono text-[#64748B]">{k}</div>
                          <div className="sm:col-span-2 font-mono text-[#202C39] break-all">{v}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          {/* RIGHT PANEL: Metadata, Hash, Indicators & Custody */}
          <aside className="lg:col-span-4 space-y-4">
            {detail && (
              <>
                <div className="bg-white border border-[#E2E6EA] rounded-md p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[13px] font-semibold text-[#202C39]">Artifact Metadata &amp; Integrity</h3>
                    <StatusText value={detail.evidence.verificationStatus} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <PrimaryButton onClick={handleVerify} disabled={verifying} className="flex-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{verifying ? 'Verifying...' : 'Verify SHA-256'}</span>
                    </PrimaryButton>
                    <SecondaryButton onClick={handleExtract} disabled={extracting}>
                      <FileSearch className="w-3.5 h-3.5" />
                      <span>{extracting ? 'Running...' : 'Extract'}</span>
                    </SecondaryButton>
                    <SecondaryButton onClick={handleDownload}>
                      <Download className="w-3.5 h-3.5" />
                      <span>Export</span>
                    </SecondaryButton>
                  </div>

                  <dl className="pt-2 border-t border-[#E2E6EA] space-y-2 text-[12px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Evidence ID</dt>
                      <dd className="font-mono text-[#2865A6]">{detail.evidence.evidenceCode}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Parent Case</dt>
                      <dd>
                        {onOpenCase ? (
                          <button
                            type="button"
                            onClick={() => onOpenCase(detail.caseRecord.id)}
                            className="font-mono text-[#2865A6] hover:underline cursor-pointer"
                          >
                            {detail.caseRecord.caseNumber}
                          </button>
                        ) : (
                          <span className="font-mono text-[#202C39]">{detail.caseRecord.caseNumber}</span>
                        )}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">File Type / Size</dt>
                      <dd className="font-mono text-[#202C39]">{detail.evidence.extension} · {formatBytes(detail.evidence.sizeBytes)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Uploaded By</dt>
                      <dd className="text-[#202C39]">{detail.evidence.uploadedByName}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Received</dt>
                      <dd className="font-mono text-[#202C39]">{formatDateTime(detail.evidence.uploadedAt)}</dd>
                    </div>
                    <div className="pt-2 border-t border-[#F1F3F5]">
                      <dt className="text-[#64748B] mb-1">SHA-256 Digest (Original)</dt>
                      <dd className="font-mono text-[11px] text-[#202C39] break-all bg-[#F5F6F7] border border-[#E2E6EA] rounded px-2 py-1.5">
                        {detail.evidence.sha256Original}
                      </dd>
                    </div>
                  </dl>
                  <p className="text-[11px] text-[#64748B] leading-relaxed">
                    Hash verification confirms byte consistency against the stored file; it does not alone establish authenticity or legal admissibility.
                  </p>
                </div>

                <div className="bg-white border border-[#E2E6EA] rounded-md p-4">
                  <h3 className="text-[13px] font-semibold text-[#202C39] mb-2.5">
                    Extracted Indicators ({detail.indicators.length})
                  </h3>
                  {detail.indicators.length === 0 ? (
                    <p className="text-[12px] text-[#64748B]">No indicators extracted from this artifact.</p>
                  ) : (
                    <div className="divide-y divide-[#F1F3F5] max-h-48 overflow-y-auto">
                      {detail.indicators.map((ind) => (
                        <div key={ind.id} className="py-1.5 text-[12px]">
                          <div className="font-mono text-[#2865A6] break-all">{ind.normalizedValue}</div>
                          <div className="text-[10px] text-[#64748B]">{ind.type.toUpperCase()} · {humanizeLabel(ind.discoveryMethod)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-[#E2E6EA] rounded-md p-4">
                  <h3 className="text-[13px] font-semibold text-[#202C39] mb-2.5">Chain of Custody</h3>
                  <div className="space-y-2.5 max-h-64 overflow-y-auto">
                    {detail.custody.map((c) => (
                      <div key={c.id} className="border-b border-[#F1F3F5] last:border-0 pb-2 last:pb-0 text-[12px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#202C39]">{humanizeLabel(c.action)}</span>
                          <span className="font-mono text-[10px] text-[#64748B]">{formatDateTime(c.timestamp)}</span>
                        </div>
                        <p className="text-[11px] text-[#64748B] mt-0.5">{c.details}</p>
                        <div className="font-mono text-[10px] text-[#94A3B8] mt-0.5 truncate">
                          {c.actorName} · hash: {c.eventHash.slice(0, 12)}…
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

export function EvidenceDetailPage({
  evidenceId,
  onBack,
  onOpenCase,
  onNotify,
}: {
  evidenceId: string;
  onBack: () => void;
  onOpenCase: (caseId: string) => void;
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}) {
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#64748B] hover:text-[#202C39] cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Evidence Vault</span>
      </button>
      <EvidenceVaultPage initialEvidenceId={evidenceId} onOpenCase={onOpenCase} onNotify={onNotify} />
    </div>
  );
}

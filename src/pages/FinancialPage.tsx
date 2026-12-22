import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Upload } from 'lucide-react';
import { apiRequest, formatInr } from '../lib/api';
import {
  ErrorBanner,
  LoadingRows,
  MetricTile,
  NoticeBanner,
  PageHeading,
  StatusText,
  SuccessBanner,
} from '../components/SharedUI';
import type { CaseRecord, FinancialTransaction } from '../types/sentrix';

interface FinancialData {
  transactions: FinancialTransaction[];
  summary: {
    totalAmountInr: number;
    totalTransactions: number;
    duplicateUtrCount: number;
    repeatedBeneficiariesCount: number;
  };
  beneficiaries: Array<{ identifier: string; count: number; totalInr: number; caseCount: number }>;
  channels: Array<{ channel: string; amountInr: number }>;
}

const COLORS = ['#2865A6', '#477CAC', '#49836C', '#BD8B3F'];

export function FinancialPage({ onNotify }: { onNotify?: (message: string, tone?: 'success' | 'error') => void }) {
  const [data, setData] = useState<FinancialData | null>(null);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [caseFilter, setCaseFilter] = useState('all');
  const [importCaseId, setImportCaseId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = () => {
    const params = caseFilter !== 'all' ? `?caseId=${caseFilter}` : '';
    apiRequest<FinancialData>(`/api/v1/intelligence/financial${params}`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load financial records.'));
  };

  useEffect(() => {
    apiRequest<{ cases: CaseRecord[] }>('/api/v1/cases')
      .then((res) => {
        setCases(res.cases);
        if (res.cases[0]) setImportCaseId(res.cases[0].id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [caseFilter]);

  const handleCsvUpload = async (file: File) => {
    if (!importCaseId) return;
    setError('');
    setMessage('');
    try {
      const csvText = await file.text();
      const res = await apiRequest<{ importedCount: number; duplicateCount: number; evidenceCode: string }>(
        `/api/v1/cases/${importCaseId}/transactions/import`,
        {
          method: 'POST',
          body: JSON.stringify({ fileName: file.name, csvText }),
        }
      );
      const msg = `Imported ${res.importedCount} row(s) into ${res.evidenceCode} (${res.duplicateCount} duplicate UTR row(s) flagged).`;
      setMessage(msg);
      onNotify?.(msg, 'success');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV import failed.');
    }
  };

  if (error && !data) return <ErrorBanner message={error} />;
  if (!data) return <LoadingRows count={6} />;

  return (
    <div className="space-y-5">
      <PageHeading
        title="Financial Intelligence"
        subtitle="Inspect supplied synthetic transaction CSV records, repeated beneficiary handles, duplicate UTR references, and channel concentration."
      />
      <NoticeBanner
        title="No Live Banking Access"
        message="This module analyzes user-supplied synthetic CSV files only. It never connects to live bank accounts, traces live funds, or initiates freezes."
      />
      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {message && <SuccessBanner message={message} onDismiss={() => setMessage('')} />}

      <div className="bg-white border border-[#E2E6EA] rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <label htmlFor="fin-case-filter" className="text-[12px] text-[#64748B]">Case Filter:</label>
          <select
            id="fin-case-filter"
            value={caseFilter}
            onChange={(e) => setCaseFilter(e.target.value)}
            className="bg-white border border-[#CBD5E1] rounded-md px-3 py-1.5 text-[12px] text-[#202C39]"
          >
            <option value="all">All Authorized Cases</option>
            {cases.map((c) => <option key={c.id} value={c.id}>{c.caseNumber}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select destination case for CSV import"
            value={importCaseId}
            onChange={(e) => setImportCaseId(e.target.value)}
            className="bg-white border border-[#CBD5E1] rounded-md px-3 py-1.5 text-[12px] text-[#202C39]"
          >
            {cases.map((c) => <option key={c.id} value={c.id}>Import to: {c.caseNumber}</option>)}
          </select>
          <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#2865A6] text-white text-[12px] font-medium hover:bg-[#1F538C] cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            <span>Import CSV</span>
            <input
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleCsvUpload(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricTile label="Total Supplied Amount" value={formatInr(data.summary.totalAmountInr)} tone="blue" />
        <MetricTile label="Transaction Rows" value={data.summary.totalTransactions} />
        <MetricTile label="Duplicate UTRs" value={data.summary.duplicateUtrCount} tone={data.summary.duplicateUtrCount > 0 ? 'danger' : 'success'} />
        <MetricTile label="Repeated Beneficiaries" value={data.summary.repeatedBeneficiariesCount} tone="warning" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-[#E2E6EA] rounded-md p-4">
          <h2 className="text-[13px] font-semibold text-[#202C39] mb-3">Volume by Beneficiary Identifier (INR)</h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.beneficiaries.slice(0, 6)} layout="vertical" margin={{ left: 10, right: 16 }}>
                <CartesianGrid stroke="#EEF1F4" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#64748B', fontSize: 11 }} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} axisLine={{ stroke: '#E2E6EA' }} tickLine={false} />
                <YAxis type="category" dataKey="identifier" width={150} tick={{ fill: '#202C39', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#E2E6EA', fontSize: 12, color: '#202C39' }} formatter={(v) => formatInr(Number(v))} />
                <Bar dataKey="totalInr" radius={[0, 2, 2, 0]} maxBarSize={20}>
                  {data.beneficiaries.slice(0, 6).map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-[#E2E6EA] rounded-md p-4">
          <h2 className="text-[13px] font-semibold text-[#202C39] mb-3">Channel Breakdown (INR)</h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.channels}>
                <CartesianGrid stroke="#EEF1F4" vertical={false} />
                <XAxis dataKey="channel" tick={{ fill: '#202C39', fontSize: 12 }} axisLine={{ stroke: '#E2E6EA' }} tickLine={false} />
                <YAxis tick={{ fill: '#64748B', fontSize: 11 }} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#E2E6EA', fontSize: 12, color: '#202C39' }} formatter={(v) => formatInr(Number(v))} />
                <Bar dataKey="amountInr" fill="#49836C" radius={[2, 2, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="bg-white border border-[#E2E6EA] rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E2E6EA] bg-[#FAFBFC]">
          <h2 className="text-[13px] font-semibold text-[#202C39]">Transaction Records (Synthetic)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E6EA] text-[11px] font-semibold text-[#64748B]">
                <th className="py-2.5 px-4">UTR Reference</th>
                <th className="py-2.5 px-3">Case</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Beneficiary</th>
                <th className="py-2.5 px-3">Channel</th>
                <th className="py-2.5 px-3">Pattern</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F3F5] text-[12px]">
              {data.transactions.map((t) => (
                <tr key={t.id} className="hover:bg-[#F5F7FA]">
                  <td className="py-2.5 px-4 font-mono text-[#2865A6] whitespace-nowrap">{t.utrReference}</td>
                  <td className="py-2.5 px-3 font-mono text-[#64748B] whitespace-nowrap">{t.caseNumber}</td>
                  <td className="py-2.5 px-3 font-mono text-[#64748B] whitespace-nowrap">{t.transactionDate}</td>
                  <td className="py-2.5 px-3 font-mono text-[#202C39]">{t.beneficiaryUpi || t.beneficiaryAccount}</td>
                  <td className="py-2.5 px-3 text-[#64748B]">{t.channel}</td>
                  <td className="py-2.5 px-3"><StatusText value={t.status} /></td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#202C39] whitespace-nowrap">{formatInr(t.amountInr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

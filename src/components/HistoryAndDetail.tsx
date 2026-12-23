import { useState, useEffect } from 'react';
import { Search, ArrowUpRight, ArrowDownLeft, ArrowLeft, CheckCheck, ShieldAlert, Printer, Flag } from 'lucide-react';
import { apiFetch } from '../api';
import { formatINR } from '../utils/currency';
import { playToneFeedback } from '../utils/speech';
import type { RiskFeature, TransactionRecord, UserProfile } from '../types';
import { TickStatus } from './TickStatus';

export function TransactionHistoryView({
  user,
  onSelectTransaction,
}: {
  user: UserProfile;
  onSelectTransaction: (txId: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [items, setItems] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<{ transactions: TransactionRecord[] }>(
      `/api/transactions?filter=${encodeURIComponent(filter)}&search=${encodeURIComponent(search)}`
    )
      .then((res) => {
        if (active) setItems(res.transactions);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter, search]);

  const filters = [
    { id: 'all', label: 'All' },
    { id: 'sent', label: 'Sent' },
    { id: 'received', label: 'Received' },
    { id: 'pending', label: 'Blue Tick' },
    { id: 'confirmed', label: 'Green Tick' },
    { id: 'blocked', label: 'Blocked' },
  ];

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Transaction History</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Blue Tick = Sent from wallet · Green Tick = Confirmed by receiver
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, ID, mobile…"
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {/* Interactive Filter Segmented Bar */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 overflow-x-auto">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              filter === f.id
                ? 'bg-white dark:bg-[#0b192c] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden hc-surface">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No transactions found matching this filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((tx) => {
              const isSent = tx.sender_id === user.id;
              const counterparty = isSent ? tx.receiver_name : tx.sender_name;
              const counterpartyMobile = isSent ? tx.receiver_mobile : tx.sender_mobile;
              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onSelectTransaction(tx.id)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                        tx.status === 'blocked_high_risk'
                          ? 'bg-rose-100 dark:bg-rose-950 text-rose-600'
                          : isSent
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600'
                      }`}
                    >
                      {isSent ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownLeft className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {isSent ? `To ${counterparty}` : `From ${counterparty}`}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {counterpartyMobile} · {tx.category} · {new Date(tx.created_at).toLocaleDateString('en-IN')}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <div
                      className={`text-sm font-bold font-mono tabular-nums ${
                        tx.status === 'blocked_high_risk'
                          ? 'text-rose-600 line-through'
                          : isSent
                          ? 'text-slate-900 dark:text-white'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {isSent ? '-' : '+'}
                      {formatINR(tx.amount)}
                    </div>
                    <div className="flex justify-end">
                      <TickStatus status={tx.status} />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function TransactionDetailView({
  txId,
  user,
  onBack,
  onChanged,
  onReportScam,
}: {
  txId: string;
  user: UserProfile;
  onBack: () => void;
  onChanged: () => void;
  onReportScam: (mobile: string, txId: string) => void;
}) {
  const [tx, setTx] = useState<TransactionRecord | null>(null);
  const [risk, setRisk] = useState<{
    risk_score: number;
    risk_status: string;
    engine_type: string;
    ai_explanation: string;
    features: RiskFeature[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await apiFetch<{
        transaction: TransactionRecord;
        riskAnalysis: typeof risk;
      }>(`/api/transactions/${txId}`);
      setTx(res.transaction);
      setRisk(res.riskAnalysis);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [txId]);

  if (loading || !tx) {
    return (
      <div className="max-w-2xl mx-auto p-8 bg-white dark:bg-[#0b192c] rounded-2xl border border-slate-200 dark:border-slate-800 text-sm text-slate-500">
        Loading transaction details…
      </div>
    );
  }

  const isReceiver = tx.receiver_id === user.id;
  const isSender = tx.sender_id === user.id;
  const counterpartyMobile = isSender ? tx.receiver_mobile : tx.sender_mobile;

  async function handleConfirm() {
    setConfirming(true);
    try {
      await apiFetch(`/api/payments/${tx!.id}/confirm-receipt`, { method: 'POST' });
      playToneFeedback('success');
      await load();
      onChanged();
    } finally {
      setConfirming(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" /> Back to History
      </button>

      <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6 hc-surface">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
          <div>
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{tx.tx_code}</p>
            <h2 className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {formatINR(tx.amount)}
            </h2>
            <div className="mt-2">
              <TickStatus status={tx.status} />
            </div>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Receipt
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
          <div className="flex justify-between py-2.5">
            <span className="text-slate-500 dark:text-slate-400">From</span>
            <span className="font-semibold text-slate-900 dark:text-white">
              {tx.sender_name} ({tx.sender_mobile})
            </span>
          </div>
          <div className="flex justify-between py-2.5">
            <span className="text-slate-500 dark:text-slate-400">To</span>
            <span className="font-semibold text-slate-900 dark:text-white">
              {tx.receiver_name} ({tx.receiver_mobile})
            </span>
          </div>
          <div className="flex justify-between py-2.5">
            <span className="text-slate-500 dark:text-slate-400">Category</span>
            <span className="text-slate-900 dark:text-white">{tx.category}</span>
          </div>
          <div className="flex justify-between py-2.5">
            <span className="text-slate-500 dark:text-slate-400">Mode</span>
            <span className="text-slate-900 dark:text-white capitalize">{tx.mode}</span>
          </div>
          <div className="flex justify-between py-2.5">
            <span className="text-slate-500 dark:text-slate-400">Sent Timestamp</span>
            <span className="font-mono text-xs text-slate-700 dark:text-slate-300">
              {new Date(tx.created_at).toLocaleString('en-IN')}
            </span>
          </div>
          {tx.confirmed_at && (
            <div className="flex justify-between py-2.5">
              <span className="text-slate-500 dark:text-slate-400">Confirmed Timestamp</span>
              <span className="font-mono text-xs text-emerald-700 dark:text-emerald-400">
                {new Date(tx.confirmed_at).toLocaleString('en-IN')}
              </span>
            </div>
          )}
          {tx.note && (
            <div className="flex justify-between py-2.5">
              <span className="text-slate-500 dark:text-slate-400">Note</span>
              <span className="text-slate-900 dark:text-white">{tx.note}</span>
            </div>
          )}
        </div>

        {/* AI Risk Report Summary */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
            <ShieldAlert className="w-4 h-4 text-sky-600" />
            AI Risk Assessment: {tx.risk_score}/100 · {tx.risk_status}
          </div>
          {risk ? (
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{risk.ai_explanation}</p>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Scored at transfer time by the transparent rule-based risk engine.
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          {isReceiver && tx.status === 'sent_pending_confirm' && (
            <button
              type="button"
              disabled={confirming}
              onClick={handleConfirm}
              className="flex-1 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCheck className="w-4 h-4" />
              {confirming ? 'Confirming…' : 'Confirm Receipt (Green Tick)'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onReportScam(counterpartyMobile, tx.id)}
            className="px-4 py-3 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Flag className="w-4 h-4" /> Report Suspicious Activity
          </button>
        </div>
      </div>
    </div>
  );
}

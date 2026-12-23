import { useState, useEffect } from 'react';
import {
  CreditCard,
  Trash2,
  Plus,
  AlertTriangle,
  Star,
  ArrowLeftRight,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { apiFetch } from '../api';
import { convertCurrency, formatINR, REFERENCE_RATES_FROM_INR } from '../utils/currency';
import type { CreditCardItem, OfflineQueueItem } from '../types';

// ---------- CREDIT CARDS (MASKED ONLY — NO CVV!) ----------
export function CreditCardsView() {
  const [cards, setCards] = useState<CreditCardItem[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [nickname, setNickname] = useState('');
  const [cardType, setCardType] = useState('Visa');
  const [last4, setLast4] = useState('');
  const [expiry, setExpiry] = useState('12/29');
  const [limit, setLimit] = useState('50000');
  const [error, setError] = useState('');

  async function load() {
    const res = await apiFetch<{ cards: CreditCardItem[] }>('/api/cards');
    setCards(res.cards);
  }
  useEffect(() => {
    load().catch(() => {});
  }, []);

  async function addCard(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/cards', {
        method: 'POST',
        body: JSON.stringify({
          nickname,
          cardType,
          last4,
          expiry,
          creditLimit: Number(limit),
          spendAlertThreshold: Math.round(Number(limit) * 0.2),
        }),
      });
      setNickname('');
      setLast4('');
      setShowAdd(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add demo card.');
    }
  }

  async function removeCard(id: string) {
    await apiFetch(`/api/cards/${id}`, { method: 'DELETE' });
    await load();
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Demo Credit Cards</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Masked demo cards only. No CVV or full card numbers are ever collected or processed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="px-4 py-2.5 rounded-lg bg-[#0b192c] dark:bg-sky-600 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add Demo Card
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={addCard}
          className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 hc-surface"
        >
          {error && <p className="text-xs text-rose-600">{error}</p>}
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              required
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Card nickname"
              className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
            <select
              value={cardType}
              onChange={(e) => setCardType(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            >
              <option>Visa</option>
              <option>RuPay</option>
              <option>Mastercard</option>
            </select>
            <input
              required
              maxLength={4}
              value={last4}
              onChange={(e) => setLast4(e.target.value.replace(/\D/g, ''))}
              placeholder="Last 4 digits only"
              className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white"
            />
            <input
              required
              value={expiry}
              onChange={(e) => setExpiry(e.target.value)}
              placeholder="MM/YY"
              className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white"
            />
            <input
              required
              type="number"
              min="1000"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              placeholder="Demo limit"
              className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white"
            />
          </div>
          <button type="submit" className="px-5 py-2.5 rounded-lg bg-sky-600 text-white text-sm font-semibold cursor-pointer">
            Save Masked Demo Card
          </button>
        </form>
      )}

      <div className="grid md:grid-cols-2 gap-5">
        {cards.map((c) => {
          const usedPct = Math.round(((c.credit_limit - c.available_credit) / c.credit_limit) * 100);
          return (
            <div
              key={c.id}
              className="rounded-2xl p-6 bg-[#0b192c] text-white border border-slate-800 space-y-5 relative overflow-hidden"
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-sky-300">{c.card_type} · Demo</p>
                  <h3 className="text-lg font-bold mt-0.5">{c.nickname}</h3>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${c.nickname}`}
                  onClick={() => removeCard(c.id)}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="font-mono text-xl tracking-widest tabular-nums">
                •••• •••• •••• {c.last4}
              </div>
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Expiry: {c.expiry}</span>
                <span>Alert above: {formatINR(c.spend_alert_threshold)}</span>
              </div>
              <div className="space-y-1.5 pt-2 border-t border-white/10">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Available Demo Credit</span>
                  <span className="font-mono font-semibold tabular-nums">{formatINR(c.available_credit)} / {formatINR(c.credit_limit)}</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-sky-400" style={{ width: `${Math.max(2, usedPct)}%` }} />
                </div>
              </div>
            </div>
          );
        })}
        {cards.length === 0 && (
          <div className="md:col-span-2 bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500">
            <CreditCard className="w-8 h-8 mx-auto mb-2 text-slate-400" />
            No demo cards added yet.
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- SCAM ALERTS & COMMUNITY REPORTING ----------
export function ScamAlertsView({
  initialTarget,
  initialTxId,
}: {
  initialTarget?: string;
  initialTxId?: string;
}) {
  const [search, setSearch] = useState(initialTarget || '');
  const [summary, setSummary] = useState<Array<{ target_mobile: string; report_count: number; registered_name: string | null; avg_rating: number | null }>>([]);
  const [reports, setReports] = useState<Array<{ id: string; target_mobile: string; reason: string; description: string; severity: string; status: string; created_at: string }>>([]);
  const [mobile, setMobile] = useState(initialTarget || '');
  const [reason, setReason] = useState('Suspicious Payment Request');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState('medium');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [rateMobile, setRateMobile] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    const res = await apiFetch<{
      summary: typeof summary;
      reports: typeof reports;
    }>(`/api/scam-alerts?mobile=${encodeURIComponent(search)}`);
    setSummary(res.summary);
    setReports(res.reports);
  }

  useEffect(() => {
    load().catch(() => {});
  }, [search]);

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch('/api/scam-alerts', {
        method: 'POST',
        body: JSON.stringify({ targetMobile: mobile, transactionId: initialTxId, reason, description, severity }),
      });
      setDescription('');
      setMsg('Unverified community report submitted for review.');
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Report failed.');
    }
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({ targetMobile: rateMobile, rating, comment }),
      });
      setComment('');
      setMsg('Safety rating submitted.');
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Rating failed.');
    }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Scam Alerts &amp; Community Safety</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Reports shown here are user-submitted and unverified. They help raise caution alerts and are not legal proof of fraud.
        </p>
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sm text-sky-900 dark:text-sky-200">
          {msg}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 hc-surface">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Reported Numbers</h3>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter mobile…"
                className="w-40 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {summary.map((s) => (
                <div key={s.target_mobile} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {s.target_mobile}
                      {s.registered_name && <span className="font-sans font-normal text-slate-500"> · {s.registered_name}</span>}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {s.report_count} unverified report(s) · {s.avg_rating ? `Safety rating ★ ${s.avg_rating}/5` : 'No rating yet'}
                    </div>
                  </div>
                  <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
                </div>
              ))}
              {summary.length === 0 && <p className="py-6 text-center text-xs text-slate-500">No open community reports matched.</p>}
            </div>
          </div>

          <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 hc-surface">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Recent Unverified Reports</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {reports.slice(0, 6).map((r) => (
                <div key={r.id} className="py-3 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">{r.reason} · <span className="font-mono">{r.target_mobile}</span></span>
                    <span className="text-amber-700 dark:text-amber-400 capitalize">{r.status.replace('_', ' ')}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{r.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <form onSubmit={submitReport} className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 hc-surface">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Report Suspicious Number</h3>
            <input
              required
              maxLength={10}
              value={mobile}
              onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))}
              placeholder="10-digit mobile number"
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white"
            />
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            >
              <option>Suspicious Payment Request</option>
              <option>Impersonation Call</option>
              <option>Lottery / Prize Claim</option>
              <option>Fake Refund Link</option>
            </select>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            >
              <option value="low">Low concern</option>
              <option value="medium">Medium concern</option>
              <option value="high">High concern</option>
            </select>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what happened..."
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
            <button type="submit" className="w-full py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold cursor-pointer">
              Submit Unverified Report
            </button>
          </form>

          <form onSubmit={submitReview} className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 hc-surface">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Star className="w-4 h-4 text-amber-500" /> Rate a Contact
            </h3>
            <input
              required
              maxLength={10}
              value={rateMobile}
              onChange={(e) => setRateMobile(e.target.value.replace(/\D/g, ''))}
              placeholder="10-digit mobile"
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white"
            />
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  className={`p-1.5 cursor-pointer ${n <= rating ? 'text-amber-500' : 'text-slate-300 dark:text-slate-600'}`}
                >
                  <Star className="w-5 h-5 fill-current" />
                </button>
              ))}
            </div>
            <input
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Short review comment"
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
            <button type="submit" className="w-full py-2.5 rounded-lg bg-[#0b192c] dark:bg-sky-600 text-white text-sm font-semibold cursor-pointer">
              Save Safety Rating
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

// ---------- CURRENCY CONVERTER ----------
export function CurrencyConverterView() {
  const [amount, setAmount] = useState('1000');
  const [from, setFrom] = useState('INR');
  const [to, setTo] = useState('USD');
  const codes = Object.keys(REFERENCE_RATES_FROM_INR);
  const converted = convertCurrency(Number(amount) || 0, from, to);

  return (
    <div className="max-w-2xl mx-auto bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 hc-surface">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">International Currency Converter</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Estimated reference conversion rates only. This calculator does not execute actual international remittance.
        </p>
      </div>
      <div className="grid sm:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-5">
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Amount</label>
          <input
            type="number"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-lg font-mono font-bold text-slate-900 dark:text-white tabular-nums"
          />
        </div>
        <div className="sm:col-span-3">
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">From</label>
          <select
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
          >
            {codes.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="sm:col-span-1 flex justify-center pb-1">
          <button
            type="button"
            aria-label="Swap currencies"
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
            className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>
        </div>
        <div className="sm:col-span-3">
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">To</label>
          <select
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
          >
            {codes.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>

      <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <p className="text-xs text-slate-500 dark:text-slate-400">Estimated Value</p>
        <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
          {REFERENCE_RATES_FROM_INR[to]?.symbol}{converted.toLocaleString('en-IN', { maximumFractionDigits: 2 })} {to}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono">
          1 {from} ≈ {convertCurrency(1, from, to).toFixed(4)} {to} (static reference estimate)
        </p>
      </div>
    </div>
  );
}

// ---------- OFFLINE WALLET SIMULATION QUEUE ----------
export function OfflineWalletView({ onSynced }: { onSynced: () => void }) {
  const [items, setItems] = useState<OfflineQueueItem[]>([]);
  const [mobile, setMobile] = useState('9123456780');
  const [amount, setAmount] = useState('250');
  const [note, setNote] = useState('Simulated offline transfer');
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await apiFetch<{ items: OfflineQueueItem[] }>('/api/offline');
    setItems(res.items);
  }
  useEffect(() => {
    load().catch(() => {});
  }, []);

  async function queuePayment(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch('/api/offline/queue', {
        method: 'POST',
        body: JSON.stringify({
          clientQueueId: `off_${Date.now()}`,
          recipientMobile: mobile,
          amount: Number(amount),
          note,
        }),
      });
      setMsg('Queued offline payment request. It is NOT settled until synchronized with the server.');
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to queue.');
    }
  }

  async function syncQueue() {
    setBusy(true);
    setMsg('');
    try {
      const res = await apiFetch<{ syncedCount: number }>('/api/offline/sync', {
        method: 'POST',
        body: JSON.stringify({ pin }),
      });
      setMsg(`Synchronized ${res.syncedCount} queued request(s) with server reconciliation.`);
      setPin('');
      await load();
      onSynced();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <WifiOff className="w-5 h-5 text-sky-600" /> Offline Wallet Queue (Simulation)
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Demonstrates queuing demo wallet requests offline with duplicate prevention, conflict detection, and server reconciliation. Not a real bank transfer.
        </p>
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sm text-sky-900 dark:text-sky-200">
          {msg}
        </div>
      )}

      <div className="grid md:grid-cols-12 gap-6 items-start">
        <form onSubmit={queuePayment} className="md:col-span-5 bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 hc-surface">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Queue Offline Request</h3>
          <input
            required
            maxLength={10}
            value={mobile}
            onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))}
            placeholder="Recipient mobile"
            className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white"
          />
          <input
            required
            type="number"
            min="1"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount INR"
            className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white"
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note"
            className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
          />
          <button type="submit" className="w-full py-2.5 rounded-lg bg-[#0b192c] dark:bg-sky-600 text-white text-sm font-semibold cursor-pointer">
            Add to Pending Queue
          </button>
        </form>

        <div className="md:col-span-7 bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 hc-surface">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Queued Items ({items.length})</h3>
            <div className="flex items-center gap-2">
              <input
                type="password"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder="PIN to sync"
                className="w-28 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={busy || pin.length < 4}
                onClick={syncQueue}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Sync Now
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((it) => (
              <div key={it.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                <div>
                  <div className="font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatINR(it.amount)} → {it.receiver_mobile}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {it.note} {it.conflict_reason ? `· Conflict: ${it.conflict_reason}` : ''}
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold capitalize ${
                    it.status === 'synced'
                      ? 'text-emerald-600'
                      : it.status === 'conflict'
                      ? 'text-rose-600'
                      : 'text-amber-600'
                  }`}
                >
                  {it.status}
                </span>
              </div>
            ))}
            {items.length === 0 && <p className="py-6 text-center text-xs text-slate-500">Queue is empty.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- ANALYTICS DASHBOARD ----------
const CHART_COLORS = ['#0284c7', '#0b192c', '#10b981', '#d97706', '#64748b', '#0891b2'];

export function AnalyticsView() {
  const [data, setData] = useState<{
    totalSent: number;
    totalReceived: number;
    weeklyExpenses: number;
    monthlyExpenses: number;
    transactionCount: number;
    categories: Array<{ name: string; value: number }>;
    dailyTrend: Array<{ day: string; sent: number; received: number }>;
    balanceTrend: Array<{ day: string; balance: number }>;
  } | null>(null);

  useEffect(() => {
    apiFetch<NonNullable<typeof data>>('/api/analytics').then(setData).catch(() => {});
  }, []);

  if (!data) {
    return <div className="p-8 text-sm text-slate-500">Loading wallet analytics…</div>;
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Transaction Analytics</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Spending breakdown and wallet trends computed live from your SQLite ledger.
        </p>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Sent', value: formatINR(data.totalSent) },
          { label: 'Total Received', value: formatINR(data.totalReceived) },
          { label: 'Last 7 Days Spend', value: formatINR(data.weeklyExpenses) },
          { label: 'Last 30 Days Spend', value: formatINR(data.monthlyExpenses) },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 hc-surface">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">{kpi.value}</p>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 hc-surface">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">7-Day Sent vs Received</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.dailyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip formatter={(v) => formatINR(Number(v))} />
                <Bar dataKey="sent" name="Sent" fill="#0b192c" radius={[4, 4, 0, 0]} />
                <Bar dataKey="received" name="Received" fill="#0284c7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 hc-surface">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Spending Categories</h3>
          {data.categories.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">No outgoing spend yet.</div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.categories} dataKey="value" nameKey="name" outerRadius={85} innerRadius={48} paddingAngle={2}>
                    {data.categories.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => formatINR(Number(v))} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 hc-surface">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Wallet Balance Trajectory (7 Days)</h3>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.balanceTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip formatter={(v) => formatINR(Number(v))} />
              <Area type="monotone" dataKey="balance" stroke="#0284c7" fill="#0284c7" fillOpacity={0.14} strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

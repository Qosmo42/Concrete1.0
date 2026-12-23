import { useState, useEffect } from 'react';
import {
  Search,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  ArrowLeft,
  Volume2,
  Check,
  Printer,
  Copy,
  Delete,
  Lock,
  AlertTriangle,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell, ReferenceLine } from 'recharts';
import { apiFetch } from '../api';
import { getTranslations } from '../i18n/translations';
import { formatINR } from '../utils/currency';
import { playToneFeedback, speakText } from '../utils/speech';
import type {
  LanguageCode,
  RiskAnalysisResponse,
  SendDraft,
  TransactionRecord,
  UserProfile,
  WalletContact,
} from '../types';
import { Avatar } from './Avatar';
import { TickStatus } from './TickStatus';

const CATEGORIES = ['Transfer', 'Food & Dining', 'Utilities', 'Healthcare', 'Education', 'Transport', 'Shopping'];

export function SendMoneyFlow({
  user,
  language,
  autoRead,
  initialDraft,
  onClearDraft,
  onPaymentComplete,
  onOpenHistoryDetail,
}: {
  user: UserProfile;
  language: LanguageCode;
  autoRead: boolean;
  initialDraft: SendDraft | null;
  onClearDraft: () => void;
  onPaymentComplete: () => void;
  onOpenHistoryDetail: (txId: string) => void;
}) {
  // Steps: 1=recipient, 2=amount, 3=summary, 4=risk, 5=pin, 6=success_receipt
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [query, setQuery] = useState('');
  const [contacts, setContacts] = useState<WalletContact[]>([]);
  const [selectedRecipient, setSelectedRecipient] = useState<WalletContact | null>(null);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Transfer');
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<'wallet' | 'qr' | 'voice'>('wallet');
  const [risk, setRisk] = useState<RiskAnalysisResponse | null>(null);
  const [warningAck, setWarningAck] = useState(false);
  const [pin, setPin] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => `idem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const [receiptTx, setReceiptTx] = useState<TransactionRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(false);

  const t = getTranslations(language);

  useEffect(() => {
    let active = true;
    apiFetch<{ users: WalletContact[] }>(`/api/users/search?q=${encodeURIComponent(query)}`)
      .then((res) => {
        if (active) setContacts(res.users);
      })
      .catch(() => {
        // ignore search error
      });
    return () => {
      active = false;
    };
  }, [query]);

  // Apply voice or QR pre-fill draft
  useEffect(() => {
    if (!initialDraft) return;
    if (initialDraft.amount) setAmount(initialDraft.amount);
    if (initialDraft.note) setNote(initialDraft.note);
    if (initialDraft.mode) setMode(initialDraft.mode);
    if (initialDraft.mobile && initialDraft.mobile.length === 10) {
      apiFetch<{ user: WalletContact }>(`/api/users/by-mobile/${initialDraft.mobile}`)
        .then((res) => {
          setSelectedRecipient(res.user);
          setStep(initialDraft.amount ? 3 : 2);
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'Recipient not found.');
          setQuery(initialDraft.mobile || '');
        })
        .finally(() => onClearDraft());
    } else {
      onClearDraft();
    }
  }, [initialDraft, onClearDraft]);

  function resetFlow() {
    setStep(1);
    setSelectedRecipient(null);
    setAmount('');
    setNote('');
    setRisk(null);
    setWarningAck(false);
    setPin('');
    setReceiptTx(null);
    setError('');
    setMode('wallet');
    setIdempotencyKey(`idem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  }

  async function lookupByMobileDirect() {
    const clean = query.replace(/\D/g, '');
    if (clean.length !== 10) {
      setError('Enter a valid 10-digit mobile number.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ user: WalletContact }>(`/api/users/by-mobile/${clean}`);
      setSelectedRecipient(res.user);
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Number not registered.');
    } finally {
      setLoading(false);
    }
  }

  function proceedToSummary() {
    const val = Number(amount);
    if (!Number.isFinite(val) || val <= 0) {
      setError('Enter an amount greater than ₹0.');
      return;
    }
    if (val > user.balance) {
      setError(`Insufficient demo wallet balance (${formatINR(user.balance)}).`);
      return;
    }
    setError('');
    setStep(3);
  }

  async function runRiskAnalysis() {
    if (!selectedRecipient) return;
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<RiskAnalysisResponse>('/api/payments/analyze', {
        method: 'POST',
        body: JSON.stringify({
          recipientMobile: selectedRecipient.mobile,
          amount: Number(amount),
          language,
        }),
      });
      setRisk(res);
      setWarningAck(false);
      setStep(4);
      if (res.blocked) {
        playToneFeedback('error');
        speakText(res.aiExplanation, language, autoRead);
      } else if (res.riskStatus === 'WARNING') {
        playToneFeedback('warning');
        speakText(res.aiExplanation, language, autoRead);
      } else {
        speakText(`Risk score ${res.riskScore} out of 100. Safe to proceed to PIN confirmation.`, language, autoRead);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Risk analysis failed.');
    } finally {
      setLoading(false);
    }
  }

  async function submitTransfer() {
    if (!selectedRecipient || !risk) return;
    if (pin.length < 4) {
      setError(`Enter your ${user.pin_length}-digit payment PIN.`);
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ transaction: TransactionRecord }>('/api/payments/send', {
        method: 'POST',
        body: JSON.stringify({
          recipientMobile: selectedRecipient.mobile,
          amount: Number(amount),
          pin,
          note,
          category,
          mode,
          idempotencyKey,
          analysisId: risk.analysisId,
          warningAcknowledged: warningAck,
        }),
      });
      setReceiptTx(res.transaction);
      setStep(6);
      playToneFeedback('success');
      speakText(
        `Sent ${amount} rupees to ${selectedRecipient.full_name}. Blue tick recorded.`,
        language,
        autoRead
      );
      onPaymentComplete();
    } catch (err) {
      playToneFeedback('error');
      setError(err instanceof Error ? err.message : 'Payment failed.');
      setPin('');
    } finally {
      setLoading(false);
    }
  }

  const stepLabels = ['Recipient', 'Amount', 'Summary', 'AI Risk', 'PIN', 'Receipt'];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Progress Stepper */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1">
        {stepLabels.map((lbl, idx) => {
          const num = idx + 1;
          const active = step === num;
          const done = step > num;
          return (
            <div key={lbl} className="flex items-center gap-2 shrink-0">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold tabular-nums ${
                  done
                    ? 'bg-emerald-600 text-white'
                    : active
                    ? 'bg-[#0b192c] dark:bg-sky-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                {done ? <Check className="w-3.5 h-3.5" /> : num}
              </div>
              <span
                className={`text-xs font-semibold hidden sm:inline ${
                  active ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {lbl}
              </span>
              {idx < stepLabels.length - 1 && (
                <div className="w-4 sm:w-8 h-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
              )}
            </div>
          );
        })}
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 hc-surface">
        {/* STEP 1: RECIPIENT SEARCH */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">Select Recipient</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Search by registered mobile number or name. Unregistered numbers cannot receive demo transfers.
              </p>
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && query.replace(/\D/g, '').length === 10) {
                      lookupByMobileDirect();
                    }
                  }}
                  placeholder="Enter 10-digit mobile or name"
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="button"
                disabled={loading || query.replace(/\D/g, '').length !== 10}
                onClick={lookupByMobileDirect}
                className="px-4 py-2.5 rounded-lg bg-[#0b192c] dark:bg-sky-600 text-white text-sm font-semibold disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                Verify
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {contacts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedRecipient(c);
                    setError('');
                    setStep(2);
                  }}
                  className="w-full flex items-center justify-between gap-3 py-3.5 px-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={c.avatar_url} name={c.full_name} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{c.full_name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {c.mobile}
                        {c.avg_rating ? ` · ★ ${c.avg_rating}` : ''}
                      </div>
                    </div>
                  </div>
                  {c.report_count > 0 ? (
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
                      {c.report_count} report{c.report_count > 1 ? 's' : ''} (unverified)
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-sky-600 dark:text-sky-400 whitespace-nowrap shrink-0">
                      Select
                    </span>
                  )}
                </button>
              ))}
              {contacts.length === 0 && (
                <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  No registered wallet users matched your search.
                </p>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: ENTER AMOUNT */}
        {step === 2 && selectedRecipient && (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Change recipient
            </button>

            <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <Avatar src={selectedRecipient.avatar_url} name={selectedRecipient.full_name} size="lg" />
              <div>
                <div className="text-base font-bold text-slate-900 dark:text-white">{selectedRecipient.full_name}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {selectedRecipient.mobile} · {selectedRecipient.wallet_code}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                Amount (Available: {formatINR(user.balance)})
              </label>
              <div className="flex items-center gap-2 border-b-2 border-[#0b192c] dark:border-sky-500 pb-2">
                <span className="text-3xl font-bold text-slate-400">₹</span>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  autoFocus
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full text-4xl font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none tabular-nums"
                />
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                {[100, 500, 1000, 5000, 15000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmount(String(preset))}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums cursor-pointer"
                  >
                    +₹{preset.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Note (optional)</label>
                <input
                  type="text"
                  maxLength={120}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Books or dinner split"
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={proceedToSummary}
              className="w-full py-3 rounded-lg bg-[#0b192c] hover:bg-[#102a43] dark:bg-sky-600 dark:hover:bg-sky-500 text-white font-semibold text-sm hc-btn-primary cursor-pointer"
            >
              Review Payment Summary
            </button>
          </div>
        )}

        {/* STEP 3: PAYMENT SUMMARY */}
        {step === 3 && selectedRecipient && (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Edit amount
            </button>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">Payment Summary</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Verify details before running the mandatory AI fraud and risk analysis.
              </p>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
              <div className="flex justify-between py-3 text-sm">
                <span className="text-slate-500 dark:text-slate-400">Recipient</span>
                <span className="font-semibold text-slate-900 dark:text-white">{selectedRecipient.full_name}</span>
              </div>
              <div className="flex justify-between py-3 text-sm">
                <span className="text-slate-500 dark:text-slate-400">Mobile Number</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-white">{selectedRecipient.mobile}</span>
              </div>
              <div className="flex justify-between py-3 text-sm">
                <span className="text-slate-500 dark:text-slate-400">Amount</span>
                <span className="font-bold text-lg tabular-nums text-slate-900 dark:text-white">
                  {formatINR(Number(amount))}
                </span>
              </div>
              <div className="flex justify-between py-3 text-sm">
                <span className="text-slate-500 dark:text-slate-400">Category</span>
                <span className="text-slate-900 dark:text-white">{category}</span>
              </div>
              {note && (
                <div className="flex justify-between py-3 text-sm">
                  <span className="text-slate-500 dark:text-slate-400">Note</span>
                  <span className="text-slate-900 dark:text-white">{note}</span>
                </div>
              )}
              <div className="flex justify-between py-3 text-sm">
                <span className="text-slate-500 dark:text-slate-400">Mode</span>
                <span className="text-slate-900 dark:text-white capitalize">{mode} demo wallet</span>
              </div>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={runRiskAnalysis}
              className="w-full py-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              {loading ? 'Analyzing Payment Risk…' : t.analyzeRiskBtn}
            </button>
          </div>
        )}

        {/* STEP 4: EXPLAINABLE AI RISK ANALYSIS */}
        {step === 4 && risk && selectedRecipient && (
          <div className="space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                    risk.riskStatus === 'HIGH_RISK'
                      ? 'bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400'
                      : risk.riskStatus === 'WARNING'
                      ? 'bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400'
                      : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {risk.riskStatus === 'HIGH_RISK' ? (
                    <ShieldX className="w-6 h-6" />
                  ) : risk.riskStatus === 'WARNING' ? (
                    <ShieldAlert className="w-6 h-6" />
                  ) : (
                    <ShieldCheck className="w-6 h-6" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    AI Security Analysis · {risk.engineType === 'hybrid_rule_plus_gemini' ? 'Rule Scorer + Gemini Explanation' : 'Explainable Rule Scorer'}
                  </p>
                  <h2 className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                    Risk Score: {risk.riskScore}/100 ·{' '}
                    <span
                      className={
                        risk.riskStatus === 'HIGH_RISK'
                          ? 'text-rose-600 dark:text-rose-400'
                          : risk.riskStatus === 'WARNING'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }
                    >
                      {risk.riskStatus === 'HIGH_RISK'
                        ? t.riskHigh
                        : risk.riskStatus === 'WARNING'
                        ? t.riskWarning
                        : t.riskSafe}
                    </span>
                  </h2>
                </div>
              </div>
              <button
                type="button"
                aria-label="Read risk explanation aloud"
                onClick={() => speakText(risk.aiExplanation, language, true)}
                className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-sky-600 cursor-pointer"
              >
                <Volume2 className="w-5 h-5" />
              </button>
            </div>

            {/* Score Progress Bar */}
            <div>
              <div className="h-3 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    risk.riskScore >= 70
                      ? 'bg-rose-600'
                      : risk.riskScore >= 35
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${risk.riskScore}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono">
                <span>0 · Safe</span>
                <span>35 · Warning</span>
                <span>70–100 · Blocked</span>
              </div>
            </div>

            {/* Plain-language AI explanation */}
            <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-900/70 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              {risk.aiExplanation}
            </p>

            {/* Alerts list */}
            {risk.alerts.length > 0 && (
              <div className="space-y-2">
                {risk.alerts.map((al, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 p-3 rounded-lg"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <span>{al}</span>
                  </div>
                ))}
              </div>
            )}

            {/* SHAP-Style Feature Contribution Chart */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
                Explainable Feature Contributions (SHAP-Style Breakdown)
              </h3>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={risk.features}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                  >
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={135}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                    />
                    <Tooltip
                      formatter={(val) => [`${Number(val) >= 0 ? '+' : ''}${val} pts`, 'Risk impact']}
                      contentStyle={{ fontSize: 12, borderRadius: 8 }}
                    />
                    <ReferenceLine x={0} stroke="#94a3b8" />
                    <Bar dataKey="impact" radius={[0, 4, 4, 0]}>
                      {risk.features.map((f, idx) => (
                        <Cell
                          key={idx}
                          fill={f.impact < 0 ? '#10b981' : f.impact >= 20 ? '#e11d48' : f.impact >= 10 ? '#d97706' : '#0284c7'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{risk.modelDisclaimer}</p>
            </div>

            {risk.blocked ? (
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <p className="text-sm font-semibold text-rose-700 dark:text-rose-400">{t.riskBlockedMsg}</p>
                <button
                  type="button"
                  onClick={resetFlow}
                  className="w-full py-3 rounded-lg bg-[#0b192c] dark:bg-slate-800 text-white font-semibold text-sm cursor-pointer"
                >
                  Cancel &amp; Return to Send Money
                </button>
              </div>
            ) : (
              <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                {risk.riskStatus === 'WARNING' && (
                  <label className="flex items-start gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={warningAck}
                      onChange={(e) => setWarningAck(e.target.checked)}
                      className="mt-1 w-4 h-4 accent-sky-600"
                    />
                    <span>I verified {selectedRecipient.full_name} ({selectedRecipient.mobile}) and want to continue to PIN entry.</span>
                  </label>
                )}
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={resetFlow}
                    className="px-5 py-3 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm cursor-pointer"
                  >
                    {t.cancelBtn}
                  </button>
                  <button
                    type="button"
                    disabled={risk.riskStatus === 'WARNING' && !warningAck}
                    onClick={() => setStep(5)}
                    className="flex-1 py-3 rounded-lg bg-[#0b192c] hover:bg-[#102a43] dark:bg-sky-600 dark:hover:bg-sky-500 text-white font-semibold text-sm disabled:opacity-40 hc-btn-primary cursor-pointer"
                  >
                    Proceed to PIN Confirmation
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 5: SECURE ACCESSIBLE PIN KEYPAD */}
        {step === 5 && selectedRecipient && (
          <div className="max-w-xs mx-auto text-center space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-[#0b192c] dark:bg-sky-600 text-white mx-auto flex items-center justify-center">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">Enter Payment PIN</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Paying <strong className="text-slate-900 dark:text-white tabular-nums">{formatINR(Number(amount))}</strong> to {selectedRecipient.full_name}
              </p>
            </div>

            {/* PIN Dots */}
            <div className="flex items-center justify-center gap-3 py-2" aria-label={`Entered ${pin.length} of ${user.pin_length} digits`}>
              {Array.from({ length: user.pin_length }).map((_, i) => (
                <div
                  key={i}
                  className={`w-4 h-4 rounded-full border-2 transition-colors ${
                    i < pin.length
                      ? 'bg-[#0b192c] border-[#0b192c] dark:bg-sky-400 dark:border-sky-400'
                      : 'border-slate-300 dark:border-slate-600'
                  }`}
                />
              ))}
            </div>

            {/* Accessible Large Numeric Keypad */}
            <div className="grid grid-cols-3 gap-2.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Del'].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setError('');
                    if (key === 'Clear') setPin('');
                    else if (key === 'Del') setPin((p) => p.slice(0, -1));
                    else if (pin.length < user.pin_length) setPin((p) => p + key);
                  }}
                  className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-lg font-bold text-slate-900 dark:text-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                >
                  {key === 'Del' ? <Delete className="w-5 h-5" /> : key === 'Clear' ? <span className="text-xs">Clear</span> : key}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStep(4)}
                className="px-4 py-3 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                disabled={loading || pin.length < 4}
                onClick={submitTransfer}
                className="flex-1 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm disabled:opacity-40 cursor-pointer"
              >
                {loading ? 'Processing…' : t.confirmAndPayBtn}
              </button>
            </div>
            <p className="text-[11px] text-slate-400">Demo sandbox accounts use PIN 1234</p>
          </div>
        )}

        {/* STEP 6: PAYMENT SUCCESS & RECEIPT */}
        {step === 6 && receiptTx && (
          <div className="space-y-6 animate-scale-in">
            <div className="text-center space-y-2 py-2">
              <div className="w-16 h-16 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-600 dark:text-sky-400 mx-auto flex items-center justify-center">
                <Check className="w-9 h-9 stroke-[2.5]" />
              </div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">{t.paymentSuccessTitle}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                {t.paymentSuccessSub}
              </p>
              <div className="pt-1 flex justify-center">
                <TickStatus status={receiptTx.status} />
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Amount Sent</span>
                <span className="font-bold text-xl tabular-nums text-slate-900 dark:text-white">
                  {formatINR(receiptTx.amount)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">To</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {receiptTx.receiver_name} ({receiptTx.receiver_mobile})
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">Transaction ID</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(receiptTx.tx_code);
                    setCopiedId(true);
                    setTimeout(() => setCopiedId(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 font-mono text-xs text-sky-600 dark:text-sky-400 cursor-pointer"
                >
                  {receiptTx.tx_code}
                  <Copy className="w-3.5 h-3.5" />
                  {copiedId && <span className="text-emerald-600">Copied</span>}
                </button>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">AI Risk Score</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {receiptTx.risk_score}/100 · {receiptTx.risk_status}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Date &amp; Time</span>
                <span className="font-mono text-xs text-slate-700 dark:text-slate-300">
                  {new Date(receiptTx.created_at).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Print Receipt
              </button>
              <button
                type="button"
                onClick={() => onOpenHistoryDetail(receiptTx.id)}
                className="flex-1 py-2.5 px-4 rounded-lg bg-slate-100 dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white cursor-pointer"
              >
                View Details
              </button>
              <button
                type="button"
                onClick={resetFlow}
                className="w-full py-3 rounded-lg bg-[#0b192c] dark:bg-sky-600 text-white font-semibold text-sm cursor-pointer"
              >
                Make Another Payment
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

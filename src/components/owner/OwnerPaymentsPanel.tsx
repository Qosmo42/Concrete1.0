import React, { useMemo, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import type { CafeSettings, PaymentTransaction } from '../../types/models';
import { dbHelpers, generateId, patchDocument } from '../../services/database';
import { formatDateTime, formatMoney } from '../../lib/formatters';

interface OwnerPaymentsPanelProps {
  cafeId: string;
  settings: CafeSettings;
  payments: PaymentTransaction[];
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const OwnerPaymentsPanel: React.FC<OwnerPaymentsPanelProps> = ({
  cafeId,
  settings,
  payments,
  onToast,
}) => {
  const sym = settings.currencySymbol || '₹';
  const [filterType, setFilterType] = useState<'all' | PaymentTransaction['type']>('all');

  // New Payable / Receivable / Refund entry
  const [entryType, setEntryType] = useState<'payable' | 'receivable' | 'refund'>('payable');
  const [partyName, setPartyName] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentTransaction['method']>('bank_transfer');
  const [note, setNote] = useState('');

  const summary = useMemo(() => {
    const orderCompleted = payments.filter(
      (p) => p.type === 'order_payment' && p.status === 'completed'
    );
    const cash = orderCompleted
      .filter((p) => p.method === 'cash')
      .reduce((s, p) => s + p.amount, 0);
    const upi = orderCompleted
      .filter((p) => p.method === 'upi')
      .reduce((s, p) => s + p.amount, 0);
    const card = orderCompleted
      .filter((p) => p.method === 'card')
      .reduce((s, p) => s + p.amount, 0);
    const onlineLegacy = orderCompleted
      .filter((p) => p.method === 'online')
      .reduce((s, p) => s + p.amount, 0);
    const onlineTotal = upi + card + onlineLegacy;
    const pendingOrders = payments
      .filter((p) => p.type === 'order_payment' && p.status === 'pending')
      .reduce((s, p) => s + p.amount, 0);
    const payables = payments
      .filter((p) => p.type === 'payable' && p.status === 'pending')
      .reduce((s, p) => s + p.amount, 0);
    const receivables = payments
      .filter((p) => p.type === 'receivable' && p.status === 'pending')
      .reduce((s, p) => s + p.amount, 0);
    const refunds = payments
      .filter((p) => p.type === 'refund' || p.status === 'refunded')
      .reduce((s, p) => s + p.amount, 0);
    return { cash, upi, card, onlineTotal, pendingOrders, payables, receivables, refunds };
  }, [payments]);

  const visible = useMemo(
    () =>
      payments
        .filter((p) => filterType === 'all' || p.type === filterType)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [payments, filterType]
  );

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!partyName.trim() || !num || num <= 0) {
      onToast('Enter party name and valid amount.', 'error');
      return;
    }
    const now = new Date().toISOString();
    const record: PaymentTransaction = {
      id: generateId('pay'),
      cafeId,
      type: entryType,
      method,
      status: entryType === 'refund' ? 'refunded' : 'pending',
      amount: num,
      partyName: partyName.trim(),
      note: note.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };
    await dbHelpers.savePayment(record);
    setPartyName('');
    setAmount('');
    setNote('');
    onToast(`Logged ${entryType} entry for ${record.partyName}.`);
  };

  const handleSettle = async (tx: PaymentTransaction) => {
    await patchDocument('payments', tx.id, { status: 'completed' });
    onToast(`Marked ${tx.partyName} (${formatMoney(tx.amount, sym)}) as settled.`);
  };

  return (
    <div className="space-y-6">
      {/* Complete Payment & Account Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Cash (Offline)', value: summary.cash },
          { label: 'UPI Collected', value: summary.upi },
          { label: 'Card Collected', value: summary.card },
          { label: 'Total Digital / Online', value: summary.onlineTotal },
          { label: 'Pending Orders', value: summary.pendingOrders },
          { label: 'Payables Due', value: summary.payables },
          { label: 'Receivables Due', value: summary.receivables },
          { label: 'Refunds', value: summary.refunds },
        ].map((card) => (
          <div key={card.label} className="bg-white border border-[#E8DFD3] rounded-xl p-4">
            <p className="text-xs text-[#8B654B]">{card.label}</p>
            <p className="font-mono text-lg font-semibold text-[#2C1E16] mt-1.5 tabular-nums">
              {formatMoney(card.value, sym)}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Ledger */}
        <div className="xl:col-span-8 bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E8DFD3] flex flex-wrap gap-2">
            {[
              { id: 'all', label: 'All Transactions' },
              { id: 'order_payment', label: 'Orders' },
              { id: 'payable', label: 'Payables' },
              { id: 'receivable', label: 'Receivables' },
              { id: 'refund', label: 'Refunds' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterType(t.id as typeof filterType)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  filterType === t.id
                    ? 'bg-[#4A2E1B] text-[#FAF6F0]'
                    : 'bg-[#FAF6F0] text-[#6B472E]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8DFD3] bg-[#FAF6F0] text-xs text-[#6B472E]">
                  <th className="py-3 px-4 font-semibold">Party & Reference</th>
                  <th className="py-3 px-4 font-semibold">Type</th>
                  <th className="py-3 px-4 font-semibold">Method</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EAE0]">
                {visible.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#FDFBF7]">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#2C1E16]">{tx.partyName}</p>
                      <p className="text-xs text-[#8B654B]">
                        {tx.orderNumber ? `${tx.orderNumber} · ` : ''}
                        {tx.note || tx.reference || formatDateTime(tx.createdAt)}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#6B472E]">
                      {tx.type.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#6B472E]">
                      {tx.method.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span
                        className={
                          tx.status === 'completed'
                            ? 'text-[#2E6F4E]'
                            : tx.status === 'refunded'
                            ? 'text-[#9B3426]'
                            : 'text-[#B45309]'
                        }
                      >
                        {tx.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatMoney(tx.amount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {tx.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleSettle(tx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Settle
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Add Payable / Receivable / Refund */}
        <form
          onSubmit={handleAddEntry}
          className="xl:col-span-4 bg-white border border-[#E8DFD3] rounded-xl p-5 space-y-3.5 h-fit"
        >
          <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
            Log Account Entry
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {(['payable', 'receivable', 'refund'] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setEntryType(tp)}
                className={`py-2 rounded-lg text-xs font-semibold capitalize border cursor-pointer ${
                  entryType === tp
                    ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                    : 'bg-[#FAF6F0] text-[#6B472E] border-[#E8DFD3]'
                }`}
              >
                {tp}
              </button>
            ))}
          </div>
          <input
            type="text"
            required
            value={partyName}
            onChange={(e) => setPartyName(e.target.value)}
            placeholder="Supplier, client, or customer name"
            className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm"
          />
          <input
            type="number"
            required
            min={1}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={`Amount (${sym})`}
            className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm font-mono"
          />
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as PaymentTransaction['method'])}
            className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm bg-white"
          >
            <option value="bank_transfer">Bank Transfer</option>
            <option value="upi">UPI</option>
            <option value="card">Card</option>
            <option value="cash">Cash</option>
            <option value="online">Online</option>
          </select>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Invoice # or note..."
            className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Save Entry
          </button>
        </form>
      </div>
    </div>
  );
};

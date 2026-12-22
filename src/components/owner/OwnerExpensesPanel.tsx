import React, { useMemo, useState } from 'react';
import { FileText, Plus, Trash2, Upload } from 'lucide-react';
import type { CafeSettings, ExpenseRecord } from '../../types/models';
import { dbHelpers, generateId, uploadAssetFile } from '../../services/database';
import { formatMoney } from '../../lib/formatters';

interface OwnerExpensesPanelProps {
  cafeId: string;
  settings: CafeSettings;
  expenses: ExpenseRecord[];
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const EXPENSE_CATEGORIES: ExpenseRecord['category'][] = [
  'Ingredients',
  'Rent',
  'Utilities',
  'Staff',
  'Packaging',
  'Marketing',
  'Equipment',
  'Other',
];

export const OwnerExpensesPanel: React.FC<OwnerExpensesPanelProps> = ({
  cafeId,
  settings,
  expenses,
  onToast,
}) => {
  const sym = settings.currencySymbol || '₹';
  const [category, setCategory] = useState<ExpenseRecord['category']>('Ingredients');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState<ExpenseRecord['paymentMethod']>('online');
  const [billUrl, setBillUrl] = useState('');
  const [billFileName, setBillFileName] = useState('');
  const [filterCat, setFilterCat] = useState<string>('All');
  const [rangeFilter, setRangeFilter] = useState<'all' | 'today' | '7d' | 'month'>('all');

  const handleBillUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadAssetFile(file, `bills/${cafeId}`);
      if (url) {
        setBillUrl(url);
        setBillFileName(file.name);
        onToast(`Attached bill "${file.name}".`);
      }
    } catch {
      onToast('Could not attach bill file.', 'error');
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!description.trim() || !num || num <= 0) {
      onToast('Enter a description and valid amount.', 'error');
      return;
    }
    const record: ExpenseRecord = {
      id: generateId('exp'),
      cafeId,
      category,
      description: description.trim(),
      amount: num,
      date,
      paymentMethod,
      billUrl: billUrl || undefined,
      billFileName: billFileName || undefined,
      createdAt: new Date().toISOString(),
    };
    await dbHelpers.saveExpense(record);
    setDescription('');
    setAmount('');
    setBillUrl('');
    setBillFileName('');
    onToast(`Expense of ${formatMoney(num, sym)} logged.`);
  };

  const dateFiltered = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const monthStr = todayStr.slice(0, 7);
    const sevenDaysAgo = new Date(now.getTime() - 6 * 86400 * 1000).toISOString().slice(0, 10);
    return expenses.filter((e) => {
      if (rangeFilter === 'today') return e.date.slice(0, 10) === todayStr;
      if (rangeFilter === '7d') return e.date.slice(0, 10) >= sevenDaysAgo;
      if (rangeFilter === 'month') return e.date.slice(0, 7) === monthStr;
      return true;
    });
  }, [expenses, rangeFilter]);

  const filtered = useMemo(
    () =>
      dateFiltered
        .filter((e) => filterCat === 'All' || e.category === filterCat)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [dateFiltered, filterCat]
  );

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    dateFiltered.forEach((e) => map.set(e.category, (map.get(e.category) || 0) + e.amount));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [dateFiltered]);

  const totalExpenses = dateFiltered.reduce((s, e) => s + e.amount, 0);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left: Expense Report & Ledger */}
      <div className="xl:col-span-8 space-y-5">
        {/* Category Report Summary */}
        <div className="bg-white border border-[#E8DFD3] rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                Expense Breakdown Report
              </h3>
              <p className="text-xs text-[#8B654B]">Spending by operational category</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="inline-flex bg-[#FAF6F0] border border-[#E8DFD3] rounded-lg p-0.5 text-[11px] font-semibold">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'today', label: 'Today' },
                  { id: '7d', label: '7 Days' },
                  { id: 'month', label: 'Month' },
                ].map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRangeFilter(r.id as typeof rangeFilter)}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${
                      rangeFilter === r.id ? 'bg-[#4A2E1B] text-white' : 'text-[#6B472E]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <span className="font-mono text-lg font-semibold text-[#2C1E16] tabular-nums">
                {formatMoney(totalExpenses, sym)}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {byCategory.map(([cat, sum]) => (
              <div key={cat} className="bg-[#FAF6F0] border border-[#E8DFD3] rounded-lg p-3">
                <p className="text-xs text-[#6B472E]">{cat}</p>
                <p className="font-mono text-sm font-semibold text-[#2C1E16] mt-1 tabular-nums">
                  {formatMoney(sum, sym)}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Filter + Ledger Table */}
        <div className="bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E8DFD3] flex flex-wrap items-center gap-2">
            {['All', ...EXPENSE_CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCat(cat)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                  filterCat === cat
                    ? 'bg-[#4A2E1B] text-[#FAF6F0]'
                    : 'bg-[#FAF6F0] text-[#6B472E] hover:bg-[#F2EAE0]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8DFD3] bg-[#FAF6F0] text-xs text-[#6B472E]">
                  <th className="py-3 px-4 font-semibold">Date</th>
                  <th className="py-3 px-4 font-semibold">Category & Note</th>
                  <th className="py-3 px-4 font-semibold">Method</th>
                  <th className="py-3 px-4 font-semibold">Bill</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  <th className="py-3 px-4 font-semibold text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EAE0]">
                {filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#FDFBF7]">
                    <td className="py-3 px-4 font-mono text-xs text-[#6B472E]">{exp.date}</td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#2C1E16]">{exp.description}</p>
                      <p className="text-xs text-[#8B654B]">{exp.category}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#6B472E]">
                      {exp.paymentMethod.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {exp.billFileName ? (
                        <span className="inline-flex items-center gap-1 text-[#2E6F4E]">
                          <FileText className="w-3.5 h-3.5" />
                          {exp.billFileName.slice(0, 18)}
                        </span>
                      ) : (
                        <span className="text-[#A08672]">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatMoney(exp.amount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => dbHelpers.deleteExpense(exp.id)}
                        className="p-1.5 text-[#9B3426] hover:bg-[#FFF5F5] rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Right: Add Expense Form */}
      <form
        onSubmit={handleAddExpense}
        className="xl:col-span-4 bg-white border border-[#E8DFD3] rounded-xl p-5 space-y-3.5 h-fit"
      >
        <h3 className="font-display text-lg font-semibold text-[#2C1E16]">Record Expense</h3>
        <div>
          <label className="block text-xs font-semibold text-[#6B472E] mb-1">Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ExpenseRecord['category'])}
            className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm bg-white"
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#6B472E] mb-1">Description *</label>
          <input
            type="text"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g., Fresh oat milk crates"
            className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#6B472E] mb-1">
              Amount ({sym}) *
            </label>
            <input
              type="number"
              required
              min={1}
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#6B472E] mb-1">Date</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#6B472E] mb-1">Payment Method</label>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as ExpenseRecord['paymentMethod'])}
            className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm bg-white"
          >
            <option value="online">Online / UPI</option>
            <option value="cash">Cash</option>
            <option value="bank_transfer">Bank Transfer</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#6B472E] mb-1">
            Upload Bill / Receipt
          </label>
          <label className="flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-lg border border-dashed border-[#CBBBA8] bg-[#FAF6F0] text-xs font-semibold text-[#4A2E1B] cursor-pointer hover:bg-[#F2EAE0]">
            <Upload className="w-4 h-4" />
            {billFileName ? billFileName : 'Attach Invoice / Receipt'}
            <input type="file" accept="image/*,.pdf" className="hidden" onChange={handleBillUpload} />
          </label>
        </div>
        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-sm font-semibold hover:bg-[#2C1E16] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Expense
        </button>
      </form>
    </div>
  );
};

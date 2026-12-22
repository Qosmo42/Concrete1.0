import { FormEvent, useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { EXPENSE_CATEGORIES, ExpenseCategory, Transaction } from '../types';
import { formatDateID, formatRupiah, getTodayISO } from '../utils/format';

interface ExpenseViewProps {
  transactions: Transaction[];
  onSaveExpense: (
    data: {
      date: string;
      sourceOrTitle: string;
      description: string;
      category: ExpenseCategory;
      amount: number;
    },
    editingId?: string
  ) => void;
  onDeleteTransaction: (tx: Transaction) => void;
}

export function ExpenseView({
  transactions,
  onSaveExpense,
  onDeleteTransaction,
}: ExpenseViewProps) {
  const [date, setDate] = useState(getTodayISO());
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Perlengkapan Kelas');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  const [categoryFilter, setCategoryFilter] = useState<'Semua' | ExpenseCategory>('Semua');
  const [searchQuery, setSearchQuery] = useState('');

  const expenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions
      .filter((t) => t.type === 'pengeluaran')
      .filter((t) => {
        if (categoryFilter !== 'Semua' && t.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          t.sourceOrTitle.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          (t.category ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [transactions, categoryFilter, searchQuery]);

  const totalExpense = useMemo(
    () =>
      transactions
        .filter((t) => t.type === 'pengeluaran')
        .reduce((sum, t) => sum + t.amount, 0),
    [transactions]
  );

  const resetForm = () => {
    setDate(getTodayISO());
    setTitle('');
    setCategory('Perlengkapan Kelas');
    setDescription('');
    setAmount('');
    setEditingId(null);
    setFormError('');
  };

  const handleEdit = (tx: Transaction) => {
    setEditingId(tx.id);
    setDate(tx.date);
    setTitle(tx.sourceOrTitle);
    setCategory(tx.category ?? 'Lainnya');
    setDescription(tx.description);
    setAmount(String(tx.amount));
    setFormError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const parsedAmount = Number(amount);

    if (!date) {
      setFormError('Tanggal transaksi wajib diisi.');
      return;
    }
    if (!trimmedTitle) {
      setFormError('Keterangan pengeluaran wajib diisi.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Nominal pengeluaran harus lebih dari Rp0.');
      return;
    }

    onSaveExpense(
      {
        date,
        sourceOrTitle: trimmedTitle,
        description: description.trim() || `Pengeluaran ${category}`,
        category,
        amount: parsedAmount,
      },
      editingId ?? undefined
    );

    resetForm();
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Form */}
      <section className="h-fit rounded-xl border border-slate-200 bg-white p-6 xl:col-span-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {editingId ? 'Edit Pengeluaran' : 'Catat Pengeluaran'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Otomatis mengurangi saldo kas kelas
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Batalkan edit"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="expense-date"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Tanggal Transaksi
            </label>
            <input
              id="expense-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="expense-title"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Keterangan Pengeluaran
            </label>
            <input
              id="expense-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Pembelian spidol whiteboard"
              className="min-h-[40px] w-full rounded-lg border border-slate-200 px-3.5 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div>
            <label
              htmlFor="expense-category"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Kategori Pengeluaran
            </label>
            <select
              id="expense-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="expense-note"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Rincian Tambahan (Opsional)
            </label>
            <input
              id="expense-note"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: 4 pcs spidol hitam"
              className="min-h-[40px] w-full rounded-lg border border-slate-200 px-3.5 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div>
            <label
              htmlFor="expense-amount"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Nominal Pengeluaran (Rp)
            </label>
            <input
              id="expense-amount"
              type="number"
              min="500"
              step="500"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="50000"
              className="min-h-[40px] w-full rounded-lg border border-slate-200 px-3.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 tabular-nums"
            />
          </div>

          {formError && <p className="text-xs font-medium text-red-600">{formError}</p>}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#0F2547] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#163360]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {editingId ? 'Simpan Perubahan' : 'Simpan Pengeluaran'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[40px] rounded-lg border border-slate-200 px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
            )}
          </div>
        </form>
      </section>

      {/* History table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white xl:col-span-8">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Riwayat Pengeluaran
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Total keluar:{' '}
                <span className="font-mono font-semibold text-red-700 tabular-nums">
                  {formatRupiah(totalExpense)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari keterangan pengeluaran..."
                aria-label="Cari transaksi pengeluaran"
                className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'Semua' | ExpenseCategory)}
              aria-label="Filter kategori pengeluaran"
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 sm:w-52"
            >
              <option value="Semua">Semua Kategori</option>
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {expenses.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            Belum ada catatan pengeluaran yang sesuai.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-6 py-3">Tanggal</th>
                  <th className="px-4 py-3">Keterangan</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3 text-right">Nominal</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDateID(tx.date)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{tx.sourceOrTitle}</p>
                      <p className="text-xs text-slate-500">{tx.description}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {tx.category ?? 'Lainnya'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-red-700 whitespace-nowrap tabular-nums">
                      -{formatRupiah(tx.amount)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleEdit(tx)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-[#EBF3FC] hover:text-[#0F2547]"
                          aria-label={`Edit pengeluaran ${tx.sourceOrTitle}`}
                          title="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(tx)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          aria-label={`Hapus pengeluaran ${tx.sourceOrTitle}`}
                          title="Hapus"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

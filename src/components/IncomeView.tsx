import { FormEvent, useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { Member, Transaction } from '../types';
import { formatDateID, formatRupiah, getTodayISO } from '../utils/format';

interface IncomeViewProps {
  members: Member[];
  transactions: Transaction[];
  onSaveIncome: (
    data: {
      date: string;
      sourceOrTitle: string;
      description: string;
      amount: number;
      memberId?: string;
      markMemberPaid?: boolean;
    },
    editingId?: string
  ) => void;
  onDeleteTransaction: (tx: Transaction) => void;
}

export function IncomeView({
  members,
  transactions,
  onSaveIncome,
  onDeleteTransaction,
}: IncomeViewProps) {
  const [date, setDate] = useState(getTodayISO());
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [sourceOrTitle, setSourceOrTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [markMemberPaid, setMarkMemberPaid] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const incomes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions
      .filter((t) => t.type === 'pemasukan')
      .filter((t) => {
        if (!q) return true;
        return (
          t.sourceOrTitle.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [transactions, searchQuery]);

  const totalIncome = useMemo(
    () =>
      transactions
        .filter((t) => t.type === 'pemasukan')
        .reduce((sum, t) => sum + t.amount, 0),
    [transactions]
  );

  const resetForm = () => {
    setDate(getTodayISO());
    setSelectedMemberId('');
    setSourceOrTitle('');
    setDescription('');
    setAmount('');
    setMarkMemberPaid(true);
    setEditingId(null);
    setFormError('');
  };

  const handleMemberSelect = (memberId: string) => {
    setSelectedMemberId(memberId);
    if (!memberId) return;
    const found = members.find((m) => m.id === memberId);
    if (found) {
      setSourceOrTitle(found.name);
      setDescription(`Iuran Kas Bulan Ini (${found.className})`);
      setAmount(String(found.duesAmount));
    }
  };

  const handleEdit = (tx: Transaction) => {
    setEditingId(tx.id);
    setDate(tx.date);
    setSelectedMemberId(tx.memberId ?? '');
    setSourceOrTitle(tx.sourceOrTitle);
    setDescription(tx.description);
    setAmount(String(tx.amount));
    setMarkMemberPaid(Boolean(tx.memberId));
    setFormError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedSource = sourceOrTitle.trim();
    const trimmedDesc = description.trim();
    const parsedAmount = Number(amount);

    if (!date) {
      setFormError('Tanggal transaksi wajib diisi.');
      return;
    }
    if (!trimmedSource) {
      setFormError('Nama anggota atau sumber pemasukan wajib diisi.');
      return;
    }
    if (!trimmedDesc) {
      setFormError('Keterangan pembayaran wajib diisi.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Nominal pemasukan harus lebih dari Rp0.');
      return;
    }

    onSaveIncome(
      {
        date,
        sourceOrTitle: trimmedSource,
        description: trimmedDesc,
        amount: parsedAmount,
        memberId: selectedMemberId || undefined,
        markMemberPaid: Boolean(selectedMemberId) && markMemberPaid,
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
              {editingId ? 'Edit Pemasukan' : 'Catat Pemasukan'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Otomatis menambah saldo kas kelas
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
              htmlFor="income-date"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Tanggal Transaksi
            </label>
            <input
              id="income-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="income-member"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Pilih Anggota (Opsional)
            </label>
            <select
              id="income-member"
              value={selectedMemberId}
              onChange={(e) => handleMemberSelect(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
            >
              <option value="">-- Sumber non-anggota / ketik manual --</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.className}) — {m.status === 'lunas' ? 'Lunas' : 'Belum'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="income-source"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Nama Anggota / Sumber Pemasukan
            </label>
            <input
              id="income-source"
              type="text"
              value={sourceOrTitle}
              onChange={(e) => setSourceOrTitle(e.target.value)}
              placeholder="Contoh: Dinda Aulia / Sisa Dana Acara"
              className="min-h-[40px] w-full rounded-lg border border-slate-200 px-3.5 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div>
            <label
              htmlFor="income-desc"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Keterangan Pembayaran
            </label>
            <input
              id="income-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Iuran Kas Bulan Desember"
              className="min-h-[40px] w-full rounded-lg border border-slate-200 px-3.5 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div>
            <label
              htmlFor="income-amount"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Nominal Pemasukan (Rp)
            </label>
            <input
              id="income-amount"
              type="number"
              min="1000"
              step="500"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="20000"
              className="min-h-[40px] w-full rounded-lg border border-slate-200 px-3.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 tabular-nums"
            />
          </div>

          {selectedMemberId && (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg bg-[#EBF3FC] px-3 py-2.5 text-xs font-medium text-[#0F2547]">
              <input
                type="checkbox"
                checked={markMemberPaid}
                onChange={(e) => setMarkMemberPaid(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0F2547]"
              />
              <span>Tandai anggota ini sudah membayar (Lunas)</span>
            </label>
          )}

          {formError && <p className="text-xs font-medium text-red-600">{formError}</p>}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#0F2547] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#163360]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {editingId ? 'Simpan Perubahan' : 'Simpan Pemasukan'}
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
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 px-6 py-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Riwayat Pemasukan
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Total terkumpul:{' '}
              <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                {formatRupiah(totalIncome)}
              </span>
            </p>
          </div>
          <div className="relative sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari sumber atau keterangan..."
              aria-label="Cari transaksi pemasukan"
              className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>
        </div>

        {incomes.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            Belum ada catatan pemasukan yang sesuai.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-6 py-3">Tanggal</th>
                  <th className="px-4 py-3">Sumber / Nama</th>
                  <th className="px-4 py-3">Keterangan</th>
                  <th className="px-4 py-3 text-right">Nominal</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {incomes.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDateID(tx.date)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                      {tx.sourceOrTitle}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {tx.description}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap tabular-nums">
                      +{formatRupiah(tx.amount)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleEdit(tx)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-[#EBF3FC] hover:text-[#0F2547]"
                          aria-label={`Edit pemasukan ${tx.sourceOrTitle}`}
                          title="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(tx)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          aria-label={`Hapus pemasukan ${tx.sourceOrTitle}`}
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
